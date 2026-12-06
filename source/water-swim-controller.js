/**
 * source/water-swim-controller.js
 * Natural Buoyancy & Free Swimming Physics Engine for BOTH Main Overworld (Moon Lake/Creek)
 * and Secret Realm ("沉星镜渊").
 * - Smooth spring-damper buoyancy floats player naturally on the water surface
 * - Free WASD swimming with realistic water glide inertia
 * - Spacebar swims upward or vaults smoothly onto shorelines, docks, or Spirit Rafts
 */

export const SWIM_DEFAULTS = {
  wadeMaxDepth: 0.65,      // Shallower than 0.65m = normal wading on feet
  floatDraft: 1.05,        // Target feet depth below water surface (keeps eyes ~0.6m above water!)
  buoyancySpring: 26.0,    // Restoring spring acceleration toward target float level
  waterDragY: 5.8,         // Vertical water damping
  swimSpeedSlow: 2.8,      // Normal WASD swim speed (m/s)
  swimSpeedFast: 4.2,      // Shift fast swim speed (m/s)
  swimAccelRate: 7.5,      // Smooth water glide inertia (vs 22 on land)
  vaultImpulse: 5.6,       // Spacebar vault velocity to climb onto shore/rafts
  gravity: 14.0,
};

export class WaterSwimController {
  constructor(options = {}) {
    this.cfg = { ...SWIM_DEFAULTS, ...options };
    this.swimming = false;
    this.wading = false;
    this.submersion = 0;
  }

  /**
   * Step vertical buoyancy & swimming state.
   * Returns updated { feetY, verticalSpeed, grounded, swimming, wading, maxHorizSpeed, accelRate }.
   */
  step({
    dt,
    feetY,
    verticalSpeed,
    grounded,
    floorY,
    waterSurfaceY,
    jumpPressed = false,
    divePressed = false,
    fast = false,
    timeSec = 0,
  }) {
    const waterDepth = waterSurfaceY - floorY;
    const isDeepWater = waterDepth >= this.cfg.wadeMaxDepth;
    const belowSurface = feetY < waterSurfaceY - 0.35;

    // Enter swim mode in deep water once player drops/walks past waist depth
    if (isDeepWater && belowSurface) {
      this.swimming = true;
      this.wading = false;
    } else if (!isDeepWater && feetY >= floorY - 0.05) {
      this.swimming = false;
      this.wading = waterDepth > 0.08;
    }

    if (!this.swimming) {
      this.submersion = Math.max(0, waterSurfaceY - feetY);
      return {
        feetY,
        verticalSpeed,
        grounded,
        swimming: false,
        wading: this.wading,
        maxHorizSpeed: this.wading ? (fast ? 4.3 : 3.1) : (fast ? 5.4 : 3.9),
        accelRate: 22,
      };
    }

    // --- Active Free Swimming & Natural Buoyancy ---
    let vy = verticalSpeed;
    let y = feetY;

    // Gentle wave bobbing at surface equilibrium
    const bob = Math.sin(timeSec * 2.1) * 0.045;
    const targetFloatY = waterSurfaceY - this.cfg.floatDraft + bob;

    // Spring buoyancy force pulls player naturally back to water surface
    const depthError = targetFloatY - y;
    const buoyancyAcc = Math.max(-16, Math.min(24, depthError * this.cfg.buoyancySpring));
    vy += buoyancyAcc * dt;

    // Vertical swim controls: Space rises / vaults onto ledges; dive key sinks gently
    if (jumpPressed) {
      const nearSurface = y >= targetFloatY - 0.35;
      if (nearSurface) {
        vy = Math.max(vy, this.cfg.vaultImpulse);
      } else {
        vy += 15.0 * dt;
      }
    } else if (divePressed) {
      vy -= 11.0 * dt;
    }

    // Exponential vertical water damping (prevents bouncy oscillation)
    vy *= Math.exp(-this.cfg.waterDragY * dt);
    y += vy * dt;

    // Floor clamp (never clip through riverbed or sunken cavern floor)
    if (y < floorY) {
      y = floorY;
      if (vy < 0) vy = 0;
    }

    // Smooth exit onto shallow shore or high ledge when vaulting up
    let nextGrounded = false;
    if (y >= waterSurfaceY - 0.25 && vy > 1.5 && waterDepth < 1.15) {
      this.swimming = false;
    }
    if (!isDeepWater && y <= floorY + 0.06) {
      this.swimming = false;
      nextGrounded = true;
    }

    this.submersion = Math.max(0, waterSurfaceY - y);

    return {
      feetY: y,
      verticalSpeed: vy,
      grounded: nextGrounded,
      swimming: this.swimming,
      wading: false,
      maxHorizSpeed: fast ? this.cfg.swimSpeedFast : this.cfg.swimSpeedSlow,
      accelRate: this.cfg.swimAccelRate,
    };
  }
}
