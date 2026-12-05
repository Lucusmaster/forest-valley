import { freezeLocalTransform } from "./static-meshes.js";
import * as T from "three";
import { registerAttachedLight } from "./light-pool.js";
import { lakePavilion, riverHalfWidth, riverX, walkHeight, waterLevel } from "./terrain.js";
import { localDay } from "./valley-date.js";

export const bottleSpot = { x: riverX(25) - riverHalfWidth(25) - .9, z: 25 };
const strangerZ = 27.5;
const strangerX = z => riverX(z) - riverHalfWidth(z) + .8;
export const strangerLanternSpot = { x: strangerX(strangerZ), z: strangerZ };
export const keptLanternLimit = 3;

export function createStrangerLanternVisit() {
  let status = "waiting", message;
  return {
    get status() { return status; },
    read(load) {
      if (status !== "waiting") return null;
      return message ??= load();
    },
    finish(responded) {
      if (status !== "waiting") return false;
      status = responded ? "responded" : "drifting";
      return true;
    },
  };
}
export const keptLanternSpots = Object.freeze({
  camp: Object.freeze({ id: "camp", label: "营地树桩旁", x: -36.55, z: 25.55 }),
  lake: Object.freeze({ id: "lake", label: "月湖水亭栏边", x: lakePavilion.x - 1.35, z: lakePavilion.z - 1.05 }),
});
export function keptLanternPosition(entry, slotIndex = 0) {
  const spot = keptLanternSpots[entry?.spot] || keptLanternSpots.camp;
  const offsets = [[0, 0], [0.46, -0.34], [-0.42, 0.36]];
  const [ox, oz] = offsets[slotIndex % offsets.length];
  const x = spot.x + ox, z = spot.z + oz;
  const y = spot.id === "lake" ? lakePavilion.y : walkHeight(x, z);
  return { x, y, z, spot };
}
export const phrases = [
  [["night", "愿今晚"], ["tomorrow", "愿明天"], ["now", "愿此刻"]],
  [["light", "有一盏灯"], ["wind", "有一阵好风"], ["space", "有一小片空地"]],
  [["nearby", "陪在你身边。"], ["rest", "留给你歇一歇。"], ["slow", "等你慢慢来。"]]
];
const quotes = [
  "溪水拐了个弯，刚好接住一片月光。", "今天的风很轻，可以坐到它走远。",
  "一片叶子落在空椅上，替谁占了个好位置。", "远处的灯亮了一会儿，夜还是很安静。",
  "这会儿什么都可以先放在岸边。", "河面有一点褶皱，像被轻轻叠过的布。",
  "有些话留到明天说，也来得及。", "小鸟停在枝头，把风声听完才飞走。",
  "鞋尖沾了一点泥，路也走了好一段。", "窗边剩一点余光，够看清桌上的杯子。",
  "溪谷一直有一处位置可以坐下来。", "今夜的云走得慢，月亮也等了等。"
];

export function bottleAvailable(rituals) {
  return rituals.dailyBottleDate !== localDay() || !rituals.bottlePicked;
}

export function readBottle(save) {
  const { rituals } = save.data;
  if (!bottleAvailable(rituals)) return "";
  rituals.dailyBottleDate = localDay();
  rituals.bottlePicked = true;
  rituals.bottlesRead++;
  save.schedule();
  const options = save.warmQuotes?.length ? save.warmQuotes : quotes;
  return options[Math.floor(Math.random() * options.length)];
}

export function storeLantern(save, text) {
  const value = [...text.trim()].slice(0, 60).join("");
  if (!value) return false;
  save.data.rituals.lanternBox.unshift({ text: value, at: Date.now() });
  save.data.rituals.lanternBox.length = Math.min(12, save.data.rituals.lanternBox.length);
  save.schedule();
  return true;
}

export function removeLantern(save, at) {
  const rituals = save?.data?.rituals;
  if (!rituals || !Array.isArray(rituals.lanternBox)) return false;
  const index = rituals.lanternBox.findIndex(entry => entry?.at === at);
  if (index < 0) return false;
  rituals.lanternBox.splice(index, 1);
  if (Number.isSafeInteger(at) && at > 0) {
    const deleted = Array.isArray(rituals.deletedLanternAts) ? rituals.deletedLanternAts : [];
    rituals.deletedLanternAts = [...new Set([at, ...deleted])].sort((a, b) => b - a).slice(0, 64);
  }
  save.schedule();
  return true;
}

