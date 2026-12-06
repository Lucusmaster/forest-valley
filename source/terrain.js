export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export const mix = (a, b, k) => a + (b - a) * k;
export const worldEdge = { west: -78, east: 78, north: -69, south: 118 };
export const riverStart = worldEdge.north + 26;
export const riverEnd = worldEdge.south + 13;
export const waterLevel = .04;
export const southStart = 60;
export const moonLakeZ = 92;
function smooth(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
export const riverX = (z) =>
  8 + 8 * Math.sin(z * 0.073) + 2 * Math.sin(z * 0.14);
export const lakeStillness = z => Math.exp(-((z - moonLakeZ) ** 2) / 81) * smooth(moonLakeZ - 23, moonLakeZ - 13, z);
export const worldAxes = (x, z) => [x / (x < 0 ? -worldEdge.west : worldEdge.east),
  z / (z < 0 ? -worldEdge.north : worldEdge.south)];
export function insideWorld(x, z) {
  const [u, v] = worldAxes(x, z);
  const legacyZ = z / -worldEdge.north;
  return u ** 6 + mix(legacyZ ** 6, v ** 6, smooth(southStart, -worldEdge.north, z)) < 1;
}
export function riverHalfWidth(z) {
  const mirrorBend = 6.0 * Math.exp(-((z - 19) ** 2) / 128);
  const upperPool = 2.2 * Math.exp(-((z + 25) ** 2) / 107);
  return (3.36 + mirrorBend + upperPool) * clamp((z - riverStart) * 0.55, 0.014, 1) +
    11.64 * lakeStillness(z) - 1.35 * smooth(103, 113, z);
}
export const waterfalls = [[29.15, 0.99, 5.1], [31.1, 0.40, 4.25], [33.4, 0.51, 5.85]];
export const bridgeZ = -8,
  bridgeX = riverX(bridgeZ);
export const spawn = { x: -42, z: 29 },
  seat = { x: 39, z: -36 };
// The entrance faces the falls across the glade. The trail turns back towards the creek after the gate.
export const moonGate = { x: spawn.x + 4.7, z: spawn.z - .48, yaw: Math.atan2(-4.7, .48) };
// The display faces the approach from the trail across a low meadow shoulder.
export const tarotStand = { x: -18.9, z: 25.15, yaw: -2.4 };
const standFrontX = Math.sin(tarotStand.yaw), standFrontZ = Math.cos(tarotStand.yaw);
export function tarotStandClearance(x, z, padding = 0) {
  const dx = x - tarotStand.x, dz = z - tarotStand.z;
  const radius = 2.5 + padding, approach = 3;
  if (Math.abs(dx) > radius + approach || Math.abs(dz) > radius + approach) return false;
  const along = clamp(dx * standFrontX + dz * standFrontZ, 0, approach);
  return (dx - along * standFrontX) ** 2 + (dz - along * standFrontZ) ** 2 < radius ** 2;
}
export const trailMoments = {
  dew: { x: -39.5, z: 26.4 },
  chime: { x: -16, z: -40.1 },
};
const shore = (z, side, margin) => [riverX(z) + side * (riverHalfWidth(z) + margin), z];
export const lakePavilion = { x: riverX(moonLakeZ) + .3, z: moonLakeZ + 3.6, y: waterLevel + .43, radius: 2.6 };
const westLanding = shore(89, -1, 2.3), eastLanding = shore(93.5, 1, 2.3);
export const lakeBoardwalk = {
  width: 1.24,
  points: [westLanding, shore(89, -1, -.2), [lakePavilion.x - 8.6, 89],
    [lakePavilion.x - 5.1, 94.7], [lakePavilion.x - 2.3, 95.6], [lakePavilion.x, lakePavilion.z],
    [lakePavilion.x + 2.3, 95.5], [lakePavilion.x + 7, 93.5], [lakePavilion.x + 11, 93.5], eastLanding]
    .map(([x, z]) => [x, z, lakePavilion.y]),
};
export const southPaths = [
  [[-11, 23], shore(31, -1, 4), shore(40, -1, 4), shore(47, -1, 4), shore(55, -1, 4),
    shore(64, -1, 4), shore(72, -1, 4), shore(79, -1, 4.4), shore(83, -1, 4),
    [westLanding[0], 85.6], westLanding],
  [[bridgeX + 7, bridgeZ], shore(-3, 1, 5.5), shore(5, 1, 5.5), shore(14, 1, 5.5),
    shore(21, 1, 5.5), shore(28, 1, 5), shore(35, 1, 4.5), shore(43, 1, 4.2),
    shore(51, 1, 4), shore(60, 1, 4), shore(68, 1, 4), shore(76, 1, 4), shore(83, 1, 5),
    shore(89, 1, 4), eastLanding],
];
const fishingZ = -24;
export const fishingSpot = {
  x: riverX(fishingZ) - riverHalfWidth(fishingZ) - 1.45,
  z: fishingZ,
  target: { x: riverX(-25.5) + 0.15, z: -25.5 },
  radius: 2.4,
};
// The landing runs east from firm ground to the water. Heights also drive movement.
export const fishingDeck = {
  x: fishingSpot.x + .24, z: fishingSpot.z, width: 2.62, depth: 2.75,
  y: ground(fishingSpot.x, fishingSpot.z) + .18,
};
export const sites = [
  {
    id: "glade",
    name: "林间空地",
    ...spawn,
    radius: 7,
    icon: "tree",
    description: "两条小路在林缘分开。轻触路旁带露水的蕨叶，沿向溪谷的小路还能遇到林蝶。",
    note: "沿林缘走到透光处，停下来看看草花之间。",
  },
  {
    id: "shallows",
    name: "镜水湾",
    x: riverX(18) - riverHalfWidth(18) - 1.75,
    z: 18,
    radius: 7.5,
    icon: "water",
    description: "沿板岩来到浅滩。停下脚步，可以看到睡莲下的鱼群和岸边觅食的白鹭。",
    note: "拨水时鱼群会散开，水静下来后，才陆续游回浮叶旁。",
  },
  {
    id: "bridge",
    name: "溪谷木桥",
    x: bridgeX,
    z: bridgeZ,
    radius: 4,
    icon: "bridge",
    description: "沿木板穿过溪谷，也可以在桥上扶栏听水。",
    note: "脚下换成木板，溪流从桥底穿过。",
  },
  {
    id: "overlook",
    name: "高处观景坡",
    ...seat,
    radius: 8,
    icon: "mountain",
    description: "走近观景石坐一会儿，或到东侧的木架边放一盏天灯。",
    note: "走到树梢上方，山谷沿着溪水展开。",
  },
  {
    id: "ridge",
    name: "林脊风口",
    x: -18,
    z: -43,
    radius: 8,
    icon: "mountain",
    description: "从北面山路穿出林缘，在石堆旁拨响一串竹铃。",
    note: "林间露出一道开口，风掠过坡上的草叶。",
  },
  {
    id: "fishing",
    name: "芦岸钓台",
    x: fishingSpot.x,
    z: fishingSpot.z,
    radius: 4.1,
    icon: "fishing",
    description: "从木桥西端沿溪向北走。竹竿搭在临水的木架上，浮漂沉下时就能提竿。",
    note: "芦苇间藏着一座小木台，竹竿正对着上游静水。",
  },
  { id: "camp", name: "林间营地", x: -27.5, z: 31.0, radius: 7.2, icon: "tree", description: "林间空地东侧有手作木桩台和篝火。", note: "可以拾些溪谷材料，慢慢布置营地。" },
  { id: "moon-lake", name: "芦花月湖", x: westLanding[0], z: westLanding[1], radius: 8, icon: "water",
    description: "溪水在芦花之间铺开。沿木栏过湖，可在小亭停下来观鸟。",
    note: "风走过芦花，湖面还留着一片静。" },
];
export const discoverySites = sites.filter(site => site.id !== "camp");
export const legacyPaths = [
  [
    [-42, 29],
    [moonGate.x, moonGate.z],
    [-34.6, 27.72],
    [-28, 23],
    [-11, 23],
    [sites[1].x - 1, 18],
    [3, 9],
    [-4, -2],
    [bridgeX - 7, -8],
    [bridgeX + 7, -8],
    [19, -16],
    [29, -23],
    [39, -36],
  ],
  [
    [-42, 29],
    [-45, 16],
    [-46, 0],
    [-41, -15],
    [-32, -28],
    [-18, -43],
    [-6, -52],
    [10, -54],
    [24, -48],
    [39, -36],
  ],
  [
    [bridgeX - 7, bridgeZ],
    [-6.9, -13.5],
    [-7.8, -18.8],
    [fishingSpot.x, fishingSpot.z],
  ],
];
export const paths = [...legacyPaths, ...southPaths];
function routeDistance(routes, x, z) {
  let dist = 1e5;
  for (const p of routes)
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1],
        [bx, bz] = p[i],
        dx = bx - ax,
        dz = bz - az,
        t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
      dist = Math.min(dist, Math.hypot(x - ax - t * dx, z - az - t * dz));
    }
  return dist;
}
export const nearPath = (x, z) => routeDistance(paths, x, z);
const boardwalkRoutes = [lakeBoardwalk.points];
export const corridorClearance = (x, z, padding = 0) => routeDistance(southPaths, x, z) < 1.45 + padding ||
  (z > 82 && (routeDistance(boardwalkRoutes, x, z) < .88 + padding ||
    Math.hypot(x - lakePavilion.x, z - lakePavilion.z) < lakePavilion.radius + padding));
