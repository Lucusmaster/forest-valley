/**
 * secret-realm-v11-world.js
 *
 * Three.js 3D world builder for the redesigned Secret Realm V11:
 * 1. Guaranteed <22° walkable luminous stone ramps out of East, West, and South lakebed.
 * 2. East & West Hydro-Lift Geyser fountains (instant vertical escape backup).
 * 3. 3-Layer High-Visibility 3D Underwater & Surface Currents (directional chevron ribbons +
 *    240 single-draw-call surface/underwater bubbles + East Surge visible orange wave wall).
 * 4. 3D Central Plaza Floor Compass Rose (North Emerald / East Amber / West Gold / South Silver).
 * 5. West Hydraulic Elevator Mirror Raft + Cross-Cavern Golden Beam to North Echo Bell.
 */

import * as THREE from 'three';
import {
  V11_WALKABLE_RAMPS,
  V11_LAKEBED_GEYSERS,
  V11_CURRENT_CHANNELS,
  V11_LANDMARKS,
  WATER_LEVEL_Y,
} from './secret-realm-v11-blueprint.js';

export function buildSecretRealmV11World() {
  const root = new THREE.Group();
  root.name = 'SecretRealmV11World';

  // 1. Guaranteed Walkable Lakebed Stone Ramps (<22° slope, glowing guide trim)
  const rampMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.72,
    metalness: 0.1,
  });
  const trimMat = new THREE.MeshBasicMaterial({ color: 0x7ef2ff });

  for (const r of V11_WALKABLE_RAMPS) {
    const dx = r.to.x - r.from.x;
    const dy = r.to.y - r.from.y;
    const dz = r.to.z - r.from.z;
    const horiz = Math.hypot(dx, dz);
    const len = Math.hypot(horiz, dy);
    const pitch = Math.atan2(dy, horiz);
    const yaw = Math.atan2(dx, dz);

    const group = new THREE.Group();
    group.position.set(
      (r.from.x + r.to.x) * 0.5,
      (r.from.y + r.to.y) * 0.5 - 0.15,
      (r.from.z + r.to.z) * 0.5
    );
    group.rotation.y = yaw;

    const slab = new THREE.Mesh(new THREE.BoxGeometry(r.width, 0.3, len), rampMat);
    slab.rotation.x = -pitch;
    slab.receiveShadow = true;
    group.add(slab);

    // Luminous side guide rails so player immediately spots the exit ramp from the lakebed
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, len), trimMat);
      rail.position.set(side * (r.width * 0.48), 0.22, 0);
      rail.rotation.x = -pitch;
      group.add(rail);
    }
    root.add(group);
  }

  // 2. East & West Hydro-Lift Geysers (luminous upward water columns)
  const geyserMeshes = [];
  const geyserMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.52,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (const g of V11_LAKEBED_GEYSERS) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(g.radius * 0.42, g.radius * 0.65, 5.2, 16, 1, true), geyserMat);
    col.position.set(g.x, g.y + 2.6, g.z);
    col.userData.geyser = g;
    root.add(col);
    geyserMeshes.push(col);
  }

  // 3. Central Plaza 3D Floor Compass Rose (North Emerald / East Amber / West Gold / South Silver)
  const compassRose = new THREE.Group();
  compassRose.position.set(0, 0.24, 0);
  const ringGeo = new THREE.RingGeometry(5.6, 6.4, 48);
  ringGeo.rotateX(-Math.PI * 0.5);
  compassRose.add(new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
    color: 0x7ef2ff, transparent: true, opacity: 0.48, side: THREE.DoubleSide, depthWrite: false,
  })));
  const armSpecs = [
    { dx: 0, dz: -1, color: 0x34d399 }, // North
    { dx: 1, dz: 0,  color: 0xfbbf24 }, // East
    { dx: 0, dz: 1,  color: 0xcbd5e1 }, // South
    { dx: -1, dz: 0, color: 0xfef08a }, // West
  ];
  for (const a of armSpecs) {
    const cone = new THREE.ConeGeometry(0.45, 5.2, 4);
    cone.rotateX(Math.PI * 0.5);
    const m = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: a.color, transparent: true, opacity: 0.78, depthWrite: false }));
    m.rotation.y = Math.atan2(a.dx, a.dz);
    m.position.set(a.dx * 3.1, 0.02, a.dz * 3.1);
    compassRose.add(m);
  }
  root.add(compassRose);

  // 4. 3-Layer High-Visibility 3D Currents (Chevron Ribbons + 240 Bubble Particles + Surge Wave Wall)
  const ribbonMeshes = [];
  const ribbonMaterials = [];
  for (const ch of V11_CURRENT_CHANNELS) {
    const dx = ch.end.x - ch.start.x;
    const dz = ch.end.z - ch.start.z;
    const len = Math.hypot(dx, dz);
    const geo = new THREE.PlaneGeometry(ch.width, len, 4, 16);
    geo.rotateX(-Math.PI * 0.5);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uSpeed: { value: ch.baseSpeed },
        uColor: { value: new THREE.Color(ch.colorHex) },
        uSurgeColor: { value: new THREE.Color(ch.surgeColorHex) },
        uSurgeMix: { value: 0 },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `
        precision mediump float;
        uniform float uTime; uniform float uSpeed; uniform vec3 uColor; uniform vec3 uSurgeColor; uniform float uSurgeMix;
        varying vec2 vUv;
        void main(){
          float ex = smoothstep(0.0,0.22,vUv.x)*(1.0-smoothstep(0.78,1.0,vUv.x));
          float ey = smoothstep(0.0,0.12,vUv.y)*(1.0-smoothstep(0.88,1.0,vUv.y));
          float cd = abs(vUv.x - 0.5)*2.0;
          float chev = smoothstep(0.56, 0.92, sin((vUv.y*8.0 - uTime*uSpeed*0.55 - cd*1.15)*6.28318));
          vec3 col = mix(uColor, uSurgeColor, uSurgeMix);
          gl_FragColor = vec4(col*(1.0+chev*0.55), clamp((chev*0.75+0.2)*ex*ey*0.78, 0.0, 0.85));
        }
      `,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((ch.start.x + ch.end.x) * 0.5, WATER_LEVEL_Y[1] + 0.08, (ch.start.z + ch.end.z) * 0.5);
    mesh.rotation.y = Math.atan2(dx, dz);
    mesh.userData.channel = ch;
    mesh.renderOrder = 12;
    root.add(mesh);
    ribbonMeshes.push(mesh);
    ribbonMaterials.push(mat);
  }

  const perCh = 60;
  const bubbleGeo = new THREE.SphereGeometry(0.14, 6, 5);
  const bubbleMat = new THREE.MeshBasicMaterial({
    color: 0xa5f3fc, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const bubbleInst = new THREE.InstancedMesh(bubbleGeo, bubbleMat, V11_CURRENT_CHANNELS.length * perCh);
  bubbleInst.frustumCulled = false;
  bubbleInst.renderOrder = 13;
  root.add(bubbleInst);

  const seeds = [];
  for (let c = 0; c < V11_CURRENT_CHANNELS.length; c++) {
    for (let i = 0; i < perCh; i++) {
      const s = (c * 131 + i * 37) % 997;
      seeds.push({
        c,
        t0: i / perCh + (s % 13) * 0.004,
        lat: (((s * 17) % 100) / 100 - 0.5) * 0.85,
        dy: -0.12 - ((s % 10) / 10) * 1.15,
        sc: 0.65 + ((s % 7) / 7) * 0.85,
      });
    }
  }

  // Visible East Surge Wave Wall
  const surgeWall = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 1.4, 7.6, 16, 1, true, 0, Math.PI).rotateZ(Math.PI * 0.5),
    new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false })
  );
  surgeWall.visible = false;
  surgeWall.renderOrder = 14;
  root.add(surgeWall);

  // 5. Cross-Cavern Golden Beam (West Raft Mirror -> North Echo Bell)
  const beamStart = new THREE.Vector3(V11_LANDMARKS.westRaft.x, WATER_LEVEL_Y[2] + 1.5, V11_LANDMARKS.westRaft.z);
  const beamEnd = new THREE.Vector3(V11_LANDMARKS.northEcho.x, 4.5, V11_LANDMARKS.northEcho.z);
  const beamLen = beamStart.distanceTo(beamEnd);
  const westToNorthBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, beamLen, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  westToNorthBeam.position.copy(beamStart).lerp(beamEnd, 0.5);
  westToNorthBeam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), beamEnd.clone().sub(beamStart).normalize());
  westToNorthBeam.visible = false;
  root.add(westToNorthBeam);

  // 6. North Acoustic Expanding/Returning Golden Ring on MID Water
  const echoWaveRing = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1.25, 48).rotateX(-Math.PI * 0.5),
    new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.85, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  echoWaveRing.position.set(V11_LANDMARKS.northEcho.x, WATER_LEVEL_Y[1] + 0.08, V11_LANDMARKS.northEcho.z);
  echoWaveRing.visible = false;
  root.add(echoWaveRing);

  const dummy = new THREE.Object3D();

  return {
    root,
    westToNorthBeam,
    echoWaveRing,
    update(dt, clock, { waterLevelY = WATER_LEVEL_Y[1], surgePhase = 'idle', surgeProgress01 = 0, northBeamEnergized = false, echoProgress01 = null } = {}) {
      const eastSurge = surgePhase === 'surge' || surgePhase === 'warning';
      const surgeMix = surgePhase === 'surge' ? 1.0 : surgePhase === 'warning' ? 0.55 + 0.45 * Math.sin(clock * 10) : 0.0;

      for (let i = 0; i < ribbonMeshes.length; i++) {
        const mesh = ribbonMeshes[i];
        const ch = mesh.userData.channel;
        mesh.position.y = Math.max(-2.95, waterLevelY + 0.07);
        ribbonMaterials[i].uniforms.uTime.value = clock;
        const active = ch.id === 'east-surge-channel' && eastSurge;
        ribbonMaterials[i].uniforms.uSpeed.value = active ? ch.surgeSpeed : ch.baseSpeed;
        ribbonMaterials[i].uniforms.uSurgeMix.value = active ? surgeMix : 0.0;
      }

      for (let i = 0; i < seeds.length; i++) {
        const p = seeds[i];
        const ch = V11_CURRENT_CHANNELS[p.c];
        const dx = ch.end.x - ch.start.x;
        const dz = ch.end.z - ch.start.z;
        const len = Math.max(1, Math.hypot(dx, dz));
        const nx = -dz / len;
        const nz = dx / len;
        const speed = ch.id === 'east-surge-channel' && eastSurge ? ch.surgeSpeed : ch.baseSpeed;
        const t = (p.t0 + (clock * speed) / len) % 1.0;
        dummy.position.set(
          ch.start.x + dx * t + nx * (p.lat * ch.width),
          waterLevelY + p.dy + Math.sin(clock * 4 + i) * 0.12,
          ch.start.z + dz * t + nz * (p.lat * ch.width)
        );
        dummy.scale.setScalar(p.sc);
        dummy.updateMatrix();
        bubbleInst.setMatrixAt(i, dummy.matrix);
      }
      bubbleInst.instanceMatrix.needsUpdate = true;

      const eastCh = V11_CURRENT_CHANNELS[1];
      if (surgePhase === 'surge') {
        surgeWall.visible = true;
        const t = Math.max(0, Math.min(1, surgeProgress01));
        surgeWall.position.set(
          eastCh.start.x + (eastCh.end.x - eastCh.start.x) * t,
          waterLevelY + 0.65,
          eastCh.start.z + (eastCh.end.z - eastCh.start.z) * t
        );
        surgeWall.rotation.y = Math.atan2(eastCh.end.x - eastCh.start.x, eastCh.end.z - eastCh.start.z);
      } else {
        surgeWall.visible = false;
      }

      westToNorthBeam.visible = Boolean(northBeamEnergized);

      // Visual golden echo wave ring expanding to North wall (0..0.5) & returning to feet (0.5..1.0)
      if (typeof echoProgress01 === 'number' && echoProgress01 >= 0 && echoProgress01 <= 1.2) {
        echoWaveRing.visible = true;
        const radiusScale = echoProgress01 <= 0.5 ? 1 + echoProgress01 * 18 : 1 + Math.max(0, 1 - echoProgress01) * 18;
        echoWaveRing.scale.setScalar(radiusScale);
      } else {
        echoWaveRing.visible = false;
      }
    },
    dispose() {
      rampMat.dispose();
      trimMat.dispose();
      geyserMat.dispose();
      for (const m of ribbonMeshes) m.geometry.dispose();
      for (const mat of ribbonMaterials) mat.dispose();
      bubbleGeo.dispose();
      bubbleMat.dispose();
    },
  };
}
