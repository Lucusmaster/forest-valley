import * as T from "three";
import {
  bankDistance, canWalk, corridorClearance, nearPath, rng,
  tarotStandClearance, walkHeight, waterLevel,
} from "./terrain.js";
import { gardenClearance, gardenSightClearance } from "./garden-artistry.js";
import { mergeRigidParts } from "./static-meshes.js";

const turn = Math.PI * 2;
const palette = ["#a83226", "#cc4c2c", "#df7e34", "#efb24c"];
// x, z, height, spread, leading limb heading, trunk radius, first atlas tile
const maples = [
  { name: "Moon gate · Cinnabar arch", x: -34.5, z: 32, height: 5.35, spread: 3.4, heading: -.90, radius: .29, color: 0 },
  { name: "Moon gate · Amber flank", x: -40.8, z: 23, height: 4.8, spread: 2.4, heading: .52, radius: .24, color: 2 },
  { name: "Creek bridge · Red cascade", x: -4.6, z: -11.7, height: 5.3, spread: 3.0, heading: -.27, radius: .27, color: 0 },
  { name: "Creek bridge · Vermilion fan", x: 9.2, z: -4.2, height: 6.25, spread: 2.75, heading: 2.75, radius: .27, color: 1 },
  { name: "Tarot garden · Scholar's maple", x: -16.9, z: 32.65, height: 5.8, spread: 2.85, heading: .20, radius: .28, color: 0 },
  { name: "Moon Lake · West cinnabar", x: -5.2, z: 91.8, height: 5.8, spread: 3.0, heading: .26, radius: .28, color: 1 },
  { name: "Moon Lake · East gold tips", x: 28.8, z: 96.8, height: 5.4, spread: 2.8, heading: 3.25, radius: .26, color: 2 },
];

const bambooSites = [
  [-8, -3, 4.5], [8.9, -11.25, 4.2], [-9.5, 86, 4.6], [32.3, 91.3, 4.9],
];

function hasClearFooting(x, z, radius) {
  return canWalk(x, z) && nearPath(x, z) > 1.12 + radius && bankDistance(x, z) > radius &&
    !tarotStandClearance(x, z, radius) && !gardenClearance(x, z, radius) &&
    !gardenSightClearance(x, z, radius) && !corridorClearance(x, z, radius);
}

// Seven pointed lobes, toothed shoulders, and a narrow petiole.
const mapleOutline = [
  [0,-1], [.11,-.73], [.14,-.53], [.19,-.60], [.20,-.37], [.48,-.72],
  [.45,-.48], [.50,-.51], [.43,-.25], [.74,-.39], [.66,-.20], [.71,-.23],
  [.56,-.03], [.78,.07], [.53,.20], [.40,.18], [.44,.35], [.28,.37],
  [.13,.30], [.028,.25], [.016,.57], [-.026,.58], [-.034,.26], [-.15,.32],
  [-.29,.39], [-.42,.33], [-.37,.16], [-.55,.20], [-.76,.04], [-.55,-.08],
  [-.73,-.29], [-.64,-.28], [-.70,-.43], [-.41,-.26], [-.51,-.54],
  [-.45,-.51], [-.50,-.72], [-.20,-.36], [-.20,-.59], [-.14,-.54], [-.11,-.73],
];

