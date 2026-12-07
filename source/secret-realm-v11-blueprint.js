/**
 * secret-realm-v11-blueprint.js
 *
 * Complete spatial blueprint & geometry constraints for the redesigned Secret Realm (V11).
 * Every coordinate, ramp slope (<22°), geyser lift, raft dock, and current channel is defined
 * in ONE single source of truth shared by 3D world generation, physics, HUD compass, and
 * the automated playthrough bot test.
 */

export const WATER_LEVEL = {
  LOW: 0,  // y = -3.0m (exposes lakebed Tide Core & West submerged prism)
  MID: 1,  // y = +0.04m (mirror-flat lake flush with North Echo Ring & Central Plaza)
  HIGH: 2, // y = +3.2m (elevates West Mirror Raft to 2nd-floor light corridor)
};

export const WATER_LEVEL_Y = {
  [WATER_LEVEL.LOW]: -3.0,
  [WATER_LEVEL.MID]: 0.04,
  [WATER_LEVEL.HIGH]: 3.2,
};

/** Compact circular basin (radius ~30m) — zero tedious backtracking */
export const V11_LANDMARKS = {
  southEntry:  { id: 'southEntry',  label: '南·水帘入口', short: '南', x: 0,   y: 1.6,  z: 30,  color: '#cbd5e1' },
  centerTower: { id: 'centerTower', label: '中·沉星古塔', short: '中', x: 0,   y: 0.2,  z: 0,   color: '#7ef2ff' },
  eastSluice:  { id: 'eastSluice',  label: '东·潮汐水闸', short: '东', x: 26,  y: 1.4,  z: 2,   color: '#fbbf24' },
  eastCore:    { id: 'eastCore',    label: '东·湖底核心', short: '核', x: 15,  y: -2.8, z: 4,   color: '#fde047' },
  eastAlcove:  { id: 'eastAlcove',  label: '东·避水石拱', short: '避', x: 18,  y: -2.8, z: -1,  color: '#34d399' },
  westPrism:   { id: 'westPrism',   label: '西·底层棱镜', short: '棱', x: -22, y: -2.7, z: 2,   color: '#fef08a' },
  westRaft:    { id: 'westRaft',    label: '西·浮舟镜台', short: '西', x: -26, y: -2.8, z: 0,   color: '#fef08a' },
  northEcho:   { id: 'northEcho',   label: '北·回声巨钟', short: '北', x: 0,   y: 0.25, z: -28, color: '#34d399' },
  towerApex:   { id: 'towerApex',   label: '星核之巅',   short: '巅', x: 0,   y: 12.5, z: 0,   color: '#f472b6' },
};

/**
 * Guaranteed walkable lakebed-to-terrace stone ramps (every ramp strictly < 24° slope
 * so the player can ALWAYS walk out of the lakebed at LOW water — zero soft-locks!).
 */
export const V11_WALKABLE_RAMPS = [
  {
    id: 'east-lakebed-ramp',
    from: { x: 15, y: -2.8, z: 6 },
    to:   { x: 26, y: 1.4,  z: 6 },
    width: 3.4,
  },
  {
    id: 'west-lakebed-ramp',
    from: { x: -20, y: -2.8, z: 6 },
    to:   { x: -31, y: 1.4,  z: 6 },
    width: 3.4,
  },
  {
    id: 'south-lakebed-ramp',
    from: { x: 0, y: -2.8, z: 16 },
    to:   { x: 0, y: 1.6,  z: 28 },
    width: 4.0,
  },
];

/** Backup lakebed hydro-lift geysers launching player effortlessly up to terrace height */
export const V11_LAKEBED_GEYSERS = [
  { id: 'east-geyser', x: 20, y: -2.9, z: 5, radius: 2.2, targetY: 2.2 },
  { id: 'west-geyser', x: -20, y: -2.9, z: -4, radius: 2.2, targetY: 2.2 },
];

