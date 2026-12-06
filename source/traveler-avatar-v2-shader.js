/**
 * source/traveler-avatar-v2-shader.js
 * Complete material, cloth-wave, eye-blink, candle-flicker & blob-shadow upgrade
 * for Forest Valley's Lantern Traveler ("lantern-traveler-v2").
 */

import * as T from "three";
import {
  EyeBlinkController,
  computeLanternFlicker,
  computeBlobShadowParams,
} from "./traveler-avatar-v2-math.js";

export { EyeBlinkController, computeLanternFlicker, computeBlobShadowParams };

/** 1. Generate a crisp 256x256 seamless tangent-space woven linen normal map. */
export function createLinenNormalMap(size = 256, strength = 1.9) {
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const warp = Math.sin((x / size) * Math.PI * 64) * 0.5 + 0.5;
      const weft = Math.sin((y / size) * Math.PI * 64 + ((x >> 1) & 1) * 1.57) * 0.5 + 0.5;
      const slub = Math.sin((x * 0.17 + y * 0.05)) * 0.15 + Math.cos((y * 0.13 - x * 0.04)) * 0.15;
      height[y * size + x] = warp * 0.45 + weft * 0.45 + slub * 0.1;
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  const sample = (x, y) => height[(((y + size) % size) * size) + ((x + size) % size)];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      img.data[i] = ((-dx * inv) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((-dy * inv) * 0.5 + 0.5) * 255;
      img.data[i + 2] = (inv * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new T.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = 8;
  return tex;
}

/** 2. Soft radial-gradient ground contact shadow (Blob Shadow). */
let sharedShadowTex = null;
function getBlobShadowTexture() {
  if (sharedShadowTex || typeof document === "undefined") return sharedShadowTex;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, "rgba(10, 18, 22, 0.52)");
  grad.addColorStop(0.55, "rgba(10, 18, 22, 0.24)");
  grad.addColorStop(1.0, "rgba(10, 18, 22, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  sharedShadowTex = new T.CanvasTexture(canvas);
  return sharedShadowTex;
}

export function createBlobShadowMesh() {
  const geo = new T.PlaneGeometry(1.15, 1.15);
  geo.rotateX(-Math.PI / 2);
  const mat = new T.MeshBasicMaterial({
    map: getBlobShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.85,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = "traveler-blob-shadow";
  mesh.position.y = 0.025;
  mesh.renderOrder = 1;
  mesh.userData.updateShadow = (groundClearance = 0, sitBlend = 0) => {
    const { scale, opacity } = computeBlobShadowParams(groundClearance, sitBlend);
    mesh.scale.setScalar(scale);
    mat.opacity = opacity;
    mesh.visible = opacity > 0.02;
  };
  return mesh;
}

/** 3. Inject V2 Cloth-Wave, Velvet Fresnel Sheen, Antique Gold Glint, Translucent Jade & Blinking. */
export function applyTravelerV2Shader(material, uniforms) {
  material.customProgramCacheKey = () => "lantern-traveler-v2-pbr-cloth";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vAvatarLocal;
        varying vec2 vAvatarUv;
        uniform float uTime;
        uniform float uWalkPhase;
        uniform float uWalkSpeed;
        uniform float uSitBlend;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vAvatarLocal = position;
        vAvatarUv = uv;
        float hemWeight = (1.0 - smoothstep(0.14, 1.08, position.y)) * step(uv.x, 0.42);
        float breeze = sin(uTime * 2.4 + position.x * 4.2 + position.z * 3.1) * 0.022;
        float strideWave = sin(uWalkPhase * 2.0 + position.x * 3.5) * 0.032 * min(1.0, uWalkSpeed * 0.35);
        float trailBack = min(0.16, uWalkSpeed * 0.038) * hemWeight;
        float sitFlare = uSitBlend * 0.14 * hemWeight;
        transformed.z += (breeze + strideWave + trailBack) * hemWeight + sign(position.z) * sitFlare * 0.5;
        transformed.x += (breeze * 0.7) * hemWeight + sign(position.x) * sitFlare;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vAvatarLocal;
        varying vec2 vAvatarUv;
        uniform float uLowerOnly;
        uniform float uBlink01;
        uniform float uUnlitMix;
        uniform vec3 uPrimaryColor;
        uniform vec3 uAccentColor;
        uniform vec3 uGoldColor;
        uniform vec3 uJadeColor;
        uniform vec3 uRimTint;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float skinZone = vAvatarUv.x;
        vec3 zoneCol = uPrimaryColor;
        if (skinZone >= 0.42 && skinZone <= 0.72) {
          zoneCol = uAccentColor;
        } else if (skinZone > 0.72 && skinZone < 0.84) {
          zoneCol = uGoldColor;
        } else if (skinZone >= 0.84 && skinZone < 0.92) {
          zoneCol = uJadeColor;
        } else if (skinZone >= 0.92 && skinZone < 0.97) {
          zoneCol = vec3(0.05, 0.06, 0.08);
        } else if (skinZone >= 0.97) {
          zoneCol = vec3(1.0, 0.80, 0.42);
        }
        vec3 silhouette = vec3(0.23, 0.29, 0.36);
        diffuseColor.rgb *= mix(zoneCol, silhouette, uUnlitMix * (1.0 - step(0.97, skinZone)));`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        if (vAvatarUv.x >= 0.97) {
          totalEmissiveRadiance += vec3(1.15, 0.68, 0.18) * (1.0 - uBlink01 * 0.92);
        }`,
      )
      .replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
        if (uLowerOnly > 0.5 && vAvatarLocal.y > 1.36) discard;`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        float zone = vAvatarUv.x;
        if (zone > 0.72 && zone < 0.83) {
          roughnessFactor = 0.28;
        } else if (zone >= 0.84 && zone < 0.92) {
          roughnessFactor = 0.18;
        }`,
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        if (vAvatarUv.x > 0.72 && vAvatarUv.x < 0.83) {
          metalnessFactor = 0.78;
        }`,
      )
      .replace(
        "#include <dithering_fragment>",
        `float ndotv = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
        if (vAvatarUv.x < 0.42) {
          float sheen = pow(1.0 - ndotv, 2.7) * 0.24 * (1.0 - uUnlitMix * 0.65);
          gl_FragColor.rgb += uRimTint * sheen;
        } else if (vAvatarUv.x >= 0.84 && vAvatarUv.x < 0.92) {
          gl_FragColor.rgb += vec3(0.10, 0.24, 0.19) * (0.45 + 0.55 * (1.0 - ndotv));
        } else if (vAvatarUv.x >= 0.97) {
          gl_FragColor.rgb *= (1.0 - uBlink01 * 0.92);
        }
        #include <dithering_fragment>`,
      );
  };
  return material;
}
