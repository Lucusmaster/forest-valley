// Zero-dependency Node.js RFC 6455 WebSocket room server for 《心屿·林间溪谷》
// Run: node server/valley-room/node-server.mjs (default port 8787, override with PORT=...)

import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ValleyRoomHub, MAX_MESSAGE_BYTES, sanitizePeerId, sanitizeRoomId } from "./room-core.mjs";

const WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const AUTH_UPSTREAM = (process.env.AUTH_UPSTREAM || "https://xinyu-auth.lucus-xinyu.workers.dev").replace(/\/+$/, "");
const MAX_AUTH_BODY_BYTES = 16 * 1024;
const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SERVER_DIR, "../..");
const DEFAULT_PROTECTED_ASSETS_DIR = path.join(SERVER_DIR, "protected-assets");
const DEFAULT_DEV_KEY_PATH = path.join(REPO_ROOT, ".xiandeng-dev-key");
const DEFAULT_WORLD_DIR = path.join(REPO_ROOT, "world");
const DEFAULT_TAROT_FACE_DIR = path.join(REPO_ROOT, "xinyu-publish", "cards", "assets", "tarot67", "face");
const AVATAR_TICKET_TTL_MS = 30_000;
const HEX_64_RE = /^[0-9a-fA-F]{64}$/;
const PROTECTED_AVATAR_FILES = Object.freeze({
  "xiandeng": "xiandeng_star_veil.xya",
  "xiandeng-star-veil": "xiandeng_star_veil.xya",
  "xiandeng-base": "xiandeng.xya",
});
const STATIC_MIME = Object.freeze({
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".wasm": "application/wasm",
  ".hdr": "application/octet-stream",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".txt": "text/plain; charset=utf-8",
  ".glb": "model/gltf-binary",
});

function parseAllowedOrigins(extraOrigins) {
  const set = new Set();
  const raw = process.env.AVATAR_ALLOWED_ORIGINS || "";
  for (const item of raw.split(",")) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    try { set.add(new URL(trimmed).origin); } catch {}
  }
  if (Array.isArray(extraOrigins)) {
    for (const item of extraOrigins) {
      if (typeof item !== "string" || !item.trim()) continue;
      try { set.add(new URL(item.trim()).origin); } catch {}
    }
  }
  return set;
}

function isLocalHostname(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
}

function extractRequestOrigin(req) {
  const rawOrigin = req.headers.origin;
  if (typeof rawOrigin === "string" && rawOrigin && rawOrigin !== "null") {
    try {
      const parsed = new URL(rawOrigin);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return { origin: parsed.origin, parsed, source: "origin" };
      }
    } catch {
      return null;
    }
  }
  const rawReferer = req.headers.referer;
  if (typeof rawReferer === "string" && rawReferer) {
    try {
      const parsed = new URL(rawReferer);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return { origin: parsed.origin, parsed, source: "referer" };
      }
    } catch {
      return null;
    }
  }
  return null;
}

function isOriginAllowed(originInfo, allowedOrigins) {
  if (!originInfo) return false;
  if (isLocalHostname(originInfo.parsed.hostname)) return true;
  return allowedOrigins.has(originInfo.origin);
}

function isSameOriginRequest(req, originInfo) {
  if (!originInfo) return false;
  const host = typeof req.headers.host === "string" ? req.headers.host.trim().toLowerCase() : "";
  if (host && originInfo.parsed.host.toLowerCase() === host) return true;
  const secFetchSite = typeof req.headers["sec-fetch-site"] === "string" ? req.headers["sec-fetch-site"].toLowerCase() : "";
  return secFetchSite === "same-origin";
}

function createIpRateLimiter({ max = 60, windowMs = 60_000, now = Date.now } = {}) {
  const buckets = new Map();
  return function checkRateLimit(req) {
    const ip = req.socket?.remoteAddress || "unknown";
    const ts = now();
    let entry = buckets.get(ip);
    if (!entry || ts >= entry.resetAt) {
      entry = { count: 0, resetAt: ts + windowMs };
      buckets.set(ip, entry);
    }
    entry.count += 1;
    if (buckets.size > 2048) {
      for (const [k, v] of buckets) {
        if (ts >= v.resetAt) buckets.delete(k);
      }
    }
    return entry.count <= max;
  };
}

