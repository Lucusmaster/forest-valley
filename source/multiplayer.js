export const DEFAULT_ROOM = "valley-public-01";
export const PEER_TIMEOUT = 8000;
const channelName = room => `xinyu-valley-room:${room}`;
const realmEvents = new Set(["realm-water", "realm-mirror", "realm-brazier", "realm-seal", "realm-star-chamber", "weather-change"]);
const events = new Set([...realmEvents, "call", "wave", "light-offer", "light-accept", "companion-offer", "companion-accept", "chat", "instrument-note", "ritual"]);
const weathers = new Set(["sunny", "cloudy", "rain", "wind", "fog", "thunder"]);
const rituals = new Set(["boat", "river-lantern", "sky-lantern", "bamboo", "skip", "mushroom", "fish"]);
const instruments = new Set(["kalimba", "flute", "harp", "ocarina", "handpan"]);
const short = (value, length) => typeof value === "string" ? value.trim().slice(0, length) : "";
const position = value => Number.isFinite(value) && Math.abs(value) <= 1000;
export const normalizeRoom = value => short(value, 48).normalize("NFKC").toLowerCase().slice(0, 48) || DEFAULT_ROOM;

export class ValleyMultiplayerTransport {
  connect() { return false; }
  send() { return false; }
  close() {}
}

export class BroadcastChannelTransport extends ValleyMultiplayerTransport {
  constructor(Channel = globalThis.BroadcastChannel) { super(); this.Channel = Channel; }
  connect(room, receive) {
    this.close();
    if (!this.Channel) return false;
    try {
      this.channel = new this.Channel(channelName(room));
      this.channel.onmessage = event => receive(event.data);
      return true;
    } catch { return false; }
  }
  send(message) {
    if (!this.channel) return false;
    try { this.channel.postMessage(message); return true; } catch { return false; }
  }
  close() { if (this.channel) { this.channel.onmessage = null; this.channel.close(); this.channel = null; } }
}

