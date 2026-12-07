/**
 * secret-realm-v11-engine.js
 *
 * Redesigned Zero-Backtrack, 100% Causal Interlock Engine for Forest Valley Secret Realm (V11).
 *
 * Key V11 breakthroughs fixing every single QA & playtest flaw:
 * 1. `[Q]` Remote Tide Mastery unlocked immediately upon completing East Seal ->
 *    ZERO 250m backtracking to the East Sluice!
 * 2. West Mirror Raft acts as a true Hydraulic Elevator: align submerged prism at LOW water ->
 *    step onto the raft right beside it -> press `[Q]` to raise water to HIGH -> water physically
 *    lifts YOU + the Mirror Raft 6.2m up to the 2nd-floor Light Corridor!
 * 3. Unified `[E]` AND Handpan trigger on North Echo Bell (with generous 1200ms ± 420ms window)
 *    + physical MID-water mirror plane alignment (`y = +0.25` ring flush with `+0.04` water).
 * 4. Inventory-safe Tide Core (never lost on surge respawn).
 */

import { WATER_LEVEL, WATER_LEVEL_Y, V11_LANDMARKS } from './secret-realm-v11-blueprint.js';

export class SecretRealmV11Engine {
  constructor() {
    this.waterLevel = WATER_LEVEL.MID;
    this.remoteTideUnlocked = false; // Unlocked by East Seal -> press [Q] anywhere!
    this.carryingTideCore = false;
    this.westSubPrismAligned = false;
    this.westRaftMirrorAligned = false;
    this.northBeamEnergized = false;
    this.echoPrimedAtMs = null;
    this.climaxReached = false;

    this.seals = { east: false, west: false, north: false };
  }

  /** Current vertical height of the West Elevator Mirror Raft */
  getWestRaftY() {
    const floorY = V11_LANDMARKS.westRaft.y; // -2.8m
    return Math.max(floorY, WATER_LEVEL_Y[this.waterLevel] + 0.15);
  }

  /** True if player can invoke water-level switching from their current position */
  canControlWater(playerPos, viaRemoteKey = false) {
    if (viaRemoteKey) return this.remoteTideUnlocked;
    // Before unlocking [Q] Tide Mastery, player interacts with East Sluice (within 5m)
    const dEast = Math.hypot(
      playerPos.x - V11_LANDMARKS.eastSluice.x,
      playerPos.z - V11_LANDMARKS.eastSluice.z
    );
    return this.remoteTideUnlocked || dEast <= 5.5;
  }

  setWaterLevel(level, playerPos = V11_LANDMARKS.eastSluice, { viaRemoteKey = false } = {}) {
    if (![WATER_LEVEL.LOW, WATER_LEVEL.MID, WATER_LEVEL.HIGH].includes(level)) {
      return { ok: false, reason: 'invalid-level' };
    }
    if (!this.canControlWater(playerPos, viaRemoteKey)) {
      return {
        ok: false,
        reason: 'too-far-from-sluice',
        message: '尚未解锁 [Q] 随身控水：请先前往东侧水闸碑解除【东·潮汐封印】！',
      };
    }
    if (!this.seals.east && level === WATER_LEVEL.HIGH) {
      return {
        ok: false,
        reason: 'high-water-locked',
        message: '高水位尚未解锁：请先切至「低水位」下湖底拾取「潮汐核心」装回东侧水闸！',
      };
    }
    this.waterLevel = level;
    return { ok: true, waterLevel: this.waterLevel, westRaftY: this.getWestRaftY() };
  }

  /** Cycles LOW -> MID -> HIGH via [Q] once Tide Mastery is unlocked */
  cycleRemoteWaterLevel(playerPos) {
    if (!this.remoteTideUnlocked) {
      return { ok: false, reason: 'remote-locked', message: '解除【东·潮汐封印】后即可按 [Q] 随时远程控水！' };
    }
    const next = (this.waterLevel + 1) % 3;
    return this.setWaterLevel(next, playerPos, { viaRemoteKey: true });
  }

