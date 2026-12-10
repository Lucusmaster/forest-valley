import { Vector3 } from "three";
import { seasonLabels, resolveSeason } from "./seasons.js";
import { campPoints, campfireLit } from "./forage-camp.js";
import { guideFirefly, questEvent, recordVisitMoment } from "./residents.js";
import { FishingSession } from "./fishing.js";
import { CINEMA_PRESETS } from "./cinema-color-presets.js";
import { createScene } from "./scene.js";
import { corridorZone } from "./garden-corridor.js";
import { bindCardInspector } from "./card-inspector.js";
import { species } from "./ecology.js";
import { createInteractions } from "./interactions.js";
import { entryById, scenicEntries } from "./codex.js";
import { instrumentMidi, ValleyInstrument } from "./instrument.js";
import { CompanionFocus, evaluateFocusShot, focusDrift, focusDurations, focusFrameInterval, focusPresets, restCameraDrift, retreatMinutes, retreatPresets } from "./companion-focus.js";
import { bgmTracks, defaultFocusTrack, focusPlaylist, trackById, ValleyMusicPlayer } from "./music-library.js";
import { conchPoints, validateConchMelody } from "./sound-conch.js";
import {
  computeScheduledWeather,
  normalizeWeather,
  ROOM_WEATHER_COOLDOWN_MIN_PEERS,
  ROOM_WEATHER_COOLDOWN_MS,
  weatherLabels,
  weatherTimeSlot,
} from "./weather.js";
import { icon } from "./icons.js";
import { drawMap } from "./map.js";
import { slideStep } from "./movement.js";
import { photoMetadata } from "./polaroid.js";
import { skyLanternPoint } from "./valley-ritual-points.js";
import { arrivalRadius, mapDistance, navigationPoint, normalizeNavTarget } from "./map-targets.js";
import {
  spawn, moonGate,
  clamp,
  walkHeight,
  canWalk,
  canTraverse,
  waterLevel,
  bridgeDeck,
  onFishingDeck,
  riverX,
  riverHalfWidth,
  bankDistance,
  nearPath,
  waterfalls, echoCave,
  sites, discoverySites, ground, canopyDeck, caveDeck, stoneDeck, secretRealmAt,
  boardwalkDeck, lakeBoardwalk, lakeStillness, lakePavilion, riverStart,
} from "./terrain.js";

import { JamClockSync } from "./jam-sync.js";
import { waterfallVeil } from "./secret-realms.js";
import { SmartIdleFramePacer } from "./perf-level3-instancing.js";
import { WaterSwimController } from "./water-swim-controller.js";
import { ThirdPersonCameraController } from "./third-person-camera.js";

const waterfallRealm = {
  id: "waterfall_secret", name: "沉星镜渊",
  note: "调水位、转光镜，在北侧回声环上敲响手碟。",
};
const veilPosition = new Vector3().fromArray(waterfallVeil);
const ridge = sites.find((site) => site.id === "ridge");
const waterfallPoints = waterfalls.map(([z]) => [riverX(z) + riverHalfWidth(z) - 1, z]);
const collisionCell = 4;
const cellIndex = (position) => Math.floor(position / collisionCell);
const cellKey = (x, z) => x + "," + z;
const noColliders = [];
const blend = (rate, dt) => 1 - Math.exp(-rate * dt);
const baseFov = 68;
const focusShots = {
  campfire: [-31.4, 32.4, 1.15, ...campPoints.fire, .76],
  lakeside: [lakePavilion.x - 1.76, lakePavilion.z + .9, 1.27, riverX(90), 88.4, .38],
};
const moves = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
const angleDifference = (to, from) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const smoothstep = value => {
  const progress = clamp(value, 0, 1);
  return progress * progress * (3 - 2 * progress);
};

