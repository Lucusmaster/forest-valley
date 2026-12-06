/**
 * source/secret-realm-puzzles.js (v2 Polished)
 * Core interlocking puzzle mechanics for the Water Curtain Secret Realm:
 * 1. WaterLevelController (smooth 3-tier water & raft elevation + floor sampling)
 * 2. LightRayPuzzle (up to 6-bounce THREE.Raycaster mirror puzzle + submerged cutoff)
 * 3. MistBridgeController (lantern reveal 2.5s decay + oil budget + horizontal crosswind push vector)
 * 4. EchoChordPuzzle (1.2s cave echo window + fifth-interval chord D+A lock)
 * 5. SafeRespawnController (0.8s smooth fade return + East Tidal Surge alcove protection)
 */

import * as T from "three";
import { WATER_LEVEL_Y } from "./secret-realm-state.js";

/** 1. Global 3-tier water elevation & floating raft controller */
export class WaterLevelController {
  constructor(waterMesh, rafts = [], initialLevel = 1) {
    this.waterMesh = waterMesh;
    this.rafts = rafts;
    this.currentY = WATER_LEVEL_Y[initialLevel] ?? 0;
    this.targetY = this.currentY;
  }

  setTargetLevel(level) {
    this.targetY = WATER_LEVEL_Y[level] ?? 0;
  }

  update(dt, clock) {
    const rate = 1 - Math.exp(-dt * 1.8);
    this.currentY += (this.targetY - this.currentY) * rate;
    if (this.waterMesh) {
      this.waterMesh.position.y = this.currentY;
    }
    for (let i = 0; i < this.rafts.length; i++) {
      const raft = this.rafts[i];
      const floorY = raft.userData.minFloorY ?? -3.8;
      const bob = Math.sin(clock * 1.7 + i * 2.1) * 0.06;
      raft.position.y = Math.max(floorY, this.currentY + 0.14 + bob);
    }
    return this.currentY;
  }
}

/** 2. Real-time 6-bounce Raycaster Light Beam Puzzle */
export class LightRayPuzzle {
  constructor({ emitters = [], mirrors = [], receivers = [], blockers = [], maxBounces = 6 } = {}) {
    this.emitters = emitters;
    this.mirrors = mirrors;
    this.receivers = receivers;
    this.blockers = blockers;
    this.maxBounces = maxBounces;
    this.raycaster = new T.Raycaster();
  }

  solve(currentWaterY) {
    const segments = [];
    const hitReceivers = new Set();
    const hitPoints = [];

    const mirrorMeshes = this.mirrors.map((m) => m.mesh);
    const receiverMeshes = this.receivers.map((r) => r.mesh);
    const testObjects = [...mirrorMeshes, ...receiverMeshes, ...this.blockers];

    for (const emitter of this.emitters) {
      let origin = emitter.origin.clone();
      let dir = emitter.dir.clone().normalize();
      let lastMirrorId = null;

      for (let bounce = 0; bounce < this.maxBounces; bounce++) {
        if (origin.y <= currentWaterY) break;

        this.raycaster.set(origin, dir);
        this.raycaster.far = 90;
        const hits = this.raycaster.intersectObjects(testObjects, false);

        let endPoint = origin.clone().addScaledVector(dir, 90);
        let hitRecord = null;
        let hitWater = false;

        if (dir.y < -1e-4) {
          const tWater = (currentWaterY - origin.y) / dir.y;
          if (tWater > 0 && tWater < 90) {
            endPoint = origin.clone().addScaledVector(dir, tWater);
            hitWater = true;
          }
        }

        for (const h of hits) {
          const m = this.mirrors.find((item) => item.mesh === h.object);
          if (m && m.id === lastMirrorId && h.distance < 0.25) continue;
          if (h.point.y <= currentWaterY) break;
          if (h.distance < origin.distanceTo(endPoint)) {
            endPoint = h.point.clone();
            hitRecord = h;
            hitWater = false;
          }
          break;
        }

        segments.push({ start: origin.clone(), end: endPoint.clone() });
        if (hitWater) {
          hitPoints.push({ point: endPoint.clone(), kind: "water" });
          break;
        }
        if (!hitRecord) break;

        const rec = this.receivers.find((r) => r.mesh === hitRecord.object);
        if (rec) {
          hitReceivers.add(rec.id);
          hitPoints.push({ point: hitRecord.point.clone(), kind: "receiver" });
          break;
        }

        const mirror = this.mirrors.find((m) => m.mesh === hitRecord.object);
        if (mirror) {
          hitPoints.push({ point: hitRecord.point.clone(), kind: "mirror" });
          const worldNormal = (mirror.normalLocal ?? new T.Vector3(0, 0, 1))
            .clone()
            .transformDirection(mirror.mesh.matrixWorld)
            .normalize();
          if (worldNormal.dot(dir) > 0) worldNormal.negate();
          dir = dir.clone().reflect(worldNormal).normalize();
          origin = hitRecord.point.clone().addScaledVector(dir, 0.08);
          lastMirrorId = mirror.id;
          continue;
        }
        break;
      }
    }

    return { segments, hitReceivers, hitPoints };
  }
}

/**
 * 3. West-Zone Lantern Light/Dark Platforming Controller.
 * - Lantern ON: reveals platforms within 11m for 2.5s while draining oil.
 * - Lantern OFF: reveals wind gusts + applies real lateral push vector during gusts.
 */
