import { mushroomIds } from "./valley-ritual-points.js";
import { seasonLabels } from "./seasons.js";
import { instrumentNames } from "./instrument.js";
import { normalizeMapLayers, normalizeNavTarget } from "./map-targets.js";
import { localDay } from "./valley-date.js";
import { discoverySites } from "./terrain.js";
import { entryById } from "./codex.js";
import { cleanConchNotes } from "./sound-conch.js";
import { materials, recipes } from "./forage-camp.js";
import { sheets } from "./sheets.js";
export { localDay } from "./valley-date.js";

const prefix = "xinyu.valley.save.v1.";
export const albumLimit = 12;
export const isPhotoThumbnail = value => typeof value === "string" && value.length <= 180000 &&
  /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);

function cleanAlbum(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(entry => isPhotoThumbnail(entry?.thumbnail) && Number.isFinite(entry.takenAt))
    .map(({ thumbnail, landmark, scenery, date, caption, takenAt, entryId }) => ({
      thumbnail, takenAt,
      landmark: typeof landmark === "string" ? landmark.slice(0, 40) : "",
      scenery: typeof scenery === "string" ? scenery.slice(0, 40) : "",
      date: typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "",
      caption: typeof caption === "string" ? caption.slice(0, 60) : "",
      entryId: typeof entryId === "string" ? entryId.slice(0, 64) : "",
    })).sort((left, right) => right.takenAt - left.takenAt).slice(0, albumLimit);
}
const defaults = accountId => ({
  version: 1, accountId, updatedAt: 0,
  stats: { visitDays: 1, lastVisitDate: localDay(), bestSkipCount: 0, paperBoatsSent: 0, constellations: [], chimeSongs: 0, fireflyGuides: 0, focusSessions: 0, roastedPinecones: 0 },
  zone: "valley", season: "auto",
  zoneProgress: { litMushrooms: [], skyLanternsSent: 0 },
  lastPos: null, discoveredSites: ["glade"], codex: {}, album: [], conchNotes: [],
  mapLayers: normalizeMapLayers(), navTarget: null,
  inventory: { materials: {}, crafted: [], unlockedSounds: [], dailyForageDate: "", pickedIds: [] },
  camp: { campfire: "unlit", seat: "stump", hanging: "none", feeder: "none", easelCardId: "" },
  quests: {}, welcomeGuide: true, goalCollapsed: false,
  affinity: { turtle: 0, fox: 0, otter: 0 },
  memory: { lastVisitMoment: null, currentMoment: null },
  rituals: { lanternsSent: 0, lanternBox: [], deletedLanternAts: [], keptLanterns: [], deletedKeptLanternIds: [], bottlesRead: 0, dailyBottleDate: "", bottlePicked: false },
  music: { equipped: "kalimba", unlockedInstruments: ["kalimba", "flute"], unlockedSheets: ["dusk", "breeze", "star", "lullaby"], pentatonicAssist: false, keymap: "yhn", transpose: 0 },
  weather: { syncWithHost: false, current: "sunny" }
});

const count = (value, fallback = 0) => Number.isSafeInteger(value) && value >= 0 ? value : fallback;
const day = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
const array = value => Array.isArray(value) ? value : [];
const union = (left, right, allowed) => [...new Set([...array(left), ...array(right)].filter(value =>
  typeof value === "string" && (allowed ? allowed.includes(value) : /^[\w-]{1,80}$/.test(value))))];
const distinctLatest = (entries, key, limit) => [...new Map(entries.map(entry => [key(entry), entry])).values()]
  .sort((left, right) => key(right) - key(left)).slice(0, limit);
const validMomentKinds = new Set(["bridge-listen", "rain-visit", "lake-watch"]);
const cleanMoment = value => value && typeof value === "object" && validMomentKinds.has(value.kind) && count(value.at)
  ? { kind: value.kind, at: count(value.at) } : null;
const cleanKeptLanterns = (value, deletedSet = new Set()) => distinctLatest(
  array(value)
    .filter(entry => typeof entry?.id === "string" && /^[\w-]{1,64}$/.test(entry.id) && !deletedSet.has(entry.id) &&
      typeof entry?.text === "string" && entry.text.trim() && count(entry.at))
    .map(entry => ({
      id: entry.id,
      text: [...entry.text.trim()].slice(0, 60).join(""),
      spot: entry.spot === "lake" ? "lake" : "camp",
      at: count(entry.at),
      star: Boolean(entry.star),
    })),
  entry => entry.at,
  3
);
const siteIds = discoverySites.map(site => site.id);
const sheetIds = sheets.map(sheet => sheet.id);
const validSave = value => value?.version === 1 && typeof value.accountId === "string" &&
  !!value.accountId && value.accountId === value.accountId.trim();

