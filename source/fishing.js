import { fishingSpot, riverHalfWidth, riverX, sites } from "./terrain.js";

const shallowZ = sites[1].z - 1.5;
export const fishingSpots = [
  { ...fishingSpot, id: "reeds", name: "芦岸钓台" },
  { id: "shallows", name: "镜水湾浅滩石", x: sites[1].x + .6, z: shallowZ, radius: 2.8, target: { x: riverX(shallowZ) - 2, z: shallowZ } },
  { id: "falls", name: "瀑布潭东侧岩台", x: riverX(29.5) + riverHalfWidth(29.5) + 1.1, z: 29.5, radius: 2.8, target: { x: riverX(29.5), z: 29.5 } }
];
const weightsBySpot = {
  reeds: [29, 22, 19, 12, 9, 5, 3, 1],
  shallows: [13, 14, 17, 18, 24, 8, 4, 2],
  falls: [8, 12, 13, 16, 6, 22, 16, 7]
};
export function chooseFish(spot, weather, mood, random = Math.random) {
  const weights = [...weightsBySpot[spot]];
  if (weather === "rain" || weather === "thunder" || weather === "drizzle") weights[6] *= 2.5;
  if (mood === "twilight") weights[7] *= spot === "falls" ? 4 : 2;
  let pick = random() * weights.reduce((sum, weight) => sum + weight, 0);
  return fishSpecies[weights.findIndex(weight => (pick -= weight) < 0)] || fishSpecies.at(-1);
}

export const fishSpecies = [
  { id: "topmouth-gudgeon", name: "麦穗鱼", description: "一尾细小的银鱼，身侧的深色细线从眼旁一直延到尾根。" },
  { id: "barbel-chub", name: "马口鱼", description: "青灰色的背脊，银亮的侧鳞。收线时，它沿着水面蹿了半圈。" },
  { id: "crucian-carp", name: "鲫鱼", description: "背部拱起，鳞片泛着浅金。它从芦苇影下缓缓浮了上来。" },
  { id: "creek-dace", name: "溪哥", description: "狭长的银色身影，常在浅流里逆水游动。" },
  { id: "flower-loach", name: "花鳅", description: "细小的斑纹与溪底的砂砾相融。" },
  { id: "green-culter", name: "青梢鲌", description: "侧身一转，鱼鳞上掠过一线青光。" },
  { id: "thunder-perch", name: "雷前石斑", description: "圆斑像溪底暗石，常沿深处游动。" },
  { id: "moon-carp", name: "月光鲤", description: "深色背脊旁泛着一抹温柔的银光。" },
];

export const fishingTimes = { cast: 0.85, retrieve: 1.1, inspect: 3.8, bite: 2 };

export class FishingSession {
  constructor(onChange) {
    this.onChange = onChange;
    this.phase = "idle";
    this.until = Infinity;
  }
  change(phase, now, duration, detail) {
    this.phase = phase;
    this.until = now + duration;
    this.onChange(phase, now, detail);
  }
  cancel(now, reason) {
    if (this.phase !== "idle") this.change("idle", now, Infinity, reason);
  }
  action() {
    switch (this.phase) {
      case "idle": return "castFish";
      case "waiting": return "reelEarly";
      case "bite": return "hookFish";
      case "caught": return "skipFish";
      default: return "";
    }
  }
  use(now, spot = fishingSpots[0], weather = "sunny", mood = "day") {
    switch (this.phase) {
      case "idle":
        this.spot = spot;
        this.conditions = [spot.id, weather, mood];
        this.change("cast", now, fishingTimes.cast);
        break;
      case "waiting":
        this.change("missed", now, fishingTimes.retrieve, "early");
        break;
      case "caught":
        this.cancel(now);
        break;
      case "bite": {
        const fish = chooseFish(...this.conditions);
        this.change("caught", now, fishingTimes.inspect, fish);
        break;
      }
    }
  }
  update(now) {
    if (now < this.until) return;
    switch (this.phase) {
      case "cast":
        this.change("waiting", now, 2.3 + Math.random() * 3.3);
        break;
      case "waiting":
        this.change("bite", now, fishingTimes.bite);
        break;
      case "bite":
        this.change("missed", now, fishingTimes.retrieve, "late");
        break;
      default:
        this.cancel(now);
    }
  }
}
