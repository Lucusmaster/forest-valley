import * as T from "three";

export function matte(color, { rimStrength = 0, rimColor = 0xfff3df, ...extra } = {}) {
  const material = new T.MeshStandardMaterial({ color, roughness: .81, ...extra });
  if (rimStrength > 0) {
    const tint = new T.Color(rimColor);
    material.onBeforeCompile = shader => {
      shader.uniforms.sculptRimColor = { value: tint };
      shader.uniforms.sculptRimStrength = { value: rimStrength };
      shader.fragmentShader = "uniform vec3 sculptRimColor;\nuniform float sculptRimStrength;\n"
        + shader.fragmentShader.replace("#include <opaque_fragment>", `
        float sculptFacing = abs(dot(normal, normalize(vViewPosition)));
        float sculptRim = pow(1.0 - clamp(sculptFacing, 0.0, 1.0), 3.0);
        outgoingLight += sculptRimColor * sculptRimStrength * sculptRim;
        #include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => "sculpt-rim";
  }
  return material;
}

export function applyContactGradient(geo, axis, minVal, maxVal, darkFactor = 0.82) {
  const position = geo.attributes.position;
  const existing = geo.attributes.color;
  const color = existing ?? new T.Float32BufferAttribute(new Float32Array(position.count * 3), 3);
  const component = { x: 0, y: 1, z: 2 }[axis];
  for (let i = 0; i < position.count; i++) {
    const value = position.getComponent(i, component);
    const blend = T.MathUtils.clamp((value - minVal) / (maxVal - minVal), 0, 1);
    const shade = T.MathUtils.lerp(darkFactor, 1, blend);
    color.setXYZ(i, shade * (existing?.getX(i) ?? 1), shade * (existing?.getY(i) ?? 1), shade * (existing?.getZ(i) ?? 1));
  }
  geo.setAttribute("color", color);
  color.needsUpdate = true;
  return geo;
}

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

