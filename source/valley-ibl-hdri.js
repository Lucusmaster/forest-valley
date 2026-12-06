/**
 * source/valley-ibl-hdri.js
 * Real-world HDRI environment loader (RGBELoader + PMREMGenerator) with automatic
 * per-preset caching and graceful fallback to procedural valley-ibl.js if HDRIs are absent.
 */

import * as T from "three";

export function createRealHdriEnvironment(renderer, fallbackEnv = null, hdriUrls = {}) {
  const pmrem = new T.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const cache = new Map();
  const pending = new Map();
  const failed = new Set();
  let rgbeLoaderPromise = null;
  let activePreset = null;
  let latestIntensity = 0.88;
  let latestRotationY = 0;
  let disposed = false;

  async function getLoader() {
    if (!rgbeLoaderPromise) {
      rgbeLoaderPromise = import("three/addons/loaders/RGBELoader.js").then(({ RGBELoader }) => {
        const loader = new RGBELoader();
        loader.setDataType(T.HalfFloatType);
        return loader;
      });
    }
    return rgbeLoaderPromise;
  }

  async function loadPreset(presetId) {
    if (cache.has(presetId)) return cache.get(presetId);
    if (failed.has(presetId)) return null;
    if (pending.has(presetId)) return pending.get(presetId);
    const url = hdriUrls[presetId] ?? `./assets/hdri/${presetId}.hdr`;
    const job = (async () => {
      try {
        const loader = await getLoader();
        const hdrTex = await loader.loadAsync(url);
        if (disposed) {
          hdrTex.dispose();
          return null;
        }
        hdrTex.mapping = T.EquirectangularReflectionMapping;
        const envRT = pmrem.fromEquirectangular(hdrTex);
        hdrTex.dispose();
        cache.set(presetId, envRT);
        return envRT;
      } catch {
        failed.add(presetId);
        return null;
      } finally {
        pending.delete(presetId);
      }
    })();
    pending.set(presetId, job);
    return job;
  }

  function applyEnvRT(scene, envRT, intensity, rotationY) {
    scene.environment = envRT.texture;
    if ("environmentIntensity" in scene) scene.environmentIntensity = intensity;
    if (scene.environmentRotation) scene.environmentRotation.set(0, rotationY, 0);
  }

  return {
    apply(scene, presetId, intensity = 0.88, rotationY = 0) {
      activePreset = presetId;
      latestIntensity = intensity;
      latestRotationY = rotationY;
      if (cache.has(presetId)) {
        applyEnvRT(scene, cache.get(presetId), intensity, rotationY);
        return Promise.resolve(true);
      }
      if (fallbackEnv?.apply) {
        fallbackEnv.apply(scene, presetId, intensity);
      }
      if (failed.has(presetId)) {
        return Promise.resolve(false);
      }
      return loadPreset(presetId).then((envRT) => {
        if (disposed || !envRT || activePreset !== presetId) return false;
        applyEnvRT(scene, envRT, latestIntensity, latestRotationY);
        return true;
      });
    },
    dispose() {
      disposed = true;
      for (const rt of cache.values()) rt.dispose();
      cache.clear();
      pending.clear();
      failed.clear();
      pmrem.dispose();
    },
  };
}
