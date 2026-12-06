import * as T from "three";
import { bridgeX, bridgeZ, fishingSpot, walkHeight } from "./terrain.js";
import { localDay } from "./valley-date.js";

export const residents = {
  turtle: { name: "阿砚", x: bridgeX + 6.8, z: bridgeZ - 1.2, color: 0x819771, accent: 0x596942, sheet: "mist-letter", lines: ["风经过竹铃时，会停一小下。愿意替我去听听吗？", "也许有一处风景，值得为它停下来留张影。", "南边的路牌松了。有两块漂流木，就能把它扶稳。"] },
  fox: { name: "栗尾", x: 34.5, z: -31.5, color: 0xb8794f, accent: 0xf0d2ad, sheet: "slope-nap", lines: ["你慢慢来，我也慢慢来。", "林鸟会记得哪里有松果。营地有个小台子。", "观景石上有一小片风。坐着听一会儿吧。"] },
  otter: { name: "阿木", x: fishingSpot.x - 2.6, z: fishingSpot.z + 2.8, color: 0x866450, accent: 0xd9bd97, sheet: "lantern-ripple", lines: ["浮漂轻轻一沉时，溪水就有回音了。", "旧灯有些暗。两块微光萤石就够照亮它。", "溪水往前流。你愿意放一只纸船或河灯吗？"] }
};

export const turtleMemoryAnchors = Object.freeze({
  "bridge-listen": Object.freeze([bridgeX + 3.1, bridgeZ - 1.35]),
  "rain-visit": Object.freeze([residents.turtle.x + 1.15, residents.turtle.z - 1.45]),
  "lake-watch": Object.freeze([bridgeX + 5.2, bridgeZ + 2.35]),
});

const turtleMemoryLines = Object.freeze({
  "bridge-listen": "上次你在桥边听了很久的水。今天风小，我挪近了些，一起听吧。",
  "rain-visit": "记得你上次是在雨里来的。今天的地干爽些了，慢慢走就好。",
  "lake-watch": "上次你去了月湖边。听说那里的水比桥下更静，我替你守着归路。",
});

export function turtleMemoryResponse(kind) {
  return turtleMemoryLines[kind] || null;
}

export function promoteVisitMemory(save) {
  const memory = save?.data?.memory;
  if (!memory || !memory.currentMoment) return false;
  memory.lastVisitMoment = { ...memory.currentMoment };
  memory.currentMoment = null;
  save.schedule();
  return true;
}

export function recordVisitMoment(save, kind, now = Date.now()) {
  if (!save?.data || !Object.hasOwn(turtleMemoryLines, kind)) return false;
  save.data.memory ||= { lastVisitMoment: null, currentMoment: null };
  save.data.memory.currentMoment = { kind, at: now };
  save.schedule();
  return true;
}

const residentHeadHeight = id => id === "turtle" ? .37 : .58;

export function questEvent(game, id, notify = true) {
  const quest = game.save.data.quests[id];
  if (quest?.status !== "active") return false;
  const resident = id.split("-")[0];
  quest.status = "done";
  quest.progress = 1;
  const {affinity, music} = game.save.data;
  affinity[resident] = Math.min(5, affinity[resident] + 1);
  const { name, sheet } = residents[resident];
  if (id.endsWith("-3") && !music.unlockedSheets.includes(sheet)) music.unlockedSheets.push(sheet);
  game.save.schedule();
  if (notify) game.showDiscovery(name + "的委托完成了", "溪谷记下了这件小事。");
  return true;
}

