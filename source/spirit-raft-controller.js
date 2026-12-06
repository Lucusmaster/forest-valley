/**
 * source/spirit-raft-controller.js
 * Turns static Secret Realm rafts into truly steerable, useful Spirit Boats!
 * - Press [E] while standing on/near a raft to board & helm (or disembark)
 * - WASD sails smoothly across the mirror lake with yaw steering & water glide drag
 * - While aboard, pressing [Q] (or [E] within 12m of any sluice stele) remotely toggles
 *   global water level so the raft acts as a drivable vertical hydro-elevator!
 */

export class SpiritRaftController {
  constructor(rafts = [], { maxRadius = 50, maxSpeed = 6.2, turnRate = 1.85 } = {}) {
    this.rafts = rafts.map((mesh, idx) => ({
      id: idx,
      mesh,
      x: mesh.position.x,
      z: mesh.position.z,
      yaw: mesh.rotation.y || 0,
      speed: 0,
      minFloorY: mesh.userData?.minFloorY ?? -3.8,
    }));
    this.activeRaftId = null;
    this.maxRadius = maxRadius;
    this.maxSpeed = maxSpeed;
    this.turnRate = turnRate;
  }

  isPiloting() {
    return this.activeRaftId !== null;
  }

  getActiveRaft() {
    return this.activeRaftId !== null ? this.rafts[this.activeRaftId] : null;
  }

  /** Find nearest raft within boarding range (3.2m) */
  findBoardableRaft(playerX, playerY, playerZ) {
    for (const r of this.rafts) {
      const horiz = Math.hypot(playerX - r.x, playerZ - r.z);
      const vert = Math.abs(playerY - r.mesh.position.y);
      if (horiz <= 3.2 && vert <= 2.2) return r;
    }
    return null;
  }

  toggleBoard(playerX, playerY, playerZ) {
    if (this.activeRaftId !== null) {
      const leftId = this.activeRaftId;
      this.activeRaftId = null;
      return { action: "disembark", raftId: leftId };
    }
    const target = this.findBoardableRaft(playerX, playerY, playerZ);
    if (!target) return null;
    this.activeRaftId = target.id;
    return { action: "board", raftId: target.id };
  }

  /**
   * Step raft physics & buoyancy.
   * When piloting, returns the rider's world position { x, y, z, yaw } to lock player onto the deck.
   */
  update(dt, clock, waterSurfaceY, { forward = 0, turn = 0, blockedZones = [] } = {}) {
    let riderPos = null;

    for (const r of this.rafts) {
      const isFloating = waterSurfaceY > r.minFloorY + 0.15;
      const bob = isFloating ? Math.sin(clock * 1.7 + r.id * 2.1) * 0.055 : 0;
      const deckY = Math.max(r.minFloorY, waterSurfaceY + 0.16 + bob);

      if (this.activeRaftId === r.id) {
        if (isFloating) {
          r.yaw -= turn * this.turnRate * dt;
          const targetSpeed = forward * this.maxSpeed;
          r.speed += (targetSpeed - r.speed) * (1 - Math.exp(-dt * 4.5));

          const nx = r.x + Math.sin(r.yaw) * r.speed * dt;
          const nz = r.z + Math.cos(r.yaw) * r.speed * dt;

          // Keep inside cavern lake perimeter and outside central tower core (R > 7.5m)
          const radial = Math.hypot(nx, nz);
          const blocked = radial > this.maxRadius || radial < 7.6
            || blockedZones.some((b) => Math.hypot(nx - b.x, nz - b.z) < b.r);

          if (!blocked) {
            r.x = nx;
            r.z = nz;
          } else {
            r.speed *= 0.2;
          }
        } else {
          // Grounded on exposed lakebed in Low Water
          r.speed *= Math.exp(-dt * 10);
        }

        riderPos = {
          x: r.x,
          y: deckY + 0.24,
          z: r.z,
          yaw: r.yaw,
          isFloating,
        };
      } else {
        r.speed *= Math.exp(-dt * 3.5);
      }

      r.mesh.position.set(r.x, deckY, r.z);
      r.mesh.rotation.y = r.yaw;
    }

    return riderPos;
  }
}