export class MistBridgeController {
  constructor(platforms = [], { revealDuration = 2.5, revealRadius = 11, maxOil = 100 } = {}) {
    this.platforms = platforms.map((mesh) => ({
      mesh,
      timer: 0,
      solid: false,
    }));
    this.revealDuration = revealDuration;
    this.revealRadius = revealRadius;
    this.maxOil = maxOil;
    this.oil = maxOil;
    this.windClock = 0;
  }

  refillOil() {
    this.oil = this.maxOil;
  }

  /** Returns solid floor Y if player is standing on an active revealed platform */
  sampleSolidFloorY(x, z) {
    for (const p of this.platforms) {
      if (!p.solid) continue;
      const halfW = (p.mesh.userData.halfWidth ?? 1.45);
      const halfD = (p.mesh.userData.halfDepth ?? 1.45);
      if (Math.abs(x - p.mesh.position.x) <= halfW && Math.abs(z - p.mesh.position.z) <= halfD) {
        return p.mesh.position.y + (p.mesh.userData.halfHeight ?? 0.225);
      }
    }
    return null;
  }

  update(dt, playerPos, lanternOn, clock) {
    this.windClock = (this.windClock + dt) % 7.0;
    const windStrength = this.windClock > 4.5
      ? Math.sin(((this.windClock - 4.5) / 2.5) * Math.PI)
      : 0;

    // Lateral crosswind push (m/s) when player is inside West Abyss (-50 < x < -25)
    const inWindZone = playerPos.x < -25 && playerPos.x > -50;
    const windPushZ = inWindZone ? windStrength * 3.4 : 0;

    const effectiveLantern = lanternOn && this.oil > 0;
    if (effectiveLantern) {
      this.oil = Math.max(0, this.oil - dt * 5.2);
    }

    for (const p of this.platforms) {
      const dist = p.mesh.position.distanceTo(playerPos);
      if (effectiveLantern && dist <= this.revealRadius) {
        p.timer = this.revealDuration;
      } else {
        p.timer = Math.max(0, p.timer - dt);
      }

      p.solid = p.timer > 0.08;
      const u = p.mesh.material?.userData?.dissolveUniforms;
      if (u) {
        u.uRevealAlpha.value = Math.min(1, p.timer / 0.55);
        u.uBlinkWarn.value = p.timer > 0 && p.timer < 0.8 ? 1.0 : 0.0;
        u.uTime.value = clock;
      }
      p.mesh.visible = p.timer > 0.01;
    }

    return {
      oil01: this.oil / this.maxOil,
      windStrength,
      windPushZ,
      darkReveal01: effectiveLantern ? 0 : 1,
    };
  }
}

/** 4. North-Zone Acoustic Echo Chord Puzzle (1.2s cave echo window: D -> A fifth) */
export class EchoChordPuzzle {
  constructor({ echoDelayMs = 1200, toleranceMs = 320 } = {}) {
    this.echoDelayMs = echoDelayMs;
    this.toleranceMs = toleranceMs;
    this.pendingRootTs = null;
    this.solved = false;
  }

  onNotePlayed(midi, isOnFocalRing, nowMs = Date.now()) {
    if (this.solved || !isOnFocalRing) return { status: "ignored" };
    const pitchClass = ((midi % 12) + 12) % 12; // D = 2, A = 9

    if (pitchClass === 9 && this.pendingRootTs !== null) {
      const elapsed = nowMs - this.pendingRootTs;
      if (Math.abs(elapsed - this.echoDelayMs) <= this.toleranceMs) {
        this.solved = true;
        this.pendingRootTs = null;
        return { status: "chord-unlocked", elapsed };
      }
      return { status: "off-beat", elapsed };
    }

    if (pitchClass === 2) {
      this.pendingRootTs = nowMs;
      return { status: "echo-primed", targetMs: nowMs + this.echoDelayMs };
    }

    return { status: "wrong-pitch" };
  }
}

/** 5. Smooth 0.8s Respawn Fade Controller + Surge Alcove Check */
export class SafeRespawnController {
  constructor(anchors = {}, safeAlcoves = []) {
    this.anchors = anchors;
    this.safeAlcoves = safeAlcoves; // [{ center: Vector3, radius: number }]
    this.fadeTimer = 0;
    this.fadeDuration = 0.8;
    this.pendingTarget = null;
  }

  isProtectedInAlcove(pos) {
    return this.safeAlcoves.some((a) => pos.distanceTo(a.center) <= a.radius);
  }

  trigger(anchorId) {
    if (this.fadeTimer > 0) return false;
    this.pendingTarget = this.anchors[anchorId] ?? Object.values(this.anchors)[0] ?? new T.Vector3(0, 2.6, 20);
    this.fadeTimer = this.fadeDuration;
    return true;
  }

  update(dt, onTeleport) {
    if (this.fadeTimer <= 0) return 0;
    const prev = this.fadeTimer;
    this.fadeTimer = Math.max(0, this.fadeTimer - dt);
    const half = this.fadeDuration * 0.5;
    if (prev > half && this.fadeTimer <= half && this.pendingTarget) {
      onTeleport(this.pendingTarget);
      this.pendingTarget = null;
    }
    return 1 - Math.abs((this.fadeTimer / half) - 1);
  }
}
