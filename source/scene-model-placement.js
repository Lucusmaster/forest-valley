import * as T from "three";

export function cloneModel(root) {
  const cloned = root.clone(true);
  cloned.traverse((obj) => {
    if (!obj.isMesh) return;
    if (obj.geometry) obj.geometry = obj.geometry.clone();
    if (obj.material) {
      obj.material = Array.isArray(obj.material)
        ? obj.material.map((m) => m.clone())
        : obj.material.clone();
    }
  });
  return cloned;
}

// Fit an authored model to the footprint of its procedural counterpart.
export function fitModel(source, dimensions, yaw = 0) {
  if (!source) return null;
  const model = cloneModel(source);
  model.rotation.y += yaw;
  const group = new T.Group();
  group.name = source.name;
  group.add(model);
  const bounds = new T.Box3().setFromObject(group, true);
  const size = bounds.getSize(new T.Vector3());
  if (size.x <= 0 || size.y <= 0 || size.z <= 0) return null;
  const center = bounds.getCenter(new T.Vector3());
  model.position.sub(new T.Vector3(center.x, bounds.min.y, center.z));
  group.scale.set(dimensions[0] / size.x, dimensions[1] / size.y, dimensions[2] / size.z);
  return group;
}
