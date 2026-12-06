import * as T from "three";
import { fitModel } from "./scene-model-placement.js";
import { applyContactGradient, matte, part, rounded, sculpture, stroke, turned } from "./sculpt-kit.js";
import { freezeLocalTransform, mergeRigidParts } from "./static-meshes.js";

export function sculptResident(id, spec, tracked) {
  const root = new T.Group(), body = new T.Group(), head = new T.Group(), tail = new T.Group();
  root.name = id;
  head.name = id + " head";
  root.add(body, head, tail);
  const turtle = id === "turtle", fox = id === "fox";
  const orb = rounded();
  const finish = { vertexColors: true, rimStrength: .20 };
  const gradientOrb = (axis, contact, clear, shade) =>
    applyContactGradient(orb.clone(), axis, contact, clear, shade);
  const coat = matte(turtle ? 0x8b9a65 : fox ? 0xb96337 : 0x845c43, finish);
  const cream = matte(turtle ? 0xe2cb9c : 0xf3d9b2, finish);
  const feet = matte(turtle ? 0x758b58 : fox ? 0x583631 : 0x5d483e, finish);
  const ink = matte(0x251c1c, { ...finish, roughness: .28 });
  const fleck = new T.MeshBasicMaterial({ color: 0xffefcd });
  const ears = [], legs = [];
  const y = turtle ? .28 : fox ? .45 : .41;
  const oval = (p, mat, x, y, z, sx, sy, sz, geo = orb) => part(p, geo, mat, x, y, z, sx, sy, sz);
  const joint = (parent, x, y, z) => {
    const pivot = new T.Group();
    pivot.position.set(x, y, z);
    parent.add(pivot);
    return pivot;
  };

  const legContact = gradientOrb("y", 1, .12, turtle ? .82 : .85);
  if (turtle) {
    const shell = matte(0x657d4a, finish);
    const rim = matte(0x9a9d60, finish);
    oval(body, cream, 0,.238,0, .399,.142,.484);
    oval(body, shell, 0,.328,.022, .425,.311,.507, gradientOrb("y", -.42, .2));
    const patches = [matte(0x8e9b59, finish), matte(0x76884e, finish)];
    oval(body, patches[0], 0,.62,.045, .17,.032,.216);
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2;
      const plate = oval(body, patches[i % 2], Math.sin(a)*.269,.515,Math.cos(a)*.335+.022, .15,.036,.16);
      plate.rotation.set(Math.cos(a)*.64, 0, -Math.sin(a)*.64);
    }
    const rimShape = applyContactGradient(sculpture(new T.TorusGeometry(1,.052,10,42)), "z", .052, -.04);
    part(body, rimShape, rim, 0,.275,.018,.409,.485,.74)
      .rotation.x = Math.PI / 2;
    oval(body, coat, 0,.27,-.39,.149,.15,.269).rotation.x = .33;
    oval(head, coat, 0,0,-.069,.146,.131,.186);
    oval(head, cream, 0,-.048,-.173,.123,.073,.12);
    tail.position.set(0,.19,.44);
    oval(tail, coat, 0,-.018,.084,.075,.058,.155).rotation.x = -.24;
  } else {
    oval(body, coat, 0,y,.055,fox?.232:.278,fox?.243:.26,.445);
    oval(body, coat, 0,y+.015,-.29,fox?.155:.206,fox?.194:.226,.25).rotation.x = .50;
    oval(body, cream, 0,y-.022,-.325,fox?.147:.179,.186,.19).rotation.x = -.33;
    oval(head, coat, 0,0,0,fox?.219:.215,fox?.175:.182,.209);
    if (fox) {
      const muzzleContact = gradientOrb("z", 1, .05, .85);
      oval(head, cream, 0,-.043,-.166,.167,.096,.171);
      oval(head, coat, 0,-.025,-.185,.102,.079,.145).rotation.x = -.26;
    } else {
      for (const side of [-1, 1]) oval(head, cream, side*.073,-.045,-.165,.1,.081,.119);
      const whisker = matte(0x9b795d, finish);
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
        const strand = stroke(head, whisker, [[side*.113,-.05+i*.018,-.267],[side*.183,-.059+i*.028,-.258],
          [side*.241,-.075+i*.035,-.229]], .0026, 6, 4);
        sculpture(strand.geometry, 0);
      }
      const lantern = matte(0xf4b76a, { ...finish, emissive: 0xffa74c, emissiveIntensity: .83 });
      const strap = stroke(body, feet, [[-.12,.61,-.413],[0,.39,-.51],[.12,.61,-.413]], .013);
      sculpture(strap.geometry, 0);
      oval(body, lantern, 0,.325,-.489,.062,.066,.057);
      for (const h of [.275,.378]) part(body, sculpture(new T.CylinderGeometry(.046,.048,.022,14), 0), feet, 0,h,-.49);
      const pack = matte(0x655442, finish);
      const packContact = gradientOrb("y", -1, .25, .85);
      oval(body, pack, 0,.637,.153,.186,.093,.221, packContact);
    }
    oval(head, ink, 0,-.043,fox?-.311:-.256,.054,.034,.036);
    const earShape = sculpture(turned([[0,0],[.72,0],[1,.22],[.87,.43],[.66,.66],[.39,.83],[.13,.98],[0,1.01]], 22));
    if (fox) applyContactGradient(earShape, "y", 0, .42, .85);
    for (const side of [-1, 1]) {
      const ear = joint(head, side * .145, .101, .006);
      ear.rotation.z = -side * (fox ? .27 : .47);
      if (fox) {
        part(ear, earShape, coat, 0,0,0,.096,.265,.073);
        part(ear, earShape, cream, 0,.022,-.045,.062,.194,.034);
      } else {
        oval(ear, coat, 0,.056,0,.087,.086,.064);
        oval(ear, cream, 0,.06,-.041,.054,.051,.028);
      }
      mergeRigidParts(ear, ear.children.slice(), tracked);
      ears.push(ear);
    }
    if (!fox) earShape.dispose();
    tail.position.set(0,y-.065,.403);
    if (fox) {
      oval(tail, coat, .035,-.004,.162,.117,.105,.244).rotation.y = .35;
      oval(tail, coat, .109,.017,.383,.158,.138,.273).rotation.y = .38;
      oval(tail, cream, .183,.068,.553,.108,.103,.178).rotation.set(-.34,.72,0);
    } else {
      oval(tail, coat, .012,-.071,.24,.119,.067,.361).rotation.x = .22;
      oval(tail, coat, .035,-.095,.442,.091,.043,.164).rotation.y = .21;
    }
  }
  head.position.set(0, spec.headHeight, turtle ? -.455 : -.385);
  const eyes = new T.Group();
  head.add(eyes);
  for (const side of [-1, 1]) {
    const ex = side * (turtle ? .099 : .123), ez = turtle ? -.19 : -.153;
    const eye = joint(eyes, ex, .036, ez);
    eye.rotation.y = -side * .44;
    oval(eye, ink, 0,0,0,.038,.044,.023);
    oval(eye, fleck, -.011,.015,-.02,.011,.012,.005);
    freezeLocalTransform(eye.children[0]);
    freezeLocalTransform(eye.children[1]);
    eyes.userData[side] = eye;
    for (const end of [-1, 1]) {
      const leg = joint(root, side * (turtle ? .264 : .153), turtle ? .198 : .314, end * .285);
      const shin = oval(leg, coat, 0,turtle?-.056:-.092,0,turtle?.106:.065,turtle?.11:.168,turtle?.144:.077, legContact);
      shin.rotation.x = end * (fox ? -.2 : -.1);
      oval(leg, feet, 0,turtle?-.12:-.25,-.039,turtle?.103:.067,.06,turtle?.129:.104);
      mergeRigidParts(leg, leg.children.slice(), tracked);
      legs.push(leg);
    }
  }
  for (const group of [body, head, tail]) mergeRigidParts(group, group.children.filter(p => p.isMesh), tracked);
  function setModel(source) {
    // These GLBs are rigid sculptures. Keep the original pivots for scene motion and anchors.
    const model = fitModel(source, turtle ? [.96, .68, 1.38] : [.64, 1.03, 1.52], Math.PI / 2);
    if (!model) return;
    for (const child of [...body.children, head, tail, ...legs]) child.visible = false;
    body.add(model);
  }
  return { root, body, head, tail, ears, legs, leftEye: eyes.userData[-1], rightEye: eyes.userData[1], setModel };
}

