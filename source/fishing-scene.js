import { freezeLocalTransform, mergeRigidParts } from "./static-meshes.js";
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { fishingDeck as deck, fishingSpot as spot } from "./terrain.js";
import { fishingTimes } from "./fishing.js";
import { cloneModel, onModelsReady } from "./model-kit.js";

const profiles = {
  "topmouth-gudgeon": { length: .46, depth: .115, color: 0xaac2b5, accent: 0x34483b, turn: "flick", distance: 1.06 },
  "crucian-carp": { length: .63, depth: .26, color: 0xc7ab67, accent: 0x6f5d3d, turn: "roll", distance: 1.36 },
};
const common = { length: .57, depth: .17, color: 0xaab6ab, accent: 0x3c5855, turn: "drift", distance: 1.20 };

function speckle(base, noise) {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const value = (Math.imul(i + 91, 1597334677) >>> 9) % 31 - 15;
    const pit = (i * 73 + (i >> 6) * 13) % 67 < 5 ? -35 : 0;
    for (let c = 0; c < 3; c++) data[i * 4 + c] = base[c] + value * noise + pit;
    data[i * 4 + 3] = 255;
  }
  const texture = new T.DataTexture(data, size, size);
  texture.colorSpace = T.SRGBColorSpace;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function fishModel(profile) {
  const group = new T.Group();
  const skin = new T.MeshStandardMaterial({
    color: profile.color, emissive: profile.color, emissiveIntensity: .26, roughness: .34, metalness: .17,
  });
  const fins = new T.MeshStandardMaterial({ color: profile.accent, emissive: profile.color,
    emissiveIntensity: .22, side: T.DoubleSide, roughness: .59 });
  const eye = new T.MeshBasicMaterial({ color: 0x122323 });
  const { length, depth } = profile;
  const body = new T.Mesh(new T.SphereGeometry(1, 24, 14), skin);
  body.scale.set(length * .5, depth * .5, depth * .29 + .034);
  group.add(body);
  for (const side of [-1, 1]) {
    const iris = new T.Mesh(new T.SphereGeometry(.016, 10, 6), eye);
    iris.position.set(length * .30, depth * .12, side * (depth * .24 + .02));
    group.add(iris);
    const gill = new T.Mesh(new T.SphereGeometry(1, 10, 6), fins);
    gill.scale.set(.009, depth * .24, .004);
    gill.rotation.z = -.24;
    gill.position.set(length * .14, -.008, side * (depth * .28 + .03));
    group.add(gill);
    if (profile.turn === "flick") {
      const stripe = new T.Mesh(new T.SphereGeometry(1, 14, 6), fins);
      stripe.scale.set(length * .31, .006, .003);
      stripe.position.set(-.014, -.005, side * (depth * .29 + .032));
      group.add(stripe);
    }
  }
  const fin = (vertices, parent) => {
    const shape = new T.BufferGeometry();
    shape.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    shape.computeVertexNormals();
    parent.add(new T.Mesh(shape, fins));
  };
  fin([-.14, depth * .34, 0, -.07, depth * .73, 0, .12, depth * .39, 0], group);
  const tail = new T.Group();
  tail.position.x = -length * .42;
  fin([.02, 0, 0, -.145, .09, 0, -.105, 0, 0, .02, 0, 0, -.105, 0, 0, -.145, -.088, 0], tail);
  group.add(tail);
  return { group, tail, profile };
}

