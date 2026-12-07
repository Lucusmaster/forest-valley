import * as T from "three";
import { ground, rng } from "./terrain.js";
import { matte, part, rounded, sculpture, stroke } from "./sculpt-kit.js";
import { mergeRigidParts, freezeLocalTransform } from "./static-meshes.js";

export const dandelionClusters = [[-42.9,25.9],[-29.5,21.1],[-21.6,22.45],[-15.8,-41.8],[33.4,-30.1],[37.85,-37.4]];

export function addDandelions(scene, tracked, reducedMotion, mobile) {
  const random = rng(12593), group = new T.Group();
  const orb = mobile ? sculpture(new T.SphereGeometry(1, 8, 5)) : rounded();
  const tuft = mobile ? new T.IcosahedronGeometry(1) : new T.SphereGeometry(1,8,5);
  const leaf = matte(0x567447, {vertexColors:true}), seed = matte(0xbba17e);
  const puff = new T.MeshBasicMaterial({color:0xfff5e0});
  const clusters = dandelionClusters.map(([x,z]) => ({ x,z,y:ground(x,z)+.45, nextAt:0 }));
  for (const {x,z} of clusters) for (let i=0;i<5;i++) {
    const px=x+(random()-.5)*1.5, pz=z+(random()-.5)*1.35, y=ground(px,pz);
    const h=.28+random()*.3, tilt=(random()-.5)*.15;
    stroke(group,leaf,[[px,y,pz],[px+tilt*.4,y+h*.57,pz],[px+tilt,y+h,pz]],.009,7,5);
    part(group,orb,leaf,px-.092,y+.11,pz,.122,.022,.045).rotation.z=.45;
    part(group,orb,leaf,px+.078,y+.105,pz+.031,.113,.026,.047).rotation.z=-.42;
    part(group,orb,seed,px+tilt,y+h,pz,.04,.043,.04);
    for(let j=0;j<17;j++) {
      const ratio=(j+.5)/17, a=j*2.39996, v=Math.sqrt(1-(2*ratio-1)**2);
      const sx=Math.cos(a)*v, sy=2*ratio-1, sz=Math.sin(a)*v;
      const tip=part(group,tuft,puff,px+tilt+sx*.072,y+h+sy*.072,pz+sz*.072,.026,.012,.026);
      tip.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP,new T.Vector3(sx,sy,sz));
    }
  }
  mergeRigidParts(group,group.children.slice(),tracked);
  freezeLocalTransform(group);
  scene.add(group);

  const max=96, position=new Float32Array(max*3), life=new Float32Array(max).fill(-Infinity);
  const birth=new T.BufferAttribute(life,1).setUsage(T.DynamicDrawUsage);
  const origin=new T.BufferAttribute(position,3).setUsage(T.DynamicDrawUsage);
  const shape=new T.Float32BufferAttribute(Array.from({length:max},()=>[random(),random(),random()]).flat(),3);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",origin);
  geometry.setAttribute("born",birth);
  geometry.setAttribute("seed",shape);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{clock:{value:0}, breeze:{value:1}, calm:{value:0}},
    vertexShader:`
      uniform float clock,breeze,calm;
      attribute float born;
      attribute vec3 seed;
      varying float shimmer,angle;
      void main() {
        float age=clock-born;
        if(age<0. || age>4.) { gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=1.; shimmer=0.; return; }
        float t=age*mix(1.,.43,calm);
        float phase=seed.x*6.28+t*(1.55+seed.y);
        float wheel=(.19+seed.y*.43)*t;
        vec3 p=position+vec3(wheel*sin(phase) + t*breeze*.36,
          t*(.16+seed.z*.20)+.11*sin(phase)*t,wheel*cos(phase)-t*breeze*.13);
        vec4 v=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp((18.+seed.x*19.)/max(-v.z,.55),1.5,10.);
        shimmer=smoothstep(0.,.28,age)*(1.-smoothstep(1.3,4.,age));
        angle=phase;
      }`,
    fragmentShader:`
      varying float shimmer,angle;
      void main() {
        vec2 uv=gl_PointCoord-.5;
        vec2 p=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*uv;
        float radius=length(p);
        float halo=pow(max(0.,1.-radius*2.),1.6);
        float spoke=.47+.53*pow(abs(cos(atan(p.y,p.x)*4.)),2.);
        gl_FragColor=vec4(.99,.97,.89,shimmer*halo*spoke);
      }`,
  });
  const pool=new T.Points(geometry,material);
  pool.frustumCulled=false;
  pool.visible=false;
  freezeLocalTransform(pool);
  scene.add(pool);
  tracked.add(geometry);
  tracked.add(material);
  let issued=0, spawned=0, until=-Infinity;
  return {
    update(t,x,z,speed,wind) {
      const calm=reducedMotion.matches;
      for (const c of clusters) {
        if (t<c.nextAt) continue;
        const d2=(x-c.x)**2+(z-c.z)**2;
        if (!(d2<2.6**2 && speed>.6) && !(wind>1.65 && d2<15**2)) continue;
        c.nextAt=t+(calm?8:4.8)+random()*2;
        const count=calm?5:wind>1.65?21:15;
        for(let i=0;i<count;i++) {
          const n=issued++%max;
          origin.setXYZ(n,c.x+(random()-.5)*1.1,c.y+random()*.25,c.z+(random()-.5)*1.1);
          birth.setX(n,t+random()*.38);
        }
        spawned+=count;
        origin.needsUpdate=birth.needsUpdate=true;
        until=t+4.38;
      }
      pool.visible=t<until;
      material.uniforms.clock.value=t;
      material.uniforms.breeze.value=wind;
      material.uniforms.calm.value=Number(calm);
    },
    stats:()=>({ spawned, active:pool.visible ? life.reduce((count,t)=>{
      const age=material.uniforms.clock.value-t;
      return count+Number(age>=0 && age<=4);
    },0):0 }),
  };
}

