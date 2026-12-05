import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshLambertMaterial } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ground, lakePavilion, riverHalfWidth, riverX } from "./terrain.js";

export function createZoneProxies(tracked) {
  const bamboo = new Group(), moon = new Group();
  bamboo.name = "Bamboo Gorge fog silhouette";
  moon.name = "Moon Lake fog silhouette";
  const stone = new MeshLambertMaterial({ color: "#596f71" });
  const roof = new MeshLambertMaterial({ color: "#465e61" });
  const culm = new MeshLambertMaterial({ color: "#52716a" });
  const box = new BoxGeometry(), stem = new CylinderGeometry(.55, 1, 1, 3, 1, true);
  const eave = new CylinderGeometry(.35, 1, 1, 4, 1, true);
  for (const resource of [stone, roof, culm]) tracked.add(resource);
  function place(group, geometry, material, x, y, z, width, height, depth, yaw = 0) {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    mesh.rotation.y = yaw;
    group.add(mesh);
    return mesh;
  }
  const { x, y, z } = lakePavilion;
  place(moon, box, stone, x, y - .12, z, 5.1, .32, 5.1);
  for (const dx of [-1.8, 1.8]) for (const dz of [-1.8, 1.8]) {
    place(moon, box, stone, x + dx, y + 1.2, z + dz, .22, 2.4, .22);
  }
  place(moon, eave, roof, x, y + 2.69, z, 4.6, .72, 4.6, Math.PI / 4);
  place(moon, box, stone, x, y + 3.18, z, 2.05, .61, 2.05);
  place(moon, eave, roof, x, y + 3.74, z, 2.8, .64, 2.8, Math.PI / 4);
  const towerX = 26.5, towerZ = 101, base = ground(towerX, towerZ);
  place(moon, box, stone, towerX, base + .18, towerZ, 2.9, .36, 2.9);
  for (let floor = 0; floor < 5; floor++) {
    const width = 1.9 - floor * .22;
    place(moon, box, stone, towerX, base + .78 + floor, towerZ, width, .9, width);
    place(moon, eave, roof, towerX, base + 1.29 + floor, towerZ, width * 1.1, .31, width * 1.1, Math.PI / 4);
  }
  for (let index = 0; index < 18; index++) {
    const depth = 45 + index * 1.72;
    const side = index % 2 ? 1 : -1;
    const offset = riverX(depth) - riverHalfWidth(depth) - 4 + side * (2.3 + index % 3);
    const height = 3.2 + index % 4 * .45;
    const leaf = place(bamboo, stem, culm, offset, ground(offset, depth) + height * .5, depth, .47, height, .38);
    leaf.rotation.z = side * .09;
  }
  for (const [group, materials] of [[moon, [stone, roof]], [bamboo, [culm]]]) {
    const parts = [...group.children];
    group.clear();
    for (const material of materials) {
      const geometries = parts.filter(mesh => mesh.material === material).map(mesh => {
        mesh.updateMatrix();
        return mesh.geometry.clone().applyMatrix4(mesh.matrix);
      });
      const geometry = mergeGeometries(geometries);
      for (const part of geometries) part.dispose();
      tracked.add(geometry);
      group.add(new Mesh(geometry, material));
    }
  }
  for (const primitive of [box, stem, eave]) primitive.dispose();
  return { bamboo, moon };
}
