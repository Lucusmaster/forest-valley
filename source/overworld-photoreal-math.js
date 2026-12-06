/**
 * source/overworld-photoreal-math.js
 * Zero-dependency math helpers for photorealistic rendering:
 * - AgX-inspired smooth highlight rolloff curve
 * - Texel-snapped player-following shadow frustum (prevents shadow shimmer)
 * - Eye-adaptation auto-exposure controller
 */

/** Smooth AgX-inspired scalar tone curve (monotonic, creamy highlight rolloff) */
export function agxToneScalar(x) {
  const v = Math.max(0, x);
  // Inset + soft S-curve rolloff
  const a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return Math.max(0, Math.min(1, (v * (a * v + b)) / (v * (c * v + d) + e)));
}

/**
 * Compute texel-snapped directional shadow target around player (x, z).
 * Tightens shadowSpan from 52m to 28m (~3.5x sharper shadows) with zero edge swimming.
 */
export function computeSnappedShadowTarget(playerX, playerZ, shadowSpan = 28, shadowMapSize = 2048) {
  const worldTexel = (shadowSpan * 2) / Math.max(256, shadowMapSize);
  return {
    x: Math.round(playerX / worldTexel) * worldTexel,
    z: Math.round(playerZ / worldTexel) * worldTexel,
    worldTexel,
  };
}

/** Smooth cinema auto-exposure adapting between sunlit meadows and shady pine groves */
export class AutoExposureController {
  constructor({ minExposure = 0.88, maxExposure = 1.24, speed = 1.8 } = {}) {
    this.minExposure = minExposure;
    this.maxExposure = maxExposure;
    this.speed = speed;
    this.current = 1.04;
  }

  update(dt, baseExposure, canopyShade01 = 0) {
    // Under dense forest canopy (canopyShade01 -> 1), gently lift exposure like a human eye
    const target = Math.max(
      this.minExposure,
      Math.min(this.maxExposure, baseExposure * (1.0 + canopyShade01 * 0.14)),
    );
    const k = 1 - Math.exp(-dt * this.speed);
    this.current += (target - this.current) * k;
    return this.current;
  }
}
