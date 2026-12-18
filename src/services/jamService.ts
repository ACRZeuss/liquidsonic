import type { MqttClient } from "mqtt";
import type { Track } from "../types/music";

const DEFAULT_MQTT_BROKERS = [
  "wss://broker.emqx.io:8084/mqtt",
  "wss://broker.hivemq.com:8884/mqtt",
];

const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type JamRole = "host" | "guest";

export interface JamMember {
  clientId: string;
  username: string;
  role: JamRole;
  lastSeenMs: number;
}

export interface JamSyncPayload {
  hostId: string;
  hostName: string;
  allowGuestControl: boolean;
  track: Track | null;
  queue: Track[];
  queueIndex: number;
  isPlaying: boolean;
  positionSecs: number;
  sentAtMs: number;
  seq: number;
}

export type JamGuestAction =
  | { action: "add_to_queue"; track: Track }
  | { action: "play_next"; track: Track }
  | { action: "toggle_play" }
  | { action: "next" }
  | { action: "previous" }
  | { action: "seek"; positionSecs: number }
  | { action: "play_index"; index: number };

export type JamMessage =
  | {
      type: "hello";
      senderId: string;
      username: string;
      role: JamRole;
      sentAtMs: number;
    }
  | {
      type: "leave";
      senderId: string;
      username: string;
      sentAtMs: number;
    }
  | {
      type: "request_sync";
      senderId: string;
      sentAtMs: number;
    }
  | ({
      type: "sync";
      senderId: string;
    } & JamSyncPayload)
  | {
      type: "guest_action";
      senderId: string;
      username: string;
      payload: JamGuestAction;
      sentAtMs: number;
    };

export interface JamConnectionEvents {
  onConnected: () => void;
  onStatusChange: (status: "connecting" | "connected" | "reconnecting" | "error", detail?: string) => void;
  onMessage: (msg: JamMessage) => void;
}

export function generateRoomCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  }
  return `LS-${code}`;
}

export function normalizeRoomCode(input: string): string {
  const cleaned = input.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (cleaned.startsWith("LS") && cleaned.length === 8) {
    return `LS-${cleaned.slice(2)}`;
  }
  if (cleaned.length === 6) {
    return `LS-${cleaned}`;
  }
  return input.trim().toUpperCase();
}

export function createClientId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function deriveRoomKey(roomCode: string): Promise<CryptoKey> {
  const material = new TextEncoder().encode(`LiquidSonic-Jam-E2E-v1:${roomCode}`);
  const hash = await crypto.subtle.digest("SHA-256", material);
  return crypto.subtle.importKey("raw", hash, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

async function encryptPayload(key: CryptoKey, msg: JamMessage): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(msg));
  const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);
  return JSON.stringify({
    v: 1,
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipherBuf)),
  });
}

async function decryptPayload(key: CryptoKey, raw: string): Promise<JamMessage | null> {
  try {
    const parsed = JSON.parse(raw) as { v?: number; iv?: string; ct?: string };
    if (parsed.v !== 1 || !parsed.iv || !parsed.ct) return null;
    const iv = base64ToBytes(parsed.iv);
    const ct = base64ToBytes(parsed.ct);
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      ct as BufferSource
    );
    const text = new TextDecoder().decode(plainBuf);
    return JSON.parse(text) as JamMessage;
  } catch {
    return null;
  }
}

/**
 * End-to-end AES-256-GCM encrypted Jam session client.
 * - Default (Zero-Setup): connects over public WSS MQTT with hashed topic + E2E encryption.
 * - Custom Relay: connects to a user-provided `ws://` or `wss://` relay server.
 */
export class JamClient {
  private roomCode: string;
  private clientId: string;
  private customRelayUrl: string;
  private events: JamConnectionEvents;

  private key: CryptoKey | null = null;
  private topic = "";
  private mqttClient: MqttClient | null = null;
  private ws: WebSocket | null = null;
  private closed = false;
  private brokerIndex = 0;

  constructor(
    roomCode: string,
    clientId: string,
    customRelayUrl: string,
    events: JamConnectionEvents
  ) {
    this.roomCode = normalizeRoomCode(roomCode);
    this.clientId = clientId;
    this.customRelayUrl = customRelayUrl.trim();
    this.events = events;
  }

