import { mushroomPoints, skyLanternPoint } from "./valley-ritual-points.js";
import {
  seat, bridgeDeck, bridgeX, bridgeZ, riverX, riverHalfWidth, bankDistance,
  sites, trailMoments, walkHeight, echoCave, pianoStone, canopyPavilion, lakePavilion
} from "./terrain.js";
import { bottleAvailable, bottleSpot, keptLanternPosition, strangerLanternSpot } from "./lantern-bottle.js";
import { skipCount } from "./minigames.js";
import { fishingSpots } from "./fishing.js";
import { fireflyPath, questEvent, talk } from "./residents.js";
import { campPoints, materials, warmTeapotPoint } from "./forage-camp.js";
import { boatSites } from "./paper-boat.js";
import { conchPoints } from "./sound-conch.js";

export class InteractionRegistry {
  entries = [];
  register({ id, label, icon, anchor, nearby, priority = 10, kind = "interact", match, run }) {
    this.entries.push({ id, label, icon, anchor, nearby, priority, kind, match, run });
    this.entries.sort((a, b) => b.priority - a.priority);
    return this;
  }
  resolveKind(ctx, kind) {
    for (const entry of this.entries) {
      if (entry.kind !== kind) continue;
      const match = entry.match(ctx);
      if (match) return { ...entry, ...match, kind, anchor: match.anchor ?? entry.anchor?.(ctx) };
    }
    return null;
  }
  resolveInteractable(ctx) {
    return this.resolveKind(ctx, "interact");
  }
  resolvePickup(ctx) {
    return this.resolveKind(ctx, "pickup");
  }
  resolveTargets(ctx) {
    return {
      interactable: this.resolveInteractable(ctx),
      pickup: this.resolvePickup(ctx),
    };
  }
  resolve(ctx) {
    return this.resolveInteractable(ctx) ?? this.resolvePickup(ctx);
  }
  findBeacon(ctx, visible, range = 6.5) {
    let nearest = null;
    for (const entry of this.entries) {
      const points = entry.nearby?.(ctx) ?? [entry.anchor?.(ctx)];
      for (const point of points) {
        if (!point) continue;
        const distance = Math.hypot(ctx.x - point[0], ctx.z - point[2]);
        if (distance > range || !visible(point)) continue;
        nearest = point;
        range = distance;
      }
    }
    return nearest;
  }
}

const fishingLabels = {
  castFish: "抛竿垂钓", reelEarly: "等待咬钩 · 可提前收线", hookFish: "鱼咬钩了 · 提竿"
};
const facing = (g, x, z, radius, alignment) => {
  const dx = x - g.x, dz = z - g.z;
  const distance = Math.hypot(dx, dz);
  return distance < radius &&
    -Math.sin(g.yaw) * dx - Math.cos(g.yaw) * dz > alignment * Math.max(0.01, distance);
};
const fishing = (g, spot = g.fishing.spot) => g.fishing.use(g.time, spot, g.save.data.weather.current, g.scene.getAtmosphere().id);
const listening = (g, active) => { g.setListening(active); g.updateSound(); };
const moment = (g, id) => {
  if (g.time - g.momentAt[id] < (id === "chime" ? 1.6 : 0.85)) return false;
  g.momentAt[id] = g.time;
  g.scene.moment(id);
  g.audio.touch(id);
  if (id === "chime") questEvent(g, "turtle-1");
  g.record(id === "dew" ? "dew" : "silvergrass", 2);
};
const { dew, chime } = trailMoments;
const above = (x, z, height) => [x, walkHeight(x, z) + height, z];
const at = ({ x, z }, height) => above(x, z, height);
const unlitMushrooms = g => mushroomPoints.filter(point => !g.save.data.zoneProgress.litMushrooms.includes(point.id));
const noResidents = [];
const availableResidents = g => g.scene.residentList ?? noResidents;
const unpicked = g => g.scene.forageCamp.points.filter(p => !g.save.data.inventory.pickedIds.includes(p.id));
const campTargets = [
  ["craft", "营地手作与布置", "forage", 1.0], ["fire", "在篝火边呼吸一分钟", "campfire", .65],
  ["seat", "在营地坐一会儿", "seat", .7], ["easel", "拿起开导卡检视", "leaf", 1.56],
  ["hanging", "拨响营地风铃", "chime", 1.55],
];
const availableCampTargets = g => campTargets.filter(([id]) => id !== "hanging" || g.save.data.camp.hanging !== "none");
const campAnchor = ([id, , , height]) => above(...campPoints[id], height);
const fishAnchor = spot => [spot.target.x, .35, spot.target.z];
const boatAnchor = point => at(point, .58);
const conchAnchors = conchPoints.map(point => at(point, .65));
const keptLanternAnchors = g => {
  const list = Array.isArray(g?.save?.data?.rituals?.keptLanterns) ? g.save.data.rituals.keptLanterns : [];
  const counts = { camp: 0, lake: 0 };
  return list.map(entry => {
    const slot = counts[entry.spot] ?? 0;
    counts[entry.spot] = slot + 1;
    const pos = keptLanternPosition(entry, slot);
    return { entry, pos, anchor: [pos.x, pos.y + .52, pos.z] };
  });
};

