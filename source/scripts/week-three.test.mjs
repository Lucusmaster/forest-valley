import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import { build } from "esbuild";
import {
  canWalk, canopyPavilion, canopyRoute, creekStones, discoverySites, echoCave, ground,
  pianoStone, secretRealmAt, secretRealms, walkHeight,
} from "../terrain.js";
import { residentMode, residentShelters, residents } from "../residents.js";
import { sculptResident } from "../resident-models.js";
import { ValleySave } from "../save.js";
import { ValleyInstrument, instrumentNames } from "../instrument.js";

function checkRoute(points, maxRise) {
  let previous;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i];
    for (let j = 0; j <= 24; j++) {
      const u = j / 24, x = ax + (bx - ax) * u, z = az + (bz - az) * u;
      assert.ok(canWalk(x, z), "walkable at " + x + "," + z);
      const y = walkHeight(x, z);
      if (previous !== undefined) assert.ok(Math.abs(previous - y) <= maxRise, "continuous rise " + previous + " → " + y);
      previous = y;
    }
  }
}

test("cave shore, jumping stones and canopy ramp use their rendered walking heights", () => {
  const cave = echoCave;
  checkRoute([[cave.pathX,35.0],[cave.pathX,cave.z],[cave.x,cave.z],[cave.endX-.42,cave.z]], .17);
  assert.equal(secretRealmAt(cave.x,cave.z,walkHeight(cave.x,cave.z)).id, "echo-cave");
  assert.equal(secretRealmAt(cave.pathX,35,walkHeight(cave.pathX,35)), null);

  checkRoute(creekStones.map(({x,z}) => [x,z]), .095);
  creekStones.forEach(({x,y,z}, i) => {
    assert.equal(walkHeight(x,z), y);
    assert.ok(y > .20);
    const prev = creekStones[i-1];
    if (prev) {
      const distance = Math.hypot(x-prev.x,z-prev.z);
      assert.ok(distance >= 1.4 && distance <= 1.8);
    }
  });
  assert.equal(secretRealmAt(pianoStone.x,pianoStone.z,pianoStone.y).id, "creek-stones");

  checkRoute(canopyRoute, .17);
  canopyRoute.forEach(([x,z,y], i) => {
    assert.ok(Math.abs(walkHeight(x,z)-y) < .05);
    if (i) {
      const [ax,az,ay] = canopyRoute[i-1];
      assert.ok((y-ay)/Math.hypot(x-ax,z-az) < .5);
    }
  });
  const pavilion = canopyPavilion;
  assert.ok(pavilion.y - ground(pavilion.x,pavilion.z) > 4);
  assert.equal(secretRealmAt(pavilion.x,pavilion.z,pavilion.y).id, "canopy-walk");
  assert.equal(secretRealmAt(pavilion.x,pavilion.z,ground(pavilion.x,pavilion.z)), null);
});

test("resident schedules prioritize shelter and face the same world coordinates used for greetings", () => {
  for (const sky of ["morning","day","dusk","twilight"]) {
    assert.equal(residentMode(sky,"rain"),"rain");
    assert.equal(residentMode(sky,"thunder"),"rain");
    for (const weather of ["sunny","cloudy","fog","wind"])
      assert.equal(residentMode(sky,weather), sky === "twilight" ? "twilight" : "sunny");
  }
  for (const [id, [x,z]] of Object.entries(residentShelters)) {
    assert.equal(canWalk(x,z), true, id);
    assert.ok(Math.hypot(x-residents[id].x,z-residents[id].z) > 2);
    const tracked = new Set();
    const model = sculptResident(id, {headHeight:id==="turtle"?.37:.58}, tracked);
    assert.ok(model.leftEye.isGroup && model.rightEye.isGroup);
    assert.notEqual(model.tail, model.body);
    assert.equal(model.legs.length,4);
    model.root.traverse(mesh => {
      if (!mesh.isMesh) return;
      assert.equal(mesh.material.flatShading ?? false, false);
      assert.notEqual(mesh.geometry.type, "IcosahedronGeometry");
      tracked.add(mesh.geometry);
      tracked.add(mesh.material);
      if (mesh.isInstancedMesh) tracked.add(mesh);
    });
    tracked.forEach(resource => resource.dispose());
  }
});

test("the fifth instrument unlocks once, equips immediately and round-trips through a v1 save", context => {
  const strings = new Map();
  const prev = Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{
    getItem:key => strings.get(key) ?? null,
    setItem:(key,value) => strings.set(key,value),
  }});
  context.after(() => prev ? Object.defineProperty(globalThis,"localStorage",prev) : delete globalThis.localStorage);
  const key = "xinyu.valley.save.v1.guest";
  strings.set(key,JSON.stringify({version:1,accountId:"guest",codex:{dew:{stage:2}},
    music:{equipped:"flute",unlockedInstruments:["kalimba","flute","harp","ocarina"]}}));
  const save = new ValleySave();
  assert.equal(instrumentNames.handpan,"空灵手碟");
  assert.equal(Object.keys(instrumentNames).length,5);
  assert.equal(save.data.music.unlockedInstruments.includes("handpan"),false);
  const instrument = Object.create(ValleyInstrument.prototype);
  instrument.game = { save };
  instrument.releaseAll = instrument.sync = instrument.syncHeld = () => {};
  assert.equal(instrument.unlock("handpan"),true);
  assert.equal(instrument.unlock("handpan"),false);
  assert.equal(instrument.unlock("unknown"),false);
  save.flush();
  const restored = new ValleySave();
  assert.equal(restored.data.version,1);
  assert.equal(restored.data.codex.dew.stage,2);
  assert.equal(restored.data.music.equipped,"handpan");
  assert.deepEqual(restored.data.music.unlockedInstruments,["kalimba","flute","harp","ocarina","handpan"]);
});

test("secret realms extend the valley independently of the original landmark and codex counts", async () => {
  assert.deepEqual(secretRealms.map(realm=>realm.id),["echo-cave","creek-stones","canopy-walk"]);
  assert.equal(discoverySites.length,7);
  const { outputFiles } = await build({
    entryPoints:[resolve(import.meta.dirname,"../codex.js")],
    bundle:true,write:false,format:"esm",
    plugins:[{
      name:"codex-unit-models",
      setup(builder) {
        builder.onResolve({filter:/model-kit\.js$/},() => ({ path:"model-kit",namespace:"stub" }));
        builder.onLoad({filter:/.*/,namespace:"stub"},() => ({
          contents:"export const cloneModel=()=>null; export const onModelsReady=()=>()=>{};",
        }));
      },
    }],
  });
  const { codex } = await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
  assert.equal(codex.length,28);
  const source = resolve(import.meta.dirname,"..");
  for (const file of await readdir(source)) {
    if (!/\.(?:js|html)$/.test(file)) continue;
    assert.doesNotMatch(await readFile(resolve(source,file),"utf8"),
      /<\s*select\b|createElement\(\s*["'`]select["'`]/i, file);
  }
});

