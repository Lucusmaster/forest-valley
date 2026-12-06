import { sheets } from "./sheets.js";
import { popoverPicker, segmented } from "./ui-controls.js";
import { conchNoteLimit } from "./sound-conch.js";

export const instrumentNames = { kalimba: "溪谷拇指琴", flute: "林脊竹笛", harp: "原木竖琴", ocarina: "星夜陶笛", handpan: "空灵手碟" };
export function parseSheetCode(value, zeroBased = false) {
  const code = value.trim().split(/\s+/);
  if (code.length > 256 || code.some(part => !/^\d{1,2}$/.test(part))) return null;
  const numbers = code.map(Number);
  const base = zeroBased || numbers.includes(0) ? 0 : 1;
  if (numbers.some(n => n < base || n > base + 14)) return null;
  return numbers.map(n => n - base);
}

const layouts = {
  yhn: ["KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon", "KeyN", "KeyM", "Comma", "Period", "Slash"],
  qaz: ["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyZ", "KeyX", "KeyC", "KeyV", "KeyB"]
};
const symbols = { Semicolon: ";", Comma: ",", Period: ".", Slash: "/" };
const pitches = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24];
const realmHandpanPitches = [62, 65, 67, 67, 69, 72, 72, 74, 77, 79, 79, 81, 84, 84, 86];
const degrees = ["1", "2", "3", "4", "5", "6", "7", "1̇", "2̇", "3̇", "4̇", "5̇", "6̇", "7̇", "1̈"];
const excluded = [3, 6, 10, 13];
const tuning = { morning: 7, day: 0, dusk: 5, twilight: 3 };
export const instrumentMidi = (index, atmosphere, transpose = 0) => 60 + pitches[index] + (tuning[atmosphere] || 0) + transpose;