function paintLeaf(ctx, x, y, size, angle, color, veins) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);
  const fill = ctx.createLinearGradient(-.38, .42, .48, -.79);
  fill.addColorStop(0, "#54201e");
  fill.addColorStop(.34, color);
  fill.addColorStop(.8, color);
  fill.addColorStop(1, "#ffcf73");
  ctx.beginPath();
  mapleOutline.forEach(([u, v], index) => index ? ctx.lineTo(u, v) : ctx.moveTo(u, v));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (veins) {
    ctx.strokeStyle = "rgba(255,215,142,.48)";
    ctx.lineWidth = .013;
    ctx.beginPath();
    for (const [u, v] of [[0,-.95],[.48,-.67],[.74,-.37],[.71,.07],[-.47,-.68],[-.67,-.40],[-.70,.04]]) {
      ctx.moveTo(0, .235);
      ctx.quadraticCurveTo(u * .42, v * .52 + .10, u, v);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function canvasTexture(size, paint, tracked) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  paint(canvas.getContext("2d"));
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  tracked.add(texture);
  return texture;
}

function paintCanopies(ctx) {
  const random = rng(708233);
  for (let tile = 0; tile < 4; tile++) {
    const x = tile % 2 * 512 + 256, y = Math.floor(tile / 2) * 512 + 256;
    const lobes = [[-138,29,63],[-86,-41,78],[-13,32,90],[21,-55,83],[91,-14,79],[145,26,61],[64,72,60]];
    for (let layer = 0; layer < 3; layer++) {
      for (const [cx, cy, radius] of lobes) {
        for (let i = 0; i < 19; i++) {
          const angle = random() * turn, distance = Math.sqrt(random()) * radius;
          const px = cx + Math.cos(angle) * distance, py = cy + Math.sin(angle) * distance * .78;
          const roll = random(), shade = T.MathUtils.clamp(tile + (roll < .22 ? -1 : roll > .80 ? 1 : 0), 0, 3);
          const size = (12 + random() * 16) * (1.12 - layer * .16);
          paintLeaf(ctx, x + px, y + py - layer * 8, size, angle * 1.3,
            layer === 0 && roll < .37 ? "#842b23" : palette[shade], layer > 0 && size > 17);
        }
      }
    }
  }
}

function canopyCards(tracked) {
  return palette.map((_, tile) => {
    const card = new T.PlaneGeometry(1, 1);
    const uv = card.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, tile % 2 * .5 + .003 + uv.getX(i) * .494,
        (tile < 2 ? .5 : 0) + .003 + uv.getY(i) * .494);
    }
    tracked.add(card);
    return card;
  });
}

function woodTube(parent, material, points, radius, tip, segments, sides, random, tracked) {
  const curve = new T.CatmullRomCurve3(points);
  const geometry = new T.TubeGeometry(curve, segments, radius, sides, false);
  const pos = geometry.attributes.position, colors = [];
  const shade = new T.Color(), bark = new T.Color("#503027"), ridge = new T.Color("#98715a");
  const phase = random() * turn;
  for (let row = 0; row <= segments; row++) {
    const s = row / segments, center = curve.getPointAt(s);
    const taper = T.MathUtils.lerp(tip / radius, 1, (1 - s) ** 1.24);
    for (let side = 0; side <= sides; side++) {
      const i = row * (sides + 1) + side, angle = turn * side / sides;
      const grain = Math.sin(angle * 5 + .46 * Math.sin(s * 9 + phase)) * .52 +
        Math.cos(angle * 3 - s * 3 + phase) * .32;
      const scale = taper * (1 + grain * .13 + .18 * (1 - s) ** 15);
      pos.setXYZ(i, center.x + (pos.getX(i) - center.x) * scale,
        center.y + (pos.getY(i) - center.y) * scale, center.z + (pos.getZ(i) - center.z) * scale);
      shade.copy(bark).lerp(ridge, .18 + s * .27 + grain * .21);
      colors.push(shade.r, shade.g, shade.b);
    }
  }
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  tracked.add(geometry);
  const mesh = new T.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return curve;
}