function readAssetKeyHex({ assetKeyHex, devKeyPath }) {
  const explicit = assetKeyHex ?? process.env.XIANDENG_ASSET_KEY;
  if (typeof explicit === "string" && HEX_64_RE.test(explicit.trim())) {
    return explicit.trim().toLowerCase();
  }
  try {
    const raw = fs.readFileSync(devKeyPath, "utf8").replace(/^\uFEFF/, "").trim();
    if (HEX_64_RE.test(raw)) return raw.toLowerCase();
  } catch {
    // Dev key file does not exist (e.g. public build without private assets).
  }
  return "";
}

function signAvatarBlob(secret, assetId, exp) {
  return crypto.createHmac("sha256", secret).update(`${assetId}:${exp}`).digest("hex");
}

function verifyAvatarSignature(secret, assetId, exp, sig) {
  if (typeof sig !== "string" || !HEX_64_RE.test(sig)) return false;
  const expected = signAvatarBlob(secret, assetId, exp);
  const actualBuf = Buffer.from(sig.toLowerCase(), "hex");
  const expectedBuf = Buffer.from(expected, "hex");
  return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  res.end(body);
}

function serveStaticFile(req, res, filePath, rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const resolved = path.resolve(filePath);
  if (resolved !== resolvedRoot && !resolved.startsWith(resolvedRoot + path.sep)) {
    res.writeHead(403, { "Cache-Control": "no-store" });
    res.end("Forbidden");
    return;
  }
  const base = path.basename(resolved);
  if (/^xiandeng.*\.glb$/i.test(base) || /\.xya$/i.test(base) || base === ".xiandeng-dev-key") {
    res.writeHead(403, { "Cache-Control": "no-store" });
    res.end("Forbidden");
    return;
  }
  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const contentType = STATIC_MIME[ext] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": String(stat.size),
      "X-Content-Type-Options": "nosniff",
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    const stream = fs.createReadStream(resolved);
    stream.on("error", () => { if (!res.headersSent) res.writeHead(500); res.end(); });
    stream.pipe(res);
  });
}

