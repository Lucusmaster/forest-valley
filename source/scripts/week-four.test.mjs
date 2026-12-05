import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { mergeValleySave, ValleySave } from "../save.js";
import { canWalk, discoverySites } from "../terrain.js";
import { codex } from "../codex.js";
import { cleanConchNotes, conchMelodies, conchPoints, validateConchMelody } from "../sound-conch.js";
import { CompanionFocus, focusDrift, focusDurations, focusFrameInterval, focusPresets } from "../companion-focus.js";
import { getMapTargets, normalizeMapLayers, normalizeNavTarget } from "../map-targets.js";
import { isNewYearWindow, isSolsticeWindow } from "../valley-date.js";
import { boatSites } from "../paper-boat.js";
import { normalizeFeaturedCard, warmTeapotAvailable } from "../forage-camp.js";

const photo = (takenAt, caption) => ({ thumbnail: "data:image/png;base64,AAAA", takenAt, caption });
const record = (createdAt, overrides = {}) => ({ id: "conch-" + createdAt, createdAt, pointId: conchPoints[0].id,
  message: "安静的水", notes: conchMelodies[0].notes, ...overrides });
const base = (accountId, data = {}) => ({ version: 1, accountId, ...data });

test("cloud merge keeps both sets and highest valid progress, without mutating inputs", () => {
  const local = base("reader", { discoveredSites: ["bridge", "glade"], codex: { dew: { stage: 2, firstSeenAt: 5 } },
    music: { unlockedInstruments: ["harp"], unlockedSheets: ["firefly-echo"] }, zoneProgress: { litMushrooms: ["m1"] },
    affinity: { fox: 3 }, stats: { focusSessions: 3, roastedPinecones: 2, paperBoatsSent: 4 },
    inventory: { materials: { pinecone: 3 }, unlockedSounds: ["bridge-creek"] }, conchNotes: [record(25)], album: [photo(2, "本地")] });
  const remote = base("reader", { discoveredSites: ["shallows", "fake", 4],
    codex: { dew: { stage: 3, firstSeenAt: 6, photoThumb: photo(2).thumbnail, photoAt: 7 },
      fish: { stage: 14 }, ghost: { stage: 2 }, rainbow: { stage: 1, photoThumb: "https://example.test/img" } },
    music: { unlockedInstruments: ["handpan", "not-real"], unlockedSheets: ["tide-beacon", "not-real"] },
    zoneProgress: { litMushrooms: ["m2", "bad"], skyLanternsSent: 6 }, affinity: { fox: 1, turtle: 4, otter: "3" },
    stats: { focusSessions: 2, roastedPinecones: 5, paperBoatsSent: -1, falseCounter: 300 },
    inventory: { materials: { pinecone: -2, feather: 2 }, unlockedSounds: ["moon-lake-wind", "unknown"] },
    conchNotes: [record(50), record(25, { id: "duplicate-time" }), record(60, { notes: [] })],
    album: [photo(20, "远端"), photo(2, "重复"), { thumbnail: "javascript:bad", takenAt: 22 }], season: "junk" });
  const before = structuredClone([local, remote]);
  const merged = mergeValleySave(local, remote);
  assert.deepEqual([local, remote], before);
  assert.deepEqual(merged.discoveredSites, ["glade", "bridge", "shallows"]);
  assert.deepEqual(merged.music.unlockedInstruments, ["kalimba", "flute", "harp", "handpan"]);
  assert.deepEqual(merged.music.unlockedSheets.slice(-2), ["firefly-echo", "tide-beacon"]);
  assert.deepEqual(merged.zoneProgress, { litMushrooms: ["m1", "m2"], skyLanternsSent: 6 });
  assert.deepEqual(merged.codex.dew, { stage: 3, firstSeenAt: 5, photoThumb: photo(2).thumbnail, photoAt: 7 });
  assert.deepEqual(merged.codex.rainbow, { stage: 1 });
  assert.deepEqual(Object.keys(merged.codex).sort(), ["dew", "rainbow"]);
  assert.equal(merged.stats.focusSessions, 3);
  assert.equal(merged.stats.roastedPinecones, 5);
  assert.equal(merged.stats.paperBoatsSent, 4);
  assert.equal(merged.stats.falseCounter, undefined);
  assert.deepEqual(merged.affinity, { turtle: 4, fox: 3, otter: 0 });
  assert.deepEqual(merged.inventory.materials, { feather: 2, pinecone: 3 });
  assert.deepEqual(merged.inventory.unlockedSounds, ["bridge-creek", "moon-lake-wind"]);
  assert.deepEqual(merged.album.map(entry => [entry.takenAt, entry.caption]), [[20, "远端"], [2, "本地"]]);
  assert.deepEqual(merged.conchNotes.map(entry => entry.id), ["conch-50", "conch-25"]);
  assert.equal(merged.season, "auto");
  assert.deepEqual(mergeValleySave(local, { ...remote, accountId: "other" }), mergeValleySave(local, null));
  assert.deepEqual(mergeValleySave(local, { ...remote, version: 2 }), mergeValleySave(local, null));
});