  pickupTideCore(playerPos) {
    if (this.waterLevel !== WATER_LEVEL.LOW) {
      return { ok: false, reason: 'submerged', message: '潮汐核心被水淹没，请先在东侧水闸切至【低水位】！' };
    }
    const dist = Math.hypot(playerPos.x - V11_LANDMARKS.eastCore.x, playerPos.z - V11_LANDMARKS.eastCore.z);
    if (dist > 4.5) {
      return { ok: false, reason: 'out-of-reach', message: '离金色潮汐核心还有距离，靠近后按 [E] 拾取。' };
    }
    this.carryingTideCore = true;
    return { ok: true, message: '已拾取「潮汐核心」（安全绑定不掉落）！沿发光缓坡或喷泉返回东侧水闸按 [E] 嵌入。' };
  }

  installTideCore(playerPos) {
    if (!this.carryingTideCore) {
      return { ok: false, reason: 'no-core', message: '请先下东区湖底拾取金色「潮汐核心」。' };
    }
    const dist = Math.hypot(playerPos.x - V11_LANDMARKS.eastSluice.x, playerPos.z - V11_LANDMARKS.eastSluice.z);
    if (dist > 5.5) {
      return { ok: false, reason: 'out-of-reach', message: '请回到东侧水闸碑前按 [E] 嵌入核心。' };
    }
    this.carryingTideCore = false;
    this.seals.east = true;
    this.remoteTideUnlocked = true;
    return {
      ok: true,
      sealUnlocked: 'east',
      message: '东·潮汐封印解除！获得【潮汐共鸣】：今后任意位置按 [Q] 即可远程切换低/中/高水位！',
    };
  }

  alignWestSubPrism(playerPos) {
    if (this.waterLevel !== WATER_LEVEL.LOW) {
      return { ok: false, reason: 'submerged', message: '西区底层棱镜在水下：请按 [Q] 切至【低水位】露出棱镜！' };
    }
    const dist = Math.hypot(playerPos.x - V11_LANDMARKS.westPrism.x, playerPos.z - V11_LANDMARKS.westPrism.z);
    if (dist > 5.0) {
      return { ok: false, reason: 'out-of-reach', message: '靠近西区湖底底层棱镜后按 [E] 校准。' };
    }
    this.westSubPrismAligned = true;
    return {
      ok: true,
      message: '底层棱镜已对准浮舟！直接走上旁边的西区浮舟镜台，按 [Q] 切【高水位】坐浮舟电梯升上二层！',
    };
  }

  alignWestRaftMirror(playerPos) {
    if (!this.westSubPrismAligned) {
      return { ok: false, reason: 'no-input-beam', message: '请先在【低水位】对准旁边 4 米处的西区底层棱镜！' };
    }
    if (this.waterLevel !== WATER_LEVEL.HIGH) {
      return { ok: false, reason: 'raft-too-low', message: '请站在浮舟上直接按 [Q] 切至【高水位】，把浮舟镜台托升至二层光廊！' };
    }
    const dist = Math.hypot(playerPos.x - V11_LANDMARKS.westRaft.x, playerPos.z - V11_LANDMARKS.westRaft.z);
    if (dist > 5.0) {
      return { ok: false, reason: 'out-of-reach', message: '请登上西区浮舟载镜台按 [E] 锁定反射光束。' };
    }
    this.westRaftMirrorAligned = true;
    this.seals.west = true;
    this.northBeamEnergized = true;
    return {
      ok: true,
      sealUnlocked: 'west',
      message: '西·光镜封印解除！金色主光束已照亮【北·回声巨钟】，按 [Q] 切回【中水位】顺流前往北区！',
    };
  }

