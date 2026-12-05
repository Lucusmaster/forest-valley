import { canWalk, discoverySites, insideWorld, seat, secretRealms, trailMoments } from "./terrain.js";
import { fishingSpots } from "./fishing.js";
import { campPoints, foragePoints, materials } from "./forage-camp.js";
import { residents } from "./residents.js";
import { boatSites } from "./paper-boat.js";
import { mushroomPoints, skyLanternPoint } from "./valley-ritual-points.js";
import { bottleAvailable, bottleSpot } from "./lantern-bottle.js";
import { localDay } from "./valley-date.js";
import { conchPoints } from "./sound-conch.js";

export const mapLayerLabels = { realms: "秘境", fishing: "钓点", forage: "拾物", residents: "居民", quests: "委托", rituals: "仪式点" };
export const defaultMapLayers = Object.freeze({ realms: true, fishing: true, forage: false, residents: true, quests: true, rituals: false });
export const normalizeMapLayers = value => Object.fromEntries(Object.entries(defaultMapLayers).map(([key, fallback]) =>
  [key, typeof value?.[key] === "boolean" ? value[key] : fallback]));

const target = (kind, id, label, note, point, icon, extra) => ({ kind, id, label, note, x: point.x, z: point.z, icon, ...extra });
const realmTargets = secretRealms.map(spec => target("realm", spec.id, spec.name, spec.note, spec, "sparkle"));
const fishingTargets = fishingSpots.map(spec => target("fishing", spec.id, spec.name, "靠近水边，等浮漂轻轻一沉。", spec, "fishing"));
const rituals = [
  ...boatSites.map((spec, index) => target("ritual", `boat-${index+1}`, "纸船点", "把想先放下的话交给水。", spec, "waterDrop")),
  target("ritual", "sky-lantern", "天灯点", "在观景坡放一盏暖灯。", skyLanternPoint, "sparkle"),
  target("ritual", "bottle", "漂流瓶", "岸边留着一张溪谷来信。", bottleSpot, "waterDrop"),
  ...mushroomPoints.map(spec => target("ritual", spec.id, "发光菌", "林下的小伞还没有点亮。", spec, "sparkle")),
  ...conchPoints.map(spec => target("ritual", spec.id, spec.name, "听一段旅人的旋律，或留下一句寄语。", spec, "music")),
];
const activityTargets = [
  target("activity", "workbench", "营地手作台", "", { x: campPoints.craft[0], z: campPoints.craft[1] }, "forage"),
];

const questPoints = {
  "turtle-1": trailMoments.chime, "fox-2": { x: campPoints.craft[0], z: campPoints.craft[1] },
  "fox-3": seat, "otter-1": fishingSpots[0], "otter-3": boatSites[0],
};
const residentNote = "沿着溪谷日常路线走动的居民。";

function residentTarget(id, positions) {
  const spec = residents[id];
  return target("resident", id, spec.name, residentNote, residentPosition(id, positions), "paw");
}

const residentPosition = (id, positions) => positions?.[id] ?
  { x: positions[id].currentX, z: positions[id].currentZ } : residents[id];

function questTarget(id, positions) {
  const [residentId, index] = id.split("-");
  const spec = residents[residentId];
  const fallback = !Object.hasOwn(questPoints, id);
  return target("quest", id, spec.name + "的委托", spec.lines[Number(index)-1],
    questPoints[id] ?? residentPosition(residentId, positions), "sparkle", { fallback });
}

function siteTarget(site, discovered) {
  const known = !discovered || discovered.has(site.id);
  return target("site", site.id, known ? site.name : "未到访的地标", known ? site.note : "走近之后，这里会记入手账。",
    site, site.icon, { known });
}

function forageTargets(day) {
  return foragePoints(day).map(spec => target("forage", day + ":" + spec.id, materials[spec.material],
    "今天还可以在路边拾到。", spec, "leaf", { pickup: spec.id }));
}

