/**
 * server/valley-room/room-core.mjs
 * Zero-dependency room hub for Forest Valley multiplayer.
 * Extends existing ValleyRoomHub with:
 * 1. Shared Room Beat Clock (72 BPM D-minor pentatonic) for beat-quantized handpan jamming
 * 2. Per-peer instrument-note rate limiting (max 6 notes / sec)
 * 3. Shared Secret Realm puzzle state sync (water level, mirrors, braziers, seals)
 */

export const MAX_PEERS_PER_ROOM = 12;
export const MAX_MESSAGE_BYTES = 2048;
export const RATE_LIMIT_WINDOW_MS = 1000;
export const RATE_LIMIT_MAX_MSGS = 30;
export const NOTE_RATE_LIMIT_MAX = 6;
export const WEATHER_SLOT_MS = 10 * 60 * 1000;
export const WEATHER_COOLDOWN_MS = 10_000;
export const WEATHER_COOLDOWN_PEERS_THRESHOLD = 3; // Cooldown applies when peers.size > 3

const VALID_WEATHERS = new Set(["sunny", "cloudy", "rain", "wind", "fog", "thunder"]);
const WEATHER_SCHEDULE = [
  "sunny", "cloudy", "wind", "sunny",
  "rain", "fog", "cloudy", "sunny",
  "thunder", "rain", "fog", "sunny",
];

export function computeScheduledWeather(nowMs) {
  const slot = Math.floor(Math.max(0, nowMs) / WEATHER_SLOT_MS);
  return WEATHER_SCHEDULE[slot % WEATHER_SCHEDULE.length];
}

export const ALLOWED_TYPES = new Set([
  "hello",
  "leave",
  "state",
  "call",
  "wave",
  "light-offer",
  "light-accept",
  "companion-offer",
  "companion-accept",
  "chat",
  "instrument-note",
  "ritual",
  "ping",
  // Room-wide unified weather sync
  "weather-change",
  // Secret Realm collaborative puzzle events
  "realm-water",
  "realm-mirror",
  "realm-brazier",
  "realm-seal",
  "realm-star-chamber",
]);

export function sanitizeRoomId(raw) {
  const clean = typeof raw === "string" ? raw.trim().normalize("NFKC").toLowerCase().replace(/[^a-z0-9_一-龥-]/g, "").slice(0, 48) : "";
  return clean || "valley-public-01";
}

export function sanitizePeerId(raw) {
  const cleaned = typeof raw === "string" ? raw.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) : "";
  if (cleaned) return cleaned;
  return `peer_${Math.random().toString(36).slice(2, 10)}`;
}

const encoder = new TextEncoder();

export class ValleyRoomHub {
  constructor({ maxPeers = MAX_PEERS_PER_ROOM, now = Date.now, bpm = 72, scale = "D_minor_pentatonic" } = {}) {
    this.maxPeers = maxPeers;
    this.now = now;
    this.peers = new Map();
    this.jamClock = {
      bpm,
      scale,
      anchorServerMs: this.now(),
    };
    this.realmState = {
      waterLevel: 1,
      mirrorAngles: [0, 45, 90, 180, 225, 315],
      litBraziers: [],
      sealsUnlocked: {
        eastTide: false,
        westMist: false,
        northEcho: false,
      },
      starChamberOpened: false,
    };
    const initNow = this.now();
    this.weatherState = {
      current: computeScheduledWeather(initNow),
      updatedAt: initNow,
      manualSlot: -1,
      cooldownUntil: 0,
    };
  }

  getWeatherSnapshot(now = this.now()) {
    const slot = Math.floor(Math.max(0, now) / WEATHER_SLOT_MS);
    if (this.weatherState.manualSlot !== slot) {
      const scheduled = computeScheduledWeather(now);
      if (this.weatherState.current !== scheduled) {
        this.weatherState.current = scheduled;
        this.weatherState.updatedAt = now;
      }
      this.weatherState.manualSlot = -1;
    }
    const cooldownActive = this.peers.size > WEATHER_COOLDOWN_PEERS_THRESHOLD;
    const cooldownMs = cooldownActive ? Math.max(0, this.weatherState.cooldownUntil - now) : 0;
    return {
      current: this.weatherState.current,
      updatedAt: this.weatherState.updatedAt,
      peerCount: this.peers.size,
      cooldownUntil: cooldownActive ? this.weatherState.cooldownUntil : 0,
      cooldownMs,
    };
  }

  get size() {
    return this.peers.size;
  }

  sendJson(socket, payload) {
    if (!socket || typeof socket.send !== "function") return;
    try {
      socket.send(typeof payload === "string" ? payload : JSON.stringify(payload));
    } catch {
      // Ignore broken pipes; close handler cleans up peer
    }
  }

  join(rawPeerId, socket) {
    const id = sanitizePeerId(rawPeerId);
    const now = this.now();

    if (!this.peers.has(id) && this.peers.size >= this.maxPeers) {
      this.sendJson(socket, { type: "room-full", maxPeers: this.maxPeers, ts: now });
      try { socket.close?.(4001, "room_full"); } catch {}
      return null;
    }

    const existing = this.peers.get(id);
    if (existing && existing.socket !== socket) {
      try { existing.socket.close?.(4002, "replaced"); } catch {}
    }

    this.peers.set(id, {
      socket,
      lastStateJson: null,
      msgCount: 0,
      noteCount: 0,
      windowStart: now,
    });

    // Send room beat clock + current secret realm & weather snapshot immediately on join
    this.sendJson(socket, {
      type: "room-sync",
      serverNow: now,
      jamClock: this.jamClock,
      realmState: this.realmState,
      weatherState: this.getWeatherSnapshot(now),
      ts: now,
    });

    // Replay cached peer states to the newcomer
    for (const [otherId, peer] of this.peers.entries()) {
      if (otherId !== id && peer.lastStateJson) {
        this.sendJson(socket, peer.lastStateJson);
      }
    }

    return id;
  }

