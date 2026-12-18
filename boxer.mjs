// A local-space rig. Forward is +Z, the floor is Y=0.
import * as T from './vendor/three.module.min.js';
const V=(...a)=>new T.Vector3(...a), up=V(0,1,0);
const sat=x=>Math.max(0,Math.min(1,x));
function smooth(x){x=sat(x);return x*x*(3-2*x)}

// The head is an adaptation of the Lee Perry-Smith scan (CC BY 3.0).
// Project the two portraits in bind space, so they stay on the skin even
// when the neck swivels. The profile supplies ears, hair, temples and nape.
const wardrobe=new T.TextureLoader().loadAsync('./assets/models/wardrobe.jpg');
const [scan,portraits,hands,clothMap]=await Promise.all([
 fetch('./assets/models/head.glb').then(r=>{if(!r.ok)throw Error('Head mesh missing');return r.arrayBuffer()}),
 new T.TextureLoader().loadAsync('./assets/models/portraits.jpg'),new T.TextureLoader().loadAsync('./assets/models/hands.jpg'),wardrobe
]);
for(const map of [portraits,hands,clothMap]){
 map.flipY=false;map.colorSpace=T.SRGBColorSpace;map.anisotropy=1;
}
export {clothMap};
function faceMesh(blue){
 const len=new DataView(scan).getUint32(12,true);
 const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(scan,20,len)));
 const primitive=doc.meshes[0].primitives[0];
 function data(index,Type,size){
  const a=doc.accessors[index],view=doc.bufferViews[a.bufferView];
  return new Type(scan,28+len+view.byteOffset+(a.byteOffset||0),a.count*size);
 }
 const vertices=data(primitive.attributes.POSITION,Float32Array,3).slice();
 const indices=data(primitive.indices,Uint16Array,1);
 const geo=new T.BufferGeometry(),faces=[],uv=[],profile=[];
 for(let i=0;i<indices.length;i+=3){
  const tri=indices.subarray(i,i+3);
  if(tri.every(k=>vertices[3*k+1]>-1.12))faces.push(...tri);
 }
 for(let i=0;i<vertices.length;i+=3){
  // In scan millimetres, eyes at +5, nose at -32, mouth at -78.
  const x=vertices[i]*60,y=(vertices[i+1]-1.62)*60,z=(vertices[i+2]-.32)*60;
  const jaw=smooth((6-y)/86)*smooth((z+48)/92);
  const brow=smooth((y-62)/54);
  const hair=smooth((y+89-178*smooth((z+54)/161))/32);
  const sweep=hair*(blue?1:.23);
  vertices[i]=(x*((blue?.91:1.005)+jaw*(blue?.046:.161)+.059*sweep)-brow*sweep*6)*.001;
  vertices[i+1]=(y*(blue?.962:.935)+brow*sweep*12-.056*jaw*Math.abs(x))*.001;
  vertices[i+2]=(z*(blue?.938:.946)+(blue?4:-3)*jaw-7*sweep+3*brow)*.001;
  const sx=(blue?460:1324)+x*(2.94-.35*jaw);
  const sy=Math.min(718,(blue?398:377)-y*(y>0?2.51:2.41));
  uv.push(sx/1774,sy/1774);
  const sideX=(blue?401:1265)+z*(z<0?1.89:2.96);
  const sideY=Math.min(634+Math.max(0,z)*.64,(blue?384:377)-y*(y>0?2.46:2.26));
  profile.push(sideX/1774,.5+sideY/1774,smooth((z-53)/45)*(1-smooth((Math.abs(x)-69)/25)));
 }
 geo.setIndex(faces);
 geo.setAttribute('position',new T.BufferAttribute(vertices,3));
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 geo.setAttribute('profile',new T.Float32BufferAttribute(profile,3));
 geo.computeVertexNormals();
 const mat=new T.MeshStandardMaterial({map:portraits,roughness:.89});
 mat.onBeforeCompile=p=>{
  p.vertexShader='attribute vec3 profile; varying vec3 sideUV;\n'+p.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nsideUV=profile;');
  p.fragmentShader='varying vec3 sideUV;\n'+p.fragmentShader.replace('#include <map_fragment>',
   'diffuseColor *= mix(texture2D(map,sideUV.xy),texture2D(map,vMapUv),sideUV.z);');
 };
 return new T.Mesh(geo,mat);
}