export function getMapTargets(player, layers = defaultMapLayers) {
  const data = player?.save?.data;
  const positions = player?.scene?.residentPositions;
  const targets = discoverySites.map(site => siteTarget(site, player?.discovered));
  if (layers.realms) targets.push(...realmTargets);
  if (layers.fishing) targets.push(...fishingTargets);
  if (!data) return targets;
  const day = localDay();
  if (layers.forage) targets.push(...forageTargets(day).filter(spec =>
    data.inventory.dailyForageDate !== day || !data.inventory.pickedIds.includes(spec.pickup)));
  if (layers.residents) for (const id of Object.keys(residents)) {
    if (data.affinity[id] > 0 || data.quests[id + "-chat"]) targets.push(residentTarget(id, positions));
  }
  if (layers.quests) for (const [id, quest] of Object.entries(data.quests)) {
    if (/^(turtle|fox|otter)-[1-3]$/.test(id) && quest?.status === "active") targets.push(questTarget(id, positions));
  }
  if (layers.rituals) targets.push(...rituals.filter(spec => spec.id === "bottle" ? bottleAvailable(data.rituals) :
    !data.zoneProgress.litMushrooms.includes(spec.id)));
  return targets;
}

const flagId = "custom";
export function closestWalkable(x, z, radius = 6, fits = canWalk) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  if (fits(x,z)) return { x, z };
  let best = null, bestDistance = radius ** 2;
  const step = .25;
  for (let dz = -radius; dz <= radius; dz += step) for (let dx = -radius; dx <= radius; dx += step) {
    const distance = dx * dx + dz * dz;
    if (distance <= bestDistance && fits(x + dx, z + dz)) {
      bestDistance = distance;
      best = { x: x + dx, z: z + dz };
    }
  }
  return best;
}

export function mapFlag(x, z, fits) {
  const point = closestWalkable(x,z,6,fits);
  return { ...target("flag", flagId, "在此插旗", !point ? "这里走不过去" :
    point.x === x && point.z === z ? "把这里标在溪谷手账上。" : "旗子已移到最近能走到的位置。",
    point ?? {x,z}, "sparkle"), blocked: !point };
}

export function findMapTarget(kind, id, data, positions) {
  let spec;
  if (kind === "site") {
    const site = discoverySites.find(site => site.id === id);
    if (site) spec = siteTarget(site, new Set(data?.discoveredSites ?? []));
  } else if (kind === "realm") spec = realmTargets.find(spec => spec.id === id);
  else if (kind === "fishing") spec = fishingTargets.find(spec => spec.id === id);
  else if (kind === "ritual") spec = rituals.find(spec => spec.id === id);
  else if (kind === "activity") spec = activityTargets.find(spec => spec.id === id);
  else if (kind === "resident" && Object.hasOwn(residents, id)) spec = residentTarget(id, positions);
  else if (kind === "quest" && /^(turtle|fox|otter)-[1-3]$/.test(id)) spec = questTarget(id, positions);
  else if (kind === "forage" && typeof id === "string" && id.startsWith(localDay() + ":")) spec = forageTargets(localDay()).find(spec => spec.id === id);
  return spec;
}

export function normalizeNavTarget(value, data) {
  if (!value || !Number.isFinite(value.x) || !Number.isFinite(value.z) || !insideWorld(value.x, value.z)) return null;
  const { id, kind, x, z } = value;
  if (kind === "flag") return id === flagId && canWalk(x,z) ? { kind,id,x,z,label:"自定义旗标" } : null;
  const spec = findMapTarget(kind, id, data);
  if (!spec) return null;
  const nav = { kind, id, x, z, label: spec.label };
  if (typeof value.goal === "string" && /^[a-z]{1,8}-[a-z1-3]{1,8}$/.test(value.goal)) {
    nav.goal = value.goal;
  }
  return nav;
}

export function navigationPoint(nav, positions) {
  const id = nav.kind === "resident" ? nav.id :
    nav.kind === "quest" && !Object.hasOwn(questPoints, nav.id) ? nav.id.slice(0, -2) : "";
  return positions?.[id] ? residentPosition(id, positions) : nav;
}

export function mapDistance(distance) {
  return distance >= 100 ? Math.round(distance / 5) * 5 : Math.round(distance);
}

export function arrivalRadius(nav) {
  return Math.min(3.5, nav.kind === "site" ? .6 * (discoverySites.find(site => site.id === nav.id)?.radius ?? 6) : 3.5);
}