test("v1 saves default new fields, clean records, persist and isolate accounts", () => {
  const storage = new Map();
  globalThis.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  storage.set("xinyu.valley.save.v1.reader", JSON.stringify(base("reader", { stats: { paperBoatsSent: 4 } })));
  storage.set("xinyu.valley.save.v1.other", JSON.stringify(base("other", { stats: { focusSessions: 7, roastedPinecones: -1 },
    conchNotes: [record(1), record(2, { pointId: "unknown" }), record(3, { notes: [{ i: 70, instrument: "kalimba", dt: 0 }] })] })));
  const save = new ValleySave();
  save.setAccount("reader");
  assert.equal(save.data.stats.focusSessions, 0);
  assert.equal(save.data.stats.roastedPinecones, 0);
  assert.equal(save.data.stats.paperBoatsSent, 4);
  assert.deepEqual(save.data.conchNotes, []);
  assert.equal(save.mergeCloud(base("other", { stats: { focusSessions: 70 } })), false);
  assert.equal(save.mergeCloud(base("reader", { conchNotes: [record(33)] })), true);
  assert.ok(save.flush());
  save.setAccount("other");
  assert.equal(save.data.stats.focusSessions, 7);
  assert.equal(save.data.stats.roastedPinecones, 0);
  assert.deepEqual(save.data.conchNotes.map(entry => entry.id), ["conch-1"]);
  save.setAccount("reader");
  assert.equal(save.data.stats.focusSessions, 0);
  assert.deepEqual(save.data.conchNotes.map(entry => entry.id), ["conch-33"]);
  assert.equal(cleanConchNotes(Array.from({ length: 13 }, (_, index) => record(index + 1))).length, 8);
});

test("five presets and player sequences obey conch limits and playable map targets", () => {
  assert.equal(conchMelodies.length, 5);
  assert.equal(new Set(conchMelodies.map(entry => entry.title)).size, 5);
  for (const { notes } of conchMelodies) assert.deepEqual(validateConchMelody(notes), notes);
  const note = { i: 14, dt: 50.4, instrument: "handpan", extra: "ignored" };
  assert.deepEqual(validateConchMelody([note, note]), [{ i: 14, dt: 0, instrument: "handpan" }, { i: 14, dt: 50, instrument: "handpan" }]);
  for (const invalid of [[], Array(49).fill(note), [{ ...note, i: 15 }], [{ ...note, i: -1 }],
    [{ ...note, dt: Infinity }], [{ ...note, instrument: "unknown" }]]) assert.equal(validateConchMelody(invalid), null);
  const save = new ValleySave();
  const targets = getMapTargets({ save }, normalizeMapLayers({ rituals: true }));
  for (const point of conchPoints) {
    assert.ok(canWalk(point.x, point.z));
    assert.ok(boatSites.every(boat => Math.hypot(point.x - boat.x + .5, point.z - boat.z) > 2.7));
    const target = targets.find(entry => entry.id === point.id);
    assert.equal(target.kind, "ritual");
    assert.equal(normalizeNavTarget(target, save.data).id, point.id);
  }
});

