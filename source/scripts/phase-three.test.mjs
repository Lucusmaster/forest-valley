import test from "node:test";
import assert from "node:assert/strict";
import { bottleAvailable, readBottle } from "../lantern-bottle.js";
import { ValleySave } from "../save.js";
import { resolveSeason } from "../seasons.js";
import { canWalk, nearPath, sites, discoverySites } from "../terrain.js";
import { mushroomPoints, skyLanternPoint } from "../valley-ritual-points.js";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { createInteractions } from "../interactions.js";

const key = "xinyu.valley.save.v1.guest";
const storage = new Map();
globalThis.localStorage = {
  getItem: id => storage.get(id),
  setItem: (id, value) => storage.set(id, value),
  removeItem: id => storage.delete(id)
};

test("v1 save retains prior progress and sanitizes area fields", () => {
  storage.set(key, JSON.stringify({ version: 1, accountId: "guest", stats: { paperBoatsSent: 9 } }));
  const save = new ValleySave();
  assert.equal(save.data.stats.paperBoatsSent, 9);
  assert.equal(save.data.season, "auto");
  assert.deepEqual(save.data.zoneProgress, { litMushrooms: [], skyLanternsSent: 0 });
  storage.set(key, JSON.stringify({
    ...save.data, zone: "mist-lake", lastPos: { x: 1, z: 47, yaw: 0 },
    unlockedZones: ["valley", "mist-lake"], season: "winter",
    zoneProgress: { mistLakeIsland: true, litMushrooms: ["m2", "m2", "fake"], skyLanternsSent: 2 }
  }));
  const restored = new ValleySave();
  assert.equal(restored.data.zone, "valley");
  assert.equal(restored.data.lastPos, null);
  assert.equal(restored.data.stats.paperBoatsSent, 9);
  assert.deepEqual(restored.data.zoneProgress, { litMushrooms: ["m2"], skyLanternsSent: 2 });
  assert.equal(restored.data.season, "winter");
  restored.setAccount("another");
  assert.equal(restored.data.zone, "valley");
  assert.equal(restored.data.zoneProgress.skyLanternsSent, 0);
});

test("the creek bottle stays read after reload", () => {
  storage.clear();
  const save = new ValleySave();
  assert.ok(bottleAvailable(save.data.rituals));
  assert.ok(readBottle(save));
  save.flush();
  const restored = new ValleySave();
  assert.ok(!bottleAvailable(restored.data.rituals));
});

test("auto uses local season boundaries and explicit overrides win", () => {
  const expected = ["winter","winter","spring","spring","spring","summer","summer","summer","autumn","autumn","autumn","winter"];
  assert.deepEqual(expected.map((_, m) => resolveSeason("auto", new Date(2026, m, 1))), expected);
  assert.equal(resolveSeason("spring", new Date(2026, 11, 20)), "spring");
});

test("rituals sit on walkable ground beside trails and the lookout seat retains priority", () => {
  assert.equal(mushroomPoints.length, 5);
  assert.ok(canWalk(skyLanternPoint.x, skyLanternPoint.z));
  for (const { x, z } of mushroomPoints) {
    assert.ok(canWalk(x, z));
    assert.ok(nearPath(x, z) > 1 && nearPath(x, z) < 2.8);
  }
  const registry = createInteractions();
  const game = { x: 39, z: -34.75, yaw: 0, pitch: 0, fishing: { phase: "idle" } };
  assert.equal(registry.resolve(game).id, "seat");
  Object.assign(game, { x: skyLanternPoint.x - 1.5, z: skyLanternPoint.z, yaw: -Math.PI / 2 });
  assert.equal(registry.resolve(game).id, "sky-lantern");
});

test("the valley has seven main landmarks and 28 unique codex entries", async () => {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../codex.js", import.meta.url))],
    bundle: true, write: false, format: "esm", loader: { ".glb": "empty", ".webp": "empty" },
    plugins: [{
      name: "stub-models",
      setup(b) {
        b.onResolve({ filter: /model-kit\.js$/ }, () => ({ path: "model-kit-stub", namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export const cloneModel=()=>null; export const onModelsReady=()=>()=>{};" }));
      }
    }]
  });
  const { codex } = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].text).toString("base64"));
  assert.equal(discoverySites.length, 7);
  assert.equal(codex.length, 28);
  assert.equal(new Set(codex.map(item => item.id)).size, 28);
  for (const item of codex) assert.ok(sites.some(site => site.id === item.site), item.id);
});