function readRequestBody(req, limit = MAX_AUTH_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > limit) {
        reject(new Error("payload_too_large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function proxyAuthRequest(req, res, pathname) {
  const origin = req.headers.origin || "*";
  const cors = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors);
    res.end();
    return;
  }
  try {
    const headers = {};
    if (req.headers["content-type"]) headers["Content-Type"] = req.headers["content-type"];
    if (req.headers.authorization) headers["Authorization"] = req.headers.authorization;
    if (req.headers.origin) headers["Origin"] = req.headers.origin;
    const hasBody = req.method !== "GET" && req.method !== "HEAD";
    const body = hasBody ? await readRequestBody(req) : undefined;
    const upstream = await fetch(`${AUTH_UPSTREAM}${pathname}`, {
      method: req.method,
      headers,
      body: hasBody && body && body.length ? body : undefined,
      signal: AbortSignal.timeout(10000),
    });
    const text = await upstream.text();
    res.writeHead(upstream.status, {
      ...cors,
      "Content-Type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(text);
  } catch (err) {
    const status = err && err.message === "payload_too_large" ? 413 : 502;
    res.writeHead(status, { ...cors, "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: status === 413 ? "请求体过大" : "认证服务暂时不可用，请稍后重试" }));
  }
}

function encodeWsFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

function attachWebSocket(socket, onMessage, onClose) {
  let closed = false;
  let buffer = Buffer.alloc(0);

  const api = {
    send(text) {
      if (closed || socket.destroyed) return;
      const payload = Buffer.from(text, "utf8");
      socket.write(encodeWsFrame(0x1, payload));
    },
    close(code = 1000, reason = "") {
      if (closed) return;
      closed = true;
      if (!socket.destroyed) {
        const reasonBuf = Buffer.from(reason, "utf8").subarray(0, 120);
        const body = Buffer.allocUnsafe(2 + reasonBuf.length);
        body.writeUInt16BE(code, 0);
        reasonBuf.copy(body, 2);
        try { socket.end(encodeWsFrame(0x8, body)); } catch {}
      }
      onClose();
    },
  };

  socket.on("data", chunk => {
    if (closed) return;
    buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;
    if (buffer.length > MAX_MESSAGE_BYTES * 8) {
      api.close(1009, "message_too_big");
      return;
    }
    while (buffer.length >= 2) {
      const b0 = buffer[0], b1 = buffer[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let length = b1 & 0x7f;
      let offset = 2;
      if (length === 126) {
        if (buffer.length < 4) return;
        length = buffer.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (buffer.length < 10) return;
        const big = buffer.readBigUInt64BE(2);
        if (big > BigInt(MAX_MESSAGE_BYTES * 4)) {
          api.close(1009, "message_too_big");
          return;
        }
        length = Number(big);
        offset = 10;
      }
      const frameEnd = offset + (masked ? 4 : 0) + length;
      if (buffer.length < frameEnd) return;
      let payload;
      if (masked) {
        const mask = buffer.subarray(offset, offset + 4);
        payload = Buffer.allocUnsafe(length);
        const dataOffset = offset + 4;
        for (let i = 0; i < length; i++) payload[i] = buffer[dataOffset + i] ^ mask[i & 3];
      } else {
        payload = buffer.subarray(offset, frameEnd);
      }
      buffer = buffer.subarray(frameEnd);

      if (opcode === 0x8) {
        api.close(1000, "client_close");
        return;
      }
      if (opcode === 0x9) {
        if (!socket.destroyed) socket.write(encodeWsFrame(0xA, payload));
        continue;
      }
      if (opcode === 0x1) {
        onMessage(payload.toString("utf8"));
      }
    }
  });

  socket.on("close", () => { if (!closed) { closed = true; onClose(); } });
  socket.on("error", () => { if (!closed) { closed = true; onClose(); } });
  return api;
}

export function createValleyRoomServer({
  maxPeers = 12,
  protectedAssetsDir = DEFAULT_PROTECTED_ASSETS_DIR,
  devKeyPath = DEFAULT_DEV_KEY_PATH,
  assetKeyHex,
  ticketSecret,
  ticketTtlMs = AVATAR_TICKET_TTL_MS,
  allowedOrigins: extraAllowedOrigins,
  rateLimitMax = 60,
  rateLimitWindowMs = 60_000,
  now = Date.now,
  serveWorld = process.env.SERVE_WORLD !== "0",
  worldDir = DEFAULT_WORLD_DIR,
} = {}) {
  const rooms = new Map();
  const allowedOrigins = parseAllowedOrigins(extraAllowedOrigins);
  const signingSecret = ticketSecret || process.env.AVATAR_TICKET_SECRET || crypto.randomBytes(32).toString("hex");
  const checkAvatarRateLimit = createIpRateLimiter({ max: rateLimitMax, windowMs: rateLimitWindowMs, now });

  function getRoom(roomId) {
    let hub = rooms.get(roomId);
    if (!hub) {
      hub = new ValleyRoomHub({ maxPeers });
      rooms.set(roomId, hub);
    }
    return hub;
  }

  function hasActiveRoomSession(roomId, peerId) {
    if (!roomId || !peerId) return false;
    const hub = rooms.get(sanitizeRoomId(roomId));
    if (!hub) return false;
    const cleanPeer = sanitizePeerId(peerId);
    return Boolean(hub.peers?.has?.(cleanPeer));
  }

  function avatarCorsHeaders(req, originInfo) {
    if (!originInfo || !req.headers.origin) return { "Vary": "Origin" };
    return {
      "Access-Control-Allow-Origin": originInfo.origin,
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Vary": "Origin",
    };
  }

  async function handleAvatarTicket(req, res, url) {
    const originInfo = extractRequestOrigin(req);
    if (!isOriginAllowed(originInfo, allowedOrigins)) {
      sendJson(res, 403, { error: "forbidden_origin" });
      return;
    }
    const cors = avatarCorsHeaders(req, originInfo);
    if (req.method === "OPTIONS") {
      res.writeHead(204, { ...cors, "Cache-Control": "no-store" });
      res.end();
      return;
    }
    if (req.method !== "POST") {
      sendJson(res, 405, { error: "method_not_allowed" }, cors);
      return;
    }
    if (!checkAvatarRateLimit(req)) {
      sendJson(res, 429, { error: "rate_limited" }, cors);
      return;
    }

    let body = {};
    try {
      const raw = await readRequestBody(req, 4096);
      if (raw.length) body = JSON.parse(raw.toString("utf8"));
    } catch {
      sendJson(res, 400, { error: "invalid_body" }, cors);
      return;
    }

    const secFetchSite = typeof req.headers["sec-fetch-site"] === "string"
      ? req.headers["sec-fetch-site"].toLowerCase()
      : "";
    const sameOrigin = isSameOriginRequest(req, originInfo);
    const activeSession = hasActiveRoomSession(body?.room || url.searchParams.get("room"), body?.peer || url.searchParams.get("peer"));
    if (secFetchSite === "cross-site" && !activeSession) {
      sendJson(res, 403, { error: "cross_site_forbidden" }, cors);
      return;
    }
    if (!sameOrigin && !activeSession && !isLocalHostname(originInfo.parsed.hostname) && !allowedOrigins.has(originInfo.origin)) {
      sendJson(res, 403, { error: "session_required" }, cors);
      return;
    }

    const assetId = typeof body?.id === "string" && body.id.trim()
      ? body.id.trim()
      : (url.searchParams.get("id") || "xiandeng");
    const filename = PROTECTED_AVATAR_FILES[assetId];
    if (!filename) {
      sendJson(res, 404, { error: "avatar_not_found" }, cors);
      return;
    }

    const keyHex = readAssetKeyHex({ assetKeyHex, devKeyPath });
    const filePath = path.join(protectedAssetsDir, filename);
    if (!keyHex || !fs.existsSync(filePath)) {
      sendJson(res, 404, { error: "avatar_unavailable" }, cors);
      return;
    }

    const expiresAt = now() + ticketTtlMs;
    const sig = signAvatarBlob(signingSecret, assetId, String(expiresAt));
    const signedUrl = `/api/avatar-blob?id=${encodeURIComponent(assetId)}&exp=${expiresAt}&sig=${sig}`;
    sendJson(res, 200, { url: signedUrl, keyHex, expiresAt }, cors);
  }

  function handleAvatarBlob(req, res, url) {
    const originInfo = extractRequestOrigin(req);
    if (!isOriginAllowed(originInfo, allowedOrigins)) {
      sendJson(res, 403, { error: "forbidden_origin" });
      return;
    }
    const cors = avatarCorsHeaders(req, originInfo);
    if (req.method === "OPTIONS") {
      res.writeHead(204, { ...cors, "Cache-Control": "no-store" });
      res.end();
      return;
    }
    if (req.method !== "GET") {
      sendJson(res, 405, { error: "method_not_allowed" }, cors);
      return;
    }
    if (!checkAvatarRateLimit(req)) {
      sendJson(res, 429, { error: "rate_limited" }, cors);
      return;
    }

    const assetId = url.searchParams.get("id") || "";
    const expRaw = url.searchParams.get("exp") || "";
    const sig = url.searchParams.get("sig") || "";
    const filename = PROTECTED_AVATAR_FILES[assetId];
    if (!filename || !/^\d+$/.test(expRaw)) {
      sendJson(res, 403, { error: "invalid_ticket" }, cors);
      return;
    }
    const expNum = Number(expRaw);
    const currentTs = now();
    if (!Number.isSafeInteger(expNum) || currentTs > expNum || expNum > currentTs + ticketTtlMs + 5000) {
      sendJson(res, 403, { error: "ticket_expired" }, cors);
      return;
    }
    if (!verifyAvatarSignature(signingSecret, assetId, expRaw, sig)) {
      sendJson(res, 403, { error: "invalid_signature" }, cors);
      return;
    }

    const filePath = path.join(protectedAssetsDir, filename);
    fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) {
        sendJson(res, 404, { error: "avatar_unavailable" }, cors);
        return;
      }
      res.writeHead(200, {
        ...cors,
        "Content-Type": "application/octet-stream",
        "Content-Length": String(stat.size),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      const stream = fs.createReadStream(filePath);
      stream.on("error", () => {
        if (!res.headersSent) res.writeHead(500, { "Cache-Control": "no-store" });
        res.end();
      });
      stream.pipe(res);
    });
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://localhost");
    if (url.pathname === "/api/avatar-ticket") {
      handleAvatarTicket(req, res, url);
      return;
    }
    if (url.pathname === "/api/avatar-blob") {
      handleAvatarBlob(req, res, url);
      return;
    }
    if (url.pathname.startsWith("/api/auth/") || url.pathname.startsWith("/api/rpc/")) {
      proxyAuthRequest(req, res, url.pathname);
      return;
    }
    if (serveWorld && (req.method === "GET" || req.method === "HEAD")) {
      if (url.pathname === "/world" || url.pathname === "/world/") {
        serveStaticFile(req, res, path.join(worldDir, "index.html"), worldDir);
        return;
      }
      if (url.pathname.startsWith("/world/")) {
        let rel;
        try { rel = decodeURIComponent(url.pathname.slice("/world/".length)); } catch {
          res.writeHead(400);
          res.end("Bad request");
          return;
        }
        serveStaticFile(req, res, path.join(worldDir, rel), worldDir);
        return;
      }
      const tarotMatch = url.pathname.match(/^\/cards\/assets\/tarot67\/face\/(l[1-6]-\d{2}\.webp)$/);
      if (tarotMatch) {
        serveStaticFile(req, res, path.join(DEFAULT_TAROT_FACE_DIR, tarotMatch[1]), DEFAULT_TAROT_FACE_DIR);
        return;
      }
    }
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (url.pathname === "/health" || url.pathname === "/") {
      let peerCount = 0;
      for (const hub of rooms.values()) peerCount += hub.size;
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, service: "xinyu-valley-room", authProxy: true, rooms: rooms.size, peers: peerCount }));
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  });

  server.on("upgrade", (req, socket) => {
    const key = req.headers["sec-websocket-key"];
    if (!key) {
      socket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
      socket.destroy();
      return;
    }
    const url = new URL(req.url || "/", "http://localhost");
    const match = url.pathname.match(/^\/room\/([^/]+)/);
    const roomId = sanitizeRoomId(match ? decodeURIComponent(match[1]) : url.searchParams.get("room"));
    const peerId = sanitizePeerId(url.searchParams.get("peer"));

    const accept = crypto.createHash("sha1").update(key + WS_MAGIC).digest("base64");
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\n" +
      "Upgrade: websocket\r\n" +
      "Connection: Upgrade\r\n" +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );

    const hub = getRoom(roomId);
    let assignedId = null;
    const ws = attachWebSocket(
      socket,
      text => { if (assignedId) hub.handleMessage(assignedId, text); },
      () => {
        if (assignedId) {
          hub.leave(assignedId);
          if (hub.size === 0) rooms.delete(roomId);
          assignedId = null;
        }
      },
    );
    assignedId = hub.join(peerId, ws);
    if (!assignedId && hub.size === 0) rooms.delete(roomId);
  });

  return { server, rooms };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 8787;
  const host = process.env.HOST || "0.0.0.0";
  const { server } = createValleyRoomServer();
  server.listen(port, host, () => {
    console.log(`[xinyu-valley-room] WebSocket server listening on ws://${host}:${port}/room/<roomId>`);
  });
}