test("focus durations, clamped elapsed progress and still camera in reduced motion", () => {
  const focus = new CompanionFocus();
  assert.deepEqual(Object.keys(focusPresets), ["campfire", "lakeside"]);
  assert.deepEqual(Object.keys(focusDurations), ["25", "45"]);
  assert.equal(focusFrameInterval, 32);
  assert.equal(focus.start("unknown", 25, 100), false);
  assert.equal(focus.start("campfire", 10, 100), false);
  for (const minutes of [25, 45]) {
    assert.equal(focus.start("lakeside", minutes, 100), true);
    assert.equal(focus.start("campfire", minutes, 100), false);
    assert.equal(focus.progress(0), 0);
    assert.equal(focus.progress(100 + minutes * 30000), .5);
    assert.equal(focus.progress(100 + minutes * 65000), 1);
    assert.deepEqual(focus.stats(), { active: true, preset: "lakeside", minutes, throttledFps: 30 });
    assert.equal(focus.finish().minutes, minutes);
    assert.equal(focus.stats().active, false);
    assert.equal(focus.finish(), null);
  }
  assert.notEqual(focusDrift(10, false), 0);
  assert.equal(focusDrift(10, true), 0);
});

test("seasonal windows and safe featured-card formats require no external origins", () => {
  assert.ok(isSolsticeWindow(new Date(2026, 11, 20)));
  assert.ok(isSolsticeWindow(new Date(2026, 11, 23)));
  assert.ok(!isSolsticeWindow(new Date(2026, 11, 24)));
  assert.ok(isNewYearWindow(new Date(2026, 11, 31)));
  assert.ok(isNewYearWindow(new Date(2027, 0, 2)));
  assert.ok(!isNewYearWindow(new Date(2027, 0, 3)));
  assert.ok(warmTeapotAvailable({ season: "summer", camp: { campfire: "unlit" } }, new Date(2026, 11, 21)));
  assert.ok(warmTeapotAvailable({ season: "winter", camp: { campfire: "rain-shelter" } }, new Date(2026, 9, 1)));
  assert.ok(!warmTeapotAvailable({ season: "winter", camp: { campfire: "unlit" } }, new Date(2026, 9, 1)));
  const url = "https://host.test/world/index.html";
  const card = image => normalizeFeaturedCard({ id: "card", title: "树影", image }, url);
  assert.equal(card("./assets/art.webp").image, "https://host.test/world/assets/art.webp");
  assert.equal(card("data:image/png;base64,AAAA").image, "data:image/png;base64,AAAA");
  for (const image of ["//outside.test/art.png", "https://host.test/art.png", "\\\\outside.test/art.png",
    "javascript:alert(1)", "data:image/svg+xml;base64,AAAA", "data:image/png;base64," + "a".repeat(350000)]) assert.equal(card(image), null);
});

test("world preserves seven landmarks, 28 codex entries and a minimap beside five action buttons without native selects", async () => {
  assert.equal(discoverySites.length, 7);
  assert.equal(codex.length, 28);
  const source = new URL("../", import.meta.url);
  for (const name of [...(await readdir(source)).filter(file => /\.(?:html|js)$/.test(file)), "../world/index.html", "../world/assets/world.js"]) {
    assert.doesNotMatch(await readFile(new URL(name, source), "utf8"), /<select\b|createElement\(\s*["']select["']/i, name);
  }
  const html = await readFile(new URL("index.html", source), "utf8");
  const actions = html.match(/<div class="hud-actions">([\s\S]*?)<\/div>/)[1];
  assert.equal([...actions.matchAll(/<button\b/g)].length, 5);
  assert.match(html, /<button id="game-map"[\s\S]*?<canvas id="hud-map"/);
});
