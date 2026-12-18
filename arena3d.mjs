import {stadium} from './stadium.mjs';
import * as T from './vendor/three.module.min.js';
import {buildBoxer} from './boxer.mjs';

const PI=Math.PI, clamp=x=>Math.max(0,Math.min(1,x));
function ease(x){x=clamp(x);return x*x*(3-2*x)}


export function createArena({ctx,fighterName,scoreboard,txt,box}){
 const preview=parent!==window;
 const renderer=new T.WebGLRenderer({antialias:!preview,alpha:false,powerPreference:'high-performance'});
 const gl=renderer.domElement;
 // Keep capture sharp on a GPU. Reduce fill cost on software-only browsers.
 const context=renderer.getContext();
 const info=context.getExtension('WEBGL_debug_renderer_info');
 const software=info&&/swiftshader|llvmpipe|software/i.test(context.getParameter(info.UNMASKED_RENDERER_WEBGL));
 const scale=software ? (preview ? .45 : 1) : (preview ? .8 : 1.6);
 const interval=software?(preview?100:1000/30):(preview?50:1000/60);
 let pendingFrame=null;
 let landscape,frameW,frameH,frameY;
 function resize(wide){
  landscape=wide;
  frameW=wide?960:540;frameH=wide?540:756;frameY=wide?0:163;
  renderer.setSize(frameW*scale,frameH*scale,false);
  // Keep the action centred below the broadcast strip, without stretching
  // the original image or zooming in on the centre of the portrait feed.
  camera.setViewOffset(frameW,frameH,0,wide?-46:0,frameW,frameH);
 }
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(41,540/756,.06,46);
 scene.background=new T.Color(0x060b1c);
 scene.fog=new T.FogExp2(0x08102b,.026);
 scene.add(new T.HemisphereLight(0xfff9fa,0xaab9e9,1.64));
 function light(color,intensity,x,y,z){
  const lamp=new T.DirectionalLight(color,intensity);lamp.position.set(x,y,z);scene.add(lamp);return lamp;
 }
 const key=light(0xffede0,2.03,4,7,3);light(0x79caff,2.8,-3,3,-4);light(0xffadb6,.76,4,1,-3);
 const cube=new T.BoxGeometry(),mats=new Map();
 function mat(color,lit=true){
  const key=color+':'+lit;
  if(!mats.has(key))mats.set(key,lit?new T.MeshStandardMaterial({color}):new T.MeshBasicMaterial({color}));
  return mats.get(key);
 }
 function mesh(geo,m,x,y,z,parent=scene){
  const o=new T.Mesh(geo,m);parent.add(o);o.position.set(x,y,z);return o;
 }
 function block(x,y,z,w,h,d,color,lit=true,parent){
  const o=mesh(cube,mat(color,lit),x,y,z,parent);o.scale.set(w,h,d);return o;
 }
 function painted(w,h,paint){
  const el=document.createElement('canvas');el.width=w;el.height=h;
  const c=el.getContext('2d');paint(c);
  const texture=new T.CanvasTexture(el);texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  return new T.MeshBasicMaterial({map:texture,transparent:true});
 }
 function decal(material,w,h,x,y,z){
  const o=mesh(new T.PlaneGeometry(w,h),material,x,y,z);o.rotation.x=-PI/2;return o;
 }
 const floor=painted(1536,1536,c=>{
  const g=c.createRadialGradient(768,630,30,768,680,1010);
  g.addColorStop(0,'#b0c7e6');g.addColorStop(.65,'#617ca8');g.addColorStop(1,'#1c335f');
  c.fillStyle=g;c.fillRect(0,0,1536,1536);
  for(let i=0;i<1536;i+=5){c.fillStyle='#11204a0c';c.fillRect(i,0,2,1536);c.fillRect(0,i,1536,2)}
  c.strokeStyle='#d4eeff88';c.lineWidth=6;c.strokeRect(70,70,1396,1396);
  c.translate(768,768);
  for(const s of [-1,1]){
   c.fillStyle=s===1?'#1564c1':'#c51743';c.fillRect(-670*s-10,-666,20,1332);
   c.save();c.rotate(s*Math.PI/2);
   c.fillStyle='#eaf3ffad';c.font='900 34px Arial';c.textAlign='center';
   c.fillText('B O X I N G   •   A R E N A',0,-604);c.restore();
  }
 });
 // Keep the opaque mat out of the transparent pass so it cannot hide the
 // nearer fighter's contact shadows when the camera crosses ring centre.
 floor.transparent=false;
 decal(floor,6.8,6.8,0,0,0);
 block(0,-.255,0,6.86,.5,6.86,0x111e3a);
 block(0,-.6,0,30,.16,30,0x0a1025);
 const scores=[-1,1].map(s=>{
  const m=painted(384,384,()=>{}),tile=decal(m,.84,.9,s*.61,.007,1);
  let old;
  return (score,name,high)=>{
   if(landscape){
    tile.position.set(s*1.74,.007,-.38+.53*high);
    tile.scale.set(1.19+.26*high,1.22+.17*high,1);
   }else{
    tile.position.set(s*(.52+.92*high),.007,.742-.59*high);
    tile.scale.set(.76+.69*high,.7+.69*high,1);
   }
   if(old===score+name)return;
   old=score+name;
   const c=m.map.image.getContext('2d');
   c.clearRect(0,0,384,384);c.fillStyle='#15213b';c.strokeStyle=s<0?'#359bff':'#ff385d';
   c.lineWidth=6;c.beginPath();c.roundRect(6,6,372,372,18);c.fill();c.stroke();
   c.textAlign='center';c.fillStyle='#ffffff';c.font='bold 52px Arial';c.fillText(name,192,83,317);
   c.fillStyle=c.strokeStyle;c.fillRect(85,109,214,5);
   c.fillStyle='#ffffff';c.font='900 234px Arial';c.fillText(score,192,324,334);
   m.map.needsUpdate=true;
  };
 });
 const animateStands=stadium(scene,painted,mesh,mat);
 // One tight shadow map for the fighters. Retain contact shadows in the
 // dashboard but avoid a second shadow pass when both windows are open.
 if(!preview){
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  key.castShadow=true;
  key.shadow.mapSize.setScalar(software?512:1024);
  Object.assign(key.shadow.camera,{left:-2.75,right:2.75,bottom:-2.75,top:2.75,near:3,far:14});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias=-.0003;
  const catcher=new T.ShadowMaterial({color:0x091532,opacity:.205,depthWrite:false});
  const surface=decal(catcher,6.75,6.75,0,.01,0);
  surface.receiveShadow=true;surface.renderOrder=1;
 }
 const shadow=painted(128,128,c=>{
  const g=c.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'#071335cd');g.addColorStop(.6,'#07133560');g.addColorStop(1,'#07133500');
  c.fillStyle=g;c.fillRect(0,0,128,128);
 });
 shadow.depthWrite=false;shadow.opacity=.78;
 const fighters=[true,false].map(b=>({pose:buildBoxer(scene,b),mark:new T.Vector3(),shoes:[0,1].map(()=>decal(shadow,.56,.286,0,.017,0)),shade:decal(shadow,1.85,1.04,0,.014,0)}));
 const pulse=new T.PointLight(0xffffff,0,2);scene.add(pulse);
 let last=-Infinity,previousView,previousAction,pausedAt=0,phase;
 const projected=new T.Vector3();
 function draw(s,t){
  if(renderer.getContext().isContextLost())throw Error('WebGL context lost');
  if(phase!==s.phase){pausedAt=Date.now();phase=s.phase}
  const now=s.phase==='paused'?pausedAt:Date.now();
  const time=now/1000,elapsed=(now-s.startedAt)/1000;
  const a=s.action,age=a?(now-a.at)/1000:99,attack=a?.type==='gift';
  const heavy=attack&&a.power>=20;
  const contact=heavy?.285:.182;
  const wind=attack?ease(age/(contact*.47))*(1-ease((age-contact*.47)/(contact*.42))):0;
  const punch=attack?ease((age-contact*.36)/(contact*.64))*(1-ease((age-contact-.038)/(heavy?.375:.253))):0;
  const hit=attack?ease((age-contact+.024)/.092)*(1-ease((age-contact-.102)/(heavy?.51:.31))):0;
  const ko=s.blueHp===0||s.redHp===0;
  const auto=s.arenaView==='3d'&&s.startedAt>0;
  const cycle=elapsed%24;
  // Slow dolly, three-quarter crane shot, then a rotating overhead establishing shot.
  // Ease both ends of each move and return to the fighters on a knockout.
  const wide=s.arenaView==='overhead';
  const finish=ko?ease((age-contact)/.82):0;
  const bird=wide?1:auto?ease((cycle-13)/3.7)*(1-ease((cycle-18.2)/4.4))*(1-finish):0;
  const high=s.arenaView==='high'?1:wide?1:auto?ease((cycle-7)/3.9)*(1-ease((cycle-19)/4.9))*(1-finish):0;
  const overhead=Math.max(high,bird);
  const resized=landscape!==(s.streamFormat==='landscape');
  // On software WebGL, don't queue stale frames behind the previous draw.
  // A format switch must paint immediately because resizing clears the canvas.
  if(pendingFrame){
   if(!resized&&context.clientWaitSync(pendingFrame,0,0)===context.TIMEOUT_EXPIRED)return;
   context.deleteSync(pendingFrame);
   pendingFrame=null;
  }
  if(resized){
   resize(s.streamFormat==='landscape');
   last=-Infinity;
  }
  if(t-last>=interval-1||previousView!==s.arenaView||previousAction!==a?.id){
   last=t;previousView=s.arenaView;previousAction=a?.id;
   scores[0](s.blueScore,fighterName('blue'),overhead);scores[1](s.redScore,fighterName('red'),overhead);
   const wave=Math.sin(time*.285);
   const angle=(.025+.405*wave)*(1-high)+(.43+.135*wave)*high;
   const zoom=auto?.21*Math.sin(elapsed*.64):0;
   const distance=(landscape?4.57:4.28)+zoom+finish*(landscape?.86:2.11)-(heavy?.11:.041)*hit;
   const orbit=(distance*(1-high)+5.38*high)*(1-bird)+.085*bird;
   const elevation=(1.87+.16*wave)*(1-high)+6.49*high+(landscape?11.55:13.7)*bird;
   camera.position.set(Math.sin(angle)*orbit,elevation,Math.cos(angle)*orbit);
   camera.lookAt(0,(.955-.53*high)*(1-bird),0);
   camera.rotateZ(-.095*bird+.009*hit*(a?.side==='red'?1:-1));
   camera.updateMatrixWorld();
   animateStands(time,hit+(s.winner ? .72 : 0),overhead,s,fighterName,camera);
   const flash=attack?hit:clamp(1-age/.78);
   pulse.color.setHex(attack?0xffcf7c:0x47ff91);pulse.intensity=flash*.72;
   for(let i=0;i<2;i++){
    const {pose,shade,shoes}=fighters[i],side=i?'red':'blue',dealt=a?.side===side;
    const down=s[side+'Hp']===0?(age-contact-.074)/.82:0;
    const won=s.winner===side&&s.phase!=='paused';
    const pos=pose(time,dealt?punch:0,dealt?0:hit,down,won?(age-.49)/.47:0,a?.at||0,shoes,fighters[i].mark,dealt?wind:0,heavy);
    fighters[i].mark.project(camera);
    shade.position.x=pos.x;shade.position.z=pos.z;
    if(a&&(attack?!dealt:dealt)){
     pulse.position.set(pos.x*.68,1.56,.34);
     projected.set(pos.x,1.98,.01).project(camera);
    }
   }
   renderer.render(scene,camera);
   ctx.canvas.dataset.camera=bird>.65?'overhead':high>.5?'high':'ringside';
  }else return;
  compose(s,now,age,bird);
  // A synchronous CPU readback can take longer than the frame interval.
  // Leave the browser time to deliver pending state changes between draws.
  if(software)last=performance.now();
  if(software&&context.fenceSync){
   pendingFrame=context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE,0);
   context.flush();
  }
 }
 function compose(s,now,age,bird){
  const he=s.language==='he',y=frameY,mid=frameW/2,centerY=y+frameH/2;
  const canvas=ctx.canvas;
  ctx.fillStyle='#060b17';ctx.fillRect(0,0,frameW,landscape?540:960);
  ctx.drawImage(gl,0,y,frameW,frameH);
  const g=ctx.createLinearGradient(0,y,0,y+frameH);
  g.addColorStop(0,'#060b17');g.addColorStop(.15,'#060b1700');g.addColorStop(.915,'#060b1700');g.addColorStop(1,landscape?'#060b1740':'#060b17');
  ctx.fillStyle=g;ctx.fillRect(0,y,frameW,frameH);
  const ink='#f7faff',mint='#64edb9';
  function text(value,x,baseline,size,color=ink,align='center',limit=510){
   ctx.fillStyle=color;ctx.textAlign=align;ctx.direction=/[\u0590-\u05ff]/.test(value)?'rtl':'ltr';
   ctx.font='800 '+size+'px Arial,sans-serif';ctx.fillText(String(value),x,baseline,limit);
  }
  function bar(x,top,w,h,hp){
   box(x,top,w,h,'#304155',h/2);
   if(hp)box(x,top,w*hp/s.maxHp,h,hp<=s.maxHp*.2?'#ff6c69':mint,h/2);
  }
  scoreboard();
  const remaining=s.phase==='running'?Math.max(0,Math.ceil((s.endsAt-now)/1000)):s.remaining;
  const countdown=s.phase==='intermission';
  const counter=countdown?Math.max(0,Math.ceil((s.nextRoundAt-now)/1000)):remaining;
  if(!landscape){
  const timer=Math.floor(counter/60)+':'+String(counter%60).padStart(2,'0');
  text((he?'סיבוב ':'ROUND ')+s.round,257,183,16,'#c1d4ef','right',162);
  box(269,166,2,21,'#4c627f');
  text(timer,283,185,22,'#fff','left');
  }
  for(const [i,side] of ['blue','red'].entries()){
   if(bird>.63)continue;
   const hp=s[side+'Hp'],name=fighterName(side);
   const mark=fighters[i].mark;
   const tagWidth=Math.min(138,Math.max(72,name.length*10+18));
   const target=mid+mid*mark.x;
   const cx=i?Math.min(frameW-10-tagWidth/2,Math.max(target,mid+5+tagWidth/2)):Math.max(10+tagWidth/2,Math.min(target,mid-5-tagWidth/2));
   const ty=Math.max(landscape?108:y+94,Math.min(y+frameH-52,centerY-frameH/2*mark.y-44));
   box(cx-tagWidth/2,ty,tagWidth,34,'#071122ec',4);
   text(name,cx,ty+18,15,ink,'center',tagWidth-10);
   bar(cx-tagWidth/2+6,ty+24,tagWidth-12,4,hp);
  }
  if(s.phase!=='running'){
   const label=s.phase==='paused'?(he?'מושהה':'PAUSED'):s.winner==='draw'?(he?'תיקו!':'TIE!'):
    s.winner?fighterName(s.winner)+(he?' ניצח!':' WON!'):(he?'מוכנים לקרב?':'READY TO FIGHT?');
   const banner=landscape?(countdown?458:479):y+23;
   box(mid-164,banner,328,countdown?67:46,'#070e20ec',7);
   text(label,mid,banner+31,23,'#fff','center',312);
   if(countdown)text((he?'הסיבוב הבא בעוד ':'NEXT ROUND IN ')+counter,mid,banner+56,16,mint);
  }
  if(s.action&&age>=.16&&age<.92){
   const heal=s.action.type==='heal';
   const x=mid+projected.x*mid,head=centerY-projected.y*frameH/2;
   ctx.save();
   ctx.globalAlpha=1-ease((age-.25)/.49);
   if(heal){
    for(let i=0;i<7;i++){
     const px=x+Math.cos(i*2.4)*67,py=head+135+Math.sin(i*4)*56-age*135;
     box(px-7,py-2,14,4,'#7dffba');box(px-2,py-7,4,14,'#7dffba');
    }
   }else{
    ctx.translate(x+(s.action.side==='blue'?-32:32),head+53);
    const distance=clamp((age-.16)*3.6);
    for(let i=0;i<16;i++){
     ctx.rotate(2.4);
     const r=(28+(i%5)*14)*distance;
     box(r,0,(1-distance)*24+4,2.4,i%2?'#ffffe3':'#ffbd5e',1);
    }
   }
   ctx.restore();
   ctx.globalAlpha=1-ease((age-.58)/.34);
   txt((heal?'+':'−')+s.action.amount,x,Math.max(landscape?133:0,head-age*62),31,heal?'#63ffab':'#ffe099');
   ctx.globalAlpha=1;
  }
  canvas.dataset.floorScore=s.blueScore+'-'+s.redScore;
 }
 function dispose(){
  if(pendingFrame)context.deleteSync(pendingFrame);
  const resources=new Set();
  scene.traverse(o=>{if(o.isSprite){resources.add(o.material);resources.add(o.material.map)}if(o.isMesh){resources.add(o.geometry);resources.add(o.material);if(o.material.map)resources.add(o.material.map);if(o.isInstancedMesh)o.dispose()}});
  key.shadow.dispose();resources.forEach(obj=>obj.dispose());renderer.dispose();renderer.forceContextLoss();
 }
 return {draw,dispose};
}
