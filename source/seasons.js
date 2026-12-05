import * as T from "three";

export const seasons = {
  spring: { name: "春樱", grass: 0xaecb8a, flower: 0xf2a9c3, particle: 0xffd9e7, fall: .65 },
  summer: { name: "夏萤", grass: 0x77ad64, flower: 0xffcf83, particle: 0xe5ff9e, fall: 0 },
  autumn: { name: "秋枫", grass: 0xca9a53, flower: 0xe88d54, particle: 0xe9914e, fall: .42 },
  winter: { name: "冬雪", grass: 0xd0dedc, flower: 0xc0cbef, particle: 0xf4fbff, fall: .5 },
};
export const seasonLabels = { auto: "自动", spring: "春", summer: "夏", autumn: "秋", winter: "冬" };

export function resolveSeason(id, date = new Date()) {
  if (Object.hasOwn(seasons, id)) return id;
  return ["winter", "spring", "summer", "autumn"][Math.floor(((date.getMonth() + 1) % 12) / 3)];
}

export function addSeasonParticles(scene, mobile) {
  const count = mobile ? 46 : 92;
  const geometry = new T.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const seeds = Array.from({ length: count }, (_, i) => [
    (i * .61803399 % 1 - .5) * 36, (i * .7320508 % 1) * 11, (i * .41421356 % 1 - .5) * 36
  ]);
  geometry.setAttribute("position", new T.BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage));
  const material = new T.ShaderMaterial({
    uniforms: { tint: { value: new T.Color() }, size: { value: 6 }, leaf: { value: 0 }, clock: { value: 0 } },
    vertexShader: `
      uniform float size;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * p;
        gl_PointSize = clamp(size * 18. / max(1., -p.z), 1.5, 13.);
      }`,
    fragmentShader: `
      uniform vec3 tint;
      uniform float leaf, clock;
      void main() {
        vec2 p = gl_PointCoord - .5;
        float a = clock + gl_FragCoord.x * .01;
        p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
        p.x *= mix(1., 1.75, leaf);
        gl_FragColor = vec4(tint, .75 * (1. - smoothstep(.22, .5, length(p))));
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false,
  });
  const points = new T.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let id;
  let lastUpload = -Infinity;
  return {
    mesh: points,
    set(season) {
      id = season;
      lastUpload = -Infinity;
      material.uniforms.tint.value.set(seasons[id].particle);
      material.uniforms.size.value = id === "summer" ? 4 : id === "winter" ? 5 : 8;
      material.uniforms.leaf.value = Number(id === "autumn" || id === "spring");
    },
    update(camera, time, night, wind = false) {
      points.visible = !motion.matches && (id !== "summer" || night);
      if (!points.visible) return;
      material.uniforms.clock.value = time;
      if (time - lastUpload < 1 / 30 && time >= lastUpload) return;
      lastUpload = time;
      const { x, y, z } = camera.position;
      for (let i = 0; i < count; i++) {
        const [sx, sy, sz] = seeds[i], p = i * 3;
        positions[p] = Math.floor(x / 6) * 6 + sx + Math.sin(time * .47 + i) * (wind ? 2.8 : .8);
        positions[p + 1] = Math.floor(y / 4) * 4 - 3 + (sy + 11 - (time * seasons[id].fall) % 11) % 11 + Math.sin(i + time) * .18;
        positions[p + 2] = Math.floor(z / 6) * 6 + sz + Math.cos(time * .25 + i) * .65;
      }
      geometry.attributes.position.needsUpdate = true;
      material.uniforms.clock.value = time;
    },
  };
}