  handleMessage(peerId, rawText) {
    const sender = this.peers.get(peerId);
    if (!sender) return false;
    if (typeof rawText !== "string" || !rawText.length || encoder.encode(rawText).byteLength > MAX_MESSAGE_BYTES) {
      return false;
    }

    const now = this.now();
    if (now - sender.windowStart >= RATE_LIMIT_WINDOW_MS) {
      sender.windowStart = now;
      sender.msgCount = 0;
      sender.noteCount = 0;
    }
    sender.msgCount += 1;
    if (sender.msgCount > RATE_LIMIT_MAX_MSGS) return false;

    let data;
    try {
      data = JSON.parse(rawText);
    } catch {
      return false;
    }
    if (!data || typeof data !== "object" || !ALLOWED_TYPES.has(data.type)) return false;

    if (data.type === "ping") {
      this.sendJson(sender.socket, {
        type: "pong",
        clientSentMs: typeof data.clientSentMs === "number" ? data.clientSentMs : null,
        serverNow: now,
        jamClock: this.jamClock,
        realmState: this.realmState,
        weatherState: this.getWeatherSnapshot(now),
        ts: now,
      });
      return true;
    }

    if (data.type === "leave") {
      this.leave(peerId);
      return true;
    }

    // Anti-spam throttle specifically for musical notes
    if (data.type === "instrument-note") {
      sender.noteCount += 1;
      if (sender.noteCount > NOTE_RATE_LIMIT_MAX) return false;
    }

    // Apply authoritative secret realm state updates
    if (data.type === "realm-water") {
      const level = Number(data.level);
      if (level !== 0 && level !== 1 && level !== 2) return false;
      this.realmState.waterLevel = data.level = level;
    } else if (data.type === "realm-mirror") {
      const idx = Number(data.mirrorId);
      const angle = Number(data.angle);
      if (!Number.isInteger(idx) || idx < 0 || idx >= this.realmState.mirrorAngles.length || !Number.isFinite(angle)) {
        return false;
      }
      this.realmState.mirrorAngles[idx] = ((Math.round(angle) % 360) + 360) % 360;
      data.mirrorId = idx;
      data.angle = this.realmState.mirrorAngles[idx];
    } else if (data.type === "realm-brazier") {
      const bid = String(data.brazierId ?? "").slice(0, 32);
      if (!/^west_brazier_[1-3]$/.test(bid)) return false;
      if (!this.realmState.litBraziers.includes(bid)) {
        this.realmState.litBraziers.push(bid);
      }
      data.brazierId = bid;
    } else if (data.type === "realm-seal") {
      const seal = String(data.seal ?? "");
      if (Object.hasOwn(this.realmState.sealsUnlocked, seal)) {
        this.realmState.sealsUnlocked[seal] = true;
      } else {
        return false;
      }
    } else if (data.type === "realm-star-chamber") {
      this.realmState.starChamberOpened = true;
    } else if (data.type === "weather-change") {
      const nextWeather = typeof data.weather === "string" ? data.weather.trim().toLowerCase() : "";
      if (!VALID_WEATHERS.has(nextWeather)) return false;
      const needCooldown = this.peers.size > WEATHER_COOLDOWN_PEERS_THRESHOLD;
      if (needCooldown && now < this.weatherState.cooldownUntil) {
        this.sendJson(sender.socket, {
          type: "weather-rejected",
          reason: "cooldown",
          remainingMs: this.weatherState.cooldownUntil - now,
          weatherState: this.getWeatherSnapshot(now),
          ts: now,
        });
        return false;
      }
      this.weatherState.current = nextWeather;
      this.weatherState.updatedAt = now;
      this.weatherState.manualSlot = Math.floor(Math.max(0, now) / WEATHER_SLOT_MS);
      this.weatherState.cooldownUntil = needCooldown ? now + WEATHER_COOLDOWN_MS : 0;
      data.weather = nextWeather;
      data.weatherState = this.getWeatherSnapshot(now);
    }

    data.peerId = peerId;
    data.ts = typeof data.ts === "number" && Number.isFinite(data.ts) ? data.ts : now;

    const serialized = JSON.stringify(data);
    if (data.type === "state") {
      sender.lastStateJson = serialized;
    }

    const targetId = typeof data.target === "string" && data.target.trim() ? data.target.trim() : null;
    if (targetId) {
      const targetPeer = this.peers.get(targetId);
      if (targetPeer && targetId !== peerId) this.sendJson(targetPeer.socket, serialized);
      return true;
    }

    for (const [otherId, peer] of this.peers.entries()) {
      if (otherId !== peerId) {
        this.sendJson(peer.socket, serialized);
      }
    }
    return true;
  }

  leave(peerId) {
    if (!this.peers.delete(peerId)) return false;
    const msg = JSON.stringify({ type: "leave", peerId, ts: this.now() });
    for (const peer of this.peers.values()) {
      this.sendJson(peer.socket, msg);
    }
    return true;
  }
}
