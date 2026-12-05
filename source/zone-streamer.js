export const valleyZones = [
  ["north-camp", -33, 25, "LOD0"],
  ["bridge-corridor", 2, -6, "LOD1"],
  ["bamboo-gorge", 4, 48, "LOD2"],
  ["moon-lake", 8, 92, "LOD2"],
];

const levels = ["LOD0", "LOD1", "LOD2"];

export class ZoneStreamer {
  constructor(hooks = {}) {
    this.zones = new Map(valleyZones.map(([id, x, z, level]) => {
      const zone = { id, x, z, hooks: hooks[id] ?? {}, target: level, level: null, mounted: false,
        detailReady: false, slices: [], details: [], distance: Infinity };
      this.sync(zone);
      return [id, zone];
    }));
  }

  sync(zone) {
    const { hooks, target } = zone;
    const level = target === "LOD2" || (hooks.mount && (!zone.mounted || zone.slices.length))
      ? "LOD2" : target === "LOD0" && hooks.mountDetails && !zone.detailReady ? "LOD1" : target;
    if (level === zone.level) return;
    zone.level = level;
    if (hooks.proxy) hooks.proxy.visible = level === "LOD2";
    hooks.setLod?.(level);
  }

  sample(x, z) {
    for (const zone of this.zones.values()) {
      const distance = zone.distance = Math.hypot(zone.x - x, zone.z - z);
      const current = zone.target;
      if (zone.hooks.canEnter && !zone.hooks.canEnter(x, z)) zone.target = "LOD2";
      else if (distance < 22 || (current === "LOD0" && distance <= 28)) zone.target = "LOD0";
      else if (distance < 46 || (current !== "LOD2" && distance <= 54)) zone.target = "LOD1";
      else zone.target = "LOD2";
      this.sync(zone);
    }
  }

  mountSlice(zone) {
    if (zone.target === "LOD2") return false;
    if (!zone.mounted || zone.slices.length) {
      if (!zone.mounted) {
        zone.slices = zone.hooks.mount?.() ?? [];
        zone.mounted = true;
        if (!zone.hooks.mount) return this.mountSlice(zone);
      } else zone.slices.shift()();
    } else if (zone.target === "LOD0" && !zone.detailReady && zone.hooks.mountDetails) {
      if (zone.details.length) zone.details.shift()();
      else zone.details = zone.hooks.mountDetails() ?? [];
      zone.detailReady = zone.details.length === 0;
    } else return false;
    this.sync(zone);
    return true;
  }

  update(x, z) {
    this.sample(x, z);
    return this.advance();
  }

  advance() {
    const nearest = [...this.zones.values()].sort((first, second) => first.distance - second.distance);
    return nearest.some(zone => this.mountSlice(zone));
  }

  ensureZone(id, minLod = "LOD0") {
    const zone = this.zones.get(id);
    if (!zone || !levels.includes(minLod)) return false;
    if (levels.indexOf(zone.target) > levels.indexOf(minLod)) zone.target = minLod;
    while (this.mountSlice(zone)) {}
    this.sync(zone);
    return true;
  }

  ensureAllReady() {
    for (const id of this.zones.keys()) this.ensureZone(id);
  }

  level(id) { return this.zones.get(id)?.level; }

  target(id) { return this.zones.get(id)?.target; }

  isActiveForUpdate(id) {
    const zone = this.zones.get(id);
    return zone?.level === "LOD0" || (zone?.level === "LOD1" && Boolean(zone.hooks.isActiveForUpdate?.(zone.level)));
  }

  states() {
    return Object.fromEntries([...this.zones].map(([id, zone]) => [id, zone.level]));
  }
}