const teaAnchor = at(warmTeapotPoint, .57);

export function createInteractions() {
  return new InteractionRegistry()
    .register({ id: "waterfall-realm", label: "穿过水帘", icon: "sparkle", priority: 200,
      match: g => g.nearWaterfallVeil?.(),
      anchor: () => [echoCave.endX - .24, echoCave.y + 1.1, echoCave.z],
      run: g => { g.enterWaterfallRealm(); } })
    .register({ id: "remote-traveler", icon: "lantern", priority: 89, anchor: g => g.social?.matchTraveler()?.anchor, match: g => g.social?.matchTraveler() })
    .register({ id: "social-seat", icon: "seat", priority: 71, nearby: g => g.social?.seatAnchors() ?? [], match: g => g.social?.matchSeat(facing) })
    .register({ id: "kept-lantern", label: "看看留给自己的灯", icon: "lantern", priority: 75,
      nearby: g => keptLanternAnchors(g).map(item => item.anchor),
      match: g => {
        const hit = keptLanternAnchors(g).find(({ pos }) =>
          Math.hypot(g.x - pos.x, g.z - pos.z) < 1.35 || facing(g, pos.x, pos.z, 2.35, .42));
        if (!hit) return false;
        return { id: "kept-lantern-" + hit.entry.id, anchor: hit.anchor, run: () => g.options.onKeptLantern?.(hit.entry) };
      } })
    .register({ id: "garden-lantern", icon: "lantern", priority: 42,
      nearby: g => g.scene.garden?.lights.map(light => light.anchor) ?? [],
      match: g => {
        const garden = g.scene.garden;
        const light = garden?.lights.find(point => facing(g, point.x, point.z, 2.15, .58));
        if (!light) return false;
        return { label: garden.isLit(light) ? "熄灭石灯笼" : "点亮石灯笼", anchor: light.anchor,
          run: () => g.toggleGardenLantern(light) };
      } })
    .register({ id: "garden-rocker", label: "拨动惊鹿竹筒", icon: "waterDrop", priority: 42,
      anchor: g => g.scene.garden?.rocker.anchor,
      match: g => {
        const rocker = g.scene.garden?.rocker;
        return rocker && facing(g, rocker.x, rocker.z, 2.25, .59);
      },
      run: g => {
        if (!g.scene.garden.pour(g.time)) return false;
        const { x, z } = g.scene.garden.rocker;
        g.social?.ritual("bamboo", x, z);
      } })
    .register({ id: "sound-conch", label: "听听留音螺", icon: "music", priority: 73,
      nearby: () => conchAnchors,
      match: g => {
        const index = conchPoints.findIndex(point => Math.hypot(g.x - point.x, g.z - point.z) < .65 || facing(g, point.x, point.z, 2.7, .25));
        if (index < 0) return false;
        return { anchor: conchAnchors[index], run: () => g.options.onConch?.(conchPoints[index]) };
      } })
    .register({ id: "warm-teapot", label: "斟一盏热茶", icon: "campfire", priority: 74,
      anchor: g => g.scene?.forageCamp?.teapotVisible?.() ? teaAnchor : undefined,
      match: g => g.scene?.forageCamp?.teapotVisible?.() && facing(g, warmTeapotPoint.x, warmTeapotPoint.z, 1.95, .7),
      run: g => {
        g.audio.teaChime();
        g.showDiscovery("斟一盏热茶", "风在林外走，茶在手心慢慢暖起来。");
      } })
    .register({ id: "skipFish", label: "跳过检视", icon: "fish", priority: 100,
      match: g => g.fishing.phase === "caught", run: g => fishing(g) })
    .register({ id: "stars", label: "仰望连星", icon: "sparkle", priority: 95,
      match: g => g.sitting && g.ridgeSeatAt !== undefined && g.pitch > .35 && g.scene.getAtmosphere().id === "twilight",
      run: g => g.onStars?.() })
    .register({ id: "stand", label: "站起来", icon: "seat", priority: 90,
      match: g => g.sitting, run: g => { g.social?.stand(); g.sitting = false; } })
    .register({ id: "stepBack", label: "离开桥栏", icon: "waterDrop", priority: 80,
      match: g => g.listening, run: g => listening(g, false) })
    .register({ id: "seat", label: "坐一会儿", icon: "seat", anchor: () => at(seat, .85), priority: 70,
      match: g => g.pitch < 0.38 && facing(g, seat.x, seat.z, 3.9, 0.48), run: g => {
        if (g.social) return g.social.startSeat("ridge-seat");
        g.sitting = true; g.ridgeSeatAt = g.time;
      } })
    .register({ id: "sky-lantern", label: "放一盏天灯", icon: "lantern", anchor: () => at(skyLanternPoint, 1.1), priority: 72,
      match: g => Math.hypot(g.x - skyLanternPoint.x, g.z - skyLanternPoint.z) < 1.85 ||
        facing(g, skyLanternPoint.x, skyLanternPoint.z, skyLanternPoint.radius, .22),
      run: g => g.onSkyLantern?.() })
    .register({ id: "mushroom", label: "轻触点亮发光菌", icon: "sparkle", priority: 37,
      nearby: g => unlitMushrooms(g).map(point => at(point, .53)),
      match: g => {
        const progress = g.save.data.zoneProgress.litMushrooms;
        const point = unlitMushrooms(g).find(({ x, z }) => Math.hypot(g.x - x, g.z - z) < 2.8);
        if (!point) return false;
        return { id: "mushroom-" + point.id, anchor: at(point, .53), run: () => {
          progress.push(point.id);
          g.social?.ritual("mushroom", point.x, point.z);
          g.record("glow-cap", 2);
          g.audio.touch("chime");
          const complete = progress.length === mushroomPoints.length;
          if (complete && !g.save.data.music.unlockedSheets.includes("firefly-echo")) {
            g.save.data.music.unlockedSheets.push("firefly-echo");
            g.instrument.sync();
          }
          g.save.schedule();
          g.showDiscovery(complete ? "已解锁赠谱《萤林回响》" : "溪谷灯菌亮了",
            "林下发光菌 " + progress.length + " / " + mushroomPoints.length);
        } };
      } })
    .register({ id: "dew", label: "轻触蕨叶", icon: "leaf", anchor: () => at(dew, .72), priority: 60,
      match: g => g.pitch < 0.20 && facing(g, dew.x, dew.z, 2.8, 0.61), run: g => moment(g, "dew") })
    .register({ id: "chime", label: "拨响竹铃", icon: "chime", anchor: () => at(chime, 1.55), priority: 50,
      match: g => Math.abs(g.pitch) < 0.64 && facing(g, chime.x, chime.z, 3, 0.58), run: g => moment(g, "chime") })
    .register({ id: "fishing", icon: "fishing", nearby: () => fishingSpots.map(spot => at(spot, 1)), priority: 40,
      match: g => {
        const spot = g.fishing.phase === "idle" ? fishingSpots.find(p => Math.hypot(g.x - p.x, g.z - p.z) < p.radius &&
          (p.id === "reeds" || facing(g, p.target.x, p.target.z, 15, .52))) : g.fishing.spot;
        if (!spot) return false;
        const id = g.fishing.action();
        return { id, label: fishingLabels[id], anchor: fishAnchor(spot), run: () => fishing(g, spot) };
      }, run: fishing })
    .register({ id: "handpan", kind: "pickup", label: "拾取 空灵手碟", icon: "sparkle", priority: 65,
      anchor: g => g.save.data.music && !g.save.data.music.unlockedInstruments.includes("handpan") ? at(canopyPavilion, .99) : undefined,
      match: g => g.secretRealm?.id === "canopy-walk" && !g.save.data.music.unlockedInstruments.includes("handpan") &&
        (facing(g,canopyPavilion.x,canopyPavilion.z,2.65,.25) || Math.hypot(g.x-canopyPavilion.x,g.z-canopyPavilion.z)<1.6),
      run: g => {
        if (!g.instrument.unlock("handpan")) return;
        g.audio.playNote(62, "handpan");
        g.showDiscovery("已解锁 · 空灵手碟", "已装备。打开随身乐器，轻敲琴盘试音。");
      } })
    .register({ id: "creek-stones", label: "溪心听琴", icon: "waterDrop", priority: 57,
      anchor: () => at(pianoStone, .37),
      match: g => g.secretRealm?.id === "creek-stones" && Math.hypot(g.x-pianoStone.x,g.z-pianoStone.z) < 1.91,
      run: g => {
        g.scene.pulse(pianoStone.x+.9,pianoStone.z+.91,.47);
        g.audio.playNote(67,g.save.data.music.equipped,0.45);
        g.instrument.setActive(true);
      } })
    .register({ id: "lake-moonwatch", label: "凭栏赏月", icon: "sparkle", priority: 59,
      anchor: () => [lakePavilion.x, lakePavilion.y + 1.35, lakePavilion.z - 1.9],
      match: g => Math.hypot(g.x-lakePavilion.x,g.z-lakePavilion.z) < lakePavilion.radius - .15 &&
        Math.cos(g.yaw) > .35 && ["dusk", "twilight"].includes(g.scene.getAtmosphere().id),
      run: g => {
        g.setListening(true, "lake");
        g.record("moon-reflection", 2);
        const launch = () => g.capturePhoto?.();
        if (g.reduceMotion.matches) launch();
        else g.gesture = { kind: "moonwatch", started: g.time, yaw: 0, pitch: .12, launch };
      } })
    .register({ id: "lake-birdwatch", label: "凭栏观鸟", icon: "leaf", priority: 58,
      anchor: () => [lakePavilion.x, lakePavilion.y + 1.35, lakePavilion.z - 1.9],
      match: g => Math.hypot(g.x-lakePavilion.x,g.z-lakePavilion.z) < lakePavilion.radius - .15 &&
        Math.cos(g.yaw) > .35,
      run: g => {
        if (g.time - (g.birdwatchAt ?? -2) < 1.25) return;
        g.birdwatchAt = g.time;
        g.setListening(true, "lake");
        if (!g.reduceMotion.matches) g.gesture = { kind: "birdwatch", started: g.time, yaw: g.yaw, pitch: .17 };
        g.record("moon-reflection", 2);
        g.showDiscovery("凭栏观鸟", "白鹭掠过水面，把余下的静留给你。" );
      } })
    .register({ id: "lake-focus", label: "在亭边坐下 · 溪畔专注", icon: "seat", priority: 56,
      anchor: () => [lakePavilion.x, lakePavilion.y + .72, lakePavilion.z + 1.6],
      match: g => Math.hypot(g.x - lakePavilion.x, g.z - lakePavilion.z) < lakePavilion.radius - .15 && Math.cos(g.yaw) < -.35,
      run: g => g.options.onFocus?.("lakeside") })
    .register({ id: "wind-card", label: "问风抽一张开导卡", icon: "chime", priority: 55,
      anchor: () => [lakePavilion.x + 1.6, lakePavilion.y + 1.05, lakePavilion.z],
      match: g => Math.hypot(g.x - lakePavilion.x, g.z - lakePavilion.z) < lakePavilion.radius - .15 && Math.sin(g.yaw) < -.62,
      run: g => g.options.onWindCard?.() })
    .register({ id: "echo-cave", label: "听水帘回声", icon: "waterDrop", priority: 57,
      anchor: () => [echoCave.endX, echoCave.y + 1.1, echoCave.z],
      match: g => g.inEchoCave,
      run: g => {
        if (g.time - (g.echoAt ?? -2) < .8) return;
        g.echoAt = g.time;
        g.audio.step("stone", false);
        g.audio.playNote(74, "kalimba");
        g.showDiscovery("水帘回声洞", "水声绕过石壁，带回一缕轻响。");
      } })
    .register({ id: "resident", icon: "paw", priority: 44,
      nearby: g => g.scene.residentBeacons?.[Number(Boolean(g.foxWary))] ?? noResidents,
      match: g => {
        for (const r of availableResidents(g)) {
          if (r.id === "fox" && g.foxWary) continue;
          if (Math.abs(g.feetY - r.headAnchor[1]) < 2.4 && facing(g, r.currentX, r.currentZ, 3.1, .35))
            return { label: "轻声问候 · " + r.name, anchor: r.anchor, run: () => talk(g, r.id) };
        }
        return null;
      } })
    .register({ id: "firefly-guide", label: "跟着点点走", icon: "sparkle", priority: 42,
      anchor: g => g.fireflyProgress === undefined && g.scene.getAtmosphere().id === "twilight" ? above(...fireflyPath[0], .96) : undefined,
      match: g => g.fireflyProgress === undefined && g.scene.getAtmosphere().id === "twilight" && facing(g, ...fireflyPath[0], 3, .25),
      run: g => { g.fireflyProgress = 0; } })
    .register({ id: "forage", kind: "pickup", icon: "forage", priority: 39,
      nearby: g => unpicked(g).filter(p => Math.hypot(g.x - p.x, g.z - p.z) <= 6.5).map(point => at(point, .48)), match: g => {
      const candidates = unpicked(g);
      let item = null, bestDist = Infinity;
      for (const p of candidates) {
        const dist = Math.hypot(g.x - p.x, g.z - p.z);
        const closePickup = dist < 2.0;
        const facedPickup = g.pitch < .55 && facing(g, p.x, p.z, 2.8, .35);
        if ((closePickup || facedPickup) && dist < bestDist) {
          bestDist = dist;
          item = p;
        }
      }
      if (!item) return false;
      const itemName = item.name ?? materials[item.material] ?? item.material;
      return { id: "forage-" + item.id, itemName, label: "拾取 " + itemName, anchor: at(item, .48), run: () => {
        const inventory = g.save.data.inventory;
        inventory.pickedIds.push(item.id);
        inventory.materials[item.material] = (inventory.materials[item.material] || 0) + 1;
        g.scene.forageCamp.syncPickups?.();
        g.save.schedule();
        g.audio.playNote(81, "kalimba");
        g.showDiscovery("拾取了 " + itemName, "已收入背包");
      } };
    } })
    .register({ id: "camp", icon: "campfire", priority: 38,
      nearby: g => availableCampTargets(g).map(campAnchor), match: g => {
      let best = null, bestScore = -Infinity;
      for (const item of availableCampTargets(g)) {
        const [key] = item;
        const [x, z] = campPoints[key];
        const dx = x - g.x, dz = z - g.z, dist = Math.hypot(dx, dz);
        if (dist >= 2.2) continue;
        const align = (-Math.sin(g.yaw) * dx - Math.cos(g.yaw) * dz) / Math.max(0.01, dist);
        if (align <= 0.62) continue;
        const score = align - dist * 0.15;
        if (score > bestScore) { bestScore = score; best = item; }
      }
      const point = best;
      if (!point) return false;
      return { label: point[1], icon: point[2], anchor: campAnchor(point), run: () => {
        if (point[0] === "seat") {
          if (g.social) return g.social.startSeat("camp-fire");
          g.sitting = true; g.ridgeSeatAt = undefined;
        }
        else if (point[0] === "fire") g.onBreathing?.();
        else if (point[0] === "hanging") { g.audio.touch("chime"); g.save.data.stats.chimeSongs++; g.save.schedule(); }
        else if (point[0] === "easel") g.onCardStand?.();
        else g.onCamp?.();
      } };
    } })
    .register({ id: "listen", label: "扶栏听水", icon: "waterDrop", priority: 30,
      anchor: g => above(Math.min(bridgeX + 5.2, Math.max(bridgeX - 5.2, g.x)), bridgeZ - 1.48, 1),
      match: g => bridgeDeck(g.x, g.z) !== null && Math.abs(g.x - bridgeX) < 5.2 &&
        g.z > bridgeZ + 0.45 && -Math.cos(g.yaw) > 0.55 && g.pitch < 0.38,
      run: g => listening(g, true) })
    .register({ id: "bottle", kind: "pickup", label: "拾取 漂流瓶", icon: "bottle", priority: 29,
      anchor: g => bottleAvailable(g.save.data.rituals) ? at(bottleSpot, .58) : undefined,
      match: g => bottleAvailable(g.save.data.rituals) &&
        (Math.hypot(g.x - bottleSpot.x, g.z - bottleSpot.z) < 2.0 || facing(g, bottleSpot.x, bottleSpot.z, 2.8, .3)),
      run: g => g.onBottle?.() })
    .register({ id: "stranger-lantern", label: "看看漂来的陌生河灯", icon: "chime", priority: 52,
      anchor: g => g.scene.lanternBottle?.stranger.status === "waiting" ? [strangerLanternSpot.x, .5, strangerLanternSpot.z] : undefined,
      match: g => g.scene.lanternBottle?.stranger.status === "waiting" &&
        facing(g, strangerLanternSpot.x, strangerLanternSpot.z, 3, .35),
      run: g => g.options.onStrangerLantern?.() })
    .register({ id: "paperBoat", label: "折一只纸船", icon: "boat", priority: 20,
      nearby: () => boatSites.map(boatAnchor),
      match: g => {
        const point = boatSites.find(point => Math.hypot(g.x - point.x, g.z - point.z) < point.radius);
        if (!point || (Math.hypot(g.x - sites[1].x, g.z - sites[1].z) < sites[1].radius &&
          facing(g, riverX(g.z), g.z, riverHalfWidth(g.z) + 3.45, .75) && g.pitch < .32)) return false;
        return { anchor: boatAnchor(point), ...(g.scene.getAtmosphere().id === "twilight" && { label: "放一只河灯或纸船" }) };
      },
      run: g => g.onPaperBoat?.() })
    .register({ id: "splash", label: "拨一下水", icon: "waterDrop",
      anchor: g => g.z > -41 && bridgeDeck(g.x, g.z) === null ? [riverX(g.z), .35, g.z] : undefined,
      match: g => g.z > -41 && bridgeDeck(g.x, g.z) === null && g.pitch < 0.32 &&
        facing(g, riverX(g.z), g.z, riverHalfWidth(g.z) + 3.45, 0.38),
      run: g => {
        if (g.time - g.splashAt <= 0.65) return false;
        g.splashAt = g.time;
        const mirror = Math.hypot(g.x - sites[1].x, g.z - sites[1].z) <= sites[1].radius;
        g.audio.splash();
        const startX = g.x + Math.sign(riverX(g.z) - g.x) * Math.max(.6, bankDistance(g.x, g.z) + 1.35);
        if (!mirror) { g.scene.ripple(startX, g.z, g.x, g.z); g.social?.ritual("skip", startX, g.z, { fromX: g.x, fromZ: g.z }); return; }
        const stats = g.save.data.stats;
        const count = skipCount(g.save.data.inventory.crafted.includes("skip-stone"));
        const best = count > stats.bestSkipCount;
        if (best) { stats.bestSkipCount = count; g.save.schedule(); }
        g.scene.ripple(startX, g.z, g.x, g.z, { count });
        g.social?.ritual("skip", startX, g.z, { fromX: g.x, fromZ: g.z, count });
        g.showDiscovery("水漂跳了 " + count + " 下", best ? "这是你目前跳得最多的一次。" : "水面慢慢安静下来。");
      } });
}
