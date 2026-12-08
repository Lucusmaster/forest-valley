import { JamClockSync } from "./jam-sync.js";
import { ValleyMultiplayer, DEFAULT_ROOM, normalizeRoom } from "./multiplayer.js";
import { RemoteTravelerManager } from "./remote-travelers.js";
import { avatarRegistry, DEFAULT_AVATAR_MODEL } from "./avatar-registry.js";
import { createHeldLantern } from "./held-lantern.js";
import { TRAVELER_PALETTES, paletteForPlayerId, trimForPlayerId } from "./traveler-avatar.js";
import { lakePavilion, seat, southPaths, riverX, riverHalfWidth, walkHeight } from "./terrain.js";
import { campPoints } from "./forage-camp.js";
import { skyLanternPoint } from "./valley-ritual-points.js";

const seatGroup = id => typeof id === "string" ? id.split(":")[0] : "";
const group = (label, center, slots, height = 0) => ({ label, center, slots, height });
const terraceZ = southPaths[0][1][1];
const terraceX = z => (2.45 + riverX(z) - riverHalfWidth(z) - .32) / 2;
export const SOCIAL_SEATS = Object.freeze({
  "camp-fire": group("共坐篝火边", campPoints.seat, [[-30.6, 32.0, -1.89], [-29.9, 33.7, -2.30], [-29.6, 29.9, -1.09]], .42),
  "lake-pavilion": group("在月湖亭共坐", [lakePavilion.x, lakePavilion.z + 1.15], [-.78, 0, .78].map(offset => [lakePavilion.x + offset, lakePavilion.z + 1.15, 0]), .30),
  "ridge-seat": group("在观景坡共坐", [seat.x, seat.z], [[seat.x - .68, seat.z, 0], [seat.x, seat.z, 0], [seat.x + .68, seat.z, 0]], .24),
  "waterfall-terrace": group("在观瀑台共坐", [terraceX(terraceZ), terraceZ], [-.72, .72].map(offset => [terraceX(terraceZ + offset), terraceZ + offset, -1.57]), .24),
});
export const CHAT_INTERVAL = 1800;
const OFFER_WINDOW = 60000;
const mutedWords = /傻[逼比]|操你妈|去死|fuck|shit/giu;
export const cleanChat = text => Array.from(String(text ?? "").normalize("NFKC").replace(/[\p{Cc}\p{Cf}]/gu, " ").trim())
  .slice(0, 40).join("").replace(mutedWords, "••");
const horizontal = (first, second) => Math.hypot(first.x - second.x, first.z - second.z);
const validSeat = state => {
  const id = state?.seatId;
  const groupId = seatGroup(id);
  if (state?.pose !== "sit" || !Object.hasOwn(SOCIAL_SEATS, groupId)) return "";
  const slot = SOCIAL_SEATS[groupId].slots.find((_, index) => id === `${groupId}:${index}`);
  return slot && Math.hypot(state.x - slot[0], state.z - slot[1]) < .55 ? groupId : "";
};

export function chooseSeat(id, origin, occupants) {
  if (!Object.hasOwn(SOCIAL_SEATS, id)) return null;
  const marker = SOCIAL_SEATS[id];
  const available = marker.slots.map(([x, z, yaw], index) => ({ x, z, yaw, height: marker.height, id: `${id}:${index}` }))
    .filter(slot => !occupants.some(peer => validSeat(peer) && peer.seatId === slot.id));
  return available.sort((first, second) => horizontal(first, origin) - horizontal(second, origin))[0] ?? null;
}

