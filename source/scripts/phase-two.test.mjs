import test from "node:test";
import assert from "node:assert/strict";
import { ValleySave, localDay } from "../save.js";
import { craft, foragePoints } from "../forage-camp.js";
import { bridgeDeck, canWalk, onFishingDeck, tarotStandClearance } from "../terrain.js";
import { bottleAvailable, readBottle, storeLantern } from "../lantern-bottle.js";
import { fireflyPath, guideFirefly, talk, questEvent } from "../residents.js";
import { chooseFish, fishingSpots } from "../fishing.js";
import { skipCount } from "../minigames.js";
import { parseSheetCode } from "../instrument.js";

const key = account => "xinyu.valley.save.v1." + account;
const storage = new Map();
globalThis.localStorage = {
  getItem: id => storage.get(id) ?? null,
  setItem: (id, value) => storage.set(id, value),
  removeItem: id => storage.delete(id)
};

test("phase one data extends in place and accounts stay isolated", () => {
  storage.clear();
  storage.set(key("guest"), JSON.stringify({
    version: 1, accountId: "guest", stats: {paperBoatsSent: 6},
    music: {equipped: "flute"}, lastPos: {x: -10,z: 11,yaw: 1},
    codex: { dew: {stage: 2} }
  }));
  const save = new ValleySave();
  assert.equal(save.data.stats.paperBoatsSent, 6);
  assert.deepEqual(save.data.stats.constellations, []);
  assert.equal(save.data.music.equipped, "flute");
  assert.equal(save.data.codex.dew.stage, 2);
  assert.equal(save.data.lastPos.x, -10);
  assert.ok(save.data.music.unlockedSheets.includes("dusk"));
  save.setAccount("friend");
  assert.equal(save.data.stats.paperBoatsSent, 0);
  save.setAccount("guest");
  assert.equal(save.data.stats.paperBoatsSent, 6);
});

test("daily points are deterministic, walkable and clear of deck surfaces", () => {
  for (const date of ["2026-11-26", "2026-11-27", "2027-01-01"]) {
    const points = foragePoints(date);
    assert.equal(points.length, 12);
    assert.equal(new Set(points.map(p => p.material)).size, 6);
    assert.deepEqual(points, foragePoints(date));
    for (const { x, z } of points) {
      assert.ok(canWalk(x, z) && bridgeDeck(x, z) === null && !onFishingDeck(x, z));
      assert.ok(!tarotStandClearance(x, z, 1.25), "daily pickup stays clear of the tarot viewing area");
    }
  }
  assert.notDeepEqual(foragePoints("2026-11-26"), foragePoints("2026-11-27"));
});

test("craft charges once and unlocks the harp", () => {
  const save = new ValleySave();
  save.setAccount("craft");
  Object.assign(save.data.inventory.materials,{driftwood: 3,feather: 2});
  assert.equal(craft(save,"wood-harp"),true);
  assert.equal(craft(save,"wood-harp"),false);
  assert.equal(save.data.inventory.materials.driftwood,0);
  assert.ok(save.data.music.unlockedInstruments.includes("harp"));
  save.flush();
});

test("daily bottle and 12 local lantern notes survive reload", () => {
  const save = new ValleySave();
  save.setAccount("ritual");
  for (let i=0;i<14;i++) assert.ok(storeLantern(save, "第" + i + "盏"));
  assert.equal(save.data.rituals.lanternBox.length,12);
  assert.ok(readBottle(save));
  assert.equal(readBottle(save),"");
  assert.equal(save.data.rituals.dailyBottleDate,localDay());
  save.flush();
  const fresh = new ValleySave();
  fresh.setAccount("ritual");
  assert.equal(fresh.data.rituals.lanternBox[0].text,"第13盏");
  assert.equal(bottleAvailable(fresh.data.rituals),false);
});

test("resident chat and quest rewards update independently", () => {
  const save = new ValleySave();
  save.setAccount("residents");
  const game = {save, showDiscovery() {}};
  talk(game,"turtle");
  talk(game,"turtle");
  assert.equal(save.data.affinity.turtle,1);
  assert.equal(questEvent(game,"turtle-1"),true);
  assert.equal(questEvent(game,"turtle-1"),false);
  assert.equal(save.data.affinity.turtle,2);
  talk(game,"turtle");
  assert.equal(questEvent(game,"turtle-2"),true);
  talk(game,"turtle");
  save.data.inventory.materials.driftwood = 2;
  talk(game,"turtle");
  assert.equal(save.data.inventory.materials.driftwood,0);
  assert.ok(save.data.music.unlockedSheets.includes("mist-letter"));
  save.flush();
});

test("firefly completion records its reward and starts a timed glow", () => {
  const save = new ValleySave();
  save.setAccount("firefly");
  const game = {
    save, time: 25, fireflyProgress: 0,
    scene: { getAtmosphere: () => ({id: "twilight"}) },
    showDiscovery() {}
  };
  while (game.fireflyProgress !== undefined) {
    [game.x, game.z] = fireflyPath[Math.floor(game.fireflyProgress)];
    guideFirefly(game, .5);
  }
  assert.equal(game.fireflyGlowAt,25);
  assert.equal(save.data.stats.fireflyGuides,1);
  assert.ok(save.data.music.unlockedInstruments.includes("ocarina"));
  save.flush();
});

test("fishing weights and skip ranges", () => {
  assert.ok(fishingSpots.every(p=>canWalk(p.x,p.z)));
  const rate = (fish, weather, mood) => [...Array(1000)].filter((_,i) => chooseFish("falls",weather,mood,()=>i/1000).id===fish).length;
  assert.ok(rate("moon-carp","sunny","twilight") > rate("moon-carp","sunny","day"));
  assert.ok(rate("thunder-perch","rain","day") > rate("thunder-perch","sunny","day"));
  assert.deepEqual([skipCount(false,()=>0),skipCount(false,()=>.999),skipCount(true,()=>0),skipCount(true,()=>.999)], [2,6,4,9]);
});

test("custom notation supports either base and rejects invalid keys", () => {
  assert.deepEqual(parseSheetCode("1 3 15"),[0,2,14]);
  assert.deepEqual(parseSheetCode("0 3 14"),[0,3,14]);
  assert.deepEqual(parseSheetCode("1 3 14",true),[1,3,14]);
  assert.equal(parseSheetCode("1 16"),null);
});
