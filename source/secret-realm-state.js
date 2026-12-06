/**
 * source/secret-realm-state.js
 * Authoritative state machine for the Water Curtain Secret Realm ("沉星镜渊").
 * Manages global 3-tier water level, 6 rotatable mirrors, braziers, seals,
 * hidden Star Chamber, underground tidal surge timer, and localStorage persistence.
 */

export const STORAGE_KEY = "xinyu-forest-valley-secret-realm-v1";

export const WATER_LEVEL_Y = {
  0: -4.2, // Low: exposes sunken ruins (Y = -4.0), triggers 45s tidal surge
  1: 0.0,  // Mid: aligns mid bridges & 6 mirror pedestals (Y = +0.4 ~ +2.8)
  2: 6.5,  // High: lifts spirit rafts to top belfry & skylight deck (Y = +7.0)
};

export const SURGE_CONFIG = {
  cycleSec: 45,
  warningLeadSec: 8,   // T = 37s..45s: rumble, drips, camera shake
  waveDurationSec: 5.5, // Active rushing wave across sunken channel
};

export function createInitialRealmState() {
  return {
    unlocked: false,
    waterLevel: 1,
    mirrorAngles: [0, 45, 90, 180, 225, 315],
    litBraziers: [],
    sealsUnlocked: {
      eastTide: false,
      westMist: false,
      northEcho: false,
    },
    starChamberOpened: false,
    climaxCompleted: false,
    lanternUpgraded: false,
    surgeTimer: 0,
    lastSafeAnchor: "entry_ledge",
  };
}

export class SecretRealmStateStore {
  constructor({ storage = null, onChange = null } = {}) {
    this.storage = storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
    this.onChange = onChange;
    this.state = this.load();
  }

