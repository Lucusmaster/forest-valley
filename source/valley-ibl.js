import * as T from "three";
import { ATMOSPHERE_PRESETS } from "./atmosphere.js";

// Lightweight procedural atmospheric IBL (PMREM) keyed by time-of-day preset.
// Gives all PBR materials (brass, lacquer, glazed roof tiles, wet stone, rain
// puddles, walnut wood) physically consistent sky/sun/ground specular reflections
// at near-zero runtime cost (each preset bakes once in ~2ms and is cached).
export function createValleyEnvironment(renderer, tracked) {
  const pmrem = new T.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader?.();
  const envScene = new T.Scene();
  const domeGeo = new T.SphereGeometry(12, 24, 16);

  const uniforms = {
    uZenith: { value: new T.Color("#567aa8") },
    uHorizon: { value: new T.Color("#9fb4bc") },
    uGround: { value: new T.Color("#495548") },
    uSunDir: { value: new T.Vector3(0.87, 0.19, 0.43).normalize() },
    uSunColor: { value: new T.Color("#ffdcb4") },
    uSunPower: { value: 1.0 },
  };

  const domeMat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunPower;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = d.y >= 0.0
          ? mix(uHorizon, uZenith, pow(clamp(d.y, 0.0, 1.0), 0.58))
          : mix(uHorizon * 0.72, uGround, pow(clamp(-d.y, 0.0, 1.0), 0.45));
        float facing = max(0.0, dot(d, normalize(uSunDir)));
        col += uSunColor * (pow(facing, 8.0) * 0.28 + pow(facing, 36.0) * 0.62) * uSunPower;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const dome = new T.Mesh(domeGeo, domeMat);
  envScene.add(dome);

  const cache = new Map();
  let activeId = null;

  function getForPreset(id) {
    const key = ATMOSPHERE_PRESETS[id] ? id : "dusk";
    if (cache.has(key)) return cache.get(key);
    const p = ATMOSPHERE_PRESETS[key];
    uniforms.uZenith.value.set(p.hemiSky).multiplyScalar(key === "twilight" ? 0.42 : 0.78);
    uniforms.uHorizon.value.set(p.fogColor).multiplyScalar(key === "twilight" ? 0.75 : 1.05);
    uniforms.uGround.value.set(p.hemiGround).multiplyScalar(0.55);
    uniforms.uSunDir.value.set(...p.sunDir).normalize();
    uniforms.uSunColor.value.set(p.sunColor);
    uniforms.uSunPower.value = key === "twilight" ? 0.48 : key === "dusk" ? 1.15 : 0.95;

    const rt = pmrem.fromScene(envScene, 0.055);
    tracked?.add(rt);
    cache.set(key, rt.texture);
    return rt.texture;
  }

  return {
    apply(scene, presetId, intensity = 0.78) {
      if (presetId !== activeId) {
        activeId = presetId;
        scene.environment = getForPreset(presetId);
      }
      if ("environmentIntensity" in scene) {
        scene.environmentIntensity = intensity;
      }
    },
    dispose() {
      domeGeo.dispose();
      domeMat.dispose();
      pmrem.dispose();
      cache.clear();
    },
  };
}
