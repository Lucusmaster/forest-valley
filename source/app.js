import { keepLanternForNextVisit, keptLanternSpots, phrases, readBottle, removeKeptLantern, removeLantern, storeLantern, strangerLanternSpot } from "./lantern-bottle.js";
import { openConstellations } from "./minigames.js";
import { promoteVisitMemory, questEvent } from "./residents.js";
import { craft, materials, normalizeFeaturedCard, recipes } from "./forage-camp.js";
import { cleanOwnedCardIds, drawWindCard } from "./card-deck.js";
import { fishSpecies } from "./fishing.js";
import { icon, paintIcons } from "./icons.js";
import { clamp, riverX, sites, discoverySites, worldEdge } from "./terrain.js";
import { drawMap } from "./map.js";
import { getMapTargets, mapLayerLabels, mapFlag, mapDistance } from "./map-targets.js";
import { seasonLabels } from "./seasons.js";
import { ValleyGame } from "./game.js";
import { WorldSound } from "./audio.js";
import { species } from "./ecology.js";
import { isPhotoThumbnail, ValleySave } from "./save.js";
import { categories, codex, codexSketch, sketch } from "./codex.js";
import { composePolaroid, maxCaptionLength } from "./polaroid.js";
import { offerCarryNote, openPaperBoat } from "./paper-boat.js";
import { normalizeWeather, weatherLabels } from "./weather.js";
import { popoverPicker, segmented } from "./ui-controls.js";
import { focusDurations, focusPresets } from "./companion-focus.js";
import { conchTracks, defaultFocusTrack, focusPlaylist, musicAssetsAvailable } from "./music-library.js";
import { conchMelodies, conchMessageLimit, cleanConchNotes } from "./sound-conch.js";
import { createCinemaFilterBar, DEFAULT_CINEMA_PRESET } from "./cinema-color-grading.js";
const $ = (s) => document.querySelector(s),
  home = $("#home"),
  gameScreen = $("#game"),
  dialog = $("#dialog"),
  body = $("#dialog-body"),
  sound = new WorldSound(),
  embedded =
    new URLSearchParams(location.search).get("embed") === "1" &&
    parent !== window,
  retreatParam = new URLSearchParams(location.search).get("retreat");
const lifetime = new AbortController();
const save = new ValleySave();
document.documentElement.style.setProperty("--valley-map-ratio", (worldEdge.east - worldEdge.west) / (worldEdge.south - worldEdge.north));
let carryNote = "";
let paperSession, breathingTimer, hostWeather, hostSignedIn = false;
let wallGroups = null, hostRequestSeq = 0;
const pendingHostRequests = new Map();
function requestHost(type, payload = {}, timeoutMs = 12000) {
  if (!embedded || origin === "null") return Promise.resolve({ ok: false, error: "not_embedded" });
  const requestId = "req-" + (++hostRequestSeq) + "-" + Date.now();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingHostRequests.delete(requestId);
      resolve({ ok: false, error: "timeout" });
    }, timeoutMs);
    pendingHostRequests.set(requestId, { resolve, timer });
    send(type, { ...payload, requestId });
  });
}
function settleHostRequest(payload) {
  const id = payload?.requestId;
  if (!id || !pendingHostRequests.has(id)) return false;
  const entry = pendingHostRequests.get(id);
  pendingHostRequests.delete(id);
  clearTimeout(entry.timer);
  entry.resolve(payload);
  return true;
}
function formatWallSentence(groups, parts) {
  if (!Array.isArray(groups) || groups.length !== 4) return "";
  const [opening, care, wish, closing] = groups.map((group, idx) => group.options[(parts[idx] || 1) - 1] || "…");
  return `${opening}，${care}。${wish}${closing}。`;
}
let game = null,
  modal = "",
  backdropPress = false,
  disposed = false,
  device = "pc",
  expandedMap = null;
const origin = location.origin;
const touch =
  matchMedia("(pointer:coarse)").matches ||
  (navigator.maxTouchPoints > 0 && innerWidth < 1024);
document.body.classList.toggle("touch", touch);
paintIcons();
function listen(el, ev, fn) {
  el.addEventListener(ev, fn, { signal: lifetime.signal });
}
function send(type, payload) {
  if (embedded && origin !== "null")
    parent.postMessage({ source: "xinyu-world", version: 1, type, ...(payload && { payload }) }, origin);
}
save.onPersist = data => send("valley-save-sync", { accountId: data.accountId, save: data });
const bagKey = "xinyu.valley.catch.v1";
const localCatchKey = () => save.data.accountId === "guest" ? bagKey : bagKey + "." + save.data.accountId;
const prefsKey = "xinyu.valley.prefs.v1";
const defaultControlPrefs = {
  lookSensitivity: 1.0,
  buttonSize: 78,
  buttonRight: 30,
  buttonBottom: 48,
  stickLeft: 86,
  stickBottom: 98,
};
const defaultPrefs = { atmosphere: "dusk", autoCycle: false, quality: "auto", bgm: true, ...defaultControlPrefs };
let prefs = { ...defaultPrefs };
const clampNum = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
try {
  const savedPrefs = JSON.parse(localStorage.getItem(prefsKey) || "{}");
  if (["morning", "day", "dusk", "twilight"].includes(savedPrefs?.atmosphere)) prefs.atmosphere = savedPrefs.atmosphere;
  if (typeof savedPrefs?.autoCycle === "boolean") prefs.autoCycle = savedPrefs.autoCycle;
  if (["auto", "high", "balanced", "performance"].includes(savedPrefs?.quality)) prefs.quality = savedPrefs.quality;
  if (typeof savedPrefs?.bgm === "boolean") prefs.bgm = savedPrefs.bgm;
  prefs.lookSensitivity = clampNum(savedPrefs?.lookSensitivity, 0.4, 2.4, defaultControlPrefs.lookSensitivity);
  prefs.buttonSize = clampNum(savedPrefs?.buttonSize, 56, 104, defaultControlPrefs.buttonSize);
  prefs.buttonRight = clampNum(savedPrefs?.buttonRight, 12, 140, defaultControlPrefs.buttonRight);
  prefs.buttonBottom = clampNum(savedPrefs?.buttonBottom, 16, 180, defaultControlPrefs.buttonBottom);
  prefs.stickLeft = clampNum(savedPrefs?.stickLeft, 56, 160, defaultControlPrefs.stickLeft);
  prefs.stickBottom = clampNum(savedPrefs?.stickBottom, 68, 180, defaultControlPrefs.stickBottom);
} catch {}
function applyControlPrefs() {
  const root = $("#game");
  if (root) {
    root.style.setProperty("--thumb-size", `${Math.round(prefs.buttonSize)}px`);
    root.style.setProperty("--thumb-right", `max(${Math.round(prefs.buttonRight)}px, calc(env(safe-area-inset-right) + ${Math.max(8, Math.round(prefs.buttonRight) - 6)}px))`);
    root.style.setProperty("--thumb-bottom", `max(${Math.round(prefs.buttonBottom)}px, calc(env(safe-area-inset-bottom) + ${Math.max(10, Math.round(prefs.buttonBottom) - 12)}px))`);
    root.style.setProperty("--stick-left", `${Math.round(prefs.stickLeft)}px`);
    root.style.setProperty("--stick-bottom", `${Math.round(prefs.stickBottom)}px`);
  }
  game?.setLookSensitivity?.(prefs.lookSensitivity);
}
function savePrefs() {
  try { localStorage.setItem(prefsKey, JSON.stringify(prefs)); } catch {}
}
applyControlPrefs();
let catches = {};
function readBag() {
  try {
    const saved = JSON.parse(localStorage.getItem(localCatchKey()) || "{}");
    for (const {id} of fishSpecies) catches[id] = Number.isSafeInteger(saved?.[id]) && saved[id] > 0 ? saved[id] : 0;
  } catch {}
}
readBag();
let canSave = true;
function addCatch(fish) {
  if (canSave) readBag();
  catches[fish.id] = (catches[fish.id] || 0) + 1;
  try { localStorage.setItem(localCatchKey(), JSON.stringify(catches)); }
  catch { canSave = false; }
}
function backpack() {
  if (!game) return;
  game.pause(true, true);
  openModal("bag", "我的背包", '<section class="bag"><p>溪钓竹竿可在芦岸钓台和其他钓点使用。</p><div id="local-catches"></div><p role="status"></p></section>');
  const panel = $("#local-catches");
  const feedback = panel.nextElementSibling;
  function render() {
    if (canSave) readBag();
    const total = Object.values(catches).reduce((sum, amount) => sum + amount, 0);
    const list = fishSpecies.filter(fish => catches[fish.id] > 0).map(fish =>
      `<li><i data-icon="fish"></i><div><strong>${fish.name}</strong><p>${fish.description}</p></div><b>×${catches[fish.id]}</b></li>`).join("");
    panel.innerHTML = `<h3>渔获 · ${total} 尾</h3>` + (list
      ? `<ul class="place-list">${list}</ul>`
      : '<p class="muted-copy">鱼篓还是空的。浮漂下沉时可以提竿。</p>');
    release.disabled = total === 0;
    paintIcons(panel);
  }
  const release = appendButton("放生一尾", () => {
    if (canSave) readBag();
    const fish = fishSpecies.find(entry => catches[entry.id] > 0);
    if (!fish) return;
    catches[fish.id]--;
    try { localStorage.setItem(localCatchKey(), JSON.stringify(catches)); }
    catch { canSave = false; }
    const point = game.fishing.spot?.target ?? { x: riverX(game.z), z: game.z };
    game.scene.ripple(point.x, point.z, null, null, { skipStone: false });
    feedback.textContent = fish.name + "回到溪水里了。";
    render();
  });
  appendButton("材料与手作", () => camp(true));
  appendButton("继续探索", dismiss);
  render();
}
const materialSketches = {
  "flat-stone": 'M5 25c-3-5 3-13 10-14 6-1 13 4 16 9 3 6-2 8-10 8H12c-4 0-6-1-7-3Z M9 22c4-5 10-6 16-3m-1 6 4-2',
  petal: 'M18 31V15m0 12c-8 0-10-4-9-7 4 0 7 2 9 7m0-3c6 0 9-3 9-7-5 0-8 3-9 7m0-9c-8 1-10-4-6-6 0-4 4-5 6-2 3-3 7-1 7 3 4 3 0 7-7 5Z',
  feather: 'M8 31 29 8M11 27C5 19 18 5 31 5c1 13-9 24-20 22Zm7-8v-6m3 2 5 1m-10 7 6-1',
  pinecone: 'M18 6c8 3 13 11 11 17-2 10-20 10-22 0C5 17 12 8 18 6Zm0 1 2-4M13 12l5 4 5-4m-13 5 5 5 4-4 5 4 4-5m-19 7 6 4 4-4 5 4 4-4',
  driftwood: 'M5 25 18 14l-1-5 4-2 3 5 5-2 3 5-9 6-2 7-4 1v-5l-8 6c-3 2-7-3-4-5Zm4 1 9-7m2 7 2-6m-1-5 7-2',
  fluorite: 'm6 26 3-12 5-2 3 6 3-13 6 1 4 9 2 12-9 4-12-1Zm8-14-1 15 4 3m3-25 3 11 3-10m-3 10v15m7-16-7 1m-4 4-6 7',
};
const materialNames = { ...materials, "flat-stone": "鹅卵石", petal: "干花", feather: "落羽", fluorite: "萤石" };
const materialArt = id => sketch(materialSketches[id], "material-sketch");