export function addFishing(scene, wood, camera, bark = wood, loadModels = onModelsReady, tracked, colliders) {
  const group = new T.Group();
  freezeLocalTransform(group);
  scene.add(group);

  // Build beveled deck planks, stringers, bracing pilings, north rail, bollard, and rod fork.
  const deckParts = [];
  const timberParts = [];
  const rawBox = new RoundedBoxGeometry(1, 1, 1, 2, 0.08);
  const unitBox = rawBox.index ? rawBox.toNonIndexed() : rawBox;
  if (unitBox !== rawBox) rawBox.dispose();
  const rawPost = new T.CylinderGeometry(0.84, 1.0, 1, 8);
  const unitPost = rawPost.index ? rawPost.toNonIndexed() : rawPost;
  if (unitPost !== rawPost) rawPost.dispose();
  const m = new T.Matrix4();
  const q = new T.Quaternion();
  const s = new T.Vector3();
  const p = new T.Vector3();
  const up = new T.Vector3(0, 1, 0);

  function addBox(target, x, y, z, w, h, d, ry = 0, uvShift = 0) {
    const g = unitBox.clone();
    const uv = g.attributes.uv;
    if (uvShift) {
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + uvShift, uv.getY(i) + uvShift * 0.43);
    }
    p.set(x, y, z);
    q.setFromAxisAngle(up, ry);
    s.set(w, h, d);
    m.compose(p, q, s);
    g.applyMatrix4(m);
    target.push(g);
  }

  function addStrut(target, ax, ay, az, bx, by, bz, r) {
    const dir = new T.Vector3(bx - ax, by - ay, bz - az);
    const len = dir.length();
    if (len < 0.01) return;
    const g = unitPost.clone();
    p.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
    q.setFromUnitVectors(up, dir.normalize());
    s.set(r, len, r);
    m.compose(p, q, s);
    g.applyMatrix4(m);
    target.push(g);
  }

  for (let i = 0; i < 8; i++) {
    const z = deck.z + (i - 3.5) * 0.345;
    addBox(deckParts, deck.x, deck.y - 0.06, z, deck.width, 0.12, 0.318, (i % 2 ? 0.004 : -0.004), i * 0.19);
  }
  // Longitudinal stringers & cross bearers under deck
  for (const sx of [-0.95, 0, 0.95]) {
    addBox(timberParts, deck.x + sx, deck.y - 0.16, deck.z, 0.14, 0.12, deck.depth - 0.12);
  }
  for (const sz of [-1.05, 1.05]) {
    addBox(timberParts, deck.x, deck.y - 0.24, deck.z + sz, deck.width - 0.16, 0.13, 0.15);
  }
  // Four corner pilings + diagonal bracing
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      addStrut(timberParts, deck.x + side * 1.1, deck.y - 1.18, deck.z + end * 1.1,
        deck.x + side * 1.1, deck.y + (end < 0 ? 0.68 : 0.02), deck.z + end * 1.1, 0.088);
    }
    addStrut(timberParts, deck.x + side * 1.08, deck.y - 0.85, deck.z - 1.08,
      deck.x + side * 1.08, deck.y - 0.20, deck.z + 1.08, 0.048);
  }
  // Low rustic timber guardrail on north (-z) edge only so south/west approach and east cast stay open
  addBox(deckParts, deck.x, deck.y + 0.60, deck.z - 1.10, deck.width - 0.22, 0.09, 0.11);
  addBox(deckParts, deck.x, deck.y + 0.31, deck.z - 1.10, deck.width - 0.30, 0.06, 0.07);
  if (colliders) {
    const railHalf = (deck.width - 0.22) / 2;
    const railSteps = Math.max(2, Math.ceil((deck.width - 0.22) / 0.40));
    for (let s = 0; s <= railSteps; s++) {
      colliders.push([deck.x - railHalf + (2 * railHalf * s) / railSteps, deck.z - 1.12, 0.24]);
    }
    colliders.push([deck.x + 1.06, deck.z + 1.12, 0.22]);
  }
  // Mooring bollard at southeast corner
  addStrut(timberParts, deck.x + 1.06, deck.y - 0.15, deck.z + 1.12,
    deck.x + 1.06, deck.y + 0.44, deck.z + 1.12, 0.11);
  // Forked wooden rod rest supporting the bamboo fishing rod near water edge
  const forkBase = new T.Vector3(deck.x + 0.56, deck.y - 0.05, deck.z - 0.82);
  const forkCrotch = new T.Vector3(deck.x + 0.56, deck.y + 0.38, deck.z - 0.82);
  addStrut(timberParts, forkBase.x, forkBase.y, forkBase.z, forkCrotch.x, forkCrotch.y, forkCrotch.z, 0.042);
  addStrut(timberParts, forkCrotch.x, forkCrotch.y, forkCrotch.z, forkCrotch.x + 0.03, forkCrotch.y + 0.11, forkCrotch.z - 0.08, 0.026);
  addStrut(timberParts, forkCrotch.x, forkCrotch.y, forkCrotch.z, forkCrotch.x - 0.03, forkCrotch.y + 0.11, forkCrotch.z + 0.08, 0.026);

  const deckGeo = mergeGeometries(deckParts);
  const timberGeo = mergeGeometries(timberParts);
  deckParts.forEach((g) => g.dispose());
  timberParts.forEach((g) => g.dispose());
  unitBox.dispose();
  unitPost.dispose();

  const deckMesh = new T.Mesh(deckGeo, wood);
  deckMesh.castShadow = deckMesh.receiveShadow = true;
  const timberMesh = new T.Mesh(timberGeo, bark);
  timberMesh.castShadow = timberMesh.receiveShadow = true;
  freezeLocalTransform(deckMesh);
  freezeLocalTransform(timberMesh);
  group.add(deckMesh, timberMesh);

  // Coiled mooring rope around the bollard
  const ropeMat = new T.MeshStandardMaterial({ color: 0xa48e67, roughness: 0.94 });
  const ropeCoil = new T.Mesh(new T.TorusGeometry(0.115, 0.022, 6, 18).rotateX(Math.PI / 2), ropeMat);
  ropeCoil.position.set(deck.x + 1.06, deck.y + 0.24, deck.z + 1.12);
  const ropeCoil2 = ropeCoil.clone();
  ropeCoil2.position.y += 0.038;
  group.add(ropeCoil, ropeCoil2);
  if (tracked) mergeRigidParts(group, [ropeCoil, ropeCoil2], tracked);

  const base = new T.Vector3(deck.x + .25, deck.y + .20, deck.z - .76);
  const tip = base.clone().add(new T.Vector3(2.5, 1.45, -.6));
  const rod = new T.Group();
  rod.position.copy(base);
  rod.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), tip.clone().sub(base).normalize());
  const length = base.distanceTo(tip);
  const shaft = new T.Mesh(new T.CylinderGeometry(.014, .040, length, 12),
    new T.MeshStandardMaterial({ color: 0x37433e, roughness: .76, metalness: .08 }));
  shaft.position.y = length / 2;
  rod.add(shaft);
  const cork = new T.Mesh(new T.CylinderGeometry(.057, .061, .53, 14),
    new T.MeshStandardMaterial({ map: speckle([183, 141, 91], 1.3), roughness: .91 }));
  cork.position.y = .29;
  rod.add(cork);
  const metal = new T.MeshStandardMaterial({ color: 0xc8d2ca, roughness: .31, metalness: .71 });
  for (const at of [.55, 1.2, 1.88, 2.4, length - .055]) {
    const guide = new T.Mesh(new T.TorusGeometry(.044, .007, 6, 12), metal);
    guide.rotation.x = Math.PI / 2;
    guide.position.set(0, at, .055);
    rod.add(guide);
  }
  group.add(rod);

  const float = new T.Group();
  const floatMesh = new T.Mesh(new T.SphereGeometry(.08, 12, 8),
    new T.MeshStandardMaterial({ color: 0xd4814f, roughness: .42 }));
  floatMesh.scale.y = 1.9;
  float.add(floatMesh);
  const bait = new T.Group();
  const lure = new T.Mesh(new T.SphereGeometry(1, 12, 8),
    new T.MeshStandardMaterial({ color: 0x63966b, roughness: .3, emissive: 0x2f4e38, emissiveIntensity: .19 }));
  lure.scale.set(.041, .118, .038);
  const baitTail = new T.Mesh(new T.SphereGeometry(1, 10, 6),
    new T.MeshStandardMaterial({ color: 0xd3ad73, roughness: .38, transparent: true, opacity: .84 }));
  baitTail.position.y = -.10;
  baitTail.scale.set(.040, .078, .023);
  bait.add(lure, baitTail);
  const lineGeo = new T.BufferGeometry().setFromPoints([tip, tip.clone()]);
  const line = new T.Line(lineGeo, new T.LineBasicMaterial({ color: 0xe7dcc2, transparent: true, opacity: .75 }));
  line.frustumCulled = false;
  group.add(float, line, bait);

  // Camera-space staging keeps the original view intact at the end or when skipped.
  scene.add(camera);
  const models = new Map(Object.entries({ ...profiles, common }).map(([id, style]) => [id, fishModel(style)]));
  for (const { group: model } of models.values()) {
    model.visible = false;
    model.traverse(mesh => { mesh.frustumCulled = false; });
    camera.add(model);
  }
  loadModels(({ scenes }) => {
    if (!group.parent) return;
    // Upgrade fishing rod to sculpted bamboo rod
    const rodClone = cloneModel(scenes.fishingRod);
    rodClone.scale.set(1, length, 1);
    rod.clear();
    rod.add(rodClone);

    // Upgrade bobber to painted wooden spindle float
    const bobberClone = cloneModel(scenes.bobber);
    bobberClone.scale.setScalar(1.1);
    float.clear();
    float.add(bobberClone);

    // Add bamboo fish creel & angler's stool on the visible right edge of the dock
    const props = cloneModel(scenes.dockProps);
    props.position.set(deck.x + 0.66, deck.y, deck.z + 0.78);
    props.rotation.y = -0.55;
    group.add(props);

    // Upgrade caught fish close-up models
    const srcById = {
      "topmouth-gudgeon": scenes.fishGudgeon,
      "crucian-carp": scenes.fishCarp,
      "common": scenes.fishChub,
    };
    for (const [id, entry] of models) {
      const src = srcById[id];
      if (!src) continue;
      const fishClone = cloneModel(src);
      fishClone.traverse(mesh => { mesh.frustumCulled = false; });
      const tailNode = fishClone.getObjectByName("Tail");
      entry.group.clear();
      while (fishClone.children.length) entry.group.add(fishClone.children[0]);
      if (tailNode) entry.tail = tailNode;
    }
  });
  let phase = "idle", start = 0, fish, reduced = false, target = spot.target;
  return {
    set(state, time, detail, comfort, location = spot) {
      target = location.target;
      if (fish) fish.group.visible = false;
      phase = state;
      start = time;
      fish = state === "caught" ? (models.get(detail?.id) || models.get("common")) : null;
      reduced = comfort;
      if (fish) fish.group.visible = true;
    },
    update(time) {
      const age = Math.max(0, time - start);
      line.visible = float.visible = phase === "cast" || phase === "waiting" || phase === "bite" || phase === "missed" ||
        (phase === "caught" && age < fishingTimes.retrieve);
      let fraction = 1;
      if (phase === "cast") fraction = Math.min(1, age / fishingTimes.cast);
      if (phase === "caught" || phase === "missed") fraction = Math.max(0, 1 - age / fishingTimes.retrieve);
      if (float.visible) {
        float.position.set(target.x, .16 + .035 * Math.sin(time * 4), target.z).lerp(tip, 1 - fraction);
        float.position.y += Math.sin(fraction * Math.PI) * .82;
        if (phase === "bite") float.position.y -= .13 + .10 * Math.sin(age * 16);
        lineGeo.attributes.position.setXYZ(1, float.position.x, float.position.y, float.position.z);
        lineGeo.attributes.position.needsUpdate = true;
      }
      bait.visible = phase === "idle" || phase === "cast";
      if (bait.visible) {
        bait.position.copy(phase === "cast" ? float.position : tip);
        bait.position.y -= .15;
        baitTail.rotation.z = Math.sin(time * (phase === "cast" ? 19 : 3)) * .46;
      }
      if (!fish) return;
      const { group: model, tail, profile } = fish;
      const rise = reduced ? 1 : T.MathUtils.smoothstep(age, 0, .95);
      const action = reduced ? 1 : T.MathUtils.smoothstep(age, .9, 2.55);
      const frameDepth = profile.distance * Math.max(1, .85 / camera.aspect);
      model.position.set((1 - rise) * .35, -.14 - (1 - rise) * .64, -frameDepth - (1 - rise) * .85);
      model.rotation.set(
        profile.turn === "roll" ? Math.sin(action * Math.PI) * .85 : .15 * (1 - action),
        (1 - rise) * -1.2 + (profile.turn === "roll" ? .64 * Math.sin(action * Math.PI) : .08),
        .42 * (1 - rise) - .10
      );
      const flick = Math.max(0, age - .94);
      tail.rotation.y = reduced ? 0 : profile.turn === "flick"
        ? (flick < .84 ? Math.sin(flick / .84 * Math.PI * 4) * .66 : 0)
        : Math.sin(age * 4.8) * (1 - action) * .36;
    }
  };
}
