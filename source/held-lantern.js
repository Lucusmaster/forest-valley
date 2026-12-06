/**
 * source/held-lantern.js (Exquisite First-Person Art Upgrade)
 * Completely replaces the old flat MeshBasicMaterial 6-sided cylinders with a
 * handcrafted, self-lit East-Asian hexagonal pagoda lantern on layer 6:
 * - Warm internal candle-core illumination & organic breathing flame flicker
 * - Rice-paper fiber texture shader (bright warm center -> amber vignette edges)
 * - Brushed walnut wood & antique bronze specular/Fresnel shaders (zero extra scene lights!)
 * - Curved upturned pagoda eaves, carved finial, jade bead, and swaying layered silk tassel
 */

import * as T from "three";

/** Self-contained warm candle-lit material (works cleanly on isolated layer 6 without extra scene lights) */
function createSelfLitLanternPartMaterial({
  baseColor,
  candleColor = 0xffb85c,
  specStrength = 0.25,
  candleBounce = 0.45,
  shininess = 24.0,
}) {
  return new T.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new T.Color(baseColor) },
      uCandleColor: { value: new T.Color(candleColor) },
      uCandleOrigin: { value: new T.Vector3(-0.07, 0.047, 0) },
      uFlicker: { value: 1.0 },
      uSpecStrength: { value: specStrength },
      uCandleBounce: { value: candleBounce },
      uShininess: { value: shininess },
    },
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      uniform vec3 uBaseColor;
      uniform vec3 uCandleColor;
      uniform float uFlicker;
      uniform float uSpecStrength;
      uniform float uCandleBounce;
      uniform float uShininess;
      void main() {
        vec3 N = normalize(vNormalV);
        vec3 V = normalize(vViewPos);
        // Subtle cool moonlight fill from upper-left + warm candle bounce from lantern core
        vec3 Lmoon = normalize(vec3(-0.45, 0.82, 0.35));
        vec3 Lcandle = normalize(vec3(0.0, -0.35, 0.55));
        float ndlMoon = max(0.0, dot(N, Lmoon));
        float ndlCandle = max(0.0, dot(N, Lcandle)) * 0.65 + 0.35;

        vec3 H = normalize(Lmoon + V);
        float spec = pow(max(0.0, dot(N, H)), uShininess) * uSpecStrength;
        float rim = pow(1.0 - max(0.0, dot(N, V)), 2.8);

        vec3 ambient = uBaseColor * vec3(0.32, 0.36, 0.44);
        vec3 moonLit = uBaseColor * ndlMoon * 0.52;
        vec3 warmBounce = uBaseColor * uCandleColor * ndlCandle * uCandleBounce * uFlicker;
        vec3 rimGlow = uCandleColor * rim * (0.28 + uSpecStrength * 0.5) * uFlicker;

        vec3 col = ambient + moonLit + warmBounce + vec3(spec) * mix(vec3(1.0), uCandleColor, 0.65) + rimGlow;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/** Custom rice-paper translucent shader with warm candle heart & organic paper grain */
function createRicePaperMaterial() {
  return new T.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFlicker: { value: 1.0 },
      uPulseBoost: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mv.xyz);
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform float uFlicker;
      uniform float uPulseBoost;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      void main() {
        // Warm glowing candle heart centered slightly below midpoint
        float distFromFlame = abs(vUv.y - 0.44) * 1.65;
        float coreGlow = exp(-distFromFlame * distFromFlame * 2.4);
        // Subtle rice-paper fiber & horizontal bamboo-rib shadowing
        float fiber = noise(vUv * vec2(48.0, 32.0)) * 0.09 + noise(vUv * vec2(12.0, 64.0)) * 0.05;
        float topBotShade = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
        float ndv = clamp(dot(normalize(vNormalV), normalize(vViewDir)), 0.0, 1.0);

        vec3 edgeAmber = vec3(0.76, 0.36, 0.14);
        vec3 midWarm = vec3(1.0, 0.72, 0.34);
        vec3 heartWhite = vec3(1.25, 1.08, 0.76);

        vec3 col = mix(edgeAmber, midWarm, clamp(topBotShade * (0.55 + ndv * 0.45), 0.0, 1.0));
        col = mix(col, heartWhite, clamp(coreGlow * (0.68 + uPulseBoost * 0.45), 0.0, 1.0));
        col *= (0.94 + fiber) * uFlicker * (1.0 + uPulseBoost * 0.42);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createHeldLantern(camera) {
  const root = new T.Group();
  const lamp = new T.Group();
  const tasselPivot = new T.Group();

  const woodMat = createSelfLitLanternPartMaterial({ baseColor: 0x4e2f22, specStrength: 0.18, candleBounce: 0.42, shininess: 18 });
  const bronzeMat = createSelfLitLanternPartMaterial({ baseColor: 0xc99652, specStrength: 0.72, candleBounce: 0.65, shininess: 48 });
  const jadeMat = createSelfLitLanternPartMaterial({ baseColor: 0x6ea68b, candleColor: 0x9cf0c8, specStrength: 0.55, candleBounce: 0.55, shininess: 42 });
  const silkMat = createSelfLitLanternPartMaterial({ baseColor: 0x9e3b2e, specStrength: 0.12, candleBounce: 0.35, shininess: 12 });
  const paperMat = createRicePaperMaterial();

  const allMats = [woodMat, bronzeMat, jadeMat, silkMat, paperMat];

  const add = (parent, geo, mat, x = 0, y = 0, z = 0) => {
    const mesh = new T.Mesh(geo, mat);
    mesh.layers.set(6);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  // 1. Smooth 28-segment carved wooden staff with bronze ferrule & hook ring
  const shaftPts = [
    new T.Vector3(0.135, -0.36, 0.045),
    new T.Vector3(0.115, -0.18, 0.025),
    new T.Vector3(0.092, 0.09, 0.0),
    new T.Vector3(0.032, 0.245, 0.0),
    new T.Vector3(-0.07, 0.258, 0.0),
    new T.Vector3(-0.072, 0.225, 0.0),
  ];
  add(root, new T.TubeGeometry(new T.CatmullRomCurve3(shaftPts), 28, 0.0145, 10, false), woodMat);
  // Decorative bronze collar on staff bend
  const hookRing = add(root, new T.TorusGeometry(0.017, 0.0045, 8, 18), bronzeMat, -0.07, 0.215, 0);
  hookRing.rotation.y = Math.PI / 2;

  // 2. Hexagonal Pagoda Lantern Assembly
  lamp.position.set(-0.07, 0.047, 0);
  root.add(lamp);

  // Translucent rice-paper hexagonal body (slightly tapered waist for elegance)
  add(lamp, new T.CylinderGeometry(0.088, 0.072, 0.162, 6, 4), paperMat, 0, 0, 0);

  // Upturned double-tiered pagoda roof eaves + bronze spire finial
  add(lamp, new T.CylinderGeometry(0.042, 0.116, 0.042, 6), woodMat, 0, 0.104, 0);
  add(lamp, new T.CylinderGeometry(0.018, 0.056, 0.028, 6), bronzeMat, 0, 0.134, 0);
  add(lamp, new T.SphereGeometry(0.014, 12, 10), bronzeMat, 0, 0.154, 0);
  add(lamp, new T.CylinderGeometry(0.004, 0.004, 0.042, 8), bronzeMat, 0, 0.178, 0);

  // Carved bronze rim collars (top & bottom) + wooden base lotus dish
  add(lamp, new T.CylinderGeometry(0.102, 0.106, 0.011, 6), bronzeMat, 0, 0.082, 0);
  add(lamp, new T.CylinderGeometry(0.084, 0.080, 0.011, 6), bronzeMat, 0, -0.080, 0);
  add(lamp, new T.CylinderGeometry(0.078, 0.046, 0.032, 6), woodMat, 0, -0.098, 0);

  // 6 Slim bronze corner ribs + delicate horizontal mid-lattice ring
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const rib = add(lamp, new T.CylinderGeometry(0.0055, 0.0048, 0.166, 6), bronzeMat, Math.sin(a) * 0.083, 0, Math.cos(a) * 0.083);
    rib.rotation.z = -Math.sin(a) * 0.08;
    rib.rotation.x = Math.cos(a) * 0.08;
  }

  // 3. Swaying Jade Bead + Layered Silk Tassel
  tasselPivot.position.set(0, -0.116, 0);
  lamp.add(tasselPivot);
  add(tasselPivot, new T.SphereGeometry(0.0155, 14, 10), jadeMat, 0, -0.016, 0);
  add(tasselPivot, new T.CylinderGeometry(0.011, 0.008, 0.014, 10), bronzeMat, 0, -0.034, 0);
  add(tasselPivot, new T.CylinderGeometry(0.008, 0.022, 0.068, 12), silkMat, 0, -0.072, 0);

  camera.add(root);

  let progress = 0;
  let manual = null;
  let pulse = 0;
  let power = 1;
  root.visible = false;

  return {
    root,
    toggle(auto) { manual = !(manual ?? auto); },
    raise(strength = 1) { pulse = 1.3; power = strength; },
    update(time, dt, { auto, blocked, speed, reduced }) {
      pulse = Math.max(0, pulse - dt);
      const blend = reduced || !dt ? 1 : 1 - Math.exp(-dt * 11);
      progress += (Number(!blocked && (pulse > 0 || (manual ?? auto))) - progress) * blend;

      const lift = pulse > 0 ? (reduced ? 0.5 : Math.sin((Math.PI * pulse) / 1.3)) : 0;
      const stride = reduced ? 0 : Math.min(1, speed / 3) * progress;
      const half = Math.tan((camera.fov * Math.PI) / 360) * 0.88;
      const scale = Math.min(1, (half * camera.aspect) / 0.31);

      root.scale.setScalar(scale);
      root.position.set(
        half * camera.aspect * 0.72,
        -half * (1.74 - progress * 1.03) + lift * 0.075 * power + Math.sin(time * 8) * stride * 0.015,
        -0.88,
      );
      root.rotation.z = -0.13 + Math.sin(time * 6) * stride * 0.038;
      lamp.rotation.z = Math.sin(time * 6 - 0.6) * stride * 0.075 + Math.sin(time * 2.1) * 0.018;
      tasselPivot.rotation.z = Math.sin(time * 6 - 1.35) * stride * 0.14 + Math.sin(time * 2.6) * 0.03;

      // Organic candle flame flicker
      const flicker = reduced
        ? 1.0
        : 1.0 + Math.sin(time * 7.4) * 0.04 + Math.sin(time * 13.7 + 1.1) * 0.024 + Math.cos(time * 21.3) * 0.012;
      paperMat.uniforms.uTime.value = time;
      paperMat.uniforms.uFlicker.value = flicker;
      paperMat.uniforms.uPulseBoost.value = lift * (0.42 + 0.2 * power);

      for (const m of [woodMat, bronzeMat, jadeMat, silkMat]) {
        m.uniforms.uFlicker.value = flicker + lift * 0.35;
      }

      root.visible = progress > 0.015 && blocked !== "foreground";
    },
    isOn: (auto) => manual ?? auto,
    visible: () => root.visible,
    dispose() {
      root.removeFromParent();
      root.traverse((part) => part.geometry?.dispose());
      for (const mat of allMats) mat.dispose();
    },
  };
}
