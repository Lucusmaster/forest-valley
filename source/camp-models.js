import * as T from "three";
import { fitModel } from "./scene-model-placement.js";
import { registerAttachedLight } from "./light-pool.js";
import { matte, part, rounded, sculpture, stroke, turned } from "./sculpt-kit.js";
import { freezeLocalTransform, mergeRigidParts } from "./static-meshes.js";

export function campStump(root, material, tracked, width, height) {
  const bark = material;
  const wood = matte(0xc3996b, { vertexColors: true });
  const rings = matte(0x8b6544, { roughness: .91 });
  const profile = [[0,0],[.75,0],[.95,.055],[1,.14],[.95,.24],[.85,.60],
    [.92,.84],[.9,.93],[.884,.963],[.859,.99],[.83,1],[0,1]];
  const base = turned(profile, 32);
  const p = base.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const angle = Math.atan2(p.getZ(i),p.getX(i));
    const barkRidge = 1 + .035*Math.sin(angle*13) + .026*Math.sin(angle*7 + p.getY(i)*3);
    p.setXYZ(i, p.getX(i)*barkRidge, p.getY(i), p.getZ(i)*barkRidge);
  }
  base.computeVertexNormals();
  part(root, base, bark, 0,0,0,width,height,width*.91);
  const top = turned([[0,0],[.83,0],[.86,.01],[.82,.023],[.74,.025],[.63,.026],[0,.026]], 64);
  const face = top.attributes.position;
  for (let i = 0; i < face.count; i++) {
    const x = face.getX(i), z = face.getZ(i), y = face.getY(i);
    if (y < .023) continue;
    const angle = Math.atan2(z, x);
    const crack = Math.pow(Math.max(0, Math.cos(angle * 11 + .7 * Math.sin(angle * 3))), 14);
    const rim = T.MathUtils.smoothstep(Math.hypot(x, z), .63, .82);
    face.setY(i, y - crack * rim * .0035);
  }
  top.computeVertexNormals();
  sculpture(top);
  part(root, top, wood, 0,height-.016,0,width,1,width*.91);
  for (let i=1;i<=7;i++) {
    const radius = width * (.09+i*.091), line = [];
    for (let j=0;j<24;j++) {
      const a = j/24*Math.PI*2, r=radius*(1+.035*Math.sin(a*3+i*.4)+.02*Math.sin(a*5));
      line.push(new T.Vector3(.019+Math.sin(a)*r,height+.012,Math.cos(a)*r*.89));
    }
    part(root,new T.TubeGeometry(new T.CatmullRomCurve3(line,true),36,.0045,4,true),rings,0,0,0);
  }
  mergeRigidParts(root, root.children.slice(), tracked);
  const fallbackParts = root.children.slice();
  return source => {
    const model = fitModel(source, [2 * width, height, 1.82 * width]);
    if (!model) return;
    for (const part of fallbackParts) part.visible = false;
    root.add(model);
  };
}

