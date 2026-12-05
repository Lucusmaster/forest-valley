import * as T from "three";
import { instrumentNames } from "./instrument.js";
import { riverX, riverHalfWidth, walkHeight } from "./terrain.js";

export const conchNoteLimit = 48;
export const conchRecordLimit = 8;
export const conchMessageLimit = 40;
const shore = (id, name, z, margin) => {
  const x = riverX(z) - riverHalfWidth(z) - margin;
  return { id, name, x, z, y: walkHeight(x, z) };
};
export const conchPoints = [shore("mirror-conch", "镜水湾留音螺", 22, 1.15),
  shore("moon-conch", "月湖西岸留音螺", 90.2, 1.35)];

const melody = (title, instrument, notes, pace) => ({ title,
  notes: notes.map((i, index) => ({ i, instrument, dt: index === 0 ? 0 : Math.round(pace * (index % 4 === 0 ? 1.65 : 1)) })) });
export const conchMelodies = [
  melody("镜水微光", "kalimba", [2, 4, 7, 9, 7, 4, 2, 0], 320),
  melody("月湖晚风", "flute", [7, 9, 11, 9, 8, 7, 4], 530),
  melody("松林回响", "handpan", [0, 4, 7, 9, 7, 4, 2, 0], 450),
  melody("桥下溪音", "harp", [0, 2, 4, 2, 5, 7, 9, 7, 4], 280),
  melody("萤火摇篮曲", "ocarina", [4, 7, 9, 7, 5, 4, 2, 4, 0], 470),
];

export function validateConchMelody(value) {
  if (!Array.isArray(value) || !value.length || value.length > conchNoteLimit) return null;
  if (value.some(note => !note || !Number.isInteger(note.i) || note.i < 0 || note.i > 14 ||
      !Number.isFinite(note.dt) || note.dt < 0 || note.dt > 4000 ||
      typeof note.instrument !== "string" || !Object.hasOwn(instrumentNames, note.instrument))) return null;
  return value.map(({ i, instrument, dt }, index) => ({ i, instrument, dt: index ? Math.round(dt) : 0 }));
}

export function cleanConchNotes(value) {
  if (!Array.isArray(value)) return [];
  const records = new Map();
  for (const record of value) {
    if (!record || !Number.isSafeInteger(record.createdAt) || record.createdAt <= 0 ||
        typeof record.id !== "string" || !/^[\w-]{1,64}$/.test(record.id) ||
        typeof record.message !== "string" || !conchPoints.some(point => point.id === record.pointId)) continue;
    const notes = validateConchMelody(record.notes);
    if (!notes) continue;
    const clean = { id: record.id, pointId: record.pointId, createdAt: record.createdAt,
      message: [...record.message.trim()].slice(0, conchMessageLimit).join(""), notes };
    if (!records.has(clean.id) || records.get(clean.id).createdAt < clean.createdAt) records.set(clean.id, clean);
  }
  return [...new Map([...records.values()].sort((left, right) => left.createdAt - right.createdAt)
    .map(record => [record.createdAt, record])).values()].reverse().slice(0, conchRecordLimit);
}

export function addSoundConches(scene, tracked, reducedMotion) {
  const track = item => (tracked.add(item), item);
  const profile = Array.from({ length: 21 }, (_, index) => {
    const height = index / 20;
    return new T.Vector2(.31 * Math.sin(Math.PI * height) ** .72 * (1.4 - height), height * .71);
  });
  const shellGeo = track(new T.LatheGeometry(profile, 36));
  const positions = shellGeo.attributes.position;
  const colors = [];
  const ivory = new T.Color(0xffe9ca), rose = new T.Color(0xc58173), color = new T.Color();
  for (let index = 0; index < positions.count; index++) {
    const height = positions.getY(index) / .71;
    color.copy(ivory).lerp(rose, .25 + .23 * Math.sin(height * 21) + .2 * height);
    colors.push(color.r, color.g, color.b);
  }
  shellGeo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const shellMat = track(new T.MeshStandardMaterial({ vertexColors: true, roughness: .48 }));
  const curl = Array.from({ length: 101 }, (_, index) => {
    const ratio = index / 100, angle = ratio * Math.PI * 7.2;
    const height = .19 + .79 * ratio;
    const radius = .31 * Math.sin(Math.PI * height) ** .72 * (1.4 - height);
    return new T.Vector3(Math.cos(angle) * radius, height * .71, Math.sin(angle) * radius);
  });
  const curlGeo = track(new T.TubeGeometry(new T.CatmullRomCurve3(curl), 100, .012, 5));
  const gold = track(new T.MeshStandardMaterial({ color: 0xf7c392, roughness: .42 }));
  const pebble = track(new T.SphereGeometry(1, 18, 10));
  const stone = track(new T.MeshStandardMaterial({ color: 0x677774, roughness: .94 }));
  const ringGeo = track(new T.TorusGeometry(.42, .013, 5, 48));
  const moteGeo = track(new T.OctahedronGeometry(.034));
  const glow = track(new T.MeshBasicMaterial({ color: 0xffd194, transparent: true, opacity: .64, depthWrite: false }));
  const objects = conchPoints.map((point, index) => {
    const root = new T.Group();
    root.position.set(point.x, point.y + .05, point.z);
    root.rotation.y = index ? -.7 : .6;
    scene.add(root);
    const base = new T.Mesh(pebble, stone);
    base.scale.set(.58,.15,.43);
    root.add(base);
    const shell = new T.Group();
    shell.position.set(0,.13,0);
    shell.rotation.z = -.54;
    shell.add(new T.Mesh(shellGeo, shellMat), new T.Mesh(curlGeo, gold));
    root.add(shell);
    const ring = new T.Mesh(ringGeo, glow);
    ring.rotation.x = -Math.PI / 2;
    root.add(ring);
    const motes = Array.from({ length: 16 }, () => {
      const mote = new T.Mesh(moteGeo, glow);
      root.add(mote);
      return { mote, start: -Infinity };
    });
    ring.visible = false;
    for (const { mote } of motes) mote.visible = false;
    return { point, ring, motes, next: 0, until: -Infinity };
  });
  return {
    note(index, time) {
      const object = objects[index];
      for (let count = 0; count < 4; count++) object.motes[object.next++ % 16].start = time;
      object.until = time + 1.32;
    },
    clear() {
      for (const object of objects) {
        object.until = -Infinity;
        object.ring.visible = false;
        for (const particle of object.motes) { particle.start = -Infinity; particle.mote.visible = false; }
      }
    },
    update(time) {
      const quiet = reducedMotion.matches;
      for (const object of objects) {
        const { ring, motes } = object;
        ring.visible = time < object.until;
        ring.position.y = quiet ? .77 : .83 + .07 * Math.sin(time * 2);
        for (let index = 0; index < motes.length; index++) {
          const { mote, start } = motes[index], age = time - start;
          mote.visible = !quiet && age >= 0 && age < 1.25;
          if (!mote.visible) continue;
          const angle = index * 2.4 + age * .65;
          mote.position.set(Math.cos(angle) * (.27 + age * .18), .62 + age * .72, Math.sin(angle) * (.27 + age * .18));
          mote.scale.setScalar(Math.sin(Math.PI * (.15 + age * .68)));
        }
      }
    },
    visible: () => objects.some(object => object.ring.visible),
  };
}