export function talk(game, id) {
  const { quests, affinity, inventory } = game.save.data;
  const spec = { ...residents[id], id, headHeight: residentHeadHeight(id) };
  const { lines } = spec;
  const greet = (line, marker) => {
    if (game.greetResident) game.greetResident(spec, affinity[id], line, marker);
    else game.showDiscovery(spec.name, line);
  };
  const chatId = id + "-chat";
  if (quests[chatId]?.day !== localDay()) {
    quests[chatId] = { day: localDay(), status: "done", progress: 1 };
    affinity[id] = Math.min(5, affinity[id] + 1);
    game.save.schedule();
  }
  const memoryKind = id === "turtle" ? game.save.data.memory?.lastVisitMoment?.kind : null;
  const memoryLine = memoryKind ? turtleMemoryResponse(memoryKind) : null;
  if (memoryLine && !game._turtleMemoryGreeted) {
    game._turtleMemoryGreeted = true;
    return greet(memoryLine, "记得上次 · 溪谷重逢");
  }
  const index = lines.findIndex((_, i) => quests[id + "-" + (i + 1)]?.status !== "done");
  if (index < 0) return greet(memoryLine || "你来了。今天的风吹得很轻。", memoryLine ? "记得上次 · 溪谷重逢" : "已完成 · 溪谷来信");
  const key = id + "-" + (index + 1);
  const wasActive = quests[key]?.status === "active";
  quests[key] ||= { status: "active", progress: 0, at: Date.now() };
  game.save.schedule();
  const material = { "turtle-3": "driftwood", "otter-2": "fluorite" }[key];
  if (material && wasActive && inventory.materials[material] >= 2) {
    inventory.materials[material] -= 2;
    questEvent(game, key, false);
  }
  if (key === "fox-1" || key === "fox-2" && inventory.crafted.includes("pinecone-feeder")) questEvent(game, key, false);
  const marker = quests[key].status === "done" ? "已完成 · 居民委托" : wasActive ? "进行中 · 居民委托" : "新委托 · 居民来信";
  greet(lines[index], marker);
}

export const fireflyPath = [[-10, 16], [-14, 19], [-21, 22], [-26, 22], [-31, 21]];


import { canWalk, rng } from "./terrain.js";
import { sculptResident } from "./resident-models.js";
import { matte, part, rounded, stroke } from "./sculpt-kit.js";
import { freezeLocalTransform, mergeRigidParts } from "./static-meshes.js";

const isRain = weather => weather === "rain" || weather === "thunder";
export const residentMode = (sky, weather) => isRain(weather) ? "rain" : sky === "twilight" ? "twilight" : "sunny";

export const residentShelters = {
  turtle: [residents.turtle.x + 2.05, residents.turtle.z - 2.15],
  fox: [residents.fox.x - 2.7, residents.fox.z - 1.25],
  otter: [residents.otter.x - 2.15, residents.otter.z + 1.1],
};
const fireCircle = [[-27.3, 28.4], [-25.0, 30.6], [-29.3, 32.9]];
const nearFire = [[-27.3, 29.2], [-25.8, 30.8], [-28.8, 32.2]];
const residentsById = Object.entries(residents);

function carveShelters(scene, tracked, sphere) {
  const root = new T.Group();
  const bark = matte(0x735747, { vertexColors:true });
  const warm = matte(0xae8861, { vertexColors:true });
  const moss = matte(0x69704a, { vertexColors:true });
  for (const [x, z] of Object.values(residentShelters)) {
    const y = walkHeight(x,z);
    part(root, sphere, bark, x,y+1.16,z+.73,.89,1.48,.73).rotation.z = .14;
    part(root, sphere, moss, x-.18,y+1.55,z+.3,1.06,.32,.71).rotation.z = -.1;
    for (const side of [-1,1]) {
      stroke(root,bark,[[x+side*.29,y+1.43,z+.39],[x+side*.63,y+.59,z+.18],
        [x+side*.82,y+.11,z-.15],[x+side*1.15,y-.08,z-.54]],.17,14);
      stroke(root,warm,[[x+side*.16,y+1.44,z+.28],[x+side*.56,y+1.06,z+.2],
        [x+side*.63,y+.46,z-.05]],.059,14);
    }
    part(root, sphere, warm, x,y+.022,z+.06,.61,.058,.47);
  }
  mergeRigidParts(root, root.children.slice(), tracked);
  freezeLocalTransform(root);
  scene.add(root);
}

