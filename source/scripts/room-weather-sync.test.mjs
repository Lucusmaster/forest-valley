import test from "node:test";
import assert from "node:assert/strict";
import {
  ValleyRoomHub,
  WEATHER_COOLDOWN_MS,
  WEATHER_SLOT_MS,
  computeScheduledWeather as hubScheduledWeather,
} from "../../server/valley-room/room-core.mjs";
import { computeScheduledWeather } from "../weather.js";

function mockSocket() {
  const sent = [];
  return {
    sent,
    send(raw) { sent.push(JSON.parse(raw)); },
    close() {},
  };
}

test("1. Time-based weather schedule matches between client and room hub and evolves across slots", () => {
  const seen = new Set();
  for (let i = 0; i < 12; i++) {
    const t = i * WEATHER_SLOT_MS + 1000;
    const clientW = computeScheduledWeather(t);
    const serverW = hubScheduledWeather(t);
    assert.equal(clientW, serverW);
    seen.add(clientW);
  }
  assert.ok(seen.size >= 5, "Schedule should cycle through diverse valley weather states");
});

test("2. Room hub unifies weather across peers with no cooldown when <= 3 peers", () => {
  let now = 1_000_000;
  const hub = new ValleyRoomHub({ now: () => now });
  const s1 = mockSocket(), s2 = mockSocket(), s3 = mockSocket();
  hub.join("p1", s1);
  hub.join("p2", s2);
  hub.join("p3", s3);

  assert.equal(hub.handleMessage("p1", JSON.stringify({ type: "weather-change", weather: "rain" })), true);
  assert.equal(s2.sent.at(-1).type, "weather-change");
  assert.equal(s2.sent.at(-1).weather, "rain");
  assert.equal(s3.sent.at(-1).weather, "rain");

  // <= 3 peers: immediate second switch is allowed without 10s cooldown
  now += 500;
  assert.equal(hub.handleMessage("p2", JSON.stringify({ type: "weather-change", weather: "fog" })), true);
  assert.equal(s1.sent.at(-1).weather, "fog");
});

test("3. Room hub enforces 10s weather cooldown when room has > 3 peers and auto-evolves on next time slot", () => {
  let now = 2_000_000;
  const hub = new ValleyRoomHub({ now: () => now });
  const sockets = [mockSocket(), mockSocket(), mockSocket(), mockSocket()];
  sockets.forEach((s, i) => hub.join(`p${i + 1}`, s));

  assert.equal(hub.handleMessage("p1", JSON.stringify({ type: "weather-change", weather: "thunder" })), true);
  assert.equal(sockets[3].sent.at(-1).weather, "thunder");
  assert.equal(sockets[3].sent.at(-1).weatherState.cooldownMs, WEATHER_COOLDOWN_MS);

  // 4 seconds later: rejected with cooldown
  now += 4000;
  assert.equal(hub.handleMessage("p2", JSON.stringify({ type: "weather-change", weather: "sunny" })), false);
  const reject = sockets[1].sent.at(-1);
  assert.equal(reject.type, "weather-rejected");
  assert.equal(reject.reason, "cooldown");
  assert.equal(reject.remainingMs, 6000);
  assert.equal(reject.weatherState.current, "thunder");

  // After 10 seconds: allowed again
  now += 6000;
  assert.equal(hub.handleMessage("p2", JSON.stringify({ type: "weather-change", weather: "sunny" })), true);
  assert.equal(sockets[0].sent.at(-1).weather, "sunny");

  // Advancing into a new time slot automatically updates room weather via pong/room-sync
  now += WEATHER_SLOT_MS;
  hub.handleMessage("p1", JSON.stringify({ type: "ping", clientSentMs: now }));
  const pong = sockets[0].sent.at(-1);
  assert.equal(pong.type, "pong");
  assert.equal(pong.weatherState.current, hubScheduledWeather(now));
});