function firstVisitGuide(data) {
  if (typeof data?.welcomeGuide === "boolean") return data.welcomeGuide;
  return !(data?.lastPos || Object.keys(data?.quests ?? {}).length ||
    Object.values(data?.affinity ?? {}).some(value => value > 0) ||
    data?.zoneProgress?.skyLanternsSent > 0 || data?.inventory?.crafted?.length ||
    Object.keys(data?.codex ?? {}).length);
}

export function mergeValleySave(local, remote) {
  if (!validSave(local)) return null;
  const fresh = defaults(local.accountId);
  const matching = validSave(remote) && remote.accountId === local.accountId ? remote : {};
  const merged = { ...fresh, ...local, updatedAt: Math.max(count(local.updatedAt), count(matching.updatedAt)) };
  merged.discoveredSites = union(["glade", ...array(local.discoveredSites)], matching.discoveredSites, siteIds);
  merged.music = { ...fresh.music, ...local.music,
    unlockedInstruments: union([...fresh.music.unlockedInstruments, ...array(local.music?.unlockedInstruments)], matching.music?.unlockedInstruments, Object.keys(instrumentNames)),
    unlockedSheets: union([...fresh.music.unlockedSheets, ...array(local.music?.unlockedSheets)], matching.music?.unlockedSheets, sheetIds),
  };
  if (!merged.music.unlockedInstruments.includes(merged.music.equipped)) merged.music.equipped = fresh.music.equipped;
  merged.zoneProgress = {
    litMushrooms: union(local.zoneProgress?.litMushrooms, matching.zoneProgress?.litMushrooms, mushroomIds),
    skyLanternsSent: Math.max(count(local.zoneProgress?.skyLanternsSent), count(matching.zoneProgress?.skyLanternsSent)),
  };
  merged.stats = { ...fresh.stats };
  for (const [key, initial] of Object.entries(fresh.stats)) {
    if (typeof initial === "number") merged.stats[key] = Math.max(count(local.stats?.[key], initial), count(matching.stats?.[key]));
  }
  merged.stats.lastVisitDate = [day(local.stats?.lastVisitDate), day(matching.stats?.lastVisitDate)].sort().at(-1) || fresh.stats.lastVisitDate;
  merged.stats.constellations = union(local.stats?.constellations, matching.stats?.constellations);
  merged.affinity = Object.fromEntries(Object.keys(fresh.affinity).map(key => [key,
    Math.min(5, Math.max(count(local.affinity?.[key]), count(matching.affinity?.[key]))) ]));
  merged.codex = {};
  for (const id of Object.keys(entryById)) {
    const entries = [local.codex?.[id], matching.codex?.[id]].filter(entry => Number.isInteger(entry?.stage) && entry.stage >= 1 && entry.stage <= 3);
    if (!entries.length) continue;
    const entry = { stage: Math.max(...entries.map(record => record.stage)) };
    const stamps = entries.map(record => count(record.firstSeenAt)).filter(Boolean);
    if (stamps.length) entry.firstSeenAt = Math.min(...stamps);
    const photo = entries.filter(record => isPhotoThumbnail(record.photoThumb)).sort((left, right) => count(right.photoAt) - count(left.photoAt))[0];
    if (photo) Object.assign(entry, { photoThumb: photo.photoThumb, photoAt: count(photo.photoAt) });
    merged.codex[id] = entry;
  }
  merged.conchNotes = cleanConchNotes([...array(matching.conchNotes), ...array(local.conchNotes)]);
  merged.album = distinctLatest([...cleanAlbum(matching.album), ...cleanAlbum(local.album)], entry => entry.takenAt, albumLimit);
  const localUpdated = count(local.updatedAt), remoteUpdated = count(matching.updatedAt);
  const inventory = { ...fresh.inventory, ...local.inventory };
  const incoming = matching.inventory;
  const pickMaterial = key => {
    const localAmount = count(inventory.materials?.[key]);
    const remoteAmount = count(incoming?.materials?.[key]);
    if (localUpdated > remoteUpdated) return localAmount;
    if (remoteUpdated > localUpdated) return remoteAmount;
    return Math.max(localAmount, remoteAmount);
  };
  inventory.materials = Object.fromEntries(Object.keys(materials).flatMap(key => {
    const amount = pickMaterial(key);
    return amount ? [[key, amount]] : [];
  }));
  inventory.crafted = union(inventory.crafted, incoming?.crafted, Object.keys(recipes));
  inventory.unlockedSounds = union(inventory.unlockedSounds, incoming?.unlockedSounds, ["bridge-creek", "moon-lake-wind"]);
  const localForage = day(inventory.dailyForageDate), remoteForage = day(incoming?.dailyForageDate);
  inventory.dailyForageDate = localForage > remoteForage ? localForage : remoteForage;
  inventory.pickedIds = union(localForage >= remoteForage ? inventory.pickedIds : [], remoteForage >= localForage ? incoming?.pickedIds : []);
  merged.inventory = inventory;
  const rituals = { ...fresh.rituals, ...local.rituals };
  for (const key of ["lanternsSent", "bottlesRead"]) rituals[key] = Math.max(count(rituals[key]), count(matching.rituals?.[key]));
  const localBottle = day(rituals.dailyBottleDate), remoteBottle = day(matching.rituals?.dailyBottleDate);
  rituals.dailyBottleDate = localBottle > remoteBottle ? localBottle : remoteBottle;
  rituals.bottlePicked = (localBottle >= remoteBottle && rituals.bottlePicked === true) ||
    (remoteBottle >= localBottle && matching.rituals?.bottlePicked === true);
  const deletedAts = [...new Set([
    ...array(local.rituals?.deletedLanternAts),
    ...array(matching.rituals?.deletedLanternAts),
  ].filter(at => Number.isSafeInteger(at) && at > 0))].sort((a, b) => b - a).slice(0, 64);
  const deletedSet = new Set(deletedAts);
  rituals.deletedLanternAts = deletedAts;
  rituals.lanternBox = distinctLatest([...array(matching.rituals?.lanternBox), ...array(rituals.lanternBox)]
    .filter(entry => typeof entry?.text === "string" && entry.text.trim() && count(entry.at) && !deletedSet.has(entry.at))
    .map(entry => ({ text: [...entry.text.trim()].slice(0, 60).join(""), at: entry.at })), entry => entry.at, 12);
  const deletedKept = union(local.rituals?.deletedKeptLanternIds, matching.rituals?.deletedKeptLanternIds).slice(0, 32);
  rituals.deletedKeptLanternIds = deletedKept;
  rituals.keptLanterns = cleanKeptLanterns([...array(matching.rituals?.keptLanterns), ...array(rituals.keptLanterns)], new Set(deletedKept));
  merged.rituals = rituals;
  const pickLatestMoment = (a, b) => {
    const ca = cleanMoment(a), cb = cleanMoment(b);
    if (!ca) return cb;
    if (!cb) return ca;
    return cb.at > ca.at ? cb : ca;
  };
  merged.memory = {
    lastVisitMoment: pickLatestMoment(local.memory?.lastVisitMoment, matching.memory?.lastVisitMoment),
    currentMoment: pickLatestMoment(local.memory?.currentMoment, matching.memory?.currentMoment),
  };
  merged.quests = { ...local.quests };
  for (const [id, quest] of Object.entries(matching.quests ?? {})) {
    if (!/^(?:fox|turtle|otter)-[1-3]$/.test(id) || !["active", "done"].includes(quest?.status)) continue;
    if (!merged.quests[id] || (merged.quests[id].status !== "done" && quest.status === "done")) {
      merged.quests[id] = { status: quest.status, at: count(quest.at) };
    }
  }
  merged.welcomeGuide = firstVisitGuide(local) && firstVisitGuide(matching);
  merged.navTarget = normalizeNavTarget(merged.navTarget, merged);
  return merged;
}