export function keepLanternForNextVisit(save, { text, spot = "camp", star = false } = {}) {
  const rituals = save?.data?.rituals;
  const value = [...String(text ?? "").trim()].slice(0, 60).join("");
  if (!rituals || !value) return null;
  const validSpot = Object.hasOwn(keptLanternSpots, spot) ? spot : "camp";
  const now = Date.now();
  const id = `kept-${now}-${Math.floor(Math.random() * 1e4).toString(36)}`;
  const entry = { id, text: value, spot: validSpot, at: now, star: Boolean(star) };
  const list = Array.isArray(rituals.keptLanterns) ? rituals.keptLanterns : [];
  rituals.keptLanterns = [entry, ...list].slice(0, keptLanternLimit);
  save.schedule();
  return entry;
}

export function removeKeptLantern(save, id, { archiveToBox = false } = {}) {
  const rituals = save?.data?.rituals;
  if (!rituals || !Array.isArray(rituals.keptLanterns) || typeof id !== "string") return false;
  const index = rituals.keptLanterns.findIndex(entry => entry?.id === id);
  if (index < 0) return false;
  const [removed] = rituals.keptLanterns.splice(index, 1);
  const deleted = Array.isArray(rituals.deletedKeptLanternIds) ? rituals.deletedKeptLanternIds : [];
  rituals.deletedKeptLanternIds = [...new Set([id, ...deleted])].slice(0, 32);
  if (archiveToBox && removed?.text) {
    rituals.lanternBox = Array.isArray(rituals.lanternBox) ? rituals.lanternBox : [];
    rituals.lanternBox.unshift({ text: removed.text, at: removed.at || Date.now() });
    rituals.lanternBox.length = Math.min(12, rituals.lanternBox.length);
  }
  save.schedule();
  return true;
}

