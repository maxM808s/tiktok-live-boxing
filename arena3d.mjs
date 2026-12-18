import * as T from './vendor/three.module.min.js';
import {buildBoxer} from './boxer.mjs';

const PI=Math.PI, clamp=x=>Math.max(0,Math.min(1,x));
function ease(x){x=clamp(x);return x*x*(3-2*x)}
const blue=0x1777ff,red=0xff214d;

export function createArena({ctx,portraits,fighterName,giftInformation,txt,box}){
 const preview=parent!==window;
 const renderer=new T.WebGLRenderer({antialias:!preview,alpha:false,powerPreference:'high-performance'});
 const gl=renderer.domElement;
 // Keep capture sharp on a GPU. Reduce fill cost on software-only browsers.
 const context=renderer.getContext();
 const info=context.getExtension('WEBGL_debug_renderer_info');
 const software=info&&/swiftshader|llvmpipe|software/i.test(context.getParameter(info.UNMASKED_RENDERER_WEBGL));
 const scale=software ? (preview ? .5 : 1) : (preview ? .8 : 1.6);
 renderer.setSize(540*scale,690*scale,false);
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(41,540/690,.06,46);
 scene.background=new T.Color(0x060b1c);
 scene.fog=new T.FogExp2(0x08102b,.042);
 scene.add(new T.HemisphereLight(0xfff9fa,0xaab9e9,1.64));
 function light(color,intensity,x,y,z){
  const lamp=new T.DirectionalLight(color,intensity);lamp.position.set(x,y,z);scene.add(lamp);
 }
 light(0xffede0,2.15,4,7,3);light(0x79caff,2.8,-3,3,-4);light(0xff6993,1.6,4,1,-3);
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
   c.strokeStyle=s===1?'#ff395e':'#1981ff';c.lineWidth=14;c.beginPath();c.arc(0,0,274,s*PI/2+.08,s*PI/2+PI-.08);c.stroke();
   c.fillStyle=s===1?'#1564c1':'#c51743';c.fillRect(-630*s-60,-647,120,1294);
  }
  c.textAlign='center';c.fillStyle='#d9ebff99';c.font='italic 900 135px Arial';c.fillText('VS',0,45);
  c.font='900 54px Arial';c.fillText('B O X I N G',0,-424);
 });
 decal(floor,6.8,6.8,0,0,0);
 block(0,-.255,0,6.86,.5,6.86,0x111e3a);
 block(0,-.6,0,30,.16,30,0x0a1025);
 const scores=[-1,1].map(s=>{
  const m=painted(384,256,()=>{});decal(m,.91,.83,s*.72,.007,1.13);
  let old;
  return score=>{
   if(old===score)return;
   old=score;
   const c=m.map.image.getContext('2d');
   c.clearRect(0,0,384,256);c.fillStyle='#0b1631';c.strokeStyle=s<0?'#359bff':'#ff385d';
   c.lineWidth=12;c.beginPath();c.roundRect(8,8,368,240,29);c.fill();c.stroke();
   c.textAlign='center';c.fillStyle='#ffffff';c.font='900 198px Arial';c.fillText(score,192,200,333);
   m.map.needsUpdate=true;
  };
 });
 // Each side of the stadium shares an instanced audience and lighting geometry.
 const audience=[],bulbs=[],seats=[],dummy=new T.Object3D();
 function batch(list,geometry,material){
  const instances=new T.InstancedMesh(geometry,material,list.length);
  list.forEach(([x,y,z,w,h,d,color],i)=>{
   dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.updateMatrix();
   instances.setMatrixAt(i,dummy.matrix);instances.setColorAt(i,new T.Color(color));
  });
  scene.add(instances);
 }
 const banners=painted(2048,128,c=>{
  c.fillStyle='#071730';c.fillRect(0,0,2048,128);
  c.fillStyle='white';c.font='italic 900 78px Arial';c.textAlign='center';
  for(let i=0;i<3;i++){c.fillText('BOXING   /   LIVE',344+i*682,92);c.fillStyle=i?'#6ecaff':'#ff4d77'}
 });
 const front=new T.Group();scene.add(front);
 for(let side=0;side<4;side++){
  const angle=side*PI/2,cos=Math.round(Math.cos(angle)),sin=Math.round(Math.sin(angle));
  const wall=new T.Group();scene.add(wall);wall.rotation.y=angle;
  const team=side%2?red:blue;
  block(0,1.97,-7.98,15.94,.15,.06,0x11172c,true,wall);
  block(0,1.97,-7.93,15.94,.036,.06,team,false,wall);
  for(let j=-8;j<=8;j++)bulbs.push([j*.91*cos-7.91*sin,2.18,-7.91*cos-j*.91*sin,.046,.046,.046,0xdceeff]);
  for(const s of [-1,1]){
   block(s*3.07,.79,-3.07,.19,1.58,.19,s<0?blue:red,true,wall);
   for(let j=0;j<4;j++)block(s*2.96,.48+j*.288,-3.04,.39,.178,.176,s<0?blue:red,true,wall);
  }
  for(let j=0;j<4;j++){
   const rope=mesh(new T.CylinderGeometry(.028,.028,6.12,10),mat([blue,0xebf6ff,0xf5f6ff,red][j]),0,.48+j*.288,side===2?3.07:-3.07,side===2?front:wall);
   rope.rotation.z=PI/2;
  }
  for(const x of [-1.66,1.66])block(x,.915,side===2?3.07:-3.07,.046,.91,.055,0xeaefff,true,side===2?front:wall);
  block(0,3.27,-8.78,17.5,.96,.24,0x0d1631,true,wall);
  mesh(new T.PlaneGeometry(16.8,.8),banners,0,3.27,-8.63,wall);
  for(const y of [2.8,3.78,4.85])block(0,y,-8.59,17.5,.047,.06,team,false,wall);
  for(let row=0;row<5;row++){
   const z=-4.86-row*.679,y=row*.433-.35;
   block(0,y-.2,z,-2*z,.4,.68,0x172142,true,wall);
   block(0,y,z+.32,-2*z,.024,.03,team,false,wall);
   for(let j=-7-row;j<=7+row;j++){
    if(!j||j%7===0)continue;
    const x=j*.617,X=cos*x+sin*z,Z=cos*z-sin*x;
    const r=(Math.sin(71*j+row*33+side)*.5+.5);
    const tint=(j<0)!==!!(side%2)?0x123d96:0x891a39;
    seats.push([X,y+.29,Z,.51,.52,.51,tint]);
    if(r<.14)continue;
    audience.push([X,y+.57,Z,.234,.32,.206,[0x1c2c53,0x455783,0x811535,0x183c87,0x21253c][Math.floor(r*4.99)]],
     [X,y+.89+.075*r,Z,.143,.17,.142,r>.54?0x996354:0x70463e],
     [X,y+.977+.075*r,Z,.155,.105,.152,0x19182c]);
    if(r>.91)bulbs.push([X+.15,y+1.04,Z,.027,.027,.027,0xcbeaff]);
   }
  }
  for(let i=-8;i<=8;i++){
   const x=i*.83,z=-7.46;
   bulbs.push([x*cos+z*sin,4.16,z*cos-x*sin,.137,.137,.137,0xd9efff]);
  }
 }
 batch(seats,cube,mat(0xffffff));
 batch(audience,new T.SphereGeometry(1,6,4),new T.MeshLambertMaterial({color:0x88899c}));
 batch(bulbs,new T.SphereGeometry(1,6,4),mat(0xffffff,false));
 const halo=painted(128,128,c=>{
  const glow=c.createRadialGradient(64,64,0,64,64,64);
  glow.addColorStop(0,'#ffffff');glow.addColorStop(.12,'#b7dfffac');
  glow.addColorStop(.39,'#58aaff3d');glow.addColorStop(1,'#618aff00');
  c.fillStyle=glow;c.fillRect(0,0,128,128);
 });
 const lampMat=new T.SpriteMaterial({map:halo.map,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
 for(let i=-7;i<=7;i++){
  const flare=new T.Sprite(lampMat);
  flare.position.set(i*.91,2.18,-7.86);flare.scale.setScalar(i%3===0?1.55:.64);scene.add(flare);
 }
 const shadow=painted(128,128,c=>{
  const g=c.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'#071335cd');g.addColorStop(.6,'#07133560');g.addColorStop(1,'#07133500');
  c.fillStyle=g;c.fillRect(0,0,128,128);
 });
 shadow.depthWrite=false;
 const fighters=[true,false].map(b=>({pose:buildBoxer(scene,b),shoes:[0,1].map(()=>decal(shadow,.58,.34,0,.017,0)),shade:decal(shadow,1.85,1.04,0,.014,0)}));
 const pulse=new T.PointLight(0xffffff,0,2);scene.add(pulse);
 let last=-Infinity,previousView,previousAction,pausedAt=0,phase;
 const projected=new T.Vector3();
 function draw(s,t){
  if(renderer.getContext().isContextLost())throw Error('WebGL context lost');
  if(phase!==s.phase){pausedAt=Date.now();phase=s.phase}
  const now=s.phase==='paused'?pausedAt:Date.now();
  const time=now/1000,elapsed=(now-s.startedAt)/1000;
  const a=s.action,age=a?(now-a.at)/1000:99,attack=a?.type==='gift';
  const punch=attack?ease(age/.215)*(1-ease((age-.235)/.32)):0;
  const hit=attack?ease((age-.17)/.11)*(1-ease((age-.28)/.38)):0;
  const ko=s.blueHp===0||s.redHp===0;
  const auto=s.arenaView==='3d'&&s.phase==='running';
  const cycle=elapsed%16;
  const overhead=s.arenaView==='overhead'?1:auto?ease((cycle-10)/1.45)*(1-ease((cycle-13)/1.75)):0;
  if(t-last>=(preview?50:1000/60)-1||previousView!==s.arenaView||previousAction!==a?.id){
   last=t;previousView=s.arenaView;previousAction=a?.id;
   scores[0](s.blueScore);scores[1](s.redScore);
   const wave=Math.sin(time*.39);
   const angle=(auto ? .43 : .21)*wave;
   const distance=(ko?6.94:5.25)-.084*hit;
   const orbit=distance*(1-overhead)+.48*overhead;
   camera.position.set(Math.sin(angle)*orbit,2.3+overhead*14+.084*wave,Math.cos(angle)*orbit);
   camera.lookAt(0,1.005*(1-overhead),0);
   camera.rotateZ(overhead*(.145+.081*wave));
   front.visible=overhead>.48;
   const flash=attack?hit:clamp(1-age/.78);
   pulse.color.setHex(attack?0xffcf7c:0x47ff91);pulse.intensity=flash*3;
   for(let i=0;i<2;i++){
    const {pose,shade,shoes}=fighters[i],side=i?'red':'blue',dealt=a?.side===side;
    const down=s[side+'Hp']===0?(age-.24)/.67:0;
    const won=s.winner===side&&s.phase!=='paused';
    const pos=pose(time,dealt?punch:0,dealt?0:hit,down,won?(age-.49)/.47:0,a?.at||0,shoes);
    shade.position.x=pos.x;shade.position.z=pos.z;
    if(a&&(attack?!dealt:dealt)){
     pulse.position.set(pos.x*.68,1.56,.34);
     projected.set(pos.x,1.98,.01).project(camera);
    }
   }
   renderer.render(scene,camera);
   ctx.canvas.dataset.camera=overhead>.5?'overhead':'ringside';
  }else return;
  compose(s,now,age);
 }
 function compose(s,now,age){
  const above=s.giftInfoPosition==='aboveNames',he=s.language==='he',y=above?242:144;
  const canvas=ctx.canvas;
  ctx.fillStyle='#060e20';ctx.fillRect(0,0,540,960);
  ctx.drawImage(gl,0,y,540,690);
  for(const dir of [1,-1]){
   const edge=dir>0?y:y+690;
   const g=ctx.createLinearGradient(0,edge,0,edge+dir*104);
   g.addColorStop(0,'#060e20');g.addColorStop(1,'#060e2000');
   ctx.fillStyle=g;ctx.fillRect(0,edge,540,dir*104);
  }
  const giftY=above?11:839,h=above?99:0;
  for(const [i,side] of ['blue','red'].entries()){
   const x=16+270*i,hp=s[side+'Hp'],color=i?'#ff3f61':'#349eff';
   giftInformation(side,x,giftY,!above);
   const photo=portraits[side],hasPhoto=photo.complete&&photo.naturalWidth;
   box(x,h+44,238,90,'#132342',12);
   if(hasPhoto){
    ctx.save();ctx.beginPath();ctx.arc(x+24,h+68,18,0,PI*2);ctx.clip();
    ctx.drawImage(photo,x+6,h+50,36,36);ctx.restore();
   }
   txt(fighterName(side).slice(0,hasPhoto?10:13),x+(hasPhoto?115:95),h+76,20,'white');
   txt(s[side+'Score'],x+211,h+77,26,color);
   box(x+12,h+89,214,13,'#040a18',4);
   if(hp)box(x+12+(i?2.14*(100-hp):0),h+89,2.14*hp,13,color,4);
   txt(hp+(he?' חיים':' HP'),x+119,h+123,15,'#daebff');
  }
  const remaining=s.phase==='running'?Math.max(0,Math.ceil((s.endsAt-now)/1000)):s.remaining;
  txt((he?'סיבוב ':'ROUND ')+s.round,270,h+30,19,'#ffe194');
  const countdown=s.phase==='intermission';
  const counter=countdown?Math.max(0,Math.ceil((s.nextRoundAt-now)/1000)):remaining;
  const label=s.phase==='running'?String(counter).padStart(2,'0'):
   s.phase==='paused'?(he?'מושהה':'PAUSED'):s.winner==='draw'?(he?'תיקו!':'TIE!'):
   s.winner?fighterName(s.winner).slice(0,14)+(he?' ניצח!':' WON!'):(he?'מוכנים לקרב?':'READY TO FIGHT?');
  const bar=s.phase==='running'?94:382;
  box(270-bar/2,y+5,bar,countdown?74:52,'#070e20ed',12);
  txt(label,270,y+40,bar===94?32:24,'#ffe3a1');
  if(countdown)txt((he?'הסיבוב הבא בעוד ':'NEXT ROUND IN ')+counter,270,y+65,16,'#d7eaff');
  if(s.action&&age>=.16&&age<.92){
   const heal=s.action.type==='heal';
   const x=270+projected.x*270,head=y+345-projected.y*345;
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
   txt((heal?'+':'−')+s.action.amount,270+projected.x*270,y+345-projected.y*345-age*62,31,heal?'#63ffab':'#ffe099');
   ctx.globalAlpha=1;
  }
  canvas.dataset.floorScore=s.blueScore+'-'+s.redScore;
 }
 function dispose(){
  const resources=new Set();
  scene.traverse(o=>{if(o.isSprite){resources.add(o.material);resources.add(o.material.map)}if(o.isMesh){resources.add(o.geometry);resources.add(o.material);if(o.material.map)resources.add(o.material.map);if(o.isInstancedMesh)o.dispose()}});
  resources.forEach(obj=>obj.dispose());renderer.dispose();renderer.forceContextLoss();
 }
 return {draw,dispose};
}
