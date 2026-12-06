import{B as Ge,E as m,Fa as O,Ga as Fe,Ha as ct,Ja as ut,Ka as mt,La as Oe,Ma as Q,N as at,O as C,U as h,V as L,X as R,_ as fe,cb as ft,e as I,fb as dt,g as Y,ja as st,ka as nt,ua as lt,va as E,wa as Le,za as Be}from"./chunk-HXGXBFQC.js";import"./chunk-LLVXWM5I.js";var ht="xinyu-forest-valley-secret-realm-v1",N={0:-4.2,1:0,2:6.5},B={cycleSec:45,warningLeadSec:8,waveDurationSec:5.5};function Gt(){return{unlocked:!1,waterLevel:1,mirrorAngles:[0,45,90,180,225,315],litBraziers:[],sealsUnlocked:{eastTide:!1,westMist:!1,northEcho:!1},starChamberOpened:!1,climaxCompleted:!1,lanternUpgraded:!1,surgeTimer:0,lastSafeAnchor:"entry_ledge"}}var de=class{constructor({storage:r=null,onChange:i=null}={}){this.storage=r??(typeof localStorage<"u"?localStorage:null),this.onChange=i,this.state=this.load()}load(){let r=Gt();if(!this.storage)return r;try{let i=this.storage.getItem(ht);if(!i)return r;let a=JSON.parse(i);return{...r,...a,mirrorAngles:Array.isArray(a.mirrorAngles)&&a.mirrorAngles.length===6?a.mirrorAngles.map(c=>(Math.round(Number(c)||0)%360+360)%360):r.mirrorAngles,litBraziers:Array.isArray(a.litBraziers)?[...new Set(a.litBraziers)]:[],sealsUnlocked:{...r.sealsUnlocked,...a.sealsUnlocked||{}},surgeTimer:0}}catch{return r}}save(){if(this.storage)try{let{surgeTimer:r,...i}=this.state;this.storage.setItem(ht,JSON.stringify(i))}catch{}}emit(r,i={}){this.save(),typeof this.onChange=="function"&&this.onChange(r,this.state,i)}unlockEntrance(){return this.state.unlocked?!1:(this.state.unlocked=!0,this.emit("unlock"),!0)}setWaterLevel(r,{fromRemote:i=!1}={}){let a=Math.max(0,Math.min(2,Math.round(r)));return a===this.state.waterLevel?!1:(this.state.waterLevel=a,a!==0&&(this.state.surgeTimer=0),this.emit("water",{level:a,targetY:N[a],fromRemote:i}),!0)}stepWaterLevel(r){return this.setWaterLevel(this.state.waterLevel+(r>=0?1:-1))}rotateMirror(r,i=15,{absoluteAngle:a=null,fromRemote:c=!1}={}){if(r<0||r>=this.state.mirrorAngles.length)return!1;let T=a!==null?(Math.round(a)%360+360)%360:((this.state.mirrorAngles[r]+i)%360+360)%360;return T===this.state.mirrorAngles[r]?!1:(this.state.mirrorAngles[r]=T,this.emit("mirror",{mirrorId:r,angle:T,fromRemote:c}),!0)}lightBrazier(r,{fromRemote:i=!1}={}){if(!r)return!1;let a=!this.state.litBraziers.includes(r);return a&&this.state.litBraziers.push(r),i||(this.state.lastSafeAnchor=r),a&&this.emit("brazier",{brazierId:r,fromRemote:i}),a}unlockSeal(r,{fromRemote:i=!1}={}){if(!Object.hasOwn(this.state.sealsUnlocked,r)||this.state.sealsUnlocked[r])return!1;this.state.sealsUnlocked[r]=!0;let a=this.areAllSealsUnlocked();return this.emit("seal",{seal:r,allUnlocked:a,fromRemote:i}),!0}areAllSealsUnlocked(){let r=this.state.sealsUnlocked;return!!(r.eastTide&&r.westMist&&r.northEcho)}openStarChamber({fromRemote:r=!1}={}){return this.state.starChamberOpened?!1:(this.state.starChamberOpened=!0,this.emit("star-chamber",{fromRemote:r}),!0)}completeClimax(){return this.state.climaxCompleted?!1:(this.state.climaxCompleted=!0,this.state.lanternUpgraded=!0,this.emit("climax-complete"),!0)}applyRemoteSnapshot(r){if(!(!r||typeof r!="object")){if((r.waterLevel===0||r.waterLevel===1||r.waterLevel===2)&&(this.state.waterLevel=r.waterLevel),Array.isArray(r.mirrorAngles)&&r.mirrorAngles.length===6&&(this.state.mirrorAngles=[...r.mirrorAngles]),Array.isArray(r.litBraziers))for(let i of r.litBraziers)this.state.litBraziers.includes(i)||this.state.litBraziers.push(i);if(r.sealsUnlocked)for(let i of Object.keys(this.state.sealsUnlocked))r.sealsUnlocked[i]===!0&&(this.state.sealsUnlocked[i]=!0);r.starChamberOpened&&(this.state.starChamberOpened=!0),this.emit("remote-snapshot")}}tickSurge(r){if(this.state.waterLevel!==0)return this.state.surgeTimer=0,{phase:"idle",warning01:0,waveProgress:0};let i=B.cycleSec+B.waveDurationSec;this.state.surgeTimer=(this.state.surgeTimer+r)%i;let a=this.state.surgeTimer;if(a>=B.cycleSec)return{phase:"surge",warning01:1,waveProgress:(a-B.cycleSec)/B.waveDurationSec};let c=B.cycleSec-B.warningLeadSec;return a>=c?{phase:"warning",warning01:(a-c)/B.warningLeadSec,waveProgress:0}:{phase:"calm",warning01:0,waveProgress:0}}};var ee=`
float vfxHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float vfxNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(vfxHash(i + vec2(0.0, 0.0)), vfxHash(i + vec2(1.0, 0.0)), u.x),
    mix(vfxHash(i + vec2(0.0, 1.0)), vfxHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
`;function pt(){return new R({transparent:!0,depthWrite:!1,side:I,uniforms:{uTime:{value:0},uTint:{value:new C(5425384)},uFoamColor:{value:new C(14350079)}},vertexShader:`
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec3 pos = position;
        pos.z += sin(uv.y * 12.0 - uTime * 5.2 + uv.x * 6.0) * 0.08;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,fragmentShader:`
      ${ee}
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform vec3 uTint;
      uniform vec3 uFoamColor;
      void main() {
        float n1 = vfxNoise(vec2(vUv.x * 9.0, vUv.y * 5.0 + uTime * 2.1));
        float n2 = vfxNoise(vec2(vUv.x * 18.0 + 3.1, vUv.y * 10.0 + uTime * 3.8));
        float streaks = smoothstep(0.32, 0.85, n1 * 0.65 + n2 * 0.35);
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 2.2);
        float edgeFade = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.84, vUv.y)
                       * smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        vec3 col = mix(uTint, uFoamColor * 1.35, clamp(streaks * 0.65 + fresnel * 0.7, 0.0, 1.0));
        float alpha = (0.34 + streaks * 0.38 + fresnel * 0.25) * edgeFade;
        gl_FragColor = vec4(col, alpha);
      }
    `})}function Ie({color:w=16773583,intensity:r=1.35,speed:i=.35}={}){return new R({transparent:!0,depthWrite:!1,blending:Y,side:I,uniforms:{uTime:{value:0},uColor:{value:new C(w)},uIntensity:{value:r},uSpeed:{value:i}},vertexShader:`
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,fragmentShader:`
      ${ee}
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uSpeed;
      void main() {
        float softEdge = pow(abs(dot(normalize(vNormalW), normalize(vViewDir))), 1.8);
        float endFade = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        float dust = vfxNoise(vec2(vUv.x * 7.0, vUv.y * 4.5 - uTime * uSpeed));
        float mote = smoothstep(0.55, 0.92, dust) * 0.35 + 0.65;
        float alpha = softEdge * endFade * mote * 0.34;
        gl_FragColor = vec4(uColor * uIntensity, alpha);
      }
    `})}function gt(w,r=null){let i=r??{uRevealAlpha:{value:0},uBlinkWarn:{value:0},uTime:{value:0}};return w.transparent=!0,w.customProgramCacheKey=()=>"secret-realm-lantern-dissolve-v2",w.onBeforeCompile=a=>{a.uniforms.uRevealAlpha=i.uRevealAlpha,a.uniforms.uBlinkWarn=i.uBlinkWarn,a.uniforms.uTime=i.uTime,a.vertexShader=a.vertexShader.replace("#include <common>",`#include <common>
varying vec3 vDissolveWorld;`).replace("#include <worldpos_vertex>",`#include <worldpos_vertex>
vDissolveWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`),a.fragmentShader=a.fragmentShader.replace("#include <common>",`#include <common>
        ${ee}
        varying vec3 vDissolveWorld;
        uniform float uRevealAlpha;
        uniform float uBlinkWarn;
        uniform float uTime;`).replace("#include <dithering_fragment>",`float n = vfxNoise(vDissolveWorld.xz * 1.45 + vDissolveWorld.y * 0.6);
        float threshold = 1.0 - uRevealAlpha;
        if (n < threshold) discard;
        float edgeBand = 1.0 - smoothstep(threshold, threshold + 0.09, n);
        float warnPulse = 1.0 + uBlinkWarn * (0.45 + 0.55 * sin(uTime * 22.0));
        gl_FragColor.rgb += vec3(0.45, 1.85, 2.25) * edgeBand * warnPulse;
        #include <dithering_fragment>`)},w.userData.dissolveUniforms=i,w}function wt(){return new R({transparent:!0,depthWrite:!1,blending:Y,side:I,uniforms:{uTime:{value:0},uDarkReveal:{value:0},uWindStrength:{value:0},uColor:{value:new C(5436159)}},vertexShader:`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      varying vec2 vUv;
      uniform float uTime;
      uniform float uDarkReveal;
      uniform float uWindStrength;
      uniform vec3 uColor;
      void main() {
        float flow = sin((vUv.x * 10.0 - uTime * (2.5 + uWindStrength * 5.0)) * 3.14159) * 0.5 + 0.5;
        float core = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
        float ends = smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
        float alpha = core * ends * (0.25 + flow * 0.75) * uDarkReveal * (0.35 + uWindStrength * 0.65);
        gl_FragColor = vec4(uColor * 1.4, alpha);
      }
    `})}function Tt(w=3725813){return new R({transparent:!0,depthWrite:!1,blending:Y,side:I,uniforms:{uProgress:{value:0},uColor:{value:new C(w)}},vertexShader:`
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,fragmentShader:`
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      uniform float uProgress;
      uniform vec3 uColor;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 3.2);
        float fade = (1.0 - uProgress) * smoothstep(0.0, 0.08, uProgress);
        gl_FragColor = vec4(uColor * 1.9, rim * fade * 0.9);
      }
    `})}function yt(w,r){return w.customProgramCacheKey=()=>"secret-realm-sonar-scan-v2",w.onBeforeCompile=i=>{i.uniforms.uSonarOrigin=r.uSonarOrigin,i.uniforms.uSonarRadius=r.uSonarRadius,i.uniforms.uSonarStrength=r.uSonarStrength,i.vertexShader=i.vertexShader.replace("#include <common>",`#include <common>
varying vec3 vSonarWorld;`).replace("#include <worldpos_vertex>",`#include <worldpos_vertex>
vSonarWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`),i.fragmentShader=i.fragmentShader.replace("#include <common>",`#include <common>
        varying vec3 vSonarWorld;
        uniform vec3 uSonarOrigin;
        uniform float uSonarRadius;
        uniform float uSonarStrength;`).replace("#include <dithering_fragment>",`if (uSonarStrength > 0.005) {
          float dist = distance(vSonarWorld, uSonarOrigin);
          float band = 1.0 - smoothstep(0.0, 0.95, abs(dist - uSonarRadius));
          float grid = smoothstep(0.86, 0.98, abs(sin(vSonarWorld.y * 3.14159)));
          gl_FragColor.rgb += vec3(0.28, 1.45, 1.85) * band * (0.45 + grid * 0.85) * uSonarStrength;
        }
        #include <dithering_fragment>`)},w}function xt(){return new R({transparent:!0,depthWrite:!1,side:I,uniforms:{uTime:{value:0},uOpacity:{value:0}},vertexShader:`
      varying vec2 vUv;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float crest = smoothstep(0.4, 1.0, uv.y);
        pos.z += crest * 1.15 + sin(uv.x * 14.0 + uTime * 8.0) * 0.22 * crest;
        pos.y += cos(uv.x * 9.0 - uTime * 6.0) * 0.14;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,fragmentShader:`
      ${ee}
      varying vec2 vUv;
      uniform float uTime;
      uniform float uOpacity;
      void main() {
        float foamNoise = vfxNoise(vec2(vUv.x * 12.0, vUv.y * 8.0 - uTime * 4.5));
        float crestFoam = smoothstep(0.45, 0.92, vUv.y + foamNoise * 0.35);
        vec3 deep = vec3(0.04, 0.24, 0.34);
        vec3 foam = vec3(0.85, 0.97, 1.15);
        vec3 col = mix(deep, foam, crestFoam);
        float alpha = (0.62 + crestFoam * 0.32) * uOpacity;
        gl_FragColor = vec4(col, alpha);
      }
    `})}function Mt(w=3725813){return new R({transparent:!0,depthWrite:!1,blending:Y,uniforms:{uTime:{value:0},uFill:{value:0},uColor:{value:new C(w)}},vertexShader:`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      varying vec2 vUv;
      uniform float uTime;
      uniform float uFill;
      uniform vec3 uColor;
      void main() {
        if (vUv.x > uFill) discard;
        float pulse = sin(vUv.x * 18.0 - uTime * 6.5) * 0.35 + 0.65;
        float headGlow = smoothstep(uFill - 0.12, uFill, vUv.x) * 1.4;
        gl_FragColor = vec4(uColor * (1.2 + pulse * 0.6 + headGlow), 0.85);
      }
    `})}function St(){return new R({transparent:!0,depthWrite:!1,uniforms:{uTime:{value:0},uSurgeIntensity:{value:0},uClimaxGlow:{value:0}},vertexShader:`
      varying vec3 vWorldPos;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform float uSurgeIntensity;
      void main() {
        vec3 pos = position;
        float amp = 0.04 + uSurgeIntensity * 0.18;
        float freq = 0.35 + uSurgeIntensity * 0.55;
        pos.y += sin(pos.x * freq + uTime * 2.2) * cos(pos.z * freq - uTime * 1.8) * amp;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,fragmentShader:`
      ${ee}
      varying vec3 vWorldPos;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform float uSurgeIntensity;
      uniform float uClimaxGlow;
      void main() {
        vec2 p = vWorldPos.xz * 0.22;
        float c1 = vfxNoise(p + vec2(uTime * 0.24, -uTime * 0.18));
        float c2 = vfxNoise(p * 1.9 - vec2(uTime * 0.31, uTime * 0.26));
        float caustic = pow(smoothstep(0.42, 0.88, c1 * 0.55 + c2 * 0.45), 2.4);

        float r = length(vWorldPos.xz);
        float towerRing = exp(-abs(r - 5.2) * 1.4) * (0.45 + 0.55 * sin(uTime * 2.0));
        float fresnel = pow(1.0 - clamp(vViewDir.y, 0.0, 1.0), 3.0);

        vec3 baseCol = mix(vec3(0.02, 0.08, 0.13), vec3(0.06, 0.24, 0.34), fresnel);
        vec3 causticCol = vec3(0.26, 0.92, 1.15) * (caustic * 0.65 + towerRing * 0.9);
        vec3 climaxCol = vec3(1.0, 0.92, 0.72) * exp(-r * 0.09) * uClimaxGlow * 0.9;
        vec3 surgeFoam = vec3(0.75, 0.95, 1.05) * smoothstep(0.62, 0.92, c2) * uSurgeIntensity * 0.45;

        gl_FragColor = vec4(baseCol + causticCol + climaxCol + surgeFoam, 0.88);
      }
    `})}function bt(){return new R({transparent:!0,depthWrite:!1,blending:Y,uniforms:{uTime:{value:0},uIntensity:{value:0}},vertexShader:`
      attribute vec3 aSeed; // x: radius, y: phase, z: speed
      varying float vAlpha;
      uniform float uTime;
      uniform float uIntensity;
      void main() {
        float cycle = fract(aSeed.y + uTime * aSeed.z * 0.18);
        float angle = aSeed.y * 6.28318 + uTime * (0.5 + aSeed.z * 0.6);
        float y = -1.0 + cycle * 28.0;
        vec3 offset = vec3(cos(angle) * aSeed.x, y, sin(angle) * aSeed.x);
        vec3 pos = position * (0.65 + 0.5 * sin(uTime * 4.0 + aSeed.y * 12.0)) + offset;
        vAlpha = sin(cycle * 3.14159) * uIntensity;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,fragmentShader:`
      varying float vAlpha;
      void main() {
        gl_FragColor = vec4(vec3(0.65, 1.65, 2.05), vAlpha * 0.9);
      }
    `})}var he=class{constructor(r,i=[],a=1){this.waterMesh=r,this.rafts=i,this.currentY=N[a]??0,this.targetY=this.currentY}setTargetLevel(r){this.targetY=N[r]??0}update(r,i){let a=1-Math.exp(-r*1.8);this.currentY+=(this.targetY-this.currentY)*a,this.waterMesh&&(this.waterMesh.position.y=this.currentY);for(let c=0;c<this.rafts.length;c++){let T=this.rafts[c],U=T.userData.minFloorY??-3.8,u=Math.sin(i*1.7+c*2.1)*.06;T.position.y=Math.max(U,this.currentY+.14+u)}return this.currentY}},ve=class{constructor({emitters:r=[],mirrors:i=[],receivers:a=[],blockers:c=[],maxBounces:T=6}={}){this.emitters=r,this.mirrors=i,this.receivers=a,this.blockers=c,this.maxBounces=T,this.raycaster=new dt}solve(r){let i=[],a=new Set,c=[],T=this.mirrors.map(y=>y.mesh),U=this.receivers.map(y=>y.mesh),u=[...T,...U,...this.blockers];for(let y of this.emitters){let p=y.origin.clone(),x=y.dir.clone().normalize(),k=null;for(let b=0;b<this.maxBounces&&!(p.y<=r);b++){this.raycaster.set(p,x),this.raycaster.far=90;let z=this.raycaster.intersectObjects(u,!1),W=p.clone().addScaledVector(x,90),A=null,_=!1;if(x.y<-1e-4){let v=(r-p.y)/x.y;v>0&&v<90&&(W=p.clone().addScaledVector(x,v),_=!0)}for(let v of z){let te=this.mirrors.find(G=>G.mesh===v.object);if(!(te&&te.id===k&&v.distance<.25)){if(v.point.y<=r)break;v.distance<p.distanceTo(W)&&(W=v.point.clone(),A=v,_=!1);break}}if(i.push({start:p.clone(),end:W.clone()}),_){c.push({point:W.clone(),kind:"water"});break}if(!A)break;let P=this.receivers.find(v=>v.mesh===A.object);if(P){a.add(P.id),c.push({point:A.point.clone(),kind:"receiver"});break}let l=this.mirrors.find(v=>v.mesh===A.object);if(l){c.push({point:A.point.clone(),kind:"mirror"});let v=(l.normalLocal??new m(0,0,1)).clone().transformDirection(l.mesh.matrixWorld).normalize();v.dot(x)>0&&v.negate(),x=x.clone().reflect(v).normalize(),p=A.point.clone().addScaledVector(x,.08),k=l.id;continue}break}}return{segments:i,hitReceivers:a,hitPoints:c}}},pe=class{constructor(r=[],{revealDuration:i=2.5,revealRadius:a=11,maxOil:c=100}={}){this.platforms=r.map(T=>({mesh:T,timer:0,solid:!1})),this.revealDuration=i,this.revealRadius=a,this.maxOil=c,this.oil=c,this.windClock=0}refillOil(){this.oil=this.maxOil}sampleSolidFloorY(r,i){for(let a of this.platforms){if(!a.solid)continue;let c=a.mesh.userData.halfWidth??1.45,T=a.mesh.userData.halfDepth??1.45;if(Math.abs(r-a.mesh.position.x)<=c&&Math.abs(i-a.mesh.position.z)<=T)return a.mesh.position.y+(a.mesh.userData.halfHeight??.225)}return null}update(r,i,a,c){this.windClock=(this.windClock+r)%7;let T=this.windClock>4.5?Math.sin((this.windClock-4.5)/2.5*Math.PI):0,u=i.x<-25&&i.x>-50?T*3.4:0,y=a&&this.oil>0;y&&(this.oil=Math.max(0,this.oil-r*5.2));for(let p of this.platforms){let x=p.mesh.position.distanceTo(i);y&&x<=this.revealRadius?p.timer=this.revealDuration:p.timer=Math.max(0,p.timer-r),p.solid=p.timer>.08;let k=p.mesh.material?.userData?.dissolveUniforms;k&&(k.uRevealAlpha.value=Math.min(1,p.timer/.55),k.uBlinkWarn.value=p.timer>0&&p.timer<.8?1:0,k.uTime.value=c),p.mesh.visible=p.timer>.01}return{oil01:this.oil/this.maxOil,windStrength:T,windPushZ:u,darkReveal01:y?0:1}}},ge=class{constructor({echoDelayMs:r=1200,toleranceMs:i=320}={}){this.echoDelayMs=r,this.toleranceMs=i,this.pendingRootTs=null,this.solved=!1}onNotePlayed(r,i,a=Date.now()){if(this.solved||!i)return{status:"ignored"};let c=(r%12+12)%12;if(c===9&&this.pendingRootTs!==null){let T=a-this.pendingRootTs;return Math.abs(T-this.echoDelayMs)<=this.toleranceMs?(this.solved=!0,this.pendingRootTs=null,{status:"chord-unlocked",elapsed:T}):{status:"off-beat",elapsed:T}}return c===2?(this.pendingRootTs=a,{status:"echo-primed",targetMs:a+this.echoDelayMs}):{status:"wrong-pitch"}}},we=class{constructor(r={},i=[]){this.anchors=r,this.safeAlcoves=i,this.fadeTimer=0,this.fadeDuration=.8,this.pendingTarget=null}isProtectedInAlcove(r){return this.safeAlcoves.some(i=>r.distanceTo(i.center)<=i.radius)}trigger(r){return this.fadeTimer>0?!1:(this.pendingTarget=this.anchors[r]??Object.values(this.anchors)[0]??new m(0,2.6,20),this.fadeTimer=this.fadeDuration,!0)}update(r,i){if(this.fadeTimer<=0)return 0;let a=this.fadeTimer;this.fadeTimer=Math.max(0,this.fadeTimer-r);let c=this.fadeDuration*.5;return a>c&&this.fadeTimer<=c&&this.pendingTarget&&(i(this.pendingTarget),this.pendingTarget=null),1-Math.abs(this.fadeTimer/c-1)}};var Ye={entry_ledge:new m(0,2.6,20),east_dock:new m(24,1,2),west_brazier_1:new m(-24,1.4,0),west_brazier_2:new m(-36,3.2,-3),west_brazier_3:new m(-48,5.4,0),north_hall:new m(0,1.4,-25),star_chamber:new m(0,9,38)},Lt=[{center:new m(28,-3.5,6.2),radius:2.4},{center:new m(36,-3.5,-6.2),radius:2.4},{center:new m(44,-3.5,5.8),radius:2.4}];function Zt({scene:w,mainWorldGroup:r,models:i=null,onRealmToggle:a=null,onNetworkEvent:c=null,onClimaxReward:T=null,onStatusHint:U=null}){let u=new fe;u.name="SecretRealm_SunkenStarAbyss",u.visible=!1,w.add(u);let y=!1,p=[];function x(e,t,o=0){return p.push({key:"realm_"+e,mesh:t,y:o}),t}function k(e){for(let t of p){let o=e?.[t.key];if(!o||t.loaded)continue;t.loaded=!0;let s=o.clone(!0);s.traverse(f=>{f.isMesh&&(f.geometry=f.geometry.clone(),f.material=Array.isArray(f.material)?f.material.map(n=>n.clone()):f.material.clone())}),s.position.y+=t.y,t.mesh.material=t.mesh.material.clone(),t.mesh.material.visible=!1,t.mesh.add(s)}}let b=-1,z=!1,W=!1,A=!1,_=[],P={uSonarOrigin:{value:new m},uSonarRadius:{value:0},uSonarStrength:{value:0}},l=new de({onChange(e,t,o){e==="water"?(D.setTargetLevel(t.waterLevel),ze(),K(o.fromRemote),o.fromRemote||c?.("realm-water",{level:t.waterLevel})):e==="mirror"?(We(),K(o.fromRemote),o.fromRemote||c?.("realm-mirror",{mirrorId:o.mirrorId,angle:o.angle})):e==="brazier"?(Ve(),o.fromRemote||c?.("realm-brazier",{brazierId:o.brazierId})):e==="seal"?(o.seal==="eastTide"&&(V.visible=!1,z=!1),o.fromRemote||c?.("realm-seal",{seal:o.seal}),o.allUnlocked&&b<0&&!t.climaxCompleted&&(b=0)):e==="star-chamber"?(Ue(),o.fromRemote||c?.("realm-star-chamber",{})):e==="remote-snapshot"&&(D.setTargetLevel(t.waterLevel),ze(),We(),Ve(),V.visible=!z&&!t.sealsUnlocked.eastTide,Ue(),l.areAllSealsUnlocked()&&b<0&&!t.climaxCompleted&&(b=0),K(!0))}}),v=yt(new Q({color:1452854,roughness:.86,metalness:.06}),P),te=new Q({color:12577279,roughness:.08,metalness:.92}),G=new Q({color:3725813,emissive:new C(3725813),emissiveIntensity:1.65,roughness:.2}),re=new Q({color:16765286,emissive:new C(16757596),emissiveIntensity:1.75,roughness:.25}),Te=[];function g(e,t,o,s,f,n=!1){let M=new h(new L(s,.7,f),v);M.position.set(e,t-.35,o),u.add(M),Te.push({x:e,y:t,z:o,width:s,depth:f,mesh:M,starChamber:n})}g(0,2.6,28,9,18),g(0,2.15,15,8,8),g(0,1.65,-8,15,39),g(0,1.4,2,10,10),g(0,1.4,-32,12,13),g(0,7.9,38,8,4,!0);for(let e=0;e<10;e++)g(2,3.1+e*.5,25+e*1.3,2.5,1.4,!0);g(12,1.4,12,17,6),g(-13,1.4,12,19,6),g(19,1.05,9,7,8),g(24,1,6,5,5),g(24,6.85,1,5,5),g(25,-.2,1,6,4),g(28,-1.65,1,5,4),g(34,-3.85,0,30,17),g(24,-3.85,0,8,11),g(22,1.65,-4,6,5),g(10,1.65,-18,8,6),g(-12,1.65,-18,13,7),g(-22,1.4,2,7,22),g(-36,3.2,-3,3,3),g(-48,5.4,0,5,5),g(15,1.65,-13,13,5),g(-12,1.65,-5,13,5);let Ee=new lt(58,64);Ee.rotateX(-Math.PI/2);let j=St(),ye=new h(Ee,j);ye.position.y=N[l.state.waterLevel],u.add(ye);let Ne=pt(),je=new h(new Fe(7.5,9,20,20),Ne);je.position.set(0,4.5,35.5),u.add(je);let H=new fe,xe=x("central_tower",new h(new E(3.2,4.8,18,12),v),-5);xe.position.y=5,H.add(xe);let Ct=[0,1,2].map(e=>{let t=new h(new mt(5.2+e*.7,.24,12,36),G.clone());return t.position.y=4.2+e*3.4,t.rotation.x=Math.PI/2,H.add(t),t}),Me=Array.from({length:16},(e,t)=>{let o=t/16*Math.PI*2.2,s=new h(new L(2.4,.35,1.5),v),f=1.2+t*1.05;return s.position.set(Math.cos(o)*5.6,l.state.climaxCompleted?f:-6,Math.sin(o)*5.6),s.rotation.y=-o,s.userData.targetY=f,H.add(s),s}),oe=new h(new O(1.15,1),re);oe.position.y=18.8,H.add(oe),u.add(H);let He=Ie({color:16773583,intensity:1.5}),ie=new h(new E(2.8,9.5,36,24,1,!0),He);ie.position.set(0,20,0),ie.visible=l.state.climaxCompleted,u.add(ie);let Se=500,Z=new ft,Ze=new O(.08,0);Z.index=Ze.index,Z.attributes.position=Ze.attributes.position;let ae=new Float32Array(Se*3);for(let e=0;e<Se;e++)ae[e*3]=2.8+Math.random()*11.5,ae[e*3+1]=Math.random(),ae[e*3+2]=.5+Math.random()*1.2;Z.setAttribute("aSeed",new st(ae,3)),Z.instanceCount=Se;let se=bt(),ne=new h(Z,se);ne.frustumCulled=!1,ne.visible=l.state.climaxCompleted,u.add(ne);let be=48,_t=new Le(.32,1.8,6),Ce=new nt(_t,G,be),$=new at;for(let e=0;e<be;e++){let t=e/be*Math.PI*2,o=24+e%5*4.5;$.position.set(Math.cos(t)*o,-2.5+e%6*2.2,Math.sin(t)*o),$.rotation.set((e%3-1)*.25,t,(e%2?1:-1)*.2),$.scale.setScalar(.65+e%4*.35),$.updateMatrix(),Ce.setMatrixAt(e,$.matrix)}Ce.instanceMatrix.needsUpdate=!0,u.add(Ce);let $e=x("crystal_cluster",new h(new Le(.7,2.4,6),G));$e.position.set(-3.4,2.6,23),u.add($e);let _e=x("star_fish",new h(new O(.45),re));u.add(_e);let ke=[{x:20.7,z:4,minFloorY:-3.8},{x:-16,z:-12,minFloorY:-3.8}].map(e=>{let t=x("spirit_raft",new h(new L(3.6,.35,2.4),v));return t.position.set(e.x,0,e.z),t.userData.minFloorY=e.minFloorY,u.add(t),t}),D=new he(ye,ke,l.state.waterLevel);D.update(0,0);let qe=[{id:"stele_low",pos:new m(24,-3.5,3.4),delta:1},{id:"stele_mid",pos:new m(24,1,6),delta:-1},{id:"stele_high",pos:new m(22,7.2,0),delta:1}].map(e=>{let t=x("sluice_stele",new h(new L(1.1,3,.5),v.clone()),-1.3);return t.position.copy(e.pos),u.add(t),{...e,mesh:t}});function ze(){qe.forEach(e=>{e.mesh.material.emissive=new C(3725813),e.mesh.material.emissiveIntensity=.25+l.state.waterLevel*.35})}let V=new h(new O(.55,0),re);V.position.set(42,-3.2,0),V.visible=!l.state.sealsUnlocked.eastTide,u.add(V);let kt=new m(24,7.4,2),zt=new m(38,-3.4,-5.5),le=[[14,1.4,12],[22,2.2,-4],[10,2.6,-18],[-14,1.6,12],[-22,2.4,-2],[-12,2.8,-18]].map(([e,t,o],s)=>{let f=x("light_mirror",new h(new L(1.6,2.4,.25),te),-2.25);return f.position.set(e,t,o),f.userData.mirrorId=s,u.add(f),{id:s,mesh:f,normalLocal:new m(0,0,1)}}),Ke=[{id:"west_tower_lock",sealName:"westMist",pos:[-5.2,4.2,0]},{id:"star_chamber_lock",isStarChamber:!0,pos:[0,8.8,35]}].map(e=>{let t=new h(new O(.95,0),G.clone());return t.position.set(...e.pos),u.add(t),{...e,mesh:t}}),Ae=new h(new L(4.2,4.8,.6),v);Ae.position.set(0,9,36.2),u.add(Ae);function Ue(){Ae.visible=!l.state.starChamberOpened;for(let e of Te)e.starChamber&&(e.mesh.visible=l.state.starChamberOpened)}Ue();let At=[[3,0,60],[0,1,120]].map(([e,t,o])=>{let s=le[e].mesh.position,f=Ge.degToRad(o),n=new m(Math.sin(f),0,Math.cos(f)),M=Ke[t].mesh.position.clone().sub(s).normalize().reflect(n);return{origin:s.clone().addScaledVector(M,-5),dir:M}}),Ut=new ve({emitters:At,mirrors:le,receivers:Ke,blockers:[xe]}),q=new fe;u.add(q);let Je=Ie({color:8319743,intensity:1.9,speed:1.2});function We(){for(let e of le)e.mesh.rotation.y=Ge.degToRad(l.state.mirrorAngles[e.id]??0),e.mesh.updateMatrixWorld(!0)}function Xe(e=!1){if(A&&W){if(!l.openStarChamber({fromRemote:e}))return;U?.("星图密室已开启——瀑布上方传来古老星盘的共鸣")}}let Qe=D.currentY;function K(e=!1){for(Qe=D.currentY,u.updateMatrixWorld(!0);q.children.length;)q.children.pop().geometry?.dispose();let{segments:t,hitReceivers:o,hitPoints:s}=Ut.solve(D.currentY),f=new m(0,1,0);for(let n of t){let M=n.start.distanceTo(n.end);if(M<.05)continue;let it=new E(.16,.16,M,8,1,!0),d=new h(it,Je);d.position.copy(n.start).add(n.end).multiplyScalar(.5),d.quaternion.setFromUnitVectors(f,n.end.clone().sub(n.start).normalize()),q.add(d)}for(let n of s){let M=new h(new O(n.kind==="receiver"?.55:.28,0),G);M.position.copy(n.point),q.add(M)}o.has("west_tower_lock")&&l.unlockSeal("westMist",{fromRemote:e}),A=o.has("star_chamber_lock"),Xe(e)}let Wt=[-28,-32,-36,-40,-44].map((e,t)=>{let o=gt(v.clone()),s=new h(new L(2.8,.45,2.8),o);return s.position.set(e,1.4+t*.85,(t%2===0?1:-1)*1.4),s.userData={halfWidth:1.45,halfDepth:1.45,halfHeight:.225},u.add(s),s}),ce=new pe(Wt),Dt=new Be([new m(-36,3,-14),new m(-36,3.5,0),new m(-36,3,14)]),ue=wt(),Vt=new h(new Oe(Dt,28,.25,6,!1),ue);u.add(Vt);let De=["west_brazier_1","west_brazier_2","west_brazier_3"].map(e=>{let t=Ye[e],o=x("ancient_brazier",new h(new E(.55,.35,1.1,8),v.clone()));return o.position.set(t.x,t.y-.5,t.z),o.userData.brazierId=e,u.add(o),{id:e,mesh:o}});function Ve(){for(let e of De){let t=l.state.litBraziers.includes(e.id);e.mesh.material.emissive=new C(t?16751931:0),e.mesh.material.emissiveIntensity=t?1.5:0}}let Rt=new ge,J=new m(0,1.4,-34),et=x("resonance_bell",new h(new E(.62,.85,1.6,12),re),-.7);et.position.copy(J).add(new m(0,1,-2.5)),u.add(et);let Re=new h(new ct(1.2,1.32,36),G);Re.rotation.x=-Math.PI/2,Re.position.copy(J).y+=.02,u.add(Re);let Pe=xt(),F=new h(new Fe(14,4.2,24,12),Pe);F.position.set(34,-2.1,0),F.rotation.y=-Math.PI/2,F.visible=!1,u.add(F);let tt=[0,1,2].map(()=>Mt(3725813));[[new m(24,1,0),new m(12,3,0),new m(4.5,4.2,0)],[new m(-24,1,0),new m(-12,4,0),new m(-4.5,7.6,0)],[new m(0,1,-24),new m(0,6,-12),new m(0,11,-4.5)]].forEach((e,t)=>{let o=new h(new Oe(new Be(e),24,.14,6,!1),tt[t]);u.add(o)});let me=new we(Ye,Lt);ze(),We(),Ve(),K(),k(i);let rt=new m(0,2.6,35);function ot(e){let t=(o,s,f,n)=>e.distanceTo(o)<=s&&{label:f,anchor:[o.x,o.y+.7,o.z],run:n};for(let o of qe){let s=t(o.pos,3,"调节水位",()=>{let f=(l.state.waterLevel+1)%3;l.setWaterLevel(f),U?.(["低水位","中水位","高水位"][f])});if(s)return s}for(let o of le){let s=t(o.mesh.position,3,"转动光镜",()=>l.rotateMirror(o.id,15));if(s)return s}for(let o of De){let s=t(o.mesh.position,2.6,"点燃火盆",()=>{l.lightBrazier(o.id),ce.refillOil()});if(s)return s}if(!l.state.sealsUnlocked.eastTide){let o=z?t(kt,3.2,"放入光核",()=>l.unlockSeal("eastTide")):t(V.position,2.6,"拾取湖底光核",()=>{z=!0,V.visible=!1});if(o)return o}if(!l.state.sealsUnlocked.northEcho){let o=t(J,3.2,"查看回声环",()=>U?.("用手碟敲 1（D），听到回声时敲 5（A）"));if(o)return o}if(!W&&l.state.waterLevel===0){let o=t(zt,2.8,"触发湖底机关",()=>{W=!0,Xe()});if(o)return o}for(let o of ke){let s=t(o.position,3,"登上灵筏",()=>{e.copy(o.position),e.y+=.2});if(s)return s}if(l.state.climaxCompleted){let o=t(oe.position,3.6,"前往瀑布顶",()=>"waterfall-top");if(o)return o}return t(rt,3,"离开沉星镜渊",()=>"exit")}return{setModels:k,findInteraction:ot,group:u,store:l,isActive:()=>y,enter(e){y||(y=!0,l.unlockEntrance(),r&&(r.visible=!1),u.visible=!0,e.copy(Ye.entry_ledge),a?.(!0,l.state))},exit(e,t=!1){y&&(y=!1,u.visible=!1,r&&(r.visible=!0),a?.(!1,{returnToWaterfallTop:t,state:l.state}))},interact(e){if(!y)return null;let t=ot(e);if(!t)return null;let o=t.run();return(o==="exit"||o==="waterfall-top")&&this.exit(e,o==="waterfall-top"),t},sampleFloorY(e,t,o=1/0){if(!y)return null;let s=-1/0,f=n=>{n!==null&&n<=o+.58&&(s=Math.max(s,n))};for(let n of Te)n.mesh.visible&&Math.abs(e-n.x)<=n.width/2&&Math.abs(t-n.z)<=n.depth/2&&f(n.y);f(ce.sampleSolidFloorY(e,t));for(let n of ke)Math.abs(e-n.position.x)<=1.85&&Math.abs(t-n.position.z)<=1.25&&f(n.position.y+.2);for(let n of Me)n.position.y>-2&&Math.hypot(e-n.position.x,t-n.position.z)<=1.15&&f(n.position.y+.18);return Number.isFinite(s)?s:null},spawnSonarPulse(e,t=3725813){let o=Tt(t),s=new h(new ut(1,20,14),o);s.position.copy(e),u.add(s),_.push({mesh:s,mat:o,origin:e.clone(),age:0,duration:1.1})},onHandpanNote(e,t){if(!y)return null;this.spawnSonarPulse(t);let o=t.distanceTo(J)<=3.2,s=Rt.onNotePlayed(e,o);return s.status==="chord-unlocked"&&(this.spawnSonarPulse(J,16765286),l.unlockSeal("northEcho"),U?.("北侧回声封印已震碎")),s},update(e,t,{playerPos:o,lanternOn:s,onTeleport:f}){if(!y)return{fade01:0,surgeWarning01:0,oil01:1,windPushZ:0};Ne.uniforms.uTime.value=t,He.uniforms.uTime.value=t,Je.uniforms.uTime.value=t,ue.uniforms.uTime.value=t,Pe.uniforms.uTime.value=t,j.uniforms.uTime.value=t,se.uniforms.uTime.value=t,D.update(e,t),Math.abs(D.currentY-Qe)>.04&&K(),Ct.forEach((d,S)=>{d.rotation.z+=e*(.25+S*.12)*(S%2===0?1:-1)}),oe.rotation.y+=e*.8,_e.position.set(Math.cos(t*.4)*10,D.currentY-.3,Math.sin(t*.4)*10),_e.rotation.y=-t*.4;let n=ce.update(e,o,s,t);ue.uniforms.uDarkReveal.value=n.darkReveal01,ue.uniforms.uWindStrength.value=n.windStrength;for(let d of De)l.state.litBraziers.includes(d.id)&&o.distanceTo(d.mesh.position)<2.6&&(l.lightBrazier(d.id),ce.refillOil());if(_.length>0){let d=_[_.length-1],S=Math.min(1,d.age/d.duration);P.uSonarOrigin.value.copy(d.origin),P.uSonarRadius.value=.5+S*21.5,P.uSonarStrength.value=1-S}else P.uSonarStrength.value=0;for(let d=_.length-1;d>=0;d--){let S=_[d];S.age+=e;let X=Math.min(1,S.age/S.duration);S.mat.uniforms.uProgress.value=X,S.mesh.scale.setScalar(.5+X*21.5),X>=1&&(u.remove(S.mesh),S.mesh.geometry.dispose(),S.mat.dispose(),_.splice(d,1))}let M=l.tickSurge(e);if(j.uniforms.uSurgeIntensity.value=M.warning01,F.visible=M.phase==="surge",M.phase==="surge"&&(F.position.x=48-M.waveProgress*28,Pe.uniforms.uOpacity.value=Math.sin(M.waveProgress*Math.PI),o.x>22&&o.y<-2.2&&Math.abs(o.x-F.position.x)<2.2&&!me.isProtectedInAlcove(o)&&(z&&(z=!1,V.visible=!0),me.trigger("entry_ledge"))),o.y<-7.5&&(z&&(z=!1,V.visible=!l.state.sealsUnlocked.eastTide),me.trigger(l.state.lastSafeAnchor)),b>=0&&b<8){if(b+=e,tt.forEach(d=>{d.uniforms.uTime.value=t,d.uniforms.uFill.value=Math.min(1,b/2.5)}),b>=2.5){ie.visible=!0,ne.visible=!0;let d=Math.min(1,(b-2.5)/3.5);j.uniforms.uClimaxGlow.value=d,se.uniforms.uIntensity.value=d,Me.forEach((S,X)=>{let Pt=Math.max(0,Math.min(1,d*1.4-X/Me.length*.4));S.position.y=-6+(S.userData.targetY+6)*Pt})}b>=8&&(l.completeClimax(),T?.())}else l.state.climaxCompleted&&(j.uniforms.uClimaxGlow.value=1,se.uniforms.uIntensity.value=1);return{fade01:me.update(e,d=>f?.(d)),surgeWarning01:M.warning01,oil01:n.oil01,windPushZ:n.windPushZ,wet01:Math.max(0,1-o.distanceTo(rt)/3)}}}}export{Ye as REALM_ANCHORS,Zt as createSecretRealmSystem};
