import * as T from "three";
import { matte, part, rounded, turned } from "./sculpt-kit.js";

export function addHandpanModel(group, animated = false) {
  const blue = matte(0x294f5d, { metalness: .38, roughness: .34 });
  const bronze = matte(0xa57648, { metalness: .47, roughness: .36 });
  const rim = matte(0x4c2b24, { metalness: .35, roughness: .44 });
  const dome = turned([[0,-.075],[.12,-.072],[.23,-.057],[.295,-.026],[.321,0],[.313,.027],
    [.289,.055],[.245,.077],[.19,.089],[.12,.098],[.071,.101],[0,.102]], 48);
  part(group, dome, blue, 0, 0, 0).rotation.x = Math.PI / 2;
  part(group, new T.TorusGeometry(.318, .009, 9, 56), bronze, 0, 0, .003);
  part(group, new T.TorusGeometry(.316, .007, 8, 56), rim, 0, 0, -.017);
  const toneGeometry = rounded(), ringGeometry = new T.TorusGeometry(1, .028, 6, 22);
  const indent = matte(0x23424a, { metalness: .33, roughness: .41, emissive: 0x8effd0, emissiveIntensity: 0 });
  const keys = [], ripples = [];
  for (let i = 0; i < 15; i++) {
    const angle = i <= 9 ? (i - 1) / 9 * Math.PI * 2 : (i - 10) / 5 * Math.PI * 2 + .4;
    const radius = i === 0 ? 0 : i <= 9 ? .235 : .131;
    const x = Math.sin(angle) * radius, y = Math.cos(angle) * radius;
    const z = i === 0 ? .11 : i <= 9 ? .079 : .1;
    const r = i === 0 ? .073 : i <= 9 ? .049 : .027;
    const ring = part(group, ringGeometry, bronze, x, y, z - .007, r, r * .73, r);
    ring.rotation.z = -angle;
    const tone = part(group, toneGeometry, animated ? indent.clone() : indent, x, y, z - .008, r * .88, r * .65, i === 0 ? .033 : .008);
    tone.rotation.z = -angle;
    keys.push(tone);
    if (animated) {
      const halo = part(group, ringGeometry, new T.MeshBasicMaterial({
        color: i % 2 ? 0xa1ffe0 : 0xffdb96, transparent: true, opacity: 0, depthWrite: false,
        blending: T.AdditiveBlending,
      }), x, y, z + .027, r, r, r);
      halo.visible = false;
      ripples.push({ halo, r });
    }
  }
  return { keys, ripples };
}