  async connect(): Promise<void> {
    this.closed = false;
    this.events.onStatusChange("connecting");
    this.key = await deriveRoomKey(this.roomCode);
    const topicHash = (await sha256Hex(`liquidsonic-jam-topic:${this.roomCode}`)).slice(0, 28);
    this.topic = `liquidsonic/jam/v1/${topicHash}`;

    const useCustomWs =
      this.customRelayUrl.length > 0 &&
      (this.customRelayUrl.startsWith("ws://") || this.customRelayUrl.startsWith("wss://")) &&
      !this.customRelayUrl.includes("/mqtt");

    if (useCustomWs) {
      this.connectCustomWebSocket(this.customRelayUrl);
    } else {
      const brokerUrl =
        this.customRelayUrl.length > 0
          ? this.customRelayUrl
          : DEFAULT_MQTT_BROKERS[this.brokerIndex % DEFAULT_MQTT_BROKERS.length];
      await this.connectMqtt(brokerUrl);
    }
  }

  private async connectMqtt(brokerUrl: string): Promise<void> {
    if (this.closed) return;

    const { default: mqtt } = await import("mqtt");
    if (this.closed) return;

    const client = mqtt.connect(brokerUrl, {
      clientId: `ls_${this.clientId}_${Math.floor(Math.random() * 9999)}`,
      clean: true,
      connectTimeout: 8000,
      reconnectPeriod: 3500,
      keepalive: 25,
    });
    this.mqttClient = client;

    client.on("connect", () => {
      if (this.closed) return;
      client.subscribe(this.topic, { qos: 0 }, (err) => {
        if (err) {
          this.events.onStatusChange("error", err.message);
          return;
        }
        this.events.onStatusChange("connected");
        this.events.onConnected();
      });
    });

    client.on("reconnect", () => {
      if (!this.closed) this.events.onStatusChange("reconnecting");
    });

    client.on("error", (err) => {
      if (this.closed) return;
      // If default broker fails before connecting, try fallback broker once
      if (!this.customRelayUrl && this.brokerIndex + 1 < DEFAULT_MQTT_BROKERS.length) {
        this.brokerIndex += 1;
        client.end(true);
        void this.connectMqtt(DEFAULT_MQTT_BROKERS[this.brokerIndex]);
        return;
      }
      this.events.onStatusChange("error", err.message);
    });

    client.on("message", async (_topic, payload) => {
      if (this.closed || !this.key) return;
      const raw = payload.toString("utf8");
      const msg = await decryptPayload(this.key, raw);
      if (!msg || msg.senderId === this.clientId) return;
      this.events.onMessage(msg);
    });
  }

  private connectCustomWebSocket(relayUrl: string): void {
    if (this.closed) return;
    const sep = relayUrl.includes("?") ? "&" : "?";
    const fullUrl = `${relayUrl}${sep}room=${encodeURIComponent(this.topic)}`;

    try {
      const ws = new WebSocket(fullUrl);
      this.ws = ws;

      ws.onopen = () => {
        if (this.closed) return;
        this.events.onStatusChange("connected");
        this.events.onConnected();
      };

      ws.onmessage = async (event) => {
        if (this.closed || !this.key || typeof event.data !== "string") return;
        const msg = await decryptPayload(this.key, event.data);
        if (!msg || msg.senderId === this.clientId) return;
        this.events.onMessage(msg);
      };

      ws.onerror = () => {
        if (!this.closed) {
          this.events.onStatusChange("error", "WebSocket relay connection failed");
        }
      };

      ws.onclose = () => {
        if (!this.closed) {
          this.events.onStatusChange("reconnecting");
          window.setTimeout(() => {
            if (!this.closed) this.connectCustomWebSocket(relayUrl);
          }, 3000);
        }
      };
    } catch (err) {
      this.events.onStatusChange("error", String(err));
    }
  }

  async send(msg: JamMessage): Promise<void> {
    if (this.closed || !this.key) return;
    const encrypted = await encryptPayload(this.key, msg);

    if (this.mqttClient?.connected) {
      this.mqttClient.publish(this.topic, encrypted, { qos: 0 });
    } else if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(encrypted);
    }
  }

  disconnect(): void {
    this.closed = true;
    if (this.mqttClient) {
      this.mqttClient.end(true);
      this.mqttClient = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

/**
 * Slices a large queue down to a lightweight 60-track window around queueIndex
 * so encrypted Jam sync packets remain tiny and ultra-fast.
 */
export function compactJamQueue(
  queue: Track[],
  queueIndex: number
): { queue: Track[]; queueIndex: number } {
  const MAX_JAM_QUEUE = 60;
  if (queue.length <= MAX_JAM_QUEUE) {
    return { queue, queueIndex };
  }
  const start = Math.max(0, Math.min(queueIndex - 15, queue.length - MAX_JAM_QUEUE));
  return {
    queue: queue.slice(start, start + MAX_JAM_QUEUE),
    queueIndex: Math.max(0, queueIndex - start),
  };
}