function addFoliage(root, tip, sprays, tile, heading, cards, material, random, tracked) {
  const pivot = new T.Group();
  pivot.position.copy(tip);
  root.add(pivot);
  const count = sprays.length * 5;
  const foliage = new T.InstancedMesh(cards[tile], material, count);
  const pose = new T.Object3D(), tint = new T.Color();
  let index = 0;
  for (const point of sprays) {
    const span = 1.72 + random() * .72;
    for (let i = 0; i < 5; i++) {
      const orbit = heading + i * turn / 5;
      const reach = .16 + random() * .39;
      pose.position.copy(point).sub(tip);
      pose.position.x += Math.cos(orbit) * reach;
      pose.position.z += Math.sin(orbit) * reach;
      pose.position.y += (i - 2) * .15 + random() * .17;
      // Steep outer sprays fill the skirt and flatter upper sprays catch the sky.
      pose.rotation.set(-.35 - random() * 1.12, orbit, (random() - .5) * .61, "YXZ");
      pose.scale.set(span * (.81 + random() * .23), span * (.72 + random() * .18), 1);
      pose.updateMatrix();
      foliage.setMatrixAt(index, pose.matrix);
      foliage.setColorAt(index++, tint.setScalar(.77 + random() * .24));
    }
  }
  foliage.castShadow = foliage.receiveShadow = true;
  foliage.computeBoundingSphere();
  pivot.add(foliage);
  tracked.add(foliage);
  return { pivot, phase: random() * turn, amplitude: .018 };
}

function addMaple(parent, site, assets, random, tracked) {
  const { x, z, height, spread, heading, radius, color } = site;
  const root = new T.Group(), wood = new T.Group();
  root.name = site.name;
  root.position.set(x, walkHeight(x, z), z);
  root.add(wood);
  parent.add(root);
  const bend = (angle, reach, y) => new T.Vector3(Math.cos(angle) * reach, y, Math.sin(angle) * reach);
  const bole = woodTube(wood, assets.bark, [
    new T.Vector3(0, -.19, 0),
    bend(heading - 1.1, -.15, height * .23),
    bend(heading + .61, .48, height * .46),
    bend(heading - .26, .64, height * .70),
    bend(heading + .15, .92, height * .96),
  ], radius, .018, 34, 12, random, tracked);
  for (let i = 0; i < 4; i++) {
    const angle = heading + i * turn / 4 + random() * .52;
    const end = bend(angle, radius * (1.9 + random()), 0);
    end.y = walkHeight(x + end.x, z + end.z) - root.position.y - .09;
    woodTube(wood, assets.bark, [
      bend(angle, .08, .45), bend(angle, radius * 1.10, .09), end,
    ], radius * .41, .013, 8, 7, random, tracked);
  }
  const sprays = [], seeds = [];
  // The branch tiers alternate their reach and never form a uniform umbrella.
  const tiers = [[0,.43,.62,1],[-1.53,.49,.70,.85],[2.1,.56,.76,.88],
    [.94,.65,.82,.75],[-2.6,.73,.86,.65],[-.53,.83,.96,.48],[1.84,.89,1,.40]];
  for (let i = 0; i < tiers.length; i++) {
    const [offset, start, crown, length] = tiers[i];
    const angle = heading + offset + (random() - .5) * .25;
    const base = bole.getPointAt(start), reach = spread * length;
    const tip = base.clone().add(bend(angle, reach, 0));
    tip.y = height * crown;
    const shoulder = base.clone().lerp(tip, .37).add(bend(angle + 1.2, .31, .32));
    const elbow = base.clone().lerp(tip, .72).add(bend(angle - 1.4, .23, .18));
    const limb = woodTube(wood, assets.bark, [base, shoulder, elbow, tip],
      radius * (.51 - i * .044), .014, 18, 9, random, tracked);
    const pads = [tip];
    for (const side of [-1, 1]) {
      const forkBase = limb.getPointAt(.50 + .14 * random());
      const forkAngle = angle + side * (.56 + random() * .45);
      const forkTip = forkBase.clone().add(bend(forkAngle, reach * .58 + .24, .45 + random() * .47));
      const fork = woodTube(wood, assets.bark, [forkBase, forkBase.clone().lerp(forkTip, .48)
        .add(bend(forkAngle + side, .15, .18)), forkTip],
      radius * (.23 - i * .017), .008, 10, 7, random, tracked);
      const twigBase = fork.getPointAt(.71);
      const twigTip = twigBase.clone().add(bend(forkAngle + side * .78, .39, .27));
      woodTube(wood, assets.bark, [twigBase, twigBase.clone().lerp(twigTip, .55)
        .add(bend(forkAngle, .05, .08)), twigTip], .019, .005, 6, 6, random, tracked);
      pads.push(forkTip, twigTip);
    }
    const shade = Math.min(3, color + (i >= 4 ? 1 : 0));
    sprays.push(addFoliage(root, tip, pads, shade, angle, assets.cards, assets.canopy, random, tracked));
    for (const point of pads) seeds.push({ x: x + point.x, y: root.position.y + point.y, z: z + point.z, shade });
  }
  mergeRigidParts(wood, [...wood.children], tracked);
  for (const mesh of wood.children) tracked.add(mesh.geometry);
  return { sprays, seeds };
}

