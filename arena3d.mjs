import * as T from './vendor/three.module.min.js';
import {buildBoxer} from './boxer.mjs';

const PI=Math.PI, clamp=x=>Math.max(0,Math.min(1,x));
function ease(x){x=clamp(x);return x*x*(3-2*x)}
const blue=0x1777ff,red=0xff214d;

export function createArena({ctx,portraits,fighterName,giftIcon,gifts,txt,box}){
 const preview=parent!==window;
 const renderer=new T.WebGLRenderer({antialias:!preview,alpha:false,powerPreference:'high-performance'});
 const gl=renderer.domElement;
 // Keep capture sharp on a GPU. Reduce fill cost on software-only browsers.
 const context=renderer.getContext();
 const info=context.getExtension('WEBGL_debug_renderer_info');
 const software=info&&/swiftshader|llvmpipe|software/i.test(context.getParameter(info.UNMASKED_RENDERER_WEBGL));
 const scale=software ? (preview ? .5 : 1) : (preview ? .8 : 1.6);
 renderer.setSize(540*scale,756*scale,false);
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(41,540/756,.06,46);
 scene.background=new T.Color(0x060b1c);
 scene.fog=new T.FogExp2(0x08102b,.042);
 scene.add(new T.HemisphereLight(0xfff9fa,0xaab9e9,1.64));
 function light(color,intensity,x,y,z){
  const lamp=new T.DirectionalLight(color,intensity);lamp.position.set(x,y,z);scene.add(lamp);
 }
 light(0xffede0,2.15,4,7,3);light(0x79caff,2.8,-3,3,-4);light(0xffadb6,.76,4,1,-3);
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
   c.fillStyle=s===1?'#1564c1':'#c51743';c.fillRect(-630*s-29,-647,58,1294);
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
   tile.position.set(s*(.51+.94*high),.007,.777-.51*high);
   tile.scale.set(.83+.39*high,.74+.47*high,1);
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
 // Each side of the stadium shares an instanced audience and lighting geometry.
 const audience=[],bulbs=[],seats=[],dummy=new T.Object3D();
 function batch(list,geometry,material){
  const instances=new T.InstancedMesh(geometry,material,list.length);
  list.forEach(([x,y,z,w,h,d,color,tilt=0,yaw=0,roll=0],i)=>{
   dummy.rotation.set(tilt,yaw,roll,"YXZ");dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.updateMatrix();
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
   const rope=mesh(new T.CylinderGeometry(.018,.018,6.12,10),mat(0xe5ebff),0,.48+j*.288,side===2?3.07:-3.07,side===2?front:wall);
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
    const r=(Math.sin(22.71*j+row*15.87+side*3.78)*.5+.5);
    const tint=(j<0)!==!!(side%2)?0x113a92:0xa11e3f;
    seats.push([X,y+.145,Z,.59,.3,.59,tint]);
    if(r<.19)continue;
    const shirt=[0x243453,0xf3e8d9,0x111423,0xd93747,0x1942a4,0xededf2,0xd7a035][Math.floor(r*6.99)];
    const skin=r>.51?0xe5ae83:0xa76b50, pants=r>.3?0x151828:0x374765;
    const standing=r>.79,hip=standing ? .76 : .43;
    const limb=(dx,dy,dz,w,h,d,color,tilt=0,roll=0)=>{
     audience.push([X+cos*dx+sin*dz,y+dy,Z+cos*dz-sin*dx,w,h,d,color,tilt,angle,roll]);
    };
    limb(0,hip+.231,.012,.179,.29,.12,shirt,.12);
    limb(0,hip+.615,.044,.101,.132,.107,skin,.14);
    limb(0,hip+.686,.018,.11,.084,.111,r>.87?0x624d37:0x161525);
    limb(0,hip+.468,.023,.063,.089,.064,skin);
    for(const dir of [-1,1]){
     const raised=standing&&dir>0||r<.31;
     limb(dir*.168,hip+.286,.067,.056,.173,.061,shirt,-.27,dir*.23);
     limb(dir*.19,hip+(raised?.486:.138),.172,.041,.151,.047,shirt,raised?.5:-1.22,dir*.17);
     limb(dir*.182,hip+(raised?.61:.101),raised?.237:.308,.049,.062,.047,skin);
     limb(dir*.098,hip-(standing?.18:.015),standing?.05:.148,.087,.211,.083,pants,standing?-.2:-1.51);
     limb(dir*.109,hip-(standing?.51:.187),standing?.083:.301,.062,.198,.068,pants);
     limb(dir*.104,hip-(standing?.699:.361),standing?.149:.367,.069,.048,.121,0x111624);
    }
    if(r>.91)bulbs.push([X+.15,y+1.04,Z,.027,.027,.027,0xcbeaff]);
   }
  }
  for(let i=-8;i<=8;i++){
   const x=i*.83,z=-7.46;
   bulbs.push([x*cos+z*sin,4.16,z*cos-x*sin,.137,.137,.137,0xd9efff]);
  }
 }
 batch(seats,cube,mat(0xffffff));
 batch(audience,new T.SphereGeometry(1,5,3),new T.MeshLambertMaterial({color:0xa9acbc}));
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
  const punch=attack?ease(age/.215)*(1-ease((age-.235)/.32)):0;
  const hit=attack?ease((age-.17)/.11)*(1-ease((age-.28)/.38)):0;
  const ko=s.blueHp===0||s.redHp===0;
  const auto=s.arenaView==='3d'&&s.phase==='running';
  const cycle=elapsed%16;
  const overhead=s.arenaView==='overhead'?1:auto?ease((cycle-10)/1.45)*(1-ease((cycle-13)/1.75)):0;
  if(t-last>=(preview?50:1000/60)-1||previousView!==s.arenaView||previousAction!==a?.id){
   last=t;previousView=s.arenaView;previousAction=a?.id;
   scores[0](s.blueScore,fighterName('blue'),overhead);scores[1](s.redScore,fighterName('red'),overhead);
   const wave=Math.sin(time*.39);
   const angle=(.045+.21*wave)*(1-overhead)+(.41+.076*wave)*overhead;
   const distance=(ko?6.16:4.6)-.084*hit;
   const orbit=distance*(1-overhead)+5.35*overhead;
   camera.position.set(Math.sin(angle)*orbit,2.09+overhead*4.42+.05*wave,Math.cos(angle)*orbit);
   camera.lookAt(0,.963-.54*overhead,0);
   camera.updateMatrixWorld();
   front.visible=overhead>.68;
   const flash=attack?hit:clamp(1-age/.78);
   pulse.color.setHex(attack?0xffcf7c:0x47ff91);pulse.intensity=flash*.72;
   for(let i=0;i<2;i++){
    const {pose,shade,shoes}=fighters[i],side=i?'red':'blue',dealt=a?.side===side;
    const down=s[side+'Hp']===0?(age-.24)/.67:0;
    const won=s.winner===side&&s.phase!=='paused';
    const pos=pose(time,dealt?punch:0,dealt?0:hit,down,won?(age-.49)/.47:0,a?.at||0,shoes,fighters[i].mark);
    fighters[i].mark.project(camera);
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
  const above=s.giftInfoPosition==='aboveNames',he=s.language==='he',y=above?189:116;
  const canvas=ctx.canvas;
  ctx.fillStyle='#060b17';ctx.fillRect(0,0,540,960);
  ctx.drawImage(gl,0,y,540,756);
  const g=ctx.createLinearGradient(0,y,0,y+756);
  g.addColorStop(0,'#060b17');g.addColorStop(.15,'#060b1700');g.addColorStop(.915,'#060b1700');g.addColorStop(1,'#060b17');
  ctx.fillStyle=g;ctx.fillRect(0,y,540,756);
  const ink='#f7faff',mint='#64edb9';
  function text(value,x,baseline,size,color=ink,align='center',limit=510){
   ctx.fillStyle=color;ctx.textAlign=align;ctx.direction=/[\u0590-\u05ff]/.test(value)?'rtl':'ltr';
   ctx.font='800 '+size+'px Arial,sans-serif';ctx.fillText(String(value),x,baseline,limit);
  }
  function card(x,top,w,h,color){
   box(x,top,w,h,'#202d49',8);box(x+1,top+1,w-2,h-2,'#0e172c',7);
   box(x+8,top,w-16,2,color,1);
  }
  function bar(x,top,w,h,hp){
   box(x,top,w,h,'#304155',h/2);
   if(hp)box(x,top,w*hp/100,h,hp<=20?'#ff6c69':mint,h/2);
  }
  function giftStrip(side,x,top){
   const attacks=s[side+'AttackGifts'],heal=s[side+'HealGift'];
   const count=Math.min(attacks.length,3);
   const slots=attacks.slice(0,count).map(id=>({id,heal:false}));
   if(!slots.length)slots.push({heal:false});
   slots.push({id:heal,heal:true});
   const width=248/slots.length;
   slots.forEach(({id,heal},i)=>{
    const cx=x+6+(i+.5)*width;
    if(i)box(cx-width/2,top+8,1,59,'#25334c');
    const label=heal?(he?'ריפוי':'Heal'):(he?'אגרוף':'Punch');
    const tone=heal?mint:'#e3eaff';
    text(label,cx,top+16,14,tone);
    if(id){
     giftIcon(id,cx-16,top+20,32);
     const coins=String(gifts.get(id).coins);
     const gap=Math.min(width-16,coins.length*8);
     box(cx-gap/2-8,top+58,10,10,'#e9a932',5);
     box(cx-gap/2-6,top+59,6,6,'#ffe497',3);
     text(coins,cx+6,top+68,14,'#ffdb87','center',width-16);
    }else text('—',cx,top+48,19,'#7586a0');
    if(!heal&&i===2&&attacks.length>3)text('+'+(attacks.length-3),cx+17,top+31,11);
   });
  }
  const remaining=s.phase==='running'?Math.max(0,Math.ceil((s.endsAt-now)/1000)):s.remaining;
  const countdown=s.phase==='intermission';
  const counter=countdown?Math.max(0,Math.ceil((s.nextRoundAt-now)/1000)):remaining;
  const timer=Math.floor(counter/60)+':'+String(counter%60).padStart(2,'0');
  text((he?'סיבוב ':'ROUND ')+s.round,257,33,17,'#c1d4ef','right',162);
  box(269,16,2,21,'#4c627f');
  text(timer,283,35,24,'#fff','left');
  for(const [i,side] of ['blue','red'].entries()){
   const x=8+i*264,hp=s[side+'Hp'],color=i?'#ff6679':'#57acff',name=fighterName(side);
   const photo=portraits[side],hasPhoto=photo.complete&&photo.naturalWidth;
   card(x,49,260,above?151:76,color);
   const base=above?127:52;
   if(!above)card(x,852,260,91,color);
   giftStrip(side,x,above?55:859);
   const edge=he?x+247:x+13,sign=he?-1:1;
   if(hasPhoto){
    ctx.save();ctx.beginPath();ctx.arc(edge+sign*14,base+23,15,0,PI*2);ctx.clip();
    ctx.drawImage(photo,edge+sign*14-15,base+8,30,30);ctx.restore();
   }
   text(name,edge+(hasPhoto?sign*36:0),base+30,21,ink,he?'right':'left',hasPhoto?110:146);
   text(s[side+'Score']+' '+(he?'ניצחונות':'WINS'),he?x+12:x+248,base+29,14,color,he?'left':'right',79);
   text(hp+' / 100',x+12,base+57,13,ink,'left',61);
   bar(x+81,base+48,166,8,hp);
   const mark=fighters[i].mark;
   const tagWidth=Math.min(138,Math.max(72,name.length*10+18));
   const target=270+270*mark.x;
   const cx=i?Math.min(530-tagWidth/2,Math.max(target,275+tagWidth/2)):Math.max(10+tagWidth/2,Math.min(target,265-tagWidth/2));
   const ty=Math.max(y+94,Math.min(y+508,y+378-378*mark.y-44));
   box(cx-tagWidth/2,ty,tagWidth,34,'#071122ec',4);
   text(name,cx,ty+18,15,ink,'center',tagWidth-10);
   bar(cx-tagWidth/2+6,ty+24,tagWidth-12,4,hp);
  }
  if(s.phase!=='running'){
   const label=s.phase==='paused'?(he?'מושהה':'PAUSED'):s.winner==='draw'?(he?'תיקו!':'TIE!'):
    s.winner?fighterName(s.winner)+(he?' ניצח!':' WON!'):(he?'מוכנים לקרב?':'READY TO FIGHT?');
   box(106,y+23,328,countdown?67:46,'#070e20ec',7);
   text(label,270,y+54,23,'#fff','center',312);
   if(countdown)text((he?'הסיבוב הבא בעוד ':'NEXT ROUND IN ')+counter,270,y+79,16,mint);
  }
  if(s.action&&age>=.16&&age<.92){
   const heal=s.action.type==='heal';
   const x=270+projected.x*270,head=y+378-projected.y*378;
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
   txt((heal?'+':'−')+s.action.amount,270+projected.x*270,y+378-projected.y*378-age*62,31,heal?'#63ffab':'#ffe099');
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
