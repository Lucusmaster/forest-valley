import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { bridgeX, bridgeZ, boardwalkDeck, canWalk, discoverySites, ground, lakeBoardwalk,
  lakePavilion, moonLakeZ, riverX, southPaths, spawn, walkHeight, waterLevel, worldEdge } from "../terrain.js";
import { defaultMapLayers, getMapTargets, closestWalkable, mapDistance } from "../map-targets.js";
import { ValleySave, localDay } from "../save.js";

test("the legacy 2 m survey remains identical through z=60", async () => {
  const rows = JSON.parse(await readFile(new URL("map-legacy-samples.json",import.meta.url)));
  assert.equal(rows.length, 66);
  for (const [row, cells] of rows.entries()) {
    assert.equal(cells.length, 81);
    for (const [column,[height,walkable]] of cells.entries()) {
      const x = -80 + column * 2, z = -70 + row * 2;
      assert.ok(Math.abs(ground(x,z)-height) < 1e-6, `ground(${x},${z})`);
      assert.equal(canWalk(x,z),Boolean(walkable), `canWalk(${x},${z})`);
    }
  }
});

function samplePath(route, callback) {
  for (let index=1; index<route.length; index++) {
    const [ax,az] = route[index-1], [bx,bz] = route[index];
    const count = Math.ceil(Math.hypot(bx-ax,bz-az)/.25);
    for (let step=0; step<=count; step++) callback(ax+(bx-ax)*step/count,az+(bz-az)*step/count);
  }
}

test("the lake stays wet while the entire deck and both banks remain continuous", () => {
  assert.deepEqual(worldEdge,{west:-78,east:78,north:-69,south:118});
  assert.equal(canWalk(riverX(moonLakeZ),moonLakeZ),false);
  assert.equal(boardwalkDeck(lakePavilion.x,lakePavilion.z),lakePavilion.y);
  assert.equal(canWalk(riverX(117),117),false);
  assert.equal(canWalk(riverX(117)-6,117),true);
  assert.equal(canWalk(-10,118),false);
  let previous;
  samplePath(lakeBoardwalk.points,(x,z) => {
    assert.ok(canWalk(x,z), `deck at ${x},${z}`);
    const height = walkHeight(x,z);
    assert.ok(height > waterLevel + .34 && height < waterLevel + .53, `deck height at ${x},${z}: ${height}`);
    assert.ok(previous === undefined || Math.abs(height-previous) < .12, `deck grade at ${x},${z}`);
    previous = height;
  });
  for (const route of southPaths) samplePath(route,(x,z) => assert.ok(canWalk(x,z), `trail at ${x},${z}`));
});

function connected(start, goal) {
  const queue = [[Math.round(start.x),Math.round(start.z)]];
  const seen = new Set(queue.map(point => point.join(",")));
  for (let index=0; index<queue.length; index++) {
    const [x,z] = queue[index];
    if (Math.hypot(x-goal.x,z-goal.z) <= 1) return true;
    for (const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]]) {
      const next = [x+dx,z+dz];
      const key = next.join(",");
      if (seen.has(key) || !canWalk(...next)) continue;
      seen.add(key);
      queue.push(next);
    }
  }
  return false;
}

test("the west shore is reachable from spawn and the east bridgehead connects to the east shore", () => {
  const [westX,westZ] = southPaths[0].at(-1), [eastX,eastZ] = southPaths[1].at(-1);
  assert.ok(connected(spawn,{x:westX,z:westZ}));
  assert.ok(connected({x:bridgeX+7,z:bridgeZ},{x:eastX,z:eastZ}));
  assert.ok(canWalk(lakePavilion.x,lakePavilion.z));
});

