import type { MqttClient } from "mqtt";
import type { RepeatMode, Track } from "../types/music";

const DEFAULT_MQTT_BROKERS = [
  "wss://broker.emqx.io:8084/mqtt",
  "wss://broker.hivemq.com:8884/mqtt",
];

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type ConnectDeviceKind = "desktop" | "mobile";

export interface ConnectDeviceInfo {
  deviceId: string;
  deviceName: string;
  deviceKind: ConnectDeviceKind;
  lastSeenMs: number;
  state?: ConnectRemoteState | null;
}

export interface ConnectRemoteState {
  deviceId: string;
  deviceName: string;
  deviceKind: ConnectDeviceKind;
  track: Track | null;
  queue: Track[];
  queueIndex: number;
  isPlaying: boolean;
  positionSecs: number;
  durationSecs: number;
  volume: number;
  isShuffled: boolean;
  repeatMode: RepeatMode;
  sentAtMs: number;
}

export type ConnectCommand =
  | { action: "toggle_play" }
  | { action: "play" }
  | { action: "pause" }
  | { action: "next" }
  | { action: "previous" }
  | { action: "seek"; positionSecs: number }
  | { action: "set_volume"; volume: number }
  | { action: "toggle_shuffle" }
  | { action: "cycle_repeat" }
  | { action: "play_queue"; tracks: Track[]; index: number; startPositionSecs?: number }
  | { action: "play_index"; index: number }
  | { action: "add_to_queue"; track: Track }
  | { action: "play_next"; track: Track };

export type ConnectMessage =
  | {
      type: "announce";
      deviceId: string;
      deviceName: string;
      deviceKind: ConnectDeviceKind;
      sentAtMs: number;
    }
  | {
      type: "offline";
      deviceId: string;
      sentAtMs: number;
    }
  | {
      type: "request_state";
      senderId: string;
      sentAtMs: number;
    }
  | ({
      type: "state";
      senderId: string;
    } & ConnectRemoteState)
  | {
      type: "command";
      targetDeviceId: string;
      senderId: string;
      senderName: string;
      payload: ConnectCommand;
      sentAtMs: number;
    };

export interface ConnectEvents {
  onConnected: () => void;
  onStatusChange: (
    status: "connecting" | "connected" | "reconnecting" | "error",
    detail?: string
  ) => void;
  onMessage: (msg: ConnectMessage) => void;
}

export function generateConnectCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `LSC-${code}`;
}

export function normalizeConnectCode(input: string): string {
  const cleaned = input.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (cleaned.startsWith("LSC") && cleaned.length === 9) {
    return `LSC-${cleaned.slice(3)}`;
  }
  if (cleaned.length === 6) {
    return `LSC-${cleaned}`;
  }
  return input.trim().toUpperCase();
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

async function sha256Bytes(text: string): Promise<Uint8Array> {
  const data = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return new Uint8Array(hash);
}

async function deriveConnectCrypto(connectCode: string): Promise<{ topic: string; key: CryptoKey }> {
  const normalized = normalizeConnectCode(connectCode);
  const topicHash = await sha256Bytes(`liquidsonic-connect-topic-v1:${normalized}`);
  const topicHex = Array.from(topicHash.slice(0, 14))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const topic = `liquidsonic/connect/v1/${topicHex}`;

  const keyMaterial = await sha256Bytes(`liquidsonic-connect-aes256-v1:${normalized}`);
  const key = await crypto.subtle.importKey(
    "raw",
    keyMaterial.buffer as ArrayBuffer,
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"]
  );
  return { topic, key };
}

async function encryptPayload(key: CryptoKey, msg: ConnectMessage): Promise<string> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const plain = new TextEncoder().encode(JSON.stringify(msg));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain);
  return JSON.stringify({
    v: 1,
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipher)),
  });
}

async function decryptPayload(key: CryptoKey, raw: string): Promise<ConnectMessage | null> {
  try {
    const parsed = JSON.parse(raw) as { v?: number; iv?: string; ct?: string };
    if (parsed.v !== 1 || !parsed.iv || !parsed.ct) return null;
    const iv = base64ToBytes(parsed.iv);
    const ct = base64ToBytes(parsed.ct);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
      key,
      ct.buffer as ArrayBuffer
    );
    const text = new TextDecoder().decode(plain);
    return JSON.parse(text) as ConnectMessage;
  } catch {
    return null;
  }
}

export class ConnectClient {
  private connectCode: string;
  private relayUrl: string;
  private events: ConnectEvents;
  private mqttClient: MqttClient | null = null;
  private ws: WebSocket | null = null;
  private topic = "";
  private cryptoKey: CryptoKey | null = null;
  private closed = false;
  private wsReconnectTimer: number | null = null;