export function waterDistance(x, z) {
  return Math.hypot(x - riverX(z), Math.min(0, z - riverStart - 1) * 1.5);
}
export function bankDistance(x, z) {
  return waterDistance(x, z) - riverHalfWidth(z);
}
export function ground(x, z) {
  const d = waterDistance(x, z) * 3.36 / Math.max(3.36, riverHalfWidth(z)),
    slope = 13 * Math.exp(-((x - 39) ** 2 / 650 + (z + 36) ** 2 / 860)),
    edge = Math.max(Math.abs(x) / (worldEdge.east - 1), Math.abs(z) /
      (1 + mix(-worldEdge.north, worldEdge.south, smooth(southStart, -worldEdge.north, z)))),
    rough =
      0.7 * Math.sin(x * 0.095 + z * 0.07) +
      0.55 * Math.cos(z * 0.13) +
      0.35 * Math.sin(x * 0.22 - z * 0.06);
  const base =
    mix(-1.05 + 0.34 * Math.min(d, 10), 3.7 + slope + rough, smooth(3, 18, d)) +
    Math.pow(Math.max(0, edge - 0.82), 2) * 140;
  // A shallow glade opens the view from the entrance towards the footbridge.
  // Movement and the rendered terrain use this same continuous height field.
  const t = clamp((x - spawn.x) / (bridgeX - spawn.x), 0, 1);
  const sightZ = spawn.z + (bridgeZ - spawn.z) * t;
  const opening =
    (1 - smooth(3.2, 8.5, Math.abs(z - sightZ))) *
    smooth(-44, -36, x) *
    (1 - smooth(0, 5, x));
  const landscape = mix(base, Math.min(base, 3.6 - 2.65 * t), opening);
  // The rock vault sits above an excavated shore rather than intersecting the hillside.
  const caveX = riverX(31.1) + riverHalfWidth(31.1) + 1.2;
  const vault = (1 - smooth(3.1, 5.8, Math.abs(x - caveX))) *
    (1 - smooth(3.3, 6.5, Math.abs(z - 31.1)));
  const former = mix(landscape, Math.min(landscape, .34), vault);
  if (z <= 74 || z >= 111) return former;
  const margin = bankDistance(x, z);
  const west = x < riverX(z);
  const shoreHeight = mix(waterLevel - .55, waterLevel + .015, smooth(-3, -.3, margin)) +
    (waterLevel + .43 - (waterLevel + .015)) * clamp((margin + .3) / 2.6, 0, 1);
  const lakeBlend = smooth(74, 83, z) * (1 - smooth(101, 111, z)) * (1 - smooth(west ? 2.5 : 2.35, 7, margin));
  const island = .34 * (1 - smooth(1, 2.25, Math.hypot(x - lakePavilion.x, z - lakePavilion.z)));
  return mix(former, Math.max(shoreHeight, island ? waterLevel + island : -1), lakeBlend);
}
export function bridgeDeck(x, z) {
  if (Math.abs(z - bridgeZ) > 1.65 || Math.abs(x - bridgeX) > 8) return null;
  return 1.5 + 0.14 * Math.cos(((x - bridgeX) * Math.PI) / 16);
}
export function walkHeight(x, z) {
  return Math.max(ground(x, z), realmDeck(x, z) ?? -100, bridgeDeck(x, z) ?? -100,
    boardwalkDeck(x, z) ?? -100, onFishingDeck(x, z) ? fishingDeck.y : -100);
}
export function boardwalkDeck(x, z) {
  if (z < 87 || z > lakePavilion.z + lakePavilion.radius) return null;
  if (Math.hypot(x - lakePavilion.x, z - lakePavilion.z) <= lakePavilion.radius ||
    routeDistance(boardwalkRoutes, x, z) <= lakeBoardwalk.width / 2) return lakePavilion.y;
  return null;
}
export function onFishingDeck(x, z) {
  return Math.abs(x - fishingDeck.x) <= fishingDeck.width / 2 &&
    Math.abs(z - fishingDeck.z) <= fishingDeck.depth / 2;
}
export function canWalk(x, z) {
  return (
    insideWorld(x, z) &&
    (bankDistance(x, z) > -0.38 || bridgeDeck(x, z) !== null || onFishingDeck(x, z) ||
      realmDeck(x, z) !== null || boardwalkDeck(x, z) !== null)
  );
}
export function canTraverse(x, z) {
  return insideWorld(x, z);
}
const bayZ = 18.7;
const bayBank = riverX(bayZ) - riverHalfWidth(bayZ);
export const creekStones = Array.from({ length: 6 }, (_, i) => ({
  x: bayBank + .20 + i * 1.56, z: bayZ + .25 * Math.sin(i * 1.25),
  width: i === 5 ? 1.54 : .91, radius: i === 5 ? 2.05 : .91, y: .23 + i * .039,
}));
export const pianoStone = creekStones.at(-1);