// Route commutes around scenery and across the existing footbridge. The search
// runs only when a destination changes, with a bounded grid and a binary heap.
function routeTo(x, z, tx, tz, fits) {
  const step = .72;
  const ix = Math.round(x / step), iz = Math.round(z / step);
  const ex = Math.round(tx / step), ez = Math.round(tz / step);
  const nodes = new Map(), heap = [];
  const key = (u, v) => (u + 128) * 256 + v + 128;
  const distance = (u, v) => Math.hypot(u - ex, v - ez);
  function push(node) {
    let i = heap.length;
    heap.push(node);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent].f <= node.f) break;
      heap[i] = heap[parent];
      i = parent;
    }
    heap[i] = node;
  }
  function pop() {
    const result = heap[0], last = heap.pop();
    if (!heap.length) return result;
    let i = 0;
    while (i * 2 + 1 < heap.length) {
      let child = i * 2 + 1;
      if (child + 1 < heap.length && heap[child + 1].f < heap[child].f) child++;
      if (heap[child].f >= last.f) break;
      heap[i] = heap[child];
      i = child;
    }
    heap[i] = last;
    return result;
  }
  push({u:ix,v:iz,g:0,f:distance(ix,iz),parent:null});
  let best = heap[0];
  while (heap.length && nodes.size < 9500) {
    const n = pop();
    if (nodes.has(key(n.u,n.v))) continue;
    nodes.set(key(n.u,n.v), n);
    if (distance(n.u,n.v) < distance(best.u,best.v)) best = n;
    if (distance(n.u,n.v) <= 1) break;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const u = n.u + dx, v = n.v + dz;
      if (nodes.has(key(u,v)) || !fits(u*step,v*step)) continue;
      if (dx && dz && (!fits(n.u*step,v*step) || !fits(u*step,n.v*step))) continue;
      const g = n.g + (dx && dz ? Math.SQRT2 : 1);
      push({u,v,g,f:g + 1.14 * distance(u,v),parent:n});
    }
  }
  const route = [];
  if (distance(best.u,best.v) <= 1 && canWalk(tx,tz)) route.push([tx,tz]);
  for (let n = best; n.parent; n = n.parent) route.push([n.u*step,n.v*step]);
  return route.reverse();
}

const turnToward = (from, to, factor) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * factor;
const clamp = T.MathUtils.clamp;