  /** Accepts BOTH [E] key and Handpan keys (1-8) seamlessly */
  triggerNorthEcho(playerPos, nowMs = Date.now(), { echoDelayMs = 1200, toleranceMs = 420 } = {}) {
    if (!this.northBeamEnergized) {
      return { ok: false, reason: 'bell-unpowered', message: '北·回声巨钟尚未充能：请先解开【西·光镜封印】引来主光束！' };
    }
    if (this.waterLevel !== WATER_LEVEL.MID) {
      return {
        ok: false,
        reason: 'water-not-mirror-plane',
        message: this.waterLevel === WATER_LEVEL.HIGH
          ? '高水位已淹没回声石环！请按 [Q] 切回【中水位（镜面湖平）】。'
          : '低水位湖面干涸无法镜面反射声波！请按 [Q] 切回【中水位（镜面湖平）】。',
      };
    }
    const dist = Math.hypot(playerPos.x - V11_LANDMARKS.northEcho.x, playerPos.z - V11_LANDMARKS.northEcho.z);
    if (dist > 5.5) {
      return { ok: false, reason: 'out-of-reach', message: '请走入北侧发光回声石环内按 [E] 或敲手碟。' };
    }

    if (this.echoPrimedAtMs === null) {
      this.echoPrimedAtMs = nowMs;
      return { ok: true, status: 'echo-primed', targetMs: nowMs + echoDelayMs };
    }

    const elapsed = nowMs - this.echoPrimedAtMs;
    if (Math.abs(elapsed - echoDelayMs) <= toleranceMs) {
      this.echoPrimedAtMs = null;
      this.seals.north = true;
      return {
        ok: true,
        status: 'chord-unlocked',
        sealUnlocked: 'north',
        message: '北·回声封印解除！三封印共振，中央【沉星古塔】螺旋石阶已升起！',
      };
    }

    this.echoPrimedAtMs = nowMs;
    return {
      ok: false,
      status: 'off-beat',
      elapsed,
      message: '回声节拍稍偏，已自动重新起音：等水面金环折返脚下（绿区）时再按 [E] 或敲手碟！',
    };
  }

  touchTowerStarCore(playerPos) {
    if (!(this.seals.east && this.seals.west && this.seals.north)) {
      return { ok: false, reason: 'seals-incomplete', message: '中央古塔封印尚未全部解除。' };
    }
    const dist = Math.hypot(playerPos.x - V11_LANDMARKS.towerApex.x, playerPos.z - V11_LANDMARKS.towerApex.z);
    if (dist > 4.5 || playerPos.y < 10.5) {
      return { ok: false, reason: 'not-at-apex', message: '沿螺旋石阶登顶触碰星核即可通关！' };
    }
    this.climaxReached = true;
    return { ok: true, victory: true, message: '✨ 沉星镜渊完美通关！星核共鸣已开启返回瀑布顶的通道！' };
  }

  getActiveObjective() {
    if (this.climaxReached) {
      return { targetId: 'towerApex', text: '✨ 已通关沉星镜渊！随时可返回林间溪谷' };
    }
    if (this.seals.east && this.seals.west && this.seals.north) {
      return { targetId: 'centerTower', text: '🌟 三封印共振完成！前往中央【沉星古塔】沿螺旋石阶登顶触碰星核' };
    }
    if (!this.seals.east) {
      if (this.carryingTideCore) {
        return { targetId: 'eastSluice', text: '👉 [1/3 东·潮汐] 沿发光缓坡或喷泉返回东侧水闸按 [E] 嵌入核心，解锁 [Q] 随身控水' };
      }
      if (this.waterLevel !== WATER_LEVEL.LOW) {
        return { targetId: 'eastSluice', text: '👉 [1/3 东·潮汐] 看顶部罗盘往「东」去水闸按 [E] 切【低水位】，露出湖底核心' };
      }
      return { targetId: 'eastCore', text: '👉 [1/3 东·潮汐] 沿东侧缓坡下湖底拾取金色「潮汐核心」（红浪袭来时进绿光石拱）' };
    }
    if (!this.seals.west) {
      if (!this.westSubPrismAligned) {
        return {
          targetId: 'westPrism',
          text: this.waterLevel === WATER_LEVEL.LOW
            ? '👉 [2/3 西·光镜] 往「西」直走，按 [E] 对准湖底露出的底层棱镜'
            : '👉 [2/3 西·光镜] 按 [Q] 切【低水位】露出西区底层棱镜，再往「西」对准',
        };
      }
      return {
        targetId: 'westRaft',
        text: this.waterLevel === WATER_LEVEL.HIGH
          ? '👉 [2/3 西·光镜] 浮舟已升至二层光廊！按 [E] 锁定镜面，发射金光充能北区巨钟'
          : '👉 [2/3 西·光镜] 走上旁边西区浮舟镜台，直接按 [Q] 切【高水位】坐浮舟电梯升上二层！',
      };
    }
    if (this.waterLevel !== WATER_LEVEL.MID) {
      return { targetId: 'northEcho', text: '👉 [3/3 北·回声] 直接按 [Q] 切回【中水位（镜面湖平）】，顺流往「北」敲钟' };
    }
    return { targetId: 'northEcho', text: '👉 [3/3 北·回声] 走入北侧平齐水面的发光石环按 [E]（或敲手碟），金环折返绿区再敲共鸣！' };
  }
}