function addBamboo(parent, [x, z, height], assets, random, tracked) {
  const root = new T.Group(), pivot = new T.Group();
  root.name = "Creek and lake · Emerald bamboo";
  root.position.set(x, walkHeight(x, z), z);
  root.add(pivot);
  parent.add(root);
  const up = new T.Vector3(0, 1, 0), axis = new T.Vector3();
  function rod(geometry, material, base, end, radius) {
    const mesh = new T.Mesh(geometry, material);
    axis.subVectors(end, base);
    mesh.scale.set(radius, axis.length(), radius);
    mesh.position.copy(base).lerp(end, .5);
    mesh.quaternion.setFromUnitVectors(up, axis.normalize());
    mesh.castShadow = mesh.receiveShadow = true;
    pivot.add(mesh);
  }
  const positions = [], colors = [], indices = [];
  const leafTint = new T.Color();
  for (let stalk = 0; stalk < 9; stalk++) {
    const angle = stalk * 2.39996, r = .63 * Math.sqrt(stalk / 9);
    const bx = Math.cos(angle) * r, bz = Math.sin(angle) * r;
    const base = new T.Vector3(bx, walkHeight(x + bx, z + bz) - root.position.y - .11, bz);
    const top = base.clone().add(new T.Vector3((random() - .5) * .95,
      height * (.73 + random() * .29), (random() - .5) * .85));
    const radius = .031 + random() * .016;
    rod(assets.culmGeometry, assets.culm, base, top, radius);
    for (let joint = 1; joint <= 8; joint++) {
      const level = joint / 9, node = base.clone().lerp(top, level);
      rod(assets.nodeGeometry, assets.node, node.clone().lerp(base, .003),
        node.clone().lerp(top, .003), radius * (1.06 - .23 * level));
      if (joint < 4) continue;
      const direction = angle + joint * 1.94 + random() * .55;
      const reach = (.41 + random() * .39) * (1.19 - level * .45);
      const dx = Math.cos(direction), dz = Math.sin(direction);
      const sprayTip = node.clone().add(new T.Vector3(dx * reach, .21, dz * reach));
      rod(assets.culmGeometry, assets.culm, node, sprayTip, .008);
      for (let leaf = 0; leaf < 10; leaf++) {
        const footing = node.clone().lerp(sprayTip, .15 + leaf * .085);
        const az = direction + (leaf % 2 ? 1 : -1) * (.52 + random() * .68);
        const size = (.24 + random() * .20) * (1 - leaf * .034);
        const leafAxis = new T.Vector3(Math.cos(az), .16 - random() * .39, Math.sin(az));
        const cross = new T.Vector3(-leafAxis.z, 0, leafAxis.x).multiplyScalar(size * .15);
        const middle = footing.clone().addScaledVector(leafAxis, size * .42);
        const tip = footing.clone().addScaledVector(leafAxis, size);
        tip.y -= .11;
        const index = positions.length / 3;
        for (const p of [footing, middle.clone().add(cross), middle.clone().add(new T.Vector3(0, .024, 0)),
          middle.clone().sub(cross), tip]) positions.push(p.x, p.y, p.z);
        indices.push(index, index+1, index+2, index, index+2, index+3,
          index+1, index+4, index+2, index+2, index+4, index+3);
        leafTint.set(random() > .28 ? "#568d48" : "#93af5d");
        for (const value of [.68,.87,1.13,.75,1.06]) {
          colors.push(leafTint.r * value, leafTint.g * value, leafTint.b * value);
        }
      }
    }
  }
  mergeRigidParts(pivot, [...pivot.children], tracked);
  for (const child of pivot.children) if (child.isInstancedMesh) tracked.add(child);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  tracked.add(geometry);
  const leaves = new T.Mesh(geometry, assets.bambooLeaves);
  leaves.castShadow = leaves.receiveShadow = true;
  pivot.add(leaves);
  return { pivot, phase: random() * turn, amplitude: .024 };
}

