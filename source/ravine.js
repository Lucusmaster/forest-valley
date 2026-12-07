import { freezeLocalTransform } from "./static-meshes.js";
import * as T from "three";
import { caveDeck, echoCave, ground, nearPath, riverX, riverHalfWidth, waterfalls, realmClearance, rng } from "./terrain.js";
import { onModelsReady } from "./model-kit.js";
import { sunDirection } from "./valley-sky.js";
import { smoothRockVertexNormals } from "./pbr-surface-loader.js";

function strata(seed, mobile) {
  const random = rng(seed);
  const p = [], colors = [], indices = [], uv = [];
  const count = mobile ? 11 : 17;
  const tones = ["#a7b1b4", "#b1babc", "#969d9b", "#bec1b6", "#a0aba5", "#b5b9ac"];
  const feet = Array.from({ length: count }, () => 0.82 + random() * 0.35);
  const bend = (random() - 0.5) * 0.37;
  const roof = 0.58 + random() * 0.24;
  const tilt = 0.09 + random() * 0.09;
  const panels = [[-0.1, 1.0], [0.13, 1.06], [0.30, 0.92], [0.34, 0.86],
    [0.38, 0.93], [0.58, 0.85], [0.65, 0.76], [0.70, 0.80], [0.91, roof], [1, roof * 0.82]];
  panels.forEach(([height, radius], row) => {
    for (let col = 0; col <= count; col++) {
      const angle = col / count * Math.PI * 2;
      const seam = Math.cos(angle * 3.0 + row * 1.4) * 0.036;
      const skew = feet[col % count] * (radius + seam);
      const x = skew * Math.cos(angle) + bend * height * height;
      const z = skew * Math.sin(angle) + Math.sin(height * 4) * 0.11;
      const y = height + Math.cos(angle + bend * 5.0) * tilt
        + Math.sin(angle * 3 + bend * 7) * (0.024 + height * 0.038);
      p.push(x, y, z);
      uv.push(col / count * 2, y * 1.83);
      const tint = new T.Color(tones[row % tones.length]).multiplyScalar(0.86 + feet[col % count] * 0.16);
      colors.push(tint.r, tint.g, tint.b);
      if (row < panels.length - 1 && col < count) {
        const a = row * (count + 1) + col, b = a + count + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  });
  const center = p.length / 3;
  const top = (panels.length - 1) * (count + 1);
  p.push(bend, 1.01, -0.11);
  colors.push(0.42, 0.49, 0.38);
  uv.push(1, 1.53);
  for (let col = 0; col < count; col++) indices.push(center, top + col + 1, top + col);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return smoothRockVertexNormals(geometry);
}

export function addRavine(scene, slate, colliders, atmosphereUniforms, mobile = false) {
  const clock = { value: 0 };
  const random = rng(552019);
  const rockShapes = [442, 8301, 9182].map(seed => strata(seed, mobile));
  const rockGroups = [[], [], []];
  const tints = ["#9cabad", "#9299a0", "#b0ada0", "#8e988c", "#8c9b9c", "#a1a198"];
  function crag(x, z, width, height, depth, yaw, sink = 0.09, cliffBackdrop = false) {
    const y = ground(x, z) - height * sink;
    const variant = Math.floor(random() * rockGroups.length);
    const footprint = Math.max(width, depth);
    // Never let any crag intrude into the echo cave interior or block the east-bank approach path to the cave.
    const intrudesCave = x - footprint < echoCave.endX + 0.55 && x + footprint > echoCave.startX - 0.6 &&
      z + footprint > echoCave.north - 0.5 && z - footprint < echoCave.south + 0.5;
    const blocksCavePath = z > 25.2 && z < 38.2 && x - footprint < riverX(z) + riverHalfWidth(z) + 1.65;
    if (intrudesCave || blocksCavePath || caveDeck(x, z) !== null) return;
    if (!cliffBackdrop && realmClearance(x, z, footprint * .66)) return;
    rockGroups[variant].push([x, y, z, width, height, depth, yaw]);
    const clearance = nearPath(x, z);
    if (clearance > 2.75 && height > 0.94) {
      colliders.push([x, z, Math.min(clearance - 1.42, footprint * 0.68)]);
    }
  }

  // Weathered slabs step down at the entrance, the creek bend and the ridge.
  for (const [x, z, w, h, d, yaw] of [
    [-39.9, 20.4, 2.5, 5.1, 1.6, 0.14],
    [-37.5, 19.8, 2.7, 6.5, 1.6, 0.25],
    [-35.6, 18.5, 3.1, 4.7, 2.3, 0.55],
    [-34.1, 33.6, 3.9, 6.9, 2.0, -0.28],
    [-30.3, 30.2, 2.2, 4.9, 1.1, 0.52],
    [-29.4, 33.3, 2.7, 6.3, 1.6, 0.67],
    [-26.6, 29.8, 2.0, 2.7, 1.3, 1.04],
    [-26.1, 13.9, 1.45, 2.6, 1.7, -0.50],
    [-7.4, 28.0, 2.35, 2.9, 1.7, 0.46],
    [-30.2, -31.4, 2.3, 4.6, 1.6, -0.70],
    [-24.4, -40.2, 1.8, 2.9, 1.45, 0.20],
    [34.3, -44.2, 1.9, 2.85, 1.65, -0.91],
    [42.2, -31.5, 1.6, 3.05, 1.5, 0.91],
    [44, -34.1, 2.0, 4.7, 1.8, 0.25],
  ]) crag(x, z, w, h, d, yaw);

  // Broad, offset rock faces back the falls strictly behind the cave and clear of the east-bank approach trail.
  for (const [z, offset, width, height, depth, yaw] of [
    [23.3, 4.4, 1.8, 2.8, 2.2, -0.6], [25.2, 5.2, 2.4, 5.0, 2.5, 0.2],
    [27.4, 6.2, 2.8, 6.6, 2.6, 0.08], [29.4, 7.6, 3.2, 7.8, 3.0, -0.18],
    [31.3, 8.2, 3.6, 8.8, 3.4, -0.51], [33.8, 7.8, 3.4, 9.2, 3.2, 0.39],
    [36.5, 6.4, 3.1, 7.2, 3.0, -0.32], [39.5, 4.6, 3.24, 7.52, 4.4, 0.37],
    [42.1, 4.6, 3.55, 5.38, 3.2, -0.1], [44.4, 4.3, 2.6, 4.8, 3.4, -0.65],
    [46.3, 3.9, 2.3, 3.35, 2.1, -0.41],
    [29.8, 10.2, 3.4, 8.2, 3.8, 0.55], [34.2, 10.6, 4.2, 10.4, 3.9, 0.10],
    [39.8, 8.4, 3.8, 7.7, 3.4, 0.32],
  ]) crag(riverX(z) + riverHalfWidth(z) + offset, z, width, height, depth, yaw, 0.17, true);
  for (let i = 0; i < 28; i++) {
    const z = 23.5 + i * 0.89 + random() * 0.85;
    const bank = riverX(z) + riverHalfWidth(z);
    const width = 0.62 + random() * 1.46;
    crag(bank + 0.5 + random() * 1.45, z, width,
      0.58 + random() ** 1.6 * 2.2, 0.7 + random() * 1.3, random() * 6.28, 0.24);
  }
  for (const [x, z, radius] of [[-34, 30, 7], [-36, 17.7, 6],
    [-11, 27, 6], [-24, -41, 4.7], [37.3, -32.6, 7]]) {
    for (let i = 0; i < 26; i++) {
      const angle = random() * 2 * Math.PI, r = Math.sqrt(random()) * radius;
      const px = x + Math.cos(angle) * r, pz = z + Math.sin(angle) * r;
      if (nearPath(px, pz) < 1.85) continue;
      const size = 0.14 + random() ** 1.8 * 0.9;
      crag(px, pz, size, 0.24 + size * 0.69, size * 0.78, angle, 0.17);
    }
  }

  const dummy = new T.Object3D();
  const instancedRocks = [];
  rockGroups.forEach((placements, variant) => {
    const mesh = new T.InstancedMesh(rockShapes[variant], slate, placements.length);
    placements.forEach(([x, y, z, w, h, d, yaw], i) => {
      dummy.position.set(x, y, z);
      dummy.scale.set(w, h, d);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, new T.Color(tints[(i + variant) % tints.length]));
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    freezeLocalTransform(mesh);
    scene.add(mesh);
    instancedRocks.push(mesh);
  });

  const cancelModels = mobile ? null : onModelsReady(({ geo }) => {
    const replacements = [geo.rockCrag, geo.rockCliff, geo.rockCrag];
    instancedRocks.forEach((mesh, idx) => {
      const nextGeo = replacements[idx].clone();
      if (idx === 2) nextGeo.rotateY(Math.PI * 0.72);
      mesh.geometry.dispose();
      mesh.geometry = smoothRockVertexNormals(nextGeo);
      mesh.computeBoundingSphere();
    });
  });

  for (const [z, width, height] of waterfalls) {
    addWaterfall(scene, clock, z, width, height, atmosphereUniforms, false);
    addWaterfall(scene, clock, z, width * 1.24, height, atmosphereUniforms, true);
  }
  addPlungeFoam(scene, clock, atmosphereUniforms);
  addFallSpray(scene, clock, mobile, atmosphereUniforms);
  addFallDroplets(scene, clock, mobile, atmosphereUniforms);

  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const update = (time) => { clock.value = reduceMotion.matches ? 0 : time; };
  update.cancel = cancelModels;
  return update;
}

// The falling sheet, spray and surface wake all meet at this shoreline position.
export function waterfallFoot(z, width) {
  return {
    x: riverX(z) + riverHalfWidth(z) - 1.47,
    z: z + Math.sin(3.2 + z) * width * 0.17,
  };
}

function addWaterfall(scene, clock, z, width, height, atmosphereUniforms, isVeil) {
  const segments = 23, columns = 8;
  const p = [], uv = [], index = [];
  const bank = riverX(z) + riverHalfWidth(z);
  const foot = waterfallFoot(z, width);
  const outOffset = isVeil ? -0.18 : 0.0;
  for (let row = 0; row <= segments; row++) {
    const fall = row / segments;
    const y = height * (1 - fall ** 1.54) - 0.025;
    const lipX = bank + 1.16 + outOffset * Math.sin(fall * Math.PI);
    const x = lipX + (foot.x + outOffset - lipX) * (1 - Math.exp(-3.2 * fall)) / (1 - Math.exp(-3.2));
    const span = width * (0.87 + fall * 0.65 + fall ** 4 * 0.78);
    for (let col = 0; col <= columns; col++) {
      const u = col / columns;
      const fold = Math.sin(u * 9.7 + z * .4 + fall * 2.6) * (.032 + fall * .065);
      const bend = Math.sin(fall * 3.2 + z) * fall * width * .17;
      p.push(x + fold, y, z + bend + (u - 0.5) * span);
      uv.push(u, fall);
      if (row < segments && col < columns) {
        const a = row * (columns + 1) + col, b = a + columns + 1;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      clock,
      uIsVeil: { value: isVeil ? 1.0 : 0.0 },
      uSunDirection: atmosphereUniforms?.uSunDirection ?? { value: sunDirection.clone() },
      uSunTint: atmosphereUniforms?.uSunTint ?? { value: new T.Vector3(1.0, 0.64, 0.37) },
      uStarStrength: atmosphereUniforms?.uStarStrength ?? { value: 0.0 },
    },
    vertexShader: `
      uniform float clock;
      uniform float uIsVeil;
      varying vec2 flow;
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        flow = uv;
        vec3 pos = position;
        float surge = sin(uv.y * 14.0 - clock * 5.2 + uv.x * 6.0) * 0.032 * smoothstep(0.05, 0.95, uv.y);
        pos.x -= surge * (1.0 + uIsVeil * 0.65);
        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vWorld = worldPos.xyz;
        vec4 mvPosition = viewMatrix * worldPos;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float clock;
      uniform float uIsVeil;
      uniform vec3 uSunDirection;
      uniform vec3 uSunTint;
      uniform float uStarStrength;
      varying vec2 flow;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      float hash(vec2 p) {
        vec3 h = fract(p.xyx * vec3(0.1031, 0.11369, 0.13787));
        h += dot(h, h.yzx + 19.19);
        return fract((h.x + h.y) * h.z);
      }
      float turbulence(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f *= f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
          mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
      }
      void main() {
        float speedMul = uIsVeil > 0.5 ? 0.74 : 0.57;
        float t = flow.y - clock * speedMul;
        float meander = turbulence(vec2(flow.x * 2.8, t * 4.7)) - .5;
        float u = flow.x + meander * (.07 + flow.y * .20);
        float rivulets = turbulence(vec2(u * 12.4 + meander, t * 3.4));
        float droplets = turbulence(vec2(u * 33.1, t * 32.0));
        float edge = min(flow.x, 1.0 - flow.x);
        float veil = smoothstep(.04,.28,edge + meander * .16);
        float split = smoothstep(.17,.59,rivulets + .22 * droplets);
        float foot = smoothstep(.66,.99,flow.y);
        float lip = 1.0 - smoothstep(.02,.18,flow.y);
        float silk = (.21 + .38 * rivulets) * split;
        float spray = smoothstep(.31,.80,droplets) * (.15 + .50 * foot);
        float baseAlpha = uIsVeil > 0.5 ? (.04 + silk * .45 + spray * .75) * .68 : (.08 + silk + spray);
        float alpha = veil * baseAlpha * smoothstep(0.,.04,flow.y);
        vec3 deepWater = mix(vec3(.19,.29,.32), vec3(.10,.17,.24), uStarStrength);
        vec3 foamWhite = mix(vec3(.78,.86,.83), vec3(.62,.74,.86), uStarStrength * .65);
        vec3 dye = mix(deepWater, foamWhite, .31 + silk * .70 + spray * .42);
        vec3 viewDir = normalize(vWorld - cameraPosition);
        float backlit = pow(max(0.0, dot(viewDir, normalize(uSunDirection))), 2.6);
        dye += uSunTint * (.16 * backlit + .09 * (foot + lip) * (1.0 - uStarStrength));
        gl_FragColor = vec4(dye, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const sheet = new T.Mesh(geometry, material);
  sheet.renderOrder = isVeil ? 2 : 1;
  freezeLocalTransform(sheet);
  scene.add(sheet);
}

function addPlungeFoam(scene, clock, atmosphereUniforms) {
  const plane = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const geometry = new T.InstancedBufferGeometry().copy(plane);
  plane.dispose();
  const data = new Float32Array(waterfalls.length * 4);
  waterfalls.forEach(([z, width], i) => {
    const foot = waterfallFoot(z, width);
    data[i * 4] = foot.x - 0.16;
    data[i * 4 + 1] = 0.056;
    data[i * 4 + 2] = foot.z;
    data[i * 4 + 3] = 1.15 + width * 1.35;
  });
  geometry.setAttribute("foamDisk", new T.InstancedBufferAttribute(data, 4));
  geometry.instanceCount = waterfalls.length;

  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      clock,
      uSunTint: atmosphereUniforms?.uSunTint ?? { value: new T.Vector3(1.0, 0.64, 0.37) },
      uStarStrength: atmosphereUniforms?.uStarStrength ?? { value: 0.0 },
    },
    vertexShader: `
      attribute vec4 foamDisk;
      varying vec2 vUvLocal;
      void main() {
        vUvLocal = uv * 2.0 - 1.0;
        vec3 world = foamDisk.xyz + position * foamDisk.w;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }`,
    fragmentShader: `
      uniform float clock;
      uniform vec3 uSunTint;
      uniform float uStarStrength;
      varying vec2 vUvLocal;
      void main() {
        float r = length(vUvLocal);
        if (r > 1.0) discard;
        float a = atan(vUvLocal.y, vUvLocal.x);
        float rings = 0.5 + 0.5 * sin(r * 19.0 - clock * 5.6 + sin(a * 5.0 + clock * 1.4) * 1.2);
        float churn = 0.65 + 0.35 * sin(a * 9.0 + clock * 2.2) * cos(r * 11.0 - clock * 3.8);
        float mask = (1.0 - smoothstep(0.15, 1.0, r)) * (0.35 + 0.65 * rings) * churn;
        vec3 col = mix(vec3(0.76, 0.88, 0.90), uSunTint * 0.4 + vec3(0.55), 0.18 * (1.0 - uStarStrength));
        gl_FragColor = vec4(col, mask * 0.44);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  freezeLocalTransform(mesh);
  scene.add(mesh);
}

function addFallSpray(scene, clock, mobile, atmosphereUniforms) {
  const plane = new T.PlaneGeometry(1, 1);
  const geometry = new T.InstancedBufferGeometry().copy(plane);
  plane.dispose();
  const origins = [];
  const random = rng(7782);
  const perFall = mobile ? 12 : 22;
  for (const [z, width] of waterfalls) {
    const foot = waterfallFoot(z, width);
    for (let i = 0; i < perFall; i++) {
      origins.push(foot.x - random() * 0.24, foot.z + (random() - 0.5) * width * 1.32,
        random(), (random() - 0.5) * width * 2.8);
    }
  }
  geometry.setAttribute("origin", new T.InstancedBufferAttribute(new Float32Array(origins), 4));
  geometry.instanceCount = origins.length / 4;
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      clock,
      uMistColor: atmosphereUniforms?.uMistColor ?? { value: new T.Color("#adc6cb") },
      uSunTint: atmosphereUniforms?.uSunTint ?? { value: new T.Vector3(1.0, 0.64, 0.37) },
      uStarStrength: atmosphereUniforms?.uStarStrength ?? { value: 0.0 },
    },
    vertexShader: `
      attribute vec4 origin;
      uniform float clock;
      varying vec2 shape;
      varying float density;
      void main() {
        float life = fract(origin.z + clock * (0.44 + origin.z * 0.24));
        float spin = origin.z * 6.283;
        vec3 center = vec3(origin.x - life * (0.58 + origin.z * 0.56),
          0.07 + life * (0.95 - life * 0.34), origin.y + origin.w * life);
        float size = 0.14 + life * (0.58 + origin.z * 0.32);
        vec4 view = viewMatrix * vec4(center, 1.0);
        view.xy += position.xy * vec2(size * 2.15, size);
        gl_Position = projectionMatrix * view;
        shape = uv * 2.0 - 1.0;
        density = sin(life * 3.14159) * (0.56 + 0.44 * cos(spin));
      }`,
    fragmentShader: `
      uniform vec3 uMistColor;
      uniform vec3 uSunTint;
      uniform float uStarStrength;
      varying vec2 shape;
      varying float density;
      void main() {
        float mask = 1.0 - smoothstep(0.08, 1.0, dot(shape, shape));
        vec3 sprayCol = mix(uMistColor * 0.82, uMistColor * 0.68 + uSunTint * 0.32, 0.26 * (1.0 - uStarStrength));
        gl_FragColor = vec4(sprayCol, mask * mask * density * 0.18);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const spray = new T.Mesh(geometry, material);
  spray.frustumCulled = false;
  spray.renderOrder = 4;
  scene.add(spray);
}

function addFallDroplets(scene, clock, mobile, atmosphereUniforms) {
  const plane = new T.PlaneGeometry(1, 1);
  const geometry = new T.InstancedBufferGeometry().copy(plane);
  plane.dispose();
  const seeds = [];
  const random = rng(88912);
  const perFall = mobile ? 14 : 26;
  for (const [z, width] of waterfalls) {
    const foot = waterfallFoot(z, width);
    for (let i = 0; i < perFall; i++) {
      seeds.push(
        foot.x - random() * 0.15,
        foot.z + (random() - 0.5) * width * 1.1,
        random(),
        0.55 + random() * 0.85,
      );
    }
  }
  geometry.setAttribute("dropSeed", new T.InstancedBufferAttribute(new Float32Array(seeds), 4));
  geometry.instanceCount = seeds.length / 4;
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      clock,
      uSunTint: atmosphereUniforms?.uSunTint ?? { value: new T.Vector3(1.0, 0.64, 0.37) },
      uStarStrength: atmosphereUniforms?.uStarStrength ?? { value: 0.0 },
    },
    vertexShader: `
      attribute vec4 dropSeed;
      uniform float clock;
      varying vec2 vDropUv;
      varying float vAlpha;
      void main() {
        float life = fract(dropSeed.z + clock * (0.92 + dropSeed.w * 0.35));
        float angle = dropSeed.z * 19.3 + dropSeed.w * 7.1;
        float vx = -0.75 - 0.72 * dropSeed.w;
        float vz = cos(angle) * 0.62;
        float vy = 1.45 * dropSeed.w;
        vec3 pos = vec3(
          dropSeed.x + vx * life,
          0.09 + max(0.0, vy * life - 1.9 * life * life),
          dropSeed.y + vz * life
        );
        float size = 0.032 + 0.024 * sin(dropSeed.w * 9.0);
        vec4 view = viewMatrix * vec4(pos, 1.0);
        view.xy += position.xy * size;
        gl_Position = projectionMatrix * view;
        vDropUv = uv * 2.0 - 1.0;
        vAlpha = sin(life * 3.14159) * 0.72;
      }`,
    fragmentShader: `
      uniform vec3 uSunTint;
      uniform float uStarStrength;
      varying vec2 vDropUv;
      varying float vAlpha;
      void main() {
        float d = 1.0 - smoothstep(0.1, 1.0, dot(vDropUv, vDropUv));
        vec3 col = mix(vec3(0.85, 0.94, 0.96), uSunTint * 0.45 + vec3(0.65), 0.35 * (1.0 - uStarStrength));
        gl_FragColor = vec4(col, d * vAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const drops = new T.Mesh(geometry, material);
  drops.frustumCulled = false;
  drops.renderOrder = 4;
  scene.add(drops);
}
