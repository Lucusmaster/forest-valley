// Lightweight startup hardware capability profiler.
// Classifies GPUs / software renderers / low-RAM or low-core devices so
// weak hardware boots straight into a smooth profile without 8s of lag.

const SOFTWARE_GPU_RE = /swiftshader|llvmpipe|softpipe|software|basic render driver|mesa offscreen|warp/i;
const LOW_END_GPU_RE = /mali-4\d\d|mali-t6|mali-t7|mali-t8|mali-g31|mali-g52|adreno\s*(3\d\d|4\d\d|50\d|51\d)|powervr|intel\(r\)\s*hd\s*graphics\s*(3000|4000|4400|4600|500|505|510|515|520|530|5500|600|605)|uhd\s*graphics\s*(600|605|610)/i;

export function qualityDpr(tier, mobile, devicePixelRatio) {
  const cap = (mobile ? [1.35, 1.15, 1.0] : [2, 1.45, 1])[tier];
  return Math.max(.85, Math.min(devicePixelRatio, cap));
}

export function classifyDeviceCapabilities({
  mobile = false,
  rendererString = "",
  hardwareConcurrency = 8,
  deviceMemory = 8,
  maxTextureSize = 8192,
  hasFloatColorBuffer = true,
  devicePixelRatio = 1,
} = {}) {
  const gpu = String(rendererString || "");
  const isSoftwareGL = SOFTWARE_GPU_RE.test(gpu);
  const isWeakGpu = LOW_END_GPU_RE.test(gpu);
  const lowCpu = Number.isFinite(hardwareConcurrency) && hardwareConcurrency > 0 && hardwareConcurrency <= 4;
  const lowMem = Number.isFinite(deviceMemory) && deviceMemory > 0 && deviceMemory <= 4;
  const limitedGl = !hasFloatColorBuffer || maxTextureSize < 4096;

  let score = 0;
  if (isSoftwareGL) score += 4;
  if (isWeakGpu) score += 2;
  if (mobile) score += 1;
  if (lowCpu) score += 1;
  if (lowMem) score += 1;
  if (limitedGl) score += 2;

  // tier: 0 = high, 1 = balanced, 2 = performance
  const initialTier = isSoftwareGL || score >= 3 ? 2 : score >= 1 ? 1 : 0;
  const isLowEnd = initialTier === 2;

  const shadowSize = isSoftwareGL
    ? 512
    : isLowEnd || mobile
      ? 1024
      : initialTier === 1
        ? 1536
        : 3072;

  const maxAnisotropy = isLowEnd ? 2 : initialTier === 1 ? 4 : 8;
  const msaaSamples = isSoftwareGL || isLowEnd ? 0 : (mobile || initialTier === 1) ? 2 : 4;
  const maxDpr = isLowEnd ? 1.0 : initialTier === 1 ? Math.min(devicePixelRatio, mobile ? 1.25 : 1.5) : Math.min(devicePixelRatio, 2.0);

  return {
    initialTier,
    isLowEnd,
    isSoftwareGL,
    isWeakGpu,
    shadowSize,
    maxAnisotropy,
    msaaSamples,
    maxDpr,
    gpu: gpu.slice(0, 96),
  };
}

export function detectDeviceProfile(renderer, mobile = false) {
  let rendererString = "";
  let maxTextureSize = 8192;
  let hasFloatColorBuffer = true;
  try {
    const gl = renderer?.getContext?.();
    if (gl) {
      maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 8192;
      const debugExt = gl.getExtension("WEBGL_debug_renderer_info");
      rendererString = debugExt
        ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || "")
        : String(gl.getParameter(gl.RENDERER) || "");
    }
    hasFloatColorBuffer = Boolean(renderer?.extensions?.has?.("EXT_color_buffer_float"));
  } catch {
    // Keep safe defaults if WebGL context query is restricted.
  }

  return classifyDeviceCapabilities({
    mobile,
    rendererString,
    hardwareConcurrency: typeof navigator !== "undefined" ? navigator.hardwareConcurrency : 8,
    deviceMemory: typeof navigator !== "undefined" ? navigator.deviceMemory : 8,
    maxTextureSize,
    hasFloatColorBuffer,
    devicePixelRatio: typeof devicePixelRatio !== "undefined" ? devicePixelRatio : 1,
  });
}