function camp(fromBag, craftedId) {
  if (!game) return;
  game.pause(true, true);
  const { inventory, camp: layout } = save.data;
  const scroll = craftedId ? dialog.scrollTop : 0;
  openModal("camp", "营地手作与布置", '<div class="camp-layout"><h3 class="craft-section-title">拾来的材料</h3><ul class="material-grid"></ul><h3 class="craft-section-title">手作配方</h3><div class="recipe-grid"></div><p class="craft-status" role="status"></p><h3 class="craft-section-title">营地布置</h3></div>', true);
  const panel = body.firstElementChild;
  const stock = panel.querySelector(".material-grid");
  stock.innerHTML = Object.entries(materialNames).map(([id, name]) => `<li class="material-tile">${materialArt(id)}<span>${name}</span><b aria-label="持有 ${inventory.materials[id] || 0}">${inventory.materials[id] || 0}</b></li>`).join("");
  const recipeGrid = panel.querySelector(".recipe-grid");
  for (const [id, [name, costs]] of Object.entries(recipes)) {
    const row = document.createElement("div");
    row.className = "recipe-card";
    row.tabIndex = -1;
    row.innerHTML = `<strong>${name}</strong><div class="recipe-costs">${Object.entries(costs).map(([key, needed]) => {
      const owned = inventory.materials[key] || 0;
      return `<span class="recipe-cost${owned < needed ? ' short' : ''}" aria-label="${materialNames[key]}：持有 ${owned}，需要 ${needed}" title="${materialNames[key]}">${materialArt(key)} ${owned}/${needed}</span>`;
    }).join("")}</div>`;
    const button = document.createElement("button");
    button.type = "button";
    const built = inventory.crafted.includes(id);
    button.textContent = built ? "已制作" : "制作";
    button.disabled = built || Object.entries(costs).some(([key, n]) => (inventory.materials[key] || 0) < n);
    button.onclick = () => {
      if (!craft(save, id)) return;
      if (id === "pinecone-feeder") questEvent(game, "fox-2");
      game.audio.craftChime();
      camp(fromBag, id);
    };
    row.append(button);
    recipeGrid.append(row);
    if (id === craftedId) {
      row.classList.add("craft-burst");
      row.focus({ preventScroll: true });
      const status = panel.querySelector(".craft-status");
      status.textContent = "已制作 · " + name;
    }
  }
  const choices = [
    ["campfire", "篝火", [["unlit", "熄灭"], ["basic-fire", "点亮"], ["rain-shelter", "防雨木棚"]]],
    ["seat", "休憩位", [["stump", "树桩"], ["cushion", "坐垫"]]],
    ["hanging", "挂饰架", [["none", "空木架"], ["camp-chime", "林间风铃", inventory.crafted.includes("camp-chime")], ["fox-chime", "狐狸挂坠风铃", save.data.quests["fox-3"]?.status === "done"]]],
    ["feeder", "喂鸟木台", [["none", "空木台"], ["pinecone-feeder", "松果喂鸟器", inventory.crafted.includes("pinecone-feeder")]]],
    ["easelCardId", "心屿画架", [["", "跟随心屿"], ["valley-dusk", "溪谷暮色"], ["valley-breeze", "林间微风"]]]
  ];
  for (const [key, label, values] of choices) {
    const row = document.createElement("div");
    row.className = "camp-row camp-choice";
    const caption = document.createElement("span");
    caption.textContent = label;
    const choice = segmented(label, values, layout[key], () => {
      layout[key] = choice.value;
      save.schedule();
      game.scene.render(game.time, 0);
    });
    row.append(caption, choice.element);
    panel.append(row);
  }
  if (fromBag) appendButton("返回渔获", () => backpack(fromBag));
  appendButton("问风抽一张开导卡", windCard);
  appendButton("开启篝火伴读", () => focusMenu("campfire"));
  appendButton("继续探索", dismiss);
  dialog.scrollTop = scroll;
}

function breathing() {
  game.pause(true, true);
  openModal("breathing", "在篝火边呼吸", '<div class="breathing-ring" aria-hidden="true"></div><p class="breathing-instruction" aria-live="polite">慢慢吸气</p>');
  const instruction = body.querySelector(".breathing-instruction");
  const start = performance.now();
  function update() {
    if (!instruction.isConnected) return;
    const elapsed = performance.now() - start;
    if (elapsed >= 60000) return dismiss();
    instruction.textContent = elapsed % 8000 < 4000 ? "慢慢吸气" : "慢慢呼气";
    breathingTimer = setTimeout(update, 200);
  }
  update();
  appendButton("开启篝火伴读", () => focusMenu("campfire"));
  appendButton("问风抽一张开导卡", windCard);
  appendButton("结束呼吸", dismiss);
}

function focusMenu(preset) {
  if (!game) return;
  game.pause(true, true);
  const copy = preset === "campfire" ? "把书翻到今天这一页。若篝火未点亮，会为你添一簇火。" : "让芦苇、水影和你安静地待一会儿。";
  openModal("focus-setup", focusPresets[preset], `<div class="week-four-paper"><p>${copy}</p><div class="focus-music-picker"><h3>伴读配乐</h3><div class="focus-track-pills" role="group" aria-label="选择伴读配乐"></div></div><div class="focus-options"></div></div>`);
  let selectedTrack = musicAssetsAvailable ? defaultFocusTrack(preset).id : "";
  const trackWrap = body.querySelector(".focus-track-pills");
  const trackItems = [...(musicAssetsAvailable ? focusPlaylist.map(t => [t.id, t.title]) : []), ["", "仅自然声"]];
  for (const [id, title] of trackItems) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = title;
    btn.setAttribute("aria-pressed", String(id === selectedTrack));
    btn.onclick = () => {
      selectedTrack = id;
      for (const b of trackWrap.children) b.setAttribute("aria-pressed", String(b === btn));
    };
    trackWrap.append(btn);
  }
  const choices = body.querySelector(".focus-options");
  for (const [minutes, label] of Object.entries(focusDurations)) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.focusMinutes = minutes;
    button.textContent = `${minutes} 分钟 · ${label}`;
    button.onclick = () => {
      hideModal();
      game.resume(false);
      game.startFocus(preset, Number(minutes), selectedTrack || null);
    };
    choices.append(button);
  }
  appendButton("问风抽一张开导卡", windCard);
}

function windCard() {
  if (!game) return;
  if (dialog.open) {
    hideModal();
    game.resume(false);
  }
  game.audio.playNote(77, "kalimba");
  game.openCardStand(drawWindCard(save.ownedCardIds));
}

function focusComplete({ preset }) {
  game.pause(true, true);
  openModal("focus-complete", "这一段安静，已经收进手账", `<div class="week-four-paper focus-receipt"><span class="focus-stamp" aria-hidden="true">${icon("leaf")}</span><p>${focusPresets[preset]} · 今天这一页</p><strong>赠烤松果 ×1</strong></div>`);
  appendButton("收起继续", dismiss).id = "focus-continue";
}

