import {spectators} from './spectators.mjs';
import {clothMap} from './boxer.mjs';
import * as T from '../vendor/three.module.min.js';

// Blender export. Per vertex: rest XYZ + cheering XYZ (signed 1/10000 m),
// sRGB color and one padding byte. Each mesh ends with triangle indices.
const packed=await fetch('./assets/models/stands.bin').then(r=>{
 if(!r.ok)throw Error('Grandstand models unavailable');
 return r.arrayBuffer();
});
// Share one material across all ringside poses. Only the lower half
// of the wardrobe sheet contains spectators.
const supporters=await new T.ImageLoader().loadAsync('./assets/models/supporters.jpg');
const fanAtlas=document.createElement('canvas');
fanAtlas.width=1536;
fanAtlas.height=1888;
const atlas=fanAtlas.getContext('2d');
atlas.drawImage(clothMap.image,0,1024,1536,1024,0,0,1536,1024);
atlas.drawImage(supporters,0,1024,1536,864);
const fanMap=new T.CanvasTexture(fanAtlas);
fanMap.flipY=false;
fanMap.colorSpace=T.SRGBColorSpace;

function readFans(){
 const data=new DataView(packed),models=[];
 let p=0;
 while(p<data.byteLength){
  const n=data.getUint16(p,true),faces=data.getUint16(p+2,true);
  p+=4;
  const a=[],b=[],colors=[],tint=new T.Color();
  for(let i=0;i<n;i++,p+=16){
   for(let j=0;j<3;j++){
    a.push(data.getInt16(p+j*2,true)*.0001);
    b.push(data.getInt16(p+6+j*2,true)*.0001);
   }
   tint.setRGB(data.getUint8(p+12)/255,data.getUint8(p+13)/255,data.getUint8(p+14)/255,T.SRGBColorSpace);
   colors.push(tint.r,tint.g,tint.b);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(a,3));
  geo.setAttribute('cheer',new T.Float32BufferAttribute(b,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(new T.BufferAttribute(new Uint16Array(packed,p,faces*3),1));
  geo.computeVertexNormals();p+=faces*6;
  models.push({geo,people:[]});
 }
 return models;
}

// "Follow / like & share" board in TikTok-style pink and cyan. Hebrew is the default
// stream language; English shows when the game is set to English.
function drawPromo(material,he){
 const c=material.map.image.getContext('2d'),W=1024,H=368;
 const g=c.createLinearGradient(0,0,W,H);
 g.addColorStop(0,'#2a0a2e');g.addColorStop(.55,'#0d0f2b');g.addColorStop(1,'#04202e');
 c.fillStyle=g;c.fillRect(0,0,W,H);
 c.fillStyle='#fe2c55';c.fillRect(0,0,W,8);c.fillStyle='#25f4ee';c.fillRect(0,H-8,W,8);
 c.strokeStyle='#ffffff22';c.lineWidth=3;c.strokeRect(18,22,W-36,H-44);
 c.textAlign='center';c.textBaseline='middle';c.direction=he?'rtl':'ltr';
 const title=he?'שימו עוקב':'HIT FOLLOW',line=he?'תעשו לייק ותשתפו':'LIKE & SHARE';
 c.font='900 '+(he?150:132)+'px Arial';
 // Offset pink and cyan copies behind the white title give the familiar split glow.
 for(const [dx,color] of [[-5,'#25f4ee'],[5,'#fe2c55'],[0,'#ffffff']]){c.fillStyle=color;c.fillText(title,W/2+dx,138+(dx?3:0),W-120)}
 c.font='800 '+(he?78:70)+'px Arial';c.fillStyle='#bff9fb';c.fillText(line,W/2,272,W-260);
 // A heart and a share arrow on either side of the second line.
 const heart=(x,y,r)=>{c.beginPath();c.moveTo(x,y+r*.9);c.bezierCurveTo(x-r*1.6,y-r*.2,x-r*.7,y-r*1.3,x,y-r*.45);
  c.bezierCurveTo(x+r*.7,y-r*1.3,x+r*1.6,y-r*.2,x,y+r*.9);c.fillStyle='#fe2c55';c.fill()};
 const share=(x,y,r)=>{c.beginPath();c.moveTo(x+r,y-r*.15);c.lineTo(x+r*.1,y-r*.95);c.lineTo(x+r*.1,y-r*.5);
  c.quadraticCurveTo(x-r*.9,y-r*.45,x-r*1.05,y+r*.85);c.quadraticCurveTo(x-r*.55,y+r*.1,x+r*.1,y+r*.2);
  c.lineTo(x+r*.1,y+r*.65);c.closePath();c.fillStyle='#25f4ee';c.fill()};
 const half=Math.min(c.measureText(line).width,W-260)/2;
 heart(W/2-half-62,272,30);share(W/2+half+62,272,30);
 material.map.needsUpdate=true;
}

export function stadium(scene,painted,mesh,mat){
 const extras=readFans(),near=spectators(),fans=[...extras,...near],batch=new Map(),dummy=new T.Object3D();
 const cube=new T.BoxGeometry(),tube=new T.CylinderGeometry(1,1,1,10);
 // Bevelled vinyl pads, benches and steel sleeves share instanced geometry.
 const cushion=new T.BoxGeometry(1,1,1,3,3,3);
 const points=cushion.attributes.position,normal=new T.BufferAttribute(new Float32Array(points.count*3),3);
 for(let i=0;i<points.count;i++){
  const v=new T.Vector3().fromBufferAttribute(points,i);
  // Keep a single quad across each flat face. Only the outer strip bends.
  for(const axis of ['x','y','z'])if(Math.abs(v[axis])<.45)v[axis]=Math.sign(v[axis])*.365;
  const core=v.clone().clampScalar(-.365,.365);
  const n=v.sub(core).normalize();
  core.addScaledVector(n,.135);
  points.setXYZ(i,core.x,core.y,core.z);normal.setXYZ(i,n.x,n.y,n.z);
 }
 cushion.setAttribute('normal',normal);
 const vinyl=new T.MeshStandardMaterial({roughness:.47});
 const metal=new T.MeshStandardMaterial({color:0xffffff,metalness:.38,roughness:.42});
 const matte=new T.MeshLambertMaterial(),led=new T.MeshBasicMaterial();
 const rings=[],signs=[];
 let promo=null,promoLanguage;
 const clock={value:0},energy={value:0};
 // Physically based shading (like the fighters) gives bodies and faces real light and shade.
 const crowd=new T.MeshStandardMaterial({vertexColors:true,roughness:.82,metalness:0});
 crowd.onBeforeCompile=program=>{
  Object.assign(program.uniforms,{clock,energy});
  program.vertexShader='uniform float clock,energy; attribute vec3 cheer; attribute vec2 rhythm;\n'+program.vertexShader.replace('#include <begin_vertex>',`
   float t=clock*rhythm.y+rhythm.x;
   float motion=.5+.5*sin(t);
   float intensity=clamp(.68+.31*sin(.23*t)+energy,0.,1.);
   vec3 transformed=mix(position,cheer,motion*intensity);
   transformed.x+=.025*sin(t*.24)*smoothstep(.45,1.4,position.y);
   transformed.y+=.042*energy*abs(sin(t*.59))*smoothstep(.18,1.2,position.y);
  `);
 };
 const audience=new T.MeshStandardMaterial({vertexColors:true,map:fanMap,roughness:.78,metalness:0});
 audience.onBeforeCompile=crowd.onBeforeCompile;
 let seed=8357;
 function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 let fillSeed=40721;
 function fill(){fillSeed=(Math.imul(fillSeed,1664525)+1013904223)>>>0;return fillSeed/4294967296}
 function emit(geo,material,color){
  const key=geo.id+'/'+material.id;
  if(!batch.has(key))batch.set(key,{geo,material,items:[]});
  dummy.updateMatrix();batch.get(key).items.push([dummy.matrix.clone(),color]);
 }
 const white=0xd5e5ff,steel=0x3e4b68,dark=0x0b1222;
 const halo=painted(128,128,c=>{
  const grad=c.createRadialGradient(64,64,0,64,64,64);
  grad.addColorStop(0,'#ffffff');grad.addColorStop(.1,'#daecffab');grad.addColorStop(.36,'#559cff31');grad.addColorStop(1,'#3d75ff00');
  c.fillStyle=grad;c.fillRect(0,0,128,128);
 });
 const lamp=new T.SpriteMaterial({map:halo.map,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
 for(let side=0;side<4;side++){
  const angle=side*Math.PI/2,cos=Math.round(Math.cos(angle)),sin=Math.round(Math.sin(angle));
  const at=(x,y,z)=>new T.Vector3(cos*x+sin*z,y,cos*z-sin*x);
  function box(x,y,z,w,h,d,color,material=matte){
   dummy.position.copy(at(x,y,z));dummy.rotation.set(0,angle,0);dummy.scale.set(w,h,d);
   emit(material===vinyl?cushion:cube,material,color);
  }
  function rod(a,b,r,color,material=metal){
   const start=at(...a),end=at(...b);
   dummy.position.lerpVectors(start,end,.5);
   dummy.scale.set(r,end.distanceTo(start),r);
   dummy.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),end.sub(start).normalize());
   emit(tube,material,color);
  }
  const team=side%2?0xff364d:0x238aff;
  // One corner per wall. Steel stays, cable ties, pads and wrapped ropes.
  rod([-3.1,-.42,-3.1],[-3.1,1.64,-3.1],.092,steel);
  for(const y of [.04,1.56])rod([-3.1,y,-3.1],[-3.1,y+.05,-3.1],.103,white);
  box(-3.1,.815,-3.1,.21,1.39,.21,0x12203a);
  for(let i=0;i<4;i++){
   const y=.433+i*.285;
   box(-3.045,y,-3.045,.31,.222,.31,team,vinyl);
   box(-3.043,y,-3.043,.317,.075,.317,dark,vinyl);
   for(const h of [-.078,.078])box(-3.045,y+h,-3.045,.312,.009,.312,white,vinyl);
   for(const x of [-2.85,2.85])rod([x-.116,y,-3.07],[x+.116,y,-3.07],.031,team);
   const rope=mesh(new T.CylinderGeometry(.015,.015,6.1,10),mat(i===0?0xb2bed7:0xe8eaff),0,0,0);
   rope.position.copy(at(0,y,-3.07));rope.rotation.set(0,angle,Math.PI/2,'YXZ');
   if(side===2)rings.push(rope);
  }
  for(const x of [-1.88,1.88]){
   const tie=mesh(cube,mat(0xced7f4),0,0,0);
   tie.position.copy(at(x,.863,-3.07));tie.scale.set(.045,.886,.032);tie.rotation.y=angle;
   if(side===2)rings.push(tie);
  }
  box(0,-.29,-3.45,6.9,.52,.09,0x0c1a34);
  for(const y of [-.06,-.49])box(0,y,-3.51,6.96,.025,.04,team,led);
  // Fan seating. Leave aisles clear and turn each person toward the action.
  function seat(rng,x,y,z,row){
   const detailed=row<3||rng()<.36;
   const pool=detailed?near:extras;
   // Avoid identical poses in adjacent seats and consecutive rows.
   let style=Math.floor(rng()*pool.length);
   for(let tries=0;tries<pool.length;tries++){
    // Original fans only look at original neighbours, so their poses are unchanged.
    if(!seated.some(([person,col,tier,extra])=>(rng===fill||!extra)&&person===pool[style]&&Math.abs(x-col)<1.6&&row-tier<2))break;
    style=(style+1)%pool.length;
   }
   seated.push([pool[style],x,row,rng===fill]);
   const fan=pool[style],standing=detailed?fan.standing:[1,3,6].includes(style);
   const scale=.87+rng()*.107;
   dummy.position.copy(at(x,y+(standing?.055:.425-.39*scale),z+(standing?.284:-.086)));
   dummy.rotation.set(0,angle-Math.atan2(x,-z)*.74+(rng()-.5)*.25,0);
   dummy.scale.set(scale*(.94+.14*rng()),scale,scale);dummy.updateMatrix();
   const tempo=fan.gesture==='clap'?6.2:fan.gesture==='wave'?3.4:2.2;
   fan.people.push([dummy.matrix.clone(),rng()*6.28,tempo+rng()*3,(.54+.22*rng())*(1-row*.061)]);
  }
  const seated=[];
  for(let row=0;row<5;row++){
   const z=-4.79-row*.88,y=-.42+row*.441,span=-z-.43;
   box(0,y-.26,z,span*2,.494,.895,0x111a32);
   for(let k=0;k<2;k++){
    box(0,y-.18+k*.22,z+.22-.44*k,1.06,.33,.44,dark);
    box(0,y-.017+k*.22,z+.448-.44*k,1.04,.024,.027,0x69cbff,led);
    box(0,y-.053+k*.22,z+.445-.44*k,1.04,.038,.018,0x174b80,led);
   }
   for(let j=1;j*.77<span-.39;j++)for(const sign of [-1,1]){
    const x=sign*(.2+j*.77);
    const tint=(side%2===0)===(sign<0)?0x143d92:0x891935;
    box(x,y-.011,z,.763,.12,.875,tint);
    box(x,y+.202,z-.115,.71,.33,.445,tint);
    box(x,y+.359,z-.115,.693,.014,.436,0x080e1e);
    box(x,y+.395,z-.116,.685,.081,.49,tint,vinyl);
    box(x,y+.571,z-.325,.677,.43,.104,tint,vinyl);
    // The original seats keep their own random sequence, so existing spectators stay put.
    // Most seats that used to be empty now get a fan from a second sequence; a few stay free.
    if(random()<(row===0?.36:.42)){
     if(fill()<(row===0?.22:.18))continue;
     seat(fill,x,y,z,row);
     continue;
    }
    seat(random,x,y,z,row);
   }
  }
  // Entrance tunnel, rim lights, braced steel floodlight gantry and LED boards.
  box(0,2.15,-9.44,19.1,6.4,.4,dark);
  box(0,2.98,-9.16,1.45,2.32,.15,0x03070f);
  for(const sign of [-1,1]){
   box(.778*sign,2.95,-9.08,.034,2.44,.05,0x6b93b9,led);
   rod([.53*sign,1.34,-7.56],[.53*sign,2.77,-7.56],.026,steel);
   rod([.53*sign,2.77,-7.56],[.53*sign,2.77,-9.12],.026,steel);
   box(sign*4.44,3.44,-8.984,6.78,1.77,.17,0x2b3d58,metal);
   const screen=painted(1024,256,()=>{});
   const display=mesh(new T.PlaneGeometry(6.62,1.62),screen,0,0,0);
   display.position.copy(at(sign*4.44,3.44,-8.886));display.rotation.y=angle;
   signs.push({screen,blue:(side%2===0)===(sign<0)});
  }
  if(side===0){
   // Follow / like / share sign, mounted on top of the back wall above the gantry.
   box(0,6.3,-9.08,5.95,2.16,.22,0x2b3d58,metal);
   box(0,5.19,-9.0,5.7,.05,.06,0x25f4ee,led);
   for(const sign of [-1,1])rod([2.6*sign,5.3,-9.2],[2.6*sign,5.36,-9.2],.06,steel);
   const screen=painted(1024,368,()=>{});
   const display=mesh(new T.PlaneGeometry(5.75,2.0),screen,0,0,0);
   display.position.copy(at(0,6.3,-8.96));display.rotation.y=angle;
   promo=screen;
  }
  for(const y of [4.75,5.21])rod([-8.35,y,-8.52],[8.35,y,-8.52],.044,steel);
  for(let i=0;i<32;i++){
   const x=(i-16)*.522;
   rod([x,i%2?4.75:5.21,-8.52],[x+.522,i%2?5.21:4.75,-8.52],.025,steel);
   if(i%3)continue;
   rod([x,4.79,-8.47],[x,4.53,-8.18],.165,dark);
   rod([x,4.53,-8.18],[x,4.49,-8.14],.145,0xddeaff,led);
   const glare=new T.Sprite(lamp);glare.position.copy(at(x,4.41,-8));glare.scale.setScalar(1.65);scene.add(glare);
  }
 }
 for(const {geo,material,items} of batch.values()){
  const objects=new T.InstancedMesh(geo,material,items.length);
  items.forEach(([matrix,color],i)=>{objects.setMatrixAt(i,matrix);objects.setColorAt(i,new T.Color(color))});
  scene.add(objects);
 }
 for(const {geo,people,detailed} of fans){
  if(!people.length)continue;
  const group=new T.InstancedMesh(geo,detailed?audience:crowd,people.length);
  group.setColorAt(0,new T.Color());
  const rhythm=new T.InstancedBufferAttribute(new Float32Array(people.length*2),2);
  geo.setAttribute('rhythm',rhythm);
  group.frustumCulled=false;
  scene.add(group);
  geo.userData.renderVisible=frustum=>{
   let i=0;
   for(const [matrix,start,tempo,brightness] of people){
    bounds.center.setFromMatrixPosition(matrix);bounds.center.y+=.79;
    if(!frustum.intersectsSphere(bounds))continue;
    group.setMatrixAt(i,matrix);group.setColorAt(i,new T.Color().setScalar(brightness));
    rhythm.setXY(i++,start,tempo);
   }
   group.count=i;
   if(i)group.instanceMatrix.needsUpdate=group.instanceColor.needsUpdate=rhythm.needsUpdate=true;
  };
 }
 const bounds=new T.Sphere(new T.Vector3(),1.17),frustum=new T.Frustum(),projection=new T.Matrix4();
 let last;
 return (time,power,high,s,name,camera)=>{
  frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  for(const {geo} of fans)geo.userData.renderVisible?.(frustum);
  clock.value=time%4096;energy.value=power;
  for(const obj of rings)obj.visible=high>.43;
  if(promo){
   // A gentle glow pulse; the text is only redrawn when the language changes.
   promo.color.setScalar(.88+.12*Math.sin(time*2.3));
   if(promoLanguage!==s.language){promoLanguage=s.language;drawPromo(promo,s.language==='he')}
  }
  const key=JSON.stringify([s.language,s.blueName,s.redName,s.blueScore,s.redScore,s.round]);
  if(key===last)return;
  last=key;
  for(const {screen,blue} of signs){
   const side=blue?'blue':'red',he=s.language==='he',c=screen.map.image.getContext('2d');
   const color=blue?'#58baff':'#ff617b',g=c.createLinearGradient(0,0,1024,256);
   g.addColorStop(0,blue?'#103e72':'#70152b');g.addColorStop(1,'#060b1b');
   c.fillStyle=g;c.fillRect(0,0,1024,256);
   c.fillStyle=color;c.fillRect(0,0,1024,7);c.fillRect(790,36,3,184);
   c.font='900 44px Arial';c.textAlign='center';
   c.fillText((he?'סיבוב ':'ROUND ')+s.round,394,71,670);
   c.fillStyle='#ecf7ff';c.font='900 101px Arial';c.fillText(name(side),394,192,680);
   c.font='900 143px Arial';c.fillText(s[side+'Score'],910,179,188);
   screen.map.needsUpdate=true;
  }
 };
}
