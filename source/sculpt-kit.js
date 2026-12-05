import * as T from "three";

export const matte = (color, extra) => new T.MeshStandardMaterial({ color, roughness: .81, ...extra });

export function sculpture(geometry, shade = .16) {
  const position = geometry.attributes.position;
  const colors = [];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const brush = Math.sin(x * 8 + z * 11 + y * 3) * Math.cos(y * 13 - z * 7);
    const light = 1 - shade * (.6 - .34 * Math.tanh(y * 2) + .19 * brush);
    colors.push(light, light * (.984 + .016 * Math.tanh(y)), light * (.954 + .046 * Math.tanh(y)));
  }
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  return geometry;
}

export const rounded = () => sculpture(new T.SphereGeometry(1, 22, 14));
export const turned = (profile, segments = 30) => new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), segments);

export function part(parent, geometry, material, x, y, z, sx = 1, sy = 1, sz = 1) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  parent.add(mesh);
  return mesh;
}

export function stroke(parent, material, path, radius, segments = 12, sides = 6) {
  const curve = new T.CatmullRomCurve3(path.map(point => new T.Vector3(...point)));
  return part(parent, new T.TubeGeometry(curve, segments, radius, sides), material, 0, 0, 0);
}

