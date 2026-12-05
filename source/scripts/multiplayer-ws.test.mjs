import assert from "node:assert/strict";
import test from "node:test";
import { createValleyRoomServer } from "../../server/valley-room/node-server.mjs";
import { ValleyMultiplayer, WebSocketRoomTransport, buildRoomWsUrl } from "../multiplayer.js";

function waitFor(predicate, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error("Timed out waiting for WebSocket sync condition"));
      }
    }, 15);
  });
}

test("buildRoomWsUrl normalizes http/https/ws/wss URLs and appends room and peer", () => {
  assert.equal(
    buildRoomWsUrl("https://valley.example.com/", "月湖清风", "p1"),
    "wss://valley.example.com/room/%E6%9C%88%E6%B9%96%E6%B8%85%E9%A3%8E?peer=p1",
  );
  assert.equal(
    buildRoomWsUrl("ws://127.0.0.1:8787/room", "valley-public-01", "p2"),
    "ws://127.0.0.1:8787/room/valley-public-01?peer=p2",
  );
  assert.equal(buildRoomWsUrl("ftp://invalid", "a", "b"), "");
});

test("real WebSocket room server syncs state, cached join replay, private targeted events, and leave", async () => {
  const { server } = createValleyRoomServer({ maxPeers: 8 });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const wsBase = `ws://127.0.0.1:${port}`;

  const eventsA = [], eventsB = [], eventsC = [];
  const leavesA = [];
  const stateA = { name: "旅人甲", x: 1, y: 0.5, z: 2, yaw: 0.2, pitch: 0, pose: "idle", speed: 0, grounded: true, seatId: "", zone: "glade", dnd: false, appearance: { modelId: "lantern-traveler-v1", paletteId: "pine", trimStyle: 0 } };
  const stateB = { name: "旅人乙", x: 2, y: 0.5, z: 2.5, yaw: 1.0, pitch: 0, pose: "walk", speed: 2.1, grounded: true, seatId: "", zone: "glade", dnd: false, appearance: { modelId: "lantern-traveler-v1", paletteId: "amber", trimStyle: 1 } };
  const stateC = { name: "旅人丙", x: 8, y: 0.5, z: 12, yaw: 0, pitch: 0, pose: "idle", speed: 0, grounded: true, seatId: "", zone: "bridge", dnd: false, appearance: { modelId: "lantern-traveler-v1", paletteId: "moonlake", trimStyle: 2 } };

  const a = new ValleyMultiplayer({ peerId: "peer-a", ws: wsBase, state: () => stateA, onEvent: d => eventsA.push(d), onLeave: id => leavesA.push(id), lifecycle: null });
  const b = new ValleyMultiplayer({ peerId: "peer-b", ws: wsBase, state: () => stateB, onEvent: d => eventsB.push(d), lifecycle: null });
  const c = new ValleyMultiplayer({ peerId: "peer-c", ws: wsBase, state: () => stateC, onEvent: d => eventsC.push(d), lifecycle: null });

  try {
    // Health endpoint check
    const health = await fetch(`http://127.0.0.1:${port}/health`).then(r => r.json());
    assert.equal(health.ok, true);

    a.configure({ enabled: true, room: "ws-test-room" });
    await waitFor(() => a.connectionInfo().kind === "ws" && a.connectionInfo().status === "open");

    // B joins later and should receive A's cached state immediately
    b.configure({ enabled: true, room: "ws-test-room" });
    await waitFor(() => a.peers.has("peer-b") && b.peers.has("peer-a"));
    assert.equal(a.peers.get("peer-b").state.name, "旅人乙");
    assert.equal(b.peers.get("peer-a").state.name, "旅人甲");

    // C joins the same room
    c.configure({ enabled: true, room: "ws-test-room" });
    await waitFor(() => c.peers.has("peer-a") && c.peers.has("peer-b") && a.peers.has("peer-c"));

    // Broadcast call reaches both B and C
    a.event("call", { strength: 2 });
    await waitFor(() => eventsB.some(e => e.type === "call" && e.strength === 2) && eventsC.some(e => e.type === "call"));

    // Private targeted chat from A -> B must reach B and NEVER leak to C
    a.event("chat", { target: "peer-b", scope: "companion", seatGroup: "", text: "月湖风好轻" });
    await waitFor(() => eventsB.some(e => e.type === "chat" && e.text === "月湖风好轻"));
    await new Promise(r => setTimeout(r, 60));
    assert.equal(eventsC.some(e => e.type === "chat"), false, "private chat must not leak to third peer");

    // Instrument note broadcast
    b.event("instrument-note", { instrument: "kalimba", midi: 72 });
    await waitFor(() => eventsA.some(e => e.type === "instrument-note" && e.midi === 72));

    // Graceful leave removes B from A
    b.disconnect();
    await waitFor(() => leavesA.includes("peer-b") && !a.peers.has("peer-b"));

    // Clean transport close leaves status closed without reconnect loop
    const transport = new WebSocketRoomTransport(wsBase);
    assert.equal(transport.connect("ws-test-room", () => {}, { peerId: "peer-temp" }), true);
    transport.close();
    assert.equal(transport.status, "closed");
  } finally {
    a.dispose();
    b.dispose();
    c.dispose();
    await new Promise(resolve => server.close(resolve));
  }
});