export class ValleySave {
  constructor() {
    this.setAccount("guest");
  }
  setAccount(id) {
    const accountId = typeof id === "string" && id.trim() ? id.trim() : "guest";
    if (accountId === this.data?.accountId) return false;
    this.flush();
    this.ownedCardIds = [];
    const fresh = defaults(accountId);
    let saved;
    try { saved = JSON.parse(localStorage.getItem(prefix + accountId)); } catch {}
    this.data = saved?.version === 1 && saved.accountId === accountId ? {
      ...fresh, ...saved, stats: { ...fresh.stats, ...saved.stats },
      inventory: { ...fresh.inventory, ...saved.inventory },
      camp: { ...fresh.camp, ...saved.camp },
      quests: { ...fresh.quests, ...saved.quests },
      affinity: { ...fresh.affinity, ...saved.affinity },
      memory: {
        lastVisitMoment: cleanMoment(saved.memory?.lastVisitMoment),
        currentMoment: cleanMoment(saved.memory?.currentMoment),
      },
      rituals: { ...fresh.rituals, ...saved.rituals },
      music: { ...fresh.music, ...saved.music }, weather: { ...fresh.weather, ...saved.weather },
      discoveredSites: Array.isArray(saved.discoveredSites) ? saved.discoveredSites : fresh.discoveredSites,
      codex: saved.codex && typeof saved.codex === "object" && !Array.isArray(saved.codex) ? saved.codex : {},
      album: cleanAlbum(saved.album),
      conchNotes: cleanConchNotes(saved.conchNotes),
    } : fresh;
    const data = this.data;
    data.welcomeGuide = firstVisitGuide(saved?.version === 1 && saved.accountId === accountId ? saved : fresh);
    data.goalCollapsed = data.goalCollapsed === true;
    data.stats.focusSessions = count(data.stats.focusSessions);
    data.stats.roastedPinecones = count(data.stats.roastedPinecones);
    data.mapLayers = normalizeMapLayers(data.mapLayers);
    data.navTarget = normalizeNavTarget(data.navTarget, data);
    const unlocked = Array.isArray(data.music.unlockedInstruments) ? data.music.unlockedInstruments : [];
    data.music.unlockedInstruments = [...new Set([...fresh.music.unlockedInstruments, ...unlocked.filter(id =>
      typeof id === "string" && Object.hasOwn(instrumentNames, id))])];
    if (!data.music.unlockedInstruments.includes(data.music.equipped)) data.music.equipped = fresh.music.equipped;
    if (data.zone !== "valley") data.lastPos = null;
    data.zone = "valley";
    delete data.unlockedZones;
    delete data.rituals.seaBottleDate;
    data.rituals.deletedLanternAts = [...new Set(array(data.rituals.deletedLanternAts)
      .filter(at => Number.isSafeInteger(at) && at > 0))].sort((a, b) => b - a).slice(0, 64);
    data.rituals.deletedKeptLanternIds = union(data.rituals.deletedKeptLanternIds, []).slice(0, 32);
    data.rituals.keptLanterns = cleanKeptLanterns(data.rituals.keptLanterns, new Set(data.rituals.deletedKeptLanternIds));
    if (!Object.hasOwn(seasonLabels, data.season)) data.season = "auto";
    const progress = data.zoneProgress || {};
    data.zoneProgress = {
      litMushrooms: mushroomIds.filter(id => Array.isArray(progress.litMushrooms) && progress.litMushrooms.includes(id)),
      skyLanternsSent: Number.isSafeInteger(progress.skyLanternsSent) ? Math.max(0, progress.skyLanternsSent) : 0,
    };
    return true;
  }
  mergeCloud(remote) {
    if (!validSave(remote) || remote.accountId !== this.data.accountId) return false;
    const merged = mergeValleySave(this.data, remote);
    merged.updatedAt = this.data.updatedAt;
    if (JSON.stringify(merged) === JSON.stringify(this.data)) return false;
    this.data = merged;
    this.schedule();
    return true;
  }
  visit() {
    const stats = this.data.stats;
    const today = localDay();
    if (stats.lastVisitDate !== today) {
      stats.lastVisitDate = today;
      stats.visitDays++;
    }
    this.schedule();
  }
  schedule() {
    this.dirty = true;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 500);
  }
  clipPhoto(photo) {
    const [entry] = cleanAlbum([photo]);
    if (!entry) return false;
    const previous = this.data.album;
    this.data.album = [entry, ...previous].sort((left, right) => right.takenAt - left.takenAt).slice(0, albumLimit);
    this.dirty = true;
    if (this.flush()) return this.data.album.includes(entry);
    this.data.album = previous;
    this.dirty = true;
    return false;
  }
  flush() {
    clearTimeout(this.timer);
    if (!this.dirty) return;
    this.dirty = false;
    this.data.updatedAt = Date.now();
    const photos = Object.values(this.data.codex).filter(entry => entry?.photoThumb)
      .sort((a, b) => (a.photoAt || a.firstSeenAt) - (b.photoAt || b.firstSeenAt));
    while (true) {
      try {
        localStorage.setItem(prefix + this.data.accountId, JSON.stringify(this.data));
        this.onPersist?.(this.data);
        return true;
      } catch (error) {
        if (error.name !== "QuotaExceededError") return false;
        if (this.data.album.length) this.data.album.pop();
        else if (photos.length) delete photos.shift().photoThumb;
        else return false;
      }
    }
  }
  reset() {
    try { localStorage.removeItem(prefix + this.data.accountId); } catch { return false; }
    clearTimeout(this.timer);
    this.dirty = false;
    this.data = defaults(this.data.accountId);
    return true;
  }
}