const caveZ = 31.1, caveBank = riverX(caveZ) + riverHalfWidth(caveZ);
export const echoCave = { x: caveBank + 1.4, z: caveZ, startX: caveBank - .9, endX: caveBank + 3.45,
  pathX: caveBank - .55, north: 29.4, south: 34.25, y: .49 };

const canopyPlan = [[37.1,-38.1,0], [35.7,-41.4,.1], [35.5,-45.2,1.3], [37.7,-48.35,3],
  [41.5,-49.2,4.3], [45,-47.5,5.25], [47.2,-44,5.3]];
// An explicit rise above the starting shoulder keeps every span under a 1:2 grade.
export const canopyRoute = canopyPlan.map(([x,z,rise]) => [x, z, ground(37.1,-38.1) + rise]);
export const canopyWidth = 1.04;
const [canopyX, canopyZ, canopyY] = canopyRoute.at(-1);
export const canopyPavilion = { x: canopyX, z: canopyZ, y: canopyY, radius: 2.65 };

export const secretRealms = [
  { id: "echo-cave", name: "水帘回声洞", x: echoCave.x, z: caveZ,
    note: "水帘垂在洞口。轻声敲一下石壁，听听回声。" },
  { id: "creek-stones", name: "镜水湾 · 溪心琴石", x: pianoStone.x, z: pianoStone.z,
    note: "顺着湿润的青石走到溪心，听水，也可以弹一段旋律。" },
  { id: "canopy-walk", name: "古树林冠 · 观林亭", x: canopyX, z: canopyZ,
    note: "绳桥沿树梢缓缓抬升，亭中留着一面手碟。" },
];

