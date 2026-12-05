// Zero-dependency Node.js RFC 6455 WebSocket room server for 《心屿·林间溪谷》
// Run: node server/valley-room/node-server.mjs (default port 8787, override with PORT=...)

import crypto from "node:crypto";
import http from "node:http";
import { pathToFileURL } from "node:url";
import { ValleyRoomHub, MAX_MESSAGE_BYTES, sanitizePeerId, sanitizeRoomId } from "./room-core.mjs";

const WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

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

export function createValleyRoomServer({ maxPeers = 12 } = {}) {
  const rooms = new Map();

  function getRoom(roomId) {
    let hub = rooms.get(roomId);
    if (!hub) {
      hub = new ValleyRoomHub({ maxPeers });
      rooms.set(roomId, hub);
    }
    return hub;
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://localhost");
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (url.pathname === "/health" || url.pathname === "/") {
      let peerCount = 0;
      for (const hub of rooms.values()) peerCount += hub.size;
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, service: "xinyu-valley-room", rooms: rooms.size, peers: peerCount }));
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
  const host = process.env.HOST || "127.0.0.1";
  const { server } = createValleyRoomServer();
  server.listen(port, host, () => {
    console.log(`[xinyu-valley-room] WebSocket server listening on ws://${host}:${port}/room/<roomId>`);
  });
}
