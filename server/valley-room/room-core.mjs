// Shared room state, validation, anti-spoofing, and routing logic
// Used by both the standalone Node.js server and Cloudflare Workers Durable Object.

export const MAX_PEERS_PER_ROOM = 12;
export const MAX_MESSAGE_BYTES = 2048;
export const RATE_LIMIT_WINDOW_MS = 1000;
export const RATE_LIMIT_MAX_MSGS = 30;

const ALLOWED_TYPES = new Set([
  "hello", "leave", "state", "call", "wave",
  "light-offer", "light-accept", "companion-offer", "companion-accept",
  "chat", "instrument-note", "ritual", "ping",
]);

export function sanitizeRoomId(raw) {
  const clean = typeof raw === "string" ? raw.trim().normalize("NFKC").toLowerCase().replace(/[^a-z0-9_\u4e00-\u9fa5-]/g, "").slice(0, 48) : "";
  return clean || "valley-public-01";
}

export function sanitizePeerId(raw) {
  const clean = typeof raw === "string" ? raw.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) : "";
  return clean || `peer_${Math.random().toString(36).slice(2, 10)}`;
}

export class ValleyRoomHub {
  constructor({ maxPeers = MAX_PEERS_PER_ROOM, now = () => Date.now() } = {}) {
    this.maxPeers = maxPeers;
    this.now = now;
    // peerId -> { send(str), close(code, reason), lastStateJson, msgCount, windowStart }
    this.peers = new Map();
  }

  get size() {
    return this.peers.size;
  }

  join(peerId, socket) {
    const id = sanitizePeerId(peerId);
    if (!this.peers.has(id) && this.peers.size >= this.maxPeers) {
      try {
        socket.send(JSON.stringify({ type: "room-full", maxPeers: this.maxPeers, ts: this.now() }));
        socket.close(4001, "room_full");
      } catch {}
      return null;
    }
    // Replace stale socket for the same peerId if reconnecting
    const prev = this.peers.get(id);
    if (prev && prev.socket !== socket) {
      try { prev.socket.close(4002, "replaced"); } catch {}
    }
    const record = { socket, lastStateJson: null, msgCount: 0, windowStart: this.now() };
    this.peers.set(id, record);

    // Replay cached states of existing peers to newcomer immediately
    for (const [otherId, other] of this.peers) {
      if (otherId !== id && other.lastStateJson) {
        try { socket.send(other.lastStateJson); } catch {}
      }
    }
    return id;
  }

  handleMessage(peerId, rawText) {
    const sender = this.peers.get(peerId);
    if (!sender) return false;
    if (typeof rawText !== "string" || rawText.length === 0 || rawText.length > MAX_MESSAGE_BYTES) return false;

    const now = this.now();
    if (now - sender.windowStart >= RATE_LIMIT_WINDOW_MS) {
      sender.windowStart = now;
      sender.msgCount = 0;
    }
    if (++sender.msgCount > RATE_LIMIT_MAX_MSGS) return false;

    let data;
    try { data = JSON.parse(rawText); } catch { return false; }
    if (!data || typeof data !== "object" || !ALLOWED_TYPES.has(data.type)) return false;

    if (data.type === "ping") {
      try { sender.socket.send(JSON.stringify({ type: "pong", ts: now })); } catch {}
      return true;
    }

    // Stamp authoritative peerId and numeric ts to prevent spoofing
    data.peerId = peerId;
    if (!Number.isFinite(data.ts)) data.ts = now;

    if (data.type === "leave") {
      this.leave(peerId);
      return true;
    }

    const encoded = JSON.stringify(data);
    if (data.type === "state") {
      sender.lastStateJson = encoded;
    }

    // Private targeted delivery (light-offer/accept, companion-offer/accept, bench/companion chat)
    if (typeof data.target === "string" && data.target) {
      const recipient = this.peers.get(data.target);
      if (recipient && data.target !== peerId) {
        try { recipient.socket.send(encoded); } catch {}
      }
      return true;
    }

    // Broadcast to all other peers in the room
    for (const [otherId, other] of this.peers) {
      if (otherId === peerId) continue;
      try { other.socket.send(encoded); } catch {}
    }
    return true;
  }

  leave(peerId) {
    if (!this.peers.delete(peerId)) return false;
    const leaveMsg = JSON.stringify({ type: "leave", peerId, ts: this.now() });
    for (const other of this.peers.values()) {
      try { other.socket.send(leaveMsg); } catch {}
    }
    return true;
  }
}
