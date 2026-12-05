import { species } from "./field-species.js";
import { fishSpecies } from "./fishing.js";

export const categories = ["林间生灵", "溪谷鱼类", "草木与菌", "天象与微光"];
const fieldSketches = [
  'M8 22c1-5 5-7 9-5l4-8 3 5 6-3-1 8c3 3 2 7-1 8-4 2-8 0-11 1-5 2-10 0-9-6Z M18 26c-8 2-12-4-14-1-1 4 5 7 12 6 M25 20l1 1',
  'M5 20c6-8 15-9 22-3l5-4v13l-5-4c-7 7-16 6-22-2Z M13 16c3 3 3 6 0 9 M9 19h1 M17 14l3-4 4 6 M20 25l4 4 1-5',
  'M6 23c1-6 6-10 12-10 5 0 9 4 10 10-8 2-15 2-22 0Z M15 24l-2 7c2 1 6 1 8 0l-2-7 M11 21l2-2m8 2 1-2 M24 12c2-6 6-7 9-6-1 5-4 7-9 6Z',
  'M28 23A11 11 0 0 1 13 8a12 12 0 1 0 15 15Z M25 8v8m-4-4h8 M32 19h1m-3-14h1 M7 31l4-2m5 4 5-2',
];

export function sketch(path, className) {
  return `<svg class="${className}" viewBox="0 0 36 36" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
}

export const codexSketch = category => sketch(fieldSketches[categories.indexOf(category)], "codex-sketch");
const entries = (category, rows) => rows.map(([id, name, site, condition, note]) =>
  ({ id, category, name, site, condition, note }));
export const codex = [
  ...entries(categories[0], [
    ...Object.entries(species).map(([id, { name, note }]) =>
      [id, name, id === "butterfly" ? "glade" : "shallows", "驻足观察", note]),
    ["snail", "苔藓蜗牛", "glade", "雨天", "雨水浸润青苔时，蜗牛沿着树根慢慢爬行。"],
    ["frog", "溪蛙", "shallows", "雨天或蓝调", "岸边的叶影下传来低低的蛙鸣。"],
    ["skink", "蓝尾石龙子", "bridge", "晴日", "被太阳晒暖的石头之间晃过一道蓝光。"],
    ["deer", "雾中鹿影", "ridge", "起雾或晨雾", "远处树干之间，有一道影子在雾里停了停。"]
  ]),
  ...entries(categories[1], fishSpecies.map(fish =>
    [fish.id, fish.name, "fishing", "钓起", fish.description])),
  ...entries(categories[2], [
    ["glow-cap", "溪谷灯菌", "glade", "轻触林下步道旁的发光菌", "小伞下透出青蓝或暖金的光。"],
    ["dew", "露水蕨", "glade", "轻触蕨叶", "细细的水珠沿着蕨叶落到苔藓里。"],
    ["lotus", "睡莲", "shallows", "驻足观景", "浮叶摊在水面，沿着溪流缓慢转动。"],
    ["mushroom", "萤光小伞菌", "glade", "蓝调", "树根附近的小伞菌在暮色里微微发亮。"],
    ["silvergrass", "秋风芒草", "ridge", "大风或拨响竹铃", "风吹过林脊，芒草的穗子一齐低下去。"],
    ["moon-reeds", "月湖芦花", "moon-lake", "在月湖西岸驻足观景", "细穗接住傍晚的光，风停了才慢慢垂下。"]
  ]),
  ...entries(categories[3], [
    ["sky-lantern-glow", "观景坡天灯", "overlook", "在观景坡放一盏天灯", "暖金的纸灯随风升过山脊。"],
    ["sunshaft", "林间丁达尔光", "glade", "晴朗的晨雾或晴日", "光穿过林冠，照亮空气里缓慢漂浮的尘埃。"],
    ["rainbow", "瀑布微虹", "shallows", "晴朗的晴日或暮色", "斜光穿过瀑布水雾时，水边浮起一丝颜色。"],
    ["fireflies", "溪畔流萤", "bridge", "暮色或蓝调", "小小的灯在溪边明灭，又没入长草之间。"],
    ["aurora", "心屿极光", "overlook", "晴朗的蓝调", "远山上方的天空浮起淡淡的光带。"],
    ["moon-reflection", "芦花月镜", "moon-lake", "在亭中凭栏观鸟", "一线鸟影划过湖心，水面又合了起来。"]
  ])
];
export const entryById = Object.fromEntries(codex.map(entry => [entry.id, entry]));

export function scenicEntries(site, weather, sky) {
  const wet = weather === "rain" || weather === "thunder";
  const night = sky === "twilight";
  const sunny = weather === "sunny";
  return {
    glade: [wet && "snail", night && "mushroom", sunny && ["day", "morning"].includes(sky) && "sunshaft"],
    shallows: ["lotus", (wet || night) && "frog", sunny && ["day", "dusk"].includes(sky) && "rainbow"],
    bridge: [sunny && sky === "day" && "skink", (night || sky === "dusk") && "fireflies"],
    ridge: [(weather === "fog" || sky === "morning") && "deer", weather === "wind" && "silvergrass"],
    overlook: [sunny && night && "aurora"],
    "moon-lake": ["moon-reeds"]
  }[site] || [];
}

export function makeThumbnail(canvas, aspect = 16 / 9) {
  const thumb = document.createElement("canvas");
  thumb.width = 240;
  thumb.height = Math.round(thumb.width / aspect);
  const context = thumb.getContext("2d");
  const scale = Math.max(thumb.width / canvas.width, thumb.height / canvas.height);
  const width = canvas.width * scale, height = canvas.height * scale;
  context.drawImage(canvas, (thumb.width - width) / 2, (thumb.height - height) / 2, width, height);
  for (const quality of [0.65, 0.5, 0.35, 0.2]) {
    for (const type of ["image/webp", "image/jpeg"]) {
      const photo = thumb.toDataURL(type, quality);
      if (photo.startsWith("data:" + type + ";") && photo.length <= 20_000) return photo;
    }
  }
}
