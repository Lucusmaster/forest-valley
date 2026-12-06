import {
  BufferGeometry,
  Camera,
  DepthTexture,
  Float32BufferAttribute,
  HalfFloatType,
  Mesh,
  NoBlending,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  UnsignedIntType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from "three";
import { createValleyGtaoMaterial } from "./valley-gtao-pass.js";

const fullscreen = `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const extraction = `
  uniform sampler2D frame;
  uniform vec2 pixel;
  uniform float threshold;
  varying vec2 vUv;

  vec3 lightOnly(vec2 uv) {
    vec3 color = max(texture2D(frame, uv).rgb, vec3(0.0));
    float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    float peak = max(color.r, max(color.g, color.b));
    // Use part of the peak to keep a saturated amber filament visible.
    float strength = mix(luma, peak, 0.5);
    return color * smoothstep(threshold, threshold + 0.42, strength);
  }

  void main() {
    vec2 offset = pixel * 0.27;
    vec3 lights = lightOnly(vUv) * 0.24;
    lights += lightOnly(vUv + vec2(-offset.x, -offset.y)) * 0.19;
    lights += lightOnly(vUv + vec2(offset.x, -offset.y)) * 0.19;
    lights += lightOnly(vUv + vec2(-offset.x, offset.y)) * 0.19;
    lights += lightOnly(vUv + vec2(offset.x, offset.y)) * 0.19;
    gl_FragColor = vec4(lights, 1.0);
  }
`;

const blur = `
  uniform sampler2D highlights;
  uniform vec2 axis;
  varying vec2 vUv;

  void main() {
    vec3 glow = texture2D(highlights, vUv).rgb * 0.227027;
    glow += texture2D(highlights, vUv - axis * 1.384615).rgb * 0.316216;
    glow += texture2D(highlights, vUv + axis * 1.384615).rgb * 0.316216;
    glow += texture2D(highlights, vUv - axis * 3.230769).rgb * 0.070270;
    glow += texture2D(highlights, vUv + axis * 3.230769).rgb * 0.070270;
    gl_FragColor = vec4(glow, 1.0);
  }
`;

const output = `
  uniform sampler2D frame;
  uniform sampler2D highlights;
  uniform vec2 uFramePixel;
  uniform float uSharpen;
  uniform vec3 uShadowTint;
  uniform vec3 uHighlightTint;
  uniform vec3 uBloomTint;
  uniform vec3 uSunScatterColor;
  uniform vec2 uSunScreen;
  uniform float uSunScatter;
  uniform float uSaturation;
  uniform float uBloomScale;
  varying vec2 vUv;

  float grainAt(vec2 pixel) {
    vec3 seed = fract(vec3(pixel.xyx) * 0.1031);
    seed += dot(seed, seed.yzx + 33.33);
    return fract((seed.x + seed.y) * seed.z);
  }

  vec3 sampleSharpened(vec2 uv) {
    vec3 c = max(texture2D(frame, uv).rgb, vec3(0.0));
    if (uSharpen < 0.01) return c;
    vec3 n = max(texture2D(frame, uv + vec2(0.0, uFramePixel.y)).rgb, vec3(0.0));
    vec3 s = max(texture2D(frame, uv - vec2(0.0, uFramePixel.y)).rgb, vec3(0.0));
    vec3 e = max(texture2D(frame, uv + vec2(uFramePixel.x, 0.0)).rgb, vec3(0.0));
    vec3 w = max(texture2D(frame, uv - vec2(uFramePixel.x, 0.0)).rgb, vec3(0.0));
    vec3 mn = min(c, min(min(n, s), min(e, w)));
    vec3 mx = max(c, max(max(n, s), max(e, w)));
    // Contrast-Adaptive Sharpening (CAS) with soft anti-ringing clamp
    vec3 lap = c - 0.25 * (n + s + e + w);
    float contrast = length(mx - mn);
    float adapt = uSharpen * (1.0 - smoothstep(0.35, 1.35, contrast));
    return clamp(c + lap * adapt, mn * 0.92, mx * 1.06 + vec3(0.002));
  }

  void main() {
    vec3 sceneColor = sampleSharpened(vUv);
    vec3 glow = uBloomScale > 0.01 ? max(texture2D(highlights, vUv).rgb, vec3(0.0)) * uBloomScale : vec3(0.0);
    float luma = dot(sceneColor, vec3(0.2126, 0.7152, 0.0722));
    float shade = 1.0 - smoothstep(0.018, 0.24, luma);
    float lit = smoothstep(0.19, 0.88, luma);
    vec3 color = mix(vec3(luma), sceneColor, uSaturation);
    color = mix(color, vec3(luma), shade * 0.07);
    color *= 1.0 + shade * uShadowTint + lit * uHighlightTint;
    color += shade * vec3(0.0028, 0.0044, 0.0072);
    color += glow * uBloomTint;

    if (uBloomScale > 0.01 && uSunScatter > 0.002) {
      vec2 rayDelta = (uSunScreen - vUv) * 0.115;
      vec2 sampleUv = vUv;
      vec3 crepuscular = vec3(0.0);
      float w = 0.22;
      for (int i = 0; i < 6; i++) {
        sampleUv += rayDelta;
        vec2 cUv = clamp(sampleUv, vec2(0.002), vec2(0.998));
        crepuscular += max(texture2D(highlights, cUv).rgb, vec3(0.0)) * w;
        w *= 0.82;
      }
      float sunDist = length((vUv - uSunScreen) * vec2(1.45, 1.0));
      float halo = exp(-sunDist * 3.1) * 0.042;
      color += (crepuscular * 0.22 + vec3(halo)) * uSunScatterColor * uSunScatter;
    }

    vec2 edge = vUv - vec2(0.5, 0.48);
    color *= 1.0 - smoothstep(0.11, 0.5, dot(edge, edge)) * 0.085;

    // Photoreal cinema pass: subtle periphery dispersion, micro-contact AO & AgX highlight rolloff
    vec2 radial = vUv - 0.5;
    float ca = dot(radial, radial) * 0.0022;
    color.r = mix(color.r, max(texture2D(frame, clamp(vUv + radial * ca, 0.001, 0.999)).r, 0.0), 0.42);
    color.b = mix(color.b, max(texture2D(frame, clamp(vUv - radial * ca, 0.001, 0.999)).b, 0.0), 0.42);
    float lumaLocal = dot(color, vec3(0.2126, 0.7152, 0.0722));
    vec3 nbAvg = 0.25 * (
      max(texture2D(frame, vUv + vec2(0.0, uFramePixel.y)).rgb, vec3(0.0)) +
      max(texture2D(frame, vUv - vec2(0.0, uFramePixel.y)).rgb, vec3(0.0)) +
      max(texture2D(frame, vUv + vec2(uFramePixel.x, 0.0)).rgb, vec3(0.0)) +
      max(texture2D(frame, vUv - vec2(uFramePixel.x, 0.0)).rgb, vec3(0.0))
    );
    float avgNeighbor = dot(nbAvg, vec3(0.2126, 0.7152, 0.0722));
    float microAo = clamp(1.0 - max(0.0, avgNeighbor - lumaLocal) * 1.15, 0.78, 1.0);
    color *= microAo;
    float peakC = max(color.r, max(color.g, color.b));
    float desat = smoothstep(0.75, 2.4, peakC) * 0.36;
    color = mix(color, vec3(lumaLocal), desat);

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // Subtle static grain softens banding without adding muddy dark noise.
    float grain = (grainAt(floor(gl_FragCoord.xy)) - 0.5) * 0.0055;
    grain += (grainAt(floor(gl_FragCoord.xy / vec2(2.9, 2.2)) + 317.0) - 0.5) * 0.002;
    gl_FragColor.rgb = clamp(gl_FragColor.rgb + grain, 0.0, 1.0);
  }
`;

function pass(fragmentShader, uniforms, toneMapped = false) {
  return new ShaderMaterial({
    vertexShader: fullscreen,
    fragmentShader,
    uniforms,
    toneMapped,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
  });
}

// Keep the world's lighting linear through the highlights pass. Tone mapping
// and display encoding run once, in the final composite.
export function createValleyGrade(renderer, scene, camera, mobile, atmosphereUniforms, preferredSamples = null) {
  const hdr = renderer.extensions.has("EXT_color_buffer_float");
  const type = hdr ? HalfFloatType : UnsignedByteType;
  const gl = renderer.getContext();
  const sampleCounts = gl.getInternalformatParameter?.(
    gl.RENDERBUFFER, hdr ? gl.RGBA16F : gl.RGBA8, gl.SAMPLES,
  );
  const desired = preferredSamples !== null ? preferredSamples : (mobile ? 2 : 4);
  const samples = desired >= 4 && sampleCounts?.includes(4)
    ? 4
    : desired >= 2 && sampleCounts?.includes(2) ? 2 : 0;
  const gtaoEnabled = !mobile;
  const depthTexture = gtaoEnabled ? new DepthTexture(1, 1, UnsignedIntType) : null;
  const sceneFrame = new WebGLRenderTarget(1, 1, {
    type,
    samples,
    depthTexture,
    resolveDepthBuffer: gtaoEnabled,
  });
  const gtaoFrame = gtaoEnabled ? new WebGLRenderTarget(1, 1, { type, depthBuffer: false }) : null;
  const gtaoPass = gtaoEnabled ? createValleyGtaoMaterial({ radius: 1.15, intensity: 0.72, bias: 0.035 }) : null;
  const glow = new WebGLRenderTarget(1, 1, { type, depthBuffer: false });
  const blurBuffer = new WebGLRenderTarget(1, 1, { type, depthBuffer: false });
  const pixel = new Vector2();
  const framePixel = new Vector2(1 / 1280, 1 / 720);
  const axis = new Vector2();
  const sunScreen = new Vector2(0.5, 0.5);
  const sunScatter = { value: 0 };
  const bloomScale = { value: 1 };
  const sharpen = { value: mobile ? 0.16 : 0.26 };
  let bloomEnabled = true;
  let fastPath = false;
  let qualityScale = 1.0;
  let lastWidth = 1;
  let lastHeight = 1;

  const extract = pass(extraction, {
    frame: { value: sceneFrame.texture },
    pixel: { value: pixel },
    threshold: { value: hdr ? 0.82 : 0.71 },
  });
  const smooth = pass(blur, {
    highlights: { value: glow.texture },
    axis: { value: axis },
  });
  const composite = pass(output, {
    frame: { value: sceneFrame.texture },
    highlights: { value: glow.texture },
    uFramePixel: { value: framePixel },
    uSharpen: sharpen,
    uShadowTint: atmosphereUniforms?.uShadowTint ?? { value: new Vector3(-0.045, 0.025, 0.10) },
    uHighlightTint: atmosphereUniforms?.uHighlightTint ?? { value: new Vector3(0.024, 0.008, 0.002) },
    uBloomTint: atmosphereUniforms?.uBloomTint ?? { value: new Vector3(0.245, 0.202, 0.188) },
    uSunScatterColor: atmosphereUniforms?.uSunScatterColor ?? { value: new Vector3(1.0, 0.66, 0.36) },
    uSunScreen: { value: sunScreen },
    uSunScatter: sunScatter,
    uSaturation: atmosphereUniforms?.uSaturation ?? { value: 1.0 },
    uBloomScale: bloomScale,
  }, true);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const triangle = new Mesh(geometry, extract);
  triangle.frustumCulled = false;
  const screen = new Scene();
  screen.add(triangle);
  const screenCamera = new Camera();

  function draw(material, target) {
    triangle.material = material;
    renderer.setRenderTarget(target);
    renderer.render(screen, screenCamera);
  }

  function applyResize() {
    if (fastPath) return;
    const width = Math.max(1, lastWidth);
    const height = Math.max(1, lastHeight);
    const density = renderer.getPixelRatio();
    const budget = (mobile ? 2_200_000 : 3_600_000) * qualityScale;
    const scale = Math.min(density, Math.sqrt(budget / (width * height)));
    const fw = Math.max(1, Math.round(width * scale));
    const fh = Math.max(1, Math.round(height * scale));
    sceneFrame.setSize(fw, fh);
    framePixel.set(1 / fw, 1 / fh);
    if (gtaoFrame && gtaoPass) {
      gtaoFrame.setSize(fw, fh);
      gtaoPass.uniforms.uResolution.value.set(fw, fh);
    }

    const glowScale = Math.min(
      scale * (mobile ? 0.19 : 0.25),
      (mobile ? 225 : 360) / Math.max(width, height),
    );
    const w = Math.max(1, Math.round(width * glowScale));
    const h = Math.max(1, Math.round(height * glowScale));
    glow.setSize(w, h);
    blurBuffer.setSize(w, h);
    pixel.set(1 / w, 1 / h);
  }

  return {
    render() {
      const previous = renderer.getRenderTarget();
      const autoClear = renderer.autoClear;
      const autoReset = renderer.info.autoReset;
      try {
        if (autoReset) renderer.info.reset();
        renderer.info.autoReset = false;
        renderer.autoClear = true;
        if (fastPath) {
          renderer.setRenderTarget(null);
          renderer.render(scene, camera);
          return;
        }
        renderer.setRenderTarget(sceneFrame);
        renderer.render(scene, camera);

        renderer.autoClear = false;
        let activeFrameTex = sceneFrame.texture;
        if (gtaoEnabled && gtaoPass && gtaoFrame && sceneFrame.depthTexture) {
          gtaoPass.uniforms.tScene.value = sceneFrame.texture;
          gtaoPass.uniforms.tDepth.value = sceneFrame.depthTexture;
          gtaoPass.uniforms.uNear.value = camera.near;
          gtaoPass.uniforms.uFar.value = camera.far;
          draw(gtaoPass, gtaoFrame);
          activeFrameTex = gtaoFrame.texture;
        }
        extract.uniforms.frame.value = activeFrameTex;
        composite.uniforms.frame.value = activeFrameTex;

        if (bloomEnabled) {
          draw(extract, glow);

          axis.set(pixel.x, 0);
          smooth.uniforms.highlights.value = glow.texture;
          draw(smooth, blurBuffer);

          axis.set(0, pixel.y);
          smooth.uniforms.highlights.value = blurBuffer.texture;
          draw(smooth, glow);
        }
        draw(composite, null);
      } finally {
        renderer.autoClear = autoClear;
        renderer.info.autoReset = autoReset;
        renderer.setRenderTarget(previous);
      }
    },

    resize(width, height) {
      lastWidth = width;
      lastHeight = height;
      applyResize();
    },

    setQualityScale(scale) {
      const next = Math.max(0.4, Math.min(1.15, scale));
      if (Math.abs(next - qualityScale) < 0.02) return;
      qualityScale = next;
      applyResize();
    },

    setBloomEnabled(enabled) {
      bloomEnabled = Boolean(enabled);
      bloomScale.value = bloomEnabled ? 1.0 : 0.0;
    },

    setFastPath(enabled) {
      const next = Boolean(enabled);
      if (fastPath === next) return;
      fastPath = next;
      if (fastPath) {
        sceneFrame.dispose();
        gtaoFrame?.dispose();
        glow.dispose();
        blurBuffer.dispose();
      } else applyResize();
    },

    setSharpen(amount) {
      sharpen.value = Math.max(0, Math.min(0.45, amount));
    },

    setSunScreen(x, y, scatter) {
      sunScreen.set(x, y);
      sunScatter.value = scatter;
    },

    getTargetStats: () => ({
      msaa: fastPath ? 0 : sceneFrame.samples,
      fastPath,
      renderPixels: fastPath
        ? renderer.domElement.width * renderer.domElement.height
        : sceneFrame.width * sceneFrame.height,
    }),
    getQualityScale: () => qualityScale,

    dispose() {
      sceneFrame.dispose();
      depthTexture?.dispose();
      gtaoFrame?.dispose();
      gtaoPass?.dispose();
      glow.dispose();
      blurBuffer.dispose();
      extract.dispose();
      smooth.dispose();
      composite.dispose();
      geometry.dispose();
    },
  };
}