  constructor(connectCode: string, relayUrl: string, events: ConnectEvents) {
    this.connectCode = normalizeConnectCode(connectCode);
    this.relayUrl = relayUrl.trim();
    this.events = events;
  }

  public async connect(): Promise<void> {
    this.closed = false;
    this.events.onStatusChange("connecting");
    const derived = await deriveConnectCrypto(this.connectCode);
    this.topic = derived.topic;
    this.cryptoKey = derived.key;

    if (this.relayUrl) {
      this.connectCustomWebSocket(this.relayUrl);
    } else {
      await this.connectMqtt(0);
    }
  }

  private async connectMqtt(brokerIndex: number): Promise<void> {
    if (this.closed) return;
    const brokerUrl = DEFAULT_MQTT_BROKERS[brokerIndex % DEFAULT_MQTT_BROKERS.length];

    try {
      const mqttModule = await import("mqtt");
      const mqttConnect =
        mqttModule.default?.connect ?? (mqttModule as unknown as { connect: typeof mqttModule.connect }).connect;

      let settled = false;
      const client = mqttConnect(brokerUrl, {
        clientId: `lsc_${Math.random().toString(16).slice(2, 10)}`,
        clean: true,
        connectTimeout: 9000,
        reconnectPeriod: 3500,
        keepalive: 30,
      });
      this.mqttClient = client;

      const fallbackTimer = window.setTimeout(() => {
        if (!settled && !this.closed && brokerIndex + 1 < DEFAULT_MQTT_BROKERS.length) {
          settled = true;
          try {
            client.end(true);
          } catch {
            // ignore
          }
          void this.connectMqtt(brokerIndex + 1);
        }
      }, 9500);

      client.on("connect", () => {
        if (this.closed) return;
        settled = true;
        window.clearTimeout(fallbackTimer);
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
        if (!this.closed) {
          this.events.onStatusChange("reconnecting");
        }
      });

      client.on("error", (err) => {
        if (!this.closed && settled) {
          this.events.onStatusChange("error", err?.message || "Connect relay error");
        }
      });

      client.on("message", async (_topic, payload) => {
        if (this.closed || !this.cryptoKey) return;
        const msg = await decryptPayload(this.cryptoKey, payload.toString());
        if (msg) {
          this.events.onMessage(msg);
        }
      });
    } catch (err) {
      if (brokerIndex + 1 < DEFAULT_MQTT_BROKERS.length) {
        await this.connectMqtt(brokerIndex + 1);
      } else {
        this.events.onStatusChange("error", err instanceof Error ? err.message : String(err));
      }
    }
  }

  private connectCustomWebSocket(url: string) {
    if (this.closed) return;
    try {
      const sep = url.includes("?") ? "&" : "?";
      const fullUrl = `${url}${sep}room=${encodeURIComponent(this.topic)}`;
      const ws = new WebSocket(fullUrl);
      this.ws = ws;

      ws.onopen = () => {
        if (this.closed) return;
        this.events.onStatusChange("connected");
        this.events.onConnected();
      };

      ws.onmessage = async (evt) => {
        if (this.closed || !this.cryptoKey || typeof evt.data !== "string") return;
        const msg = await decryptPayload(this.cryptoKey, evt.data);
        if (msg) {
          this.events.onMessage(msg);
        }
      };

      ws.onclose = () => {
        if (this.closed) return;
        this.events.onStatusChange("reconnecting");
        this.wsReconnectTimer = window.setTimeout(() => {
          this.connectCustomWebSocket(url);
        }, 3000);
      };

      ws.onerror = () => {
        if (!this.closed) {
          this.events.onStatusChange("error", "WebSocket relay error");
        }
      };
    } catch (err) {
      this.events.onStatusChange("error", err instanceof Error ? err.message : String(err));
    }
  }

  public async send(msg: ConnectMessage): Promise<void> {
    if (this.closed || !this.cryptoKey) return;
    const encrypted = await encryptPayload(this.cryptoKey, msg);
    if (this.mqttClient && this.mqttClient.connected) {
      this.mqttClient.publish(this.topic, encrypted, { qos: 0 });
    } else if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(encrypted);
    }
  }

  public disconnect(): void {
    this.closed = true;
    if (this.wsReconnectTimer !== null) {
      window.clearTimeout(this.wsReconnectTimer);
      this.wsReconnectTimer = null;
    }
    if (this.mqttClient) {
      try {
        this.mqttClient.end(true);
      } catch {
        // ignore
      }
      this.mqttClient = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
