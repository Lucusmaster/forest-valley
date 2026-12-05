import { PointLight, Vector3 } from "three";

export function pointLightCapacity(mobile, tier) {
  return mobile || tier === 2 ? 2 : tier === 1 ? 3 : 4;
}

export function selectTopLights(lights, cameraPos, limit, ranked = []) {
  ranked.length = 0;
  for (const source of lights) {
    const intensity = source.getIntensity();
    if (!(intensity > .01) || !Number.isFinite(intensity)) continue;
    const position = source.getPos();
    const distSq = (position.x - cameraPos.x) ** 2 + (position.y - cameraPos.y) ** 2 + (position.z - cameraPos.z) ** 2;
    if (distSq > (source.distance + 18) ** 2) continue;
    const score = intensity / (distSq + 1);
    let index = ranked.length;
    const priority = source.priority ?? 0;
    while (index > 0 && (ranked[index - 1].priority < priority || (ranked[index - 1].priority === priority && ranked[index - 1].score < score))) index--;
    if (index >= limit) continue;
    ranked.splice(index, 0, { source, position, intensity, score, priority });
    if (ranked.length > limit) ranked.pop();
  }
  return ranked;
}

export function createLightPool(scene, { mobile = false, tier = 0 } = {}) {
  const lights = Array.from({ length: pointLightCapacity(mobile, tier) }, () => new PointLight(0xffffff, 0));
  scene.add(...lights);
  const sources = new Map(), ranked = [];
  let limit = lights.length;
  return {
    register({ id, getPos, color, getIntensity, distance, decay = 2, priority = 0 }) {
      if (sources.has(id)) throw new Error(`Duplicate virtual light: ${id}`);
      const source = { id, getPos, color, getIntensity, distance, decay, priority };
      sources.set(id, source);
      return () => { if (sources.get(id) === source) sources.delete(id); };
    },
    setTier(value) { limit = Math.min(lights.length, pointLightCapacity(mobile, value)); },
    update(cameraPos) {
      selectTopLights(sources.values(), cameraPos, limit, ranked);
      lights.forEach((light, index) => {
        const selected = ranked[index];
        light.intensity = selected?.intensity ?? 0;
        if (!selected) return;
        const { source, position } = selected;
        light.position.copy(position);
        light.color.set(source.color);
        light.distance = source.distance;
        light.decay = source.decay;
      });
    },
    stats: () => ({ poolSize: lights.length, registered: sources.size }),
    dispose() {
      sources.clear();
      ranked.length = 0;
      scene.remove(...lights);
      for (const light of lights) light.dispose();
    },
  };
}

export function registerAttachedLight(pool, root, id, offset, color, distance, getIntensity) {
  if (!pool) return;
  const local = new Vector3(...offset), world = new Vector3();
  return pool.register({
    id, color, distance,
    getPos: () => root.localToWorld(world.copy(local)),
    getIntensity() {
      for (let node = root; node; node = node.parent) if (!node.visible) return 0;
      return getIntensity();
    },
  });
}