export class ValleyGame {
  constructor(holder, audio, onPause, onMap, onCatch, fishingAccount, options = {}) {
    if (fishingAccount && typeof fishingAccount === "object" && !Object.keys(options).length) {
      options = fishingAccount;
      fishingAccount = options.fishingAccount ?? options.save?.data?.accountId;
    }
    this.holder = holder;
    this.framePacer = new SmartIdleFramePacer({ idleAfterSec: 4.0, idleIntervalMs: 33.3 });
    this.framePacer.markActivity(performance.now());
    this.swimCtrl = new WaterSwimController();
    this.cameraCtrl = new ThirdPersonCameraController({ initialMode: "first-person" });
    this.avatarYaw = 0;
    this.nearestInteractable = null;
    this.nearestPickup = null;
    this.jamSync = new JamClockSync();
    this.realmPosition = new Vector3();
    this.realmEvents = new Map();
    this.veilNotes = 0;
    this.audio = audio;
    this.onPause = onPause;
    this.onMap = onMap;
    this.onMoodChange = options.onMoodChange;
    this.onWeatherChange = options.onWeatherChange;
    this.onPaperBoat = options.onPaperBoat;
    this.onCamp = options.onCamp;
    this.onCardStand = options.onCardStand;
    this.onUnlockSound = options.onUnlockSound;
    this.onBreathing = options.onBreathing;
    this.onStars = options.onStars;
    this.onBottle = options.onBottle;
    this.save = options.save;
    this.options = options;
    this.lookSensitivity = clamp(Number(options.lookSensitivity) || 1, 0.4, 2.4);
    this.onSkyLantern = options.onSkyLantern;
    this.companionFocus = new CompanionFocus();
    this.music = new ValleyMusicPlayer(this.audio);
    this.music.setEnabled(options.bgm !== false);
    this.music.onTrackEnded = () => {
      if (this.conchPlayback?.track) this.stopConch();
    };
    this.focusTrackId = null;
    this.mountScene(options.atmosphere);
    window.__VALLEY_DEBUG__ = {
      startPerformanceCapture: (options) => this.scene.performanceCapture.start(options),
      getPerformanceCapture: (options) => this.scene.performanceCapture.snapshot(options),
      getShadowDepthWarmup: () => this.scene.shadowDepthWarmup.stats(),
      stopPerformanceCapture: () => this.scene.performanceCapture.stop(),
      setMoonLakePrototype: (enabled) => this.scene.setMoonLakePrototype(enabled),
      getMoonLakeReflectionCoverage: () => this.scene.getMoonLakeReflectionCoverage(),
      setMainSceneStaticBatch: (enabled, options) => this.scene.setMainSceneStaticBatch(enabled, options),
      getStats: () => ({ ...this.scene.getStats(), inEchoCave:this.inEchoCave, secretRealm:this.secretRealm?.id ?? null,
        startupTiming: { stage1Ms: this.stage1Ms ?? null, stage2Ms: this.scene.getStage2Ms() },
        navTarget: this.save.data.navTarget, acousticZone: this.acousticZone,
        focusMode: this.companionFocus.stats(), focusRenderedFrames: this.focusRenderedFrames ?? 0,
        conchPlaying: !!this.conchPlayback, music: this.music.stats() }),
      getCinemaPreset: () => this.getCinemaPreset(),
      setCinemaPreset: (id, options) => this.setCinemaPreset(id, options),
      completeFocusSession: () => this.completeFocusSession(),
      startFocus: (preset = "campfire", minutes = 25) => this.startFocus(preset, minutes),
      startRetreat: (preset = "lakeside") => this.startRetreat(preset),
      nextFocusShot: () => this.nextFocusShot(),
      setFocusAge: (seconds) => {
        if (!this.companionFocus.session) return false;
        this.companionFocus.session.startedAt = performance.now() - seconds * 1000;
        this.lastFocusDraw = -Infinity;
        this.updateCompanionFocus(performance.now(), 0.016, true);
        return this.focusShotName;
      },
      triggerMeteor: () => this.scene.triggerMeteor(this.time, true),
      stepFrame: (simulate = false, dt = .016, draw = true) => {
        if (simulate) {
          cancelAnimationFrame(this.frame);
          this.tick(this.last + dt * 1000, draw);
          return this.scene.getStats();
        }
        this.time += 0.016;
        this.scene.render(this.time, 0.016, 0);
        return this.scene.getStats();
      },
      setAtmosphere: (id, instant = true) => this.scene.setAtmosphere(id, instant),
      setWeather: (id) => this.setWeather(id),
      getWeatherState: () => ({
        current: this.save.data.weather.current,
        peerCount: this.roomPeerCount(),
        cooldownRemainingMs: this.weatherCooldownRemainingMs(),
      }),
      triggerThunder: (azimuth = 0) => this.scene.triggerThunder(this.time, azimuth),
      setQuality: (mode) => this.scene.setQuality(mode),
      getPlayerState: () => ({
        x: this.x, z: this.z, yaw: this.yaw, avatarYaw: this.avatarYaw, speed: this.speed, fov: this.scene.camera.fov,
        bob: this.bob, sprint: this.stickSprint, wind: this.sprintWind,
        observation: this.scene.getObservationState(),
        eye: this.eye, pitch: this.scene.camera.rotation.x, gesture: this.gesture?.kind ?? null,
        feetY:this.feetY, grounded:this.grounded, walkable:this.fits(this.x,this.z),
        cameraMode: this.cameraCtrl.mode,
      }),
      getCameraState: () => this.cameraCtrl.getState(),
      setCameraMode: (mode) => this.setCameraMode(mode),
      toggleCameraView: () => this.toggleCameraView(),
      adjustCameraZoom: (deltaY) => this.adjustCameraZoom(deltaY),
      getInteractionState: () => ({
        interactable: this.nearestInteractable ? { id: this.nearestInteractable.id, label: this.nearestInteractable.label } : null,
        pickup: this.nearestPickup ? { id: this.nearestPickup.id, label: this.nearestPickup.label } : null,
      }),
      foragePoints: () => this.scene.forageCamp?.points ?? [],
      socialState: () => this.social && ({ id: this.social.room.peerId, peers: [...this.social.room.peers.values()].map(peer => peer.state),
        relations: [...this.social.chat.relations], avatarMode: this.social.avatar.visibilityMode,
        seatId: this.sitting ? this.socialSeat?.id : "" }),
      teleport: (x, z, yaw, pitch = 0) => {
        this.scene.ensureDestination(x, z);
        this.endGesture();
        this.sitting = false;
        this.socialSeat = null;
        this.gazeYaw = this.gazePitch = this.push = 0;
        this.x = x;
        this.z = z;
        if (yaw !== undefined) this.yaw = yaw;
        this.pitch = pitch;
        this.feetY = this.walkHeight(x, z);
        this.viewFeetY = this.feetY;
        this.grounded = true;
        this.updateSecretRealm();
        this.soundAt = this.time;
        this.updateSound();
        this.pose(0);
        this.scene.render(this.time, 0, 0);
        this.updateHud();
      },
    };
    this.controller = new AbortController();
    this.keys = new Set();
    this.touch = new Map();
    this.joy = { x: 0, y: 0 };
    this.time = 0;
    this.hudActiveUntil = 4.5;
    this.last = 0;
    this.stepDist = 0;
    this.swimDist = 0;
    this.wasSwimming = false;
    this.weatherCooldownUntil = 0;
    this.serverPeerCount = 0;
    this.lastAutoWeatherSlot = weatherTimeSlot();
    this.manualWeatherSlot = -1;
    this.nextWeatherCheckAt = 0;
    this.splashAt = -10;
    this.momentAt = { dew: -10, chime: -10 };
    this.soundAt = -1;
    this.running = false;
    this.disposed = false;
    this.contextLost = false;
    this.cursorFree = false;
    this.locked = false;
    this.unlockExpected = false;
    this.sprinting = false;
    this.sprintPointerId = null;
    this.reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
    this.note = document.querySelector("#resident-note");
    this.act = document.querySelector("#act");
    this.actLabel = document.querySelector("#act-label");
    this.actIcon = document.querySelector("#act-icon");
    this.actPickup = document.querySelector("#act-pickup");
    this.actPickupLabel = document.querySelector("#act-pickup-label");
    this.actPickupIcon = document.querySelector("#act-pickup-icon");
    this.actPickupPressedUntil = 0;
    this.beacon = document.querySelector("#act-beacon");
    this.navGuide = document.querySelector("#nav-guide");
    this.navMarker = document.querySelector("#nav-marker");
    this.navName = this.navGuide.querySelector(".nav-name");
    this.navDistances = [this.navGuide, this.navMarker].map(element => element.querySelector(".nav-distance"));
    this.navGuide.addEventListener("click", () => { this.setNavTarget(null); this.goalHud?.update(true); this.clearFocus(); }, { signal: this.controller.signal });
    this.crosshair = document.querySelector("#crosshair");
    this.focusRing = this.crosshair.querySelector(".focus-ring");
    this.needle = document.querySelector("#compass-needle");
    this.banner = document.querySelector("#site-banner");
    this.projection = new Vector3();
    this.cameraPoint = new Vector3();
    this.sprintButton = document.querySelector("#sprint");
    this.jumpButton = document.querySelector("#jump");
    this.cursorHint = document.querySelector("#cursor-hint");
    this.stick = document.querySelector("#stick");
    this.stickKnob = this.stick.querySelector("span");
    this.hint = document.querySelector("#hint");
    this.name = document.querySelector("#location-name");
    this.bearing = document.querySelector("#bearing");
    this.minimap = document.querySelector("#hud-map");
    this.minimapPlayer = document.querySelector("#hud-map-player");
    this.discovery = document.querySelector("#discovery");
    this.gameScreen = holder.closest("#game");
    this.hud = this.gameScreen.querySelector(".hud");
    this.focusOverlay = document.querySelector("#focus-overlay");
    this.focusVeil = document.querySelector("#focus-veil");
    this.focusLabel = this.focusOverlay.querySelector(".focus-label");
    this.focusProgress = this.focusOverlay.querySelector(".focus-progress");
    this.focusShotBtn = this.focusOverlay.querySelector("#focus-shot");
    this.focusMusic = this.focusOverlay.querySelector("#focus-music");
    this.focusExit = this.focusOverlay.querySelector("#focus-exit") || this.focusOverlay.querySelector("button");
    this.focusOrigin = new Vector3();
    this.focusTarget = new Vector3();
    this.focusFromPos = new Vector3();
    this.focusToPos = new Vector3();
    this.focusLookFrom = new Vector3();
    this.focusLookTo = new Vector3();
    this.focusStart = new Vector3();
    this.focusRotation = this.scene.camera.quaternion.clone();
    this.focusShotOffset = 0;
    this.focusShotIndex = -1;
    this.focusShotName = "";
    this.focusCutAt = -Infinity;
    this.restYaw = 0;
    this.restPitch = 0;
    this.lastLookAt = 0;
    this.focusExit.addEventListener("click", () => this.endFocus(true, { gentleExit: true }), { signal: this.controller.signal });
    this.focusShotBtn?.addEventListener("click", () => this.nextFocusShot(), { signal: this.controller.signal });
    this.focusMusic?.addEventListener("click", () => this.cycleFocusTrack(), { signal: this.controller.signal });
    this.dialog = document.querySelector("#dialog");
    this.instrument = new ValleyInstrument(this, document.querySelector("#instrument"), document.querySelector("#music-button"));
    this.cardPicker = bindCardInspector(document.querySelector("#card-inspector"), this.scene.cardInspector, {
      standCards: this.scene.forageCamp.standCards,
      isPinned: id => this.save.data.camp.easelCardId === id,
      pinCard: id => {
        this.save.data.camp.easelCardId = id;
        this.scene.forageCamp.standCards();
        this.save.schedule();
        this.save.flush();
        this.options.onEaselFeatured?.(id);
      },
      onClose: () => this.closeCardStand(),
      onChat: options.onChatWithCard,
      getCarryNote: options.getCarryNote,
      reducedMotion: this.reduceMotion,
      signal: this.controller.signal,
    });
    this.fishing = new FishingSession((phase, now, detail) => {
      if (phase !== "starting" && phase !== "reeling") this.scene.setFishing(phase === "failed" ? "idle" : phase, now, detail, this.reduceMotion.matches, this.fishing.spot);
      if (phase === "caught") {
        this.clear();
        this.scene.pulse(this.fishing.spot.target.x, this.fishing.spot.target.z, .45);
        this.social?.ritual("fish", this.fishing.spot.target.x, this.fishing.spot.target.z);
        this.record(detail.id, 1);
        onCatch?.(detail);
        if (!questEvent(this, "otter-1")) this.showDiscovery("钓到了" + detail.name, detail.account ? "已存入账号渔获" : "已收入背包");
      }
      if (phase === "idle" && this.act.dataset.action === "skipFish") this.discovery.hidden = true;
      if (phase === "missed") this.showDiscovery("空钩", detail === "early" ? "提竿早了，等浮漂下沉时再试。" : "鱼已经游开了，可以重新抛竿。");
      if (phase === "failed") this.showDiscovery("这次垂钓未能继续", {
        cast_in_progress: "账号还有一竿正在等待，稍后再抛竿。",
        cast_closed: "这一竿已结束，可以重新抛竿。",
        account_changed: "登录账号已切换，请重新抛竿。",
        login_required: "登录已过期，请返回心屿登录。"
      }[detail] || "暂时连接不上渔获服务，请稍后再试。");
      if (phase === "waiting" || phase === "bite") {
        this.scene.pulse(this.fishing.spot.target.x, this.fishing.spot.target.z, phase === "bite" ? .44 : .30);
      }
    }, fishingAccount);
    this.restoreProgress(!this.scene.shadowDepthWarmup.enabled);
    this.bind();
    this.scene.mountMultiplayer(this).then(social => { this.social = social; }).catch(error => console.warn("Valley multiplayer unavailable", error));
  }
  mountScene(atmosphere) {
    const options = {
      ...this.options, atmosphere,
      onThunder: () => this.audio.thunder(),
      onBambooKnock: (x, z) => this.audio.bambooKnock(...this.spatialSound(x, z)),
      onDeferredColliders: colliders => this.indexColliders(colliders),
    };
    this.scene = createScene(this.holder, (x, z, strength) => {
      const [distance, pan] = this.spatialSound(x, z);
      this.audio.wings(strength * Math.exp(-distance / 7), pan);
    }, options);
    this.registry = createInteractions();
    this.scene.setAutoCycle(Boolean(options.autoCycle));
    this.collisionGrid = new Map();
    this.indexColliders(this.scene.colliders);
  }
  indexColliders(colliders) {
    for (const collider of colliders) {
      const [x, z, radius] = collider;
      for (let i = cellIndex(x - radius); i <= cellIndex(x + radius); i++) {
        for (let j = cellIndex(z - radius); j <= cellIndex(z + radius); j++) {
          const key = cellKey(i, j);
          if (!this.collisionGrid.has(key)) this.collisionGrid.set(key, []);
          this.collisionGrid.get(key).push(collider);
        }
      }
    }
  }
  spatialSound(x, z) {
    const dx = x - this.x, dz = z - this.z;
    const distance = Math.hypot(dx, dz);
    const pan = clamp((dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw)) / Math.max(1, distance), -1, 1);
    return [distance, pan];
  }
  toggleGardenLantern(light) {
    const lit = this.scene.garden.toggleLantern(light);
    this.audio.lanternChime(lit, this.spatialSound(light.x, light.z)[1]);
  }
  walkHeight(x, z) {
    return this.inWaterfallRealm() ? this.scene.secretRealm.sampleFloorY(x, z, this.feetY) ?? -Infinity : walkHeight(x, z);
  }
  setSeason(id) {
    if (!Object.hasOwn(seasonLabels, id)) return;
    this.save.data.season = id;
    this.save.schedule();
    this.activeSeason = resolveSeason(id);
    this.scene.setSeason(id);
    if (!this.running) this.renderPreview();
  }
  sendSkyLantern() {
    this.scene.launchSkyLantern(this.time);
    this.social?.ritual("sky-lantern", skyLanternPoint.x, skyLanternPoint.z);
    this.save.data.zoneProgress.skyLanternsSent++;
    this.record("sky-lantern-glow", 2);
    this.save.schedule();
    this.audio.playNote(69, "kalimba");
    this.showDiscovery("天灯已乘风", "看它缓缓升过山脊。");
  }
  restoreProgress(render = true) {
    this.activeSeason = resolveSeason(this.save.data.season);
    this.scene.setSeason(this.save.data.season);
    this.instrument.setActive(false);
    this.instrument.sheet.value = "";
    this.instrument.custom = undefined;
    this.instrument.recentMelody.length = 0;
    this.refreshCloudProgress();
    this.instrument.guide();
    this.recentEntry = null;
    this.scenicKey = "";
    this.scenicTime = 0;
    this.scenicStage = 0;
    this.fireflyProgress = undefined;
    this.fireflyGlowAt = undefined;
    this.ridgeSeatAt = undefined;
    this.scene.clearProgressEffects();
    this.scene.setWeather(normalizeWeather(this.save.data.weather.current) || "sunny", this.time);
    this.reset(this.save.data.lastPos);
    if (render) this.scene.render(this.time, 0, 0);
  }
  refreshCloudProgress() {
    this.discovered = new Set(this.save.data.discoveredSites.filter(id => discoverySites.some(site => site.id === id)));
    this.discovered.add(sites[0].id);
    this.observed = new Set(Object.keys(species).filter(id => this.save.data.codex[id]?.stage >= 2));
    this.instrument.sync();
  }
  savePosition(flush = false) {
    const position = this.save.data.lastPos;
    if (!this.inWaterfallRealm() && this.grounded && this.fits(this.x, this.z) &&
        (!position || Math.hypot(this.x - position.x, this.z - position.z) > .15 ||
          Math.abs(this.yaw - position.yaw) > .06)) {
      this.save.data.lastPos = { x: this.x, z: this.z, yaw: this.yaw };
      this.save.schedule();
    }
    if (flush) this.save.flush();
  }
  record(id, stage) {
    if (!Object.hasOwn(entryById, id)) return;
    const records = this.save.data.codex;
    const previous = records[id];
    if (stage < 3) this.recentEntry = { id, time: performance.now() };
    if (previous?.stage >= stage) return;
    records[id] = { ...previous, stage, firstSeenAt: previous?.firstSeenAt ?? Date.now() };
    this.save.schedule();
    return true;
  }
  roomPeerCount() {
    const localCount = 1 + (this.social?.room?.peers?.size ?? 0);
    return Math.max(localCount, this.serverPeerCount || 0);
  }
  weatherCooldownRemainingMs(now = Date.now()) {
    if (this.roomPeerCount() < ROOM_WEATHER_COOLDOWN_MIN_PEERS) return 0;
    return Math.max(0, this.weatherCooldownUntil - now);
  }
  setWeather(id, { fromRemote = false, auto = false } = {}) {
    id = normalizeWeather(id);
    if (!id) return { ok: false, reason: "invalid" };
    const now = Date.now();
    if (!fromRemote && !auto) {
      const remainingMs = this.weatherCooldownRemainingMs(now);
      if (remainingMs > 0) {
        const sec = Math.ceil(remainingMs / 1000);
        this.showDiscovery("切换天气冷却中", `房间人数超过 3 人，请等待 ${sec} 秒后再切换天气`);
        return { ok: false, reason: "cooldown", remainingMs };
      }
      if (this.save.data.weather.current === id) return { ok: true, weather: id };
      if (this.roomPeerCount() >= ROOM_WEATHER_COOLDOWN_MIN_PEERS) {
        this.weatherCooldownUntil = now + ROOM_WEATHER_COOLDOWN_MS;
      }
      this.manualWeatherSlot = weatherTimeSlot(now);
      this.social?.event("weather-change", { weather: id });
    } else if (this.save.data.weather.current === id) {
      return { ok: true, weather: id };
    }
    this.save.data.weather.current = id;
    if (id === "rain" || id === "thunder") recordVisitMoment(this.save, "rain-visit");
    this.updateAcousticZone();
    this.save.schedule();
    this.scene.setWeather(id, this.time);
    this.updateBearing();
    this.onWeatherChange?.(id);
    if (!this.running) this.renderPreview();
    return { ok: true, weather: id };
  }
  applyRemoteWeather(event) {
    const next = normalizeWeather(event?.weather);
    if (!next) return;
    const now = Date.now();
    if (event.weatherState) {
      if (Number.isFinite(event.weatherState.peerCount)) this.serverPeerCount = event.weatherState.peerCount;
      if (Number.isFinite(event.weatherState.cooldownMs) && event.weatherState.cooldownMs > 0) {
        this.weatherCooldownUntil = now + event.weatherState.cooldownMs;
      }
    } else if (this.roomPeerCount() >= ROOM_WEATHER_COOLDOWN_MIN_PEERS) {
      this.weatherCooldownUntil = now + ROOM_WEATHER_COOLDOWN_MS;
    }
    this.manualWeatherSlot = weatherTimeSlot(now);
    const changed = this.save.data.weather.current !== next;
    this.setWeather(next, { fromRemote: true });
    if (changed) this.showDiscovery("房间天气已同步", `当前天气 · ${weatherLabels[next] ?? next}`);
  }
  checkAutoWeather() {
    if (this.time < this.nextWeatherCheckAt) return;
    this.nextWeatherCheckAt = this.time + 5;
    const now = Date.now();
    const slot = weatherTimeSlot(now);
    if (slot === this.lastAutoWeatherSlot) return;
    this.lastAutoWeatherSlot = slot;
    if (slot === this.manualWeatherSlot) return;
    this.manualWeatherSlot = -1;
    // When connected to an authoritative WS room, room-sync/pong handles unified auto transitions.
    const conn = this.social?.room?.connectionInfo?.();
    if (conn?.kind === "ws" && conn.status === "open") return;
    const scheduled = computeScheduledWeather(now);
    if (scheduled && scheduled !== this.save.data.weather.current) {
      this.setWeather(scheduled, { auto: true });
      this.showDiscovery("天色渐转", `天气自然切换为 · ${weatherLabels[scheduled] ?? scheduled}`);
    }
  }
  sendBoat(petal = false) {
    const { x, z } = this;
    this.pushWater("boat", () => {
      this.scene.launchBoat(x, z, this.time, petal);
      this.social?.ritual("boat", x, z, { variant: petal });
    });
    this.audio.playNote(64, "kalimba");
    this.save.data.stats.paperBoatsSent++;
    this.save.schedule();
    if (!questEvent(this, "otter-3")) this.showDiscovery("纸船顺着溪水漂远了", "");
  }
  sendLantern(star = false) {
    const { x, z } = this;
    this.save.data.rituals.lanternsSent++;
    this.save.schedule();
    this.pushWater("lantern", () => {
      this.scene.lanternBottle.launch(x, z, this.time, star);
      this.social?.ritual("river-lantern", x, z, { variant: star });
      const center = riverX(z);
      this.scene.ripple(center + clamp((x - center) * .2, -1.8, 1.8), z, null, null, { skipStone: false });
    });
    this.audio.playNote(69);
    if (!questEvent(this, "otter-3")) this.showDiscovery("河灯顺着溪水漂远了", "");
  }
  pushWater(kind, launch) {
    this.endGesture();
    if (this.reduceMotion.matches) { launch(); return; }
    const center = riverX(this.z);
    const target = Math.abs(this.x - center) > .35 ? center : this.x - Math.sin(this.yaw);
    const yaw = Math.atan2(this.x - target, -.3);
    this.gesture = { kind, started: this.time, yaw, pitch: -.42, launch };
    this.sitting = false;
    this.setListening(false);
  }
  greetResident(spec, affinity, line, marker) {
    this.endGesture();
    this.wakeHud();
    const height = spec.headHeight;
    const anchor = this.scene.residentPositions[spec.id]?.headAnchor ?? [spec.x, this.walkHeight(spec.x, spec.z) + height, spec.z];
    this.gesture = { kind: "resident", residentId:spec.id, started: this.time, anchor };
    this.note.querySelector(".resident-name").textContent = spec.name;
    this.note.querySelector(".resident-hearts").textContent = "♥ " + affinity;
    this.note.querySelector(".resident-line").textContent = line;
    const seal = this.note.querySelector(".resident-seal");
    seal.textContent = marker;
    seal.classList.toggle("complete", marker.startsWith("已"));
    this.note.hidden = false;
    this.positionResidentNote();
  }
  endGesture(launch = true) {
    const gesture = this.gesture;
    this.gesture = null;
    if (launch && gesture?.kind !== "moonwatch") gesture?.launch?.();
    if (this.note) this.note.hidden = true;
  }
  updateGesture(dt, moving, normalEye) {
    let eye = normalEye, yaw = 0, pitch = 0, push = 0, afterPose;
    const gesture = this.gesture, reduced = this.reduceMotion.matches;
    if (gesture) {
      const age = this.time - gesture.started;
      if (gesture.anchor) {
        const [x, y, z] = gesture.anchor;
        const distance = Math.hypot(this.x - x, this.z - z);
        if (moving || age >= 4.2 || distance > 3.6) this.endGesture();
        else if (!reduced) {
          eye = .85;
          yaw = angleDifference(Math.atan2(this.x - x, this.z - z), this.yaw);
          pitch = angleDifference(Math.atan2(y - this.viewFeetY - .85, Math.max(.25, distance)), this.pitch);
        }
      } else if (moving || reduced || age >= 1.35) this.endGesture();
      else {
        if (age >= .42 && gesture.launch) {
          if (gesture.kind === "moonwatch") afterPose = gesture.launch;
          else gesture.launch();
          gesture.launch = null;
        }
        const weight = 1 - smoothstep((age - .67) / .65);
        eye = normalEye + (1.08 - normalEye) * weight;
        yaw = angleDifference(gesture.yaw, this.yaw) * weight;
        pitch = angleDifference(gesture.pitch, this.pitch) * weight;
        push = .22 * weight;
      }
    }
    const settle = blend(gesture || Math.abs(this.gazePitch) > .005 || Math.abs(this.eye - .85) < .15 ? 9 : 4, dt);
    this.eye += (eye - this.eye) * settle;
    this.gazeYaw = reduced ? 0 : this.gazeYaw + (yaw - this.gazeYaw) * settle;
    this.gazePitch = reduced ? 0 : this.gazePitch + (pitch - this.gazePitch) * settle;
    this.push = reduced ? 0 : this.push + (push - this.push) * settle;
    return afterPose;
  }
  positionResidentNote() {
    if (this.note.hidden || !this.gesture?.anchor) return;
    const camera = this.scene.camera;
    camera.updateMatrixWorld();
    const point = this.projectAnchor(this.gesture.anchor);
    const width = this.holder.clientWidth || innerWidth, height = this.holder.clientHeight || innerHeight;
    const behind = this.cameraPoint.z >= -camera.near;
    const x = behind ? width / 2 : (point.x + 1) * width / 2;
    const y = behind ? height * .48 : (1 - point.y) * height / 2;
    const noteWidth = this.note.offsetWidth, noteHeight = this.note.offsetHeight;
    const left = x + 38 + noteWidth > width - 14;
    this.note.dataset.side = left ? "left" : "right";
    this.note.style.setProperty("--note-x", (left ? x - noteWidth - 37 : x + 37) + "px");
    this.note.style.setProperty("--note-y", (y - noteHeight * .73) + "px");
    this.note.style.setProperty("--note-width", noteWidth + "px");
    this.note.style.setProperty("--note-height", noteHeight + "px");
  }
  reset(position = null) {
    this.endGesture(false);
    this.gazeYaw = this.gazePitch = this.push = 0;
    this.fishing.cancel(this.time);
    this.ridgeSeatAt = undefined;
    this.x = spawn.x;
    this.z = spawn.z;
    this.yaw = moonGate.yaw;
    if (position?.z > 28) this.scene.ensureDestination(position.x, position.z);
    if (position && [position.x, position.z, position.yaw].every(Number.isFinite) && this.fits(position.x, position.z)) {
      ({ x: this.x, z: this.z, yaw: this.yaw } = position);
    }
    this.pitch = 0.025;
    this.sitting = false;
    this.setListening(false);
    this.lean = 0;
    this.eye = 1.65;
    this.feetY = this.walkHeight(this.x, this.z);
    this.viewFeetY = this.feetY;
    this.verticalSpeed = 0;
    this.grounded = true;
    this.stepDist = 0;
    this.walkCycle = 0;
    this.bob = this.landingDip = this.sprintWind = 0;
    this.lastBannerPlace = sites[0].id;
    this.updateSecretRealm();
    this.banner.hidden = true;
    this.completedFocusUntil = 0;
    this.jumpButton.setAttribute("aria-pressed", "false");
    this.updateFov(baseFov, 0, true);
    this.discoveryUntil = 0;
    this.discovery.hidden = true;
    this.scene.clearObservation();
    this.clear();
    this.pose();
    this.updateHud();
  }
  isThirdPerson() {
    return this.cameraCtrl?.isThirdPerson() === true;
  }
  getCameraMode() {
    return this.cameraCtrl?.mode ?? "first-person";
  }
  syncAvatarFirstPerson() {
    this.social?.syncFirstPerson?.(!this.isThirdPerson());
  }
  setCameraMode(mode) {
    const changed = this.cameraCtrl.setMode(mode);
    if (changed) {
      if (this.isThirdPerson()) this.avatarYaw = this.yaw;
      this.syncAvatarFirstPerson();
      this.pose(0);
      this.hint.textContent = this.isThirdPerson()
        ? "已切换至第三人称视角 · 滚轮调节视距 · V 切回第一人称"
        : "已切换至第一人称视角 · V 或滚轮拉远切第三人称";
      this.hintUntil = this.time + 3.2;
    }
    return this.cameraCtrl.mode;
  }
  toggleCameraView() {
    return this.setCameraMode(this.isThirdPerson() ? "first-person" : "third-person");
  }
  adjustCameraZoom(deltaY) {
    const prevThird = this.isThirdPerson();
    const res = this.cameraCtrl.adjustZoom(deltaY);
    if (res.modeChanged) {
      if (this.isThirdPerson() && !prevThird) this.avatarYaw = this.yaw;
      this.syncAvatarFirstPerson();
    }
    this.pose(0);
    return res;
  }
  pose(dt = 0) {
    const cam = this.scene.camera;
    if (this.grounded) this.feetY = this.walkHeight(this.x, this.z);
    if (this.sitting && this.socialSeat) this.feetY += this.socialSeat.height;
    const floor = this.feetY;
    this.viewFeetY =
      this.grounded && dt > 0
        ? clamp(
            floor + (this.viewFeetY - floor) * Math.exp(-18 * dt),
            floor - 0.2,
            floor + 0.2,
          )
        : floor;
    const yaw = this.yaw + this.gazeYaw + this.restYaw;
    const pitch = this.instrument?.active ? -0.13 : clamp(this.pitch + this.gazePitch + this.restPitch, -1.25, 1.15);
    if (this.isThirdPerson() && !this.instrument?.active) {
      const pose = this.cameraCtrl.computePose({
        playerX: this.x,
        playerY: this.viewFeetY,
        playerZ: this.z,
        yaw,
        pitch,
        dt,
        raycast: this.scene.raycastCamera,
        terrainHeight: (x, z) => this.walkHeight(x, z),
        instant: dt === 0 || this.reduceMotion.matches,
      });
      cam.position.copy(pose.position);
      cam.lookAt(pose.lookTarget);
      return;
    }
    cam.position.set(this.x - Math.sin(yaw) * this.push, this.viewFeetY + this.eye + this.bob - this.landingDip, this.z + this.lean - Math.cos(yaw) * this.push);
    cam.rotation.set(pitch, yaw, 0, "YXZ");
  }
  clear() {
    this.keys.clear();
    this.touch.clear();
    this.speed = 0;
    this.sprinting = false;
    this.sprintPointerId = null;
    this.releaseStick();
  }
  syncSprintButton() {
    this.sprintButton.setAttribute("aria-pressed", String(this.sprinting || this.stickSprint));
  }
  releaseStick() {
    this.stickId = null;
    this.stickFullAt = null;
    this.stickSprint = false;
    this.joy.x = this.joy.y = 0;
    this.stick.classList.remove("stick-active");
    this.stick.style.left = "";
    this.stick.style.top = "";
    this.stickKnob.style.transform = "";
    this.syncSprintButton();
  }
  moveStick(e) {
    const maxRadius = 46;
    const ox = this.stickOrigin[0], oy = this.stickOrigin[1];
    const rawDx = e.clientX - ox, rawDy = e.clientY - oy;
    const dx = rawDx / maxRadius;
    const dy = rawDy / maxRadius;
    const distance = Math.hypot(dx, dy);
    const power = clamp((distance - .12) / .88, 0, 1);
    const direction = distance ? power / distance : 0;
    this.joy = { x: dx * direction, y: dy * direction };
    this.stickKnob.style.transform = "translate(" + (this.joy.x * 34) + "px," + (this.joy.y * 34) + "px)";
    this.stick.style.setProperty("--stick-angle", (distance ? Math.atan2(dx, -dy) : 0) + "rad");
    const keepSprint = this.stickSprint ? power > .82 : power > .92;
    if (keepSprint) {
      this.stickFullAt ??= this.time;
    } else {
      this.stickFullAt = null;
      this.stickSprint = false;
      this.syncSprintButton();
    }
  }
  bind() {
    const on = (el, type, fn, opts = {}) =>
      el.addEventListener(type, fn, {
        ...opts,
        signal: this.controller.signal,
      });
    const canvas = this.scene.renderer.domElement;
    for (const type of ["pointerdown", "pointerenter", "touchstart", "touchmove", "focusin"]) {
      on(this.gameScreen, type, () => this.wakeHud(), { passive: true });
    }
    // Prevent iOS Safari two-finger / long-press text selection, copy callout, and pinch gestures in-world.
    for (const type of ["selectstart", "contextmenu", "gesturestart", "gesturechange", "gestureend"]) {
      on(this.gameScreen, type, (e) => {
        if (e.target?.closest?.("input, textarea, dialog")) return;
        e.preventDefault();
      });
    }
    on(this.gameScreen, "touchstart", (e) => {
      if (!this.running || e.target?.closest?.("input, textarea, dialog, .card-controls, #instrument")) return;
      if (e.touches.length > 1 || e.target === canvas || e.target?.closest?.("#act, .movement-actions")) {
        e.preventDefault();
      }
    }, { passive: false });
    on(this.reduceMotion, "change", () => {
      if (!this.reduceMotion.matches) return;
      this.bob = 0;
      this.landingDip = 0;
      this.updateFov(baseFov, 0, true);
      this.pose();
      if (!this.running) this.renderPreview();
    });
    on(window, "keydown", (e) => {
      if (!this.running || this.instrument.active || this.cardPicker.active || e.defaultPrevented) return;
      if (e.target?.closest?.("input, textarea, [contenteditable]")) return;
      if (this.companionFocus.session) {
        if (e.code === "Escape") { e.preventDefault(); this.endFocus(true); }
        else if (e.code === "KeyC" && !e.repeat) { e.preventDefault(); this.nextFocusShot(); }
        return;
      }
      if (this.social?.key(e, true)) return;
      if (e.code === "AltLeft" || e.code === "AltRight") {
        e.preventDefault();
        if (!e.repeat) this.releaseCursor();
        return;
      }
      if (e.code === "KeyV" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (!e.repeat) this.toggleCameraView();
        return;
      }
      if (e.code === "KeyG" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (!e.repeat && !this.inWaterfallRealm()) this.goalHud?.follow();
        return;
      }
      if (e.code === "KeyM" && !e.ctrlKey && !e.metaKey) {
        if (!e.repeat) this.onMap?.();
        return;
      }
      if (e.code === "KeyT" && !e.ctrlKey && !e.metaKey) {
        if (!e.repeat) this.cycleAtmosphere();
        return;
      }
      if (e.code === "KeyP" && !e.ctrlKey && !e.metaKey) {
        if (!e.repeat) this.capturePhoto();
        return;
      }
      if (e.code === "Space" && document.pointerLockElement !== canvas && e.target.closest?.("button")) return;
      if (
        [
          "ArrowUp",
          "ArrowDown",
          "ArrowLeft",
          "ArrowRight",
          "Space",
          "Tab",
        ].includes(e.code)
      ) {
        if (e.code !== "Tab") e.preventDefault();
      }
      if (e.code === "Escape") {
        e.preventDefault();
        if (this.conchPlayback) this.stopConch();
        else if (this.gesture) this.endGesture();
        else this.onPause();
        return;
      }
      if (moves.has(e.code)) this.endGesture();
      if (e.code === "KeyE" && !e.repeat) this.interact();
      if (e.code === "KeyF" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) {
        e.preventDefault();
        this.pickup();
      }
      if (e.code === "KeyQ" && !e.repeat && this.inWaterfallRealm()) {
        this.scene.secretRealm?.cycleWaterLevelRemote?.(this.playerRealmPosition());
      }
      if (e.code === "KeyR" && !e.repeat && this.inWaterfallRealm()) {
        this.scene.secretRealm?.rescueToMidBridge?.(target => this.placeRealmPlayer(target));
      }
      if (e.code === "Space" && !e.repeat) this.jump();
      this.keys.add(e.code);
    });
    on(window, "keyup", (e) => {
      if (this.social?.key(e, false)) return;
      if (e.code === "AltLeft" || e.code === "AltRight") {
        e.preventDefault();
        if (this.running && !this.instrument.active && !this.cardPicker.active && this.cursorFree) this.captureCursor();
      }
      this.keys.delete(e.code);
    });
    on(document, "pointerlockchange", () => {
      if (document.pointerLockElement === canvas) {
        this.locked = true;
        this.lockedAt = performance.now();
        if (!this.running || this.cursorFree) {
          this.unlockExpected = true;
          document.exitPointerLock();
        }
      } else if (this.locked) {
        const expected = this.unlockExpected;
        this.unlockExpected = false;
        this.locked = false;
        if (this.running && !this.cursorFree && !expected) this.onPause();
      }
    });
    on(document, "mousemove", (e) => {
      const pointerLocked = document.pointerLockElement === canvas;
      if (this.running && !pointerLocked) this.wakeHud();
      if (this.running && !this.cursorFree && pointerLocked) {
        // Ignore OS/browser pointer-lock transition spikes that cause sudden camera whips.
        if (performance.now() - (this.lockedAt || 0) < 60 && (Math.abs(e.movementX) > 160 || Math.abs(e.movementY) > 160)) return;
        this.look(clamp(e.movementX, -220, 220), clamp(e.movementY, -220, 220), 0.0021);
      }
    });
    on(this.gameScreen, "click", (e) => {
      if (e.detail === 0) return;
      const button = e.target.closest?.("button");
      if (button && !button.closest(".valley-picker, #card-inspector")) button.blur();
    });
    on(canvas, "pointerdown", (e) => {
      if (this.running) this.clearFocus();
      if (!this.running || this.instrument.active || this.cardPicker.active || document.pointerLockElement === canvas) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const mobile = document.body.classList.contains("touch");
      if (e.pointerType === "mouse" && !e.altKey && !mobile && canvas.requestPointerLock) {
        this.captureCursor();
        return;
      }
      if (mobile && e.clientX < innerWidth * .50) {
        if (this.stickId !== null) return;
        this.stickId = e.pointerId;
        const rect = this.stick.getBoundingClientRect();
        const ox = rect.width ? rect.left + rect.width * 0.5 : 86;
        const oy = rect.height ? rect.top + rect.height * 0.5 : innerHeight - 98;
        this.stickOrigin = [ox, oy];
        this.stick.classList.add("stick-active");
        this.moveStick(e);
      } else {
        if (this.touch.size) return;
        this.touch.set(e.pointerId, [e.clientX, e.clientY]);
      }
      if (e.isTrusted) canvas.setPointerCapture(e.pointerId);
    });
    on(canvas, "pointermove", (e) => {
      if (this.running && e.pointerId === this.stickId) {
        this.wakeHud();
        this.moveStick(e);
        return;
      }
      const p = this.touch.get(e.pointerId);
      if (!p || !this.running || document.pointerLockElement === canvas) return;
      this.wakeHud();
      this.look(
        e.clientX - p[0],
        e.clientY - p[1],
        e.pointerType === "mouse" ? 0.0035 : 0.004,
      );
      p[0] = e.clientX;
      p[1] = e.clientY;
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
      on(canvas, type, (e) => {
        if (this.stickId === e.pointerId) this.releaseStick();
        this.touch.delete(e.pointerId);
      });
    on(this.gameScreen, "wheel", (e) => {
      if (!this.running || this.instrument.active || this.cardPicker.active || this.companionFocus.session || this.dialog.open) return;
      if (e.target?.closest?.("input, textarea, [contenteditable], dialog, .valley-picker")) return;
      e.preventDefault();
      this.adjustCameraZoom(e.deltaY);
    }, { passive: false });
    let actTouchedAt = -Infinity;
    on(this.act, "pointerdown", (e) => {
      if (e.pointerType !== "touch" || !this.running) return;
      e.preventDefault();
      actTouchedAt = performance.now();
      this.interact(true);
    });
    on(this.act, "click", () => {
      if (performance.now() - actTouchedAt < 450) return;
      this.interact(document.body.classList.contains("touch"));
    });
    if (this.actPickup) {
      let pickupTouchedAt = -Infinity;
      on(this.actPickup, "pointerdown", (e) => {
        if (e.pointerType !== "touch" || !this.running) return;
        e.preventDefault();
        pickupTouchedAt = performance.now();
        this.pickup(true);
      });
      on(this.actPickup, "click", () => {
        if (performance.now() - pickupTouchedAt < 450) return;
        this.pickup(document.body.classList.contains("touch"));
      });
    }
    on(this.sprintButton, "pointerdown", (e) => {
      if (!this.running || this.sprintPointerId !== null) return;
      e.preventDefault();
      this.sprintPointerId = e.pointerId;
      this.sprinting = true;
      this.syncSprintButton();
      if (e.isTrusted) this.sprintButton.setPointerCapture(e.pointerId);
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
      on(this.sprintButton, type, (e) => {
        if (e.pointerId !== this.sprintPointerId) return;
        this.sprintPointerId = null;
        this.sprinting = false;
        this.syncSprintButton();
      });
    for (const type of ["keydown", "keyup"]) on(this.sprintButton, type, e => {
      if (!this.running || !["Space", "Enter"].includes(e.code)) return;
      e.preventDefault();
      e.stopPropagation();
      this.sprinting = type === "keydown" || this.sprintPointerId !== null;
      this.syncSprintButton();
    });
    on(this.jumpButton, "pointerdown", (e) => {
      if (!this.running) return;
      e.preventDefault();
      this.jump();
    });
    // Keyboard and assistive-technology activation also work on the mobile button.
    on(this.jumpButton, "click", (e) => {
      if (e.detail === 0) this.jump();
    });
    on(window, "resize", () => {
      this.scene.resize();
      if (this.instrument.active) this.instrument.syncHeld();
      this.scene.render(this.time, 0, 0);
      this.positionResidentNote();
      this.updateInteractionAnchor(this.resolveInteractable(), this.resolvePickup(), 0);
    });
    on(screen.orientation || window, "change", () => {
      if (this.running) this.onPause();
    });
    const wakePacer = () => this.framePacer.markActivity(performance.now());
    for (const ev of ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "touchmove"]) {
      on(window, ev, wakePacer, { passive: true });
    }
    on(document, "visibilitychange", () => {
      this.framePacer.setTabHidden(document.hidden);
      if (document.hidden) {
        cancelAnimationFrame(this.frame);
        this.frame = 0;
        if (this.running) this.onPause("", { keepAudio: false });
        else {
          this.audioPaused = true;
          this.audio.pause();
          this.music.fadeOutAll();
        }
      } else {
        this.framePacer.markActivity(performance.now());
        if (!this.running && this.started && !this.disposed && !this.contextLost && !this.frame) {
          this.last = performance.now();
          this.frame = requestAnimationFrame(this.tick);
        }
      }
    });
    on(window, "blur", () => {
      if (this.running) this.onPause();
    });
    on(canvas, "webglcontextlost", (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.scene.performanceCapture.dispose();
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      if (this.running) this.onPause("图形环境已中断。请返回入口并重新进入。");
    });
  }
  setLookSensitivity(value) {
    this.lookSensitivity = clamp(Number(value) || 1, 0.4, 2.4);
    this.options.lookSensitivity = this.lookSensitivity;
    return this.lookSensitivity;
  }
  look(dx, dy, k) {
    if (this.fishing.phase === "caught" || this.companionFocus.session) return;
    const scale = k * this.lookSensitivity;
    if (Math.hypot(dx, dy) * scale > .016) this.endGesture();
    this.yaw = (this.yaw - dx * scale) % (2 * Math.PI);
    this.pitch = clamp(this.pitch - dy * scale, -1.32, 1.3);
    this.lastLookAt = this.time;
  }
  clearFocus() {
    const active = document.activeElement;
    if (active instanceof HTMLElement && this.gameScreen.contains(active)) active.blur();
  }
  captureCursor() {
    if (this.companionFocus.session || this.cardPicker.active) return;
    if (!this.running) return;
    this.clearFocus();
    this.cursorFree = false;
    this.updateCursor();
    const canvas = this.scene.renderer.domElement;
    if (document.body.classList.contains("touch") || !canvas.requestPointerLock)
      return;
    const fallback = () => {
      if (!this.running || this.cursorFree || this.guidedDrag) return;
      this.guidedDrag = true;
      this.hint.textContent = "拖动画面环顾 · M 地图 · Esc 暂停";
      this.hintUntil = this.time + 6;
    };
    try {
      const request = canvas.requestPointerLock();
      request?.catch(fallback);
    } catch {
      fallback();
    }
  }
  releaseCursor() {
    if (!this.running || document.body.classList.contains("touch")) return;
    if (this.cursorFree) return;
    this.wakeHud();
    this.cursorFree = true;
    this.clear();
    if (document.pointerLockElement === this.scene.renderer.domElement) {
      this.unlockExpected = true;
      document.exitPointerLock();
    }
    this.updateCursor();
  }
  toggleCursor() {
    if (!this.running || document.body.classList.contains("touch")) return;
    if (this.cursorFree) {
      this.captureCursor();
      return;
    }
    this.releaseCursor();
  }
  updateCursor() {
    const free = this.running && this.cursorFree;
    document.body.classList.toggle("cursor-free", free);
    this.cursorHint.hidden = !free || this.instrument.active || this.cardPicker.active;
    this.cursorHint.textContent = free
      ? "按住 Alt 使用鼠标 · 松开或点击场景继续环顾"
      : "";
  }
  jump() {
    if (this.companionFocus.session) return;
    if (!this.running || this.fishing.phase === "caught") return;
    this.endGesture();
    if (this.swimCtrl?.swimming) {
      this.verticalSpeed = Math.max(this.verticalSpeed, this.swimCtrl.cfg.vaultImpulse);
      this.grounded = false;
      this.audio.waterJump(true);
      return;
    }
    if (!this.grounded) return;
    if (this.isStandingInWater()) this.audio.waterJump(false);
    this.social?.stand();
    this.sitting = false;
    this.setListening(false);
    this.feetY = this.walkHeight(this.x, this.z);
    this.verticalSpeed = 5.2;
    this.grounded = false;
    this.jumpButton.setAttribute("aria-pressed", "true");
    this.stepDist = 0;
  }
  fits(x, z) {
    if (!canTraverse(x, z)) return false;
    return !this.collidersAt(x, z).some(([cx, cz, r]) => (cx - x) ** 2 + (cz - z) ** 2 < r * r);
  }
  collidersAt = (x, z) => {
    const nearby = this.collisionGrid.get(cellKey(cellIndex(x), cellIndex(z))) || noColliders;
    return nearby.every(this.scene.isColliderActive) ? nearby : nearby.filter(this.scene.isColliderActive);
  };
  fitsPosition = (x, z) => this.fits(x, z);
  canStep = (x, z) => {
    if (!canTraverse(x,z)) return false;
    const lakeDeck = boardwalkDeck(this.x, this.z);
    if (lakeDeck !== null && boardwalkDeck(x,z) === null && this.feetY >= lakeDeck - .16 &&
      ![lakeBoardwalk.points[0], lakeBoardwalk.points.at(-1)].some(([ax, az]) => Math.hypot(x-ax,z-az) < 1.3)) return false;
    const deck = canopyDeck(this.x,this.z);
    // Handrails stop the player at raised edges and leave the ground-level entry open.
    return deck === null || this.feetY < deck - .28 ||
      deck - ground(this.x,this.z) < .54 || canopyDeck(x,z) !== null;
  };
  fitsStep = (x, z) => this.canStep(x,z) && this.fits(x,z);
  moveRealmStep(dx, dz) {
    let nx = this.x + dx;
    let nz = this.z + dz;
    const constrained = this.scene.secretRealm.constrainPosition?.(nx, nz, this.feetY);
    if (constrained) {
      nx = constrained.x;
      nz = constrained.z;
    }
    const floor = this.scene.secretRealm.sampleFloorY(nx, nz, this.feetY);
    this.x = nx;
    this.z = nz;
    if (this.grounded && (floor === null || this.feetY - floor > .65)) this.grounded = false;
    else if (this.grounded) this.feetY = floor;
  }
  moveStep(dx, dz) {
    this.scene.ensureWalkReady(this.x + dx, this.z + dz);
    [this.x, this.z] = slideStep(this.x, this.z, dx, dz, this.fitsStep, this.collidersAt, this.canStep);
  }
  inWaterfallRealm() { return this.scene?.secretRealm?.isActive() === true; }
  playerRealmPosition() { return this.realmPosition.set(this.x, this.feetY, this.z); }
  nearWaterfallVeil() {
    return this.inEchoCave && this.playerRealmPosition().distanceTo(veilPosition) <= 2.8;
  }
  async enterWaterfallRealm() {
    const scene = this.scene;
    if (this.enteringRealm) return;
    this.enteringRealm = true;
    try {
      const realm = await scene.loadSecretRealm({
        onRealmToggle: (active, detail) => {
          if (!active) {
            const x = detail.returnToWaterfallTop ? echoCave.endX + 4.5 : echoCave.endX - 1;
            const z = echoCave.z;
            this.placeRealmPlayer({ x, y: walkHeight(x, z), z });
          }
          this.veilTransition = 1;
          this.audio.setWaterVeil(1);
        },
        onNetworkEvent: (type, data) => this.social?.event(type, data),
        onClimaxReward: () => this.showDiscovery(waterfallRealm.name, "古灯已获得星核的祝福"),
        onStatusHint: text => { this.hint.textContent = text; this.hintUntil = this.time + 4; },
      });
      if (!realm || !this.running || scene !== this.scene || !this.nearWaterfallVeil()) return;
      realm.store.applyRemoteSnapshot(this.realmSnapshot);
      for (const event of this.realmEvents.values()) this.applyRealmEvent(event);
      this.realmEvents.clear();
      this.realmSnapshot = null;
      this.social?.stand();
      this.sitting = false;
      this.endGesture();
      this.stopConch();
      this.setListening(false);
      const position = this.playerRealmPosition();
      realm.enter(position);
      this.placeRealmPlayer(position);
      this.yaw = 0;
      this.pitch = 0;
      this.veilNotes = 0;
      this.updateNavigation(false);
    } catch (error) {
      console.warn("Waterfall realm unavailable", error);
    } finally {
      this.enteringRealm = false;
    }
  }
  placeRealmPlayer({ x, y, z }) {
    Object.assign(this, { x, feetY: y, z, verticalSpeed: 0, grounded: true });
    this.updateSecretRealm();
  }
  syncRealm(message) {
    this.jamSync.applyServerSync(message);
    if (message?.type === "weather-rejected") {
      const now = Date.now();
      if (Number.isFinite(message.remainingMs)) this.weatherCooldownUntil = now + message.remainingMs;
      if (Number.isFinite(message.weatherState?.peerCount)) this.serverPeerCount = message.weatherState.peerCount;
      if (message.weatherState?.current) this.setWeather(message.weatherState.current, { fromRemote: true });
      const sec = Math.max(1, Math.ceil((message.remainingMs || 0) / 1000));
      this.showDiscovery("切换天气冷却中", `房间人数超过 3 人，请等待 ${sec} 秒后再切换天气`);
      return;
    }
    if (message?.weatherState) {
      const now = Date.now();
      if (Number.isFinite(message.weatherState.peerCount)) this.serverPeerCount = message.weatherState.peerCount;
      this.weatherCooldownUntil = Number.isFinite(message.weatherState.cooldownMs) && message.weatherState.cooldownMs > 0
        ? now + message.weatherState.cooldownMs
        : 0;
      if (message.weatherState.current && message.weatherState.current !== this.save.data.weather.current) {
        this.setWeather(message.weatherState.current, { fromRemote: true });
      }
    }
    if (!message.realmState) return;
    if (this.scene.secretRealm) this.scene.secretRealm.store.applyRemoteSnapshot(message.realmState);
    else {
      this.realmSnapshot = message.realmState;
      this.realmEvents.clear();
    }
  }
  applyRealmEvent(event) {
    const store = this.scene.secretRealm?.store;
    if (!store) {
      this.realmEvents.set([event.type, event.mirrorId ?? event.brazierId ?? event.seal].join(":"), event);
      return;
    }
    const remote = { fromRemote: true };
    if (event.type === "realm-water") store.setWaterLevel(event.level, remote);
    if (event.type === "realm-mirror") store.rotateMirror(event.mirrorId, 0, { ...remote, absoluteAngle: event.angle });
    if (event.type === "realm-brazier") store.lightBrazier(event.brazierId, remote);
    if (event.type === "realm-seal") store.unlockSeal(event.seal, remote);
    if (event.type === "realm-star-chamber") store.openStarChamber(remote);
  }
  shareInstrumentNote(midi, instrument) {
    if (instrument !== "handpan") {
      this.social?.event("instrument-note", { midi, instrument });
      return;
    }
    const hit = this.jamSync.registerLocalHit(midi);
    if (!hit) return;
    this.social?.event("instrument-note", { midi, instrument, ...(this.jamSync.synced ? { beat: hit.beat } : {}) });
    if (this.inWaterfallRealm()) {
      const note = this.scene.secretRealm.onHandpanNote(midi, this.playerRealmPosition());
      if (note?.status === "echo-primed" && this.audio.ctx) {
        this.audio.playNoteAt(midi, instrument, this.audio.ctx.currentTime + (note.targetMs - Date.now()) / 1000, { gainScale: .32 });
      }
    } else if (this.nearWaterfallVeil() && ++this.veilNotes >= 3) this.enterWaterfallRealm();
  }
  updateSecretRealm() {
    this.secretRealm = this.inWaterfallRealm() ? waterfallRealm : secretRealmAt(this.x,this.z,this.feetY);
    this.inEchoCave = this.secretRealm?.id === "echo-cave";
    if (!this.nearWaterfallVeil()) this.veilNotes = 0;
    this.updateAcousticZone();
  }
  updateAcousticZone(x = this.x, z = this.z, touring = false) {
    const { camp, weather } = this.save.data;
    const [fireX, fireZ] = campPoints.fire;
    const rainy = weather.current === "rain" || weather.current === "thunder";
    const zone = !touring && (this.inEchoCave || this.inWaterfallRealm()) ? "cave" :
      (this.listening && this.listeningSpot === "bridge") || bridgeDeck(x, z) !== null ? "bridge" :
      rainy && camp.campfire === "rain-shelter" && Math.hypot(x - fireX, z - fireZ) < 3.2 ? "shelter" : "open";
    if (this.acousticZone !== zone) {
      this.acousticZone = zone;
      this.audio.setAcousticZone(zone);
    }
    this.audio.setCorridorAcoustic?.(this.inWaterfallRealm() ? null : corridorZone(x, z));
  }
  setListening(listening, spot = "bridge") {
    if (this.listening === listening && (!listening || spot === this.listeningSpot)) return;
    this.listening = listening;
    this.listeningSpot = listening ? spot : null;
    this.gameScreen.classList.toggle("listening", listening);
    this.listeningElapsed = 0;
    this.soundAt = this.time;
    if (listening && spot === "bridge") recordVisitMoment(this.save, "bridge-listen");
  }
  realmActionEntry(kind = "interact") {
    const position = this.playerRealmPosition();
    const action = this.scene.secretRealm?.findInteraction?.(position);
    if (!action) return null;
    const isPickup = action.kind === "pickup" || /拾取/.test(action.label || "");
    if ((kind === "pickup") !== isPickup) return null;
    return {
      id: isPickup ? "realm-pickup" : "realm-action",
      kind,
      label: action.label,
      icon: isPickup ? "forage" : "sparkle",
      anchor: action.anchor,
      run: () => {
        const realm = this.scene.secretRealm;
        const point = this.playerRealmPosition();
        const result = realm.interact(point);
        if (result?.type === "echo-strike") {
          this.audio.playNote(result.midi, "handpan");
          if (result.result?.status === "echo-primed" && this.audio.ctx) {
            this.audio.playNoteAt(result.midi, "handpan", this.audio.ctx.currentTime + 1.2, { gainScale: .35 });
          } else if (result.result?.status === "chord-unlocked") {
            this.audio.playNote(74, "handpan");
          }
        }
        if (result && realm.isActive() && (point.x !== this.x || point.y !== this.feetY || point.z !== this.z)) this.placeRealmPlayer(point);
        return !!result;
      },
    };
  }
  resolveInteractable() {
    if (this.instrument.active || this.cardPicker.active || (!this.grounded && this.fishing.phase !== "caught")) return null;
    if (this.inWaterfallRealm()) return this.realmActionEntry("interact");
    return this.registry.resolveInteractable(this);
  }
  resolvePickup() {
    if (this.instrument.active || this.cardPicker.active || (!this.grounded && this.fishing.phase !== "caught")) return null;
    if (this.inWaterfallRealm()) return this.realmActionEntry("pickup");
    return this.registry.resolvePickup(this);
  }
  interaction() {
    return this.resolveInteractable();
  }
  interact(touch = false) {
    if (!this.running || this.companionFocus.session) return false;
    const entry = this.resolveInteractable();
    if (!entry?.id) return false;
    if (entry.run(this) === false) return false;
    this.wakeHud();
    if (touch) navigator.vibrate?.(12);
    this.act.classList.remove("act-pressed");
    void this.act.offsetWidth;
    this.act.classList.add("act-pressed");
    this.actPressedUntil = this.time + .35;
    this.updateHud();
    return true;
  }
  pickup(touch = false) {
    if (!this.running || this.companionFocus.session) return false;
    const entry = this.resolvePickup();
    if (!entry?.id) return false;
    if (entry.run(this) === false) return false;
    this.wakeHud();
    if (touch) navigator.vibrate?.(12);
    if (this.actPickup) {
      this.actPickup.classList.remove("act-pressed");
      void this.actPickup.offsetWidth;
      this.actPickup.classList.add("act-pressed");
      this.actPickupPressedUntil = this.time + .35;
    }
    this.updateHud();
    return true;
  }
  openCardStand(drawnCard) {
    if (!this.running || this.cardPicker.active) return;
    const canvas = this.scene.renderer.domElement;
    this.cardStandCursor = { free: this.cursorFree, locked: document.pointerLockElement === canvas };
    this.instrument.setActive(false);
    this.scene.hideHeldInstrument();
    this.endGesture();
    this.stopConch();
    this.setListening(false);
    this.clear();
    this.cursorFree = true;
    if (this.cardStandCursor.locked) {
      this.unlockExpected = true;
      document.exitPointerLock();
    }
    this.gameScreen.classList.add("inspecting-card");
    this.cardPicker.open(drawnCard ? 0 : this.scene.forageCamp.pickStandCard(this.scene.camera), drawnCard);
    this.updateCursor();
  }
  closeCardStand(immediate = false) {
    if (!this.cardPicker.active) {
      if (immediate) this.scene.cardInspector.hide();
      return;
    }
    this.cardPicker.close(immediate);
    this.gameScreen.classList.remove("inspecting-card");
    this.clear();
    this.cursorFree = this.cardStandCursor.free;
    const restoreLock = this.cardStandCursor.locked;
    this.cardStandCursor = null;
    this.updateCursor();
    if (!immediate) {
      this.updateHud();
      if (restoreLock) this.captureCursor();
      else if (!this.act.hidden) this.act.focus({ preventScroll: true });
    }
  }
  wakeHud() {
    this.hudActiveUntil = this.time + 4.5;
    this.gameScreen.classList.remove("hud-idle");
  }
  showDiscovery(title, note) {
    this.wakeHud();
    this.discovery.textContent = title + "\n" + note;
    this.discovery.hidden = false;
    this.discoveryUntil = this.time + 4.8;
  }
  resizeMinimap() {
    this.minimapPoint = drawMap(this.minimap, null, false, { compact: true }).point;
    this.updateMinimap();
  }
  updateMinimap() {
    const point = this.minimapPoint;
    if (!point) return;
    const hidden = this.inWaterfallRealm();
    if (this.minimapPlayer.hidden !== hidden) this.minimapPlayer.hidden = hidden;
    if (hidden || (this.lastMinimapPoint === point && this.lastMinimapX === this.x &&
        this.lastMinimapZ === this.z && this.lastMinimapYaw === this.yaw)) return;
    const [x, y] = point(this.x, this.z);
    this.lastMinimapPoint = point;
    this.lastMinimapX = this.x;
    this.lastMinimapZ = this.z;
    this.lastMinimapYaw = this.yaw;
    this.minimapPlayer.style.transform =
      `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(${-this.yaw}rad)`;
  }
  updateHud(dt = 0) {
    this.updateMinimap();
    if (this.inWaterfallRealm()) {
      if (this.goalHud) this.goalHud.goalCard.hidden = true;
    } else this.goalHud?.update();
    const entry = this.resolveInteractable();
    const pickupEntry = this.resolvePickup();
    this.nearestInteractable = entry;
    this.nearestPickup = pickupEntry;
    const action = entry?.id || "";
    if (action !== this.act.dataset.action) {
      this.act.classList.remove("act-pressed");
      this.act.dataset.action = action;
    }
    if (this.act.hidden !== !action) this.act.hidden = !action;
    const label = entry?.label ?? "";
    if (this.actLabel.textContent !== label) {
      this.actLabel.textContent = label;
      this.act.setAttribute("aria-label", label);
    }
    if (this.actIcon.dataset.icon !== (entry?.icon ?? "")) {
      this.actIcon.dataset.icon = entry?.icon ?? "";
      this.actIcon.innerHTML = entry ? icon(entry.icon) : "";
    }
    if (this.time >= this.actPressedUntil) this.act.classList.remove("act-pressed");
    if (this.actPickup) {
      const pickupAction = pickupEntry?.id || "";
      if (pickupAction !== this.actPickup.dataset.action) {
        this.actPickup.classList.remove("act-pressed");
        this.actPickup.dataset.action = pickupAction;
      }
      if (this.actPickup.hidden !== !pickupAction) this.actPickup.hidden = !pickupAction;
      const pickupLabel = pickupEntry?.label ?? "";
      if (this.actPickupLabel && this.actPickupLabel.textContent !== pickupLabel) {
        this.actPickupLabel.textContent = pickupLabel;
        this.actPickup.setAttribute("aria-label", pickupLabel);
      }
      if (this.actPickupIcon && this.actPickupIcon.dataset.icon !== (pickupEntry?.icon ?? "")) {
        this.actPickupIcon.dataset.icon = pickupEntry?.icon ?? "";
        this.actPickupIcon.innerHTML = pickupEntry ? icon(pickupEntry.icon) : "";
      }
      if (this.time >= this.actPickupPressedUntil) this.actPickup.classList.remove("act-pressed");
    }
    const anyPrompt = Boolean(entry || pickupEntry);
    if (anyPrompt) this.wakeHud();
    this.gameScreen.classList.toggle("hud-idle", this.time > this.hudActiveUntil &&
      !anyPrompt && !this.instrument.active && !this.cursorFree &&
      !this.dialog.open && !this.hud.matches(":hover"));
    this.updateInteractionAnchor(entry, pickupEntry, dt);
    this.updateBearing(dt);
    if (action === "skipFish") {
      this.scene.clearObservation();
      this.updateFocus(entry || pickupEntry);
      this.updateNavigation();
      return;
    }
    let nearest = null, distance = 14;
    for (const site of sites) {
      const toSite = Math.hypot(this.x - site.x, this.z - site.z);
      if (toSite < distance) {
        nearest = site;
        distance = toSite;
      }
    }
    if (!this.inWaterfallRealm() && nearest && this.grounded && distance <= nearest.radius && discoverySites.includes(nearest) && !this.discovered.has(nearest.id)) {
      this.discovered.add(nearest.id);
      this.save.data.discoveredSites = [...this.discovered];
      this.save.schedule();
      this.showDiscovery(nearest.name, nearest.note);
    } else if (!this.inWaterfallRealm() && this.grounded && this.speed < 0.75) {
      const life = this.scene.observe(this.scene.camera, this.observed, dt);
      if (life) {
        this.observed.add(life);
        this.record(life, 2);
        this.completedFocusUntil = this.time + .36;
        this.audio.playNote(88, "kalimba");
        this.showDiscovery("观察到 · " + species[life].name, species[life].note);
      }
    } else if (dt > 0) this.scene.clearObservation();
    if (dt > 0 && !this.inWaterfallRealm()) this.observeScenery(nearest, distance, dt);
    if (!this.discovery.hidden && this.time >= this.discoveryUntil) this.discovery.hidden = true;
    const place = this.secretRealm?.name ?? nearest?.name ?? "山林小径";
    if (this.name.textContent !== place) this.name.textContent = place;
    const landmark = this.secretRealm ?? (nearest && distance <= nearest.radius ? nearest : null);
    if (!landmark) this.lastBannerPlace = null;
    if (landmark && this.grounded && landmark.id !== this.lastBannerPlace) {
      this.lastBannerPlace = landmark.id;
      this.banner.querySelector(".site-banner-title").textContent = landmark.name;
      this.banner.querySelector(".site-banner-sub").textContent = landmark.note;
      this.banner.hidden = true;
      this.banner.classList.remove("banner-leaving");
      void this.banner.offsetWidth;
      this.banner.hidden = false;
      this.bannerUntil = this.time + 2.4;
      this.wakeHud();
    }
    if (!this.banner.hidden && this.time >= this.bannerUntil) this.banner.classList.add("banner-leaving");
    if (!this.banner.hidden && this.time >= this.bannerUntil + .56) this.banner.hidden = true;
    this.updateFocus(entry || pickupEntry);
    this.updateNavigation();
  }
  updateBearing(dt = 0) {
    const heading = -this.yaw;
    const angle = this.needleAngle ?? heading;
    const delta = Math.atan2(Math.sin(heading - angle), Math.cos(heading - angle));
    this.needleAngle = this.reduceMotion.matches || !dt ? heading : angle + delta * blend(12, dt);
    this.needle.style.transform = "rotate(" + (this.needleAngle * 180 / Math.PI) + "deg)";
    const weather = weatherLabels[this.save.data.weather.current] ?? weatherLabels.sunny;
    const bearing = this.scene.getAtmosphere().name + " · " + weather;
    if (this.bearing.textContent !== bearing) this.bearing.textContent = bearing;
  }
  updateFocus(entry) {
    const { progress } = this.scene.getObservationState();
    const complete = this.time < this.completedFocusUntil;
    this.crosshair.classList.toggle("crosshair-ready", Boolean(entry));
    this.crosshair.classList.toggle("crosshair-moving", !entry && this.speed > .35);
    this.crosshair.classList.toggle("crosshair-focus", complete || progress > .02);
    this.crosshair.classList.toggle("focus-complete", complete);
    this.focusRing.style.strokeDashoffset = complete ? 0 : 1 - progress;
  }
  projectAnchor(point) {
    const camera = this.scene.camera;
    const vector = this.projection.fromArray(point);
    this.cameraPoint.copy(vector).applyMatrix4(camera.matrixWorldInverse);
    vector.project(camera);
    return vector;
  }
  setNavTarget(spec) {
    const next = normalizeNavTarget(spec, this.save.data);
    if (spec && !next) return false;
    this.save.data.navTarget = next;
    this.save.schedule();
    this.updateNavigation(false);
    return true;
  }
  updateNavigation(arrive = true) {
    const nav = this.save.data.navTarget;
    const shown = Boolean(nav && !this.inWaterfallRealm() && this.running && !this.instrument.active && !this.dialog.open);
    this.navGuide.hidden = this.navMarker.hidden = !shown;
    if (!shown) return;
    const destination = navigationPoint(nav, this.scene.residentPositions);
    const dx = destination.x - this.x, dz = destination.z - this.z;
    const distance = Math.hypot(dx, dz);
    if (arrive && !nav.goal && this.grounded && distance < arrivalRadius(nav)) {
      this.audio.playNote(81, "kalimba", .48);
      this.showDiscovery("已到达 · " + nav.label, "一路走来，这里可以慢慢看。" );
      this.setNavTarget(null);
      return;
    }
    if (this.navName.textContent !== nav.label) {
      this.navName.textContent = nav.label;
      this.navGuide.setAttribute("aria-label", "取消导航目标：" + nav.label);
    }
    const meters = mapDistance(distance);
    if (this.navMeters !== meters) {
      this.navMeters = meters;
      this.navDistances[0].textContent = `约 ${meters} 米`;
      this.navDistances[1].textContent = `${meters} 米`;
    }
    const angle = Math.atan2(dx, -dz) + this.scene.camera.rotation.y;
    this.navGuide.style.setProperty("--nav-angle", angle + "rad");
    const ndc = this.projectAnchor([destination.x, this.walkHeight(destination.x, destination.z) + 1.65, destination.z]);
    const width = this.holder.clientWidth || innerWidth, height = this.holder.clientHeight || innerHeight;
    const behind = this.cameraPoint.z >= 0 || ndc.z > 1;
    const touch = document.body.classList.contains("touch");
    const bounds = { left: 48, right: width - 48, top: width < 760 ? 128 : 86, bottom: height - (touch ? 175 : 84) };
    const projectedX = (ndc.x + 1) * width / 2, projectedY = (1 - ndc.y) * height / 2;
    const edge = behind || !Number.isFinite(projectedX + projectedY) || projectedX < bounds.left || projectedX > bounds.right ||
      projectedY < bounds.top || projectedY > bounds.bottom;
    let x = projectedX, y = projectedY;
    const centerX = width / 2, centerY = (bounds.top + bounds.bottom) / 2;
    if (edge) {
      let horizontal = behind ? Math.sin(angle) * width : x - centerX;
      let vertical = behind ? -Math.cos(angle) * height * .55 : y - centerY;
      if (!Number.isFinite(horizontal + vertical) || Math.abs(horizontal) + Math.abs(vertical) < .001) {
        horizontal = 0; vertical = 1;
      }
      const extent = Math.max(Math.abs(horizontal) / Math.max(1,bounds.right-centerX),
        Math.abs(vertical) / Math.max(1,bounds.bottom-centerY));
      x = centerX + horizontal / extent;
      y = centerY + vertical / extent;
      this.navMarker.style.setProperty("--nav-angle", Math.atan2(horizontal, -vertical) + "rad");
    }
    const obstacles = [this.act, this.actPickup, this.beacon].filter(element => element && !element.hidden).map(element => element.getBoundingClientRect());
    const holder = obstacles.length ? this.holder.getBoundingClientRect() : null;
    const clear = (u,v) => !obstacles.some(rect => u + holder.left + 44 > rect.left && u + holder.left - 44 < rect.right &&
      v + holder.top + 19 > rect.top && v + holder.top - 19 < rect.bottom);
    if (!clear(x,y)) {
      const candidates = [[0,-62],[0,62],[-90,0],[90,0],[-130,-55],[130,-55]];
      const found = candidates.map(([u,v]) => [clamp(x+u,bounds.left,bounds.right),clamp(y+v,bounds.top,bounds.bottom)])
        .find(([u,v]) => clear(u,v));
      if (!found) { this.navMarker.hidden = true; return; }
      [x,y] = found;
    }
    this.navMarker.classList.toggle("nav-offscreen", edge);
    this.navMarker.style.setProperty("--anchor-x", `${x}px`);
    this.navMarker.style.setProperty("--anchor-y", `${y}px`);
  }
  positionAnchor(element, anchor, tracking, dt) {
    const w = this.holder.clientWidth || innerWidth, h = this.holder.clientHeight || innerHeight;
    const ndc = this.projectAnchor(anchor);
    const behind = this.cameraPoint.z >= 0 || ndc.z > 1;
    let x = Number.isFinite(ndc.x) ? ndc.x : 0;
    let y = Number.isFinite(ndc.y) ? ndc.y : 0;
    if (behind) {
      const extent = Math.max(Math.abs(x) / .64, Math.abs(y) / .6);
      if (extent < .001) { x = 0; y = -.6; }
      else { x /= -extent; y /= -extent; }
    }
    const px = clamp((x + 1) / 2, .18, .82) * w;
    const py = clamp((1 - y) / 2 * h, Math.max(.2 * h, 86), .8 * h);
    const previous = this[tracking];
    const k = previous && dt && !this.reduceMotion.matches ? blend(16, dt) : 1;
    const next = [clamp(px + ((previous?.[0] ?? px) - px) * (1 - k), .18 * w, .82 * w),
      clamp(py + ((previous?.[1] ?? py) - py) * (1 - k), Math.max(.2 * h, 86), .8 * h)];
    element.style.setProperty("--anchor-x", next[0] + "px");
    element.style.setProperty("--anchor-y", next[1] + "px");
    this[tracking] = next;
  }
  updateInteractionAnchor(entry, pickupEntry = null, dt = 0) {
    const desktop = !document.body.classList.contains("touch");
    const camera = this.scene.camera;
    const hasInteract = Boolean(entry);
    const hasPickup = Boolean(pickupEntry);
    const anyEntry = hasInteract || hasPickup;
    const anchoredInteract = desktop && entry?.anchor && !this.reduceMotion.matches;
    const anchoredPickup = desktop && pickupEntry?.anchor && !this.reduceMotion.matches;
    if (desktop && (anchoredInteract || anchoredPickup || !anyEntry)) camera.updateMatrixWorld();

    this.act.classList.toggle("act-anchored", Boolean(anchoredInteract));
    if (anchoredInteract) this.positionAnchor(this.act, entry.anchor, "actPosition", dt);
    else this.actPosition = null;

    if (this.actPickup) {
      if (hasInteract && hasPickup && anchoredInteract) {
        // Keep [E] interact and [F] pickup stacked cleanly without overlapping
        const h = this.holder.clientHeight || innerHeight;
        const baseX = this.actPosition?.[0] ?? (this.holder.clientWidth || innerWidth) * 0.5;
        const baseY = this.actPosition?.[1] ?? h * 0.72;
        const stackedY = clamp(baseY + 56, 86, h - 54);
        this.actPickup.classList.add("act-anchored");
        this.actPickup.style.setProperty("--anchor-x", baseX + "px");
        this.actPickup.style.setProperty("--anchor-y", stackedY + "px");
        this.actPickupPosition = [baseX, stackedY];
      } else if (anchoredPickup) {
        this.actPickup.classList.add("act-anchored");
        this.positionAnchor(this.actPickup, pickupEntry.anchor, "actPickupPosition", dt);
      } else {
        this.actPickup.classList.remove("act-anchored");
        this.actPickupPosition = null;
      }
      this.actPickup.classList.toggle("act-dual-bottom", hasInteract && hasPickup && !anchoredInteract);
    }

    const beacon = desktop && !this.inWaterfallRealm() && !anyEntry && this.grounded && !this.instrument.active && !this.cursorFree &&
      this.registry.findBeacon(this, point => {
        const ndc = this.projectAnchor(point);
        return this.cameraPoint.z < -camera.near && ndc.z <= 1 && Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1;
      });
    this.beacon.hidden = !beacon;
    if (beacon) this.positionAnchor(this.beacon, beacon, "beaconPosition", dt);
    else this.beaconPosition = null;
  }
  observeScenery(site, distance, dt) {
    const sky = this.scene.getAtmosphere().id;
    const weather = this.save.data.weather.current;
    const key = this.grounded && this.speed < 0.25 && site && distance < site.radius
      ? site.id + ":" + weather + ":" + sky : "";
    if (key !== this.scenicKey) {
      this.scenicKey = key;
      this.scenicTime = 0;
      this.scenicStage = 0;
    }
    if (!key) return;
    this.scenicTime += dt;
    const stage = this.scenicTime >= 6 ? 2 : this.scenicTime >= 2.5 ? 1 : 0;
    if (stage <= this.scenicStage) return;
    this.scenicStage = stage;
    for (const id of scenicEntries(site.id, weather, sky)) {
      if (!id || this.save.data.codex[id]?.stage >= stage) continue;
      if (this.record(id, stage)) this.showDiscovery(entryById[id].name, entryById[id].note);
    }
  }
  isStandingInWater(x = this.x, z = this.z) {
    if (this.inWaterfallRealm()) return false;
    if (bridgeDeck(x, z) !== null || onFishingDeck(x, z) ||
      boardwalkDeck(x, z) !== null || canopyDeck(x, z) !== null ||
      caveDeck(x, z) !== null || stoneDeck(x, z) !== null) return false;
    return Boolean(this.swimCtrl?.wading) || bankDistance(x, z) < .45;
  }
  footstep(fast = false) {
    if (this.inWaterfallRealm()) { this.audio.step("stone", fast); return; }
    const { x, z } = this;
    const bank = bankDistance(x, z);
    let surface = "grass";
    if (bridgeDeck(x, z) !== null || onFishingDeck(x, z) ||
      boardwalkDeck(x, z) !== null || canopyDeck(x, z) !== null) surface = "wood";
    else if (caveDeck(x, z) !== null || stoneDeck(x, z) !== null) surface = "stone";
    else if (this.swimCtrl?.wading || bank < .45) surface = "shallow";
    else if (nearPath(x, z) < 1.45) surface = "earth";
    else if (bank < 3.6) surface = "stone";
    else if (this.scene.canopyCover(x, z) > .42) surface = "leaves";
    this.audio.step(surface, fast);
  }
  updateSound(x = this.x, z = this.z, touring = false) {
    if (this.time < this.soundAt) return;
    this.soundAt = this.time + 0.09;
    this.updateAcousticZone(x, z, touring);
    const streamZ = Math.max(riverStart + 1, z);
    const dx = riverX(streamZ) - x, dz = streamZ - z;
    const yaw = touring ? this.scene.camera.rotation.y : this.yaw;
    const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);
    const pan = clamp((dx * rightX + dz * rightZ) / Math.max(1, Math.hypot(dx, dz)), -1, 1);
    const wind = Math.max(
      clamp((this.feetY - 5) / 12, 0, 1),
      Math.exp(-Math.hypot(x - ridge.x, z - ridge.z) / 13),
    );
    const streamDistance = Math.max(0, bankDistance(x, z));
    let fallsDistance = Infinity, fallsPan = 0;
    for (const [fx, fz] of waterfallPoints) {
      const fdx = fx - x, fdz = fz - z;
      const dist = Math.hypot(fdx, fdz);
      if (dist < fallsDistance) {
        fallsDistance = dist;
        fallsPan = (fdx * rightX + fdz * rightZ) / Math.max(1, dist);
      }
    }
    const mood = this.scene.getAtmosphere().audioMood;
    const lake = lakeStillness(z) * Math.exp(-streamDistance / 13);
    const [fireX, fireZ] = campPoints.fire;
    this.audio.campfire(Math.hypot(x - fireX, z - fireZ), campfireLit(this.save.data.camp));
    this.audio.environment(streamDistance, pan, Math.min(1, wind + this.sprintWind), this.listening, fallsDistance, fallsPan, mood, this.save.data.weather.current, lake);
  }
  syncMusic() {
    if (!this.music) return;
    if (this.audioPaused || (!this.running && !this.started) || this.instrument.active) {
      this.music.fadeOutAll();
      return;
    }
    if (this.conchPlayback) {
      if (this.conchPlayback.track) {
        this.music.play(this.conchPlayback.track, { mode: "conch", loop: false, level: 0.72 });
      } else {
        this.music.fadeOutAll();
      }
      return;
    }
    if (this.companionFocus.session) {
      if (this.focusTrackId) {
        this.music.play(this.focusTrackId, { mode: "focus", loop: true, level: 0.56 });
      } else {
        this.music.fadeOutAll();
      }
      return;
    }
    const bgm = bgmTracks[this.scene.getAtmosphere().id] || bgmTracks.dusk;
    this.music.play(bgm, { mode: "bgm", loop: true, level: 0.34 });
  }
  updateFocusMusicButton() {
    if (!this.focusMusic) return;
    const track = this.focusTrackId ? trackById[this.focusTrackId] : null;
    this.focusMusic.textContent = track ? `♪ ${track.title}` : "♪ 仅自然声";
    this.focusMusic.setAttribute("aria-label", track ? `切换伴读乐曲（当前：${track.title}）` : "切换伴读乐曲（当前：仅自然声）");
  }
  cycleFocusTrack() {
    if (!this.companionFocus.session) return;
    const ids = [...focusPlaylist.map(track => track.id), null];
    const index = ids.indexOf(this.focusTrackId);
    this.focusTrackId = ids[(index + 1) % ids.length];
    this.updateFocusMusicButton();
    this.syncMusic();
  }
  startFocus(preset, minutes, trackId = undefined, { retreat = false } = {}) {
    const started = retreat
      ? this.companionFocus.startRetreat(preset, minutes, performance.now())
      : this.companionFocus.start(preset, minutes, performance.now());
    if (!this.running || !started) return false;
    if (preset === "lakeside") this.scene.ensureDestination(lakePavilion.x, lakePavilion.z);
    if (preset === "campfire" && !campfireLit(this.save.data.camp)) {
      this.save.data.camp.campfire = "basic-fire";
      this.save.schedule();
    }
    this.focusTrackId = trackId === undefined ? defaultFocusTrack(preset).id : (trackId && trackById[trackId] ? trackId : null);
    this.stopConch();
    this.instrument.setActive(false);
    this.fishing.cancel(this.time);
    this.endGesture();
    this.setListening(false);
    this.clear();
    this.releaseCursor();
    this.clearFocus();
    this.focusStart.copy(this.scene.camera.position);
    this.focusRotation.copy(this.scene.camera.quaternion);
    this.focusShotOffset = 0;
    this.focusShotIndex = -1;
    this.focusShotName = "";
    this.focusCutAt = -Infinity;
    const [x, z, height, targetX, targetZ, targetHeight] = focusShots[preset];
    this.focusOrigin.set(x, this.walkHeight(x, z) + height, z);
    this.focusTarget.set(targetX, this.walkHeight(targetX, targetZ) + targetHeight, targetZ);
    this.lastFocusDraw = -Infinity;
    this.focusRenderedFrames = 0;
    this.nextFocusProgress = -Infinity;
    this.focusLabel.textContent = retreat
      ? `${retreatPresets[preset]} · 两分钟微逃离`
      : `${focusPresets[preset]}中 · ${focusDurations[minutes]}`;
    this.focusProgress.style.strokeDashoffset = "1";
    this.updateFocusShotButton(preset === "lakeside" ? "水亭望湖" : "炉火近景");
    this.updateFocusMusicButton();
    if (this.focusVeil) this.focusVeil.style.opacity = "0";
    this.gameScreen.classList.add("desk-focus");
    this.focusOverlay.hidden = false;
    this.focusExit.focus({ preventScroll: true });
    this.soundAt = this.time;
    this.updateSound(x, z, true);
    this.syncMusic();
    return true;
  }
  startRetreat(preset = "lakeside") {
    const validPreset = Object.hasOwn(retreatPresets, preset) ? preset : "lakeside";
    if (validPreset === "lakeside") {
      this.scene.ensureDestination(lakePavilion.x - 1.15, lakePavilion.z + .55);
      this.x = lakePavilion.x - 1.15;
      this.z = lakePavilion.z + 0.55;
      this.yaw = 0.28;
      this.pitch = -0.04;
      recordVisitMoment(this.save, "lake-watch");
    } else {
      this.x = -36.8;
      this.z = 25.9;
      this.yaw = -2.25;
      this.pitch = -0.05;
    }
    this.feetY = this.walkHeight(this.x, this.z);
    this.viewFeetY = this.feetY;
    this.grounded = true;
    this.pose(0);
    return this.startFocus(validPreset, retreatMinutes, undefined, { retreat: true });
  }
  updateFocusShotButton(name) {
    if (!this.focusShotBtn) return;
    this.focusShotBtn.textContent = `镜头 · ${name}`;
  }
  nextFocusShot() {
    if (!this.companionFocus.session) return;
    this.focusShotOffset++;
    this.focusCutAt = performance.now();
    this.lastFocusDraw = -Infinity;
  }
  endFocus(lock = false, { gentleExit = false } = {}) {
    const session = this.companionFocus.finish();
    if (!session) return null;
    this.focusTrackId = null;
    this.focusShotOffset = 0;
    this.focusShotIndex = -1;
    if (this.focusVeil) this.focusVeil.style.opacity = "0";
    this.focusOverlay.hidden = true;
    this.gameScreen.classList.remove("desk-focus");
    this.updateFov(baseFov, 0, true);
    this.clear();
    this.clearFocus();
    this.pose(0);
    this.soundAt = this.time;
    this.updateSound();
    this.updateHud();
    this.syncMusic();
    if (gentleExit && session.mode === "retreat") {
      this.showDiscovery("随时起身，这段安静同样完整", "你现在就在水边，可以自由走走，或随时返回心屿。");
    }
    if (lock) this.captureCursor();
    return session;
  }
  completeFocusSession() {
    const session = this.endFocus();
    if (!session) return false;
    if (session.mode === "retreat") {
      this.audio.teaChime();
      this.showDiscovery("这两分钟的风，已经归你了", "可以起身在附近走走，也可以随时返回心屿。");
      return true;
    }
    const { stats, inventory } = this.save.data;
    stats.focusSessions++;
    stats.roastedPinecones++;
    inventory.materials.pinecone = (inventory.materials.pinecone || 0) + 1;
    this.unlockWorldSound("moon-lake-wind", "月湖芦风", false);
    this.save.schedule();
    this.save.flush();
    this.audio.teaChime();
    this.options.onFocusComplete?.(session);
    return true;
  }
  updateCompanionFocus(now, dt, draw) {
    const session = this.companionFocus.session;
    const age = Math.max(0, (now - session.startedAt) / 1000);
    const progress = this.companionFocus.progress(now);
    if (progress >= 1) { this.completeFocusSession(); return; }
    if (now >= this.nextFocusProgress) {
      this.focusProgress.style.strokeDashoffset = String(1 - progress);
      this.nextFocusProgress = now + 1000;
    }
    if (draw && now - this.lastFocusDraw >= focusFrameInterval) {
      const motion = this.reduceMotion.matches;
      const camera = this.scene.camera;
      const preset = session.preset;
      const frame = evaluateFocusShot(preset, age, this.focusShotOffset, motion);
      const { shot, ease } = frame;

      // Anchor coordinates in world space for the active preset
      const ax = preset === "campfire" ? campPoints.fire[0] : lakePavilion.x;
      const az = preset === "campfire" ? campPoints.fire[1] : lakePavilion.z;
      const [fx, fz, fh] = shot.from;
      const [tx, tz, th] = shot.to;
      const [lfx, lfz, lfh] = shot.lookFrom;
      const [ltx, ltz, lth] = shot.lookTo;

      const wx0 = ax + fx, wz0 = az + fz;
      const wx1 = ax + tx, wz1 = az + tz;
      const lx0 = ax + lfx, lz0 = az + lfz;
      const lx1 = ax + ltx, lz1 = az + ltz;

      this.focusFromPos.set(wx0, this.walkHeight(wx0, wz0) + fh, wz0);
      this.focusToPos.set(wx1, this.walkHeight(wx1, wz1) + th, wz1);
      this.focusLookFrom.set(lx0, this.walkHeight(lx0, lz0) + lfh, lz0);
      this.focusLookTo.set(lx1, this.walkHeight(lx1, lz1) + lth, lz1);

      this.focusOrigin.copy(this.focusFromPos).lerp(this.focusToPos, ease);
      // Subtle perpendicular arc gives an organic cinema dolly feel instead of a straight rail.
      if (!motion && shot.arc) {
        const arc = Math.sin(ease * Math.PI) * shot.arc;
        const dx = wx1 - wx0, dz = wz1 - wz0;
        const dlen = Math.hypot(dx, dz) || 1;
        this.focusOrigin.x += (-dz / dlen) * arc;
        this.focusOrigin.z += (dx / dlen) * arc;
      }
      this.focusTarget.copy(this.focusLookFrom).lerp(this.focusLookTo, ease);

      if (frame.shotIndex !== this.focusShotIndex) {
        this.focusShotIndex = frame.shotIndex;
        this.focusShotName = frame.shotName;
        this.updateFocusShotButton(frame.shotName);
      }

      // First shot smoothly glides in from player's standing camera; subsequent shots dissolve cleanly.
      const isInitialEntry = age < 2.6 && this.focusShotOffset === 0;
      const settle = motion || !isInitialEntry ? 1 : smoothstep(age / 2.5);
      camera.position.copy(this.focusStart).lerp(this.focusOrigin, settle);
      camera.position.x += settle * focusDrift(age, motion) * 0.6;
      camera.lookAt(this.focusTarget);
      if (settle < 1) camera.quaternion.slerp(this.focusRotation, 1 - settle);

      const renderDt = Math.min(.064, Number.isFinite(this.lastFocusDraw) ? (now - this.lastFocusDraw) / 1000 : dt);
      this.updateFov(shot.fov ?? 60, isInitialEntry ? renderDt : 0, !isInitialEntry);

      // Combine automatic shot-boundary dissolve with manual cut dissolve
      const manualAge = (now - this.focusCutAt) / 1000;
      const manualFade = !motion && manualAge >= 0 && manualAge < 0.55 ? 0.58 * (1 - manualAge / 0.55) : 0;
      if (this.focusVeil) {
        this.focusVeil.style.opacity = String(Math.max(frame.fadeOpacity, manualFade).toFixed(3));
      }

      this.updateSound(camera.position.x, camera.position.z, true);
      this.lastFocusDraw = now;
      this.focusRenderedFrames++;
      this.scene.updateValleyLife(this.time, renderDt, this, 0);
      this.scene.render(this.time, renderDt, 0, 0);
    }
  }
  unlockWorldSound(id, label, announce = true) {
    const sounds = this.save.data.inventory.unlockedSounds;
    if (sounds.includes(id)) return false;
    sounds.push(id);
    this.save.schedule();
    if (announce) this.showDiscovery(`已录下${label}`, "采音已收入背包。");
    this.onUnlockSound?.(id, label);
    return true;
  }
  playConch(point, melody) {
    const notes = validateConchMelody(melody), index = conchPoints.indexOf(point);
    if (!notes || index < 0) return false;
    this.stopConch();
    this.conchPlayback = { point, index, notes, next: 0, nextAt: this.time, voices: [], atmosphere: this.scene.getAtmosphere().id };
    this.syncMusic();
    this.updateConch();
    return true;
  }
  playConchTrack(point, trackId) {
    const track = trackById[trackId], index = conchPoints.indexOf(point);
    if (!track || index < 0) return false;
    this.stopConch();
    this.conchPlayback = { point, index, track, nextPulseAt: this.time, voices: [] };
    this.music.play(track, { mode: "conch", loop: false, level: 0.72, restart: true });
    this.showDiscovery(`留音螺 · ${track.title}`, `${track.subtitle} · 走远或按 Esc 可停下`);
    this.updateConch();
    return true;
  }
  stopConch() {
    if (!this.conchPlayback) return;
    for (const voice of this.conchPlayback.voices) if (this.audio.voices.has(voice)) this.audio.fadeNote(voice);
    this.conchPlayback = null;
    this.scene.clearConchEffects();
    this.syncMusic();
  }
  updateConch() {
    const playback = this.conchPlayback;
    if (!playback) return;
    const { point, notes, track } = playback;
    if (track) {
      if (Math.hypot(this.x - point.x, this.z - point.z) > 15) { this.stopConch(); return; }
      if (this.time >= playback.nextPulseAt) {
        this.scene.soundConches.note(playback.index, this.time);
        this.scene.emitNote(64 + Math.floor(Math.random() * 12), this.time, point);
        playback.nextPulseAt = this.time + 1.05;
      }
      return;
    }
    if (Math.hypot(this.x - point.x, this.z - point.z) > 8) { this.stopConch(); return; }
    while (playback.next < notes.length && this.time >= playback.nextAt) {
      const note = notes[playback.next++];
      const midi = instrumentMidi(note.i, playback.atmosphere);
      playback.voices.push(this.audio.playNote(midi, note.instrument, .38));
      this.scene.soundConches.note(playback.index, this.time);
      this.scene.emitNote(midi, this.time, point);
      playback.nextAt += (notes[playback.next]?.dt ?? 3100) / 1000;
    }
    if (playback.next >= notes.length && this.time >= playback.nextAt) this.stopConch();
  }
  cycleAtmosphere() {
    const state = this.scene.cycleAtmosphere();
    this.showDiscovery("天色 · " + state.name, state.note);
    this.onMoodChange?.(state);
    this.syncMusic();
    return state;
  }
  setAtmosphere(id, instant = false) {
    const state = this.scene.setAtmosphere(id, instant);
    this.wakeHud();
    this.updateBearing();
    if (!this.running) this.renderPreview();
    this.onMoodChange?.(state);
    this.syncMusic();
    return state;
  }
  setAutoCycle(enabled) {
    this.options.autoCycle = enabled;
    this.scene.setAutoCycle(enabled);
  }
  setCinemaPreset(id, opts) {
    const ok = this.scene.setCinemaPreset(id, opts);
    const preset = ok ? CINEMA_PRESETS[id] : null;
    if (preset) {
      this.wakeHud();
      this.showDiscovery("摄影滤镜 · " + preset.name, preset.subtitle);
      if (!this.running) this.renderPreview();
    }
    return ok;
  }
  getCinemaPreset() {
    return this.scene.getCinemaPreset();
  }
  setQuality(mode) {
    this.options.quality = mode;
    const quality = this.scene.setQuality(mode);
    if (!this.running) this.renderPreview();
    return quality;
  }
  renderPreview() {
    this.scene.render(this.time, 0, 0);
    this.soundAt = this.time;
    this.updateSound();
  }
  updateFov(target, dt, instant = this.reduceMotion.matches) {
    const camera = this.scene.camera;
    const difference = target - camera.fov;
    if (Math.abs(difference) > .02 || (instant && difference)) {
      const next = camera.fov + difference * blend(6.5, dt);
      camera.fov = instant || Math.abs(target - next) <= .02 ? target : next;
      camera.updateProjectionMatrix();
    }
  }
  capturePhoto() {
    if (!this.running) return;
    const recent = this.recentEntry && performance.now() - this.recentEntry.time <= 6000 ? this.recentEntry.id : null;
    const { image, thumbnail, albumThumbnail } = this.scene.captureFrame(this.time, Boolean(recent));
    if (recent) {
      this.record(recent, 3);
      if (thumbnail) Object.assign(this.save.data.codex[recent], { photoThumb: thumbnail, photoAt: Date.now() });
      this.save.schedule();
    }
    this.audio.shutter();
    this.showDiscovery("静景留影", "已为你定格此刻溪谷微光。");
    questEvent(this, "turtle-2");
    const flash = document.querySelector("#shutter-flash");
    if (flash && !this.reduceMotion.matches) {
      flash.classList.remove("active");
      void flash.offsetWidth;
      flash.classList.add("active");
    }
    this.options.onPhoto?.({ image, thumbnail: albumThumbnail, entryId: recent,
      ...photoMetadata(this.name.textContent || "山林小径", this.activeSeason, this.scene.getAtmosphere().id) });
  }
  tick = (now, draw = true) => {
    const capture = this.scene.performanceCapture;
    if (!capture.active || !draw) return this.updateFrame(now, draw);
    capture.beginTick();
    try {
      return this.updateFrame(now, draw);
    } finally {
      capture.endTick();
    }
  };
  updateFrame(now, draw) {
    if (this.disposed || this.contextLost || document.hidden) {
      this.frame = 0;
      return;
    }
    if (this.keys?.size > 0 || Math.hypot(this.joy?.x || 0, this.joy?.y || 0) > 0.05 || this.speed > 0.05) {
      this.framePacer.markActivity(now);
    }
    if (draw && !this.framePacer.shouldRenderFrame(now)) {
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    if (!this.running) {
      if (!this.started) {
        this.frame = 0;
        return;
      }
      const elapsed = Math.max(0, (now - this.last) / 1000 || 0);
      const dt = Math.min(0.06, elapsed);
      this.last = now;
      this.time += dt;
      this.scene.updateValleyLife(this.time, dt, this, 0);
      if (draw) this.scene.render(this.time, dt, 0, elapsed * 1000);
      if (!this.audioPaused) this.updateSound();
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    const elapsed = Math.max(0, (now - this.last) / 1000 || 0);
    const dt = Math.min(0.06, elapsed);
    this.last = now;
    if (this.listening) this.listeningElapsed += elapsed;
    this.time += dt;
    if (this.cardPicker.active) {
      this.scene.updateValleyLife(this.time, dt, this, 0);
      if (draw) this.scene.render(this.time, dt, 0, elapsed * 1000);
      this.updateSound();
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    if (this.companionFocus.session) {
      this.updateCompanionFocus(now, dt, draw);
      if (this.running) this.frame = requestAnimationFrame(this.tick);
      return;
    }
    this.updateConch();
    if (this.fishing.phase === "caught") {
      this.updateFov(baseFov, dt);
      this.bob *= Math.exp(-8 * dt);
      this.sprintWind *= Math.exp(-4 * dt);
      this.fishing.update(this.time);
      this.scene.updateValleyLife(this.time, dt, this, 0);
      if (draw) this.scene.render(this.time, dt, 0, elapsed * 1000);
      this.updateSound();
      this.updateHud(dt);
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    if (!this.stickSprint && this.stickFullAt !== null && this.time - this.stickFullAt >= .18) {
      this.stickSprint = true;
      this.syncSprintButton();
    }
    const k = this.keys;
    let strafe =
        Number(k.has("KeyD") || k.has("ArrowRight")) -
        Number(k.has("KeyA") || k.has("ArrowLeft")) +
        this.joy.x,
      forward =
        Number(k.has("KeyW") || k.has("ArrowUp")) -
        Number(k.has("KeyS") || k.has("ArrowDown")) -
        this.joy.y;
    const inRealm = this.inWaterfallRealm();
    const realmFx = this.scene.secretRealm?.update(dt, this.time, {
      playerPos: this.playerRealmPosition(),
      lanternOn: this.social?.lanternOn() ?? true,
      onTeleport: target => this.placeRealmPlayer(target),
      camera: this.scene.camera,
      raftInput: { forward, turn: strafe },
    });
    this.veilTransition = Math.max(0, (this.veilTransition ?? 0) - dt * 1.5);
    this.audio.setWaterVeil(Math.max(this.veilTransition, realmFx?.wet01 ?? realmFx?.waterVeil01 ?? 0));
    const pilotingRaft = Boolean(inRealm && realmFx?.riderPos);
    const length = Math.hypot(strafe, forward),
      fast = this.sprinting || this.stickSprint || k.has("ShiftLeft") || k.has("ShiftRight"),
      baseMaxSpeed = this.swimCtrl.swimming
        ? (fast ? this.swimCtrl.cfg.swimSpeedFast : this.swimCtrl.cfg.swimSpeedSlow)
        : this.swimCtrl.wading ? (fast ? 4.3 : 3.1) : (fast ? 5.4 : 3.9),
      accelRate = this.swimCtrl.swimming ? this.swimCtrl.cfg.swimAccelRate : 22,
      target = pilotingRaft ? 0 : baseMaxSpeed * Math.min(1, length),
      before = this.speed;
    // Ease into movement and sprint, but stop as soon as the controls are released.
    this.speed = target ? target + (before - target) * Math.exp(-accelRate * dt) : 0;
    const distance = target ? target * dt + (before - this.speed) / accelRate : 0;
    const spd = length ? distance / length : 0,
      dx = (Math.cos(this.yaw) * strafe - Math.sin(this.yaw) * forward) * spd,
      dz = (-Math.sin(this.yaw) * strafe - Math.cos(this.yaw) * forward) * spd + (realmFx?.windPushZ ?? 0) * dt;
    this.avatarYaw = this.cameraCtrl.updateAvatarYaw({
      cameraYaw: this.yaw,
      moveDx: dx,
      moveDz: dz,
      dt,
      instant: this.reduceMotion.matches,
    });
    let groundSpeed = 0;
    if (pilotingRaft) {
      this.x = realmFx.riderPos.x;
      this.feetY = realmFx.riderPos.y;
      this.z = realmFx.riderPos.z;
      this.grounded = true;
      this.verticalSpeed = 0;
      this.swimCtrl.swimming = false;
    } else if (dx || dz) {
      this.social?.stand();
      this.sitting = false;
      this.setListening(false);
      const x = this.x,
        z = this.z;
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12));
      for (let i = 0; i < steps; i++) {
        if (inRealm) this.moveRealmStep(dx / steps, dz / steps);
        else this.moveStep(dx / steps, dz / steps);
      }
      if (!inRealm && this.grounded && !this.swimCtrl.swimming) {
        this.feetY = this.walkHeight(this.x, this.z);
      }
      if (this.grounded && !this.swimCtrl.swimming) {
        const moved = Math.hypot(this.x - x, this.z - z);
        const stepLength = fast ? 2.1 : 2.24;
        this.stepDist += moved;
        this.walkCycle = (this.walkCycle + moved / stepLength) % 2;
        groundSpeed = dt > 0 ? moved / dt : 0;
        if (moved > 0 && this.stepDist >= stepLength) {
          this.footstep(fast);
          this.stepDist -= stepLength;
        }
      } else if (this.swimCtrl.swimming) {
        const moved = Math.hypot(this.x - x, this.z - z);
        const strokeLength = fast ? 1.85 : 2.35;
        this.swimDist += moved;
        if (moved > 0 && this.swimDist >= strokeLength) {
          this.audio.swimStroke(fast);
          this.swimDist -= strokeLength;
        }
      }
    }
    const updraftLiftY = inRealm && !pilotingRaft ? (realmFx?.updraftLiftY ?? 0) : 0;
    if (updraftLiftY > 0) {
      this.grounded = false;
      this.swimCtrl.swimming = false;
      this.verticalSpeed = Math.max(this.verticalSpeed, updraftLiftY * 0.55);
    }
    if (!pilotingRaft) {
      const floor = this.walkHeight(this.x, this.z);
      const waterSurfaceY = inRealm ? (realmFx?.waterSurfaceY ?? -Infinity) : waterLevel;
      const swimRes = updraftLiftY > 0 ? null : this.swimCtrl.step({
        dt,
        feetY: this.feetY,
        verticalSpeed: this.verticalSpeed,
        grounded: this.grounded,
        floorY: floor,
        waterSurfaceY,
        jumpPressed: k.has("Space"),
        divePressed: k.has("ControlLeft") || k.has("ControlRight"),
        fast,
        timeSec: this.time,
      });
      const prevSwim = this.wasSwimming;
      if (swimRes?.swimming) {
        if (!this.wasSwimming && !this.grounded && this.verticalSpeed < -1.2) {
          this.audio.waterLand(Math.min(1.25, Math.max(0.55, Math.abs(this.verticalSpeed) / 6.2)));
        }
        this.wasSwimming = true;
        this.feetY = swimRes.feetY;
        this.verticalSpeed = swimRes.verticalSpeed;
        this.grounded = swimRes.grounded;
      } else if (!this.grounded) {
        this.wasSwimming = false;
        if (updraftLiftY > 0) {
          this.verticalSpeed += (updraftLiftY - this.verticalSpeed) * Math.min(1, dt * 6);
        } else {
          this.verticalSpeed -= 14 * dt;
        }
        this.feetY += this.verticalSpeed * dt;
        if (this.feetY <= floor) {
          const impact = Math.min(1, Math.abs(this.verticalSpeed) / 7.5);
          this.feetY = floor;
          this.verticalSpeed = 0;
          this.grounded = true;
          if (!this.reduceMotion.matches) this.landingDip = Math.max(this.landingDip, 0.065 * impact);
          this.jumpButton.setAttribute("aria-pressed", "false");
          this.stepDist = 0;
          if (this.isStandingInWater()) this.audio.waterLand(Math.max(0.55, impact));
          else this.footstep();
        }
      } else {
        this.wasSwimming = false;
      }
      if (this.wasSwimming !== prevSwim) {
        const swimCam = this.cameraCtrl.setSwimCameraOverride(this.wasSwimming);
        if (swimCam.modeChanged) {
          if (this.isThirdPerson()) this.avatarYaw = this.yaw;
          this.syncAvatarFirstPerson();
        }
      }
    }
    const comfort = this.reduceMotion.matches;
    const sprintMoving = fast && groundSpeed > 4.2;
    let targetFov = baseFov;
    const restingQuiet = this.sitting && !this.gesture && !this.instrument.active;
    const restDrift = restingQuiet
      ? restCameraDrift(Math.max(0, this.time - this.lastLookAt - 2.6), comfort)
      : { yaw: 0, pitch: 0, fovDelta: 0 };
    if (!comfort) {
      if (sprintMoving) {
        targetFov = 71.5;
      } else {
        const zone = corridorZone(this.x, this.z);
        if (zone === "bamboo") targetFov -= 2.5;
        if (zone === "gorge") targetFov -= 4;
        targetFov += restDrift.fovDelta;
      }
    }
    const restRate = restingQuiet ? 2.2 : 5.5;
    this.restYaw += (restDrift.yaw - this.restYaw) * blend(restRate, dt);
    this.restPitch += (restDrift.pitch - this.restPitch) * blend(restRate, dt);
    this.updateFov(targetFov, dt);
    const bobTarget = this.grounded && !this.sitting && !this.instrument.active
      ? .018 * Math.min(1, groundSpeed / 3.9) * Math.sin(this.walkCycle * Math.PI) : 0;
    this.bob = comfort ? 0 : this.bob + (bobTarget - this.bob) * blend(12, dt);
    this.landingDip = comfort ? 0 : this.landingDip * Math.exp(-13 * dt);
    this.sprintWind += ((sprintMoving ? .18 : 0) - this.sprintWind) * blend(4, dt);
    const eyeHeight = this.sitting || this.instrument.active ? 0.93 : this.listening && !comfort ? 1.54 : 1.65;
    const leanTarget = this.listening && !comfort ? 0.19 : 0;
    const settle = 1 - Math.exp(-4 * dt);
    if (this.grounded) {
      const floor = this.walkHeight(this.x, this.z);
      if (Number.isFinite(floor)) this.feetY = floor;
      else this.grounded = false;
    }
    this.updateSecretRealm();
    this.scene.updateValleyLife(this.time, dt, this, groundSpeed);
    const afterPose = this.updateGesture(dt, length > .01, eyeHeight);
    this.lean += (leanTarget - this.lean) * settle;
    this.pose(dt);
    const shake = !comfort ? (realmFx?.cameraShake ?? 0) : 0;
    if (shake > 0) {
      this.scene.camera.position.x += Math.sin(this.time * 43) * shake;
      this.scene.camera.position.y += Math.cos(this.time * 51) * shake * 0.7;
    }
    afterPose?.();
    this.positionResidentNote();
    const spot = this.fishing.spot;
    if (spot && (!this.grounded || Math.hypot(this.x - spot.x, this.z - spot.z) >= spot.radius)) this.fishing.cancel(this.time);
    this.fishing.update(this.time);
    if (!inRealm) guideFirefly(this, dt);
    const [chimeX, chimeZ] = campPoints.hanging;
    if (this.save.data.weather.current === "wind" && this.save.data.camp.hanging !== "none" &&
        Math.hypot(this.x - chimeX, this.z - chimeZ) < 8 && this.time >= (this.nextCampChime ?? 6)) {
      this.audio.touch("chime");
      this.nextCampChime = this.time + 12 + Math.random() * 12;
    }
    const instrument = this.instrument;
    this.scene.setMusicAttraction(instrument.active && this.time - instrument.firstNoteAt >= 4 &&
      (instrument.voices.size > 0 || this.time - instrument.lastNoteAt <= 1.4));
    if (this.sitting && this.time - this.ridgeSeatAt >= 6) questEvent(this, "fox-3");
    if (this.listening && this.listeningElapsed >= 8) {
      if (this.listeningSpot === "lake" && Math.hypot(this.x - lakePavilion.x, this.z - lakePavilion.z) < lakePavilion.radius) {
        this.unlockWorldSound("moon-lake-wind", "月湖芦风");
      } else if (this.listeningSpot === "bridge") this.unlockWorldSound("bridge-creek", "溪谷桥下水声");
    }
    if (this.activeSeason !== resolveSeason(this.save.data.season)) this.setSeason(this.save.data.season);
    this.checkAutoWeather();
    if (draw) this.scene.render(this.time, dt, groundSpeed, elapsed * 1000);
    this.updateSound();
    this.updateHud(dt);
    if (this.time > this.hintUntil && this.hint.textContent) this.hint.textContent = "";
    this.frame = requestAnimationFrame(this.tick);
  }
  resume(lock = true, onStart) {
    if (this.running) return;
    this.audioPaused = false;
    this.clearFocus();
    this.clear();
    this.audio.start();
    this.audio.setAcousticZone(this.acousticZone);
    this.scene.updateValleyLife(this.time, 0, this, 0);
    this.wakeHud();
    this.scene.resize();
    this.running = true;
    this.goalHud?.update(true);
    this.updateNavigation(false);
    this.last = performance.now();
    this.soundAt = this.time;
    this.updateSound();
    const firstResume = !this.started;
    if (firstResume) {
      import("./goals.js").then(({ GoalHud }) => {
        if (this.disposed) return;
        this.goalHud = new GoalHud(this);
        this.goalHud.update(true);
      }).catch(error => console.warn("Valley goal HUD unavailable", error));
      this.hint.textContent = document.body.classList.contains("touch")
        ? "左摇杆移动 · 右侧环顾 · 靠近物件可互动"
        : "WASD 移动 · V 切视角 · E 交互 · F 拾取 · G 追踪 · M 地图";
      this.hintUntil = this.time + 6;
      this.started = true;
    }
    if (lock) this.captureCursor();
    else this.updateCursor();
    this.syncMusic();
    if (firstResume) {
      onStart?.();
      this.scene.render(this.time, 0, 0);
      this.scene.scheduleDeferred();
    }
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.tick);
  }
  pause(persist = true, keepAudio = false) {
    this.social?.closeInput();
    this.audioPaused = !keepAudio;
    this.closeCardStand(true);
    this.endFocus();
    this.stopConch();
    if (persist && this.running) this.savePosition(true);
    else if (persist) this.save.flush();
    this.instrument.setActive(false);
    this.scene.hideHeldInstrument();
    this.endGesture();
    this.running = false;
    this.updateNavigation(false);
    this.sprintWind = 0;
    if (this.fishing.phase === "caught") this.fishing.cancel(this.time);
    this.scene.clearObservation();
    this.completedFocusUntil = 0;
    this.updateFocus(null);
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.clear();
    this.updateCursor();
    if (!keepAudio) {
      this.audio.pause();
      this.music.fadeOutAll();
    } else {
      this.syncMusic();
    }
    if (document.pointerLockElement === this.scene.renderer.domElement) {
      this.unlockExpected = true;
      document.exitPointerLock();
    }
    if (this.started && !this.disposed && !this.contextLost && !document.hidden) {
      this.last = performance.now();
      this.frame = requestAnimationFrame(this.tick);
    }
  }
  dispose() {
    this.disposed = true;
    this.pause();
    this.fishing.cancel(this.time);
    this.setListening(false);
    this.controller.abort();
    this.music.dispose();
    this.audio.stop();
    this.scene.dispose();
    if (window.__VALLEY_DEBUG__) delete window.__VALLEY_DEBUG__;
  }
}