export function addResidents(scene, tracked, reducedMotion) {
  const random = rng(34731), sphere = rounded();
  carveShelters(scene, tracked, sphere);
  const animals = residentsById.map(([id, spec], index) => {
    const headHeight = residentHeadHeight(id);
    const model = sculptResident(id, { headHeight }, tracked);
    let sculptedParts = 0;
    model.root.traverse(part => {
      if (part.isMesh && !part.material.flatShading && part.geometry.attributes.normal) sculptedParts++;
    });
    const state = { id, name:spec.name, mode:"sunny", currentX:spec.x, currentZ:spec.z,
      headHeight, anchor:[spec.x,0,spec.z], headAnchor:[spec.x,0,spec.z], moving:false };
    model.root.position.set(spec.x, walkHeight(spec.x,spec.z), spec.z);
    model.root.rotation.y = .26;
    scene.add(model.root);
    return { ...model, id, spec, index, state, sculptedParts, targetMode:"sunny", route:[], cursor:0, posture:0,
      currentX:spec.x, currentZ:spec.z, nextBlink:2.8+random()*2.7, nextEar:4+random()*4, arrivedAt:0, phase:0 };
  });
  const list = animals.map(r => r.state);
  const states = Object.fromEntries(list.map(state => [state.id,state]));
  const beacons = [list.map(r => r.anchor), list.filter(r => r.id !== "fox").map(r => r.anchor)];
  const firefly = new T.Mesh(sphere, new T.MeshBasicMaterial({color:0xffdb7c}));
  firefly.scale.setScalar(.095);
  firefly.visible = false;
  scene.add(firefly);
  const [haloX, haloZ] = fireflyPath.at(-1);
  const halo = new T.Mesh(new T.RingGeometry(.44,.51,28), new T.MeshBasicMaterial({
    color:0xffdb7c, transparent:true, depthWrite:false, side:T.DoubleSide,
  }));
  halo.rotation.x = -Math.PI/2;
  halo.position.set(haloX,walkHeight(haloX,haloZ)+.16,haloZ);
  halo.visible = false;
  scene.add(halo);
  const headWorld = new T.Vector3();
  function update(t, dt, game, sky, weather) {
    const twilight = sky === "twilight";
    const mode = residentMode(sky,weather), still = reducedMotion.matches;
    const campWarm = game.save.data.camp.campfire !== "unlit";
    const glowAge = t - game.fireflyGlowAt;
    halo.visible = glowAge >= 0 && glowAge < 2.6;
    if (halo.visible) {
      halo.scale.setScalar(still ? 1 : 1 + glowAge * .62);
      halo.material.opacity = .58 * Math.min(1, glowAge * 8) * (1 - glowAge / 2.6);
    }
    for (const r of animals) {
      const { id, spec, root, head, body, tail, ears, legs, state, index } = r;
      const talking = game.gesture?.residentId === id;
      const dx = game.x - r.currentX, dz = game.z - r.currentZ, dist = Math.hypot(dx,dz);
      const wary = id === "fox" && dist < 6 && game.speed > 4.1;
      if (id === "fox") game.foxWary = wary;
      const memoryKind = id === "turtle" && mode === "sunny" ? game?.save?.data?.memory?.lastVisitMoment?.kind : null;
      const plan = mode === "twilight" && campWarm ? "warm" : memoryKind ? `sunny:${memoryKind}` : mode;
      if (r.targetMode !== plan) {
        r.targetMode = plan;
        const goal = mode === "rain" ? residentShelters[id] : mode === "twilight" ?
          (campWarm ? nearFire : fireCircle)[index] : (memoryKind ? turtleMemoryAnchors[memoryKind] : null);
        r.route = routeTo(r.currentX,r.currentZ,goal?.[0] ?? spec.x,goal?.[1] ?? spec.z,game.fitsPosition);
        r.cursor = 0;
        r.arrivedAt = t;
      }
      const point = r.route[r.cursor];
      let moving = false, heading = root.rotation.y;
      if (point && !talking) {
        const mx = point[0] - r.currentX, mz = point[1] - r.currentZ, length = Math.hypot(mx,mz);
        const pace = (id === "turtle" ? 1.68 : 2.33) * dt;
        const f = Math.min(1, pace/Math.max(length,.001));
        r.currentX += mx*f;
        r.currentZ += mz*f;
        if (length > .02) heading = Math.atan2(-mx,-mz);
        if (f === 1 && ++r.cursor === r.route.length) r.arrivedAt = t;
        moving = length > .02;
      } else if (!point && mode === "sunny" && !talking && !still) {
        // Idle stretches and slow loops along each resident's home clearing.
        const cycle = (t - r.arrivedAt + r.phase) % 26;
        const walk = .5 - .5 * Math.cos(Math.PI * Math.min(1,Math.max(0,cycle-7)/7));
        const back = .5 - .5 * Math.cos(Math.PI * Math.min(1,Math.max(0,cycle-16)/7));
        const away = walk - back;
        const x = spec.x + away * (index === 2 ? -.54 : .52);
        const z = spec.z + away * (index === 2 ? .44 : -.74);
        if (canWalk(x,z)) {
          const mx = x-r.currentX, mz = z-r.currentZ;
          moving = Math.hypot(mx,mz) > .009;
          if (moving) heading = Math.atan2(-mx,-mz);
          r.currentX += mx * (1-Math.exp(-2.4*dt));
          r.currentZ += mz * (1-Math.exp(-2.4*dt));
        }
      }
      const settled = !point && mode !== "sunny";
      r.posture += (Number(settled)-r.posture) * (1-Math.exp(-4*dt));
      const gaze = dist < 8 && !still;
      const toward = Math.atan2(-dx,-dz);
      if (!moving && gaze) heading = toward;
      else if (settled && mode === "twilight") heading = Math.atan2(r.currentX+34,r.currentZ-25);
      root.rotation.y = turnToward(root.rotation.y,heading,1-Math.exp(-(moving?6:2.5)*dt));
      const stride = still ? 0 : moving ? Math.sin(t*12+index) : 0;
      root.position.set(r.currentX, walkHeight(r.currentX,r.currentZ)+Math.abs(stride)*.021-(wary?.066:0), r.currentZ);
      const nod = settled && mode === "twilight" ? .14 * Math.max(0,Math.sin(t*.85+index)) ** 9 : 0;
      const weatherShake = settled && mode === "rain" ? .18 * Math.sin(t*21) * Math.max(0,Math.sin(t*.69+index)) ** 13 : 0;
      head.position.y = state.headHeight - .085*r.posture;
      const angle = gaze ? clamp(toward-root.rotation.y - 2*Math.PI*Math.round((toward-root.rotation.y)/(2*Math.PI)), -.72,.72) : 0;
      const pitch = gaze ? clamp(Math.atan2(game.feetY + game.eye - root.position.y - head.position.y, Math.max(.3,dist)), -.28,.35) : 0;
      const damp = 1-Math.exp(-8*dt);
      head.rotation.y += (angle-head.rotation.y)*damp;
      head.rotation.x += ((still ? 0 : pitch + nod)-head.rotation.x)*damp;
      head.rotation.z = still ? 0 : weatherShake;
      body.scale.y = still ? 1 : 1 + .035*Math.sin(t*(settled?1.18:2.1)+index) - .08*r.posture;
      tail.rotation.y = still ? 0 : Math.sin(t*(mode==="rain"?1.13:2.0)+index) * (settled?.085:.24);
      for (let i = 0; i < legs.length; i++) legs[i].rotation.x = stride * (i===0 || i===3 ? .24 : -.24);
      if (t > r.nextBlink + .14) r.nextBlink += 2.8 + random()*2.7;
      const blink = clamp((t-r.nextBlink)/.14,0,1);
      r.leftEye.scale.y = r.rightEye.scale.y = still ? 1 : Math.max(.07,(1-.95*Math.sin(Math.PI*blink))*(settled && mode==="twilight"?.65:1));
      if (t > r.nextEar+.34) r.nextEar = t+4+random()*5;
      const flick = clamp((t-r.nextEar)/.34,0,1);
      for (let i = 0; i < ears.length; i++) ears[i].rotation.z = (i ? -1 : 1) *
        ((id==="fox"?.27:.47) + (still ? 0 : .18*Math.sin(flick*2*Math.PI)+weatherShake*.35));
      head.getWorldPosition(headWorld);
      state.mode = mode;
      state.currentX = state.anchor[0] = r.currentX;
      state.currentZ = state.anchor[2] = r.currentZ;
      state.headAnchor[0] = headWorld.x;
      state.headAnchor[1] = headWorld.y;
      state.headAnchor[2] = headWorld.z;
      state.anchor[1] = headWorld.y + .51;
      state.moving = moving;
    }
    firefly.visible = twilight;
    if (!twilight) return;
    const progress = game.fireflyProgress || 0;
    const a = fireflyPath[Math.floor(progress)], b = fireflyPath[Math.min(fireflyPath.length - 1, Math.ceil(progress))];
    const f = progress % 1, x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f;
    firefly.position.set(x, walkHeight(x,z) + 1.1 + (still ? 0 : Math.sin(t * 3) * .12), z);
  }
  return { states, list, beacons, update,
    setModels(scenes) {
      for (const resident of animals) resident.setModel(scenes[`resident_${resident.id}`]);
    },
    stats: () => Object.fromEntries(animals.map(({ id,state,sculptedParts,leftEye }) => [id, {
    mode:state.mode, x:state.currentX, z:state.currentZ, moving:state.moving, anchor:state.anchor,
    sculptedParts, eyelid:leftEye.scale.y,
  }])) };
}

export function guideFirefly(game, dt) {
  if (game.fireflyProgress === undefined || game.scene.getAtmosphere().id !== "twilight") return;
  const index = Math.floor(game.fireflyProgress);
  const [x, z] = fireflyPath[index];
  if (Math.hypot(game.x - x, game.z - z) > 9) return;
  game.fireflyProgress = Math.min(4, game.fireflyProgress + dt * .21);
  const [endX, endZ] = fireflyPath.at(-1);
  if (game.fireflyProgress < 4 || Math.hypot(game.x - endX, game.z - endZ) > 3) return;
  game.fireflyProgress = undefined;
  const { stats, music } = game.save.data;
  stats.fireflyGuides++;
  if (!music.unlockedInstruments.includes("ocarina")) music.unlockedInstruments.push("ocarina");
  game.save.schedule();
  game.fireflyGlowAt = game.time;
  game.showDiscovery("点点找到了萤光菌丛", "星夜陶笛已可在随身乐器中使用。");
}

