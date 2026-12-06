import * as T from "three";
import { ground, walkHeight } from "./terrain.js";
import { freezeLocalTransform } from "./static-meshes.js";
import { mushroomPoints, skyLanternPoint } from "./valley-ritual-points.js";

export function addValleyRituals(scene, save, calmMotion) {
  const holder = new T.Group();
  scene.add(holder);
  const stem = new T.CylinderGeometry(.022, .034, 1, 6);
  const cap = new T.SphereGeometry(1, 9, 5, 0, Math.PI * 2, 0, Math.PI * .6);
  const gill = new T.CylinderGeometry(.88, .69, 1, 9);
  const cluster = [[0, 0, .29, .17], [-.24, .12, .18, .11], [.18, .2, .22, .13], [.19, -.19, .13, .085]];
  const stems = new T.InstancedMesh(stem, new T.MeshStandardMaterial({ color: 0xd7baa0 }), mushroomPoints.length * cluster.length);
  holder.add(stems);
  const dummy = new T.Object3D();
  const colonies = mushroomPoints.map(({ id, x, z }, i) => {
    const color = i % 2 ? 0xffb865 : 0x88f6cf;
    const material = new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: .16, side: T.DoubleSide });
    const caps = new T.InstancedMesh(cap, material, cluster.length);
    const gills = new T.InstancedMesh(gill, material, cluster.length);
    holder.add(caps, gills);
    cluster.forEach(([dx, dz, height, radius], j) => {
      const y = ground(x + dx, z + dz);
      dummy.position.set(x + dx, y + height / 2, z + dz);
      dummy.scale.set(1, height, 1);
      dummy.updateMatrix();
      stems.setMatrixAt(i * cluster.length + j, dummy.matrix);
      dummy.position.y = y + height;
      dummy.scale.set(radius, radius * .48, radius);
      dummy.updateMatrix();
      caps.setMatrixAt(j, dummy.matrix);
      dummy.position.y -= radius * .13;
      dummy.scale.y = .035;
      dummy.updateMatrix();
      gills.setMatrixAt(j, dummy.matrix);
    });
    return { id, x, z, material };
  });

  const { x, z } = skyLanternPoint;
  const height = walkHeight(x, z);
  const stand = new T.Group();
  stand.position.set(x, height, z);
  freezeLocalTransform(stand);
  holder.add(stand);
  const wood = new T.MeshStandardMaterial({ color: 0x694b32, roughness: .93 });
  const post = new T.BoxGeometry(.13, 1.55, .14);
  for (const dx of [-.42, .42]) {
    const upright = new T.Mesh(post, wood);
    upright.position.set(dx, .38, 0);
    freezeLocalTransform(upright);
    stand.add(upright);
  }
  const shelf = new T.Mesh(new T.BoxGeometry(1.08, .1, .42), wood);
  shelf.position.y = 1.12;
  freezeLocalTransform(shelf);
  stand.add(shelf);

  const paper = new T.CylinderGeometry(.21, .26, .45, 8, 1, true);
  const rim = new T.TorusGeometry(.247, .013, 4, 8);
  rim.rotateX(Math.PI / 2);
  const ember = new T.SphereGeometry(.071, 7, 5);
  function makeLantern() {
    const group = new T.Group();
    const shade = new T.MeshStandardMaterial({
      color: 0xffcc85, emissive: 0xff9e39, emissiveIntensity: 1.65,
      roughness: .95, side: T.DoubleSide, transparent: true, depthWrite: false
    });
    const trim = new T.MeshBasicMaterial({ color: 0xb47a42, transparent: true, depthWrite: false });
    const flame = new T.MeshBasicMaterial({ color: new T.Color(2.4, 1.36, .48), transparent: true, depthWrite: false });
    const lower = new T.Mesh(rim, trim);
    lower.position.y = -.225;
    const upper = new T.Mesh(rim, trim);
    upper.position.y = .225;
    upper.scale.setScalar(.85);
    const core = new T.Mesh(ember, flame);
    core.position.y = -.16;
    group.add(new T.Mesh(paper, shade), lower, upper, core);
    return { group, materials: [shade, trim, flame], born: -Infinity };
  }
  const marker = makeLantern();
  marker.group.position.set(0, 1.34, 0);
  marker.group.scale.setScalar(.8);
  stand.add(marker.group);
  const lanterns = Array.from({ length: 4 }, () => {
    const lantern = makeLantern();
    lantern.group.visible = false;
    holder.add(lantern.group);
    return lantern;
  });

  const perColony = 6;
  const positions = new Float32Array(colonies.length * perColony * 3);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage));
  const motes = new T.Points(geometry, new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(27. / -view.z, 2., 6.);
      }`,
    fragmentShader: `
      void main() {
        float glow = 1. - smoothstep(.04, .5, length(gl_PointCoord - .5));
        gl_FragColor = vec4(vec3(.66, 1.35, .77), glow * .68);
      }`
  }));
  motes.frustumCulled = false;
  motes.visible = false;
  holder.add(motes);

  const transient = new Map();
  return {
    launch(t, point) {
      const lantern = lanterns.reduce((oldest, next) => next.born < oldest.born ? next : oldest);
      lantern.born = t;
      lantern.point = point;
      lantern.group.visible = true;
      lantern.group.position.set((point?.x ?? x) + .8, (point?.y ?? height) + 1.5, point?.z ?? z);
      lantern.materials.forEach(material => { material.opacity = .85; });
    },
    flash(px, pz, time) {
      const colony = colonies.find(item => Math.hypot(item.x - px, item.z - pz) < .2);
      if (colony) transient.set(colony.id, time + 4.5);
    },
    clear() {
      transient.clear();
      for (const lantern of lanterns) {
        lantern.born = -Infinity;
        lantern.group.visible = false;
      }
    },
    update(t) {
      const lit = save?.data.zoneProgress.litMushrooms || [];
      const complete = lit.length === colonies.length;
      motes.visible = complete && !calmMotion.matches;
      colonies.forEach(({ id, x, z, material }, i) => {
        const flash = Math.max(0, Math.min(1, (transient.get(id) ?? 0) - t));
        material.emissiveIntensity = lit.includes(id)
          ? 1.5 + (calmMotion.matches ? 0 : .16 * Math.sin(t * 2 + i)) : .07 + flash * 1.5;
        if (!motes.visible) return;
        const y = ground(x, z);
        for (let j = 0; j < perColony; j++) {
          const phase = j * 2.4 + i * 1.7;
          const angle = phase + t * .46;
          const offset = (i * perColony + j) * 3;
          positions[offset] = x + Math.cos(angle) * (.38 + j * .15);
          positions[offset + 1] = y + .36 + .2 * j + .18 * Math.sin(phase + t * .75);
          positions[offset + 2] = z + Math.sin(angle) * (.38 + j * .15);
        }
      });
      if (motes.visible) geometry.attributes.position.needsUpdate = true;
      for (const { group, born, materials, point } of lanterns) {
        const age = t - born;
        const duration = calmMotion.matches ? 7 : 17;
        group.visible = age >= 0 && age < duration;
        if (!group.visible) continue;
        const distance = calmMotion.matches ? age * .16 : age;
        group.position.set((point?.x ?? x) + .8 + distance * .47, (point?.y ?? height) + 1.5 + distance * .82, (point?.z ?? z) - distance * .38);
        group.rotation.z = calmMotion.matches ? 0 : .1 * Math.sin(age * 1.6);
        const opacity = Math.min(1, .3 + age * 2, (duration - age) / 3.5);
        materials.forEach(material => { material.opacity = opacity; });
      }
    },
    stats: () => ({
      mushroomLights: colonies.filter(({ material }) => material.emissiveIntensity > 1).length,
      mushroomFireflies: motes.visible,
      skyLanterns: lanterns.filter(({ group }) => group.visible).map(({ group }) => group.position.y)
    })
  };
}