export function canopyDeck(x, z) {
  if (x < 33.5 || x > 50 || z < -51 || z > -36.5) return null;
  if (Math.hypot(x - canopyX, z - canopyZ) <= canopyPavilion.radius) return canopyY;
  let distance = canopyWidth, height = null;
  for (let i = 1; i < canopyRoute.length; i++) {
    const [ax, az, ay] = canopyRoute[i - 1], [bx, bz, by] = canopyRoute[i];
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const gap = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (gap > distance) continue;
    distance = gap;
    height = mix(ay, by, t);
  }
  return height;
}

export function caveDeck(x, z) {
  if (z >= echoCave.north && z <= echoCave.south && Math.abs(x - echoCave.pathX) < .88)
    return echoCave.y;
  if (x >= echoCave.startX && x <= echoCave.endX && Math.abs(z - caveZ) < 1.65)
    return echoCave.y;
  return null;
}

export function stoneDeck(x, z) {
  if (z < bayZ - 2.1 || z > bayZ + 2.4 || x < bayBank - 1 || x > pianoStone.x + pianoStone.width) return null;
  let y = null;
  for (const stone of creekStones) {
    const d = Math.hypot((x - stone.x) / stone.width, (z - stone.z) / stone.radius);
    if (d <= 1) y = Math.max(y ?? 0, stone.y - .048 * d ** 4);
  }
  return y;
}

export function realmDeck(x, z) {
  return canopyDeck(x, z) ?? caveDeck(x, z) ?? stoneDeck(x, z);
}

export function secretRealmAt(x, z, feetY) {
  const deck = canopyDeck(x, z);
  if (deck !== null && feetY >= deck - .24) return secretRealms[2];
  if (x >= echoCave.startX && x <= echoCave.endX && Math.abs(z - caveZ) < 1.64) return secretRealms[0];
  if (stoneDeck(x, z) !== null) return secretRealms[1];
  return null;
}

// Keep trees, random boulders and old cliff slabs out of the new walking corridors.
export function realmClearance(x, z, padding = 0) {
  if (corridorClearance(x, z, padding)) return true;
  if (z > 28.0 - padding && z < 36.3 + padding &&
    x > echoCave.startX - 1.3 - padding && x < echoCave.endX + 1.75 + padding) return true;
  if (canopyDeck(x, z) !== null || Math.hypot(x - canopyX, z - canopyZ) < 3.6) return true;
  return stoneDeck(x, z) !== null;
}

export function rng(seed = 8231) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