function conch(point) {
  if (!game) return;
  game.pause(true, true);
  openModal("conch", point.name, '<div class="week-four-paper conch-paper"><h3>海螺音乐库</h3><ul class="conch-library"></ul><h3>听听岸边的星尘旋律</h3><ul class="conch-list"></ul><form id="conch-form"><h3>留下此刻的旋律</h3><p class="conch-status" role="status"></p><label for="conch-message">给下一位旅人留一句话（选填）</label><input id="conch-message" type="text" autocomplete="off" maxlength="40" placeholder="风停的时候，听听水声"><div class="conch-actions"><button id="conch-sample" type="button">选用一段短音型</button><button id="conch-save" type="submit">留下旋律</button></div></form></div>');
  const library = body.querySelector(".conch-library");
  if (!musicAssetsAvailable) {
    library.previousElementSibling.hidden = true;
    library.hidden = true;
  }
  for (const track of musicAssetsAvailable ? conchTracks : []) {
    const row = document.createElement("li");
    const meta = document.createElement("div");
    meta.className = "conch-track-meta";
    meta.innerHTML = `<strong>${track.title}</strong><small>${track.subtitle} · ${track.mood}</small>`;
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.conchTrack = track.id;
    button.textContent = "播放乐章";
    button.setAttribute("aria-label", "播放海螺乐章 · " + track.title);
    button.onclick = () => {
      hideModal();
      game.resume(true);
      game.playConchTrack(point, track.id);
    };
    row.append(meta, button);
    library.append(row);
  }
  const list = body.querySelector(".conch-list"), form = body.querySelector("#conch-form");
  const status = form.querySelector(".conch-status"), sample = form.querySelector("#conch-sample"), submit = form.querySelector("#conch-save");
  let notes = game.instrument.recentMelody.slice();
  function renderChoices() {
    list.replaceChildren();
    for (const entry of [...conchMelodies, ...save.data.conchNotes]) {
      const row = document.createElement("li"), name = document.createElement("span"), button = document.createElement("button");
      name.textContent = entry.title || entry.message || "未署名的岸边旋律";
      button.type = "button";
      button.textContent = "聆听共鸣";
      button.setAttribute("aria-label", "聆听共鸣 · " + name.textContent);
      button.onclick = () => {
        hideModal();
        game.resume(true);
        game.playConch(point, entry.notes);
      };
      row.append(name, button);
      list.append(row);
    }
  }
  function refreshRecording() {
    status.textContent = notes.length ? `已备好 ${notes.length} 个音符。` : "还没有弹奏记录。可选用短音型，或回到溪谷按 N 弹几声。";
    submit.disabled = !notes.length;
  }
  sample.onclick = () => {
    notes = conchMelodies[0].notes.slice(0, 4);
    refreshRecording();
  };
  form.onsubmit = event => {
    event.preventDefault();
    if (!notes.length) return;
    const createdAt = Math.max(Date.now(), (save.data.conchNotes[0]?.createdAt ?? 0) + 1);
    const record = { id: "conch-" + createdAt, pointId: point.id, createdAt, notes,
      message: [...form.querySelector("#conch-message").value.trim()].slice(0, conchMessageLimit).join("") };
    const combined = cleanConchNotes([record, ...save.data.conchNotes]);
    if (combined[0]?.id !== record.id) return;
    save.data.conchNotes = combined;
    save.schedule();
    save.flush();
    send("conch-record", { accountId: save.data.accountId, record: combined[0] });
    notes = [];
    form.reset();
    refreshRecording();
    status.textContent = "这一段旋律，留在岸边了。";
    renderChoices();
  };
  renderChoices();
  refreshRecording();
}

function controls(d) {
  device = d;
  document
    .querySelectorAll("[data-controls]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.controls === d)),
    );
  const keys = (...ks) => ks.map((k) => "<kbd>" + k + "</kbd>").join("");
  const rows = [
    [
      "move",
      "自由移动",
      d === "pc"
        ? keys("W", "A", "S", "D") + "<span>／ 方向键</span>"
        : "左侧摇杆",
    ],
    ["mouse", "环顾四周", d === "pc" ? "移动鼠标 / 拖动" : "右侧拖动"],
    [
      "move",
      "加速移动",
      d === "pc" ? keys("Shift") + "<span>按住</span>" : "按住加速按钮",
    ],
    ["arrow", "跳跃", d === "pc" ? keys("Space") : "轻触跳跃按钮"],
    ...(d === "pc"
      ? [["mouse", "释放鼠标", keys("Alt")]]
      : []),
    ["hand", "场景交互", d === "pc" ? keys("E") : "轻触交互按钮"],
    ["forage", "拾取掉落物", d === "pc" ? keys("F") : "轻触拾取按钮"],
    ...(d === "pc"
      ? [["camera", "切换视角", keys("V") + "<span>／ 滚轮调距</span>"]]
      : []),
    ["sunset", "切换天色", d === "pc" ? keys("T") : "点右上角天色"],
    ["music", "随身乐器", d === "pc" ? keys("N") : "点右上角乐器"],
    ["camera", "摄影滤镜", d === "pc" ? keys("H") : "点右上角相机"],
    ["camera", "静景留影", d === "pc" ? keys("P") : "滤镜条右侧留影"],
    ["backpack", "打开背包", d === "pc" ? keys("B") : "点右上角背包"],
    ["map", "查看地图", d === "pc" ? keys("M") : "点左上角小地图"],
    ["pause", "暂停探索", d === "pc" ? keys("Esc") : "点右上角暂停"],
  ];
  $("#controls-list").innerHTML = rows
    .map(
      ([ic, label, val]) =>
        '<div class="control-row"><span class="control-label"><i>' +
        icon(ic) +
        "</i>" +
        label +
        '</span><span class="control-value">' +
        val +
        "</span></div>",
    )
    .join("");
}
controls(touch ? "mobile" : "pc");
document
  .querySelectorAll("[data-controls]")
  .forEach((b) => listen(b, "click", () => controls(b.dataset.controls)));
const mini = $("#mini-map");
const miniButton = $("#map-picture");
let mapDrawing, mapCard, mapRevision = 0;
function redrawMap() {
  if (!expandedMap) return;
  mapDrawing = drawMap(expandedMap, game, false, { paper: !!game, layers: game ? save.data.mapLayers : undefined,
    touch: document.body.classList.contains("touch") });
  mapRevision++;
}
const hudMap = $("#hud-map");
const mapObserver = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    if (target === miniButton && !home.hidden) drawMap(mini);
    if (target === expandedMap) redrawMap();
    if (target === hudMap) game?.resizeMinimap();
  }
});
mapObserver.observe(miniButton);
mapObserver.observe(hudMap);
function stopObservingMap() {
  if (!expandedMap) return;
  mapObserver.unobserve(expandedMap);
  expandedMap = null;
  mapDrawing = null;
  closeMapCard();
}

function closeMapCard(restoreFocus = false) {
  if (!mapCard) return false;
  const focused = mapCard.contains(document.activeElement);
  mapCard.remove();
  mapCard = null;
  if (restoreFocus && focused) expandedMap?.focus({ preventScroll: true });
  return true;
}

