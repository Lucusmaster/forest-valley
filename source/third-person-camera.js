import { Quaternion, Raycaster, Vector3 } from "three";

const UP = new Vector3(0, 1, 0);

export const THIRD_PERSON_DEFAULTS = Object.freeze({
  minDistance: 2.2,
  maxDistance: 5.5,
  defaultDistance: 3.4,
  firstPersonThreshold: 1.2,
  anchorHeight: 1.35,
  shoulderOffset: 0.24,
  collisionMargin: 0.28,
  minCollisionDistance: 0.45,
  terrainClearance: 0.32,
  dampingIn: 24,
  dampingOut: 7.5,
  zoomStep: 0.42,
  turnRate: 12,
});

function clampValue(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function shortestAngle(to, from) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export class ThirdPersonCameraController {
  constructor(options = {}) {
    this.cfg = { ...THIRD_PERSON_DEFAULTS, ...options };
    this.mode = options.initialMode === "third-person" ? "third-person" : "first-person";
    this.targetDistance = clampValue(
      options.initialDistance ?? this.cfg.defaultDistance,
      this.cfg.minDistance,
      this.cfg.maxDistance,
    );
    this.currentDistance = this.mode === "third-person" ? this.targetDistance : 0;
    this.avatarYaw = Number.isFinite(options.initialYaw) ? options.initialYaw : 0;
    this.lastCollisionDistance = this.targetDistance;
    this.lastHitObstacle = false;
    this._preSwimMode = null;

    this._anchor = new Vector3();
    this._desired = new Vector3();
    this._dir = new Vector3();
    this._right = new Vector3();
    this._back = new Vector3();
    this._lookTarget = new Vector3();
    this._camPos = new Vector3();
    this._raycaster = new Raycaster();
    this._qCurrent = new Quaternion();
    this._qTarget = new Quaternion();
  }

  isThirdPerson() {
    return this.mode === "third-person";
  }

  isFirstPerson() {
    return this.mode === "first-person";
  }

  setMode(mode, { resetDistance = false } = {}) {
    const next = mode === "third-person" ? "third-person" : "first-person";
    if (next === this.mode) return false;
    this.mode = next;
    if (next === "third-person") {
      this.targetDistance = clampValue(
        resetDistance ? this.cfg.defaultDistance : this.targetDistance,
        this.cfg.minDistance,
        this.cfg.maxDistance,
      );
      if (this.currentDistance < this.cfg.minCollisionDistance) {
        this.currentDistance = this.targetDistance;
      }
    } else {
      this.currentDistance = 0;
      this.lastHitObstacle = false;
    }
    return true;
  }

  toggleMode() {
    this.setMode(this.isThirdPerson() ? "first-person" : "third-person");
    return this.mode;
  }

  /**
   * Automatically switches to third-person when swimming (preventing first-person
   * headless/neck-cutout artifacts while horizontal) and restores the prior mode on exit.
   */
  setSwimCameraOverride(swimming) {
    if (swimming) {
      if (this._preSwimMode !== null) {
        return { mode: this.mode, modeChanged: false };
      }
      this._preSwimMode = this.mode;
      if (this.mode !== "third-person") {
        this.mode = "third-person";
        this.targetDistance = clampValue(this.targetDistance, this.cfg.minDistance, this.cfg.maxDistance);
        this.currentDistance = this.cfg.firstPersonThreshold;
        return { mode: this.mode, modeChanged: true };
      }
      return { mode: this.mode, modeChanged: false };
    }
    if (this._preSwimMode === null) {
      return { mode: this.mode, modeChanged: false };
    }
    const restore = this._preSwimMode;
    this._preSwimMode = null;
    const modeChanged = this.setMode(restore);
    return { mode: this.mode, modeChanged };
  }

  /**
   * Adjusts zoom with mouse wheel deltaY (> 0 zooms out, < 0 zooms in).
   * Zooming in below `firstPersonThreshold` (1.2m) automatically switches to first-person;
   * zooming out while in first-person switches back to third-person at `minDistance` (2.2m).
   */
  adjustZoom(deltaY) {
    if (!Number.isFinite(deltaY) || deltaY === 0) {
      return { mode: this.mode, targetDistance: this.targetDistance, modeChanged: false };
    }
    const direction = Math.sign(deltaY);
    const step = this.cfg.zoomStep * Math.min(2.5, Math.max(0.5, Math.abs(deltaY) / 100));
    const prevMode = this.mode;

    if (this.mode === "first-person") {
      if (direction > 0) {
        this.mode = "third-person";
        this.targetDistance = clampValue(
          this.cfg.minDistance + Math.max(0, step - this.cfg.zoomStep),
          this.cfg.minDistance,
          this.cfg.maxDistance,
        );
        this.currentDistance = this.cfg.firstPersonThreshold;
      }
      return { mode: this.mode, targetDistance: this.targetDistance, modeChanged: this.mode !== prevMode };
    }

    // Third-person zoom
    const proposed = this.targetDistance + direction * step;
    if (direction < 0 && proposed < this.cfg.firstPersonThreshold) {
      this.setMode("first-person");
      return { mode: this.mode, targetDistance: this.targetDistance, modeChanged: true };
    }
    if (direction < 0 && this.targetDistance <= this.cfg.minDistance + 1e-4) {
      // Allow a deliberate scroll-in from minDistance to cross below 1.2m into first-person.
      const stepped = this.cfg.minDistance - step * 2.6;
      if (stepped < this.cfg.firstPersonThreshold) {
        this.setMode("first-person");
        return { mode: this.mode, targetDistance: this.targetDistance, modeChanged: true };
      }
    }
    this.targetDistance = clampValue(proposed, this.cfg.minDistance, this.cfg.maxDistance);
    return { mode: this.mode, targetDistance: this.targetDistance, modeChanged: false };
  }

  /**
   * Smoothly slerps avatar yaw toward movement direction in third-person,
   * or aligns to camera yaw in first-person.
   */
  updateAvatarYaw({ cameraYaw, moveDx = 0, moveDz = 0, dt = 0, instant = false } = {}) {
    if (!this.isThirdPerson()) {
      this.avatarYaw = cameraYaw;
      return this.avatarYaw;
    }
    const moveSq = moveDx * moveDx + moveDz * moveDz;
    if (moveSq <= 1e-8) return this.avatarYaw;

    // Forward direction in ValleyGame convention: (-sin(yaw), -cos(yaw))
    const targetYaw = Math.atan2(-moveDx, -moveDz);
    if (instant || dt <= 0) {
      this.avatarYaw = targetYaw;
      return this.avatarYaw;
    }
    this._qCurrent.setFromAxisAngle(UP, this.avatarYaw);
    this._qTarget.setFromAxisAngle(UP, targetYaw);
    const alpha = 1 - Math.exp(-this.cfg.turnRate * dt);
    this._qCurrent.slerp(this._qTarget, clampValue(alpha, 0, 1));
    // Extract Y rotation from slerped quaternion around UP
    const siny = 2 * (this._qCurrent.w * this._qCurrent.y + this._qCurrent.z * this._qCurrent.x);
    const cosy = 1 - 2 * (this._qCurrent.x * this._qCurrent.x + this._qCurrent.y * this._qCurrent.y);
    this.avatarYaw = Math.atan2(siny, cosy);
    return this.avatarYaw;
  }

  /**
   * Computes camera anchor, raycasts against obstacles/terrain, applies damping,
   * and returns the resolved world camera position + look target.
   */
  computePose({
    playerX,
    playerY,
    playerZ,
    yaw,
    pitch,
    dt = 0,
    raycast = null,
    terrainHeight = null,
    instant = false,
  }) {
    const clampedPitch = clampValue(pitch, -1.15, 1.05);
    // Anchor at playerPos + (0, 1.35, 0)
    this._anchor.set(playerX, playerY + this.cfg.anchorHeight, playerZ);

    // Camera forward in YXZ convention:
    // fwd = (-sin(yaw)*cos(pitch), sin(pitch), -cos(yaw)*cos(pitch))
    // back = -fwd = (sin(yaw)*cos(pitch), -sin(pitch), cos(yaw)*cos(pitch))
    const cosPitch = Math.cos(clampedPitch);
    const sinPitch = Math.sin(clampedPitch);
    this._back.set(
      Math.sin(yaw) * cosPitch,
      -sinPitch,
      Math.cos(yaw) * cosPitch,
    ).normalize();

    // Subtle right-shoulder offset (Genshin over-the-shoulder feel)
    this._right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    const shoulder = this.cfg.shoulderOffset;

    this._desired
      .copy(this._anchor)
      .addScaledVector(this._right, shoulder)
      .addScaledVector(this._back, this.targetDistance);

    this._dir.subVectors(this._desired, this._anchor);
    const desiredDist = this._dir.length();
    if (desiredDist > 1e-5) this._dir.divideScalar(desiredDist);
    else this._dir.copy(this._back);

    let safeDistance = desiredDist;
    let hitObstacle = false;

    if (typeof raycast === "function" && desiredDist > 1e-4) {
      const hitDistance = raycast(this._anchor, this._dir, desiredDist, this._raycaster);
      if (Number.isFinite(hitDistance) && hitDistance >= 0 && hitDistance < desiredDist) {
        safeDistance = clampValue(
          hitDistance - this.cfg.collisionMargin,
          this.cfg.minCollisionDistance,
          desiredDist,
        );
        hitObstacle = true;
      }
    }

    // Damped distance smoothing: fast pull-in on collision, smooth pull-out when clear
    if (instant || dt <= 0) {
      this.currentDistance = safeDistance;
    } else {
      const rate = safeDistance < this.currentDistance ? this.cfg.dampingIn : this.cfg.dampingOut;
      const alpha = 1 - Math.exp(-rate * dt);
      this.currentDistance += (safeDistance - this.currentDistance) * clampValue(alpha, 0, 1);
      if (safeDistance < this.currentDistance && hitObstacle) {
        // Never allow the camera to linger behind a hard wall
        this.currentDistance = Math.min(this.currentDistance, safeDistance + 0.05);
      }
    }

    this.lastCollisionDistance = safeDistance;
    this.lastHitObstacle = hitObstacle;

    this._camPos.copy(this._anchor).addScaledVector(this._dir, this.currentDistance);

    // Clamp above terrain surface to avoid clipping under slopes/banks
    if (typeof terrainHeight === "function") {
      const floorY = terrainHeight(this._camPos.x, this._camPos.z);
      if (Number.isFinite(floorY)) {
        const minY = floorY + this.cfg.terrainClearance;
        if (this._camPos.y < minY) {
          this._camPos.y = minY;
        }
      }
    }

    // Look slightly ahead of shoulder anchor along camera forward
    this._lookTarget
      .copy(this._anchor)
      .addScaledVector(this._right, shoulder * 0.45)
      .addScaledVector(this._back, -2.0);

    return {
      anchor: this._anchor,
      position: this._camPos,
      lookTarget: this._lookTarget,
      distance: this.currentDistance,
      targetDistance: this.targetDistance,
      safeDistance,
      hitObstacle,
    };
  }

  getState() {
    return {
      mode: this.mode,
      isThirdPerson: this.isThirdPerson(),
      targetDistance: this.targetDistance,
      currentDistance: this.currentDistance,
      safeDistance: this.lastCollisionDistance,
      hitObstacle: this.lastHitObstacle,
      avatarYaw: this.avatarYaw,
      yawDelta: shortestAngle(this.avatarYaw, 0),
    };
  }
}

/**
 * Helper to build a scene raycast callback that tests solid world meshes
 * while excluding player/remote avatars, sky, water, particles, and transparent foliage.
 */
export function createSceneCameraRaycast(scene, getExcludedRoots = () => []) {
  let cachedSolidMeshes = [];
  let lastScanFrame = -1;
  let lastChildCount = -1;
  let frameCounter = 0;
  const activeCandidates = [];
  const excludedSet = new Set();

  function isExcluded(obj) {
    let cur = obj;
    while (cur) {
      if (excludedSet.has(cur)) return true;
      if (cur.visible === false) return true;
      if (cur.userData?.cameraIgnore || cur.userData?.isAvatar || cur.userData?.isWater || cur.userData?.isSky) {
        return true;
      }
      cur = cur.parent;
    }
    return false;
  }

  function isSolidMesh(obj) {
    if (!obj.isMesh && !obj.isInstancedMesh) return false;
    if (obj.isPoints || obj.isSprite || obj.isLine) return false;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (!mat) return false;
    // Skip transparent water, mist, particles, and alpha-cutout leaves/grass
    if (mat.transparent && (mat.opacity ?? 1) < 0.85) return false;
    if (mat.alphaTest > 0 && mat.side === 2 && !obj.userData?.cameraSolid) return false;
    if (mat.depthWrite === false) return false;
    return true;
  }

  function refreshSolidCache() {
    const next = [];
    scene.traverse(obj => {
      if (isSolidMesh(obj)) next.push(obj);
    });
    cachedSolidMeshes = next;
    lastScanFrame = frameCounter;
    lastChildCount = scene.children.length;
  }

  function collectCandidates(origin, maxDist) {
    frameCounter++;
    if (lastScanFrame < 0 || frameCounter - lastScanFrame >= 30 || scene.children.length !== lastChildCount) {
      refreshSolidCache();
    }
    activeCandidates.length = 0;
    excludedSet.clear();
    const roots = getExcludedRoots?.() || [];
    for (const root of roots) {
      if (root) excludedSet.add(root);
    }
    for (let i = 0; i < cachedSolidMeshes.length; i++) {
      const obj = cachedSolidMeshes[i];
      if (!obj.visible || isExcluded(obj)) continue;
      if (obj.geometry && !obj.isInstancedMesh) {
        if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
        const bs = obj.geometry.boundingSphere;
        if (bs && Number.isFinite(bs.radius)) {
          const wp = obj.matrixWorld.elements;
          const dx = wp[12] + bs.center.x - origin.x;
          const dy = wp[13] + bs.center.y - origin.y;
          const dz = wp[14] + bs.center.z - origin.z;
          const r = bs.radius + maxDist + 2.5;
          if (dx * dx + dy * dy + dz * dz > r * r) continue;
        }
      }
      activeCandidates.push(obj);
    }
  }

  return function raycast(origin, direction, maxDist, raycaster) {
    collectCandidates(origin, maxDist);
    if (!activeCandidates.length) return Infinity;
    raycaster.near = 0.08;
    raycaster.far = maxDist;
    raycaster.set(origin, direction);
    const hits = raycaster.intersectObjects(activeCandidates, false);
    for (const hit of hits) {
      if (hit.distance >= 0.08 && hit.distance <= maxDist) {
        return hit.distance;
      }
    }
    return Infinity;
  };
}
