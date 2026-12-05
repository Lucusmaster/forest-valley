import assert from "node:assert/strict";
import { test } from "node:test";
import { currentGoal, goalRouteIsCurrent } from "../goals.js";
import { foragePoints, recipes } from "../forage-camp.js";
import { navigationPoint, normalizeNavTarget } from "../map-targets.js";
import { mergeValleySave, ValleySave } from "../save.js";

const day = "2026-12-06";
const gameWith = data => ({
  x: 0, z: 0,
  save: { data },
  scene: {
    residentPositions: { turtle: { currentX: 12, currentZ: -7 } },
    forageCamp: { points: [
      { id: "far", x: -24, z: -1, material: "petal" },
      { id: "near", x: -11, z: -1, material: "petal" },
    ] },
  },
});

test("the welcome trail credits existing gameplay even when stages are done out of order", () => {
  const save = new ValleySave();
  const data = save.data;
  const game = gameWith(data);
  data.codex["creek-dace"] = { stage: 1 };
  data.zoneProgress.skyLanternsSent = 1;
  assert.equal(currentGoal(game).id, "welcome-greet");
  data.affinity.turtle = 1;
  data.inventory.dailyForageDate = day;
  assert.equal(currentGoal(game).id, "welcome-craft");
  assert.equal(currentGoal(game).target.id, day + ":near");
  const nav = { kind: "forage", id: day + ":near", goal: "welcome-craft" };
  assert.ok(goalRouteIsCurrent(nav, currentGoal(game), data, day));
  data.inventory.pickedIds.push("near");
  assert.equal(currentGoal(game).target.id, day + ":far");
  assert.ok(!goalRouteIsCurrent(nav, currentGoal(game), data, day));
  assert.ok(!goalRouteIsCurrent(nav, currentGoal(game), data, "2026-12-07"));
  data.inventory.crafted.push("petal-boat");
  assert.equal(currentGoal(game), null);
});

test("the starter recipe can be made with a single day's pickups", () => {
  for (const date of ["2026-12-06", "2026-12-22", "2027-01-01"]) {
    const points = foragePoints(date);
    for (const [material, required] of Object.entries(recipes["petal-boat"][1])) {
      assert.ok(points.filter(point => point.material === material).length >= required, date + " " + material);
    }
  }
});

test("returning saves surface active quests and retire a completed quest's route", () => {
  const save = new ValleySave();
  const legacy = { ...save.data, lastPos: { x: 0, z: 0, yaw: 0 },
    quests: { "fox-3": { status: "active", at: 1 }, "turtle-3": { status: "active", at: 2 } } };
  delete legacy.welcomeGuide;
  const data = mergeValleySave(legacy, null);
  data.inventory.materials.driftwood = 2;
  const game = gameWith(data);
  const goal = currentGoal(game);
  assert.equal(goal.id, "turtle-3");
  const nav = normalizeNavTarget({ ...goal.target, goal: goal.id }, data);
  assert.deepEqual(navigationPoint(nav, game.scene.residentPositions), { x: 12, z: -7 });
  data.quests["turtle-3"].status = "done";
  assert.equal(currentGoal(game).id, "fox-3");
  assert.ok(!goalRouteIsCurrent(nav, currentGoal(game), data, day));
});