/** Visible 3D current channels (1:1 shared by 3D flow ribbons, particles, and swim/raft physics) */
export const V11_CURRENT_CHANNELS = [
  {
    id: 'south-to-east',
    label: '南→东顺流航道',
    start: { x: 4, z: 22 },
    end:   { x: 22, z: 6 },
    width: 6.5,
    baseSpeed: 2.8,
    surgeSpeed: 2.8,
    colorHex: '#2dd4bf',
    surgeColorHex: '#2dd4bf',
  },
  {
    id: 'east-surge-channel',
    label: '东区潮汐暗流',
    start: { x: 30, z: -6 },
    end:   { x: 10, z: 6 },
    width: 7.0,
    baseSpeed: 3.0,
    surgeSpeed: 7.5,
    colorHex: '#38bdf8',
    surgeColorHex: '#fb923c',
  },
  {
    id: 'east-to-west',
    label: '东→西导流航道',
    start: { x: 18, z: -4 },
    end:   { x: -20, z: -2 },
    width: 7.0,
    baseSpeed: 2.8,
    surgeSpeed: 2.8,
    colorHex: '#67e8f9',
    surgeColorHex: '#67e8f9',
  },
  {
    id: 'west-to-north',
    label: '西→北镜湖引流',
    start: { x: -20, z: -8 },
    end:   { x: -4, z: -24 },
    width: 6.5,
    baseSpeed: 2.6,
    surgeSpeed: 2.6,
    colorHex: '#5eead4',
    surgeColorHex: '#5eead4',
  },
];

/** Computes ramp slope angle in degrees to guarantee walkability (< 25°) */
export function computeRampSlopeDeg(ramp) {
  const horiz = Math.hypot(ramp.to.x - ramp.from.x, ramp.to.z - ramp.from.z);
  const vert = Math.abs(ramp.to.y - ramp.from.y);
  return Number(((Math.atan2(vert, Math.max(0.001, horiz)) * 180) / Math.PI).toFixed(2));
}

/** Computes 360° compass heading: 0°=North(-Z), 90°=East(+X), 180°=South(+Z), 270°=West(-X) */
export function computeCompassHeadingDeg(forwardX, forwardZ) {
  const rad = Math.atan2(forwardX, -forwardZ);
  return ((rad * 180) / Math.PI + 360) % 360;
}

export function computeTargetCompassMarker(camPos, camForward, target) {
  const dx = target.x - camPos.x;
  const dz = target.z - camPos.z;
  const distance = Math.hypot(dx, dz);
  const camDeg = computeCompassHeadingDeg(camForward.x, camForward.z);
  const targetDeg = computeCompassHeadingDeg(dx, dz);
  const deltaDeg = ((targetDeg - camDeg + 540) % 360) - 180;
  return {
    id: target.id,
    label: target.label,
    short: target.short,
    color: target.color,
    distance: Math.round(distance),
    deltaDeg: Number(deltaDeg.toFixed(1)),
  };
}

/** Samples combined 3D current vector at (x, z) — 100% synced with visible ribbons */
export function sampleV11CurrentAt(x, z, { waterLevel = WATER_LEVEL.MID, surgeActive = false } = {}) {
  let vx = 0;
  let vz = 0;
  let activeChannelId = null;

  for (const ch of V11_CURRENT_CHANNELS) {
    const abx = ch.end.x - ch.start.x;
    const abz = ch.end.z - ch.start.z;
    const lenSq = abx * abx + abz * abz;
    if (lenSq < 1e-4) continue;

    const t = Math.max(0, Math.min(1, ((x - ch.start.x) * abx + (z - ch.start.z) * abz) / lenSq));
    const dist = Math.hypot(x - (ch.start.x + abx * t), z - (ch.start.z + abz * t));

    if (dist <= ch.width * 0.5) {
      const len = Math.sqrt(lenSq);
      const falloff = 1 - (dist / (ch.width * 0.5)) * 0.45;
      const depthScale = waterLevel === WATER_LEVEL.LOW && ch.id !== 'east-surge-channel' ? 0.25 : 1.0;
      const speed = (surgeActive ? ch.surgeSpeed : ch.baseSpeed) * falloff * depthScale;
      vx += (abx / len) * speed;
      vz += (abz / len) * speed;
      activeChannelId = ch.id;
    }
  }

  return {
    vx: Number(vx.toFixed(3)),
    vz: Number(vz.toFixed(3)),
    speed: Number(Math.hypot(vx, vz).toFixed(3)),
    activeChannelId,
  };
}
