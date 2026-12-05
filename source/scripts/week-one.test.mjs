import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { createInteractions } from "../interactions.js";
import { icon } from "../icons.js";
import { slideStep } from "../movement.js";
import { trailMoments, walkHeight } from "../terrain.js";
import { mushroomPoints, skyLanternPoint } from "../valley-ritual-points.js";

test("a diagonal step slides around a circular collider without crossing its surface", () => {
  const wall = [[0, 0, 1]];
  const fits = (x, z) => Math.hypot(x, z) >= 1 - 1e-10;
  const [x, z] = [.61, .8];
  const [dx, dz] = [-.083, -.053];
  assert.ok(!fits(x + dx, z) && !fits(x, z + dz));
  const moved = slideStep(x, z, dx, dz, fits, () => wall, () => true);
  assert.ok(Math.hypot(moved[0] - x, moved[1] - z) > .03);
  assert.ok(moved[0] < x && moved[1] > z);
  assert.ok(fits(...moved));
  let position = [x, z];
  for (let i = 0; i < 15; i++) {
    position = slideStep(...position, dx, dz, fits, () => wall, () => true);
    assert.ok(fits(...position), "each contact remains outside the collider");
  }
  assert.deepEqual(slideStep(2, 2, .02, .035, fits, () => wall, () => true), [2.02, 2.035]);
});

test("the terrain stencil slides diagonally along a walkable edge", () => {
  const canWalk = (x, z) => x + z <= 1 + 1e-10;
  const [x, z] = slideStep(.5, .5, .08, .02, canWalk, () => [], canWalk);
  assert.ok(Math.abs(x - .53) < 1e-8 && Math.abs(z - .47) < 1e-8);
  assert.ok(canWalk(x, z));
});

test("all interaction entries have icons and world targets supply anchors", () => {
  const registry = createInteractions();
  const stateOnly = ["skipFish", "stars", "stand", "stepBack"];
  for (const entry of registry.entries) {
    assert.match(icon(entry.icon), /<svg[^>]+><(?:path|circle|ellipse|rect)/, entry.id);
    assert.equal(Boolean(entry.anchor || entry.nearby), !stateOnly.includes(entry.id), entry.id);
  }
  const ctx = {
    pitch: 0, fishing: { phase: "idle" }, scene: {
      getAtmosphere: () => ({ id: "day" }), forageCamp: { points: [] },
    },
    save: { data: { zoneProgress: { litMushrooms: [] }, inventory: { pickedIds: [] }, camp: { hanging: "none" }, rituals: {} } },
  };
  for (const [target, wanted, glyph] of [[trailMoments.chime, "chime", "chime"],
    [skyLanternPoint, "sky-lantern", "lantern"], [mushroomPoints[0], "mushroom-" + mushroomPoints[0].id, "sparkle"]]) {
    Object.assign(ctx, { x: target.x - 1.4, z: target.z, yaw: -Math.PI / 2 });
    const match = registry.resolve(ctx);
    assert.equal(match.id, wanted);
    assert.equal(match.icon, glyph);
    assert.equal(match.anchor.length, 3);
    assert.ok(match.anchor.every(Number.isFinite));
    assert.equal(match.anchor[0], target.x);
    assert.ok(match.anchor[1] > walkHeight(target.x, target.z));
    assert.equal(match.anchor[2], target.z);
  }
});

test("both source and offline bundle are free of native select elements", async () => {
  const source = new URL("../", import.meta.url);
  const files = (await readdir(source)).filter(file => /\.(?:html|js)$/.test(file));
  const nativeSelect = /<select\b|createElement\(\s*["']select["']/i;
  for (const name of [...files, "../world/index.html", "../world/assets/world.js"]) {
    const contents = await readFile(new URL(name, source), "utf8");
    assert.doesNotMatch(contents, nativeSelect, name);
  }
  const built = await readFile(new URL("../world/index.html", source), "utf8");
  assert.deepEqual([...built.matchAll(/<script[^>]+src="([^"]+)"/g)].map(match => match[1].split("?")[0]), ["./assets/world.js"]);
  assert.doesNotMatch(built, /(?:src|href)\s*=\s*["'](?:https?:)?\/\//i);
});