export function buildRoomWsUrl(baseUrl, room, peerId) {
  const trimmed = short(baseUrl, 256);
  if (!trimmed) return "";
  try {
    const normalized = trimmed.replace(/^http(s?):\/\//i, "ws$1://");
    const url = new URL(normalized);
    if (url.protocol !== "ws:" && url.protocol !== "wss:") return "";
    const basePath = url.pathname.replace(/\/+$/, "");
    url.pathname = basePath.endsWith("/room")
      ? `${basePath}/${encodeURIComponent(room)}`
      : `${basePath}/room/${encodeURIComponent(room)}`;
    if (peerId) url.searchParams.set("peer", peerId);
    return url.toString();
  } catch {
    return "";
  }
}

export class WebSocketRoomTransport extends ValleyMultiplayerTransport {
  constructor(url, { Socket = globalThis.WebSocket, setTimer = globalThis.setTimeout, clearTimer = globalThis.clearTimeout, pingMs = 25000 } = {}) {
    super();
    this.url = url;
    this.Socket = Socket;
    /* 浏览器里 setTimeout 一旦被当作对象方法调用（this 不是 window）就抛 Illegal invocation，
       所以这里统一包成闭包再保存，别把原生函数直接挂在实例上。 */
    this.setTimer = typeof setTimer === "function" ? (fn, ms) => setTimer(fn, ms) : null;
    this.clearTimer = typeof clearTimer === "function" ? id => clearTimer(id) : null;
    this.pingMs = pingMs;
    this.kind = "ws";
    this.status = "idle";
    this.socket = null;
    this.queue = [];
    this.attempt = 0;
    this.reconnectTimer = null;
    this.pingTimer = null;
    this.closed = false;
  }
  connect(room, receive, { peerId = "", onOpen, onStatus } = {}) {
    this.close();
    const targetUrl = buildRoomWsUrl(this.url, room, peerId);
    if (!targetUrl || typeof this.Socket !== "function") return false;
    this.room = room;
    this.peerId = peerId;
    this.targetUrl = targetUrl;
    this.receive = receive;
    this.onOpen = onOpen;
    this.onStatus = onStatus;
    this.closed = false;
    this.attempt = 0;
    this.openSocket();
    return true;
  }
  setStatus(next) {
    if (this.status === next) return;
    this.status = next;
    this.onStatus?.(next);
  }
  openSocket() {
    if (this.closed || !this.targetUrl) return;
    this.setStatus(this.attempt > 0 ? "reconnecting" : "connecting");
    let ws;
    try { ws = new this.Socket(this.targetUrl); } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = ws;
    ws.onopen = () => {
      if (this.closed || this.socket !== ws) return;
      this.attempt = 0;
      this.setStatus("open");
      while (this.queue.length) {
        const msg = this.queue.shift();
        try { ws.send(msg); } catch { break; }
      }
      this.send({ type: "ping", clientSentMs: Date.now() });
      this.startPing();
      this.onOpen?.();
    };
    ws.onmessage = event => {
      if (this.closed || this.socket !== ws || typeof event.data !== "string") return;
      try {
        const parsed = JSON.parse(event.data);
        this.receive?.(parsed);
      } catch {}
    };
    ws.onclose = event => {
      if (this.socket === ws) this.socket = null;
      this.stopPing();
      if (this.closed) return;
      if (event?.code === 4001 || event?.code === 4002) {
        this.setStatus("closed");
        return;
      }
      this.scheduleReconnect();
    };
    ws.onerror = () => {};
  }
  startPing() {
    this.stopPing();
    if (!this.pingMs || typeof this.setTimer !== "function") return;
    const schedule = () => {
      this.pingTimer = this.setTimer(() => {
        if (this.closed || !this.socket || this.socket.readyState !== 1) return;
        try { this.socket.send(JSON.stringify({ type: "ping", clientSentMs: Date.now() })); } catch {}
        schedule();
      }, this.pingMs);
    };
    schedule();
  }
  stopPing() {
    if (this.pingTimer) { this.clearTimer?.(this.pingTimer); this.pingTimer = null; }
  }
  scheduleReconnect() {
    if (this.closed || this.reconnectTimer || typeof this.setTimer !== "function") return;
    const delay = Math.min(10000, 1000 * 2 ** Math.min(4, this.attempt++));
    this.setStatus("reconnecting");
    this.reconnectTimer = this.setTimer(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delay);
  }
  send(message) {
    if (this.closed) return false;
    let encoded;
    try { encoded = JSON.stringify(message); } catch { return false; }
    if (this.socket && this.socket.readyState === 1) {
      try { this.socket.send(encoded); return true; } catch { return false; }
    }
    if (this.queue.length < 8) this.queue.push(encoded);
    return true;
  }
  close() {
    this.closed = true;
    this.stopPing();
    if (this.reconnectTimer) { this.clearTimer?.(this.reconnectTimer); this.reconnectTimer = null; }
    this.queue.length = 0;
    if (this.socket) {
      const ws = this.socket;
      this.socket = null;
      ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
      try { ws.close(1000, "client_leave"); } catch {}
    }
    this.receive = null;
    this.setStatus("closed");
  }
}

function decode(data) {
  if (!data || typeof data !== "object") return null;
  const peerId = short(data.peerId, 64), { type, ts } = data;
  if (!peerId || !Number.isFinite(ts)) return null;
  const base = { type, peerId, ts };
  if (type === "hello" || type === "leave") return base;
  if (type === "state") {
    const { x, y, z, yaw, pitch, speed, appearance } = data;
    if (![x, y, z, yaw, pitch, speed].every(position)) return null;
    return { ...base, name: short(data.name, 16) || "溪谷旅人", x, y, z, yaw, pitch, speed: Math.max(0, Math.min(12, speed)),
      pose: data.pose === "sit" || data.pose === "walk" ? data.pose : "idle", grounded: data.grounded !== false,
      realmId: data.realmId === "waterfall_secret" ? "waterfall_secret" : "valley",
      seatId: short(data.seatId, 40), zone: short(data.zone, 32), dnd: data.dnd === true,
      appearance: { modelId: short(appearance?.modelId, 48), paletteId: short(appearance?.paletteId, 24),
        trimStyle: [0, 1, 2].includes(appearance?.trimStyle) ? appearance.trimStyle : 0 } };
  }
  if (type === "call") return { ...base, strength: data.strength === 2 ? 2 : 1 };
  if (type === "wave") return base;
  if (type === "instrument-note" && instruments.has(data.instrument) && Number.isInteger(data.midi) && data.midi >= 24 && data.midi <= 108) {
    return { ...base, midi: data.midi, instrument: data.instrument, ...(Number.isSafeInteger(data.beat) ? { beat: data.beat } : {}) };
  }
  if (type === "ritual" && rituals.has(data.ritual) && [data.x, data.y, data.z].every(position)) {
    return { ...base, ritual: data.ritual, x: data.x, y: data.y, z: data.z, variant: data.variant === true,
      fromX: position(data.fromX) ? data.fromX : null, fromZ: position(data.fromZ) ? data.fromZ : null,
      count: Math.max(1, Math.min(12, Math.trunc(Number.isFinite(data.count) ? data.count : 1))) };
  }
  if (type === "realm-water" && [0, 1, 2].includes(data.level)) return { ...base, level: data.level };
  if (type === "realm-mirror" && Number.isInteger(data.mirrorId) && data.mirrorId >= 0 && data.mirrorId < 6 && Number.isFinite(data.angle)) {
    return { ...base, mirrorId: data.mirrorId, angle: data.angle };
  }
  if (type === "realm-brazier" && /^west_brazier_[1-3]$/.test(data.brazierId)) return { ...base, brazierId: data.brazierId };
  if (type === "realm-seal" && ["eastTide", "westMist", "northEcho"].includes(data.seal)) return { ...base, seal: data.seal };
  if (type === "realm-star-chamber") return base;
  if (type === "weather-change" && weathers.has(data.weather)) {
    return { ...base, weather: data.weather, ...(data.weatherState && typeof data.weatherState === "object" ? { weatherState: data.weatherState } : {}) };
  }
  const target = short(data.target, 64);
  if (type === "chat" && (data.scope === "bench" || data.scope === "companion")) {
    return { ...base, target, scope: data.scope, seatGroup: short(data.seatGroup, 24), text: short(data.text, 100) };
  }
  if (events.has(type) && (type.startsWith("light-") || type.startsWith("companion-")) && target) {
    const token = short(data.token, 64);
    if (token) return { ...base, target, token };
  }
  return null;
}

export class ValleyMultiplayer {
  constructor({ state, onState, onLeave, onEvent, onSync, clock = Date.now, peerId = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2), transportFactory, ws, Channel, lifecycle = globalThis.window } = {}) {
    Object.assign(this, { state, onState, onLeave, onEvent, onSync, clock, peerId, transportFactory, ws, Channel, lifecycle });
    this.peers = new Map();
    this.lastSent = -Infinity;
    this.enabled = false;
    this.hide = () => this.disconnect();
    this.show = event => { if (event.persisted && this.enabled) this.connect(); };
    lifecycle?.addEventListener("pagehide", this.hide);
    lifecycle?.addEventListener("pageshow", this.show);
  }
  configure({ enabled = true, room = DEFAULT_ROOM, ws } = {}) {
    room = normalizeRoom(room);
    const nextWs = ws !== undefined ? short(ws, 256) : this.ws;
    if (this.enabled === enabled && this.room === room && this.ws === nextWs) return;
    this.disconnect();
    this.enabled = enabled;
    this.room = room;
    this.ws = nextWs;
    if (enabled) this.connect();
  }
  connect() {
    if (this.transport) return;
    const receive = data => this.receive(data);
    const preferred = this.transportFactory?.(this.ws) ?? (this.ws ? new WebSocketRoomTransport(this.ws) : null);
    const local = new BroadcastChannelTransport(this.Channel);
    const wsOpts = {
      peerId: this.peerId,
      onOpen: () => { this.send("hello"); this.tick(true); },
      onStatus: status => { this.onStatus?.(status, this.transport?.kind ?? "local"); },
    };
    this.transport = preferred?.connect(this.room, receive, wsOpts) ? preferred : local.connect(this.room, receive) ? local : null;
    if (!this.transport) return;
    this.onStatus?.(this.transport.status ?? "open", this.transport.kind ?? "local");
    this.send("hello");
    this.tick(true);
  }
  connectionInfo() {
    if (!this.transport) return { kind: "offline", status: "closed" };
    return { kind: this.transport.kind ?? "local", status: this.transport.status ?? "open" };
  }
  send(type, payload = {}) {
    if (!this.transport) return false;
    const ts = Math.max(this.clock(), (this.lastWireTs ?? -Infinity) + 1);
    if (!this.transport.send({ ...payload, type, peerId: this.peerId, ts })) return false;
    this.lastWireTs = ts;
    return true;
  }
  event(type, payload) { return events.has(type) && this.send(type, payload); }
  tick(force = false) {
    const now = this.clock();
    for (const [id, peer] of this.peers) if (now - peer.seen >= PEER_TIMEOUT) this.leave(id);
    if (!this.transport) return;
    const state = this.state?.();
    if (!state) return;
    const previous = this.lastState;
    const changed = !previous || state.pose !== previous.pose || state.seatId !== previous.seatId || state.dnd !== previous.dnd || state.zone !== previous.zone || state.realmId !== previous.realmId;
    const moving = previous && (state.speed > .04 || Math.hypot(state.x - previous.x, state.y - previous.y, state.z - previous.z) > .008 || Math.abs(state.yaw - previous.yaw) > .008 || Math.abs(state.pitch - previous.pitch) > .008);
    if (force || changed || now - this.lastSent >= (moving ? 100 : 1000)) {
      if (this.send("state", state)) { this.lastSent = now; this.lastState = state; }
    }
  }
  receive(raw) {
    if (this.transport?.kind === "ws" && (raw?.type === "pong" || raw?.type === "room-sync" || raw?.type === "weather-rejected")) {
      this.onSync?.(raw);
      return;
    }
    const data = decode(raw);
    if (!data || data.peerId === this.peerId || (data.target && data.target !== this.peerId)) return;
    const id = data.peerId, now = this.clock(), peer = this.peers.get(id);
    if (data.type === "hello") { this.tick(true); return; }
    if (data.type === "leave") { this.leave(id); return; }
    if (data.type === "state") {
      if (peer && peer.state.ts > data.ts) return;
      if (!peer && this.peers.size >= 64) return;
      this.peers.set(id, { state: data, seen: now });
      this.onState?.(data, now);
    } else if (realmEvents.has(data.type) || peer && now - peer.seen < PEER_TIMEOUT) this.onEvent?.(data, peer?.state, now);
  }
  leave(id) { if (this.peers.delete(id)) this.onLeave?.(id); }
  disconnect() {
    this.send("leave");
    this.transport?.close();
    this.transport = null;
    for (const id of this.peers.keys()) this.leave(id);
    this.lastState = null;
  }
  dispose() {
    this.disconnect();
    this.lifecycle?.removeEventListener("pagehide", this.hide);
    this.lifecycle?.removeEventListener("pageshow", this.show);
  }
}
