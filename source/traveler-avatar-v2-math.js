/**
 * source/traveler-avatar-v2-math.js
 * Zero-dependency animation & shading math helpers for "lantern-traveler-v2"
 * (safe to import in Node.js unit tests without Three.js).
 */

/** Natural amber crescent-eye blinking (3.5s - 6.2s interval, 0.14s smooth blink). */
export class EyeBlinkController {
  constructor(seed = 0.5) {
    this.timer = 0;
    this.interval = 3.5 + (seed % 1) * 2.7;
    this.blinkDuration = 0.14;
    this.seed = seed;
  }

  update(dt) {
    this.timer += dt;
    if (this.timer >= this.interval + this.blinkDuration) {
      this.timer = 0;
      this.seed = (this.seed * 1.61803398875 + 0.271828) % 1;
      this.interval = 3.5 + this.seed * 2.7;
    }
    if (this.timer <= this.interval) return 0;
    const p = (this.timer - this.interval) / this.blinkDuration;
    return Math.sin(Math.min(1, Math.max(0, p)) * Math.PI); // 0 = open, 1 = closed
  }
}

/** Organic candle-flame warmth flicker for hexagonal pagoda lantern paper. */
export function computeLanternFlicker(timeSec, chimeBoost = 0) {
  const organic = Math.sin(timeSec * 7.3) * 0.045
    + Math.sin(timeSec * 13.1 + 1.4) * 0.028
    + Math.cos(timeSec * 21.7) * 0.014;
  return Math.max(0.75, 1.0 + organic + chimeBoost * 0.85);
}

/** Scale & opacity of grounded contact blob shadow as a function of jump clearance & sitBlend. */
export function computeBlobShadowParams(groundClearance = 0, sitBlend = 0) {
  const heightFade = Math.max(0, 1 - Math.max(0, groundClearance) / 2.2);
  const scale = (0.95 + sitBlend * 0.22) * (1 + Math.max(0, groundClearance) * 0.18);
  const opacity = heightFade * (0.85 + sitBlend * 0.15);
  return { scale, opacity };
}
