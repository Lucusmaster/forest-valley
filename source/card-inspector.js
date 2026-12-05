import * as T from "three";
import { cardById, cardDeck } from "./card-deck.js";
import { cardHeight } from "./tarot-card.js";

const layer = 6, distance = .84, circle = Math.PI * 2;
const clamp = T.MathUtils.clamp;
const smooth = t => t * t * (3 - 2 * t);
const easeOut = t => 1 - (1 - t) ** 3;
const follow = (from, to, rate, dt) => T.MathUtils.lerp(from, to, 1 - Math.exp(-rate * dt));

export function createCardInspector(camera, track, makeCard) {
  const root = new T.Group();
  root.name = "held guidance card";
  root.position.z = -distance;
  root.visible = false;
  camera.add(root);
  const models = [makeCard(true), makeCard(true)];
  for (const { group } of models) {
    group.visible = false;
    root.add(group);
  }
  const dustGeometry = new T.SphereGeometry(1, 6, 4);
  const dustMaterials = [0xffd58e, 0xabffe1, 0xe6b4ff].map(color =>
    new T.MeshBasicMaterial({ color, fog: false, transparent: true, opacity: 0, depthWrite: false }));
  for (const resource of [dustGeometry, ...dustMaterials]) track.add(resource);
  const dust = new T.Group();
  const motes = Array.from({ length: 22 }, (_, i) => {
    const mote = new T.Mesh(dustGeometry, dustMaterials[i % dustMaterials.length]);
    dust.add(mote);
    return mote;
  });
  dust.visible = false;
  root.add(dust);
  root.traverse(object => object.layers.set(layer));
  const rim = new T.DirectionalLight(0xc5defd, 0);
  rim.position.set(.6, .14, -1.06);
  rim.target.position.set(0, 0, -distance);
  rim.layers.set(layer);
  camera.add(rim, rim.target);
  let viewport = { width: 1, height: 1, total: 1, center: .5 };
  let open = false, shown = models[0], leaving, trick, slide = 1, direction = 1, leavingX = 0, heldId = null;
  let lift = 0, yaw = 0, pitch = 0, targetYaw = 0, targetPitch = 0, zoom = 1, targetZoom = 1;
  let cardScale = 0, dock = 0;

  function clear(model) {
    model.group.visible = false;
    model.set(null);
  }
  function resetPose() {
    yaw = targetYaw = -.12;
    pitch = targetPitch = -.075;
    trick = null;
    dust.visible = false;
  }
  function turnOffset() {
    return trick ? trick.angle * (trick.flourish ? smooth(trick.age) : easeOut(trick.age)) : 0;
  }
  function settleTurn(offset = turnOffset()) {
    yaw = (yaw + offset) % circle;
    targetYaw = (targetYaw + offset) % circle;
    // Keep both values on the same revolution if the spring straddles zero.
    targetYaw = yaw + Math.atan2(Math.sin(targetYaw - yaw), Math.cos(targetYaw - yaw));
    trick = null;
  }
  function hide() {
    open = root.visible = dust.visible = false;
    rim.intensity = 0;
    lift = 0;
    for (const model of models) clear(model);
    leaving = null;
    heldId = null;
  }
  function start(card, reduced) {
    if (root.visible) hide();
    open = root.visible = true;
    lift = reduced ? 1 : 0;
    slide = zoom = targetZoom = 1;
    cardScale = 0;
    resetPose();
    heldId = card.id;
    shown.set(card);
    shown.group.visible = true;
  }
  function deal(card, step, reduced) {
    if (!open) return;
    heldId = card.id;
    if (reduced) {
      shown.set(card);
      resetPose();
      return;
    }
    const incoming = models.find(model => model !== shown);
    leaving = shown;
    leavingX = leaving.group.position.x;
    shown = incoming;
    shown.set(card);
    shown.group.visible = true;
    resetPose();
    direction = step;
    slide = 0;
  }
  function turn(flourish, reduced) {
    if (!open || trick || (reduced && flourish)) return;
    const angle = flourish ? 2 * circle : Math.PI;
    if (reduced) { settleTurn(angle); return; }
    trick = { angle, flourish, age: 0 };
  }
  function drag(dx, dy, reduced) {
    if (trick) settleTurn();
    targetYaw += dx * .012;
    targetPitch += dy * .012;
    if (reduced) { yaw = targetYaw; pitch = targetPitch; }
  }
  function update(dt, reduced) {
    if (!root.visible) return;
    if (reduced && trick) settleTurn(trick.angle);
    if (reduced && leaving) { clear(leaving); leaving = null; }
    lift = reduced ? Number(open) : follow(lift, Number(open), open ? 13 : 15, dt);
    if (!open && lift < .025) { hide(); return; }
    zoom = reduced ? targetZoom : follow(zoom, targetZoom, 16, dt);
    yaw = reduced ? targetYaw : follow(yaw, targetYaw, 20, dt);
    pitch = reduced ? targetPitch : follow(pitch, targetPitch, 20, dt);
    if (trick) {
      trick.age = Math.min(1, trick.age + dt / (trick.flourish ? .94 : .47));
      if (trick.age === 1) settleTurn(trick.angle);
    }
    slide = reduced ? 1 : Math.min(1, slide + dt * 3.7);
    const mixing = easeOut(slide);
    const viewHeight = 2 * distance * Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    const fit = Math.min(viewport.height * .60, viewport.width * .72, 445);
    const scale = viewHeight * fit / (cardHeight * viewport.total);
    const center = viewHeight * (.5 - viewport.center / viewport.total);
    cardScale = !cardScale || reduced ? scale : follow(cardScale, scale, 19, dt);
    dock = !dt || reduced || lift < .03 ? center : follow(dock, center, 19, dt);
    const arc = trick ? Math.sin(Math.PI * trick.age) : 0;
    const bank = trick?.flourish ? arc * .30 : 0;
    const hop = trick ? (trick.flourish ? .055 : .047) * arc : 0;
    root.scale.setScalar(cardScale * zoom * (.81 + .19 * lift));
    root.position.y = dock - (1 - lift) * viewHeight * .46;
    rim.intensity = .9;
    shown.group.position.set((1 - mixing) * direction * .32, hop, 0);
    shown.group.rotation.set(pitch + .21 * bank, yaw + turnOffset(), bank, "YXZ");
    if (leaving) {
      leaving.group.position.x = T.MathUtils.lerp(leavingX, -direction * .32, mixing);
      leaving.group.position.z = -.025 * mixing;
      if (slide === 1) { clear(leaving); leaving = null; }
    }
    dust.visible = Boolean(trick?.flourish && !reduced);
    if (dust.visible) {
      for (const material of dustMaterials) material.opacity = arc * .74;
      motes.forEach((mote, i) => {
        const phase = i * 2.39996 + trick.age * 4.5, radius = .13 + i % 5 * .022 + trick.age * .045;
        mote.position.set(Math.cos(phase) * radius, (i / motes.length - .5) * .53 + .05 * trick.age,
          Math.sin(phase) * radius * .65);
        mote.scale.setScalar((.0015 + i % 4 * .0007) * (.7 + .3 * Math.sin(phase * 2)));
      });
    }
  }
  return {
    open: start, deal, turn, drag, update, hide,
    close(reduced) { open = false; if (reduced) hide(); },
    resize(width, height, total, center) { viewport = { width, height, total, center }; },
    zoomBy(ratio) { targetZoom = clamp(targetZoom * ratio, .78, 1.45); },
    visible: () => root.visible,
    cardId: () => heldId,
  };
}

