/**
 * source/jam-sync.js
 * Beat-quantized real-time multiplayer handpan jam scheduler.
 * - Local hits play immediately (0ms feel) and emit quantized 1/8th-beat targets.
 * - Remote hits schedule onto AudioContext.currentTime on the shared room beat grid.
 * - Includes NTP-style clock offset estimation, spatial attenuation, and eco-resonance detection.
 */

export const HANDPAN_SCALES = {
  D_minor_pentatonic: [50, 62, 65, 67, 69, 72, 74, 77, 81], // D3 + D4 F4 G4 A4 C5 D5 F5 A5
  C_major_pentatonic: [48, 60, 62, 64, 67, 69, 72, 74, 76], // C3 + C4 D4 E4 G4 A4 C5 D5 E5
};

export const JAM_DEFAULTS = {
  bpm: 72,
  subdivision: 2,          // 2 = 1/8th note grid (~416.7ms)
  minLocalIntervalMs: 120, // Anti-muddy double-tap guard
  maxLateMs: 1500,         // Drop stale packets older than 1.5s
  maxAudibleDist: 25,      // Mute remote handpan beyond 25m
  jamAuraDist: 18,         // Show warm jam aura when peer is within 18m
};

export class JamClockSync {
  constructor(options = {}) {
    this.bpm = options.bpm ?? JAM_DEFAULTS.bpm;
    this.subdivision = options.subdivision ?? JAM_DEFAULTS.subdivision;
    this.scale = options.scale ?? "D_minor_pentatonic";
    this.anchorServerMs = Date.now();
    this.clockOffsetMs = 0; // serverNow - localNow
    this.rttMs = 0;
    this.samples = [];
    this.lastLocalPlayMs = 0;
    this.localHistory = []; // For solo ecological resonance detection
  }

  /** Step duration in milliseconds (1/8th note at 72 BPM = 416.67ms) */
  get stepMs() {
    return (60_000 / this.bpm) / this.subdivision;
  }

  /** Apply initial room-sync or pong packet from server */
  applyServerSync({ serverNow, clientSentMs = null, localReceiveMs = Date.now(), jamClock = null }) {
    if (jamClock) {
      this.synced = true;
      if (typeof jamClock.bpm === "number" && jamClock.bpm > 30 && jamClock.bpm < 200) {
        this.bpm = jamClock.bpm;
      }
      if (typeof jamClock.anchorServerMs === "number" && jamClock.anchorServerMs !== this.anchorServerMs) {
        this.samples.length = 0;
        this.anchorServerMs = jamClock.anchorServerMs;
      }
      if (typeof jamClock.scale === "string" && jamClock.scale in HANDPAN_SCALES) {
        this.scale = jamClock.scale;
      }
    }

    if (typeof serverNow === "number") {
      const rtt = typeof clientSentMs === "number" ? Math.max(0, localReceiveMs - clientSentMs) : 0;
      const estimatedOffset = serverNow - (localReceiveMs - rtt * 0.5);
      this.rttMs = rtt;
      this.samples.push(estimatedOffset);
      if (this.samples.length > 7) this.samples.shift();
      // Median filter resists transient network spikes
      const sorted = [...this.samples].sort((a, b) => a - b);
      this.clockOffsetMs = sorted[Math.floor(sorted.length / 2)];
    }
  }

  nowServerMs(localNowMs = Date.now()) {
    return localNowMs + this.clockOffsetMs;
  }

  /** Quantize a local hit to the nearest upcoming 1/8th-beat index for broadcast */
  quantizeOutgoingBeat(localNowMs = Date.now()) {
    const elapsed = this.nowServerMs(localNowMs) - this.anchorServerMs;
    const exactStep = elapsed / this.stepMs;
    // Snap to next 1/8th beat so remote peers have a clean scheduling window
    return Math.ceil(exactStep);
  }

  /**
   * Compute Web Audio scheduled time (in AudioContext seconds) for an incoming remote note.
   * Returns null if packet is too stale (> maxLateMs).
   */
  scheduleRemoteNoteTime(targetStepIndex, audioCurrentTime, localNowMs = Date.now()) {
    const serverNow = this.nowServerMs(localNowMs);
    const targetServerMs = this.anchorServerMs + targetStepIndex * this.stepMs;
    let deltaMs = targetServerMs - serverNow;

    if (deltaMs < -JAM_DEFAULTS.maxLateMs) {
      return null; // Too old, drop to prevent note pileup
    }
    if (deltaMs < 12) {
      // Missed target slot slightly: shift cleanly to the next 1/8th beat slot
      const nextStep = Math.ceil((serverNow - this.anchorServerMs) / this.stepMs);
      deltaMs = Math.max(15, (this.anchorServerMs + nextStep * this.stepMs) - serverNow);
    }
    return audioCurrentTime + deltaMs / 1000;
  }

  /** Enforce 120ms local cooldown and record note for ecological resonance */
  registerLocalHit(midi, localNowMs = Date.now()) {
    if (localNowMs - this.lastLocalPlayMs < JAM_DEFAULTS.minLocalIntervalMs) {
      return null;
    }
    this.lastLocalPlayMs = localNowMs;
    this.localHistory.push({ midi, ts: localNowMs });
    // Keep 8-second sliding window
    const cutoff = localNowMs - 8000;
    while (this.localHistory.length && this.localHistory[0].ts < cutoff) {
      this.localHistory.shift();
    }
    return {
      midi,
      beat: this.quantizeOutgoingBeat(localNowMs),
      scale: this.scale,
      ecologicalResonance: this.checkEcologicalResonance(),
    };
  }

  /**
   * Solo eco-resonance rule:
   * >= 4 notes within 8s, with consecutive gaps between 350ms and 1800ms (calm tempo).
   */
  checkEcologicalResonance() {
    if (this.localHistory.length < 4) return false;
    const recent = this.localHistory.slice(-4);
    for (let i = 1; i < recent.length; i++) {
      const gap = recent[i].ts - recent[i - 1].ts;
      if (gap < 350 || gap > 1800) return false;
    }
    return true;
  }

  /** Smooth distance attenuation & stereo pan for remote player handpan */
  static computeSpatialMix(listenerPos, listenerYaw, sourcePos, maxDist = JAM_DEFAULTS.maxAudibleDist) {
    const dx = sourcePos.x - listenerPos.x;
    const dy = (sourcePos.y ?? 0) - (listenerPos.y ?? 0);
    const dz = sourcePos.z - listenerPos.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist >= maxDist) return { gain: 0, pan: 0, dist };

    // Smoothstep rolloff
    const t = Math.max(0, Math.min(1, 1 - dist / maxDist));
    const gain = t * t * (3 - 2 * t);

    // Project onto listener's right vector for stereo panning
    const rightX = Math.cos(listenerYaw);
    const rightZ = -Math.sin(listenerYaw);
    const pan = dist > 0.01 ? Math.max(-0.85, Math.min(0.85, (dx * rightX + dz * rightZ) / dist)) : 0;
    return { gain, pan, dist };
  }
}