export function addLanternBottle(scene, save, tracked, lightPool) {
  const glass = new T.MeshPhysicalMaterial({ color: 0x7ed9ca, metalness: .12, roughness: .16, transparent: true, opacity: .69 });
  const cork = new T.MeshStandardMaterial({ color: 0x9c734b });
  const bottle = new T.Group();
  bottle.position.set(bottleSpot.x, walkHeight(bottleSpot.x, bottleSpot.z) + .17, bottleSpot.z);
  bottle.rotation.z = 1.19;
  const vessel = new T.Mesh(new T.CylinderGeometry(.12, .14, .34, 9), glass);
  const cap = new T.Mesh(new T.CylinderGeometry(.063, .075, .12, 8), cork);
  cap.position.y = .215;
  bottle.add(vessel, cap);
  for (const part of bottle.children) freezeLocalTransform(part);
  freezeLocalTransform(bottle);
  scene.add(bottle);
  const bowl = new T.CylinderGeometry(.23, .14, .13, 7);
  const shade = new T.CylinderGeometry(.12, .17, .21, 6);
  const pool = Array.from({ length: 4 }, (_, index) => {
    const root = new T.Group();
    const base = new T.Mesh(bowl, new T.MeshStandardMaterial({ color: 0xac6033, transparent: true }));
    const halo = new T.Mesh(shade, new T.MeshBasicMaterial({ color: 0xffcc78, transparent: true }));
    halo.position.y = .15;
    const entry = { root, base, halo, intensity: 0, born: -Infinity };
    registerAttachedLight(lightPool, root, `drift:${index}`, [0, .29, 0], 0xffbb5c, 2.3, () => entry.intensity);
    root.add(base, halo);
    root.visible = false;
    scene.add(root);
    return entry;
  });
  const keptPool = Array.from({ length: keptLanternLimit }, (_, index) => {
    const root = new T.Group();
    const base = new T.Mesh(bowl, new T.MeshStandardMaterial({ color: 0x8e5230, roughness: .72 }));
    const halo = new T.Mesh(shade, new T.MeshBasicMaterial({ color: 0xffd796, transparent: true, opacity: .92 }));
    halo.position.y = .16;
    const entry = { root, halo, intensity: 0 };
    registerAttachedLight(lightPool, root, `kept:${index}`, [0, .32, 0], 0xffbe64, 2.8, () => entry.intensity);
    root.add(base, halo);
    root.visible = false;
    scene.add(root);
    return entry;
  });
  const stranger = createStrangerLanternVisit();
  const strangerRoot = new T.Group();
  const silver = new T.MeshStandardMaterial({ color: 0x829ab4, transparent: true });
  const glow = new T.MeshBasicMaterial({ color: 0xc4e6ff, transparent: true });
  const strangerBase = new T.Mesh(bowl, silver);
  const strangerShade = new T.Mesh(shade, glow);
  strangerShade.position.y = .15;
  strangerRoot.position.set(strangerLanternSpot.x, waterLevel + .09, strangerZ);
  strangerRoot.add(strangerBase, strangerShade);
  scene.add(strangerRoot);
  registerAttachedLight(lightPool, strangerRoot, "stranger", [0, .29, 0], 0xc4e6ff, 2.3, () => glow.opacity * .45);
  tracked?.add(silver);
  tracked?.add(glow);
  let strangerEnd = Infinity, cursor = 0;
  return {
    stranger,
    finishStranger(t, responded) {
      if (!stranger.finish(responded)) return false;
      strangerEnd = t;
      return true;
    },
    launch(x, z, t, star) {
      const entry = pool[cursor++ % pool.length];
      Object.assign(entry, { born: t, z, offset: Math.max(-1.8, Math.min(1.8, (x - riverX(z)) * .2)) });
      entry.halo.material.color.setHex(star ? 0xffc05a : 0xffd9a0);
    },
    clear() { pool.forEach(entry => { entry.born = -Infinity; entry.root.visible = false; }); },
    update(t, reduceMotion = false) {
      const drifting = strangerEnd !== Infinity;
      const elapsed = drifting ? Math.max(0, t - strangerEnd) : 0;
      const opacity = Math.max(0, 1 - elapsed / 3.5);
      strangerRoot.visible = opacity > 0;
      if (strangerRoot.visible) {
        const z = strangerZ + (reduceMotion ? 0 : elapsed * .62);
        strangerRoot.position.set(strangerX(z), waterLevel + .09 + (reduceMotion ? 0 : .021 * Math.sin(t * 1.8)), z);
        silver.opacity = opacity;
        glow.opacity = opacity * (.93 + (reduceMotion ? 0 : .07 * Math.sin(t * 1.6)));
      }
      bottle.visible = !!save && bottleAvailable(save.data.rituals);
      const kept = Array.isArray(save?.data?.rituals?.keptLanterns) ? save.data.rituals.keptLanterns : [];
      const spotCounts = { camp: 0, lake: 0 };
      for (let i = 0; i < keptPool.length; i++) {
        const mesh = keptPool[i];
        const entry = kept[i];
        mesh.root.visible = !!entry;
        if (!entry) continue;
        const slot = spotCounts[entry.spot] ?? 0;
        spotCounts[entry.spot] = slot + 1;
        const pos = keptLanternPosition(entry, slot);
        mesh.root.position.set(pos.x, pos.y + .065, pos.z);
        mesh.halo.material.color.setHex(entry.star ? 0xffc25c : 0xffdfaa);
        const pulse = .84 + .16 * Math.sin(t * 1.9 + i * 1.7);
        mesh.halo.material.opacity = .78 + .16 * pulse;
        mesh.intensity = .68 * pulse;
      }
      for (const entry of pool) {
        if (entry.born === -Infinity) continue;
        const age = t - entry.born, z = entry.z + age * .74;
        entry.root.visible = age < 24 && z < 31;
        if (!entry.root.visible) {
          entry.born = -Infinity;
          continue;
        }
        const opacity = Math.min(1, (24 - age) / 5, (31 - z) / 2);
        entry.root.position.set(riverX(z) + entry.offset * Math.exp(-age * .13), .19 + Math.sin(t * 2) * .035, z);
        entry.root.rotation.y = .18 * age;
        entry.halo.material.opacity = entry.base.material.opacity = opacity;
        entry.intensity = opacity * .75;
      }
    }
  };
}