export function bindCardInspector(panel, model, { standCards, pinCard, isPinned, onClose, onChat, getCarryNote, reducedMotion, signal }) {
  const stage = panel.querySelector(".card-stage");
  const buttons = Object.fromEntries([...panel.querySelectorAll("[data-card-action]")].map(
    button => [button.dataset.cardAction, button]));
  const name = panel.querySelector("#card-inspector-name");
  const badge = panel.querySelector(".card-tier");
  const serial = panel.querySelector(".card-serial");
  const position = panel.querySelector(".card-position");
  const line = panel.querySelector(".card-line");
  const reading = panel.querySelector(".card-reading");
  const readingText = reading.querySelector("p");
  const windDraw = panel.querySelector("[data-wind-draw]");
  const carryNote = panel.querySelector("[data-carry-note]");
  buttons.chat.parentElement.hidden = !onChat;
  const touches = new Map();
  let cards = [], card, index, all = false, lastTap, lastMove;
  const on = (element, type, run, options) => element.addEventListener(type, run, { signal, ...options });
  const measure = () => {
    if (panel.hidden) return;
    model.resize(stage.clientWidth, stage.clientHeight, panel.clientHeight, stage.offsetTop + stage.clientHeight / 2);
  };
  const observer = new ResizeObserver(measure);
  observer.observe(stage);
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });

  function paint(keepReading = false) {
    name.textContent = card.name;
    badge.textContent = card.tier ? "L" + card.tier + " · " + card.tierName : "";
    badge.hidden = !card.tier;
    badge.style.setProperty("--card-edge", card.edgeColor || "var(--gold)");
    serial.textContent = card.serial || "";
    position.textContent = (index + 1) + " / " + cards.length;
    line.textContent = card.line || "";
    line.hidden = !card.line;
    readingText.textContent = card.reading || "";
    reading.hidden = !card.reading;
    if (!keepReading) { reading.open = false; readingText.scrollTop = 0; }
    const pinned = isPinned(card.id);
    buttons.pin.disabled = !cardById(card.id);
    buttons.pin.setAttribute("aria-pressed", String(pinned));
    buttons.pin.textContent = pinned ? "已设为主位" : "设为展架主位";
    buttons.scope.setAttribute("aria-pressed", String(all));
    const deckLabel = `全部图鉴（${cardDeck.length} 张）`;
    buttons.scope.textContent = all ? deckLabel : "展示架（5 张）";
    buttons.scope.setAttribute("aria-label", all ? "切换到展示架（5 张）" : "切换到" + deckLabel);
    const note = getCarryNote?.();
    carryNote.hidden = !note;
    carryNote.textContent = note ? "随身带进溪谷的一句话：" + note : "";
    measure();
  }
  function select(next, step) {
    windDraw.hidden = true;
    index = next;
    const chosen = cards[index];
    if (chosen !== card) model.deal(chosen, step, reducedMotion.matches);
    card = chosen;
    paint();
  }
  const change = step => select((index + step + cards.length) % cards.length, step);
  function refresh(keepReading = true) {
    cards = all ? cardDeck : standCards();
    const found = cards.findIndex(item => item.id === card.id);
    if (found < 0 || cards[found] !== card) select(Math.max(0, found), 1);
    else { index = found; paint(keepReading); }
  }
  const actions = {
    prev: () => change(-1),
    next: () => change(1),
    flip: () => model.turn(false, reducedMotion.matches),
    spin: () => model.turn(true, reducedMotion.matches),
    scope() { all = !all; refresh(false); },
    pin() {
      if (buttons.pin.disabled || isPinned(card.id)) return;
      pinCard(card.id);
      refresh();
    },
    chat: () => onChat?.(card),
    close: onClose,
  };
  for (const [id, button] of Object.entries(buttons)) on(button, "click", actions[id]);
  on(reading, "toggle", () => { reading.querySelector("summary").textContent = reading.open ? "收起寄语" : "展开寄语"; });
  on(window, "keydown", event => {
    if (panel.hidden) return;
    if (event.code === "Tab") {
      const parts = [...panel.querySelectorAll("button:not(:disabled):not([hidden] *), details:not([hidden]) summary")];
      const first = parts[0], last = parts.at(-1), focused = document.activeElement;
      if ((!panel.contains(focused)) || (event.shiftKey ? first === focused : last === focused)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const action = { Escape: "close", KeyF: "flip", KeyR: "spin", ArrowLeft: "prev", KeyA: "prev",
      ArrowRight: "next", KeyD: "next" }[event.code];
    if (!action) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) actions[action]();
  }, { capture: true });

  const span = () => {
    const [a, b] = touches.values();
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  };
  on(stage, "pointerdown", event => {
    if (event.button !== 0 || touches.size >= 2) return;
    const { pointerId, clientX: x, clientY: y } = event;
    touches.set(pointerId, { x, y, travel: 0, moved: false });
    if (event.isTrusted) stage.setPointerCapture(pointerId);
    stage.classList.add("dragging");
    if (touches.size === 2) for (const pointer of touches.values()) pointer.moved = true;
  });
  on(stage, "pointermove", event => {
    const pointer = touches.get(event.pointerId);
    if (!pointer) return;
    const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
    const oldSpan = touches.size === 2 ? span() : 0;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (oldSpan) { model.zoomBy(span() / oldSpan); lastMove = null; return; }
    pointer.travel += Math.hypot(dx, dy);
    if (pointer.travel < 5) return;
    pointer.moved = true;
    lastMove = { dx, dy, at: event.timeStamp };
    model.drag(dx, dy, reducedMotion.matches);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) on(stage, type, event => {
    const pointer = touches.get(event.pointerId);
    if (!pointer) return;
    touches.delete(event.pointerId);
    if (!touches.size) stage.classList.remove("dragging");
    if (type === "pointerup" && !pointer.moved) {
      if (lastTap && event.timeStamp - lastTap.at < 320 &&
          Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 25) {
        lastTap = null;
        actions.flip();
      } else lastTap = { at: event.timeStamp, x: event.clientX, y: event.clientY };
    } else {
      lastTap = null;
      if (!touches.size && lastMove && type === "pointerup" && !reducedMotion.matches && event.timeStamp - lastMove.at < 70)
        model.drag(clamp(lastMove.dx, -25, 25) * 1.3, clamp(lastMove.dy, -25, 25) * 1.3, false);
    }
    lastMove = null;
  });
  on(stage, "wheel", event => {
    event.preventDefault();
    model.zoomBy(Math.exp(-event.deltaY * (event.deltaMode === 1 ? .048 : .0018)));
  }, { passive: false });
  return {
    get active() { return !panel.hidden; },
    open(slot, drawnCard) {
      all = Boolean(drawnCard);
      cards = all ? cardDeck : standCards();
      index = drawnCard ? cards.indexOf(drawnCard) : slot;
      card = cards[index];
      panel.hidden = false;
      windDraw.hidden = !drawnCard;
      windDraw.textContent = drawnCard ? "问风一抽 · " + card.name : "";
      paint();
      model.open(card, reducedMotion.matches);
      buttons.close.focus({ preventScroll: true });
    },
    close(immediate = false) {
      panel.hidden = true;
      for (const id of touches.keys()) if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
      touches.clear();
      stage.classList.remove("dragging");
      lastTap = lastMove = null;
      if (immediate) model.hide();
      else model.close(reducedMotion.matches);
    },
    refresh() { if (!panel.hidden) refresh(); },
  };
}
