const defaultMusicBase = "./assets/music/";
export const musicAssetsAvailable = globalThis.__VALLEY_MUSIC_BASE__ !== false && globalThis.__VALLEY_MUSIC_BASE__ !== "";

export const focusTracks = Object.freeze([
  { id: "focus-campfire", title: "柴火与半卷书", subtitle: "毛毡钢琴 · 木吉他", preset: "campfire", src: "./assets/music/focus-campfire.mp3" },
  { id: "focus-lakeside", title: "月湖微光", subtitle: "空灵手碟 · 原木竖琴", preset: "lakeside", src: "./assets/music/focus-lakeside.mp3" },
]);

export const conchTracks = Object.freeze([
  { id: "conch-mirror-bay", title: "镜水微光", subtitle: "拇指琴 · 毛毡钢琴", mood: "晨雾 · 镜水湾", src: "./assets/music/conch-mirror-bay.mp3" },
  { id: "conch-pine-wind", title: "松林回响", subtitle: "竹笛 · 木吉他 · 弦乐", mood: "晴日 · 林脊风口", src: "./assets/music/conch-pine-wind.mp3" },
  { id: "conch-moon-lake", title: "月湖晚风", subtitle: "原木竖琴 · 陶笛", mood: "暮色 · 芦花月湖", src: "./assets/music/conch-moon-lake.mp3" },
  { id: "conch-starlight-lullaby", title: "萤火摇篮曲", subtitle: "空灵手碟 · 钢片琴", mood: "星夜 · 观景坡", src: "./assets/music/conch-starlight-lullaby.mp3" },
]);

export const bgmTracks = Object.freeze({
  morning: { id: "bgm-morning", title: "林间晨雾", subtitle: "极简钢琴 · 竖琴", src: "./assets/music/bgm-morning.mp3" },
  day: { id: "bgm-day", title: "晴日溪风", subtitle: "木吉他 · 拇指琴 · 长笛", src: "./assets/music/bgm-day.mp3" },
  dusk: { id: "bgm-dusk", title: "暮色归途", subtitle: "毛毡钢琴 · 大提琴", src: "./assets/music/bgm-dusk.mp3" },
  twilight: { id: "bgm-twilight", title: "星夜微澜", subtitle: "空灵手碟 · 柔垫音", src: "./assets/music/bgm-twilight.mp3" },
});

export const focusPlaylist = Object.freeze([...focusTracks, ...conchTracks]);

const allTracks = [...focusTracks, ...conchTracks, ...Object.values(bgmTracks)];
export const trackById = Object.freeze(Object.fromEntries(allTracks.map(track => [track.id, track])));

export function defaultFocusTrack(preset) {
  return focusTracks.find(track => track.preset === preset) || focusTracks[0];
}

export class ValleyMusicPlayer {
  constructor(sound) {
    this.sound = sound;
    this.enabled = true;
    this.channels = new Map();
    this.activeId = null;
    this.activeMode = "idle";
    this.baseLevel = 0;
    this.timer = null;
    this.disposed = false;
  }
  get masterVolume() {
    return this.sound?.muted ? 0 : Math.max(0, Math.min(1, this.sound?.volume ?? 0.55));
  }
  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled && this.activeMode === "bgm") this.fadeOutAll();
    else this.syncVolume();
  }
  ensureChannel(track) {
    let channel = this.channels.get(track.id);
    if (channel) return channel;
    if (typeof Audio === "undefined") return null;
    const audio = new Audio();
    audio.preload = "none";
    const rawBase = typeof globalThis.__VALLEY_MUSIC_BASE__ === "string" && globalThis.__VALLEY_MUSIC_BASE__
      ? globalThis.__VALLEY_MUSIC_BASE__
      : defaultMusicBase;
    const base = new URL(rawBase.replace(/\/?$/, "/"), location.href);
    audio.src = new URL(track.src.split("/").at(-1), base).href;
    audio.volume = 0;
    channel = { track, audio, current: 0, target: 0, loop: true };
    audio.addEventListener("ended", () => {
      if (!channel.loop && this.activeId === track.id) {
        channel.current = 0;
        channel.target = 0;
        this.activeId = null;
        this.activeMode = "idle";
        this.onTrackEnded?.(track);
      }
    });
    this.channels.set(track.id, channel);
    return channel;
  }
  play(trackOrId, { mode = "bgm", loop = true, level = 0.36, restart = false } = {}) {
    if (this.disposed) return false;
    const track = typeof trackOrId === "string" ? trackById[trackOrId] : trackOrId;
    if (!track || !musicAssetsAvailable) return false;
    if (mode === "bgm" && !this.enabled) {
      this.fadeOutAll();
      return false;
    }
    const same = this.activeId === track.id && this.activeMode === mode;
    this.activeId = track.id;
    this.activeMode = mode;
    this.baseLevel = level;
    const targetVol = this.masterVolume * level;
    for (const [id, ch] of this.channels) {
      if (id !== track.id) ch.target = 0;
    }
    const channel = this.ensureChannel(track);
    if (!channel) return true;
    channel.loop = loop;
    channel.audio.loop = loop;
    if (restart && !same) {
      try { channel.audio.currentTime = 0; } catch {}
    } else if (restart && same) {
      try { channel.audio.currentTime = 0; } catch {}
    }
    channel.target = targetVol;
    if (channel.audio.paused) {
      const promise = channel.audio.play();
      promise?.catch?.(() => {});
    }
    this.startFadeLoop();
    return true;
  }
  syncVolume() {
    if (this.disposed) return;
    const activeTarget = this.activeId ? this.masterVolume * this.baseLevel : 0;
    for (const [id, ch] of this.channels) {
      ch.target = id === this.activeId ? activeTarget : 0;
    }
    if (this.channels.size) this.startFadeLoop();
  }
  fadeOutAll() {
    this.activeId = null;
    this.activeMode = "idle";
    this.baseLevel = 0;
    for (const ch of this.channels.values()) ch.target = 0;
    if (this.channels.size) this.startFadeLoop();
  }
  startFadeLoop() {
    if (this.timer || this.disposed) return;
    this.timer = setInterval(() => {
      let busy = false;
      for (const ch of this.channels.values()) {
        const diff = ch.target - ch.current;
        if (Math.abs(diff) <= 0.012) {
          ch.current = ch.target;
        } else {
          const step = diff > 0 ? 0.026 : 0.042;
          ch.current += Math.sign(diff) * Math.min(Math.abs(diff), step);
          busy = true;
        }
        try { ch.audio.volume = Math.max(0, Math.min(1, ch.current)); } catch {}
        if (ch.current <= 0.001 && ch.target === 0 && !ch.audio.paused) {
          try { ch.audio.pause(); } catch {}
        }
      }
      if (!busy) {
        clearInterval(this.timer);
        this.timer = null;
      }
    }, 45);
  }
  stats() {
    const track = this.activeId ? trackById[this.activeId] : null;
    return {
      enabled: this.enabled,
      mode: this.activeMode,
      trackId: this.activeId,
      title: track?.title ?? null,
    };
  }
  dispose() {
    this.disposed = true;
    clearInterval(this.timer);
    this.timer = null;
    for (const ch of this.channels.values()) {
      try { ch.audio.pause(); ch.audio.removeAttribute("src"); ch.audio.load(); } catch {}
    }
    this.channels.clear();
    this.activeId = null;
    this.activeMode = "idle";
  }
}