function viewMapTarget(spec, u, v) {
  closeMapCard();
  const wrap = expandedMap.parentElement;
  const card = document.createElement("section");
  mapCard = card;
  card.className = "map-card";
  card.setAttribute("aria-label", "地图标记详情");
  card.innerHTML = '<header><i aria-hidden="true"></i><strong></strong></header><p></p><div class="map-card-actions"><span></span></div>';
  card.querySelector("i").innerHTML = icon(spec.icon);
  card.querySelector("strong").textContent = spec.label;
  card.querySelector("p").textContent = spec.note;
  card.querySelector(".map-card-actions span").textContent = `约 ${mapDistance(Math.hypot(game.x-spec.x, game.z-spec.z))} 米`;
  if (!spec.blocked) {
    const button = document.createElement("button");
    button.type = "button";
    const selected = () => {
      const nav = save.data.navTarget;
      return nav?.id === spec.id && nav.kind === spec.kind && (spec.kind !== "flag" || (nav.x === spec.x && nav.z === spec.z));
    };
    const refresh = () => { button.textContent = selected() ? "取消目标" : "设为目标"; };
    refresh();
    button.onclick = () => { game.setNavTarget(selected() ? null : spec); redrawMap(); refresh(); };
    card.lastElementChild.append(button);
  }
  wrap.append(card);
  const preferred = v - card.offsetHeight - 12;
  card.style.left = `${clamp(u - card.offsetWidth / 2, 4, Math.max(4,wrap.clientWidth-card.offsetWidth-4))}px`;
  card.style.top = `${clamp(preferred >= 4 ? preferred : v+12, 4, Math.max(4,wrap.clientHeight-card.offsetHeight-4))}px`;
}
function openModal(type, title, html, wide = false) {
  clearTimeout(breathingTimer);
  paperSession?.abort();
  stopObservingMap();
  modal = type;
  dialog.dataset.valleyMode = type;
  game?.wakeHud();
  const drawer = type === "pause" || type === "sound" || type === "controls";
  dialog.classList.toggle("drawer-right", drawer);
  dialog.classList.toggle("journal-dialog", type === "map" && !!game);
  dialog.classList.toggle("craft-dialog", type === "camp");
  dialog.classList.toggle("polaroid-dialog", type === "photo");
  dialog.classList.toggle("week-four-dialog", ["focus-setup", "focus-complete", "conch"].includes(type));
  dialog.scrollTop = 0;
  if (game && !game.running && !game.audioPaused) {
    if (!game.audio.running) game.audio.start();
    if (drawer) {
      game.soundAt = game.time;
      game.updateSound();
    }
  }
  dialog.classList.toggle("paper-dialog", type === "paper" || type === "sky-lantern");
  backdropPress = false;
  dialog.classList.toggle("wide", wide);
  $("#dialog-title").textContent = title;
  body.innerHTML = html;
  if (!dialog.open) dialog.showModal();
  paintIcons(body);
}
function hideModal() {
  clearTimeout(breathingTimer);
  if (modal === "sky-lantern") {
    const form = body.querySelector("form");
    form?.reset();
    form?.remove();
  }
  paperSession?.abort();
  paperSession = null;
  dialog.classList.remove("paper-dialog", "drawer-right", "journal-dialog", "craft-dialog", "polaroid-dialog");
  dialog.classList.remove("week-four-dialog");
  if (modal === "photo") body.replaceChildren();
  stopObservingMap();
  modal = "";
  if (dialog.open) dialog.close();
}
function dismiss() {
  if (game) {
    if (["paper", "camp", "breathing", "lantern", "bottle", "stars", "sky-lantern", "pause", "controls", "map", "bag", "photo", "focus-setup", "focus-complete", "conch", "stranger-lantern"].includes(modal)) {
      hideModal();
      game.resume(true);
    } else pause();
  } else hideModal();
}
listen($("#close-dialog"), "click", dismiss);
listen(dialog, "cancel", (e) => {
  e.preventDefault();
  if (closeMapCard(true)) return;
  if (modal !== "pause") dismiss();
});
listen(dialog, "keydown", (e) => {
  if (e.code === "Escape" && closeMapCard(true)) { e.preventDefault(); e.stopPropagation(); return; }
  if (!((modal === "map" && e.code === "KeyM") || (modal === "bag" && e.code === "KeyB")) || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  e.stopPropagation();
  if (!e.repeat) dismiss();
});
listen(dialog, "pointerdown", event => {
  if (mapCard && !mapCard.contains(event.target) && event.target !== expandedMap) closeMapCard();
});
function isBackdrop(event) {
  if (event.target !== dialog) return false;
  const { left, right, top, bottom } = dialog.getBoundingClientRect();
  return (
    event.clientX < left ||
    event.clientX > right ||
    event.clientY < top ||
    event.clientY > bottom
  );
}
listen(dialog, "pointerdown", (event) => {
  backdropPress = isBackdrop(event);
});
listen(dialog, "pointercancel", () => {
  backdropPress = false;
});
listen(dialog, "click", (event) => {
  // A touch held before opening the dialog can end over its backdrop.
  if (backdropPress && isBackdrop(event)) dismiss();
  backdropPress = false;
});
function map() {
  if (game) game.pause(true, true);
  const progress = game
    ? '<h3 class="map-progress">溪谷笔记 <span>已发现 ' + game.discovered.size + ' / ' + discoverySites.length + '</span></h3>'
    : "";
  const keyboardTargets = game ? getMapTargets(game, { realms: true, fishing: true })
    .filter(spec => spec.kind !== "site" || spec.known) : [];
  const placeRow = spec => '<li><i data-icon="' + spec.icon + '"></i><div><strong>' + spec.label +
    '</strong><p>' + spec.note + '</p><button class="map-list-target" type="button" data-map-target="' + spec.kind + ':' + spec.id +
    '" aria-label="将 ' + spec.label + ' 设为导航目标">设为目标</button></div></li>';
  const places = game ? keyboardTargets.filter(spec => spec.kind === "site").map(placeRow).join("") : sites
    .map((site) => {
      const description = game ? site.note || site.description : site.description;
      return '<li><i data-icon="' + site.icon + '"></i><div><strong>' + site.name +
        '</strong><p>' + description + '</p></div></li>';
    }).join("");
  const legend = game
    ? '<span><b class="legend-player"></b>位置与朝向</span><span><b class="legend-start"></b>出发点</span><span><b class="legend-site"></b>已到访</span><span><b class="legend-unknown"></b>未到访</span>'
    : '<span><b class="legend-start"></b>出发点</span><span><b class="legend-site"></b>地标</span>';
  const sightings = game ? '<section class="field-notes"><h3 class="map-progress">生物笔记 <span>' +
    game.observed.size + ' / ' + Object.keys(species).length + '</span></h3>' +
    (game.observed.size ? '<ul class="place-list">' +
      Array.from(game.observed, (id) => {
        const entry = species[id];
        return '<li><i data-icon="leaf"></i><div><strong>' + entry.name +
          '</strong><p>' + entry.note + '</p></div></li>';
      }).join("") + '</ul>' : '<p class="muted-copy">停下脚步，望向附近的生物片刻，就会记在这里。</p>') +
    '</section>' : "";
  const layers = game ? '<div class="map-layers" role="group" aria-label="地图图层">' + Object.entries(mapLayerLabels)
    .map(([id,label]) => `<button type="button" data-map-layer="${id}" aria-pressed="${save.data.mapLayers[id]}">${label}</button>`).join("") + '</div>' : '';
  const mapPage = layers + '<div class="map-canvas-wrap"><canvas id="large-map" class="large-map" aria-label="溪谷路线与地标" tabindex="-1"></canvas></div><div class="map-legend">' + legend + '<span><b class="legend-path"></b>步道</span></div>';
  const access = game ? '<h3>秘境与钓点</h3><ul class="place-list">' + keyboardTargets.filter(spec => spec.kind !== "site").map(placeRow).join("") + '</ul>' : '';
  const notes = '<ul class="place-list">' + places + '</ul>' + access + sightings;
  openModal("map", game ? "自然风物手账" : "溪谷地图", game ?
    '<div class="tab-switch valley-tabs" aria-label="地图视图"><button id="map-tab" aria-pressed="true">溪谷地图</button><button id="codex-tab" aria-pressed="false">溪谷图鉴</button></div>' +
    '<div class="journal-spread"><section class="journal-leaf journal-map"><p class="journal-kicker">01 / 溪谷地志</p>' + progress + mapPage + '</section><section class="journal-leaf journal-field"><div class="journal-turn"></div></section></div>' :
    '<div class="map-layout"><div>' + mapPage + '</div><div>' + notes + '</div></div>', true);
  expandedMap = $("#large-map");
  redrawMap();
  mapObserver.observe(expandedMap);
  if (game) {
    window.__VALLEY_DEBUG__.getMap = () => ({ targets: mapDrawing?.targets ?? [], revision: mapRevision });
    window.__VALLEY_DEBUG__.mapPoint = (x,z) => mapDrawing?.point?.(x,z);
    expandedMap.onclick = event => {
      if (!mapDrawing?.toWorld) return;
      const rect = expandedMap.getBoundingClientRect();
      const u = event.clientX - rect.left, v = event.clientY - rect.top;
      const nearest = mapDrawing.targets.map(spec => [spec,Math.hypot(spec.u-u,spec.v-v)])
        .filter(([spec,distance]) => distance <= spec.r).sort((left,right) => left[1]-right[1])[0]?.[0];
      if (nearest) viewMapTarget(nearest, nearest.u, nearest.v);
      else {
        const {x,z} = mapDrawing.toWorld(u,v);
        viewMapTarget(mapFlag(x,z,game.fitsPosition),u,v);
      }
    };
    for (const button of body.querySelectorAll("[data-map-layer]")) button.onclick = () => {
      const id = button.dataset.mapLayer;
      save.data.mapLayers[id] = !save.data.mapLayers[id];
      button.setAttribute("aria-pressed", String(save.data.mapLayers[id]));
      save.schedule();
      closeMapCard();
      redrawMap();
    };
    const mapTab = $("#map-tab"), codexTab = $("#codex-tab");
    const field = body.querySelector(".journal-field"), page = field.firstElementChild;
    let current;
    const turn = tab => {
      if (tab === current) return;
      if (current) {
        game.audio.paperTurn();
        page.classList.remove("page-turning");
        void page.offsetWidth;
        page.classList.add("page-turning");
      }
      current = tab;
      mapTab.setAttribute("aria-pressed", String(tab === "map"));
      codexTab.setAttribute("aria-pressed", String(tab === "codex"));
      field.scrollTop = 0;
      page.innerHTML = tab === "map" ? '<p class="journal-kicker">02 / 漫游手记</p><h3>沿溪而行</h3>' + notes :
        '<p class="journal-kicker">02 / 风物图鉴</p><div class="journal-codex"></div>';
      if (tab === "codex") renderCodex(page.querySelector(".journal-codex"));
      else for (const button of page.querySelectorAll("[data-map-target]")) button.onclick = () => {
        const spec = keyboardTargets.find(spec => `${spec.kind}:${spec.id}` === button.dataset.mapTarget);
        if (game.setNavTarget(spec)) {
          redrawMap();
          page.querySelector(".map-target-announcement").textContent = "目标已设定：" + spec.label;
        }
      };
      if (tab === "map") {
        const status = document.createElement("p");
        status.className = "map-target-announcement";
        status.setAttribute("role", "status");
        page.append(status);
      }
      renderAlbum(page);
      paintIcons(page);
    };
    mapTab.onclick = () => turn("map");
    codexTab.onclick = () => turn("codex");
    turn("map");
    appendButton("继续探索", dismiss);
  }
}
function renderAlbum(panel) {
  const pocket = document.createElement("details");
  pocket.className = "album-pocket";
  pocket.innerHTML = '<summary>相纸夹层 <span>' + save.data.album.length + ' / 12</span></summary><div class="album-prints"></div>';
  const prints = pocket.lastElementChild;
  if (!save.data.album.length) prints.textContent = "夹入第一张相纸后，这里就会留下一刻溪谷。";
  for (const entry of save.data.album) {
    const print = document.createElement("figure");
    print.className = "album-print";
    const image = new Image();
    image.src = entry.thumbnail;
    image.alt = entry.landmark + "留影";
    const caption = document.createElement("figcaption");
    caption.textContent = entry.caption;
    const stamp = document.createElement("small");
    stamp.textContent = [entry.landmark, entry.scenery, entry.date].filter(Boolean).join(" · ");
    caption.append(stamp);
    print.append(image, caption);
    prints.append(print);
  }
  pocket.ontoggle = () => { if (pocket.open && pocket.isConnected) game?.audio.paperTurn(); };
  panel.append(pocket);
}
function renderCodex(panel) {
  const records = save.data.codex;
  const count = codex.filter(entry => records[entry.id]).length;
  panel.classList.add("codex-panel");
  panel.innerHTML = '<div class="codex-controls"><strong>已收录 ' + count + ' / ' + codex.length + '</strong></div><ul class="place-list codex-list"></ul>';
  const filter = segmented("筛选图鉴分类", [["", "全部"], ...categories.map(name => [name, name])]);
  panel.firstElementChild.append(filter.element);
  const list = panel.querySelector("ul");
  const update = () => {
    list.replaceChildren();
    for (const item of codex) {
      if (filter.value && filter.value !== item.category) continue;
      const entry = records[item.id];
      const row = document.createElement("li");
      row.dataset.stage = String(Math.min(3, Math.max(0, entry?.stage || 0)));
      row.innerHTML = codexSketch(item.category);
      const copy = document.createElement("div");
      const heading = document.createElement("strong");
      heading.textContent = item.name;
      const description = document.createElement("p");
      const site = sites.find(place => place.id === item.site);
      description.textContent = entry ? item.note : site?.name + " · " + item.condition;
      const stages = document.createElement("div");
      stages.className = "codex-stages";
      ["初见", "静观", "留影"].forEach((label, i) => {
        const mark = document.createElement("span");
        mark.textContent = label;
        mark.classList.toggle("recorded", entry?.stage >= i + 1);
        stages.append(mark);
      });
      copy.append(heading, description, stages);
      row.append(copy);
      const thumbnail = save.data.album.find(photo => photo.entryId === item.id)?.thumbnail || entry?.photoThumb;
      if (isPhotoThumbnail(thumbnail)) {
        const mount = document.createElement("div");
        mount.className = "codex-photo";
        const image = document.createElement("img");
        image.src = thumbnail;
        image.alt = item.name + "留影";
        mount.append(image);
        row.append(mount);
      }
      list.append(row);
    }
  };
  filter.onchange = update;
  update();
}
function polaroid({ image, thumbnail, entryId, captions, ...metadata }) {
  const owner = game;
  owner.pause(true, true);
  openModal("photo", "静景留影", `<article id="polaroid-card"><img alt="此刻的溪谷实景"/><div class="polaroid-imprint"><time></time><span class="polaroid-stamp"></span></div><label for="polaroid-caption">溪谷短句</label><textarea id="polaroid-caption" rows="2" maxlength="${maxCaptionLength}" autocomplete="off"></textarea><button type="button" id="polaroid-reroll">换一句</button></article><div class="polaroid-actions"><button type="button" id="polaroid-clip">夹入手账</button><button type="button" id="polaroid-export">导出高清纪念卡</button><button type="button" id="polaroid-dismiss">收起继续</button></div><p class="polaroid-status" role="status"></p>`);
  const picture = body.querySelector("img"), caption = $("#polaroid-caption");
  const status = body.querySelector(".polaroid-status"), clip = $("#polaroid-clip"), download = $("#polaroid-export");
  const date = body.querySelector("time");
  date.dateTime = date.textContent = metadata.date;
  body.querySelector(".polaroid-stamp").textContent = metadata.landmark + " · " + metadata.scenery;
  download.disabled = true;
  picture.onload = () => { download.disabled = false; };
  picture.onerror = () => { status.textContent = "未能载入这张相纸，请再拍一次。"; };
  picture.src = image;
  let index = 0;
  caption.value = captions[index];
  $("#polaroid-reroll").onclick = () => {
    index = (index + 1) % captions.length;
    caption.value = captions[index];
    if (!clip.disabled) status.textContent = "已换一句，可继续编辑。";
  };
  const photo = () => ({ ...metadata, thumbnail, entryId, caption: caption.value.trim().replace(/\s+/g, " ") });
  clip.disabled = !isPhotoThumbnail(thumbnail);
  clip.onclick = () => {
    if (!save.clipPhoto(photo())) {
      status.textContent = "本机未能保存这张相纸，你仍可导出纪念卡。";
      return;
    }
    owner.audio.paperStamp();
    clip.disabled = true;
    status.textContent = "已夹入手账 · 相纸夹层";
  };
  download.onclick = () => {
    try {
      const card = composePolaroid(picture, photo());
      const link = document.createElement("a");
      link.href = card.toDataURL("image/png");
      link.download = `心屿溪谷_${metadata.date}_${metadata.takenAt}.png`;
      body.append(link);
      link.click();
      link.remove();
    } catch {
      status.textContent = "未能导出，请重试。";
    }
  };
  $("#polaroid-dismiss").onclick = dismiss;
  if (embedded) {
    const draft = document.createElement("button");
    draft.type = "button";
    draft.dataset.diaryDraft = "";
    draft.textContent = "带回主站写进日记草稿";
    body.querySelector(".polaroid-actions").append(draft);
    draft.onclick = async () => {
      const text = caption.value.trim();
      if (!text) {
        status.textContent = "先留一句话，就能带回日记。";
        caption.focus();
        return;
      }
      draft.disabled = true;
      status.textContent = "正在打开主站日记草稿…";
      const result = await requestHost("save-diary-quote", { text, landmark: metadata.landmark, date: metadata.date });
      if (result.ok && result.mode === "draft") {
        send("diary-draft-ready", { requestId: result.requestId });
        return;
      }
      if (!draft.isConnected || disposed) return;
      draft.disabled = false;
      status.textContent = "日记草稿暂时打不开，留影还在，可以再试一次。";
    };
  }
}
function appendButton(label, fn) {
  const row = document.createElement("div");
  row.className = "menu-buttons map-continue";
  const button = document.createElement("button");
  button.className = "primary";
  button.textContent = label;
  button.onclick = fn;
  row.append(button);
  body.append(row);
  return button;
}
const volumeSettings = '<div class="setting volume-setting"><label for="volume">世界音量 <b id="level"></b></label><input id="volume" type="range" min="0" max="100"></div><div class="setting"><span>静音</span><button type="button" id="mute-toggle"></button></div><div class="setting"><span>漫游配乐</span><button type="button" id="bgm-toggle"></button></div>';
function bindVolume() {
  const vol = $("#volume");
  vol.value = Math.round(sound.volume * 100);
  const bgmBtn = $("#bgm-toggle");
  function sync() {
    $("#level").textContent = vol.value + "%";
    vol.style.setProperty("--volume-fill", vol.value + "%");
    $("#mute-toggle").textContent = sound.muted
      ? "已静音 · 开启声音"
      : "声音开启 · 静音";
    $("#mute-toggle").setAttribute("aria-pressed", String(sound.muted));
    if (bgmBtn) {
      bgmBtn.disabled = !musicAssetsAvailable;
      bgmBtn.textContent = musicAssetsAvailable
        ? prefs.bgm ? "已开启 · 关闭配乐" : "已关闭 · 开启配乐"
        : "未配置录制配乐";
      bgmBtn.setAttribute("aria-pressed", String(musicAssetsAvailable && prefs.bgm));
    }
    $("[data-sound] i").innerHTML = icon(sound.muted ? "mute" : "sound");
    sound.apply();
    game?.music.setEnabled(prefs.bgm);
    game?.music.syncVolume();
  }
  sync();
  vol.oninput = () => {
    sound.volume = vol.value / 100;
    sync();
  };
  $("#mute-toggle").onclick = () => {
    sound.muted = !sound.muted;
    sync();
  };
  if (musicAssetsAvailable && bgmBtn) {
    bgmBtn.onclick = () => {
      prefs.bgm = !prefs.bgm;
      savePrefs();
      sync();
    };
  }
}
function showControls() {
  if (game) game.pause(true, true);
  const sliders = [
    ["lookSensitivity", "视角灵敏度", 0.4, 2.4, 0.1, v => `${Number(v).toFixed(1)}×`],
    ["buttonSize", "加速 / 跳跃按键大小", 56, 104, 2, v => `${Math.round(v)} px`],
    ["buttonRight", "按键距右边缘", 12, 140, 2, v => `${Math.round(v)} px`],
    ["buttonBottom", "按键距底边缘", 16, 180, 2, v => `${Math.round(v)} px`],
    ["stickLeft", "左摇杆距左边缘", 56, 160, 2, v => `${Math.round(v)} px`],
    ["stickBottom", "左摇杆距底边缘", 68, 180, 2, v => `${Math.round(v)} px`],
  ];
  const html = '<div class="control-sliders">' + sliders.map(([key, label, min, max, step, fmt]) =>
    `<label class="control-slider"><span class="control-slider-head"><span>${label}</span><strong data-val="${key}">${fmt(prefs[key])}</strong></span><input type="range" data-ctrl="${key}" min="${min}" max="${max}" step="${step}" value="${prefs[key]}" /></label>`
  ).join("") + '</div><p class="muted-copy">灵敏度同时作用于键鼠与触屏环顾；按键大小与位置调节后立即生效并自动保存。</p><div class="menu-buttons"><button type="button" id="reset-controls">恢复默认操控</button></div>';
  openModal("controls", "操控与按键", html);
  const formatters = Object.fromEntries(sliders.map(([key, , , , , fmt]) => [key, fmt]));
  body.querySelectorAll("[data-ctrl]").forEach(input => {
    input.oninput = () => {
      const key = input.dataset.ctrl;
      prefs[key] = Number(input.value);
      const val = body.querySelector(`[data-val="${key}"]`);
      if (val) val.textContent = formatters[key](prefs[key]);
      applyControlPrefs();
      savePrefs();
    };
  });
  $("#reset-controls").onclick = () => {
    Object.assign(prefs, defaultControlPrefs);
    applyControlPrefs();
    savePrefs();
    showControls();
  };
  if (game) appendButton("返回暂停菜单", pause);
}
function showAudio() {
  if (game) game.pause(true, true);
  openModal("sound", "世界声音", volumeSettings + '<p class="muted-copy">调节溪水、林风、鸟鸣和脚步声。</p>');
  bindVolume();
  if (game) appendButton("返回暂停菜单", pause);
}
function pause(message = "", { keepAudio = true } = {}) {
  if (!game || disposed) return;
  game.pause(true, keepAudio);
  const moodButtons = [
    ["morning", "晨雾"],
    ["day", "晴日"],
    ["dusk", "暮色"],
    ["twilight", "蓝调"],
  ].map(([id, label]) =>
    `<button type="button" data-mood="${id}" aria-pressed="${prefs.atmosphere === id}">${label}</button>`
  ).join("");
  const qualityButtons = [
    ["auto", "自动"],
    ["high", "高画质"],
    ["balanced", "均衡"],
    ["performance", "流畅"],
  ].map(([id, label]) =>
    `<button type="button" data-quality="${id}" aria-pressed="${prefs.quality === id}">${label}</button>`
  ).join("");
  const seasonButtons = Object.entries(seasonLabels).map(([id, label]) =>
    `<button type="button" data-season="${id}" aria-pressed="${save.data.season === id}">${label}</button>`).join("");
  openModal(
    "pause",
    "探索已暂停",
    '<div class="menu-buttons"><button class="primary" id="resume">继续探索</button><button id="reset">回到林间空地</button><button id="in-controls">操控与按键</button><button id="in-sound">世界声音</button><button id="leave">' + (embedded ? '返回心屿' : '退出世界') + '</button></div>' +
    '<div class="pause-section"><div class="pause-head"><span>天色氛围</span><button type="button" class="pause-toggle" id="auto-cycle" aria-pressed="' + prefs.autoCycle + '">自然流转</button></div><div class="pause-pills">' + moodButtons + '</div></div>' +
    '<div class="pause-section"><div class="pause-head"><span>画面与性能</span></div><div class="pause-pills">' + qualityButtons + '</div></div>' +
    '<div class="pause-section"><div class="pause-head"><span>溪谷四季</span></div><div class="pause-pills season-pills">' + seasonButtons + '</div></div>' +
    '<div class="pause-section"><div class="pause-head"><span>溪谷天气</span><button id="weather-sync" type="button" class="pause-toggle">同步主站心情天气</button></div><div class="pause-pills weather-pills">' +
    Object.entries(weatherLabels).map(([id, label]) => '<button type="button" data-weather="' + id + '">' + label + '</button>').join("") +
    '</div><p id="weather-cd-hint" class="small" style="margin:6px 0 0;opacity:.78"></p></div><div class="pause-section">' + volumeSettings + '</div><div class="menu-buttons map-continue"><button id="reset-valley" type="button">重置溪谷记录</button></div>',
  );
  const focusSection = document.createElement("div");
  focusSection.className = "pause-section";
  focusSection.innerHTML = '<div class="pause-head"><span>桌边陪伴</span></div><div class="pause-pills"><button type="button" data-focus="campfire">篝火伴读</button><button type="button" data-focus="lakeside">溪畔专注</button></div>';
  body.firstElementChild.after(focusSection);
  const socialSection = document.createElement("div");
  socialSection.className = "pause-section";
  focusSection.after(socialSection);
  game.social?.settings(socialSection);
  for (const button of focusSection.querySelectorAll("[data-focus]")) button.onclick = () => focusMenu(button.dataset.focus);
  bindVolume();
  if (typeof message === "string" && message) {
    const p = document.createElement("p");
    p.className = "muted-copy pause-reason";
    p.textContent = message;
    body.prepend(p);
  }
  body.querySelectorAll("[data-mood]").forEach((btn) => {
    btn.onclick = () => {
      prefs.atmosphere = btn.dataset.mood;
      savePrefs();
      game.setAtmosphere(prefs.atmosphere, true);
      body.querySelectorAll("[data-mood]").forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.mood === prefs.atmosphere)),
      );
    };
  });
  for (const button of body.querySelectorAll("[data-season]")) button.onclick = () => {
    game.setSeason(button.dataset.season);
    for (const option of body.querySelectorAll("[data-season]")) {
      option.setAttribute("aria-pressed", String(option === button));
    }
  };
  const autoBtn = $("#auto-cycle");
  autoBtn.onclick = () => {
    prefs.autoCycle = !prefs.autoCycle;
    savePrefs();
    game.setAutoCycle(prefs.autoCycle);
    autoBtn.setAttribute("aria-pressed", String(prefs.autoCycle));
  };
  body.querySelectorAll("[data-quality]").forEach((btn) => {
    btn.onclick = () => {
      prefs.quality = btn.dataset.quality;
      savePrefs();
      game.setQuality(prefs.quality);
      body.querySelectorAll("[data-quality]").forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.quality === prefs.quality)),
      );
    };
  });
  updateWeatherControls();
  $("#weather-sync").onclick = () => {
    save.data.weather.syncWithHost = !save.data.weather.syncWithHost;
    if (save.data.weather.syncWithHost && hostWeather) applyWeather(hostWeather);
    save.schedule();
    updateWeatherControls();
  };
  body.querySelectorAll("[data-weather]").forEach(button => {
    button.onclick = () => applyWeather(button.dataset.weather);
  });
  $("#reset-valley").onclick = confirmReset;
  $("#resume").onclick = () => {
    hideModal();
    game.resume();
    if (retreatParam === "lakeside" || retreatParam === "campfire") {
      game.startRetreat(retreatParam);
    }
  };
  $("#reset").onclick = () => {
    game.reset();
    hideModal();
    game.resume();
    if (retreatParam === "lakeside" || retreatParam === "campfire") {
      game.startRetreat(retreatParam);
    }
  };
  $("#in-controls").onclick = showControls;
  $("#in-sound").onclick = showAudio;
  $("#leave").onclick = leave;
  appendButton("找真人帮助", () => {
    if (embedded) return send("open-help");
    openModal("help", "找真人帮助", "<p>可以联系一位信任的人，说说此刻发生了什么，或请对方陪你一会儿。也可以联系学校心理中心、社区心理服务或医疗机构。</p><p>如果你或身边的人眼下有危险，请立即联系当地急救服务。</p>");
    appendButton("返回暂停菜单", pause);
  });
}
function confirmReset() {
  openModal("reset-save", "重置溪谷记录", '<p>要清空当前账号的地标、图鉴、仪式次数和乐器天气偏好吗？</p><div class="menu-buttons"><button id="confirm-reset" type="button">确认重置</button><button id="cancel-reset" type="button">保留记录</button></div>');
  $("#cancel-reset").onclick = () => pause();
  $("#confirm-reset").onclick = () => {
    if (!save.reset()) return pause("浏览器暂时无法清空溪谷记录。");
    game.restoreProgress();
    pause("当前账号的溪谷记录已重置。");
  };
}
function updateWeatherControls() {
  if (modal !== "pause") return;
  $("#weather-sync").setAttribute("aria-pressed", String(save.data.weather.syncWithHost));
  body.querySelectorAll("[data-weather]").forEach(button =>
    button.setAttribute("aria-pressed", String(button.dataset.weather === save.data.weather.current)));
  const hint = $("#weather-cd-hint");
  if (hint && game) {
    const cd = game.weatherCooldownRemainingMs?.() ?? 0;
    hint.textContent = cd > 0
      ? `房间人数超过 3 人，请等待 ${Math.ceil(cd / 1000)} 秒后再切换天气`
      : "天气会随时间自然流转，同房间旅人共享当前天气";
  }
}
function applyWeather(id) {
  if (game) {
    const res = game.setWeather(id);
    if (res && !res.ok && res.reason === "cooldown" && modal === "pause") {
      const hint = $("#weather-cd-hint");
      if (hint) hint.textContent = `房间人数超过 3 人，请等待 ${Math.max(1, Math.ceil((res.remainingMs || 0) / 1000))} 秒后再切换天气`;
    }
  } else if (save.data.weather.current !== id) {
    save.data.weather.current = id;
    save.schedule();
  }
  updateWeatherControls();
}
function switchAccount(id) {
  const next = typeof id === "string" && id.trim() ? id.trim() : "guest";
  if (next === save.data.accountId) return false;
  const wasRunning = game?.running;
  if (game?.running) { game.savePosition(true); game.pause(false); }
  const wasPaper = ["paper", "lantern", "bottle", "camp", "stars", "breathing", "sky-lantern", "photo", "focus-setup", "focus-complete", "conch"].includes(modal);
  if (wasPaper) hideModal();
  save.setAccount(next);
  save.featuredCard = null;
  save.featuredCardId = "";
  catches = {};
  canSave = true;
  readBag();
  if (game) {
    save.visit();
    if (save.data.navTarget) game.setNavTarget(null);
    game.restoreProgress();
    if (wasRunning || wasPaper) game.resume(false);
    else if (modal === "map") map();
    else if (modal === "bag") backpack();
    else if (modal) pause();
  }
  return true;
}
function paperBoat() {
  if (game.scene.getAtmosphere().id === "twilight") return lantern();
  foldBoat();
}
function foldBoat() {
  const owner = game;
  owner.pause(true, true);
  openModal("paper", "折一只纸船", "");
  paperSession = new AbortController();
  openPaperBoat(body, sent => {
    hideModal();
    owner.resume(true);
    if (sent) owner.sendBoat(sent === "petal");
  }, paperSession.signal, save.data.inventory.crafted.includes("petal-boat"), carryNote);
}
function lantern(tab = "local") {
  game.pause(true, true);
  openModal("lantern", "放一只河灯", '<div class="tab-switch valley-tabs"><button type="button" data-local>给明天的自己</button><button type="button" data-wall>匿名暖心河灯</button></div><form class="paper-ritual"></form>');
  const local = body.querySelector("[data-local]"), wall = body.querySelector("[data-wall]");
  local.setAttribute("aria-pressed", String(tab === "local"));
  wall.setAttribute("aria-pressed", String(tab === "wall"));
  local.onclick = () => lantern();
  wall.onclick = () => lantern("wall");
  const form = body.querySelector("form");
  let input, keepMode;
  const selections = [];
  if (tab === "local") {
    form.innerHTML = '<label for="lantern-text">写一句留在本机的话</label><textarea id="lantern-text" rows="2" maxlength="60" autocomplete="off" required></textarea>';
    input = form.querySelector("textarea");
    keepMode = segmented("放流方式", [
      ["float", "顺溪放流"],
      ["keep-camp", "留在营地给下次的自己"],
      ["keep-lake", "留在月湖亭给下次的自己"],
    ]);
    offerCarryNote(input, carryNote);
    form.append(keepMode.element);
    const box = document.createElement("div");
    box.className = "camp-layout";
    for (const [index, entry] of save.data.rituals.lanternBox.entries()) {
      const row = document.createElement("div");
      row.className = "camp-row";
      const text = document.createElement("span");
      text.textContent = entry.text;
      const remove = document.createElement("button");
      remove.textContent = "删除";
      remove.onclick = () => { removeLantern(save, entry.at); lantern(); };
      row.append(text, remove);
      box.append(row);
    }
    body.append(box);
  } else if (!embedded) {
    const note = document.createElement("p");
    note.className = "muted-copy";
    note.textContent = "当前为离线或独立预览模式，暖心墙发布需从心屿主站进入。你可以先放一只「给明天的自己」的本地河灯。";
    form.append(note);
  } else if (!wallGroups) {
    const statusLine = document.createElement("p");
    statusLine.className = "muted-copy";
    statusLine.setAttribute("role", "status");
    statusLine.textContent = "正在读取暖心墙短语…";
    form.append(statusLine);
    requestHost("wall-vocab-request").then((res) => {
      if (modal !== "lantern" || disposed) return;
      if (Object.hasOwn(res || {}, "signedIn")) hostSignedIn = Boolean(res.signedIn);
      if (res?.ok && Array.isArray(res.groups) && res.groups.length === 4) {
        wallGroups = res.groups;
        lantern("wall");
      } else {
        statusLine.textContent = "暖心墙短语暂时读不到，请检查网络后重试。";
        const retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.textContent = "重试读取";
        retryBtn.onclick = () => lantern("wall");
        form.append(retryBtn);
      }
    });
  } else {
    const field = document.createElement("div");
    field.className = "camp-layout";
    const preview = document.createElement("blockquote");
    preview.className = "muted-copy";
    const updatePreview = () => {
      preview.textContent = formatWallSentence(wallGroups, selections.map(s => Number(s.value)));
    };
    wallGroups.forEach((group, i) => {
      const options = group.options.map((text, pos) => [String(pos + 1), text]);
      const picker = popoverPicker(group.label || ("短语 " + (i + 1)), options);
      picker.element.addEventListener("change", updatePreview);
      picker.element.addEventListener("click", () => queueMicrotask(updatePreview));
      selections.push(picker);
      field.append(picker.element);
    });
    updatePreview();
    form.append(field, preview);
  }
  let style;
  if (save.data.inventory.crafted.includes("star-lantern")) {
    style = segmented("河灯样式", [["plain", "素色河灯"], ["star", "暖金星夜河灯"]]);
    form.append(style.element);
  }
  const statusCopy = document.createElement("p");
  statusCopy.className = "muted-copy";
  statusCopy.setAttribute("role", "status");
  form.append(statusCopy);
  const light = document.createElement("button");
  light.type = "submit";
  light.className = "primary";
  if (tab === "wall" && !embedded) {
    light.textContent = "需从主站进入发布";
    light.disabled = true;
  } else if (tab === "wall" && !wallGroups) {
    light.textContent = "等待短语加载…";
    light.disabled = true;
  } else if (tab === "wall" && !hostSignedIn) {
    light.textContent = "登录后匿名发布";
    statusCopy.textContent = "登录后即可将这句河灯匿名送到主站暖心墙。";
  } else {
    light.textContent = tab === "wall" ? "点亮放流并送到暖心墙" : "点亮放流";
  }
  form.append(light);
  let submitting = false;
  form.onsubmit = async event => {
    event.preventDefault();
    if (submitting || light.disabled) return;
    if (tab === "local") {
      const mode = keepMode?.value || "float";
      if (mode === "keep-camp" || mode === "keep-lake") {
        const spot = mode === "keep-lake" ? "lake" : "camp";
        const kept = keepLanternForNextVisit(save, { text: input.value, spot, star: style?.value === "star" });
        if (!kept) return;
        dismiss();
        game.showDiscovery(
          "已为下次的自己留下一盏灯",
          `这盏灯会亮在${keptLanternSpots[spot].label}，等你下次回来再看。`
        );
        return;
      }
      if (!storeLantern(save, input.value)) return;
      dismiss();
      game.sendLantern(style?.value === "star");
      return;
    }
    if (!hostSignedIn) {
      send("wall-login");
      return;
    }
    const parts = selections.map(s => Number(s.value));
    if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 1 || n > 10)) {
      statusCopy.textContent = "请先选齐四组短语。";
      return;
    }
    submitting = true;
    light.disabled = true;
    light.textContent = "正在送到暖心墙…";
    statusCopy.textContent = "";
    const res = await requestHost("send-lantern-wall", { parts });
    submitting = false;
    if (disposed || modal !== "lantern") return;
    if (res?.ok) {
      dismiss();
      game.sendLantern(style?.value === "star");
      game.showDiscovery(
        res.created ? "已匿名送到暖心墙" : "这句话已在暖心墙上",
        "河灯已顺着溪水漂远。"
      );
      return;
    }
    light.disabled = false;
    if (res?.error === "login_required" || res?.error === "account_changed") {
      hostSignedIn = false;
      light.textContent = "登录后匿名发布";
      statusCopy.textContent = "登录状态已变化，请重新登录后再发布。";
    } else if (res?.error === "unavailable") {
      light.textContent = "点亮放流并送到暖心墙";
      statusCopy.textContent = "这组短语已下架，请换一组再试。";
    } else {
      light.textContent = "点亮放流并送到暖心墙";
      statusCopy.textContent = "暖心墙暂时没送达，短语已保留，可以再试一次。";
    }
  };
  appendButton("折一只纸船", foldBoat);
  appendButton("继续探索", dismiss);
}
function openKeptLantern(entry) {
  if (!entry) return;
  game.pause(true, true);
  const spotLabel = keptLanternSpots[entry.spot]?.label || "溪谷灯畔";
  const dateText = entry.at ? new Date(entry.at).toLocaleDateString("zh-CN") : "";
  openModal("kept-lantern", "留给自己的灯", `<p class="muted-copy">${spotLabel}${dateText ? " · " + dateText : ""}</p>`);
  const quote = document.createElement("blockquote");
  quote.textContent = entry.text;
  body.append(quote);
  appendButton("继续留在这里", dismiss);
  appendButton("轻轻收起", () => {
    removeKeptLantern(save, entry.id, { archiveToBox: true });
    dismiss();
    game.showDiscovery("灯已轻轻收起", "这句话已收进本地河灯盒。");
  });
}
async function openStrangerLantern() {
  const owner = game;
  const lantern = owner.scene.lanternBottle;
  const message = lantern.stranger.read(() => requestHost("stranger-lantern-request", {}, 2500));
  if (!message) return;
  owner.pause(true, true);
  openModal("stranger-lantern", "陌生人的灯", '<p class="muted-copy" role="status">听一听，溪水带来了什么…</p>');
  const label = body.firstElementChild;
  const result = await message;
  if (!label.isConnected || game !== owner || disposed) return;
  const fromWall = result.ok && result.source === "wall" && typeof result.text === "string" && Boolean(result.text.trim());
  label.textContent = fromWall ? "有人曾在这里停留" : "溪谷留语";
  const quote = document.createElement("blockquote");
  quote.textContent = fromWall ? result.text : "风慢下来的地方，也留着一小会儿给你。";
  body.append(quote);
  function finish(respond) {
    if (!lantern.finishStranger(owner.time, respond)) return;
    dismiss();
    if (respond) {
      owner.audio.touch("chime");
      owner.scene.pulse(strangerLanternSpot.x, strangerLanternSpot.z, .55);
      owner.showDiscovery("风铃替你回了一声", "");
    }
  }
  appendButton("轻敲风铃回一声", () => finish(true));
  appendButton("目送它漂远", () => finish(false)).classList.remove("primary");
}