test("seven landmarks, 28 unique field entries and no native select", async () => {
  assert.equal(discoverySites.length,7);
  const { outputFiles } = await build({ entryPoints:[fileURLToPath(new URL("../codex.js",import.meta.url))],
    bundle:true, write:false, format:"esm", loader:{ ".glb":"empty", ".webp":"empty" }, plugins:[{
      name:"stub-models",
      setup(context) {
        context.onResolve({filter:/model-kit\.js$/}, () => ({path:"model-kit-stub",namespace:"stub"}));
        context.onLoad({filter:/.*/,namespace:"stub"}, () => ({contents:"export const cloneModel=()=>null; export const onModelsReady=()=>()=>{};"}));
      }
    }] });
  const { codex } = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].text).toString("base64"));
  assert.equal(codex.length,28);
  assert.equal(new Set(codex.map(entry => entry.id)).size,28);
  for (const file of ["index.html","embed-test.html","app.js","ui-controls.js","map.js"])
    assert.doesNotMatch(await readFile(new URL("../"+file,import.meta.url),"utf8"), /<select\b/i);
});

test("v1 migration repairs map data and keeps two accounts isolated", () => {
  const items = new Map();
  globalThis.localStorage = { getItem:key=>items.get(key), setItem:(key,value)=>items.set(key,value), removeItem:key=>items.delete(key) };
  const store = (id, value) => items.set("xinyu.valley.save.v1."+id, JSON.stringify({version:1,accountId:id,...value}));
  store("guest",{});
  store("other",{mapLayers:{realms:"true", fishing:false, quests:null, forage:true, pretend:true},
    navTarget:{kind:"site",id:"missing",x:0,z:42,label:"失效"}});
  store("bad-coordinate",{navTarget:{kind:"site",id:"ridge",x:999,z:-43}});
  const save = new ValleySave();
  assert.deepEqual(save.data.mapLayers,defaultMapLayers);
  assert.equal(save.data.navTarget,null);
  save.data.mapLayers.rituals = true;
  save.data.navTarget = {kind:"flag",id:"custom",...spawn,label:"自定义旗标"};
  save.schedule();
  save.setAccount("other");
  assert.deepEqual(save.data.mapLayers,{...defaultMapLayers, fishing:false,forage:true});
  assert.equal(save.data.navTarget,null);
  save.setAccount("bad-coordinate");
  assert.equal(save.data.navTarget,null);
  save.setAccount("guest");
  assert.equal(save.data.mapLayers.rituals,true);
  assert.equal(save.data.navTarget.id,"custom");
  assert.ok(save.reset());
  assert.equal(save.data.navTarget,null);
  delete globalThis.localStorage;
});

test("layers hide exhausted resources and use live resident and quest locations", () => {
  const save = new ValleySave();
  const all = {realms:true, fishing:true, forage:true, residents:true, quests:true, rituals:true};
  const {data} = save;
  data.inventory.dailyForageDate = localDay();
  data.inventory.pickedIds = ["0"];
  data.rituals.dailyBottleDate = localDay();
  data.rituals.bottlePicked = true;
  data.zoneProgress.litMushrooms = ["m1"];
  data.quests["turtle-chat"] = {status:"done"};
  data.quests["turtle-2"] = {status:"active"};
  const targets = getMapTargets({save,scene:{residentPositions:{turtle:{currentX:17,currentZ:-8}}},discovered:new Set(["glade"])}, all);
  assert.deepEqual(targets.filter(spec => spec.kind === "resident" || spec.kind === "quest").map(({x,z}) => [x,z]),[[17,-8],[17,-8]]);
  assert.ok(!targets.some(spec => ["bottle","m1",localDay()+":0"].includes(spec.id)));
  assert.equal(targets.find(spec => spec.id === "moon-lake").label,"未到访的地标");
  assert.equal(mapDistance(103),105);
  const snap = closestWalkable(riverX(moonLakeZ),moonLakeZ);
  assert.ok(snap && canWalk(snap.x,snap.z) && Math.hypot(snap.x-riverX(moonLakeZ),snap.z-moonLakeZ) <= 6);
});