function driftingLeaves(parent, groves, tracked) {
  const random = rng(91234);
  const map = canvasTexture(512, ctx => paintLeaf(ctx, 256, 297, 225, 0, "#eeeeee", true), tracked);
  const geometry = new T.PlaneGeometry(1, 1, 8, 8);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    pos.setZ(i, .53 * x ** 2 - .34 * y ** 2 + .24 * x * y);
  }
  geometry.computeVertexNormals();
  const material = new T.MeshStandardMaterial({
    map, alphaTest: .43, side: T.DoubleSide, roughness: .85,
    emissive: "#a04220", emissiveMap: map, emissiveIntensity: .094,
  });
  // Nearby bridge and lake canopies each receive their own share.
  const count = groves.length * 22;
  const mesh = new T.InstancedMesh(geometry, material, count);
  mesh.name = "Falling maple leaves";
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  parent.add(mesh);
  for (const resource of [geometry, material, mesh]) tracked.add(resource);
  const pose = new T.Object3D(), tint = new T.Color();
  function release(leaf, initial = false) {
    const seed = leaf.grove[Math.floor(random() * leaf.grove.length)];
    const floor = Math.max(waterLevel, walkHeight(seed.x, seed.z));
    leaf.seed = seed;
    leaf.duration = Math.max(2.4, (seed.y - floor) / (.31 + random() * .29));
    leaf.phase = random() * turn;
    leaf.size = .105 + random() * .105;
    leaf.speed = .94 + random() * 1.37;
    leaf.orbit = .21 + random() * .40;
    leaf.age = initial ? random() * leaf.duration : 0;
    leaf.drift = 0;
    leaf.floor = Math.max(waterLevel, walkHeight(seed.x, seed.z));
    mesh.setColorAt(leaf.index, tint.set(palette[seed.shade]).multiplyScalar(.89 + random() * .21));
    mesh.instanceColor.needsUpdate = true;
  }
  if (!count) return () => {};
  const leaves = Array.from({ length: count }, (_, index) => {
    const leaf = { index, grove: groves[Math.floor(index / 22)] };
    release(leaf, true);
    return leaf;
  });
  let accumDt = 0;
  let initialized = false;
  function animate(dt, wind) {
    accumDt += dt;
    if (initialized && dt > 0 && accumDt < 1 / 30) return;
    const stepDt = initialized ? accumDt : dt;
    accumDt = 0;
    initialized = true;
    for (const leaf of leaves) {
      leaf.age += stepDt;
      leaf.drift += stepDt * (.055 + wind * .11);
      if (leaf.age >= leaf.duration) release(leaf);
      const { seed, age, duration, drift, phase, orbit, speed, size, floor } = leaf;
      const f = age / duration, spin = age * speed + phase;
      const x = seed.x + drift + orbit * (Math.cos(spin) - Math.cos(phase));
      const z = seed.z + drift * .45 + orbit * (Math.sin(spin) - Math.sin(phase));
      const y = T.MathUtils.lerp(seed.y, floor + .09, f) + .13 * Math.sin(spin * 1.8) * Math.sin(Math.PI * f);
      const appear = T.MathUtils.smoothstep(age, 0, .48);
      const disappear = 1 - T.MathUtils.smoothstep(f, .88, 1);
      pose.position.set(x, y, z);
      pose.rotation.set(.64 + Math.sin(spin * 1.23) * 1.05, spin * .76, .45 * Math.cos(spin * 1.71), "YXZ");
      pose.scale.setScalar(Math.max(.001, size * appear * disappear));
      pose.updateMatrix();
      mesh.setMatrixAt(leaf.index, pose.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  animate(0, 0);
  return animate;
}

export function createGardenMaples(surfaces, tracked, reducedMotion) {
  const atlas = canvasTexture(1024, paintCanopies, tracked);
  // Keep a separate material so the sculpted bark's vertex colors don't affect the shared surface kit.
  const bark = surfaces.barkMaterial?.clone() ?? new T.MeshStandardMaterial();
  bark.color.setScalar(.83);
  bark.map = null;
  bark.vertexColors = true;
  bark.roughness = .92;
  const assets = {
    bark,
    canopy: new T.MeshStandardMaterial({
      map: atlas, alphaTest: .45, side: T.DoubleSide, roughness: .84,
      emissive: "#d67a3c", emissiveMap: atlas, emissiveIntensity: .12,
    }),
    cards: canopyCards(tracked),
    culm: new T.MeshStandardMaterial({ color: "#4a794b", roughness: .65 }),
    node: new T.MeshStandardMaterial({ color: "#87a465", roughness: .73 }),
    bambooLeaves: new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: .84 }),
    culmGeometry: new T.CylinderGeometry(.73, 1, 1, 8),
    nodeGeometry: new T.CylinderGeometry(1, 1, 1, 8),
  };
  for (const resource of Object.values(assets)) if (!Array.isArray(resource)) tracked.add(resource);
  for (const value of Object.values(bark)) if (value?.isTexture) tracked.add(value);

  return (bodyGroup, detailFxGroup, colliders, inRange) => {
    const sway = [], groves = [];
    maples.forEach((site, index) => {
      if (!inRange(site.z) || !hasClearFooting(site.x, site.z, site.radius)) return;
      const maple = addMaple(bodyGroup, site, assets, rng(32191 + 199 * index), tracked);
      sway.push(...maple.sprays);
      groves.push(maple.seeds);
      colliders.push([site.x, site.z, site.radius]);
    });
    bambooSites.forEach((site, index) => {
      if (inRange(site[1]) && hasClearFooting(site[0], site[1], .68)) {
        sway.push(addBamboo(bodyGroup, site, assets, rng(63209 + 317 * index), tracked));
      }
    });
    let animateLeaves, time = 0;
    return {
      mountDetails() { animateLeaves ??= driftingLeaves(detailFxGroup, groves, tracked); },
      update(dt, wind, atmosphereId) {
        const dusk = atmosphereId === "dusk" || atmosphereId === "sunset";
        assets.canopy.emissiveIntensity = dusk ? .29 : atmosphereId === "twilight" ? .21 : .12;
        const step = Math.min(dt, .08);
        if (reducedMotion.matches || step === 0) return;
        time += step;
        const breeze = Math.max(0, wind);
        for (const { pivot, phase, amplitude } of sway) {
          pivot.rotation.z = breeze * amplitude * Math.sin(time * 1.21 + phase);
          pivot.rotation.x = breeze * amplitude * .72 * Math.sin(time * .92 + phase * 1.61);
        }
        animateLeaves?.(step, breeze);
      },
    };
  };
}