// Split the UV seam along the thumb and little finger. X crosses the
// knuckles, +Y points out of the wrist, +Z is the back of the hand.
function fistMesh(){
 const verts=[],uv=[],idx=[],steps=32;
 const rows=[[-80,31,27],[-52,34,28],[-39,37,30],[-24,45,35],[-5,49,39],
  [5,49,40],[13,49,41],[25,48,42],[36,47,41],[45,46,37],[51,42,29],[53,38,16],[53,36,0]];
 for(const palm of [false,true]){
  for(const [i,[h,w,d]] of rows.entries())for(let j=0;j<=steps;j++){
   const t=j/steps,side=t*2-1;
   const round=Math.pow(Math.max(0,1-side**4),.34);
   const ridge=Math.pow(Math.sin(t*4*Math.PI),2);
   const finger=smooth((h+2)/23);
   const thumb=palm?smooth((.16-side)/.5)*smooth((h+45)/40)*smooth((46-h)/20):0;
   const x=w*side,z=(palm?-1:1)*round*(d+9*thumb+2.1*(ridge-.5)*finger);
   const y=h+finger*(2.5*ridge-5.3*side*side-2*side);
   verts.push(x*.001,y*.001,z*.001);
   uv.push(((palm?1327:444)+(palm?-1:1)*x*5.18)/1774,(351-5.45*y)/887);
   const a=verts.length/3-1,b=a-steps-1;
   if(i&&j)idx.push(...(palm?[a,b,b-1,a,b-1,a-1]:[b-1,b,a,a-1,b-1,a]));
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(verts,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 g.setIndex(idx);g.computeVertexNormals();
 return new T.Mesh(g,new T.MeshStandardMaterial({map:hands,roughness:.84,color:0xffecf4}));
}

export function buildBoxer(scene,blue){
 const mats=new Map(),sphere=new T.SphereGeometry(1,16,12);

 const suit=blue?0x1b1c2b:0x262530;
 const white=0xf5f6ff, black=0x101321;
 function material(color){
  if(!mats.has(color))mats.set(color,new T.MeshStandardMaterial({color,roughness:color===black?.28:.72}));
  return mats.get(color);
 }
 function group(parent,x=0,y=0,z=0){
  const g=new T.Group();parent.add(g);g.position.set(x,y,z);return g;
 }
 function part(parent,geometry,color,x=0,y=0,z=0){
  const obj=new T.Mesh(geometry,material(color));parent.add(obj);obj.position.set(x,y,z);return obj;
 }
 function oval(parent,color,x,y,z,w,h,d,roll=0){
  const obj=part(parent,sphere,color,x,y,z);obj.scale.set(w,h,d);obj.rotation.z=roll;return obj;
 }
 // Vary both radii and the centre line along a tailored silhouette.
 function loft(parent,color,rings){
  const verts=[],indices=[],n=24;
  rings.forEach(([y,w,d,z=0],i)=>{
   for(let j=0;j<n;j++){
    const a=j*Math.PI*2/n;
    verts.push(w*Math.sin(a),y,z+d*Math.cos(a));
    const k=i*n+j,l=i*n+(j+1)%n;
    if(i)indices.push(k-n,l-n,k,l-n,l,k);
   }
  });
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));geo.setIndex(indices);geo.computeVertexNormals();
  return part(parent,geo,color);
 }
 function segment(parent,color,top,bottom){
  const obj=part(parent,new T.CylinderGeometry(top,bottom,1,16),color);
  return (a,b)=>{
   const dir=a.clone().sub(b);
   obj.position.lerpVectors(a,b,.5);obj.scale.y=dir.length()+.025;
   obj.quaternion.setFromUnitVectors(up,dir.normalize());
  };
 }
 // A single continuous cloth surface follows each bent limb. Cross sections
 // at the elbow and knee bisect the two bones, keeping seams closed.
 function cloth(parent,leg){
  const profile=leg?
   [[0,.093],[.09,.11],[.24,.108],[.52,.095],[.77,.084],[.89,.08],[.94,.084],[.97,.078],[1,.079],[1.05,.075],[1.09,.079],[1.16,.073],[1.29,.077],[1.53,.072],[1.76,.062],[1.85,.069],[1.91,.061],[1.96,.068],[2,.064]]:
   [[-.217,.005],[-.182,.062],[-.071,.081],[.08,.088],[.29,.08],[.65,.068],[.8,.064],[.9,.069],[.94,.062],[1,.063],[1.07,.059],[1.13,.063],[1.22,.058],[1.49,.054],[1.8,.049],[1.96,.05],[2,.049],[2,.035]];
  const n=24,geo=new T.BufferGeometry(),indices=[],uv=[];
  for(const [t] of profile)for(let j=0;j<n;j++){
   const angle=j*2*Math.PI/n;
   const along=sat(t*.5);
   // Follow each leg crease or sleeve from the shoulder down to the cuff.
   const x=leg?(blue?331-38*along:1058-33*along):(blue?273-79*along:1013-97*along);
   const w=leg?21:13;
   const y=leg?(blue?565+363*along:610+318*along):(blue?223+260*along:263+245*along);
   const bias=(leg?10:17)*Math.cos(angle+4*t)+4*Math.sin(3*angle+t);
   uv.push((x+w*Math.sin(angle)-bias*(leg?.12:.35))/1536,(y+bias)/2048);
  }
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const pos=new T.BufferAttribute(new Float32Array(n*profile.length*3),3);
  pos.setUsage(T.DynamicDrawUsage);
  for(let i=1;i<profile.length;i++)for(let j=0;j<n;j++){
   const a=i*n+j,b=i*n+(j+1)%n;
   indices.push(a-n,b-n,a,a,b-n,b);
  }
  geo.setAttribute('position',pos);geo.setIndex(indices);
  const surface=new T.Mesh(geo,wool);parent.add(surface);surface.frustumCulled=false;
  const axis=V(),across=V(),depth=V(),p=V(),side=V(1,0,0);
  return (a,b,c)=>{
   const first=b.clone().sub(a).normalize(),second=c.clone().sub(b).normalize();
   profile.forEach(([t,r],i)=>{
    const blend=smooth((t-.8)/.4);
    axis.lerpVectors(first,second,blend).normalize();
    across.crossVectors(axis,side).normalize();depth.crossVectors(axis,across);
    if(t<=1)p.lerpVectors(a,b,t);else p.lerpVectors(b,c,t-1);
    for(let j=0;j<n;j++){
     const angle=2*Math.PI*j/n;
     const crease=Math.exp(-Math.pow((t-1)*5,2));
     const radius=r*(blue?1:1.12)*(1+.018*Math.sin(angle*5+t*4)+(.02+crease*.044)*Math.cos(angle*3+i*1.37));
     const u=radius*Math.cos(angle),v=radius*Math.sin(angle);
     pos.setXYZ(i*n+j,p.x+across.x*u+depth.x*v,p.y+across.y*u+depth.y*v,p.z+across.z*u+depth.z*v);
    }
   });
   pos.needsUpdate=true;geo.computeVertexNormals();
  };
 }
 function piping(parent,color,r,...points){
  part(parent,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(a=>V(...a))),12,r,6),color);
 }
 const root=group(scene),body=group(root),head=group(body,0,blue?.702:.675,.046);
 const width=blue?.208:.235;
 const wool=new T.MeshStandardMaterial({map:clothMap,roughness:.86});
 // Jacket pattern: y, half-width, depth, position across the source suit.
 // Use separate front and back panels to keep the shirt and tie on the front.
 const cut=[
  [-.141,.214,.153,540,107],[-.136,.216,.155,538,107],[-.098,.214,.151,516,105],
  [-.04,.21,.144,481,101],[.012,.204,.142,452,99],[.071,.195,.137,414,93],
  [.12,.19,.135,386,89],[.17,.194,.14,353,92],[.198,.201,.145,336,95],
  [.268,.213,.149,292,98],[.345,.224,.147,249,103],[.406,.231,.13,215,106],
  [.451,.23,.116,194,111],[.47,.193,.108,183,93],[.505,.122,.099,167,53],
  [.525,.088,.084,158,38],[.537,.078,.078,155,34]
 ];
 const pattern=[],stitches=[],triangles=[],sections=56;
 const tailoring=blue?1:1.177;
 for(const [i,[h,w,d,row,span]] of cut.entries()){
  for(let j=0;j<sections;j++){
   const a=j*2*Math.PI/sections,s=Math.sin(a),c=Math.cos(a);
   const back=c<0;
   const lapel=Math.exp(-Math.pow(Math.abs(s)-(.07+1.82*(h-.18)),2)/.003);
   const dart=Math.pow(Math.cos(a*5+4*h),4)*smooth((.15-h)/.23);
   const edge=.011*lapel*(back?0:1)+.008*dart;
   pattern.push(s*w*tailoring,h+.044*Math.exp(-s*s*50)*smooth((-.05-h)/.095)*(back?0:1),
    (d+edge)*c*(blue?1:1.18)+.011);
   const u=back?63+24*c:s*span*.94;
   stitches.push(((blue?386:1136)+u*(blue?1:1.21))/1536,
    ((back?Math.max(236,row*.92):row)+(blue?0:48))/2048);
   const k=i*sections+j,l=i*sections+(j+1)%sections;
   if(i)triangles.push(k-sections,l-sections,k,l-sections,l,k);
  }
 }
 const coat=new T.BufferGeometry();
 coat.setAttribute('position',new T.Float32BufferAttribute(pattern,3));
 coat.setAttribute('uv',new T.Float32BufferAttribute(stitches,2));coat.setIndex(triangles);coat.computeVertexNormals();
 body.add(new T.Mesh(coat,wool));
 loft(body,suit,[[-.14,0,0],[-.139,.211*tailoring,.15,.01],[-.133,0,0]]);
 loft(body,white,[[.48,.102,.109,.017],[.533,.101,.108,.017],[.548,.082,.087,.016],[.549,.055,.054,.016]]);
 oval(body,0xa96f56,0,.567,.022,.079,.112,.083);
 head.add(faceMesh(blue));
 if(!blue){
  for(const s of [-1,1]){
   piping(head,black,.0022,[s*.081,.01,.107],[s*.097,.012,.054],[s*.103,.012,-.022]);
  }
 }
 const limbs=[];
 for(const s of [-1,1]){
  const foot=group(root),glove=group(body),arm=group(body,s*width,.416,.009);

  loft(foot,0x0b0a10,[[.008,0,0],[.009,.067,.165,.049],[.032,.069,.167,.049],[.035,0,0]]);
  loft(foot,black,[[.03,.067,.161,.049],[.057,.066,.157,.048],[.078,.062,.137,.033],[.096,.058,.104,.003],[.14,.054,.065,-.016],[.145,0,0]]);
  for(let i=0;i<4;i++)oval(foot,0x35313c,0,.107-i*.005,.073+i*.012,.029,.003,.003);
  piping(foot,0x373443,.0019,[-.059,.05,.135],[0,.082,.142],[.059,.05,.135]);
  piping(foot,0x292532,.002,[-.059,.038,.103],[0,.035,.206],[.059,.038,.103]);
  const hand=fistMesh();glove.add(hand);
  hand.scale.x=s;
  limbs.push({s,foot,glove,arm,knee:V(),elbow:V(),leg:cloth(root,true),sleeve:cloth(body,false),cuff:segment(body,white,.045,.044)});
 }
 root.traverse(part=>{if(part.isMesh)part.castShadow=true});
 const sign=blue?1:-1;
 return function pose(time,attack,recoil,down,win,variation,shoes,mark,wind,heavy){
  const beat=time*(blue?3.92:4.17)+(blue?0:2.7),bob=Math.sin(beat),step=Math.sin(beat*.47);
  const fall=smooth(down),rise=smooth(win),upright=1-fall;
  const style=variation%4,punchSide=style===0?sign:-sign;
  const hook=style===2,uppercut=style===3;
  const slip=Math.sin(beat*.64+.2)*.046*upright;
  const load=wind*(heavy?1:.58);
  const stagger=(heavy?.138:.075)*recoil;
  const roll=Math.sin(Math.PI*fall);
  root.position.set(-sign*(.617+.145*fall),0,0);
  root.rotation.y=sign*1.36;
  // Shift weight through the hips before rotating the shoulders. Feet have
  // separate contact phases so the body can move over a planted lead foot.
  const hip=(blue?.873:.851)+.022*bob-.036*attack-.067*load-.042*recoil;
  body.position.set(slip,hip*upright+.182*fall-.042*roll,
   (.048*step+.155*attack-.052*load-stagger)*upright+.025*fall);
  const twist=punchSide*(.44*load-.39*attack);
  body.rotation.set((.237+.036*bob+.115*attack-.36*recoil-.122*rise+.095*load)*upright-1.55*fall,
   -.218*sign+twist+slip*.9,.068*step*upright+.17*recoil+.115*roll,'YXZ');
  head.rotation.set(-.058-.34*recoil+.033*bob+.128*load,-body.rotation.y*.7+.15*sign-.31*recoil*sign,.046*step-.225*recoil);
  body.updateMatrixWorld(true);
  for(const {s,foot,glove,arm,knee,leg,elbow,sleeve,cuff} of limbs){
   const lead=s===sign,swing=s===punchSide?attack:0;
   const shift=lead?attack*.084:-stagger;
   const heel=lead?Math.max(0,-step)*.07:Math.max(0,step)*.15+.27*attack;
   const ankle=V(s*.158,.126+heel*.141*upright,(lead?.254:-.312)+shift+.63*fall);
   foot.position.copy(ankle);foot.position.y-=.133;
   foot.rotation.set(heel*upright-.38*fall,s*(lead?.13:.48)-twist*.4,0,'YXZ');
   const pelvis=V(s*.114+body.position.x,body.position.y-.027,body.position.z);
   knee.lerpVectors(pelvis,ankle,.53);
   knee.x+=s*.04;
   knee.z+=.092+.055*attack+.081*(lead?1:0)+.067*load;
   knee.y+=.14*roll+.091*fall;
   leg(pelvis,knee,ankle);
   const fist=glove.position;
   const arc=Math.sin(swing*Math.PI);
   fist.set(s*(.146+.14*rise+.035*load),.608+.028*lead+.017*bob+.323*rise-.13*recoil-.052*load,
    .242+.085*lead-.19*rise+.026*Math.cos(beat+s)-.062*load);
   if(swing){
    const target=body.worldToLocal(V(sign*.39,uppercut?1.525:hook?1.48:1.526,.029));
    fist.lerp(target,swing);
    if(hook)fist.x+=s*.247*arc;
    if(uppercut)fist.y-=.245*arc;
   }
   fist.lerp(V(s*.49,.084,.041),fall);
   // Solve the two-bone reach in shoulder space, keeping the elbow outside
   // the torso through the arc. The remote game clock controls contact time.
   const shoulder=arm.position;
   const axis=fist.clone().sub(shoulder);
   const reach=Math.min(.754,axis.length());
   axis.normalize();fist.copy(shoulder).addScaledVector(axis,reach);
   const bend=V(s*(.19+(hook?.85:0)*swing),-1,-.09);
   bend.addScaledVector(axis,-bend.dot(axis)).normalize();
   const along=(.335**2-.423**2+reach**2)/(2*reach);
   elbow.copy(shoulder).addScaledVector(axis,along).addScaledVector(bend,Math.sqrt(Math.max(.0001,.335**2-along**2)));
   elbow.lerp(V(s*.45,.325,.008),fall);
   // Keep the wrist in line with the forearm and pronate on contact.
   const direction=fist.clone().sub(elbow).normalize();
   glove.quaternion.setFromUnitVectors(up,direction);
   glove.rotateY(s*(1.39-.96*swing+.2*rise));
   const wrist=fist.clone().lerp(elbow,.206);
   cuff(wrist,fist.clone().lerp(elbow,.145));
   sleeve(shoulder,elbow,wrist);
  }
  root.updateMatrixWorld(true);
  mark.set(0,.178,0).applyMatrix4(head.matrixWorld);
  limbs.forEach(({foot},i)=>{
   foot.getWorldPosition(shoes[i].position);shoes[i].position.y=.017;
  });
  return root.position;
 };
}