export class ValleySocialChat {
  constructor({ room, state, send, onRelation, onMessage, onEvent, filters = () => ({}) }) {
    Object.assign(this, { room, state, send, onRelation, onMessage, onEvent, filters });
    this.relations = new Map();
    this.lastReceived = new Map();
    this.lastSent = -Infinity;
  }
  relation(id) {
    if (!this.relations.has(id)) this.relations.set(id, {});
    return this.relations.get(id);
  }
  remove(id) { this.relations.delete(id); this.lastReceived.delete(id); }
  exchange(kind, id, now) {
    if (this.filters().quiet || !this.room.peers.has(id)) return false;
    const relation = this.relation(id), peer = this.room.peers.get(id).state, local = this.state();
    const incoming = relation[`${kind}Incoming`];
    const hasIncoming = incoming && now - incoming.at < OFFER_WINDOW;
    if (peer.dnd || local.dnd || horizontal(local, peer) >= 4.5 || (kind === "companion" && !relation.light && !hasIncoming) || relation[kind]) return false;
    if (hasIncoming) {
      if (!this.send(`${kind}-accept`, { target: id, token: incoming.token })) return false;
      if (kind === "companion" && !relation.light) this.confirm("light", id);
      this.confirm(kind, id);
    } else {
      const token = globalThis.crypto?.randomUUID?.() ?? `${now}-${Math.random()}`;
      if (!this.send(`${kind}-offer`, { target: id, token })) return false;
      relation[`${kind}Outgoing`] = { token, at: now };
    }
    return true;
  }
  confirm(kind, id) {
    const relation = this.relation(id);
    if (relation[kind]) return;
    relation[kind] = true;
    delete relation[`${kind}Incoming`];
    delete relation[`${kind}Outgoing`];
    this.onRelation?.(id, kind);
  }
  sharedBench(local, peer) {
    const bench = validSeat(local);
    return bench && bench === validSeat(peer) && local.seatId !== peer.seatId ? bench : "";
  }
  scopes(local = this.state()) {
    const bench = [], companion = [];
    for (const [id, { state }] of this.room.peers) {
      if (state.dnd) continue;
      if (this.sharedBench(local, state)) bench.push(id);
      if (this.relations.get(id)?.companion) companion.push(id);
    }
    return { bench, companion };
  }
  sendChat(raw, now, scope = "bench") {
    const local = this.state(), filters = this.filters(), text = cleanChat(raw);
    if (!text || local.dnd || filters.quiet || filters.lightOnly) return "blocked";
    if (now - this.lastSent < CHAT_INTERVAL) return "rate";
    const targets = this.scopes(local)[scope];
    if (!targets?.length) return "locked";
    let sent = false;
    for (const target of targets) sent = this.send("chat", { scope, target, seatGroup: scope === "bench" ? validSeat(local) : "", text }) || sent;
    if (!sent) return "locked";
    this.lastSent = now;
    this.onMessage?.(this.room.peerId, text, now, scope, scope === "bench" ? validSeat(local) : "");
    return "sent";
  }
  receive(data, peer, now) {
    const filters = this.filters(), local = this.state(), id = data.peerId;
    if (filters.quiet) return false;
    if (data.type === "chat") {
      const text = cleanChat(data.text);
      const permitted = data.scope === "bench" ? this.sharedBench(local, peer) === data.seatGroup && !!data.seatGroup
        : data.scope === "companion" && this.relations.get(id)?.companion;
      if (!text || local.dnd || peer.dnd || filters.lightOnly || !permitted || data.target !== this.room.peerId ||
          now - (this.lastReceived.get(id) ?? -Infinity) < CHAT_INTERVAL) return false;
      this.lastReceived.set(id, now);
      this.onMessage?.(id, text, now, data.scope, data.seatGroup);
      return true;
    }
    if (data.type.startsWith("light-") || data.type.startsWith("companion-")) {
      const [kind, action] = data.type.split("-"), relation = this.relation(id);
      if (data.target !== this.room.peerId || local.dnd || peer.dnd || horizontal(local, peer) >= 4.5 || relation[kind]) return false;
      if (action === "offer") {
        const outgoing = relation[`${kind}Outgoing`];
        if (outgoing && now - outgoing.at < OFFER_WINDOW) {
          this.send(`${kind}-accept`, { target: id, token: data.token });
          if (kind === "companion" && !relation.light) this.confirm("light", id);
          this.confirm(kind, id);
        } else {
          relation[`${kind}Incoming`] = { token: data.token, at: now };
        }
      } else {
        const pending = relation[`${kind}Outgoing`];
        if (!pending || pending.token !== data.token || now - pending.at >= OFFER_WINDOW) return false;
        if (kind === "companion" && !relation.light) this.confirm("light", id);
        this.confirm(kind, id);
      }
    }
    this.onEvent?.(data, peer, now);
    return true;
  }
}

export function playSharedEvent(event, peer, { scene, audio, time, listener, listenerYaw = 0, jamSync }) {
  const point = event.type === "ritual" ? event : peer;
  const distance = Math.hypot(listener.x - point.x, (listener.y - point.y) * .5, listener.z - point.z);
  if (event.type === "instrument-note" && event.instrument === "handpan" && jamSync) {
    if (!audio.ctx) return;
    const { gain, pan } = JamClockSync.computeSpatialMix(listener, listenerYaw, point);
    if (gain <= .01) return;
    const when = jamSync.synced && Number.isSafeInteger(event.beat)
      ? jamSync.scheduleRemoteNoteTime(event.beat, audio.ctx.currentTime)
      : audio.ctx.currentTime;
    if (when === null || when - audio.ctx.currentTime > 2) return;
    audio.playNoteAt(event.midi, event.instrument, when, { gainScale: gain * .55, pan });
    scene.emitNote(event.midi, time, { ...point, remote: true });
  } else if (event.type === "instrument-note" && distance < 32) {
    audio.playNote(event.midi, event.instrument, .55 * (1 - distance / 32) ** 2, { spatial: true });
    scene.emitNote(event.midi, time, { ...point, remote: true });
  }
  if (event.type === "ritual" && distance < 85) {
    const { x, z, ritual, variant, fromX, fromZ, count } = event;
    if (ritual === "boat") scene.launchBoat(x, z, time, variant);
    if (ritual === "river-lantern") scene.lanternBottle.launch(x, z, time, variant);
    if (ritual === "sky-lantern") scene.launchSkyLantern(time, point);
    if (ritual === "bamboo") scene.playRemoteBamboo(time);
    if (ritual === "skip") scene.rippleVisual(x, z, fromX, fromZ, { count });
    if (ritual === "mushroom") scene.flashMushroom(x, z, time);
    if (ritual === "fish") scene.playRemoteCatch(x, z, time);
    if (distance < 32 && ritual !== "bamboo") audio.playNote(ritual === "mushroom" ? 76 : 69, "kalimba", .30 * (1 - distance / 32), { spatial: true });
  }
}

