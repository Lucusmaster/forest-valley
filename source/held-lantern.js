import * as T from "three";

export function createHeldLantern(camera) {
  const root = new T.Group(), lamp = new T.Group();
  const wood = new T.MeshBasicMaterial({ color: 0x664133 }), gold = new T.MeshBasicMaterial({ color: 0xcf9959 });
  const paper = new T.MeshBasicMaterial({ color: 0xffbc73 });
  const paperGlow = new T.Color(0xffefd0);
  const jade = new T.MeshBasicMaterial({ color: 0x85ad94 }), silk = new T.MeshBasicMaterial({ color: 0xac5642 });
  const add = (parent, geo, mat, x, y, z = 0) => {
    const mesh = new T.Mesh(geo, mat);
    mesh.layers.set(6);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const cylinder = (top, bottom, height, faces = 6) => new T.CylinderGeometry(top, bottom, height, faces);
  const shaft = [[.13, -.35, .04], [.11, -.18, .025], [.09, .09, 0], [.03, .24, 0], [-.07, .25, 0]];
  add(root, new T.TubeGeometry(new T.CatmullRomCurve3(shaft.map(point => new T.Vector3(...point))), 16, .016, 6), wood, 0, 0);
  lamp.position.set(-.07, .047, 0);
  root.add(lamp);
  add(lamp, cylinder(.091, .074, .16), paper, 0, 0);
  add(lamp, cylinder(.052, .106, .052), wood, 0, .099);
  add(lamp, cylinder(.081, .055, .029), wood, 0, -.089);
  add(lamp, cylinder(.108, .108, .008), gold, 0, .076);
  add(lamp, cylinder(.084, .084, .008), gold, 0, -.075);
  add(lamp, cylinder(.008, .008, .071), gold, 0, .151);
  for (let index = 0; index < 6; index++) {
    const angle = index * Math.PI / 3;
    add(lamp, cylinder(.006, .006, .157), wood, Math.sin(angle) * .083, 0, Math.cos(angle) * .083);
  }
  add(lamp, new T.SphereGeometry(.015, 8, 6), jade, 0, -.128);
  add(lamp, cylinder(.006, .017, .052), silk, 0, -.165);
  camera.add(root);
  let progress = 0, manual = null, pulse = 0, power = 1;
  root.visible = false;
  return {
    root,
    toggle(auto) { manual = !(manual ?? auto); },
    raise(strength = 1) { pulse = 1.3; power = strength; },
    update(time, dt, { auto, blocked, speed, reduced }) {
      pulse = Math.max(0, pulse - dt);
      const blend = reduced || !dt ? 1 : 1 - Math.exp(-dt * 11);
      progress += (Number(!blocked && (pulse > 0 || (manual ?? auto))) - progress) * blend;
      const lift = pulse > 0 ? (reduced ? .5 : Math.sin(Math.PI * pulse / 1.3)) : 0;
      const stride = reduced ? 0 : Math.min(1, speed / 3) * progress;
      const half = Math.tan(camera.fov * Math.PI / 360) * .88;
      const scale = Math.min(1, half * camera.aspect / .31);
      root.scale.setScalar(scale);
      root.position.set(half * camera.aspect * .73, -half * (1.75 - progress * 1.04) + lift * .075 * power + Math.sin(time * 8) * stride * .016, -.88);
      root.rotation.z = -.14 + Math.sin(time * 6) * stride * .04;
      lamp.rotation.z = Math.sin(time * 6 - .6) * stride * .07;
      paper.color.setHex(0xffbc73).lerp(paperGlow, lift * (.37 + .17 * power));
      root.visible = progress > .015 && blocked !== "foreground";
    },
    isOn: auto => manual ?? auto,
    visible: () => root.visible,
    dispose() { root.removeFromParent(); root.traverse(part => part.geometry?.dispose()); for (const mat of [wood, gold, paper, jade, silk]) mat.dispose(); },
  };
}
