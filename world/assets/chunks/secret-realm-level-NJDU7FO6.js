import{$ as D,$a as yt,B as mt,Ba as vt,C as Nt,D as jt,E as w,F as Ht,Ha as O,Ia as ee,Ja as wt,La as Tt,M as $t,Ma as H,N as Xt,Na as gt,O as We,Oa as te,P as L,R as Zt,S as xe,T as ft,U as de,V as d,W as P,Y as W,Za as Jt,bb as Qt,d as Ft,e as J,eb as eo,g as j,hb as to,i as Ot,ka as qt,la as Me,sa as Kt,ta as Ee,ua as Le,wa as ht,xa as R,y as Yt,ya as pt}from"./chunk-UEXSEJVS.js";import"./chunk-LLVXWM5I.js";var oo="xinyu-forest-valley-secret-realm-v1",me={0:-4.2,1:0,2:6.5},Q={cycleSec:45,warningLeadSec:8,waveDurationSec:5.5};function Lo(){return{unlocked:!1,waterLevel:1,mirrorAngles:[0,45,90,180,225,315],litBraziers:[],sealsUnlocked:{eastTide:!1,westMist:!1,northEcho:!1},starChamberOpened:!1,climaxCompleted:!1,lanternUpgraded:!1,surgeTimer:0,lastSafeAnchor:"entry_ledge"}}var Fe=class{constructor({storage:e=null,onChange:i=null}={}){this.storage=e??(typeof localStorage<"u"?localStorage:null),this.onChange=i,this.state=this.load()}load(){let e=Lo();if(!this.storage)return e;try{let i=this.storage.getItem(oo);if(!i)return e;let r=JSON.parse(i);return{...e,...r,mirrorAngles:Array.isArray(r.mirrorAngles)&&r.mirrorAngles.length===6?r.mirrorAngles.map(n=>(Math.round(Number(n)||0)%360+360)%360):e.mirrorAngles,litBraziers:Array.isArray(r.litBraziers)?[...new Set(r.litBraziers)]:[],sealsUnlocked:{...e.sealsUnlocked,...r.sealsUnlocked||{}},surgeTimer:0}}catch{return e}}save(){if(this.storage)try{let{surgeTimer:e,...i}=this.state;this.storage.setItem(oo,JSON.stringify(i))}catch{}}emit(e,i={}){this.save(),typeof this.onChange=="function"&&this.onChange(e,this.state,i)}unlockEntrance(){return this.state.unlocked?!1:(this.state.unlocked=!0,this.emit("unlock"),!0)}setWaterLevel(e,{fromRemote:i=!1}={}){let r=Math.max(0,Math.min(2,Math.round(e)));return r===this.state.waterLevel?!1:(this.state.waterLevel=r,r!==0&&(this.state.surgeTimer=0),this.emit("water",{level:r,targetY:me[r],fromRemote:i}),!0)}stepWaterLevel(e){return this.setWaterLevel(this.state.waterLevel+(e>=0?1:-1))}rotateMirror(e,i=15,{absoluteAngle:r=null,fromRemote:n=!1}={}){if(e<0||e>=this.state.mirrorAngles.length)return!1;let c=r!==null?(Math.round(r)%360+360)%360:((this.state.mirrorAngles[e]+i)%360+360)%360;return c===this.state.mirrorAngles[e]?!1:(this.state.mirrorAngles[e]=c,this.emit("mirror",{mirrorId:e,angle:c,fromRemote:n}),!0)}lightBrazier(e,{fromRemote:i=!1}={}){if(!e)return!1;let r=!this.state.litBraziers.includes(e);return r&&this.state.litBraziers.push(e),i||(this.state.lastSafeAnchor=e),r&&this.emit("brazier",{brazierId:e,fromRemote:i}),r}unlockSeal(e,{fromRemote:i=!1}={}){if(!Object.hasOwn(this.state.sealsUnlocked,e)||this.state.sealsUnlocked[e])return!1;this.state.sealsUnlocked[e]=!0;let r=this.areAllSealsUnlocked();return this.emit("seal",{seal:e,allUnlocked:r,fromRemote:i}),!0}areAllSealsUnlocked(){let e=this.state.sealsUnlocked;return!!(e.eastTide&&e.westMist&&e.northEcho)}openStarChamber({fromRemote:e=!1}={}){return this.state.starChamberOpened?!1:(this.state.starChamberOpened=!0,this.emit("star-chamber",{fromRemote:e}),!0)}completeClimax(){return this.state.climaxCompleted?!1:(this.state.climaxCompleted=!0,this.state.lanternUpgraded=!0,this.emit("climax-complete"),!0)}applyRemoteSnapshot(e){if(!(!e||typeof e!="object")){if((e.waterLevel===0||e.waterLevel===1||e.waterLevel===2)&&(this.state.waterLevel=e.waterLevel),Array.isArray(e.mirrorAngles)&&e.mirrorAngles.length===6&&(this.state.mirrorAngles=[...e.mirrorAngles]),Array.isArray(e.litBraziers))for(let i of e.litBraziers)this.state.litBraziers.includes(i)||this.state.litBraziers.push(i);if(e.sealsUnlocked)for(let i of Object.keys(this.state.sealsUnlocked))e.sealsUnlocked[i]===!0&&(this.state.sealsUnlocked[i]=!0);e.starChamberOpened&&(this.state.starChamberOpened=!0),this.emit("remote-snapshot")}}tickSurge(e){if(this.state.waterLevel!==0)return this.state.surgeTimer=0,{phase:"idle",warning01:0,waveProgress:0};let i=Q.cycleSec+Q.waveDurationSec;this.state.surgeTimer=(this.state.surgeTimer+e)%i;let r=this.state.surgeTimer;if(r>=Q.cycleSec)return{phase:"surge",warning01:1,waveProgress:(r-Q.cycleSec)/Q.waveDurationSec};let n=Q.cycleSec-Q.warningLeadSec;return r>=n?{phase:"warning",warning01:(r-n)/Q.warningLeadSec,waveProgress:0}:{phase:"calm",warning01:0,waveProgress:0}}};var Fo=["低水位（露出湖底）","中水位（对齐光镜）","高水位（浮舟登顶）"];function ro(s=null){if(typeof document>"u")return{show(){},hide(){},update(){},showToast(){},dispose(){}};let e=document.createElement("div");e.id="secret-realm-hud",e.style.cssText=["position:fixed","inset:0","pointer-events:none","z-index:40","display:none","font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif"].join(";");let i=document.createElement("div");i.style.cssText=["position:absolute","top:16px","left:50%","transform:translateX(-50%)","background:rgba(8,22,30,0.78)","backdrop-filter:blur(10px)","border:1px solid rgba(90,210,235,0.35)","border-radius:14px","padding:8px 16px","color:#e6f7fb","font-size:13px","display:flex","align-items:center","gap:14px","box-shadow:0 8px 24px rgba(0,0,0,0.35)","white-space:nowrap"].join(";"),e.appendChild(i);let r=document.createElement("div");r.style.cssText=["position:absolute","top:68px","left:50%","transform:translateX(-50%)","background:rgba(150,36,24,0.88)","border:1px solid rgba(255,190,120,0.75)","border-radius:12px","padding:8px 18px","color:#fff5e6","font-size:13px","font-weight:600","display:none","box-shadow:0 0 22px rgba(255,120,60,0.45)"].join(";"),e.appendChild(r);let n=document.createElement("div");n.style.cssText=["position:absolute","bottom:148px","left:50%","transform:translateX(-50%)","background:rgba(10,28,38,0.86)","border:1px solid rgba(255,212,120,0.65)","border-radius:999px","padding:7px 18px","color:#fff3d4","font-size:13px","font-weight:500","display:none","box-shadow:0 6px 18px rgba(0,0,0,0.4)"].join(";"),e.appendChild(n);let c=document.createElement("div");c.style.cssText=["position:absolute","top:118px","left:50%","transform:translateX(-50%)","background:rgba(12,34,46,0.84)","border:1px solid rgba(110,230,248,0.45)","border-radius:10px","padding:7px 16px","color:#d8f8ff","font-size:13px","opacity:0","transition:opacity 0.25s ease"].join(";"),e.appendChild(c),(s||document.body).appendChild(e);let m=null;return{show(){e.style.display="block"},hide(){e.style.display="none"},showToast(a,f=3600){c.textContent=a,c.style.opacity="1",m&&clearTimeout(m),m=setTimeout(()=>{c.style.opacity="0"},f)},update({state:a,promptText:f="",surgePhase:l="idle",surgeCountdownSec:h=0,carryingCore:v=!1,inSafeAlcove:x=!1}){let G=a.sealsUnlocked,S=Number(G.eastTide)+Number(G.westMist)+Number(G.northEcho),y=(p,Y)=>`<span style="color:${p?"#6ee7b7":"#94a3b8"}">${p?"●":"○"} ${Y}</span>`,b=v?'<span style="color:#fcd34d">· 手持湖底光核</span>':"";i.innerHTML=['<strong style="color:#7ef2ff">沉星镜渊</strong>',`<span>封印 ${S}/3：${y(G.eastTide,"东·潮汐")} ${y(G.westMist,"西·光镜")} ${y(G.northEcho,"北·回声")}</span>`,`<span style="color:#fde68a">水位：${Fo[a.waterLevel]??"中水位"}</span>`,b].join(""),f?(n.textContent=f,n.style.display="block"):n.style.display="none",l==="warning"?(r.style.display="block",r.style.background=x?"rgba(18,92,68,0.88)":"rgba(150,36,24,0.88)",r.textContent=x?`✓ 已进入避水石拱（暗涌 ${Math.ceil(h)} 秒后经过）`:`⚠ 地下暗涌 ${Math.ceil(h)} 秒后袭来！快躲入发光的暖色避水石拱或高台`):l==="surge"?(r.style.display="block",r.style.background=x?"rgba(18,92,68,0.88)":"rgba(175,30,22,0.92)",r.textContent=x?"✓ 激流正在洞道奔涌，避水石拱内安全":"🌊 地下激流正在冲刷东区水道！"):r.style.display="none"},dispose(){m&&clearTimeout(m),e.remove()}}}function no(s=512){if(typeof document>"u")return{map:null,normalMap:null,roughnessMap:null};let e=document.createElement("canvas"),i=document.createElement("canvas");e.width=i.width=s,e.height=i.height=s;let r=e.getContext("2d"),n=i.getContext("2d");r.fillStyle="#2c4d5e",r.fillRect(0,0,s,s),n.fillStyle="#989898",n.fillRect(0,0,s,s);let c=9187,m=()=>(c=c*1664525+1013904223>>>0,c/4294967296),a=8,f=s/a;for(let A=0;A<a;A++){let E=s/4,B=A%2*(E*.5);for(let $=-1;$<=4;$++){let _=$*E+B,F=A*f,X=.86+m()*.28,fe=Math.round(42*X),Se=Math.round(76*X),he=Math.round(94*X);r.fillStyle=`rgb(${fe},${Se},${he})`,r.fillRect(_+3,F+3,E-6,f-6);let re=Math.round(145+m()*45);n.fillStyle=`rgb(${re},${re},${re})`,n.fillRect(_+4,F+4,E-8,f-8),r.strokeStyle=m()>.55?"#133540":"#0e222c",r.lineWidth=4,r.strokeRect(_+1,F+1,E-2,f-2),n.strokeStyle="#242424",n.lineWidth=5,n.strokeRect(_+1,F+1,E-2,f-2)}}for(let A=0;A<1600;A++){let k=m()*s,E=m()*s,B=.8+m()*2.2;r.fillStyle=m()>.7?"rgba(90,195,215,0.12)":"rgba(12,28,38,0.18)",r.beginPath(),r.arc(k,E,B,0,Math.PI*2),r.fill();let $=m()>.5?"rgba(220,220,220,0.14)":"rgba(40,40,40,0.18)";n.fillStyle=$,n.fillRect(k,E,B*1.4,B*1.4)}let l=n.getImageData(0,0,s,s).data,h=document.createElement("canvas"),v=document.createElement("canvas");h.width=v.width=s,h.height=v.height=s;let x=h.getContext("2d"),G=v.getContext("2d"),S=x.createImageData(s,s),y=G.createImageData(s,s),b=(A,k)=>l[((k+s)%s*s+(A+s)%s)*4]/255;for(let A=0;A<s;A++)for(let k=0;k<s;k++){let E=(b(k+1,A)-b(k-1,A))*2.8,B=(b(k,A+1)-b(k,A-1))*2.8,$=1/Math.hypot(E,B,1),_=(A*s+k)*4;S.data[_]=(-E*$*.5+.5)*255,S.data[_+1]=(-B*$*.5+.5)*255,S.data[_+2]=($*.5+.5)*255,S.data[_+3]=255;let F=l[_]/255,X=Math.round((.94-F*.52)*255);y.data[_]=y.data[_+1]=y.data[_+2]=X,y.data[_+3]=255}x.putImageData(S,0,0),G.putImageData(y,0,0);let p=new Le(e);p.colorSpace=Yt;let Y=new Le(h),z=new Le(v);for(let A of[p,Y,z])A.wrapS=A.wrapT=Ot,A.repeat.set(3,3),A.anisotropy=8;return{map:p,normalMap:Y,roughnessMap:z}}function io(){let s=[{x:0,z:0,h:2.3,r:.34,rx:.04,rz:-.03},{x:.36,z:.18,h:1.6,r:.24,rx:.22,rz:-.24},{x:-.34,z:.24,h:1.4,r:.22,rx:.26,rz:.28},{x:.16,z:-.34,h:1.15,r:.19,rx:-.28,rz:-.18},{x:-.24,z:-.28,h:.95,r:.17,rx:-.22,rz:.24}],e=[],i=[],r=new w,n=new w,c=new $t,m=new jt,a=new Xt;for(let l of s){let h=new pt(l.r,l.h,6,1);h.translate(0,l.h*.5,0);let v=h.toNonIndexed();a.set(l.rx,0,l.rz),m.setFromEuler(a),c.compose(new w(l.x,0,l.z),m,new w(1,1,1));let x=new Ht().getNormalMatrix(c),G=v.attributes.position,S=v.attributes.normal;for(let y=0;y<G.count;y++)r.fromBufferAttribute(G,y).applyMatrix4(c),n.fromBufferAttribute(S,y).applyMatrix3(x).normalize(),e.push(r.x,r.y,r.z),i.push(n.x,n.y,n.z);h.dispose(),v.dispose()}let f=new de;return f.setAttribute("position",new ft(e,3)),f.setAttribute("normal",new ft(i,3)),f}function ao({stoneMat:s,bronzeMat:e,glowMat:i,amberMat:r,vineMat:n,span:c=7.4,height:m=8.2}={}){let a=new D,f=c*.5;for(let x of[-1,1]){let G=new d(new P(1.7,1.2,1.7),s);G.position.set(x*f,.6,0);let S=new d(new R(.58,.72,m-2,8),s);S.position.set(x*f,1.2+(m-2)*.5,0);let y=new d(new P(1.6,.75,1.6),s);y.position.set(x*f,m-.6,0);let b=new d(new H(.68,.08,8,16),e);b.rotation.x=Math.PI/2,b.position.set(x*f,m-1.15,0);let p=new d(new O(.28,0),r??i);p.position.set(x*(f-.8),m*.52,.6),a.add(G,S,y,b,p)}let l=new d(new H(f,.55,8,24,Math.PI),s);l.position.y=m-.5;let h=new d(new P(c+2.2,.72,1.5),s);h.position.y=m+.15;let v=new d(new O(.45,0),i);if(v.position.set(0,m+f*.42,.45),a.add(l,h,v),n)for(let x=-3;x<=3;x++){let G=1.6+Math.abs(x)*7%3*.85,S=new d(new ee(.24,G,1,4),n);S.position.set(x*1.15,m-G*.5-.1,x%2?.55:-.55),a.add(S)}return a}function so({stoneMat:s,runeMat:e,length:i=16,width:r=3.8}={}){let n=new D,c=new d(new P(r,.6,i),s);c.position.y=-.3;let m=new d(new P(r+.7,.8,i+.5),s);m.position.y=-.9,n.add(c,m);for(let a of[-1,1]){let f=new d(new P(.12,.06,i-.6),e);f.position.set(a*(r*.44),.02,0),n.add(f)}return n}function lo({stoneMat:s,bronzeMat:e,glowCyanMat:i,glowGoldMat:r}){let n=new D,c=new d(new R(6.4,7.6,2.2,12),s);c.position.y=-2.9;let m=new d(new R(5.5,6.2,2,12),s);m.position.y=-.8,n.add(c,m);let a=new d(new R(3.8,4.9,14.5,16),s);a.position.y=7.4,n.add(a);for(let y=0;y<8;y++){let b=y/8*Math.PI*2,p=new d(new P(.7,13.5,1.3),s);p.position.set(Math.cos(b)*4.35,6.8,Math.sin(b)*4.35),p.rotation.y=-b+Math.PI/2,n.add(p)}let f=new d(new R(4.6,3.6,1.4,12),s);f.position.y=15.2;let l=new d(new H(4.65,.22,10,36),e);l.rotation.x=Math.PI/2,l.position.y=15.8,n.add(f,l);let h=new D;h.position.y=18.8;let v=new d(new H(1.75,.09,8,32),e);v.rotation.set(.65,.2,0);let x=new d(new H(2.05,.08,8,32),e);x.rotation.set(-.6,.85,.4);let G=new d(new O(1.05,1),r);h.add(v,x,G),n.add(h);let S=[0,1,2].map(y=>{let b=new d(new H(5.35+y*.65,.2,12,40),i.clone());return b.position.y=4.2+y*3.4,b.rotation.x=Math.PI/2,n.add(b),b});return{group:n,collider:a,sealRings:S,armillaryGroup:h,starCore:G}}function co(s,e){let i=new D,r=[{x:46,z:34,rotY:-2.4,w:9,h:32},{x:-46,z:34,rotY:2.4,w:9,h:32},{x:48,z:-32,rotY:-.9,w:10,h:34},{x:-48,z:-32,rotY:.9,w:10,h:34}];for(let n of r){let c=new d(new ee(n.w,n.h,12,16),s);c.position.set(n.x,n.h*.5-4,n.z),c.rotation.y=n.rotY;let m=new d(new R(n.w*.75,n.w*1.15,5.5,16,1,!0),e);m.position.set(n.x,-1.5,n.z),i.add(c,m)}return i}function uo(s=24){let e=new pt(.14,.72,6);e.rotateX(Math.PI/2);let i=new te({color:8319743,emissive:new L(3725813),emissiveIntensity:1.45,roughness:.18,transparent:!0,opacity:.88}),r=new Me(e,i,s),n=Array.from({length:s},(m,a)=>({radius:8.5+a%5*3.4,speed:(.18+a%4*.055)*(a%2===0?1:-1),phase:a/s*Math.PI*2,depthOffset:.45+a%3*.25})),c=new We;return{mesh:r,update(m,a){for(let f=0;f<s;f++){let l=n[f],h=l.phase+m*l.speed,v=Math.cos(h)*l.radius,x=Math.sin(h)*l.radius,G=Math.max(-3.6,a-l.depthOffset+Math.sin(m*2.2+l.phase)*.12);c.position.set(v,G,x),c.rotation.set(0,-h+(l.speed>0?0:Math.PI)+Math.sin(m*7+l.phase)*.12,0),c.updateMatrix(),r.setMatrixAt(f,c.matrix)}r.instanceMatrix.needsUpdate=!0}}}function mo(s=12){let e=new D,i=new W({transparent:!0,depthWrite:!1,blending:j,uniforms:{uTime:{value:0}},vertexShader:"varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",fragmentShader:`
      varying vec2 vUv; uniform float uTime;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float soft = smoothstep(1.0, 0.1, d);
        float wisp = 0.65 + 0.35 * sin(vUv.x * 8.0 + uTime * 0.7) * cos(vUv.y * 8.0 - uTime * 0.5);
        gl_FragColor = vec4(vec3(0.28, 0.72, 0.88), soft * wisp * 0.16);
      }
    `}),r=[];for(let n=0;n<s;n++){let c=n/s*Math.PI*2,m=12+n%3*11,a=new d(new ee(16,16),i);a.rotation.x=-Math.PI/2,a.position.set(Math.cos(c)*m,.6+n%3*.55,Math.sin(c)*m),e.add(a),r.push(a)}return{group:e,update(n,c){i.uniforms.uTime.value=n,e.position.y=c,r.forEach((m,a)=>{m.rotation.z=n*(.04+a%3*.015)*(a%2?1:-1)})}}}function fo(s,e){let i=new D,r=[{x:34,y:11.5,z:22,rotY:-.55,len:18},{x:-34,y:12.2,z:20,rotY:.55,len:18},{x:32,y:13,z:-24,rotY:.65,len:16},{x:-32,y:12.6,z:-24,rotY:-.65,len:16}];for(let n of r){let c=new D;c.position.set(n.x,n.y,n.z),c.rotation.y=n.rotY;let m=new d(new P(n.len,.85,3.4),s),a=new d(new P(n.len*.85,.55,.28),s);a.position.set(0,.65,1.5);let f=new d(new P(n.len*.72,.55,.28),s);f.position.set(.6,.65,-1.5);for(let l of[-n.len*.3,n.len*.3]){let h=new d(new R(.55,.75,16,8),s);h.position.set(l,-8.2,0);let v=new d(new H(.68,.09,8,16),e);v.rotation.x=Math.PI/2,v.position.set(l,-.75,0),c.add(h,v)}c.add(m,a,f),i.add(c)}return i}function ho(s,e,i){let r=new D,n=new d(new R(2.4,2.9,.6,16),s);n.position.y=.3,r.add(n);let c=[0,1,2].map(a=>{let f=1.15+a*.45,l=new d(new H(f,.08,10,36),a===1?e:s);l.position.y=2.4;let h=new d(new O(.16,0),i);return h.position.set(f,0,0),l.add(h),r.add(l),l}),m=new d(new O(.42,1),e);return m.position.y=2.4,r.add(m),{group:r,rings:c,heart:m}}function Ye(s,e=11.5,i=2.2){let r=new D;r.position.copy(s);let n=new W({transparent:!0,depthWrite:!1,blending:j,side:J,uniforms:{uTime:{value:0},uActive:{value:1}},vertexShader:"varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",fragmentShader:`
      varying vec2 vUv; uniform float uTime; uniform float uActive;
      void main() {
        float spiral = sin((vUv.x * 6.0 + vUv.y * 10.0 - uTime * 5.2) * 3.14159) * 0.5 + 0.5;
        float ribbon = smoothstep(0.68, 0.96, spiral);
        float fade = smoothstep(0.0, 0.15, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        gl_FragColor = vec4(vec3(0.45, 1.45, 1.85), ribbon * fade * 0.65 * uActive);
      }
    `}),c=new d(new R(i*.85,i*1.1,e,20,1,!0),n);return c.position.y=e*.5,r.add(c),{group:r,pos:s,height:e,radius:i,setActive(m){r.visible=m,n.uniforms.uActive.value=m?1:0},update(m){n.uniforms.uTime.value=m,c.rotation.y=m*1.4}}}function xt(s=16766323){let e=new Zt({color:s,transparent:!0,opacity:.88}),i=new d(new O(.22,0),e);return i.scale.set(.75,1.35,.75),i}var ae=`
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
`;function po(){return new W({side:Ft,depthWrite:!1,uniforms:{uTime:{value:0},uClimax:{value:0}},vertexShader:`
      varying vec3 vDir;
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,fragmentShader:`
      ${ae}
      varying vec3 vDir;
      varying vec3 vWorld;
      uniform float uTime;
      uniform float uClimax;
      void main() {
        vec3 d = normalize(vDir);
        float elev = clamp(d.y, -0.2, 1.0);
        float angle = atan(d.z, d.x);

        // Stratified cavern rock texture & glowing turquoise mineral veins
        float strata = vfxNoise(vec2(angle * 4.5, elev * 14.0));
        float fine = vfxNoise(vec2(angle * 16.0, elev * 28.0));
        float vein = pow(smoothstep(0.68, 0.92, vfxNoise(vec2(angle * 7.0, elev * 5.0 - 0.5))), 2.5);

        vec3 rockDark = vec3(0.04, 0.11, 0.16);
        vec3 rockMid  = vec3(0.09, 0.21, 0.29);
        vec3 mistHoriz = vec3(0.08, 0.26, 0.36);
        vec3 rockCol = mix(rockDark, rockMid, strata * 0.7 + fine * 0.3);
        rockCol += vec3(0.14, 0.72, 0.88) * vein * (0.35 + 0.25 * sin(uTime * 1.4 + angle * 3.0));

        // Atmospheric horizon mist blend
        float horizFade = exp(-max(0.0, elev) * 4.5);
        vec3 col = mix(rockCol, mistHoriz, horizFade * 0.72);

        // Starry Skylight Crater at zenith (d.y > 0.76)
        float craterEdge = smoothstep(0.74 - uClimax * 0.08, 0.84 - uClimax * 0.06, elev + (strata - 0.5) * 0.08);
        vec3 skyNight = mix(vec3(0.05, 0.16, 0.28), vec3(0.28, 0.48, 0.62), uClimax);
        float starCell = vfxHash(floor(d.xz * 120.0));
        float stars = step(0.992, starCell) * (0.6 + 0.4 * sin(uTime * 3.0 + starCell * 90.0));
        float aurora = smoothstep(0.4, 0.9, vfxNoise(d.xz * 4.5 + vec2(uTime * 0.08, -uTime * 0.05))) * 0.35;
        vec3 zenithCol = skyNight + vec3(0.25, 0.85, 0.95) * aurora + vec3(1.0, 0.96, 0.85) * stars;

        col = mix(col, zenithCol, craterEdge);
        gl_FragColor = vec4(col, 1.0);
      }
    `})}function vo(){return new W({transparent:!0,depthWrite:!1,blending:j,uniforms:{uTime:{value:0}},vertexShader:`
      attribute float aPhase;
      varying float vTwinkle;
      uniform float uTime;
      void main() {
        vec3 p = position;
        p.y += sin(uTime * 0.65 + aPhase * 6.28) * 1.2;
        p.x += cos(uTime * 0.45 + aPhase * 9.0) * 0.8;
        vTwinkle = 0.45 + 0.55 * sin(uTime * 2.4 + aPhase * 18.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(22.0 / -mv.z, 2.0, 7.5);
        gl_Position = projectionMatrix * mv;
      }
    `,fragmentShader:`
      varying float vTwinkle;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        if (r > 0.5) discard;
        float glow = smoothstep(0.5, 0.05, r);
        gl_FragColor = vec4(vec3(0.45, 1.35, 1.65) * glow, glow * vTwinkle * 0.85);
      }
    `})}function wo(){return new W({transparent:!0,depthWrite:!1,side:J,uniforms:{uTime:{value:0},uTint:{value:new L(5425384)},uFoamColor:{value:new L(14350079)}},vertexShader:`
      varying vec2 vUv; varying vec3 vNormalW; varying vec3 vViewDir;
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
      ${ae}
      varying vec2 vUv; varying vec3 vNormalW; varying vec3 vViewDir;
      uniform float uTime; uniform vec3 uTint; uniform vec3 uFoamColor;
      void main() {
        float n1 = vfxNoise(vec2(vUv.x * 9.0, vUv.y * 5.0 + uTime * 2.1));
        float n2 = vfxNoise(vec2(vUv.x * 18.0 + 3.1, vUv.y * 10.0 + uTime * 3.8));
        float streaks = smoothstep(0.32, 0.85, n1 * 0.65 + n2 * 0.35);
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 2.2);
        float edgeFade = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.84, vUv.y)
                       * smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        vec3 col = mix(uTint, uFoamColor * 1.35, clamp(streaks * 0.65 + fresnel * 0.7, 0.0, 1.0));
        gl_FragColor = vec4(col, (0.34 + streaks * 0.38 + fresnel * 0.25) * edgeFade);
      }
    `})}function be({color:s=16773583,intensity:e=1.35,speed:i=.35}={}){return new W({transparent:!0,depthWrite:!1,blending:j,side:J,uniforms:{uTime:{value:0},uColor:{value:new L(s)},uIntensity:{value:e},uSpeed:{value:i}},vertexShader:`
      varying vec2 vUv; varying vec3 vNormalW; varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,fragmentShader:`
      ${ae}
      varying vec2 vUv; varying vec3 vNormalW; varying vec3 vViewDir;
      uniform float uTime; uniform vec3 uColor; uniform float uIntensity; uniform float uSpeed;
      void main() {
        float softEdge = pow(abs(dot(normalize(vNormalW), normalize(vViewDir))), 1.8);
        float endFade = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        float dust = vfxNoise(vec2(vUv.x * 7.0, vUv.y * 4.5 - uTime * uSpeed));
        float mote = smoothstep(0.55, 0.92, dust) * 0.35 + 0.65;
        gl_FragColor = vec4(uColor * uIntensity, softEdge * endFade * mote * 0.36);
      }
    `})}function To(s,e=null){let i=e??{uRevealAlpha:{value:0},uBlinkWarn:{value:0},uTime:{value:0}};return s.transparent=!0,s.customProgramCacheKey=()=>"secret-realm-lantern-dissolve-v4",s.onBeforeCompile=r=>{r.uniforms.uRevealAlpha=i.uRevealAlpha,r.uniforms.uBlinkWarn=i.uBlinkWarn,r.uniforms.uTime=i.uTime,r.vertexShader=r.vertexShader.replace("#include <common>",`#include <common>
varying vec3 vDissolveWorld;`).replace("#include <worldpos_vertex>",`#include <worldpos_vertex>
vDissolveWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`),r.fragmentShader=r.fragmentShader.replace("#include <common>",`#include <common>
${ae}
varying vec3 vDissolveWorld;
uniform float uRevealAlpha;
uniform float uBlinkWarn;
uniform float uTime;`).replace("#include <dithering_fragment>",`float n = vfxNoise(vDissolveWorld.xz * 1.45 + vDissolveWorld.y * 0.6);
        float threshold = 1.0 - uRevealAlpha;
        if (n < threshold) discard;
        float edgeBand = 1.0 - smoothstep(threshold, threshold + 0.09, n);
        float warnPulse = 1.0 + uBlinkWarn * (0.45 + 0.55 * sin(uTime * 22.0));
        gl_FragColor.rgb += vec3(0.45, 1.85, 2.25) * edgeBand * warnPulse;
        #include <dithering_fragment>`)},s.userData.dissolveUniforms=i,s}function go(){return new W({transparent:!0,depthWrite:!1,blending:j,side:J,uniforms:{uTime:{value:0},uDarkReveal:{value:0},uWindStrength:{value:0},uColor:{value:new L(5436159)}},vertexShader:"varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",fragmentShader:`
      varying vec2 vUv;
      uniform float uTime; uniform float uDarkReveal; uniform float uWindStrength; uniform vec3 uColor;
      void main() {
        float flow = sin((vUv.x * 10.0 - uTime * (2.5 + uWindStrength * 5.0)) * 3.14159) * 0.5 + 0.5;
        float core = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
        float ends = smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
        gl_FragColor = vec4(uColor * 1.4, core * ends * (0.25 + flow * 0.75) * uDarkReveal * (0.35 + uWindStrength * 0.65));
      }
    `})}function yo(s=3725813){return new W({transparent:!0,depthWrite:!1,blending:j,side:J,uniforms:{uProgress:{value:0},uColor:{value:new L(s)}},vertexShader:`
      varying vec3 vNormalW; varying vec3 vViewDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,fragmentShader:`
      varying vec3 vNormalW; varying vec3 vViewDir;
      uniform float uProgress; uniform vec3 uColor;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 3.2);
        float fade = (1.0 - uProgress) * smoothstep(0.0, 0.08, uProgress);
        gl_FragColor = vec4(uColor * 1.9, rim * fade * 0.9);
      }
    `})}function xo(s,e){return s.customProgramCacheKey=()=>"secret-realm-sonar-scan-v4",s.onBeforeCompile=i=>{i.uniforms.uSonarOrigin=e.uSonarOrigin,i.uniforms.uSonarRadius=e.uSonarRadius,i.uniforms.uSonarStrength=e.uSonarStrength,i.vertexShader=i.vertexShader.replace("#include <common>",`#include <common>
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
        #include <dithering_fragment>`)},s}function Mo(){let s=new D,e=new W({transparent:!0,depthWrite:!1,side:J,uniforms:{uTime:{value:0},uOpacity:{value:0}},vertexShader:`
      varying vec2 vUv; uniform float uTime;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float crest = smoothstep(0.35, 1.0, uv.y);
        pos.z += crest * 2.2 + sin(uv.x * 16.0 + uTime * 11.0) * 0.35 * crest;
        pos.y += cos(uv.x * 10.0 - uTime * 8.0) * 0.22;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,fragmentShader:`
      ${ae}
      varying vec2 vUv; uniform float uTime; uniform float uOpacity;
      void main() {
        float n1 = vfxNoise(vec2(vUv.x * 14.0, vUv.y * 9.0 - uTime * 6.5));
        float n2 = vfxNoise(vec2(vUv.x * 26.0, vUv.y * 16.0 - uTime * 9.5));
        float foam = smoothstep(0.38, 0.85, vUv.y + (n1 * 0.6 + n2 * 0.4) * 0.42);
        gl_FragColor = vec4(mix(vec3(0.06, 0.36, 0.52), vec3(0.95, 1.15, 1.35), foam), (0.72 + foam * 0.26) * uOpacity);
      }
    `});[0,1.8,3.6].forEach((l,h)=>{let v=new d(new ee(16.5,5.4-h*.5,28,16),e);v.rotation.y=-Math.PI/2,v.position.set(l,2.3-h*.2,0),s.add(v)});let i=180,r=new Float32Array(i*3);for(let l=0;l<i;l++)r[l*3]=(Math.random()-.3)*4.5,r[l*3+1]=.4+Math.random()*4.8,r[l*3+2]=(Math.random()-.5)*15.5;let n=new de;n.setAttribute("position",new xe(r,3));let c=new Kt({color:14678271,size:.34,transparent:!0,opacity:0,blending:j,depthWrite:!1}),m=new Ee(n,c);s.add(m);let a=new W({transparent:!0,depthWrite:!1,blending:j,uniforms:{uTime:{value:0},uIntensity:{value:0}},vertexShader:"varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",fragmentShader:`
      ${ae}
      varying vec2 vUv; uniform float uTime; uniform float uIntensity;
      void main() {
        float streak = vfxNoise(vec2(vUv.x * 10.0 + uTime * 7.5, vUv.y * 24.0));
        float lines = smoothstep(0.55, 0.92, streak);
        float edge = smoothstep(0.0, 0.15, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
        gl_FragColor = vec4(vec3(0.45, 1.25, 1.55), lines * edge * uIntensity * 0.75);
      }
    `}),f=new d(new ee(30,14),a);return f.rotation.x=-Math.PI/2,f.position.set(34,-3.92,0),{waveGroup:s,floorRushMesh:f,update(l,h,v,x){e.uniforms.uTime.value=l,a.uniforms.uTime.value=l,a.uniforms.uIntensity.value=h==="warning"?v:h==="surge"?1:0,f.visible=h==="warning"||h==="surge";let G=h==="surge";if(s.visible=G,G){s.position.set(49-x*30,-4,0);let S=Math.sin(x*Math.PI);e.uniforms.uOpacity.value=S,c.opacity=S*.92,m.position.y=Math.sin(l*14)*.25}}}}function bo(s=3725813){return new W({transparent:!0,depthWrite:!1,blending:j,uniforms:{uTime:{value:0},uFill:{value:0},uColor:{value:new L(s)}},vertexShader:"varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",fragmentShader:`
      varying vec2 vUv; uniform float uTime; uniform float uFill; uniform vec3 uColor;
      void main() {
        if (vUv.x > uFill) discard;
        float pulse = sin(vUv.x * 18.0 - uTime * 6.5) * 0.35 + 0.65;
        float headGlow = smoothstep(uFill - 0.12, uFill, vUv.x) * 1.4;
        gl_FragColor = vec4(uColor * (1.2 + pulse * 0.6 + headGlow), 0.85);
      }
    `})}function So(){return new W({transparent:!0,depthWrite:!1,uniforms:{uTime:{value:0},uSurgeIntensity:{value:0},uClimaxGlow:{value:0}},vertexShader:`
      varying vec3 vWorldPos; varying vec3 vViewDir;
      uniform float uTime; uniform float uSurgeIntensity;
      void main() {
        vec3 pos = position;
        float amp = 0.04 + uSurgeIntensity * 0.22;
        float freq = 0.35 + uSurgeIntensity * 0.55;
        pos.y += sin(pos.x * freq + uTime * 2.2) * cos(pos.z * freq - uTime * 1.8) * amp;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,fragmentShader:`
      ${ae}
      varying vec3 vWorldPos; varying vec3 vViewDir;
      uniform float uTime; uniform float uSurgeIntensity; uniform float uClimaxGlow;
      void main() {
        vec2 p = vWorldPos.xz * 0.22;
        float c1 = vfxNoise(p + vec2(uTime * 0.24, -uTime * 0.18));
        float c2 = vfxNoise(p * 1.9 - vec2(uTime * 0.31, uTime * 0.26));
        float caustic = pow(smoothstep(0.42, 0.88, c1 * 0.55 + c2 * 0.45), 2.4);
        float r = length(vWorldPos.xz);
        float towerRing = exp(-abs(r - 5.4) * 1.4) * (0.45 + 0.55 * sin(uTime * 2.0));
        float fresnel = pow(1.0 - clamp(vViewDir.y, 0.0, 1.0), 3.0);
        vec3 baseCol = mix(vec3(0.03, 0.12, 0.19), vec3(0.08, 0.30, 0.42), fresnel);
        vec3 causticCol = vec3(0.28, 0.95, 1.2) * (caustic * 0.65 + towerRing * 0.9);
        vec3 climaxCol = vec3(1.0, 0.92, 0.72) * exp(-r * 0.09) * uClimaxGlow * 0.9;
        vec3 surgeFoam = vec3(0.75, 0.95, 1.05) * smoothstep(0.62, 0.92, c2) * uSurgeIntensity * 0.5;
        gl_FragColor = vec4(baseCol + causticCol + climaxCol + surgeFoam, 0.88);
      }
    `})}function Co(){return new W({transparent:!0,depthWrite:!1,blending:j,uniforms:{uTime:{value:0},uIntensity:{value:0}},vertexShader:`
      attribute vec3 aSeed; varying float vAlpha;
      uniform float uTime; uniform float uIntensity;
      void main() {
        float cycle = fract(aSeed.y + uTime * aSeed.z * 0.18);
        float angle = aSeed.y * 6.28318 + uTime * (0.5 + aSeed.z * 0.6);
        float y = -1.0 + cycle * 28.0;
        vec3 offset = vec3(cos(angle) * aSeed.x, y, sin(angle) * aSeed.x);
        vec3 pos = position * (0.65 + 0.5 * sin(uTime * 4.0 + aSeed.y * 12.0)) + offset;
        vAlpha = sin(cycle * 3.14159) * uIntensity;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,fragmentShader:"varying float vAlpha; void main() { gl_FragColor = vec4(vec3(0.65, 1.65, 2.05), vAlpha * 0.9); }"})}var Ne=class{constructor(e,i=[],r=1){this.waterMesh=e,this.rafts=i,this.currentY=me[r]??0,this.targetY=this.currentY}setTargetLevel(e){this.targetY=me[e]??0}update(e,i){let r=1-Math.exp(-e*1.8);this.currentY+=(this.targetY-this.currentY)*r,this.waterMesh&&(this.waterMesh.position.y=this.currentY);for(let n=0;n<this.rafts.length;n++){let c=this.rafts[n],m=c.userData.minFloorY??-3.8,a=Math.sin(i*1.7+n*2.1)*.06;c.position.y=Math.max(m,this.currentY+.14+a)}return this.currentY}},je=class{constructor({emitters:e=[],mirrors:i=[],receivers:r=[],blockers:n=[],maxBounces:c=6}={}){this.emitters=e,this.mirrors=i,this.receivers=r,this.blockers=n,this.maxBounces=c,this.raycaster=new to}solve(e){let i=[],r=new Set,n=[],c=this.mirrors.map(f=>f.mesh),m=this.receivers.map(f=>f.mesh),a=[...c,...m,...this.blockers];for(let f of this.emitters){let l=f.origin.clone(),h=f.dir.clone().normalize(),v=null;for(let x=0;x<this.maxBounces&&!(l.y<=e);x++){this.raycaster.set(l,h),this.raycaster.far=90;let G=this.raycaster.intersectObjects(a,!1),S=l.clone().addScaledVector(h,90),y=null,b=!1;if(h.y<-1e-4){let z=(e-l.y)/h.y;z>0&&z<90&&(S=l.clone().addScaledVector(h,z),b=!0)}for(let z of G){let A=this.mirrors.find(k=>k.mesh===z.object);if(!(A&&A.id===v&&z.distance<.25)){if(z.point.y<=e)break;z.distance<l.distanceTo(S)&&(S=z.point.clone(),y=z,b=!1);break}}if(i.push({start:l.clone(),end:S.clone()}),b){n.push({point:S.clone(),kind:"water"});break}if(!y)break;let p=this.receivers.find(z=>z.mesh===y.object);if(p){r.add(p.id),n.push({point:y.point.clone(),kind:"receiver"});break}let Y=this.mirrors.find(z=>z.mesh===y.object);if(Y){n.push({point:y.point.clone(),kind:"mirror"});let z=(Y.normalLocal??new w(0,0,1)).clone().transformDirection(Y.mesh.matrixWorld).normalize();z.dot(h)>0&&z.negate(),h=h.clone().reflect(z).normalize(),l=y.point.clone().addScaledVector(h,.08),v=Y.id;continue}break}}return{segments:i,hitReceivers:r,hitPoints:n}}},He=class{constructor(e=[],{revealDuration:i=2.5,revealRadius:r=11,maxOil:n=100}={}){this.platforms=e.map(c=>({mesh:c,timer:0,solid:!1})),this.revealDuration=i,this.revealRadius=r,this.maxOil=n,this.oil=n,this.windClock=0}refillOil(){this.oil=this.maxOil}sampleSolidFloorY(e,i){for(let r of this.platforms){if(!r.solid)continue;let n=r.mesh.userData.halfWidth??1.45,c=r.mesh.userData.halfDepth??1.45;if(Math.abs(e-r.mesh.position.x)<=n&&Math.abs(i-r.mesh.position.z)<=c)return r.mesh.position.y+(r.mesh.userData.halfHeight??.225)}return null}update(e,i,r,n){this.windClock=(this.windClock+e)%7;let c=this.windClock>4.5?Math.sin((this.windClock-4.5)/2.5*Math.PI):0,a=i.x<-25&&i.x>-50?c*3.4:0,f=r&&this.oil>0;f&&(this.oil=Math.max(0,this.oil-e*5.2));for(let l of this.platforms){let h=l.mesh.position.distanceTo(i);f&&h<=this.revealRadius?l.timer=this.revealDuration:l.timer=Math.max(0,l.timer-e),l.solid=l.timer>.08;let v=l.mesh.material?.userData?.dissolveUniforms;v&&(v.uRevealAlpha.value=Math.min(1,l.timer/.55),v.uBlinkWarn.value=l.timer>0&&l.timer<.8?1:0,v.uTime.value=n),l.mesh.visible=l.timer>.01}return{oil01:this.oil/this.maxOil,windStrength:c,windPushZ:a,darkReveal01:f?0:1}}},$e=class{constructor({echoDelayMs:e=1200,toleranceMs:i=320}={}){this.echoDelayMs=e,this.toleranceMs=i,this.pendingRootTs=null,this.solved=!1}onNotePlayed(e,i,r=Date.now()){if(this.solved||!i)return{status:"ignored"};let n=(e%12+12)%12;if(n===9&&this.pendingRootTs!==null){let c=r-this.pendingRootTs;return Math.abs(c-this.echoDelayMs)<=this.toleranceMs?(this.solved=!0,this.pendingRootTs=null,{status:"chord-unlocked",elapsed:c}):{status:"off-beat",elapsed:c}}return n===2?(this.pendingRootTs=r,{status:"echo-primed",targetMs:r+this.echoDelayMs}):{status:"wrong-pitch"}}},Xe=class{constructor(e={},i=[]){this.anchors=e,this.safeAlcoves=i,this.fadeTimer=0,this.fadeDuration=.8,this.pendingTarget=null}isProtectedInAlcove(e){return this.safeAlcoves.some(i=>e.distanceTo(i.center)<=i.radius)}trigger(e){return this.fadeTimer>0?!1:(this.pendingTarget=this.anchors[e]??Object.values(this.anchors)[0]??new w(0,2.6,20),this.fadeTimer=this.fadeDuration,!0)}update(e,i){if(this.fadeTimer<=0)return 0;let r=this.fadeTimer;this.fadeTimer=Math.max(0,this.fadeTimer-e);let n=this.fadeDuration*.5;return r>n&&this.fadeTimer<=n&&this.pendingTarget&&(i(this.pendingTarget),this.pendingTarget=null),1-Math.abs(this.fadeTimer/n-1)}};var Ze={entry_ledge:new w(0,2.6,20),east_dock:new w(24,1,2),west_brazier_1:new w(-24,1.4,0),west_brazier_2:new w(-36,3.2,-3),west_brazier_3:new w(-48,5.4,0),north_hall:new w(0,1.4,-25),star_chamber:new w(0,9,38)},Go=[{center:new w(28,-3.5,6.2),radius:2.6},{center:new w(36,-3.5,-6.2),radius:2.6},{center:new w(44,-3.5,5.8),radius:2.6}];function rr({scene:s,mainWorldGroup:e,models:i=null,onRealmToggle:r=null,onNetworkEvent:n=null,onClimaxReward:c=null,onStatusHint:m=null}){let a=new D;a.name="SecretRealm_SunkenStarAbyss",a.visible=!1,s.add(a);let f=ro(),l=!1,h=-1,v=!1,x=!1,G=!1,S=[],y={uSonarOrigin:{value:new w},uSonarRadius:{value:0},uSonarStrength:{value:0}},b=t=>{f.showToast(t),m?.(t)},p=new Fe({onChange(t,o,u){t==="water"?(oe.setTargetLevel(o.waterLevel),nt(),ye(),u.fromRemote||n?.("realm-water",{level:o.waterLevel})):t==="mirror"?(it(),ye(),u.fromRemote||n?.("realm-mirror",{mirrorId:u.mirrorId,angle:u.angle})):t==="brazier"?(st(),u.fromRemote||n?.("realm-brazier",{brazierId:u.brazierId})):t==="seal"?(rt(),u.fromRemote||n?.("realm-seal",{seal:u.seal}),u.allUnlocked&&h<0&&!o.climaxCompleted&&(h=0)):t==="star-chamber"?(De.visible=!1,u.fromRemote||n?.("realm-star-chamber",{})):t==="remote-snapshot"&&(oe.setTargetLevel(o.waterLevel),nt(),it(),st(),rt(),ye())}});a.add(new Jt(6079720,1718344,1.55));let Y=new Qt(15005439,1.45);Y.position.set(14,38,18),a.add(Y);let z=new yt(3725813,2.8,52);z.position.set(0,10.5,0),a.add(z);let A=no(512),k=xo(new te({color:16777215,map:A.map,normalMap:A.normalMap,normalScale:new Nt(.85,.85),roughnessMap:A.roughnessMap,roughness:1,metalness:.08}),y),E=new te({color:3855560,emissive:new L(1943736),emissiveIntensity:.85,transparent:!0,opacity:.72,side:J}),B=new te({color:12752989,roughness:.32,metalness:.8}),$=new te({color:13694207,roughness:.07,metalness:.94}),_=new te({color:4907775,emissive:new L(3725813),emissiveIntensity:1.55,roughness:.2}),F=new te({color:16766323,emissive:new L(16757596),emissiveIntensity:1.65,roughness:.22}),X=po();a.add(new d(new Tt(84,36,24),X));let fe=wo(),Se=be({color:9168127,intensity:.75,speed:.5});a.add(co(fe,Se));let he=300,re=new de,Ce=new Float32Array(he*3),Mt=new Float32Array(he);for(let t=0;t<he;t++){let o=Math.random()*Math.PI*2,u=6+Math.random()*52;Ce[t*3]=Math.cos(o)*u,Ce[t*3+1]=-2.5+Math.random()*24,Ce[t*3+2]=Math.sin(o)*u,Mt[t]=Math.random()}re.setAttribute("position",new xe(Ce,3)),re.setAttribute("aPhase",new xe(Mt,1));let bt=vo();a.add(new Ee(re,bt));let qe=new d(new ht(66,48),k);qe.rotation.x=-Math.PI/2,qe.position.y=-4,a.add(qe);let St=new d(new R(6.8,8.2,6.4,12),k);St.position.set(0,-.8,21.5),a.add(St),[{pos:[0,2.2,16],rotY:0},{pos:[22,.2,0],rotY:Math.PI/2},{pos:[-22,.2,0],rotY:Math.PI/2},{pos:[0,.2,-22],rotY:0}].forEach(t=>{let o=ao({stoneMat:k,bronzeMat:B,glowMat:_,amberMat:F,vineMat:E});o.position.set(...t.pos),o.rotation.y=t.rotY,a.add(o)});let Ct=so({stoneMat:k,runeMat:_,length:14,width:4});Ct.position.set(0,1.1,-28),a.add(Ct),a.add(fo(k,B));let Z=ho(B,F,_);Z.group.position.set(0,8.6,40.5),a.add(Z.group);let se=[1,2,3],pe=!1,Gt=[Ye(new w(-23,.8,3.5),11.5,2.3),Ye(new w(24,.6,-5),11.5,2.3),Ye(new w(0,1,9.5),16.5,2.5)];Gt.forEach(t=>a.add(t.group));let Ke=[],ko=new R(1.8,3.6,30,7),Je=new Me(ko,k,24),q=new We;for(let t=0;t<24;t++){let o=t/24*Math.PI*2,u=56+t%3*4.5;q.position.set(Math.cos(o)*u,10.5,Math.sin(o)*u),q.rotation.set(0,o,(t%2?1:-1)*.07),q.scale.set(.95+t%3*.35,1+t%4*.2,.95+t%2*.3),q.updateMatrix(),Je.setMatrixAt(t,q.matrix)}Je.instanceMatrix.needsUpdate=!0,a.add(Je);let Ao=io(),Qe=new Me(Ao,_,36);for(let t=0;t<36;t++){let o=t/36*Math.PI*2,u=26+t%4*5.2;q.position.set(Math.cos(o)*u,-4,Math.sin(o)*u),q.rotation.set(0,o*1.7,0),q.scale.setScalar(.85+t%4*.32),q.updateMatrix(),Qe.setMatrixAt(t,q.matrix)}Qe.instanceMatrix.needsUpdate=!0,a.add(Qe);let kt=new ht(64,64);kt.rotateX(-Math.PI/2);let ve=So(),et=new d(kt,ve);et.position.y=me[p.state.waterLevel],a.add(et);let At=uo(24);a.add(At.mesh);let Ut=mo(12);a.add(Ut.group);let we=0,zt=new d(new ee(7.5,9,20,20),fe);zt.position.set(0,4.5,35.5),a.add(zt);let tt=lo({stoneMat:k,bronzeMat:B,glowCyanMat:_,glowGoldMat:F});a.add(tt.group);let{sealRings:Uo,armillaryGroup:zo,starCore:ne,collider:_o}=tt,ot=Array.from({length:16},(t,o)=>{let u=o/16*Math.PI*2.2,T=new d(new P(2.4,.35,1.5),k),M=1.2+o*1.05;return T.position.set(Math.cos(u)*5.8,p.state.climaxCompleted?M:-6,Math.sin(u)*5.8),T.rotation.y=-u,T.userData.targetY=M,tt.group.add(T),T}),_t=be({color:16773583,intensity:1.5}),Ge=new d(new R(2.8,9.5,36,24,1,!0),_t);Ge.position.set(0,20,0),Ge.visible=p.state.climaxCompleted,a.add(Ge);let Rt=500,ke=new eo,Dt=new O(.08,0);ke.index=Dt.index,ke.attributes.position=Dt.attributes.position;let Ae=new Float32Array(Rt*3);for(let t=0;t<Rt;t++)Ae[t*3]=2.8+Math.random()*11.5,Ae[t*3+1]=Math.random(),Ae[t*3+2]=.5+Math.random()*1.2;ke.setAttribute("aSeed",new qt(Ae,3));let Ue=Co(),ze=new d(ke,Ue);ze.frustumCulled=!1,ze.visible=p.state.climaxCompleted,a.add(ze);let _e=be({color:4907775,intensity:1.25,speed:.6}),ie={eastTide:new d(new R(.35,.9,20,12,1,!0),_e),westMist:new d(new R(.35,.9,20,12,1,!0),_e),northEcho:new d(new R(.35,.9,20,12,1,!0),_e)};ie.eastTide.position.set(42,6,0),ie.westMist.position.set(-48,14,0),ie.northEcho.position.set(0,11,-34),Object.values(ie).forEach(t=>a.add(t));function rt(){ie.eastTide.visible=!p.state.sealsUnlocked.eastTide,ie.westMist.visible=!p.state.sealsUnlocked.westMist,ie.northEcho.visible=!p.state.sealsUnlocked.northEcho}Go.forEach(t=>{let o=new D;o.position.set(t.center.x,-4,t.center.z);let u=new d(new H(2,.38,8,18,Math.PI),k);u.position.y=1.8;let T=new d(new wt(1.6,2.2,24),F);T.rotation.x=-Math.PI/2,T.position.y=.08;let M=new yt(16757847,1.6,10);M.position.y=2.2,o.add(u,T,M),a.add(o)});let Vt=[{x:20,z:4,minFloorY:-3.8},{x:-16,z:-12,minFloorY:-3.8}].map(t=>{let o=new D,u=new d(new P(3.6,.3,2.4),B),T=new d(new O(.28,0),F);return T.position.set(1.4,.75,0),o.add(u,T),o.position.set(t.x,0,t.z),o.userData.minFloorY=t.minFloorY,a.add(o),o}),oe=new Ne(et,Vt,p.state.waterLevel),Re=[{id:"stele_low",pos:new w(24,-3.5,-2)},{id:"stele_mid",pos:new w(24,1,6)},{id:"stele_high",pos:new w(22,7.2,0)}].map(t=>{let o=new D;o.position.copy(t.pos);let u=new d(new R(.45,.65,3,6),k),T=[0,1,2].map(C=>{let I=new d(new P(.45,.22,.52),_.clone());return I.position.y=-.6+C*.65,o.add(I),I});o.add(u);let M=xt(8319743);return M.position.y=2.35,o.add(M),Ke.push(M),a.add(o),{...t,mesh:o,slots:T}});function nt(){Re.forEach(t=>{t.slots.forEach((o,u)=>{o.material.emissiveIntensity=u<=p.state.waterLevel?1.8:.1})})}let N=new d(new O(.65,0),F);N.position.set(42,-3.1,0),N.visible=!p.state.sealsUnlocked.eastTide,a.add(N);let le=new w(24,7.4,2),Te=new w(38,-3.4,-5.5),ce=[[14,1.4,12],[22,2.2,-4],[10,2.6,-18],[-14,1.6,12],[-22,2.4,-2],[-12,2.8,-18]].map(([t,o,u],T)=>{let M=new d(new R(.75,.95,1.2,8),k);M.position.set(t,o-1.1,u),a.add(M);let C=new d(new R(.95,.95,.16,20),$);C.rotation.x=Math.PI/2;let I=new d(new H(.98,.1,8,24),B),V=new D;V.position.set(t,o,u),V.add(C,I);let ue=xt(16766323);return ue.position.y=1.65,V.add(ue),Ke.push(ue),a.add(V),{id:T,mesh:C,pivot:V,normalLocal:new w(0,1,0)}}),Pt=[{id:"west_tower_lock",sealName:"westMist",pos:[-5.2,4.2,0]},{id:"star_chamber_lock",isStarChamber:!0,pos:[0,8.8,35]}].map(t=>{let o=new d(new O(.95,0),_.clone());return o.position.set(...t.pos),a.add(o),{...t,mesh:o}}),De=new d(new P(4.2,4.8,.6),k);De.position.set(0,9,36.2),De.visible=!p.state.starChamberOpened,a.add(De);let Ro=[[3,60,0],[0,120,1]].map(([t,o,u])=>{let T=ce[t].pivot.position,M=mt.degToRad(o),C=new w(Math.sin(M),0,Math.cos(M)),I=Pt[u].mesh.position.clone().sub(T).normalize().reflect(C);return{origin:T.clone().addScaledVector(I,-5),dir:I}}),Do=new je({emitters:Ro,mirrors:ce,receivers:Pt,blockers:[_o]}),ge=new D;a.add(ge);let Bt=be({color:8319743,intensity:1.9,speed:1.2});function it(){for(let t of ce)t.pivot.rotation.y=mt.degToRad(p.state.mirrorAngles[t.id]??0),t.pivot.updateMatrixWorld(!0)}function It(){G&&x&&(p.openStarChamber(),b("星图密室已开启——瀑布上方传来古老星盘的共鸣"))}function ye(){for(;ge.children.length;)ge.children.pop().geometry?.dispose();a.updateMatrixWorld(!0);let{segments:t,hitReceivers:o,hitPoints:u}=Do.solve(oe.currentY),T=new w(0,1,0);for(let M of t){let C=M.start.distanceTo(M.end);if(C<.05)continue;let I=new R(.16,.16,C,8,1,!0),V=new d(I,Bt);V.position.copy(M.start).add(M.end).multiplyScalar(.5),V.quaternion.setFromUnitVectors(T,M.end.clone().sub(M.start).normalize()),ge.add(V)}for(let M of u){let C=new d(new O(M.kind==="receiver"?.55:.28,0),_);C.position.copy(M.point),ge.add(C)}o.has("west_tower_lock")&&p.unlockSeal("westMist"),G=o.has("star_chamber_lock"),It()}let Vo=[-28,-32,-36,-40,-44].map((t,o)=>{let u=To(k.clone()),T=new d(new P(2.8,.45,2.8),u);return T.position.set(t,1.4+o*.85,(o%2===0?1:-1)*1.4),T.userData={halfWidth:1.45,halfDepth:1.45,halfHeight:.225},a.add(T),T}),at=new He(Vo),Po=new vt([new w(-36,3,-14),new w(-36,3.5,0),new w(-36,3,14)]),Ve=go();a.add(new d(new gt(Po,28,.25,6,!1),Ve));let Wt=["west_brazier_1","west_brazier_2","west_brazier_3"].map(t=>{let o=Ze[t],u=new d(new R(.62,.35,1.1,10),k.clone());return u.position.set(o.x,o.y-.5,o.z),a.add(u),{id:t,mesh:u}});function st(){for(let t of Wt){let o=p.state.litBraziers.includes(t.id);t.mesh.material.emissive=new L(o?16751931:0),t.mesh.material.emissiveIntensity=o?1.5:0}}let Bo=new $e,Pe=new w(0,1.4,-34),lt=new d(new wt(2.4,3,32),_);lt.rotation.x=-Math.PI/2,lt.position.copy(Pe),a.add(lt);let Be=Mo();a.add(Be.waveGroup,Be.floorRushMesh);let Et=[0,1,2].map(()=>bo(3725813));[[new w(24,1,0),new w(12,3,0),new w(4.5,4.2,0)],[new w(-24,1,0),new w(-12,4,0),new w(-4.5,7.6,0)],[new w(0,1,-24),new w(0,6,-12),new w(0,11,-4.5)]].forEach((t,o)=>{a.add(new d(new gt(new vt(t),24,.14,6,!1),Et[o]))});let Ie=new Xe(Ze,Go);nt(),it(),st(),rt(),ye();function Lt(t){for(let o of Re)if(t.distanceTo(o.pos)<=3.2)return"[E] 切换全局水位（低 / 中 / 高）";for(let o of ce)if(t.distanceTo(o.pivot.position)<=3.2)return"[E] 旋转古石镜（+15°）调整光束";return!p.state.sealsUnlocked.eastTide&&!v&&t.distanceTo(N.position)<=2.8?"[E] 拾取湖底光核":v&&t.distanceTo(le)<=3.4?"[E] 放入光核，连通东侧潮汐水脉":!p.state.sealsUnlocked.northEcho&&t.distanceTo(Pe)<=3.4?"站在声学环内：敲低音 D，等 1.2 秒回声响起时叠敲 A":p.state.starChamberOpened&&!pe&&t.distanceTo(Z.group.position)<=3.8?"[E] 旋转星盘环，校准沉星密室星轨":p.state.climaxCompleted&&t.distanceTo(ne.position)<=3.8?"[E] 触碰沉星核心，乘流返回主世界瀑布顶":""}return{group:a,store:p,hud:f,isActive:()=>l,getContextualPrompt:Lt,findInteraction(t){if(!l)return null;for(let o of Re)if(t.distanceTo(o.pos)<=3.2)return{label:"切换全局水位",anchor:[o.pos.x,o.pos.y+1.4,o.pos.z]};for(let o of ce)if(t.distanceTo(o.pivot.position)<=3.2)return{label:"旋转古石镜（+15°）",anchor:[o.pivot.position.x,o.pivot.position.y+1.5,o.pivot.position.z]};return!p.state.sealsUnlocked.eastTide&&!v&&t.distanceTo(N.position)<=2.8?{label:"拾取湖底光核",anchor:[N.position.x,N.position.y+.8,N.position.z]}:v&&t.distanceTo(le)<=3.4?{label:"放入光核连通水脉",anchor:[le.x,le.y+1,le.z]}:!x&&p.state.waterLevel===0&&t.distanceTo(Te)<=2.8?{label:"触动湖底暗纹机关",anchor:[Te.x,Te.y+.8,Te.z]}:p.state.starChamberOpened&&!pe&&t.distanceTo(Z.group.position)<=3.8?{label:"旋转星盘校准星轨",anchor:[Z.group.position.x,Z.group.position.y+1.2,Z.group.position.z]}:p.state.climaxCompleted&&t.distanceTo(ne.position)<=3.8?{label:"触碰沉星核心返回瀑布顶",anchor:[ne.position.x,ne.position.y+1,ne.position.z]}:Math.hypot(t.x,t.z-35.5)<=3.8&&t.y<=6.5?{label:"穿过水帘返回溪谷",anchor:[0,3.8,35.5]}:null},enter(t){l||(l=!0,we=1.4,p.unlockEntrance(),e&&(e.visible=!1),a.visible=!0,f.show(),f.showToast("已进入沉星镜渊：沿光柱解开东、西、北三道水脉封印",4800),t.copy(Ze.entry_ledge),r?.(!0,p.state))},exit(t,o=!1){l&&(l=!1,a.visible=!1,f.hide(),e&&(e.visible=!0),r?.(!1,{returnToWaterfallTop:o,state:p.state}))},interact(t){if(!l)return null;for(let o of Re)if(t.distanceTo(o.pos)<=3.2){let u=(p.state.waterLevel+1)%3;return p.setWaterLevel(u),b(`水位切换至：${["低水位（露出湖底）","中水位（对齐光镜）","高水位（浮舟登顶）"][u]}`),{type:"sluice",level:u}}for(let o of ce)if(t.distanceTo(o.pivot.position)<=3.2)return p.rotateMirror(o.id,15),{type:"mirror",mirrorId:o.id,angle:p.state.mirrorAngles[o.id]};if(!p.state.sealsUnlocked.eastTide&&!v&&t.distanceTo(N.position)<=2.8)return v=!0,N.visible=!1,b("已拾取湖底光核：躲开暗涌并切高水位送至东侧高台祭坛"),{type:"east-core-pickup"};if(v&&t.distanceTo(le)<=3.4)return v=!1,p.unlockSeal("eastTide"),b("东侧潮汐水脉已连通！"),{type:"east-seal-unlock"};if(!x&&p.state.waterLevel===0&&t.distanceTo(Te)<=2.8)return x=!0,b("湖底隐藏暗纹机关已触发"),It(),{type:"sunken-switch"};if(p.state.starChamberOpened&&!pe&&t.distanceTo(Z.group.position)<=3.8){let o=se.findIndex(u=>u!==0);if(o>=0)return se[o]=(se[o]+1)%4,se.every(u=>u===0)?(pe=!0,b("三环浑天星盘已对齐！星图密室共鸣解锁"),c?.()):b(`已校准第 ${o+1} 环星轨`),{type:"astrolabe",ring:o,solved:pe,steps:[...se]}}return p.state.climaxCompleted&&t.distanceTo(ne.position)<=3.8?(this.exit(t,!0),{type:"climax-return"}):Math.hypot(t.x,t.z-35.5)<=3.8&&t.y<=6.5?(this.exit(t,!1),{type:"exit-portal"}):null},sampleFloorY(t,o,u=1/0){if(!l)return null;let T=null,M=C=>{C!=null&&C<=u+1.1&&(T===null||C>T)&&(T=C)};M(at.sampleSolidFloorY(t,o));for(let C of Vt)Math.abs(t-C.position.x)<=1.85&&Math.abs(o-C.position.z)<=1.25&&M(C.position.y+.2);for(let C of ot)C.position.y>-2&&Math.hypot(t-C.position.x,o-C.position.z)<=1.55&&M(C.position.y+.18);(Math.hypot(t,o-21.5)<=7.2||Math.abs(t)<=3.8&&o>=18&&o<=36.5)&&M(2.6),Math.abs(t)<=2.4&&o>=-36&&o<=-18&&M(1.4),Math.hypot(t,o-39)<=6.2&&M(9);for(let C of Object.values(Ze))Math.hypot(t-C.x,o-C.z)<=3.8&&M(C.y);return Math.hypot(t,o)<=66&&M(-4),T},spawnSonarPulse(t,o=3725813){let u=yo(o),T=new d(new Tt(1,20,14),u);T.position.copy(t),a.add(T),S.push({mesh:T,mat:u,origin:t.clone(),age:0,duration:1.1})},onHandpanNote(t,o){if(!l)return null;this.spawnSonarPulse(o);let u=o.distanceTo(Pe)<=3.4,T=Bo.onNotePlayed(t,u);return T.status==="echo-primed"&&b("回声正在洞壁反射…1.2 秒后叠敲 A 音形成五度和弦！"),T.status==="chord-unlocked"&&(this.spawnSonarPulse(Pe,16765286),p.unlockSeal("northEcho"),b("北侧回声封印已震碎！")),T},update(t,o,{playerPos:u,lanternOn:T,onTeleport:M}){if(!l)return{fade01:0,surgeWarning01:0,oil01:1,windPushZ:0};X.uniforms.uTime.value=o,bt.uniforms.uTime.value=o,fe.uniforms.uTime.value=o,Se.uniforms.uTime.value=o,_t.uniforms.uTime.value=o,_e.uniforms.uTime.value=o,Bt.uniforms.uTime.value=o,Ve.uniforms.uTime.value=o,ve.uniforms.uTime.value=o,Ue.uniforms.uTime.value=o;let C=oe.currentY;oe.update(t,o),Math.abs(oe.currentY-C)>.02&&ye(),Uo.forEach((g,U)=>{g.rotation.z+=t*(.25+U*.12)*(U%2===0?1:-1)}),zo.rotation.y+=t*.45,ne.rotation.y+=t*.8,N.rotation.y+=t*1.6;let I=at.update(t,u,T,o);Ve.uniforms.uDarkReveal.value=I.darkReveal01,Ve.uniforms.uWindStrength.value=I.windStrength;for(let g of Wt)u.distanceTo(g.mesh.position)<2.6&&(p.lightBrazier(g.id)&&b("已点燃古石火盆（存档点 + 补满灯油）"),at.refillOil());if(S.length>0){let g=S[S.length-1],U=Math.min(1,g.age/g.duration);y.uSonarOrigin.value.copy(g.origin),y.uSonarRadius.value=.5+U*21.5,y.uSonarStrength.value=1-U}else y.uSonarStrength.value=0;for(let g=S.length-1;g>=0;g--){let U=S[g];U.age+=t;let K=Math.min(1,U.age/U.duration);U.mat.uniforms.uProgress.value=K,U.mesh.scale.setScalar(.5+K*21.5),K>=1&&(a.remove(U.mesh),U.mesh.geometry.dispose(),U.mat.dispose(),S.splice(g,1))}let V=p.tickSurge(t);ve.uniforms.uSurgeIntensity.value=V.warning01,Be.update(o,V.phase,V.warning01,V.waveProgress);let ue=Ie.isProtectedInAlcove(u);if(V.phase==="surge"){let g=Be.waveGroup.position.x;u.x>22&&u.y<-2&&Math.abs(u.x-g)<2.6&&!ue&&(v&&(v=!1,N.visible=!0),b("被地下激流冲回中庭！下次听到预警请躲入发光的暖色避水石拱"),Ie.trigger("entry_ledge"))}u.y<-7.5&&Ie.trigger(p.state.lastSafeAnchor);let Io=V.phase==="warning"?Math.max(0,Q.cycleSec-p.state.surgeTimer):0;if(f.update({state:p.state,promptText:Lt(u),surgePhase:V.phase,surgeCountdownSec:Io,carryingCore:v,inSafeAlcove:ue}),h>=0&&h<8){if(h+=t,Et.forEach(g=>{g.uniforms.uTime.value=o,g.uniforms.uFill.value=Math.min(1,h/2.5)}),h>=2.5){Ge.visible=!0,ze.visible=!0;let g=Math.min(1,(h-2.5)/3.5);X.uniforms.uClimax.value=g,ve.uniforms.uClimaxGlow.value=g,Ue.uniforms.uIntensity.value=g,ot.forEach((U,K)=>{let ut=Math.max(0,Math.min(1,g*1.4-K/ot.length*.4));U.position.y=-6+(U.userData.targetY+6)*ut})}h>=8&&(p.completeClimax(),b("天窗已开！沿螺旋石阶登上塔顶触碰沉星核心"),c?.())}else p.state.climaxCompleted&&(X.uniforms.uClimax.value=1,ve.uniforms.uClimaxGlow.value=1,Ue.uniforms.uIntensity.value=1);let Wo=Ie.update(t,g=>M?.(g));At.update(o,oe.currentY),Ut.update(o,oe.currentY),Z.rings.forEach((g,U)=>{let K=se[U]*Math.PI/2;g.rotation.z+=(K-g.rotation.z)*Math.min(1,t*6)}),Z.heart.rotation.y=o*1.1,Ke.forEach((g,U)=>{g.rotation.y=o*1.8+U,g.position.y+=Math.sin(o*3+U)*.0025});let ct=0;Gt.forEach((g,U)=>{let K=U<2||p.areAllSealsUnlocked();if(g.setActive(K),K){g.update(o);let ut=Math.hypot(u.x-g.pos.x,u.z-g.pos.z),dt=u.y-g.pos.y;ut<=g.radius&&dt>=-.5&&dt<=g.height&&(ct=Math.max(ct,6.8*(1-Math.max(0,dt/g.height)*.25)))}}),we>0&&(we=Math.max(0,we-t));let Eo=V.warning01*.018+(h>=2.3&&h<=4.2?.024:0);return{fade01:Wo,surgeWarning01:V.warning01,oil01:I.oil01,windPushZ:I.windPushZ,cameraShake:Eo,updraftLiftY:ct,waterVeil01:we/1.4}}}}export{Ze as REALM_ANCHORS,rr as createSecretRealmSystem};