const preferencesKey = "xinyu-valley-multiplayer-v1";
function preferences() {
  try {
    const raw = localStorage.getItem(preferencesKey) ?? sessionStorage.getItem(preferencesKey);
    return raw ? JSON.parse(raw) ?? {} : {};
  } catch { return {}; }
}
function persistPreferences(prefs) {
  const serialized = JSON.stringify(prefs);
  try { localStorage.setItem(preferencesKey, serialized); } catch {}
  try { sessionStorage.setItem(preferencesKey, serialized); } catch {}
}
const xyz = vector => [vector.x, vector.y, vector.z];

function createCatchEffects(scene) {
  const mesh = new T.Mesh(new T.SphereGeometry(.22, 10, 6), new T.MeshBasicMaterial({ color: 0xb7cfbe, transparent: true, depthWrite: false }));
  mesh.userData.socialOwned = true;
  mesh.visible = false;
  scene.add(mesh);
  let origin, time;
  return {
    play(x, y, z, now) { origin = { x, y, z }; time = now; },
    update(now, reduced) {
      if (!origin) return;
      const age = (now - time) / .95;
      mesh.visible = age < 1;
      if (!mesh.visible) return;
      mesh.position.set(origin.x + (reduced ? 0 : age * .45), origin.y + .14 + (reduced ? .20 : .77 * Math.sin(age * Math.PI)), origin.z);
      mesh.scale.set(1, .37, .31);
      mesh.rotation.z = reduced ? 0 : .65 - age * 1.35;
      mesh.material.opacity = 1 - age;
    },
    dispose() { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); },
  };
}

function createSeatProps(scene, walkHeight) {
  const root = new T.Group(), candles = new Map();
  root.userData.socialOwned = true;
  scene.add(root);
  const stool = new T.CylinderGeometry(.32, .37, 1, 8);
  const wax = new T.CylinderGeometry(.069, .079, .16, 10);
  const glow = new T.SphereGeometry(.034, 7, 5);
  const wood = new T.MeshStandardMaterial({ color: 0x655347, roughness: .94 });
  const stone = new T.MeshStandardMaterial({ color: 0x88897d, roughness: .93 });
  const ivory = new T.MeshStandardMaterial({ color: 0xe4c991, roughness: .87 });
  const flame = new T.MeshBasicMaterial({ color: 0xffc467 });
  const add = (geometry, material, x, y, z) => {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z); root.add(mesh); return mesh;
  };
  for (const [id, marker] of Object.entries(SOCIAL_SEATS)) {
    marker.slots.forEach(([x, z], index) => {
      if (id === "camp-fire" && index === 0 || id === "ridge-seat") return;
      const height = marker.height;
      add(stool, id === "waterfall-terrace" ? stone : wood, x, walkHeight(x, z) + height / 2, z).scale.y = height;
    });
    const [x, z] = marker.center;
    const offsets = { "camp-fire": [.75, 0, 0], "lake-pavilion": [0, -.6, .45], "ridge-seat": [0, -.55, .12], "waterfall-terrace": [.38, 0, .17] };
    const [dx, dz, lift] = offsets[id];
    const y = walkHeight(x + dx, z + dz) + lift;
    add(wax, ivory, x + dx, y + .08, z + dz);
    const light = add(glow, flame, x + dx, y + .19, z + dz);
    light.scale.y = 1.7;
    light.visible = false;
    candles.set(id, light);
  }
  return {
    update(states) {
      const occupancy = new Map();
      for (const state of states) {
        const id = validSeat(state);
        if (!id) continue;
        if (!occupancy.has(id)) occupancy.set(id, new Set());
        occupancy.get(id).add(state.seatId);
      }
      for (const [id, light] of candles) light.visible = (occupancy.get(id)?.size ?? 0) >= 2;
    },
    dispose() {
      root.removeFromParent();
      for (const resource of [stool, wax, glow, wood, stone, ivory, flame]) resource.dispose();
    },
  };
}