function bottle() {
  const quote = readBottle(save);
  if (!quote) return;
  game.pause(true, true);
  game.scene.render(game.time, 0);
  openModal("bottle", "每日漂流瓶", "");
  const message = document.createElement("blockquote");
  message.textContent = quote;
  body.append(message);
  appendButton("记在心里", dismiss);
  appendButton("放回溪水", () => {
    game.scene.ripple(riverX(game.z), game.z, null, null, { skipStone: false });
    dismiss();
  });
}
function stars() {
  game.pause(true, true);
  openModal("stars", "仰望连星", "");
  openConstellations(body, save);
  appendButton("回到观景石", dismiss);
}

function skyLantern() {
  const owner = game;
  owner.pause(true, true);
  openModal("sky-lantern", "放一盏天灯", '<form class="paper-ritual"><label for="sky-lantern-text">留白，或写一句给自己</label><textarea id="sky-lantern-text" rows="2" maxlength="60" autocomplete="off"></textarea><p class="muted-copy">这句话会随灯放走，仅在打开这张纸时可见。</p><button type="submit" class="primary">点亮放飞</button></form>');
  const form = body.querySelector("form");
  const textarea = form.querySelector("textarea");
  textarea.addEventListener("keydown", event => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  form.onsubmit = event => {
    event.preventDefault();
    const button = form.querySelector("button");
    if (owner !== game || button.disabled) return;
    button.disabled = true;
    button.textContent = "正在折灯…";
    textarea.readOnly = true;
    let done = false;
    let fallbackTimer = 0;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(fallbackTimer);
      if (owner !== game || modal !== "sky-lantern") return;
      dismiss();
      owner.sendSkyLantern();
    };
    const duration = owner.reduceMotion?.matches ? 0 : 500;
    if (duration === 0 || typeof form.animate !== "function") {
      finish();
      return;
    }
    fallbackTimer = window.setTimeout(finish, duration + 120);
    try {
      const animation = form.animate([
        { transform: "scale(1)", opacity: 1 },
        { transform: "scale(.94)", opacity: .55, offset: .55 },
        { transform: "scale(.98)", opacity: .9 }
      ], { duration, easing: "ease-in-out" });
      void animation.finished.then(finish, finish);
    } catch {
      finish();
    }
  };
  appendButton("继续探索", dismiss);
}