export class ValleyInstrument {
  voices = new Map();
  recentMelody = [];
  constructor(game, panel, toggle) {
    this.game = game;
    this.panel = panel;
    this.toggle = toggle;
    panel.innerHTML = '<div class="instrument-settings"><button type="button" data-assist aria-pressed="false">五声安心</button></div><div class="instrument-settings"><div class="instrument-tuning"><button type="button" aria-label="降低半音">−</button><button type="button" aria-label="复位移调">0</button><button type="button" aria-label="升高半音">+</button></div></div><div class="instrument-grid"></div><div class="instrument-status" aria-live="polite"></div>';
    this.equipped = segmented("随身乐器", []);
    this.layout = segmented("键位", [["yhn", "YHN"], ["qaz", "QAZ"]]);
    this.sheet = popoverPicker("跟弹乐谱", [["", "自由弹奏"]]);
    panel.children[0].prepend(this.equipped.element);
    panel.children[0].append(this.layout.element);
    panel.children[1].prepend(this.sheet.element);
    this.assist = panel.querySelector("[data-assist]");
    const [lower, reset, higher] = panel.querySelector(".instrument-tuning").children;
    this.tuneDisplay = reset;
    this.status = panel.querySelector(".instrument-status");
    const grid = panel.querySelector(".instrument-grid");
    this.buttons = degrees.map((degree, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "instrument-key";
      button.setAttribute("aria-label", "音级 " + degree);
      const mark = [0, 7, 14].includes(i) ? "◇" : [2, 4, 9, 11].includes(i) ? "○" : "□";
      button.innerHTML = '<span aria-hidden="true">' + mark + '</span><kbd></kbd>';
      button.onpointerdown = event => {
        if (event.button !== 0) return;
        event.preventDefault();
        if (this.start(i, event.pointerId)) button.setPointerCapture(event.pointerId);
      };
      button.onpointerup = button.onpointercancel = button.onlostpointercapture =
        event => this.release(event.pointerId);
      button.onclick = event => {
        if (event.detail === 0 && this.start(i, "button")) this.release("button");
      };
      grid.append(button);
      return button;
    });
    const custom = document.createElement("details");
    custom.className = "sheet-code";
    custom.innerHTML = '<summary>自定义谱码</summary><div><input type="text" aria-label="谱码" placeholder="例如 1 3 5"><label><input type="checkbox">从 0 开始</label><button type="button">开始跟弹</button><button type="button">复制当前谱码</button></div>';
    panel.append(custom);
    const [input, base] = custom.querySelectorAll("input");
    const [apply, copy] = custom.querySelectorAll("button");
    apply.onclick = () => {
      const notes = parseSheetCode(input.value, base.checked);
      if (!notes) { this.status.textContent = "请输入 1–15 或 0–14 范围的空格分隔数字。"; return; }
      this.custom = notes;
      this.sheet.value = "";
      this.guide();
      custom.open = false;
    };
    copy.onclick = async () => {
      const source = sheets.find(song => song.id === this.sheet.value)?.notes || this.custom;
      if (!source?.length) { this.status.textContent = "先选择一首乐谱。"; return; }
      input.value = source.map(n => n + 1).join(" ");
      base.checked = false;
      try { await navigator.clipboard.writeText(input.value); this.status.textContent = "谱码已复制"; }
      catch { input.select(); }
    };
    this.equipped.onchange = () => this.change("equipped", this.equipped.value);
    this.layout.onchange = () => this.change("keymap", this.layout.value);
    this.assist.onclick = () => this.change("pentatonicAssist", !this.prefs.pentatonicAssist);
    this.sheet.onchange = () => { this.custom = undefined; this.guide(); };
    lower.onclick = () => this.transpose(-1);
    reset.onclick = () => this.change("transpose", 0);
    higher.onclick = () => this.transpose(1);
    this.sync();
  }
  get prefs() { return this.game.save.data.music; }
  transpose(step) {
    this.change("transpose", Math.max(-6, Math.min(6, this.prefs.transpose + step)));
  }
  change(key, value) {
    this.releaseAll();
    this.prefs[key] = value;
    this.game.save.schedule();
    this.sync();
    if (key === "equipped") this.syncHeld();
    if (key === "pentatonicAssist") this.guide();
  }
  unlock(id) {
    if (!Object.hasOwn(instrumentNames, id) || this.prefs.unlockedInstruments.includes(id)) return false;
    this.prefs.unlockedInstruments.push(id);
    this.change("equipped", id);
    return true;
  }
  sync() {
    const { equipped, pentatonicAssist, keymap, transpose } = this.prefs;
    const selectedSheet = this.sheet.value;
    this.sheet.setOptions([["", "自由弹奏"], ...sheets.filter(song => this.prefs.unlockedSheets.includes(song.id)).map(song => [song.id, song.name])]);
    this.sheet.value = this.prefs.unlockedSheets.includes(selectedSheet) ? selectedSheet : "";
    this.equipped.setOptions(this.prefs.unlockedInstruments.filter(id => instrumentNames[id]).map(id => [id, instrumentNames[id]]));
    this.equipped.value = this.prefs.unlockedInstruments.includes(equipped) ? equipped : "kalimba";
    this.layout.value = keymap;
    this.assist.setAttribute("aria-pressed", String(pentatonicAssist));
    this.tuneDisplay.textContent = transpose > 0 ? "+" + transpose : String(transpose);
    (layouts[keymap] || layouts.yhn).forEach((code, i) => {
      this.buttons[i].lastElementChild.textContent = keymap === "qaz" && code === "KeyV" ? "⇧V" : symbols[code] || code.slice(3);
      this.buttons[i].disabled = pentatonicAssist && excluded.includes(i);
    });
  }
  guide() {
    const song = sheets.find(item => item.id === this.sheet.value);
    this.notes = (song?.notes || this.custom)?.map(i => this.prefs.pentatonicAssist && excluded.includes(i) ? i - 1 : i) || [];
    this.beat = 0;
    this.status.textContent = "";
    this.highlight();
  }
  highlight() {
    this.buttons.forEach((key, i) => key.classList.toggle("target", i === this.notes?.[this.beat]));
  }
  start(i, input) {
    if (!this.active || this.buttons[i].disabled || this.voices.has(input)) return false;
    const midi = this.prefs.equipped === "handpan" && this.game.inWaterfallRealm()
      ? realmHandpanPitches[i] : instrumentMidi(i, this.game.scene.getAtmosphere().id, this.prefs.transpose);
    const now = performance.now();
    const gap = now - this.recordedAt;
    if (this.recordOnNext || !(gap <= 4000)) this.recentMelody.length = 0;
    this.recordOnNext = false;
    this.recentMelody.push({ i, instrument: this.prefs.equipped, dt: this.recentMelody.length ? Math.round(gap) : 0 });
    if (this.recentMelody.length > conchNoteLimit) {
      this.recentMelody.shift();
      this.recentMelody[0].dt = 0;
    }
    this.recordedAt = now;
    if (this.firstNoteAt === undefined || !this.voices.size && this.game.time - this.lastNoteAt > 1.4) this.firstNoteAt = this.game.time;
    this.game.audio.setMusicActive(true);
    this.voices.set(input, { i, voice: this.game.audio.playNote(midi, this.prefs.equipped) });
    this.buttons[i].classList.add("pressed");
    this.game.scene.emitNote(midi, this.game.time);
    this.game.shareInstrumentNote(midi, this.prefs.equipped);
    this.game.scene.triggerInstrumentKey(i, this.prefs.equipped, this.game.time);
    this.lastNoteAt = this.game.time;
    if (this.notes?.[this.beat] === i) {
      this.beat++;
      if (this.beat === this.notes.length) this.status.textContent = "这一曲弹完了";
      this.highlight();
    }
    return true;
  }
  release(input) {
    const note = this.voices.get(input);
    if (!note) return;
    this.game.audio.releaseNote(note.voice);
    this.voices.delete(input);
    this.lastNoteAt = this.game.time;
    if (![...this.voices.values()].some(voice => voice.i === note.i)) this.buttons[note.i].classList.remove("pressed");
    if (!this.voices.size) this.game.audio.setMusicActive(false);
  }
  releaseAll() {
    for (const input of this.voices.keys()) this.release(input);
    this.game.audio.releaseAllNotes?.();
  }
  syncHeld() {
    const top = this.panel.getBoundingClientRect().top;
    const pad = Math.min(113, innerHeight * .145);
    const dock = 1 - 2 * Math.max(96, top - pad) / innerHeight;
    this.game.scene.setHeldInstrument(this.active, this.equipped.value, this.active ? dock : undefined);
  }
  setActive(active) {
    if (active && this.game.companionFocus.session) return;
    if (active === this.active) return;
    if (active) { this.game.stopConch(); this.recordOnNext = true; }
    this.active = active;
    this.firstNoteAt = undefined;
    if (active) this.sync();
    else this.sheet.close();
    this.releaseAll();
    this.panel.hidden = !active;
    this.syncHeld();
    this.toggle.setAttribute("aria-pressed", String(active));
    this.game.gameScreen.classList.toggle("playing-music", active);
    if (active) {
      this.game.endGesture();
      this.game.wakeHud();
      this.game.clear();
      this.game.setListening(false);
      this.game.cursorFree = true;
      if (document.pointerLockElement) {
        this.game.unlockExpected = true;
        document.exitPointerLock();
      }
      this.game.updateCursor();
    } else if (this.game.running) {
      this.game.captureCursor();
    } else {
      this.game.cursorFree = false;
      this.game.updateCursor();
    }
    this.game.syncMusic?.();
  }
  key(event, down) {
    if (!down && this.voices.has(event.code)) {
      this.release(event.code);
      return true;
    }
    if (event.target.tagName === "INPUT" && event.code !== "Escape") return false;
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    if (down && event.code === "KeyV" && (!this.active || this.prefs.keymap !== "qaz" || !event.shiftKey)) {
      if (!event.repeat) this.setActive(!this.active);
      return true;
    }
    if (!this.active) return false;
    if (event.target.closest?.(".valley-picker")) return false;
    if (down && event.code === "Escape") {
      this.setActive(false);
      return true;
    }
    const tag = event.target.tagName;
    if (tag === "INPUT") return false;
    if (tag === "BUTTON" && ["Tab", "Enter", "Space"].includes(event.code)) return false;
    const i = (layouts[this.prefs.keymap] || layouts.yhn).indexOf(event.code);
    if (i !== -1) {
      if (down && !event.repeat) this.start(i, event.code);
    }
    return event.code !== "Tab";
  }
}
