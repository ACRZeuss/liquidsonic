import { WebSocketServer } from "ws";

const PORT = Number(process.env.PORT || 8765);
const wss = new WebSocketServer({ port: PORT });

/** @type {Map<string, Set<import("ws").WebSocket>>} */
const rooms = new Map();

wss.on("connection", (ws, req) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const room = url.searchParams.get("room") || "default";

  if (!rooms.has(room)) {
    rooms.set(room, new Set());
  }
  const peers = rooms.get(room);
  peers.add(ws);

  ws.on("message", (data) => {
    const text = data.toString("utf8");
    for (const peer of peers) {
      if (peer !== ws && peer.readyState === 1) {
        peer.send(text);
      }
    }
  });

  ws.on("close", () => {
    peers.delete(ws);
    if (peers.size === 0) {
      rooms.delete(room);
    }
  });
});

console.log(`LiquidSonic Jam Relay listening on ws://0.0.0.0:${PORT}`);