async function enter() {
  if (disposed || game) return;
  const startedAt = performance.now();
  promoteVisitMemory(save);
  hideModal();
  home.hidden = true;
  gameScreen.hidden = false;
  try {
    save.visit();
    game = new ValleyGame($("#view"), sound, pause, map, addCatch, {
      save,
      onPaperBoat: paperBoat,
      onKeptLantern: openKeptLantern,
      onPhoto: polaroid,
      onSkyLantern: skyLantern,
      onCamp: camp,
      onCardStand: () => game.openCardStand(),
      onWindCard: windCard,
      onChatWithCard: embedded ? card => send("open-chat-with-card", { cardId: card.id, title: card.name }) : undefined,
      getCarryNote: () => carryNote,
      onStrangerLantern: openStrangerLantern,
      onEaselFeatured: cardId => send("easel-featured", { cardId }),
      onStars: stars,
      onBottle: bottle,
      onBreathing: breathing,
      onFocus: focusMenu,
      onFocusComplete: focusComplete,
      onConch: conch,
      onUnlockSound: (id, label) => send("unlock-sound", { id, label }),
      atmosphere: prefs.atmosphere,
      autoCycle: prefs.autoCycle,
      quality: prefs.quality,
      shadowDepthWarmup: new URLSearchParams(location.search).get("shadowDepthWarmup") === "1",
      bgm: prefs.bgm,
      lookSensitivity: prefs.lookSensitivity,
      onMoodChange: (state) => {
        prefs.atmosphere = state.id;
        savePrefs();
      },
      onWeatherChange: () => {
        updateWeatherControls();
      },
    });
    game.resizeMinimap();
    if (game.scene.shadowDepthWarmup.enabled) {
      const loadingGame = game;
      await game.scene.shadowDepthWarmup.beforeFirstFrame();
      if (game !== loadingGame || loadingGame.disposed) return;
      game.scene.render(game.time, 0, 0);
    }
    const isRetreat = retreatParam === "lakeside" || retreatParam === "campfire";
    game.resume(!isRetreat, isRetreat ? () => game.startRetreat(retreatParam) : undefined);
    const stage1Ms = game.stage1Ms = performance.now() - startedAt;
    window.dispatchEvent(new CustomEvent("xinyu-valley-first-frame", { detail: { stage1Ms } }));
  } catch (e) {
    game?.dispose();
    game = null;
    $("#view").replaceChildren();
    gameScreen.hidden = true;
    home.hidden = false;
    openModal(
      "error",
      "暂时无法进入溪谷",
      '<p class="muted-copy">当前浏览器未能启动 3D 场景。请开启硬件加速，或使用支持 WebGL 2 的浏览器。</p>',
    );
    appendButton(embedded ? "返回心屿" : "返回入口", leave);
    console.error(e);
  }
}
function leave() {
  cinemaFilterBar.hide();
  carryNote = "";
  hideModal();
  game?.dispose();
  game = null;
  gameScreen.hidden = true;
  home.hidden = false;
  send("exit");
  requestAnimationFrame(() => {
    drawMap(mini);
    $("#enter").focus({ preventScroll: true });
  });
}
listen($("#enter"), "click", enter);
window.__VALLEY_FIRST_FRAME_EVENT__ = true;
listen(window, "pagehide", () => {
  paperSession?.abort();
  if (modal === "paper" || modal === "sky-lantern") hideModal();
  if (game?.running) game.savePosition(true);
  else save.flush();
});
listen($("#music-button"), "click", () => {
  if (game?.running && !game.cardPicker.active) game.instrument.setActive(!game.instrument.active);
});
for (const type of ["keydown", "keyup"]) {
  window.addEventListener(type, event => {
    if (!game?.running || game.cardPicker.active || game.companionFocus.session || !game.instrument.key(event, type === "keydown")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture: true, signal: lifetime.signal });
}
const touchCinema = matchMedia("(pointer: coarse)").matches;
const cinemaFilterBar = createCinemaFilterBar({
  initialPresetId: touchCinema ? null : DEFAULT_CINEMA_PRESET,
  showOriginal: touchCinema,
  mountParent: gameScreen,
  onSelectPreset: (id) => {
    game?.setCinemaPreset(id);
  },
  onCapture: () => {
    cinemaFilterBar.hide();
    game?.capturePhoto();
  },
});
function toggleCinemaFilterBar() {
  if (!game?.running || game.cardPicker.active || game.companionFocus.session || game.instrument.active) return;
  const bar = document.getElementById("cinema-filter-bar");
  const opening = !bar || bar.style.display === "none";
  if (opening && document.pointerLockElement) document.exitPointerLock?.();
  cinemaFilterBar.toggle();
}
listen($("#pause"), "click", () => { cinemaFilterBar.hide(); pause(); });
listen($("#mood-button"), "click", () => game?.cycleAtmosphere());
listen($("#photo-button"), "click", () => toggleCinemaFilterBar());
listen($("#bag-button"), "click", () => { cinemaFilterBar.hide(); backpack(); });
listen(window, "keydown", e => { if (game?.running && !game.cardPicker.active && !game.companionFocus.session && !game.instrument.active && !e.target?.closest?.("input, textarea, [contenteditable]") && e.code === "KeyH" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) { e.preventDefault(); toggleCinemaFilterBar(); } });
listen(window, "keydown", e => { if (game?.running && !game.cardPicker.active && !game.companionFocus.session && !game.instrument.active && !e.target?.closest?.("input, textarea, [contenteditable]") && e.code === "KeyB" && !e.ctrlKey && !e.metaKey && !e.repeat) { e.preventDefault(); cinemaFilterBar.hide(); backpack(); } });
listen($("#game-map"), "click", () => map());
listen($("#expand-map"), "click", () => map());
listen($("#map-picture"), "click", () => map());
listen($("[data-sound]"), "click", showAudio);
document.querySelectorAll("[data-nav]").forEach((b) =>
  listen(b, "click", () => {
    const dest = b.dataset.nav;
    if (dest === "map") {
      map();
      return;
    }
    if (dest === "guide") {
      openModal(
        "guide",
        "操作指南",
        '<div class="tab-switch" style="width:max-content;margin-bottom:12px"><button id="modal-pc">电脑</button><button id="modal-touch">手机</button></div><div id="modal-list"></div><p class="guide-note">靠近环境物件可互动。驻足看一会儿附近的生物，可以记下这一眼。</p>',
      );
      function update(d) {
        controls(d);
        $("#modal-list").innerHTML = $("#controls-list").innerHTML;
        $("#modal-pc").setAttribute("aria-pressed", String(d === "pc"));
        $("#modal-touch").setAttribute("aria-pressed", String(d === "mobile"));
      }
      update(device);
      $("#modal-pc").onclick = () => update("pc");
      $("#modal-touch").onclick = () => update("mobile");
      return;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }),
);
if (embedded) {
  const exit = document.createElement("button");
  exit.className = "embed-exit";
  exit.textContent = "返回心屿";
  exit.onclick = leave;
  $(".header-actions").append(exit);
}
listen(window, "message", (e) => {
  const d = e.data;
  if (
    !embedded ||
    e.source !== parent ||
    e.origin !== origin ||
    origin === "null" ||
    !d ||
    d.source !== "xinyu-host" ||
    d.version !== 1
  )
    return;
  if (d.type === "context-sync") {
    const context = d.context ?? d.payload ?? d;
    if (!context || typeof context !== "object") return;
    if (Object.hasOwn(context, "accountId")) {
      if (switchAccount(context.accountId)) hostWeather = null;
    }
    if (Object.hasOwn(context, "carryNote")) {
      carryNote = typeof context.carryNote === "string" ? [...context.carryNote.trim()].slice(0, 60).join("") : "";
    }
    if (Object.hasOwn(context, "signedIn")) hostSignedIn = Boolean(context.signedIn);
    if (Array.isArray(context.warmQuotes)) save.warmQuotes = context.warmQuotes.filter(quote => typeof quote === "string" && quote.trim()).slice(0, 40).map(quote => quote.slice(0, 120));
    save.featuredCardId = typeof context.featuredCardId === "string" ? context.featuredCardId.slice(0, 120) : "";
    save.featuredCard = normalizeFeaturedCard(context.featuredCard, location.href);
    if (Object.hasOwn(context, "ownedCardIds")) save.ownedCardIds = cleanOwnedCardIds(context.ownedCardIds);
    if (save.mergeCloud(context.cloudSave)) {
      game?.refreshCloudProgress();
      save.flush();
    }
    if (game && !game.running) game.renderPreview();
    game?.cardPicker.refresh();
    if (Object.hasOwn(context, "moodWeather")) hostWeather = normalizeWeather(context.moodWeather);
    if (save.data.weather.syncWithHost && hostWeather) applyWeather(hostWeather);
    return;
  }
  if (["wall-vocab-result", "send-lantern-wall-result", "save-diary-quote-result", "stranger-lantern-result"].includes(d.type)) {
    settleHostRequest(d.payload);
    return;
  }
  if (d.type === "unlock-sound-result") return;
  if (
    game && modal !== "pause" &&
    (d.type === "pause" || (d.type === "resume" && !game.running))
  ) pause();
  else if (d.type === "dispose") {
    disposed = true;
    carryNote = "";
    for (const entry of pendingHostRequests.values()) {
      clearTimeout(entry.timer);
      entry.resolve({ ok: false, error: "disposed" });
    }
    pendingHostRequests.clear();
    save.flush();
    hideModal();
    game?.dispose();
    game = null;
    mapObserver.disconnect();
    lifetime.abort();
    gameScreen.hidden = true;
    home.hidden = true;
  }
});
send("ready");