export function forageModels(tracked) {
  const orb = rounded(), paint = color => matte(color,{vertexColors:true});
  const stone = paint(0x7c9a9f), stoneEdge = paint(0xbbc5bb);
  const stem = matte(0xffe9c2), flake = paint(0x975b3c), dark = paint(0x614331);
  const pineScale = paint(0xb6784e), wood = matte(0xbb9468), woodLight = paint(0xd8bb90);
  const pink = matte(0xffffff,{side:T.DoubleSide,vertexColors:true});
  const feather = matte(0xffffff,{side:T.DoubleSide,vertexColors:true,roughness:.62});
  const crystal = matte(0x93e1c5,{roughness:.22,metalness:.12,emissive:0x58cbaa,emissiveIntensity:.12,transparent:true,opacity:.84,depthWrite:false});
  const quartz = turned([[0,0],[.85,0],[1,.17],[1,.76],[.79,.88],[0,1]],6);

  function membrane(vane) {
    const points=[], colors=[], indices=[];
    const base=new T.Color(vane?0xfff7e9:0xf6a1b6), tint=new T.Color(vane?0xbebbc5:0xb84b7f), pigment=new T.Color();
    for (let row=0;row<=18;row++) for (let col=0;col<=10;col++) {
      const u=row/18, v=col/5-1;
      const width = Math.sin(u*Math.PI)**.76 * (vane?.074:.117);
      const side = v * width * (vane?(v<0?.7:1):1);
      const crease = vane?.027*Math.sin(u*2.2):.046*Math.sin(u*2.6);
      const edge= Math.abs(v);
      const curl = (vane?.013:.047) * edge*edge * Math.sin(u*Math.PI*.93);
      const barb = vane ? Math.sin(row*16.4+v*8)*.065 : Math.sin(v*9+u*11)*.034;
      points.push((u-.5)*(vane?.49:.31)+side*u*.29,
        crease+curl+barb*.034, side + Math.sin(u*2.5)*.074);
      pigment.copy(base).lerp(tint,Math.max(0,.48*(1-u)**2+edge*.25+barb));
      colors.push(pigment.r,pigment.g,pigment.b);
      if (row<18 && col<10) {
        const i=row*11+col;
        indices.push(i,i+1,i+11,i+1,i+12,i+11);
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(points,3));
    g.setAttribute("color",new T.Float32BufferAttribute(colors,3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }
  const petalGeometry=membrane(false), vaneGeometry=membrane(true);
  return {
    crystal, add(id, root) {
      if (id==="flat-stone") {
        part(root,orb,stone,0,.063,0,.20,.062,.144).rotation.set(.16,-.32,.10);
        part(root,orb,stoneEdge,-.04,.017,.022,.185,.037,.126).rotation.y=.28;
      } else if (id==="petal") {
        part(root,petalGeometry,pink,0,.025,0).rotation.y=-.28;
        part(root,petalGeometry,pink,-.08,.039,-.035,.81,.69,.74).rotation.y=2.5;
      } else if (id==="feather") {
        part(root,vaneGeometry,feather,0,.039,-.032).rotation.z=.15;
        stroke(root,stem,[[-.277,.015,-.032],[-.12,.043,-.001],[.048,.065,.029],[.245,.107,.013]],.0045,18);
        for (let i=1;i<13;i++) {
          const f=i/13, x=(f-.5)*.46, w=.057*Math.sin(f*Math.PI);
          stroke(root,stem,[[x,.035+.057*f,.031],[x+.025,.035+.057*f,.031+w*.46],
            [x+.049,.041+.059*f,.033+w]],.00145,3,4);
        }
      } else if (id==="pinecone") {
        part(root,orb,dark,0,.12,0,.086,.121,.079).rotation.z=-.31;
        for (let row=0;row<6;row++) {
          const radius=Math.sin((row+1)/7*Math.PI)*.081;
          for (let i=0;i<6;i++) {
            const a=i*Math.PI/3+row*.43;
            const scale=part(root,orb,i%3?pineScale:flake,Math.cos(a)*radius-(row-2)*.009,
              .044+row*.031,Math.sin(a)*radius,.046,.019,.024);
            scale.rotation.set(0,-a, .38);
          }
        }
      } else if (id==="driftwood") {
        stroke(root,wood,[[-.223,.057,.044],[-.11,.071,.019],[.027,.102,-.007],[.187,.08,-.052]],.034);
        stroke(root,wood,[[-.018,.095,-.002],[.062,.109,.054],[.136,.092,.102]],.023);
        const end=part(root,orb,woodLight,.187,.08,-.052,.013,.033,.035);
        end.rotation.y=.17;
        part(root,orb,dark,-.049,.104,.009,.025,.007,.016);
        stroke(root,stem,[[-.185,.081,.041],[-.047,.114,.013],[.134,.108,-.041]],.0027,12);
      } else {
        for (const [x,y,z,r,h,tilt] of [[-.065,.022,-.012,.057,.202,.37],[.016,.012,.009,.071,.292,-.13],[.081,.011,.032,.053,.173,-.55]]) {
          part(root,quartz,crystal,x,y,z,r,h,r).rotation.set(.12,.26,tilt);
        }
        part(root,orb,stone,0,.025,0,.137,.032,.099);
      }
      mergeRigidParts(root,root.children.filter(p => !p.material.transparent),tracked);
      for (const p of root.children) if (p.material.transparent) freezeLocalTransform(p);
    },
  };
}

export function addCampfire(fire, tracked, orb, wood, bark, lightPool) {
  const logBark = bark.clone();
  logBark.onBeforeCompile = bark.onBeforeCompile;
  logBark.customProgramCacheKey = bark.customProgramCacheKey;
  logBark.vertexColors = true;
  logBark.emissive.setHex(0x3a1204);
  logBark.emissiveIntensity = .45;
  tracked.add(logBark);
  const charcoal = matte(0x463637);
  const coal = matte(0x3e3131,{emissive:0xff4819,emissiveIntensity:0});
  for (let i=0;i<5;i++) {
    const a=i*2.4, x=Math.cos(a)*.43, z=Math.sin(a)*.43, y=.12+i*.027;
    const log = stroke(fire,logBark,[[-x,y,-z],[-x*.1,y+.033,-z*.18],[x,y+.07,z]],.060+i%2*.009,10,9);
    const pos = log.geometry.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let vertex = 0; vertex < pos.count; vertex++) {
      const distance = Math.hypot(pos.getX(vertex), pos.getZ(vertex));
      const unburnt = T.MathUtils.smoothstep(distance, .10, .28);
      colors.set([.055 + .945 * unburnt, .035 + .965 * unburnt, .028 + .972 * unburnt], vertex * 3);
    }
    log.geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
    const tip=part(fire,orb,wood,x,y+.07,z,.018,.056,.056);
    tip.rotation.y=-a;
    part(fire,orb,charcoal,-x*.35,y+.046,-z*.35,.082,.067,.078);
  }
  for (let i=0;i<12;i++) {
    const a=i*2.4, radius=.07+.18*(i%5)/4;
    part(fire,orb,coal,Math.sin(a)*radius,.095+Math.cos(a)*.016,Math.cos(a)*radius,.083,.043,.070);
  }
  const flameGeo = new T.PlaneGeometry(.94,1.13,1,12).translate(0,.565,0);
  const shared = { clock:{value:0}, wind:{value:0}, strength:{value:0} };
  const fireMat = new T.ShaderMaterial({
    side:T.DoubleSide, transparent:true, depthWrite:false, blending:T.AdditiveBlending, uniforms:shared,
    vertexShader:`
      uniform float clock, wind;
      varying vec2 coords;
      void main() {
        coords=uv;
        vec3 p=position;
        p.x += uv.y*uv.y*(.10*sin(clock*2.5) + wind*.12);
        gl_Position=projectionMatrix * modelViewMatrix * vec4(p,1.);
      }`,
    fragmentShader:`
      uniform float clock, strength;
      varying vec2 coords;
      float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p) {
        vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
      }
      void main() {
        float y=coords.y, x=coords.x-.5;
        float broad=noise(vec2(x*6.,y*3.-clock*2.2));
        float lick=noise(vec2(x*14.+broad,y*7.-clock*4.4));
        float w=mix(.43,.029,pow(y,.69))*(.66+broad*.53);
        float shell=(1.-smoothstep(w*.42,w,abs(x+(broad-.5)*y*.32)));
        float outer=shell*smoothstep(.12,.62,(1.-y)*.77+lick*.49)*sin(y*3.1416);
        float inner=(1.-smoothstep(.015,w*.69,abs(x-(lick-.5)*.09*y)))*(1.-smoothstep(.12,.72,y))*smoothstep(0.,.11,y);
        vec3 flameColor=mix(vec3(1.,.71,.26),vec3(1.,.082,.009),smoothstep(.11,.84,y));
        gl_FragColor=vec4(flameColor*outer+vec3(1.,.79,.46)*inner*.57,strength*(outer*.72+inner*.33));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const flames = [part(fire,flameGeo,fireMat,0,.17,0),part(fire,flameGeo,fireMat,0,.17,0,.92,.91,1)];
  fireMat.name = "Campfire two-layer noise";
  let flameDrawn = false, embersDrawn = false;
  flames[0].onAfterRender = () => { flameDrawn = true; };
  flames[1].rotation.y=Math.PI/2;
  for (const mesh of flames) freezeLocalTransform(mesh);
  const embersGeo=new T.BufferGeometry();
  const count=32;
  embersGeo.setAttribute("position",new T.Float32BufferAttribute(
    Array.from({length:count},(_,i)=>[i/count,(i*.618034)%1,(i*.82431)%1]).flat(),3));
  const emberMat=new T.ShaderMaterial({
    transparent:true, depthWrite:false, blending:T.AdditiveBlending, uniforms:shared,
    vertexShader:`
      uniform float clock,wind;
      varying float glow;
      void main() {
        float p=fract(position.x+clock*(.21+position.z*.11)), a=position.y*34.+p*7.;
        float r=.05+p*.37;
        vec3 pos=vec3(sin(a)*r+wind*p*p*.39,.18+p*(1.15+.78*position.z),cos(a)*r+p*.17);
        vec4 v=modelViewMatrix*vec4(pos,1.);
        glow=sin(p*3.14159)*(1.-p)*(.62+.38*sin(a*4.)*sin(a*4.));
        gl_PointSize=clamp((8.+position.z*14.)/max(-v.z,.6),1.,8.);
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      uniform float strength;
      varying float glow;
      void main() {
        float d=length(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4(1.,.48+.5*max(0.,1.-d),.16+.25*max(0.,1.-d),strength*glow*pow(max(0.,1.-d),1.6));
      }`,
  });
  const embers=new T.Points(embersGeo,emberMat);
  embers.frustumCulled=false;
  emberMat.name = "Campfire drifting sparks";
  embers.onAfterRender = () => { embersDrawn = true; };
  freezeLocalTransform(embers);
  fire.add(embers);
  for (const resource of [embersGeo,emberMat,flameGeo,fireMat]) tracked.add(resource);
  let lightIntensity = 0;
  let modelEmber;
  let modelEmberIntensity = 0;
  registerAttachedLight(lightPool, fire, "camp-fire", [0, .74, 0], 0xffa958, 6, () => lightIntensity);
  return {
    setModel(source, fallback) {
      const model = fitModel(source, [1.8, .31, 1.8]);
      if (!model) return;
      model.traverse(part => {
        if (part.isMesh && part.material.name === "EmberBed") modelEmber = part.material;
      });
      if (modelEmber) {
        modelEmberIntensity = modelEmber.emissiveIntensity;
        modelEmber.emissiveIntensity = modelEmberIntensity * shared.strength.value;
      }
      for (const part of fallback) part.visible = false;
      fire.add(model);
    },
    update(t,dt,lit,wind,reduced) {
      const target=lit?1:0;
      shared.strength.value=T.MathUtils.clamp(shared.strength.value+Math.sign(target-shared.strength.value)*Math.min(dt*1.75,Math.abs(target-shared.strength.value)),0,1);
      const heat=shared.strength.value;
      shared.clock.value=reduced?0:t;
      shared.wind.value=reduced?0:wind;
      flames[0].visible=flames[1].visible=embers.visible=heat>.005;
      coal.emissiveIntensity=heat*(.68+(reduced?0:.14*Math.sin(t*4.1)));
      if (modelEmber) modelEmber.emissiveIntensity = heat * modelEmberIntensity;
      lightIntensity=heat*(5.1+(reduced?0:.64*Math.sin(t*6.2)+.31*Math.sin(t*11.1)));
    },
    stats:()=>({ strength:shared.strength.value, flameShader:flames[0].visible&&flames[0].material.isShaderMaterial,
      embers:embers.visible?embers.geometry.attributes.position.count:0, drawn:flameDrawn&&embersDrawn }),
  };
}