export function mountValleySocial(game, world) {
  const overlay = document.querySelector("#valley-social"), bubbleLayer = overlay.querySelector(".social-bubbles");
  const form = overlay.querySelector("form"), input = form.querySelector("input"), scopeButton = form.querySelector("[data-scope]");
  const call = overlay.querySelector("[data-call]"), status = overlay.querySelector(".social-status"), whisper = overlay.querySelector("[data-whisper]");
  const edge = overlay.querySelector(".social-edge");
  const saved = preferences();
  const prefs = { enabled: true, room: DEFAULT_ROOM, name: "", quiet: false, lightOnly: false, ...saved };
  const remote = new RemoteTravelerManager({ ...world, walkHeight });
  const seating = createSeatProps(world.scene, remote.walkHeight);
  const catches = createCatchEffects(world.scene);
  const avatar = avatarRegistry.create({ tier: "performance" }), lamp = createHeldLantern(game.scene.camera);
  avatar.root.userData.realmTraveler = avatar.root.userData.socialOwned = lamp.root.userData.socialOwned = true;
  world.scene.add(avatar.root);
  const bubbles = new Map(), tags = new Map();
  const modalDnd = () => game.dialog?.open && ["breathing", "paper", "sky-lantern", "lantern", "wind-card", "card"].includes(game.dialog.dataset.valleyMode);
  const isDnd = () => Boolean(game.cardPicker.active || game.companionFocus.session || modalDnd());
  const point = () => {
    if (!game.companionFocus.session) return null;
    const id = game.companionFocus.session.preset === "campfire" ? "camp-fire" : "lake-pavilion";
    const spot = focusSeat ?? (game.socialSeat && seatGroup(game.socialSeat.id) === id ? game.socialSeat : null);
    return spot && { ...spot, y: game.walkHeight(spot.x, spot.z) + spot.height };
  };
  let focusSeat = null, focusPreset = null, chargingAt = null, nextCall = 0, scope = "bench", lastHint = "", hidden = false;
  let edgeUntil = 0, caller = null, lastUi = 0;
  const appearance = () => ({ modelId: DEFAULT_AVATAR_MODEL, paletteId: prefs.paletteId, trimStyle: prefs.trimStyle });
  const state = () => {
    const focus = point(), sitting = game.sitting || !!focus;
    return { name: prefs.name || "溪谷旅人", x: focus?.x ?? game.x, y: focus?.y ?? game.feetY, z: focus?.z ?? game.z,
      yaw: focus?.yaw ?? Math.atan2(Math.sin(game.yaw), Math.cos(game.yaw)), pitch: game.pitch,
      pose: sitting ? "sit" : game.speed > .04 ? "walk" : "idle", speed: sitting ? 0 : game.speed || 0,
      grounded: Boolean(game.grounded || focus), seatId: focus?.id ?? (game.sitting ? game.socialSeat?.id : "") ?? "",
      realmId: game.inWaterfallRealm() ? "waterfall_secret" : "valley",
      zone: game.secretRealm?.id ?? game.acousticZone ?? "", dnd: isDnd() || prefs.quiet, appearance: appearance() };
  };
  const removeBubbles = id => { bubbles.get(id)?.forEach(item => item.element.remove()); bubbles.delete(id); };
  const room = new ValleyMultiplayer({ state, ws: game.options.multiplayer?.ws ?? new URLSearchParams(location.search).get("ws") ?? globalThis.__VALLEY_WS_URL__,
    transportFactory: game.options.multiplayer?.transportFactory,
    onSync: message => game.syncRealm(message),
    onState: (data, now) => remote.receive(data, now),
    onLeave(id) { remote.setLit(id, false); remote.remove(id); chat.remove(id); removeBubbles(id); tags.get(id)?.remove(); tags.delete(id); },
    onEvent(data, peer, now) {
      if (data.type === "weather-change") game.applyRemoteWeather(data);
      else if (data.type.startsWith("realm-")) game.applyRealmEvent(data);
      else if (peer.realmId === state().realmId) chat.receive(data, peer, now);
    },
  });
  const chat = new ValleySocialChat({ room, state, send: (type, data) => room.event(type, data), filters: () => prefs,
    onRelation(id, kind) {
      if (kind === "light" || kind === "companion") remote.setLit(id, true);
      game.showDiscovery(kind === "light" ? "两盏灯相照" : "心火已相递", kind === "light" ? "旅人的斗篷与雅号已点亮。" : "已解锁漫游轻语。" );
    },
    onMessage(id, text, now, chatScope, bench) {
      let stack = bubbles.get(id);
      if (!stack) { stack = []; bubbles.set(id, stack); }
      const element = document.createElement("span");
      element.className = "social-bubble";
      element.textContent = text;
      bubbleLayer.append(element);
      stack.push({ element, until: now + 5000, chatScope, bench });
      if (stack.length > 2) stack.shift().element.remove();
    },
    onEvent(data, peer, now) {
      if (!game.running || isDnd() && data.type !== "ritual") return;
      if (data.type === "call") {
        remote.act(data.peerId, "call", data.strength, now);
        const distance = horizontal(game, peer);
        if (distance < 38) game.audio.playNote(data.strength === 2 ? 76 : 81, "kalimba", .45 * (1 - distance / 38), { spatial: true });
        caller = data.peerId;
        edgeUntil = now + 2350;
      } else if (data.type === "wave" || data.type.startsWith("light-") || data.type.startsWith("companion-")) {
        remote.act(data.peerId, data.type.startsWith("companion-") ? "light-offer" : data.type, 1, now);
        if (data.type === "light-offer") {
          game.audio.touch("chime");
          game.showDiscovery("旅人向你举灯", "面向对方按 E 回应举灯相照。");
        } else if (data.type === "companion-offer") {
          game.audio.touch("chime");
          game.showDiscovery("旅人向你递出心火", "面向对方按 E 回应，解锁漫游轻语。");
        }
      }
      playSharedEvent(data, peer, { scene: game.scene, audio: game.audio, time: game.time, listener: game.scene.camera.position, listenerYaw: game.yaw, jamSync: game.jamSync });
    },
  });
  prefs.paletteId ||= paletteForPlayerId(room.peerId);
  prefs.trimStyle ??= trimForPlayerId(room.peerId);
  avatar.setAppearance(appearance());
  room.configure(prefs);

  const night = () => ["dusk", "twilight"].includes(game.scene.getAtmosphere().id);
  const lanternAuto = () => night() || game.inEchoCave || game.inWaterfallRealm();
  const active = () => game.running && !game.instrument.active && !isDnd() && !game.dialog.open && form.hidden;
  const hint = text => {
    if (status.textContent !== text) status.textContent = text;
    status.hidden = !text;
  };
  const closeInput = () => { if (!form.hidden) { form.hidden = true; input.value = ""; input.blur(); } };
  const openInput = () => {
    if (!active()) return false;
    const scopes = chat.scopes();
    if (prefs.quiet || prefs.lightOnly || !(scopes.bench.length || scopes.companion.length)) {
      game.showDiscovery("暂不能轻语", "可共坐长椅或月湖亭，也可互递心火后轻语。" );
      return false;
    }
    scope = scopes.bench.length ? "bench" : "companion";
    game.clear();
    game.releaseCursor();
    form.hidden = false;
    input.focus({ preventScroll: true });
    return true;
  };
  const endCall = (cancel = false) => {
    if (chargingAt === null) return;
    const now = performance.now(), strength = now - chargingAt >= 600 ? 2 : 1;
    chargingAt = null;
    delete call.dataset.charging;
    if (cancel || !active() || now < nextCall) return;
    nextCall = now + 720;
    lamp.raise(strength);
    avatar.triggerCall(strength);
    game.audio.touch("chime");
    if (strength === 2) game.audio.playNote(76, "kalimba");
    room.event("call", { strength });
  };
  const beginCall = () => {
    if (!active() || chargingAt !== null || performance.now() < nextCall) return false;
    chargingAt = performance.now();
    call.dataset.charging = "true";
    game.wakeHud();
    return true;
  };
  const signal = game.controller.signal;
  const on = (target, type, handler) => target.addEventListener(type, handler, { signal });
  on(call, "pointerdown", event => {
    if (event.button !== 0 || !beginCall()) return;
    event.preventDefault();
    call.setPointerCapture(event.pointerId);
  });
  on(call, "pointerup", () => endCall());
  on(call, "click", event => { if (event.detail === 0 && beginCall()) endCall(); });
  for (const type of ["pointercancel", "lostpointercapture"]) on(call, type, () => endCall(true));
  on(window, "blur", () => endCall(true));
  on(whisper, "click", openInput);
  on(input, "input", () => { input.value = Array.from(input.value).slice(0, 40).join(""); });
  on(form, "submit", event => {
    event.preventDefault();
    const result = chat.sendChat(input.value, Date.now(), scope);
    if (result === "sent") closeInput();
    else hint(result === "rate" ? "等一小会儿，再轻声说。" : "现在无法轻语。");
  });
  on(scopeButton, "click", () => { scope = scope === "bench" ? "companion" : "bench"; input.focus(); });
  form.querySelector("[data-close]").addEventListener("click", closeInput, { signal });

  const startSeat = id => {
    const local = chooseSeat(id, game, [...room.peers.values()].map(({ state }) => state));
    if (!local) { game.showDiscovery("座位暂满", "等一盏灯离席，再来坐坐。" ); return false; }
    game.endGesture(); game.clear();
    game.x = local.x; game.z = local.z; game.yaw = local.yaw; game.grounded = true;
    game.sitting = true; game.socialSeat = local;
    game.ridgeSeatAt = id === "ridge-seat" ? game.time : undefined;
    game.pose(); room.tick(true);
    return true;
  };
  function updateSeat() {
    const preset = game.companionFocus.session?.preset;
    if (!preset) { focusSeat = focusPreset = null; }
    else if (focusPreset !== preset) {
      focusPreset = preset;
      const id = preset === "campfire" ? "camp-fire" : "lake-pavilion";
      const origin = { x: SOCIAL_SEATS[id].center[0], z: SOCIAL_SEATS[id].center[1] };
      focusSeat = game.sitting && seatGroup(game.socialSeat?.id) === id ? game.socialSeat :
        chooseSeat(id, origin, [...room.peers.values()].map(({ state }) => state)) ?? { ...origin, yaw: 0, height: 0 };
    }
    const local = point() ?? (game.sitting ? game.socialSeat : null);
    if (!local?.id) return;
    const occupants = [...room.peers.entries()];
    if (!occupants.some(([id, { state }]) => id < room.peerId && state.seatId === local.id && validSeat(state))) return;
    const groupId = seatGroup(local.id);
    if (preset) focusSeat = chooseSeat(groupId, local, occupants.map(([, { state }]) => state)) ?? { ...local, id: "" };
    else if (!startSeat(groupId)) { game.sitting = false; game.socialSeat = null; }
  }

  function place(element, point, offset = 0, edges = false) {
    const projected = game.projectAnchor(point), front = game.cameraPoint.z < 0;
    const onScreen = front && Math.abs(projected.x) < .94 && Math.abs(projected.y) < .91;
    if (!onScreen && !edges) { element.hidden = true; return false; }
    const clamp = value => Math.max(.045, Math.min(.955, value));
    let x = projected.x, y = projected.y;
    if (edges) {
      if (!front) { x = game.cameraPoint.x; y = game.cameraPoint.y; }
      if (!onScreen) { const stretch = Math.max(.15, Math.abs(x), Math.abs(y)); x = (x || .0001) / stretch; y /= stretch; }
    }
    element.hidden = false;
    element.style.left = `${clamp(.5 + x * .5) * 100}%`;
    element.style.top = `${clamp(.5 - y * .5) * 100}%`;
    if (offset) element.style.marginTop = `${-offset}px`;
    return onScreen;
  }
  function updateUI(now, local) {
    hidden = !game.running || isDnd() || game.instrument.active || game.dialog.open;
    overlay.hidden = hidden;
    if (hidden) { closeInput(); endCall(true); }
    const scopes = chat.scopes(local);
    const textEnabled = !prefs.lightOnly && !prefs.quiet;
    const desired = textEnabled && scopes.bench.length ? "案上暖烛已点亮 · 按 Enter 可轻声交谈" : "";
    if (desired !== lastHint) { hint(desired); lastHint = desired; }
    whisper.hidden = !textEnabled || !(scopes.bench.length || scopes.companion.length);
    if (!form.hidden && !scopes[scope].length) {
      if (!(scopes.bench.length || scopes.companion.length)) closeInput();
      else scope = scopes.bench.length ? "bench" : "companion";
    }
    scopeButton.textContent = scope === "bench" ? "同席" : "旅伴";
    scopeButton.disabled = !(scopes.bench.length && scopes.companion.length);
    const litNow = new Set();
    for (const [id, peer] of remote.peers) {
      if (!peer.lit || !peer.avatar?.root.visible || peer.distance > 20 || peer.left) continue;
      let tag = tags.get(id);
      if (!tag) { tag = document.createElement("span"); tag.className = "social-name"; tags.set(id, tag); bubbleLayer.append(tag); }
      if (tag.textContent !== peer.state.name) tag.textContent = peer.state.name;
      place(tag, [peer.head.x, peer.head.y + .12, peer.head.z]);
      litNow.add(id);
    }
    for (const [id, tag] of tags) if (!litNow.has(id)) tag.hidden = true;
    for (const [id, stack] of bubbles) {
      const peer = remote.peers.get(id), self = id === room.peerId;
      const head = self ? avatar.getHeadAnchor() : peer?.head;
      const allowed = item => textEnabled && (!isDnd() || self) && (item.chatScope !== "bench" ||
        (self ? validSeat(local) === item.bench && scopes.bench.length : chat.sharedBench(local, peer?.state) === item.bench));
      for (const item of stack) if (now >= item.until || !allowed(item)) item.element.remove();
      const remaining = stack.filter(item => item.element.isConnected);
      if (!remaining.length) { bubbles.delete(id); continue; }
      bubbles.set(id, remaining);
      let offset = 0;
      for (const item of remaining.slice().reverse()) {
        if (self && !point()) {
          item.element.hidden = false;
          item.element.style.left = "50%"; item.element.style.top = "65%"; item.element.style.marginTop = `${-offset}px`;
        } else if (head && (self || peer.distance < 42)) place(item.element, [head.x, head.y + .36, head.z], offset);
        else item.element.hidden = true;
        item.element.style.opacity = String(Math.min(1, (item.until - now) / 850));
        offset += item.element.offsetHeight + 5;
      }
    }
    const peer = remote.peers.get(caller);
    edge.hidden = true;
    if (!prefs.quiet && now < edgeUntil && peer && !peer.left) {
      const visible = place(edge, xyz(peer.lantern), 0, true);
      edge.hidden = visible && peer.distance < 22;
      edge.style.opacity = String(Math.min(.8, (edgeUntil - now) / 750));
    }
  }

  function settings(section) {
    section.innerHTML = `<div class="pause-head"><span>溪谷同行</span><small data-room-status></small></div>
      <div class="pause-pills"><button type="button" data-social-mode="on">溪谷同行</button><button type="button" data-social-mode="off">静享独处</button></div>
      <div class="social-settings"><label>同房暗号<input data-room maxlength="48" autocomplete="off"></label>
      <label>旅人雅号<input data-name maxlength="16" autocomplete="off" placeholder="溪谷旅人"></label><button type="button" data-apply>保存暗号与雅号</button></div>
      <p class="muted-copy" data-save-feedback role="status" aria-live="polite" hidden></p>
      <div class="pause-pills social-palettes">${Object.values(TRAVELER_PALETTES).map(palette => `<button type="button" data-palette="${palette.id}">${palette.label}</button>`).join("")}</div>
      <div class="social-switches"><label><input type="checkbox" data-light-only>仅看光波不收文字</label><label><input type="checkbox" data-quiet>静默附近旅人</label></div>`;
    const roomInput = section.querySelector("[data-room]"), nameInput = section.querySelector("[data-name]");
    const applyButton = section.querySelector("[data-apply]"), feedback = section.querySelector("[data-save-feedback]");
    const quiet = section.querySelector("[data-quiet]"), lightOnly = section.querySelector("[data-light-only]");
    let feedbackTimer = 0;
    const showSaved = message => {
      window.clearTimeout(feedbackTimer);
      feedback.textContent = message;
      feedback.hidden = false;
      applyButton.textContent = "已保存";
      feedbackTimer = window.setTimeout(() => {
        if (!section.isConnected) return;
        applyButton.textContent = "保存暗号与雅号";
      }, 1800);
    };
    const commitInputs = () => {
      prefs.room = normalizeRoom(roomInput.value);
      prefs.name = cleanChat(nameInput.value).slice(0, 16);
    };
    const sync = () => {
      roomInput.value = prefs.room; nameInput.value = prefs.name;
      quiet.checked = prefs.quiet; lightOnly.checked = prefs.lightOnly;
      section.querySelector("[data-room-status]").textContent = (() => {
        const info = room.connectionInfo?.() ?? { kind: room.transport ? "local" : "offline", status: "open" };
        if (info.kind === "ws") {
          return info.status === "open"
            ? `在线房间 · 已连接（${room.peers.size + 1} 人）`
            : info.status === "reconnecting" ? "在线房间 · 重连中…" : "在线房间 · 连接中…";
        }
        return room.transport ? `同浏览器 · 本地房间（${room.peers.size + 1} 人）` : "当前为单人模式";
      })();
      section.querySelectorAll("[data-palette]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.palette === prefs.paletteId)));
      section.querySelectorAll("[data-social-mode]").forEach(button => button.setAttribute("aria-pressed", String((button.dataset.socialMode === "on") === prefs.enabled)));
    };
    const apply = (confirmText = "") => {
      commitInputs();
      room.configure(prefs);
      avatar.setAppearance(appearance());
      closeInput();
      if (prefs.quiet || prefs.lightOnly) for (const id of bubbles.keys()) removeBubbles(id);
      room.tick(true);
      persistPreferences(prefs);
      sync();
      if (confirmText) showSaved(confirmText);
    };
    const saveIdentity = () => {
      commitInputs();
      apply(`已保存：雅号「${prefs.name || "溪谷旅人"}」 · 暗号「${prefs.room}」`);
    };
    section.onclick = event => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.hasAttribute("data-apply")) { saveIdentity(); return; }
      else if (button.dataset.socialMode) prefs.enabled = button.dataset.socialMode === "on";
      else if (button.dataset.palette) prefs.paletteId = button.dataset.palette;
      else return;
      apply();
    };
    section.onchange = event => {
      if (event.target === quiet || event.target === lightOnly) {
        prefs.quiet = quiet.checked; prefs.lightOnly = lightOnly.checked; apply();
      } else if (event.target === roomInput || event.target === nameInput) {
        saveIdentity();
      }
    };
    for (const inputEl of [roomInput, nameInput]) {
      inputEl.addEventListener("keydown", event => {
        if (event.key === "Enter") {
          event.preventDefault();
          saveIdentity();
        }
      });
    }
    sync();
  }

  const heartbeat = window.setInterval(() => room.tick(), 500);
  return {
    room, remote, chat, avatar, settings, closeInput, startSeat,
    stand() {
      if (!game.sitting || !game.socialSeat) return;
      const slot = game.socialSeat;
      game.socialSeat = null; game.sitting = false;
      for (const distance of [.6, 1.1, 1.4]) {
        for (const offset of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
          const angle = slot.yaw + offset;
          const x = slot.x - Math.sin(angle) * distance, z = slot.z - Math.cos(angle) * distance;
          if (game.fits(x, z)) { game.x = x; game.z = z; return; }
        }
      }
    },
    key(event, down) {
      const { code } = event;
      if (!form.hidden) { if (down && code === "Escape") { event.preventDefault(); closeInput(); } return true; }
      if (event.target?.closest?.("input, textarea, [contenteditable], dialog")) return true;
      if (!down && code === "KeyC" && chargingAt !== null) { event.preventDefault(); endCall(); return true; }
      if (!down || !active() || event.ctrlKey || event.metaKey || event.altKey) return false;
      if (code === "Enter" && event.target?.closest?.("button")) return false;
      if (!["Enter", "KeyC", "KeyL"].includes(code)) return false;
      event.preventDefault();
      if (event.repeat) return true;
      if (code === "Enter") openInput();
      if (code === "KeyC") beginCall();
      if (code === "KeyL") lamp.toggle(lanternAuto());
      return true;
    },
    matchTraveler() {
      if (game.sitting || prefs.quiet) return null;
      const nearest = [...remote.peers].filter(([id, peer]) => {
        if (!peer.avatar?.root.visible || peer.left || peer.state.dnd || chat.relations.get(id)?.companion || Math.abs(peer.frame.y - game.feetY) > 1.6) return false;
        const dx = peer.position.x - game.x, dz = peer.position.z - game.z, distance = Math.hypot(dx, dz);
        return distance < 3.2 && distance > .15 && -Math.sin(game.yaw) * dx - Math.cos(game.yaw) * dz > distance * .58;
      }).sort(([, first], [, second]) => first.distance - second.distance)[0];
      if (!nearest) return null;
      const [id, peer] = nearest, relation = chat.relation(id), now = Date.now();
      const hasCompanionIncoming = now - (relation.companionIncoming?.at ?? -Infinity) < OFFER_WINDOW;
      const kind = relation.light || hasCompanionIncoming ? "companion" : "light";
      const reply = now - (relation[`${kind}Incoming`]?.at ?? -Infinity) < OFFER_WINDOW;
      return { anchor: xyz(peer.lantern), label: kind === "light" ? (reply ? "回应举灯相照" : "举灯相照") : (reply ? "回应心火 · 成为旅伴" : "递出心火（解锁漫游轻语）"), run: () => {
        if (!chat.exchange(kind, id, Date.now())) return false;
        lamp.raise(); avatar.triggerChime(); game.audio.touch("chime");
        if (!reply) game.showDiscovery(kind === "light" ? "已举灯" : "已递出心火", "等待旅人回应。" );
        return true;
      } };
    },
    matchSeat(facing) {
      if (game.sitting) return false;
      const id = Object.keys(SOCIAL_SEATS).find(key => {
        const center = SOCIAL_SEATS[key].center;
        return Math.hypot(game.x - center[0], game.z - center[1]) < .85 || facing(game, ...center, 3.35, .43);
      });
      if (!id) return false;
      const { center: [x, z], label, height } = SOCIAL_SEATS[id];
      return { label, anchor: [x, game.walkHeight(x, z) + height + .2, z], run: () => startSeat(id) };
    },
    seatAnchors() { return Object.values(SOCIAL_SEATS).map(({ center: [x, z], height }) => [x, game.walkHeight(x, z) + height + .2, z]); },
    event(type, data) { room.event(type, data); },
    remoteCatch(x, y, z, time) { catches.play(x, y, z, time); },
    ritual(ritual, x, z, extra = {}) {
      const y = ritual === "sky-lantern" ? game.walkHeight(skyLanternPoint.x, skyLanternPoint.z) : game.walkHeight(x, z);
      room.event("ritual", { ritual, x, y, z, ...extra });
    },
    syncFirstPerson(isFirstPerson) {
      if (isFirstPerson) avatar.setFirstPerson(true);
      else avatar.setFirstPerson(false);
    },
    update(time, dt, speed, captured) {
      updateSeat();
      room.tick();
      const now = Date.now(), local = state(), camera = game.scene.camera;
      const cinema = !!point();
      const swimming = Boolean(game.swimCtrl?.swimming);
      const thirdPerson = Boolean(game.isThirdPerson?.()) && !cinema;
      const offset = cinema || thirdPerson || swimming ? 0 : .34;
      if (cinema || thirdPerson || swimming) {
        avatar.setFirstPerson(false);
      } else if (captured) {
        avatar.setFirstPersonVisibility("hidden");
      } else {
        avatar.setFirstPerson(true);
      }
      const displayYaw = thirdPerson && Number.isFinite(game.avatarYaw) ? game.avatarYaw : local.yaw;
      avatar.root.position.set(local.x + Math.sin(displayYaw) * offset, local.y, local.z + Math.cos(displayYaw) * offset);
      avatar.root.rotation.y = displayYaw;
      avatar.update(dt, { ...local, yaw: displayYaw, pitch: camera.rotation.x, speed, reducedMotion: game.reduceMotion.matches });
      lamp.update(time, dt, { auto: lanternAuto(), speed, reduced: game.reduceMotion.matches,
        blocked: captured || thirdPerson || game.instrument.active || game.cardPicker.active ? "foreground" : !game.running || cinema || game.dialog.open || !form.hidden });
      remote.update(now, dt, camera.position, { dark: night() || game.inWaterfallRealm(), reducedMotion: game.reduceMotion.matches, realmId: local.realmId });
      catches.update(time, game.reduceMotion.matches);
      if (now - lastUi >= 32) {
        camera.updateMatrixWorld(); updateUI(now, local);
        seating.update([local, ...[...room.peers.values()].map(peer => peer.state)]);
        lastUi = now;
      }
    },
    lanternOn: () => lamp.isOn(lanternAuto()),
    foreground: lamp.visible,
    dispose() {
      window.clearInterval(heartbeat); room.dispose(); remote.dispose(); avatar.dispose(); lamp.dispose(); seating.dispose(); catches.dispose();
      overlay.hidden = true; closeInput(); bubbleLayer.replaceChildren(); edge.hidden = true;
    },
  };
}
import * as T from "three";
