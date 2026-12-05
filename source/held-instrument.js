import * as T from "three";
import { addHandpanModel } from "./handpan-model.js";
import { freezeLocalTransform } from "./static-meshes.js";

const ink = (color, properties = {}) => new T.MeshStandardMaterial({ color, roughness: .46, ...properties });
const woodgrain = `vec3 grainPoint = vGrainPosition * vec3(137., 39., 15.);
float grain = sin(grainPoint.x + 1.1 * sin(grainPoint.z) + .7 * sin(grainPoint.y + grainPoint.z));
diffuseColor.rgb *= .88 + .18 * smoothstep(-.95, .94, grain);`;
function wood(color) {
  const material = ink(color, { roughness: .67 });
  material.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec3 vGrainPosition;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvGrainPosition = position;");
    shader.fragmentShader = "varying vec3 vGrainPosition;\n" + shader.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n" + woodgrain);
  };
  return material;
}

export function createHeldInstrument(camera, tracked) {
  const root = new T.Group();
  root.position.z = -.92;
  root.visible = false;
  camera.add(root);
  const gold = ink(0xd8aa62, { metalness: .42 }), ivory = ink(0xf8e4aa), dark = ink(0x29221d);
  const models = {}, signals = new Map();
  let shown, outgoing, selected = "kalimba", open = false, lift = 0, mix = 1, dock = -.18, lastFrameAt = 0;

  function mesh(group, geometry, material, x = 0, y = 0, z = 0) {
    const part = new T.Mesh(geometry, material);
    part.position.set(x, y, z);
    part.layers.set(6);
    part.renderOrder = 6;
    part.frustumCulled = false;
    tracked.add(geometry);
    tracked.add(material);
    group.add(part);
    return part;
  }
  const box = (group, material, width, height, depth, x, y, z) => mesh(group, new T.BoxGeometry(width, height, depth), material, x, y, z);
  const sphere = (group, material, position, scale) => {
    const part = mesh(group, new T.SphereGeometry(1, 24, 16), material, ...position);
    part.scale.set(...scale);
    return part;
  };
  const ring = (group, material, radius, thickness, x, y, z) => mesh(group, new T.TorusGeometry(radius, thickness, 8, 32), material, x, y, z);
  const tube = (group, material, points, radius, segments = 24) => mesh(group,
    new T.TubeGeometry(new T.CatmullRomCurve3(points.map(point => new T.Vector3(...point))), segments, radius, 8), material);
  const shape = (group, material, outline, depth, bevel) => mesh(group,
    new T.ExtrudeGeometry(outline, { depth, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 14, steps: 1 }), material);
  function model(type, tilt = 0) {
    const group = new T.Group();
    group.rotation.x = tilt;
    group.visible = false;
    root.add(group);
    return models[type] = { type, group, tilt, keys: [], bend: [] };
  }
  function glowing() {
    return ink(0xcd9e58, { metalness: .38, emissive: 0xffc776, emissiveIntensity: 0 });
  }

  const kalimba = model("kalimba", -.18);
  const koa = wood(0x79402c), rim = wood(0xa46338);
  const board = new T.Shape().moveTo(-.265, -.088).quadraticCurveTo(-.28, -.191, -.177, -.20)
    .quadraticCurveTo(0, -.224, .177, -.20).quadraticCurveTo(.28, -.191, .265, -.088)
    .lineTo(.244, .136).quadraticCurveTo(.232, .186, .182, .19).lineTo(-.182, .19)
    .quadraticCurveTo(-.232, .186, -.244, .136).closePath();
  shape(kalimba.group, koa, board, .061, .018);
  shape(kalimba.group, rim, board, .012, .009).position.z = .065;
  sphere(kalimba.group, dark, [0, -.089, .084], [.057, .052, .006]);
  ring(kalimba.group, gold, .06, .005, 0, -.09, .094);
  for (const side of [-1, 1]) {
    tube(kalimba.group, gold, [[side * .232, -.1, .088], [side * .203, -.165, .088], [side * .11, -.182, .088]], .003);
    sphere(kalimba.group, ivory, [side * .191, -.113, .094], [.013, .017, .005]);
  }
  box(kalimba.group, dark, .467, .041, .023, 0, .132, .091);
  box(kalimba.group, gold, .478, .012, .03, 0, .106, .10);
  for (let index = 0; index < 15; index++) {
    const slot = 7 + (index % 2 ? -(index + 1) / 2 : index / 2);
    const length = .23 - index * .0055;
    const part = mesh(kalimba.group, new T.BoxGeometry(.021, length, .008, 1, 8, 1), glowing(), (slot - 7) * .03, .141 - length / 2, .115);
    const positions = part.geometry.attributes.position;
    kalimba.keys.push(part);
    kalimba.bend.push(Float32Array.from({ length: positions.count }, (_, point) => (.5 - positions.getY(point) / length) ** 2));
  }

  const flute = model("flute", -.15);
  flute.group.rotation.z = .16;
  const bamboo = wood(0x718744), node = ink(0xa7a868), thread = ink(0x9a3b34);
  const shaft = mesh(flute.group, new T.CylinderGeometry(.042, .052, .64, 24), bamboo);
  shaft.rotation.z = Math.PI / 2;
  for (const x of [-.298, -.247, -.113, .232, .296]) {
    const joint = ring(flute.group, node, .047, .006, x, 0, 0);
    joint.rotation.y = Math.PI / 2;
  }
  sphere(flute.group, dark, [-.323, 0, 0], [.006, .034, .034]);
  sphere(flute.group, dark, [-.201, 0, .042], [.027, .016, .005]);
  for (let index = 0; index < 6; index++) {
    const x = -.068 + index * .0505;
    sphere(flute.group, dark, [x, .009, .047], [.016, .0125, .004]);
    const hole = sphere(flute.group, ink(0x342a20, { emissive: 0xf0ffcb, emissiveIntensity: 0 }), [x, .009, .050], [.010, .008, .002]);
    flute.keys.push(hole);
  }
  tube(flute.group, thread, [[.29, 0, .036], [.298, -.06, .042], [.339, -.082, .042], [.323, -.113, .043]], .006);
  sphere(flute.group, gold, [.323, -.113, .043], [.014, .012, .01]);
  for (let strand = 0; strand < 6; strand++) tube(flute.group, thread, [[.323, -.114, .043], [.321 + strand * .003, -.136, .05], [.312 + strand * .004, -.177, .054]], .0024, 8);

  const harp = model("harp", -.09), walnut = wood(0x92542f), inlay = wood(0x5b3225);
  const shoulder = new T.CatmullRomCurve3([[-.285, -.014, 0], [-.205, .161, 0], [-.094, .187, 0], [.051, .114, 0], [.271, .094, 0]].map(point => new T.Vector3(...point)));
  const curveSamples = shoulder.getPoints(70);
  mesh(harp.group, new T.TubeGeometry(shoulder, 40, .024, 12), walnut);
  tube(harp.group, walnut, [[.27, .1, 0], [.278, .013, 0], [.274, -.092, .004], [.22, -.162, .018]], .033);
  tube(harp.group, inlay, [[-.284, -.019, 0], [-.223, -.124, 0], [-.11, -.159, .015], [.055, -.17, .017], [.228, -.164, .016]], .033);
  tube(harp.group, gold, [[-.253, -.07, .025], [-.198, -.13, .03], [-.078, -.16, .041], [.06, -.163, .043], [.226, -.155, .045]], .0038);
  for (let index = 0; index < 15; index++) {
    const x = -.215 + .031 * index;
    const top = curveSamples.reduce((best, point) => Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best).y;
    const base = -.147 + Math.max(0, -.10 - x) * .50;
    const string = tube(harp.group, glowing(), [[x, base, .026], [x, (base + top) / 2, .026], [x, top, .026]], .0027, 8);
    harp.keys.push(string);
    ring(harp.group, gold, .009, .003, x, top, .024);
  }

  const ocarina = model("ocarina", -.2), glaze = ink(0x387c79, { roughness: .25, metalness: .12 });
  const body = sphere(ocarina.group, glaze, [.028, -.004, 0], [.272, .126, .085]);
  body.rotation.z = .17;
  const mouth = sphere(ocarina.group, glaze, [-.213, -.069, .004], [.115, .045, .055]);
  mouth.rotation.z = .29;
  sphere(ocarina.group, dark, [-.292, -.096, .019], [.024, .008, .009]).rotation.z = .22;
  for (const [x, y, z] of [[-.14, .026, .063], [-.061, -.037, .078], [-.038, .055, .077], [.043, -.019, .084], [.085, .069, .077], [.139, -.035, .076], [.189, .047, .071], [.231, .007, .055]]) {
    ring(ocarina.group, gold, .014, .0026, x, y, z);
    const hole = sphere(ocarina.group, ink(0x1d3f3e, { emissive: 0xffdc9e, emissiveIntensity: 0 }), [x, y, z], [.011, .012, .005]);
    ocarina.keys.push(hole);
    box(ocarina.group, ivory, .005, .014, .004, x + .021, y + .023, z - .002).rotation.z = -.5;
    box(ocarina.group, ivory, .014, .005, .004, x + .021, y + .023, z - .002).rotation.z = -.5;
  }

  const handpan = model("handpan", -.31);
  Object.assign(handpan, addHandpanModel(handpan.group, true));
  for (const part of handpan.group.children) {
    part.layers.set(6);
    part.renderOrder = 6;
    part.frustumCulled = false;
    tracked.add(part.geometry);
    tracked.add(part.material);
    if (!handpan.ripples.some(({ halo }) => halo === part)) freezeLocalTransform(part);
  }

  const fill = new T.DirectionalLight(0xffe0af, 2.0);
  fill.position.set(-.35, .45, -.27);
  fill.target.position.set(0, -.3, -.95);
  const bounce = new T.AmbientLight(0xe8f1df, 1.30);
  fill.layers.set(6);
  bounce.layers.set(6);
  camera.add(fill, fill.target, bounce);

  function set(active, type, center = dock) {
    const next = models[type] || kalimba;
    dock = center;
    open = active;
    if (selected !== next.type || !active) signals.clear();
    selected = next.type;
    if (active && shown !== next) {
      if (outgoing) outgoing.group.visible = false;
      outgoing = shown;
      shown = next;
      mix = outgoing && lift > .03 ? 0 : 1;
      shown.group.visible = true;
    }
  }
  const keyAges = new Float32Array(15);
  function update(time, dt, reduced) {
    const elapsed = Math.max(dt, time - lastFrameAt);
    lastFrameAt = time;
    if (!shown) return;
    const step = 1 - Math.exp(-13 * elapsed);
    lift = reduced ? Number(open) : T.MathUtils.lerp(lift, Number(open), step);
    mix = reduced ? 1 : Math.min(1, mix + elapsed * 5.2);
    const viewHalf = .92 * Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    const fit = Math.min(1, viewHalf * camera.aspect * 2.32);
    root.scale.setScalar(fit);
    root.position.y = viewHalf * dock - (1 - lift) * .56;
    root.visible = open || lift > .025;
    shown.group.position.y = -(1 - mix) * .29;
    if (outgoing) {
      outgoing.group.position.y = -mix * .37;
      if (mix === 1) { outgoing.group.visible = false; outgoing = null; }
    }
    keyAges.fill(Infinity);
    let motion = 0;
    for (const [index, start] of signals) {
      const age = Math.max(0, time - start);
      if (age >= .65) { signals.delete(index); continue; }
      const slot = index % shown.keys.length;
      keyAges[slot] = Math.min(keyAges[slot], age);
      if (!reduced) motion = Math.max(motion, Math.exp(-7 * age));
    }
    shown.group.rotation.x = shown.tilt + (shown === flute || shown === ocarina ? motion * .08 : 0);
    shown.group.position.z = shown === ocarina ? motion * .022 : shown === handpan ? motion * .009 : 0;
    for (let index = 0; index < shown.keys.length; index++) {
      const part = shown.keys[index], age = keyAges[index], strength = Math.exp(-7 * age);
      const glow = 2.3 * strength;
      const shake = reduced || !strength ? 0 : strength * Math.cos(age * 57);
      if (shown === handpan) {
        const { halo, r } = handpan.ripples[index];
        halo.visible = strength > 0;
        if (halo.visible) {
          halo.scale.setScalar(r * (reduced ? 1 : 1 + age * 2.4));
          halo.material.opacity = .67 * strength;
        }
      }
      if (part.material.emissiveIntensity === 0 && !glow) continue;
      part.material.emissiveIntensity = glow;
      if (shown === harp) part.position.x = .009 * shake;
      if (shown === kalimba) {
        const positions = part.geometry.attributes.position;
        for (let point = 0; point < positions.count; point++) positions.setZ(point,
          part.userData.rest[point] - shake * .038 * kalimba.bend[index][point]);
        positions.needsUpdate = true;
        part.geometry.computeVertexNormals();
      }
    }
  }
  for (const part of kalimba.keys) {
    const positions = part.geometry.attributes.position;
    part.userData.rest = Float32Array.from({ length: positions.count }, (_, point) => positions.getZ(point));
  }
  return {
    set, update,
    visible: () => root.visible,
    trigger(index, type, time) { if (open && selected === type) signals.set(index, time); },
    stats: () => ({ visible: root.visible, type: selected, activeKeys: [...signals.keys()].sort((left, right) => left - right) }),
    hide() { root.visible = open = false; lift = 0; signals.clear(); },
  };
}