  load() {
    const base = createInitialRealmState();
    if (!this.storage) return base;
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      return {
        ...base,
        ...parsed,
        mirrorAngles: Array.isArray(parsed.mirrorAngles) && parsed.mirrorAngles.length === 6
          ? parsed.mirrorAngles.map((a) => ((Math.round(Number(a) || 0) % 360) + 360) % 360)
          : base.mirrorAngles,
        litBraziers: Array.isArray(parsed.litBraziers) ? [...new Set(parsed.litBraziers)] : [],
        sealsUnlocked: { ...base.sealsUnlocked, ...(parsed.sealsUnlocked || {}) },
        surgeTimer: 0, // Always start surge fresh on load
      };
    } catch {
      return base;
    }
  }

  save() {
    if (!this.storage) return;
    try {
      const { surgeTimer, ...persistable } = this.state;
      this.storage.setItem(STORAGE_KEY, JSON.stringify(persistable));
    } catch {
      // Ignore quota errors
    }
  }

  emit(eventType, detail = {}) {
    this.save();
    if (typeof this.onChange === "function") {
      this.onChange(eventType, this.state, detail);
    }
  }

  unlockEntrance() {
    if (this.state.unlocked) return false;
    this.state.unlocked = true;
    this.emit("unlock");
    return true;
  }

  /** Step water level by +1 or -1, or set directly to 0 | 1 | 2 */
  setWaterLevel(level, { fromRemote = false } = {}) {
    const clamped = Math.max(0, Math.min(2, Math.round(level)));
    if (clamped === this.state.waterLevel) return false;
    this.state.waterLevel = clamped;
    if (clamped !== 0) this.state.surgeTimer = 0;
    this.emit("water", { level: clamped, targetY: WATER_LEVEL_Y[clamped], fromRemote });
    return true;
  }

  stepWaterLevel(delta) {
    return this.setWaterLevel(this.state.waterLevel + (delta >= 0 ? 1 : -1));
  }

  rotateMirror(mirrorId, stepDeg = 15, { absoluteAngle = null, fromRemote = false } = {}) {
    if (mirrorId < 0 || mirrorId >= this.state.mirrorAngles.length) return false;
    const next = absoluteAngle !== null
      ? ((Math.round(absoluteAngle) % 360) + 360) % 360
      : ((this.state.mirrorAngles[mirrorId] + stepDeg) % 360 + 360) % 360;
    if (next === this.state.mirrorAngles[mirrorId]) return false;
    this.state.mirrorAngles[mirrorId] = next;
    this.emit("mirror", { mirrorId, angle: next, fromRemote });
    return true;
  }

  lightBrazier(brazierId, { fromRemote = false } = {}) {
    if (!brazierId) return false;
    const isNew = !this.state.litBraziers.includes(brazierId);
    if (isNew) this.state.litBraziers.push(brazierId);
    if (!fromRemote) this.state.lastSafeAnchor = brazierId;
    if (isNew) this.emit("brazier", { brazierId, fromRemote });
    return isNew;
  }

  unlockSeal(sealName, { fromRemote = false } = {}) {
    if (!Object.hasOwn(this.state.sealsUnlocked, sealName)) return false;
    if (this.state.sealsUnlocked[sealName]) return false;
    this.state.sealsUnlocked[sealName] = true;
    const allUnlocked = this.areAllSealsUnlocked();
    this.emit("seal", { seal: sealName, allUnlocked, fromRemote });
    return true;
  }

  areAllSealsUnlocked() {
    const s = this.state.sealsUnlocked;
    return Boolean(s.eastTide && s.westMist && s.northEcho);
  }

  openStarChamber({ fromRemote = false } = {}) {
    if (this.state.starChamberOpened) return false;
    this.state.starChamberOpened = true;
    this.emit("star-chamber", { fromRemote });
    return true;
  }

  completeClimax() {
    if (this.state.climaxCompleted) return false;
    this.state.climaxCompleted = true;
    this.state.lanternUpgraded = true;
    this.emit("climax-complete");
    return true;
  }

  /** Apply authoritative room snapshot received from ValleyRoomHub */
  applyRemoteSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== "object") return;
    if (snapshot.waterLevel === 0 || snapshot.waterLevel === 1 || snapshot.waterLevel === 2) {
      this.state.waterLevel = snapshot.waterLevel;
    }
    if (Array.isArray(snapshot.mirrorAngles) && snapshot.mirrorAngles.length === 6) {
      this.state.mirrorAngles = [...snapshot.mirrorAngles];
    }
    if (Array.isArray(snapshot.litBraziers)) {
      for (const b of snapshot.litBraziers) {
        if (!this.state.litBraziers.includes(b)) this.state.litBraziers.push(b);
      }
    }
    if (snapshot.sealsUnlocked) {
      for (const seal of Object.keys(this.state.sealsUnlocked)) {
        if (snapshot.sealsUnlocked[seal] === true) this.state.sealsUnlocked[seal] = true;
      }
    }
    if (snapshot.starChamberOpened) this.state.starChamberOpened = true;
    this.emit("remote-snapshot");
  }

  /** Advance underground tidal surge timer when in Low Water (waterLevel === 0) */
  tickSurge(dt) {
    if (this.state.waterLevel !== 0) {
      this.state.surgeTimer = 0;
      return { phase: "idle", warning01: 0, waveProgress: 0 };
    }
    const totalCycle = SURGE_CONFIG.cycleSec + SURGE_CONFIG.waveDurationSec;
    this.state.surgeTimer = (this.state.surgeTimer + dt) % totalCycle;
    const t = this.state.surgeTimer;

    if (t >= SURGE_CONFIG.cycleSec) {
      return {
        phase: "surge",
        warning01: 1,
        waveProgress: (t - SURGE_CONFIG.cycleSec) / SURGE_CONFIG.waveDurationSec,
      };
    }
    const warnStart = SURGE_CONFIG.cycleSec - SURGE_CONFIG.warningLeadSec;
    if (t >= warnStart) {
      return {
        phase: "warning",
        warning01: (t - warnStart) / SURGE_CONFIG.warningLeadSec,
        waveProgress: 0,
      };
    }
    return { phase: "calm", warning01: 0, waveProgress: 0 };
  }
}
