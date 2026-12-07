import * as T from "three";
import { flowerPatches } from "./ground-habitats.js";
import { bankDistance, clamp, ground, moonLakeZ, riverHalfWidth, riverX, rng, waterLevel as waterY } from "./terrain.js";
import { cloneModel, onModelsReady } from "./model-kit.js";

export { species } from "./field-species.js";

const tau = Math.PI * 2;
const observationThreshold = .72;
const ray = new T.Vector3();
const view = new T.Vector3();
const transform = new T.Object3D();
const visibleSamples = [.23, .45, .67, .86];

function turnToward(current, target, amount) {
  const difference = target - current;
  return current + Math.atan2(Math.sin(difference), Math.cos(difference)) * amount;
}

function ease(value) {
  return value * value * (3 - 2 * value);
}

function fishShape() {
  const vertices = [], colors = [], indices = [];
  const back = new T.Color("#384432");
  const flank = new T.Color("#d7ba79");
  const belly = new T.Color("#a9b9ab");
  function point(x, y, z, tint) {
    vertices.push(x, y, z);
    colors.push(tint.r, tint.g, tint.b);
    return vertices.length / 3 - 1;
  }
  const sections = [[-.27, .014, .019], [-.16, .032, .055], [-.02, .069, .088],
    [.15, .057, .071], [.234, .035, .042], [.267, .010, .012]];
  const sides = 8;
  for (const [j, [length, width, height]] of sections.entries()) {
    for (let i = 0; i < sides; i++) {
      const a = i * tau / sides;
      const upper = Math.sin(a);
      const tint = flank.clone().lerp(upper > 0 ? back : belly, Math.abs(upper) * .86);
      point(Math.cos(a) * width, upper * height, length, tint);
      if (j) {
        const edge = i + (j - 1) * sides;
        const next = (i + 1) % sides + (j - 1) * sides;
        indices.push(edge, next, edge + sides, next, next + sides, edge + sides);
      }
    }
  }
  const fin = new T.Color("#a47a42");
  function triangle(...points) {
    indices.push(...points.map((p) => point(...p, fin)));
  }
  triangle([0, 0, -.23], [0, .103, -.423], [0, .004, -.367]);
  triangle([0, 0, -.23], [0, .004, -.367], [0, -.09, -.413]);
  triangle([0, .065, -.12], [0, .138, -.10], [0, .074, .066]);
  for (const side of [-1, 1]) {
    triangle([side * .036, -.022, .085], [side * .13, -.053, -.076], [side * .027, -.036, -.03]);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createFish(scene, mobile, loadModels, lake) {
  const time = { value: 0 };
  const material = new T.MeshLambertMaterial({
    vertexColors: true, side: T.DoubleSide, emissive: "#544220", emissiveIntensity: .19,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.swimTime = time;
    shader.vertexShader = "uniform float swimTime;\n" + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", [
      "#include <begin_vertex>",
      "float tail = clamp((0.08 - position.z) * 2.2, 0.0, 1.0);",
      "transformed.x += sin(position.z * 8.5 + swimTime * 10.2 + instanceMatrix[3].z * 0.9) * tail * tail * 0.13;",
    ].join("\n"));
  };
  const random = rng(75239);
  const shoals = lake ? [[moonLakeZ-4,-1], [moonLakeZ+5,1]] : [[18.4, -1], [25.2, -1], [7.1, 1], [-15.5, -1], [-29, 1]];
  const members = shoals.flatMap(([z, side]) => Array.from({ length: mobile ? 5 : 8 }, (_, index) => {
    const member = {
      z, side, lag: random() * .22, phase: index * .43 + random() * .25,
      width: .65 + random() * 1.45, drift: (random() - .5) * 2.45,
      size: .44 + random() * .58, startledAt: -100, dart: 0, dive: 0,
      dartAtStart: 0, diveAtStart: 0, dartOffset: 0, diveOffset: 0,
      position: new T.Vector3(), ready: false, heading: 0,
    };
    return member;
  }));
  const mesh = new T.InstancedMesh(fishShape(), material, members.length);
  mesh.name = "valley-fish";
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  members.forEach((_, i) => mesh.setColorAt(i, new T.Color().setHSL(
    .10 + random() * .09, .19 + random() * .24, .59 + random() * .34,
  )));
  scene.add(mesh);
  if (!mobile) loadModels(({ geo }) => {
    if (!mesh.parent) return;
    mesh.geometry.dispose();
    mesh.geometry = geo.fishChubSwim.clone();
  });
  let fishAccum = Infinity;
  return {
    members,
    update(now, motion, dt, listener, attraction) {
      time.value = now * motion;
      fishAccum += dt;
      if (fishAccum < 1 / 30 && dt > 0) return;
      const stepDt = Math.min(0.1, fishAccum);
      fishAccum = 0;
      members.forEach((fish, index) => {
        const phase = (now * .46 * motion + fish.z) + fish.phase * .32;
        const elapsed = Math.max(0, now - fish.startledAt - fish.lag);
        const escape = (1 - Math.exp(-elapsed * 9)) * Math.exp(-elapsed * .51) * motion;
        const carry = Math.exp(-elapsed * 5);
        fish.dartOffset = escape * fish.dart + carry * fish.dartAtStart;
        fish.diveOffset = escape * fish.dive + carry * fish.diveAtStart;
        let z = fish.z + Math.sin(phase) * 1.9 + fish.drift + fish.dartOffset;
        const dz = listener.z - z;
        const near = Math.hypot(listener.x - riverX(z), dz);
        z += Math.sign(dz) * Math.min(1.25, Math.max(0, Math.abs(dz) - 1.7)) * attraction * clamp((12 - near) / 6, 0, 1);
        const margin = 1.20 + fish.width * .52 + .56 * Math.sin(phase * 1.2 + fish.phase) + fish.diveOffset;
        const x = riverX(z) + fish.side * Math.max(.22, riverHalfWidth(z) - margin);
        const y = clamp(waterY - .075 - fish.width * .066 - fish.diveOffset * .095,
          Math.min(waterY - .086, ground(x, z) + .085), waterY - .074);
        const movedX = x - fish.position.x;
        const movedZ = z - fish.position.z;
        if (fish.ready && Math.hypot(movedX, movedZ) > .0001) {
          const heading = Math.atan2(movedX, movedZ);
          fish.heading = turnToward(fish.heading, heading, 1 - Math.exp(-stepDt * 11));
        }
        fish.ready = true;
        fish.position.set(x, y, z);
        transform.position.copy(fish.position);
        transform.rotation.set(0, fish.heading, 0);
        transform.scale.setScalar(fish.size);
        transform.updateMatrix();
        mesh.setMatrixAt(index, transform.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
    disturb(x, z, now, radius, strength) {
      for (const fish of members) {
        if (!fish.ready) continue;
        const distance = Math.hypot(fish.position.x - x, fish.position.z - z);
        if (distance > radius || now - fish.startledAt < 1.3) continue;
        const response = strength * (1 - .43 * distance / radius);
        fish.startledAt = now;
        fish.dartAtStart = fish.dartOffset;
        fish.diveAtStart = fish.diveOffset;
        fish.dart = (fish.position.z < z ? -1 : 1) * 3.35 * response;
        fish.dive = 2.85 * response;
      }
    },
  };
}

function createHerons(scene, loadModels, lake) {
  const shape = new T.SphereGeometry(1, 13, 9);
  const throat = new T.TubeGeometry(new T.CatmullRomCurve3([
    new T.Vector3(0, -.09, -.04), new T.Vector3(0, .08, -.065),
    new T.Vector3(0, .22, -.019), new T.Vector3(0, .35, .079),
    new T.Vector3(0, .46, .087),
  ]), 15, .049, 8, false);
  const joint = new T.CylinderGeometry(.58, 1, 1, 7);
  const bill = new T.ConeGeometry(1, 1, 7);
  const plumage = new T.MeshStandardMaterial({ color: "#e8dfc8", roughness: .91 });
  const tip = new T.MeshStandardMaterial({ color: "#b2ae98", roughness: .92 });
  const leg = new T.MeshLambertMaterial({ color: "#574a33" });
  const gold = new T.MeshLambertMaterial({ color: "#bb8c41" });
  const eye = new T.MeshBasicMaterial({ color: "#231f1c" });
  const wingGeometry = new T.BufferGeometry();
  wingGeometry.setAttribute("position", new T.Float32BufferAttribute([
    0, 0, .12, .22, .10, .23, .49, .077, .18, .79, -.07, -.018,
    .70, -.08, -.166, .53, -.07, -.28, .28, -.027, -.35, 0, 0, -.16,
    .34, .074, -.058,
  ], 3));
  wingGeometry.setIndex([0, 1, 8, 1, 2, 8, 2, 3, 8, 3, 4, 8, 4, 5, 8,
    5, 6, 8, 6, 7, 8, 7, 0, 8]);
  wingGeometry.computeVertexNormals();
  const wingMaterial = new T.MeshStandardMaterial({ color: "#f3e6cb", side: T.DoubleSide, roughness: .87 });

  function part(parent, geometry, material, x, y, z, sx, sy, sz) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    parent.add(mesh);
    return mesh;
  }
  const perches = lake ? [[moonLakeZ-7,moonLakeZ+4,1]] : [[14.0, 9.9, -1], [19.6, 25.1, 1], [-16.3, -21.3, 1]];
  const herons = perches.map(([z, otherZ, side], index) => {
    const root = new T.Group();
    root.name = "valley-heron";
    const body = new T.Group();
    root.add(body);
    part(body, shape, plumage, 0, .52, 0, .145, .16, .30).rotation.x = .10;
    part(body, shape, tip, 0, .49, -.22, .085, .055, .23).rotation.x = -.15;
    const neck = new T.Group();
    neck.position.set(0, .60, .17);
    body.add(neck);
    part(neck, throat, plumage, 0, 0, 0, 1, 1, 1);
    part(neck, shape, plumage, 0, .464, .087, .069, .069, .10);
    part(neck, bill, gold, 0, .450, .241, .021, .214, .019).rotation.x = Math.PI / 2;
    for (const sign of [-1, 1]) {
      part(neck, shape, eye, sign * .057, .483, .126, .012, .012, .012);
    }
    const wings = [], folded = [], legs = [];
    for (const sign of [-1, 1]) {
      folded.push(part(body, shape, tip, .105 * sign, .598, -.057, .053, .093, .222));
      const wing = part(body, wingGeometry, wingMaterial, .093 * sign, .61, .10, sign, 1, 1);
      wing.visible = false;
      wings.push(wing);
      const lower = new T.Group();
      lower.position.set(sign * .067, .437, -.013 + sign * .028);
      part(lower, joint, leg, 0, -.108, -.022, .018, .26, .016).rotation.x = .17;
      part(lower, joint, leg, 0, -.31, .002, .013, .233, .013).rotation.x = -.27;
      part(lower, shape, leg, 0, -.423, .046, .025, .014, .055);
      body.add(lower);
      legs.push(lower);
    }
    scene.add(root);
    const x = shorePerch(z, side);
    const y = Math.max(waterY - .024, ground(x, z));
    root.position.set(x, y, z);
    return { root, body, neck, wings, folded, legs, side, homeZ: z, perches: [z, otherZ], phase: index * 2,
      launchedAt: -100, alertedAt: -100, pecking: false, landingZ: z, wadeTime: 0, wadeAmount: 0,
      heading: side < 0 ? .85 : -1.30, center: new T.Vector3(x, y + .73, z), launch: new T.Vector3(),
    };
  });
  loadModels(({ scenes }) => {
    for (const bird of herons) {
      if (!bird.root.parent) continue;
      const model = cloneModel(scenes.heron);
      const modelBody = model.getObjectByName("Body");
      const neck = model.getObjectByName("Neck");
      const wingL = model.getObjectByName("WingL");
      const wingR = model.getObjectByName("WingR");
      const foldedL = model.getObjectByName("FoldedL");
      const foldedR = model.getObjectByName("FoldedR");
      const legL = model.getObjectByName("LegL");
      const legR = model.getObjectByName("LegR");
      if (!modelBody || !neck || !wingL || !wingR || !foldedL || !foldedR || !legL || !legR) continue;
      bird.body.clear();
      while (modelBody.children.length) bird.body.add(modelBody.children[0]);
      wingL.visible = wingR.visible = false;
      bird.neck = neck;
      bird.wings = [wingL, wingR];
      bird.folded = [foldedL, foldedR];
      bird.legs = [legL, legR];
    }
  });
  return herons;
}

function shorePerch(z, side) {
  return riverX(z) + side * (riverHalfWidth(z) - .46);
}

const flightDuration = 3.6;
function startHeronFlight(bird, time, onFlight) {
  bird.launch.copy(bird.root.position);
  bird.launchedAt = time;
  bird.landingZ = bird.perches.find((z) => z !== bird.homeZ);
  onFlight?.(bird.launch.x, bird.launch.z, .8);
}

function updateHeron(bird, time, dt, camera, speed, reduced, pulse, onFlight) {
  const sinceLaunch = time - bird.launchedAt;
  const flying = sinceLaunch < flightDuration;
  if (!flying && bird.landingZ !== bird.homeZ) {
    bird.homeZ = bird.landingZ;
    bird.wadeTime = 0;
    bird.wadeAmount = 0;
    bird.alertedAt = time;
  }
  const distance = Math.hypot(bird.root.position.x - camera.position.x, bird.root.position.z - camera.position.z);
  const fast = speed > 2.6;
  if (!flying && (distance < 2 || speed > .65 && distance < (fast ? 9 : 5.6))) bird.alertedAt = time;
  const calm = time - bird.alertedAt > 1.35;
  bird.wadeAmount = T.MathUtils.damp(bird.wadeAmount, calm ? 1 : 0, 3.4, dt);
  bird.wadeTime += dt * bird.wadeAmount * (reduced ? .43 : 1);
  const phase = bird.wadeTime * .80 + bird.phase;
  const stride = bird.wadeTime * 3;
  const progress = flying ? clamp(sinceLaunch / flightDuration, 0, 1) : 0;
  const travel = ease(progress);
  const reach = Math.sin(Math.PI * progress);
  const wadingZ = bird.homeZ + Math.sin(bird.wadeTime * .38) * .73;
  const z = flying ? T.MathUtils.lerp(bird.launch.z, bird.landingZ, travel) : wadingZ;
  const perchX = shorePerch(z, bird.side);
  const perchY = Math.max(waterY - .024, ground(perchX, z));
  const x = flying ? T.MathUtils.lerp(bird.launch.x, shorePerch(bird.landingZ, bird.side), travel)
    - bird.side * reach * 2.75 : perchX;
  const y = flying ? T.MathUtils.lerp(bird.launch.y, perchY, travel) + reach ** .76 * 2.16 : perchY;
  const dx = x - bird.root.position.x, dz = z - bird.root.position.z;
  if (flying && Math.hypot(dx, dz) > .001) {
    bird.heading = turnToward(bird.heading, Math.atan2(dx, dz), 1 - Math.exp(-dt * 9));
  } else if (!flying) {
    const toward = calm ? (bird.side < 0 ? .95 : -1.18) + Math.sin(phase) * .27
      : Math.atan2(camera.position.x - x, camera.position.z - z);
    bird.heading = turnToward(bird.heading, toward, 1 - Math.exp(-dt * 3.2));
  }
  bird.root.position.set(x, y, z);
  bird.center.set(x, y + .73, z);
  bird.root.visible = distance < 91;
  if (!flying && !reduced && distance < (fast ? 6.6 : 2.4) && speed > .65 && sinceLaunch > 6.2) {
    startHeronFlight(bird, time, onFlight);
  }
  bird.root.rotation.y = bird.heading;
  const dip = flying || !calm ? 0 : Math.max(0, Math.sin(phase)) ** 13 * bird.wadeAmount;
  bird.neck.position.y = .60 - dip * .13;
  bird.neck.rotation.set(flying ? .57 : (calm ? .16 : -.09) + dip * (reduced ? .30 : 1.72),
    calm ? Math.sin(phase) * .15 : 0, 0);
  bird.body.rotation.x = flying ? -.16 + reach * .24 : dip * .23;
  if (dip > .95 && !bird.pecking && !reduced && distance < 18) {
    pulse(x + Math.sin(bird.heading) * .36, z + Math.cos(bird.heading) * .36, .095);
  }
  bird.pecking = dip > .95;
  for (const [index, wing] of bird.wings.entries()) {
    const sign = index ? 1 : -1;
    wing.visible = flying;
    bird.folded[index].visible = !flying;
    wing.rotation.z = sign * (.13 + Math.sin(sinceLaunch * 15.8) * .64);
    wing.rotation.y = sign * Math.cos(sinceLaunch * 15.8) * .14;
    const step = Math.sin(stride + index * Math.PI) * bird.wadeAmount;
    bird.legs[index].position.y = .437 + (flying ? 0 : Math.max(0, step) * .04);
    bird.legs[index].rotation.x = flying ? .32 + reach * .81 : step * .19;
  }
}

function createDragonflies(scene, mobile, loadModels) {
  const random = rng(90251);
  const stems = new T.SphereGeometry(1, 9, 6);
  const wings = new T.SphereGeometry(1, 8, 5);
  const shell = new T.MeshStandardMaterial({
    color: "#477f72", emissive: "#184d46", emissiveIntensity: .48, metalness: .16, roughness: .56,
  });
  const wing = new T.MeshBasicMaterial({ color: "#e5d6b5", transparent: true, opacity: .68, depthWrite: false });
  const groups = [[-37.7, 25.5, 2.35, 1.00], [-21.4, 23.8, 2.60, 1.26],
    [7.2, 22.3, 2.8, .86], [4.0, 12.0, 2.0, .86], [-17.1, -42, 2.0, 1.22]];
  const list = groups.flatMap(([x, z, radius, height], group) =>
    Array.from({ length: group < 2 || mobile ? 2 : 3 }, () => {
      const root = new T.Group();
      root.name = "valley-dragonfly";
      const body = new T.Mesh(stems, shell);
      body.scale.set(.021, .017, .127);
      const head = new T.Mesh(stems, shell);
      head.position.z = .087;
      head.scale.set(.030, .022, .027);
      root.add(body, head);
      const blades = [];
      for (const side of [-1, 1]) {
        for (let row = 0; row < 2; row++) {
          const pivot = new T.Group();
          pivot.position.set(side * .013, .005, .065 - row * .06);
          const membrane = new T.Mesh(wings, wing);
          membrane.position.x = side * .086;
          membrane.scale.set(.106 - row * .009, .003, .025 + row * .004);
          membrane.rotation.y = side * (.16 + row * .31);
          pivot.add(membrane);
          blades.push([pivot, side, row]);
          root.add(pivot);
        }
      }
      root.scale.setScalar(.77 + random() * .35);
      scene.add(root);
      root.position.set(x, Math.max(waterY, ground(x, z)) + height, z);
      return { root, blades, x, z, radius, height, phase: random() * tau,
        speed: .71 + random() * .42, startledAt: -100, retreatX: 0, retreatZ: 0 };
    }));
  loadModels(({ scenes }) => {
    for (const insect of list) {
      if (!insect.root.parent) continue;
      const model = cloneModel(scenes.dragonfly);
      const fl = model.getObjectByName("WingFL");
      const fr = model.getObjectByName("WingFR");
      const bl = model.getObjectByName("WingBL");
      const br = model.getObjectByName("WingBR");
      if (!fl || !fr || !bl || !br) continue;
      insect.root.clear();
      while (model.children.length) insect.root.add(model.children[0]);
      insect.blades = [[fl, -1, 0], [fr, 1, 0], [bl, -1, 1], [br, 1, 1]];
    }
  });
  return list;
}

function startleInsect(insect, x, z, time, radius, retreat, cooldown) {
  const dx = insect.root.position.x - x, dz = insect.root.position.z - z;
  const distance = Math.hypot(dx, dz);
  if (distance >= radius || time - insect.startledAt < cooldown) return;
  const direction = distance > .04 ? Math.atan2(dx, dz) : insect.phase;
  insect.startledAt = time;
  insect.retreatX = Math.sin(direction) * retreat;
  insect.retreatZ = Math.cos(direction) * retreat;
}

function updateDragonfly(insect, time, dt, camera, speed, motion) {
  const { root, x, z } = insect;
  root.visible = Math.hypot(x - camera.position.x, z - camera.position.z) < 27;
  if (!root.visible) return;
  if (speed > .70) {
    startleInsect(insect, camera.position.x, camera.position.z, time, speed > 2.6 ? 2.25 : .98, 1.65, 2.7);
  }
  const phase = time * insect.speed * motion + insect.phase;
  const patrol = phase + Math.sin(phase) * .91;
  const elapsed = Math.max(0, time - insect.startledAt);
  const dodge = (1 - Math.exp(-elapsed * 12)) * Math.exp(-elapsed * .93) * motion;
  const ax = x + Math.sin(patrol) * insect.radius + insect.retreatX * dodge;
  const az = z + Math.cos(patrol * 1.29) * insect.radius * .63 + insect.retreatZ * dodge;
  const dx = ax - root.position.x, dz = az - root.position.z;
  if (Math.hypot(dx, dz) > .0002) {
    root.rotation.y = turnToward(root.rotation.y, Math.atan2(dx, dz), 1 - Math.exp(-dt * 9));
  }
  root.position.set(ax, Math.max(waterY, ground(ax, az)) + insect.height
    + Math.sin(patrol * 2.1) * .17 + Math.cos(patrol * 3.4) * .12 + dodge * .47, az);
  root.rotation.x = dodge * -.25;
  for (const [wing, side, row] of insect.blades) {
    wing.rotation.z = side * (motion < 1 ? .16 : Math.sin(time * 51 + insect.phase + row * .63) * .71);
  }
}

function butterflyWing() {
  const outline = [[0, .065], [.078, .155], [.157, .125], [.177, .072], [.146, .018],
    [.129, -.018], [.144, -.064], [.113, -.105], [.056, -.108], [0, -.055]];
  const amber = new T.Color("#e09b51"), gold = new T.Color("#ffe1a2");
  const margin = new T.Color("#644031");
  const positions = [.071, .014, .023], colors = [...gold.toArray()], indices = [];
  outline.forEach(([x, z], index) => {
    positions.push(x * .81, Math.sin(index * .6) * .004 + .011, z * .81);
    colors.push(...amber.clone().lerp(gold, index % 3 === 0 ? .55 : .14).toArray());
  });
  outline.forEach(([x, z], index) => {
    positions.push(x, .004, z);
    colors.push(...margin.toArray());
    const inner = 1 + index, next = 1 + (index + 1) % outline.length;
    const edge = inner + outline.length, nextEdge = next + outline.length;
    indices.push(0, inner, next, inner, edge, nextEdge, inner, nextEdge, next);
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createButterflies(scene, mobile, loadModels) {
  const random = rng(68143);
  const panel = butterflyWing();
  const bodyShape = new T.SphereGeometry(1, 8, 5);
  const thorax = new T.MeshLambertMaterial({ color: "#4c372c" });
  const warm = new T.MeshLambertMaterial({
    vertexColors: true, side: T.DoubleSide, emissive: "#9f612c", emissiveIntensity: .23,
  });
  const pale = warm.clone();
  pale.color.setRGB(1.0, 1.21, 1.49);
  const list = flowerPatches.flatMap(({ x, z }) => Array.from({ length: mobile ? 2 : 3 }, (_, index) => {
    const root = new T.Group();
    root.name = "valley-butterfly";
    const body = new T.Mesh(bodyShape, thorax);
    body.scale.set(.013, .017, .085);
    root.add(body);
    const wings = [-1, 1].map((side) => {
      const wing = new T.Mesh(panel, index % 2 ? pale : warm);
      wing.scale.x = side;
      root.add(wing);
      return [wing, side];
    });
    const angle = random() * tau;
    const radius = index === 0 ? 0 : .82 + random() * .6;
    root.position.set(x, ground(x, z) + .56, z);
    root.scale.setScalar(.76 + random() * .38);
    scene.add(root);
    return { root, wings, variant: index % 2, x, z, phase: random() * tau, period: 6.8 + random() * 3.2,
      flowerX: x + Math.cos(angle) * radius, flowerZ: z + Math.sin(angle) * radius,
      startledAt: -100, retreatX: 0, retreatZ: 0 };
  }));
  loadModels(({ scenes }) => {
    for (const insect of list) {
      if (!insect.root.parent) continue;
      const model = cloneModel(scenes.butterfly);
      const wl = model.getObjectByName("WingL");
      const wr = model.getObjectByName("WingR");
      if (!wl || !wr) continue;
      if (insect.variant) {
        for (const w of [wl, wr]) {
          if (w.material) {
            w.material.color.setRGB(0.86, 1.08, 1.35);
            w.material.emissive?.setHex(0x4b6a94);
          }
        }
      }
      insect.root.clear();
      while (model.children.length) insect.root.add(model.children[0]);
      insect.wings = [[wl, -1], [wr, 1]];
    }
  });
  return list;
}

function updateButterfly(insect, time, dt, camera, speed, motion, attraction) {
  const { root, x, z, phase, period, flowerX, flowerZ } = insect;
  root.visible = Math.hypot(x - camera.position.x, z - camera.position.z) < 17;
  if (!root.visible) return;
  if (speed > .72) {
    startleInsect(insect, camera.position.x, camera.position.z, time, speed > 2.6 ? 3.3 : 1.3, 2.45, 5.2);
  }
  const cycle = (time * motion / period + phase / tau) % 1;
  const flight = clamp((cycle - .27) / .73, 0, 1);
  const travel = ease(flight) * tau;
  const arc = Math.sin(flight * Math.PI);
  const elapsed = Math.max(0, time - insect.startledAt);
  const retreat = (1 - Math.exp(-elapsed * 6)) * (1 - ease(clamp((elapsed - 1.0) / 3.8, 0, 1))) * motion;
  let ax = flowerX + Math.cos(travel + phase) * arc * 1.62 + insect.retreatX * retreat;
  let az = flowerZ + Math.sin(travel + phase) * arc * 1.42 + insect.retreatZ * retreat;
  const distance = Math.hypot(camera.position.x - ax, camera.position.z - az);
  const drift = attraction * clamp((12 - distance) / 7, 0, 1) * clamp((distance - 2) / Math.max(distance, 1), 0, .18);
  ax += (camera.position.x - ax) * drift;
  az += (camera.position.z - az) * drift;
  const y = ground(ax, az) + .55 + arc * (.72 + Math.sin(travel * 3 + phase) * .25) + retreat * .34;
  const dx = ax - root.position.x, dz = az - root.position.z;
  if (Math.hypot(dx, dz) > .001) {
    root.rotation.y = turnToward(root.rotation.y, Math.atan2(dx, dz), 1 - Math.exp(-dt * 6));
  }
  root.position.set(ax, y, az);
  const flap = motion < 1 ? .37 : .46 + Math.sin(time * 26 + phase) * .83;
  for (const [wing, side] of insect.wings) {
    wing.rotation.z = side * T.MathUtils.lerp(.94 + Math.sin(time * 2 + phase) * .14, flap, clamp(arc * 3 + retreat * 3, 0, 1));
  }
}

export function addEcology(scene, mobile, pulse, onFlight, loadModels = onModelsReady, lake = false) {
  const fish = createFish(scene, mobile, loadModels, lake);
  const birds = createHerons(scene, loadModels, lake);
  const dragonflies = lake ? [] : createDragonflies(scene, mobile, loadModels);
  const butterflies = lake ? [] : createButterflies(scene, mobile, loadModels);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let now = 0, nextPulse = 3.2, lastShoreStep = -100, observing = "", dwell = 0;
  const candidates = [
    { id: "fish", range: 10.5, positions: fish.members.map((fish) => fish.position) },
    { id: "heron", range: 22, positions: birds.map((bird) => bird.center) },
    { id: "dragonfly", range: 7.2, positions: dragonflies.map((insect) => insect.root.position) },
    { id: "butterfly", range: 7.0, positions: butterflies.map((insect) => insect.root.position) },
  ];
  return {
    update(time, camera, speed, attraction) {
      const dt = clamp(time - now, 0, .1);
      now = time;
      const reduced = reduce.matches;
      const motion = reduced ? (lake ? 0 : .35) : 1;
      fish.update(time, motion, dt, camera.position, attraction);
      if (dt > 0 && speed > 2.6 && time - lastShoreStep > .42) {
        const { x, z } = camera.position;
        if (bankDistance(x, z) < 3.3) {
          fish.disturb(x, z, time, 4.4, .62);
          lastShoreStep = time;
        }
      }
      for (const bird of birds) updateHeron(bird, time, dt, camera, speed, reduced, pulse, onFlight);
      for (const insect of dragonflies) updateDragonfly(insect, time, dt, camera, speed, motion);
      for (const insect of butterflies) updateButterfly(insect, time, dt, camera, speed, motion, attraction);
      if (!reduced && now >= nextPulse) {
        const swimmer = fish.members.find((member) => member.position.distanceTo(camera.position) < 12
          && now - member.startledAt > 3 && bankDistance(member.position.x, member.position.z) < -.72);
        if (swimmer) pulse(swimmer.position.x, swimmer.position.z, .13);
        nextPulse = now + (swimmer ? 6.7 : 1.7);
      }
    },
    disturb(x, z) {
      fish.disturb(x, z, now, 5.5, 1);
      for (const bird of birds) {
        if (Math.hypot(bird.root.position.x - x, bird.root.position.z - z) > 3.2) continue;
        bird.alertedAt = now;
        if (!reduce.matches && now - bird.launchedAt > 6.2) startHeronFlight(bird, now, onFlight);
      }
      for (const insect of dragonflies) startleInsect(insect, x, z, now, 2.3, 1.54, 2.7);
    },
    clearObservation() {
      observing = "";
      dwell = 0;
    },
    getObservationState() {
      return { id: observing, progress: clamp(dwell / observationThreshold, 0, 1) };
    },
    observe(camera, seen, dt) {
      if (dt <= 0) return null;
      camera.getWorldDirection(view);
      let best = "", score = -.9;
      for (const { id, range, positions } of candidates) {
        if (seen.has(id)) continue;
        for (const target of positions) {
          ray.subVectors(target, camera.position);
          const distance = ray.length();
          if (distance < .25 || distance > range) continue;
          const alignment = view.dot(ray) / distance;
          const priority = alignment - .032 * distance / range;
          if (alignment < .944 || priority <= score) continue;
          let clear = true;
          for (const ratio of visibleSamples) {
            const x = camera.position.x + ray.x * ratio, z = camera.position.z + ray.z * ratio;
            if (ground(x, z) > camera.position.y + ray.y * ratio + .10) {
              clear = false;
              break;
            }
          }
          if (clear) {
            score = priority;
            best = id;
          }
        }
      }
      dwell = best && best === observing ? dwell + dt : 0;
      observing = best;
      return dwell >= observationThreshold ? best : null;
    },
  };
}
