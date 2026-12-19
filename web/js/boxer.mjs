// A local-space rig. Forward is +Z, the floor is Y=0.
import * as T from '../vendor/three.module.min.js';
const V=(...a)=>new T.Vector3(...a), up=V(0,1,0);
const sat=x=>Math.max(0,Math.min(1,x));
function smooth(x){x=sat(x);return x*x*(3-2*x)}

// The head is an adaptation of the Lee Perry-Smith scan (CC BY 3.0).
// Project the two portraits in bind space, so they stay on the skin even
// when the neck swivels. The profile supplies ears, hair, temples and nape.
const wardrobe=new T.TextureLoader().loadAsync('./assets/models/wardrobe.jpg');
const [scan,portraits,hands,shoesMap,clothMap]=await Promise.all([
 fetch('./assets/models/head.glb').then(r=>{if(!r.ok)throw Error('Head mesh missing');return r.arrayBuffer()}),
 new T.TextureLoader().loadAsync('./assets/models/portraits.jpg'),new T.TextureLoader().loadAsync('./assets/models/hands.jpg'),
 new T.TextureLoader().loadAsync('./assets/models/oxford.jpg'),wardrobe
]);
for(const map of [portraits,hands,shoesMap,clothMap]){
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
 // Share normals where the back and palm halves meet, so the fist shades as one surface.
 const p=g.attributes.position,nrm=g.attributes.normal,shared=new Map();
 for(let i=0;i<p.count;i++){
  const key=[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v*1e5)).join();
  if(!shared.has(key))shared.set(key,[]);
  shared.get(key).push(i);
 }
 const sum=new T.Vector3(),one=new T.Vector3();
 for(const list of shared.values()){
  if(list.length<2)continue;
  sum.set(0,0,0);for(const i of list)sum.add(one.fromBufferAttribute(nrm,i));
  sum.normalize();for(const i of list)nrm.setXYZ(i,sum.x,sum.y,sum.z);
 }
 // The knuckle grooves fold over near the top of the fist; drawing both sides of the
 // surface closes the see-through slits there.
 return new T.Mesh(g,new T.MeshStandardMaterial({map:hands,roughness:.72,color:0xffecf4,side:T.DoubleSide}));
}

// Meshy side reference in a 480 x 270 design grid. Each station records
// heel-to-toe position, topline, welt and half-width in millimetres.
function dressShoe(map,side){
 const stations=[
  [29,145,169,3],[35,110,170,26],[45,82,171,34],[59,84,171,37],
  [83,88,174,39],[112,92,176,40],[149,91,178,40],[184,77,182,41],
  [210,59,187,42],[230,64,191,44],[254,83,195,47],[279,106,198,51],
  [306,122,200,55],[339,135,201,56],[368,137,200,53],[404,140,196,47],
  [431,145,190,38],[442,153,184,25],[446,166,180,4]
 ];
 const pos=[],uv=[],index=[],steps=24;
 const zAt=x=>(x-166)*.000731;
 const yAt=y=>(222-y)*.000758;
 for(const [i,[x,top,welt,r]] of stations.entries()){
  const middle=(top+welt)/2;
  for(let j=0;j<steps;j++){
   const angle=j*2*Math.PI/steps;
   const y=middle-(welt-top)*.5*Math.cos(angle);
   const across=Math.sign(Math.sin(angle))*Math.pow(Math.abs(Math.sin(angle)),.7);
   pos.push(across*r*.001+side*.005*smooth((x-270)/120),yAt(y),zAt(x));
   uv.push(x/480,(middle+.92*(y-middle))/270);
   if(!i)continue;
   const a=i*steps+j,b=i*steps+(j+1)%steps;
   index.push(a-steps,a,b-steps,b-steps,a,b);
  }
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 geo.setIndex(index);geo.computeVertexNormals();
 const upper=new T.Mesh(geo,new T.MeshStandardMaterial({map,roughness:.48}));
 // Project a separate outsole through the arch, with a stacked heel.
 const sole=[],triangles=[];
 for(const [i,[x,,welt,r]] of stations.entries()){
  const curve=smooth((x-336)/110),arch=1-smooth((x-126)/130);
  const bottom=.002+.018*arch+.017*curve;
  const width=(r+3)*.001;
  for(const [radius,h] of [[-width,bottom],[width,bottom],[width,yAt(welt)+.008],[-width,yAt(welt)+.008]]){
   sole.push(radius+side*.005*smooth((x-270)/120),h,zAt(x));
  }
  if(i)for(let j=0;j<4;j++){
   const a=i*4+j,b=i*4+(j+1)%4;
   triangles.push(a-4,b-4,a,a,b-4,b);
  }
 }
 const base=new T.BufferGeometry();
 base.setAttribute('position',new T.Float32BufferAttribute(sole,3));
 base.setIndex(triangles);base.computeVertexNormals();
 upper.add(new T.Mesh(base,new T.MeshStandardMaterial({color:0x100e13,roughness:.77})));
 return upper;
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
   const w=leg?19:10;
   const y=leg?(blue?565+363*along:610+318*along):(blue?223+260*along:263+245*along);
   const bias=(leg?15:24)*Math.cos(angle+3*t)+6*Math.sin(3*angle+t);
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
  const surface=new T.Mesh(geo,leg?wool:sleeveFabric);parent.add(surface);surface.frustumCulled=false;
  const axis=V(),across=V(),depth=V(),p=V(),side=V(1,0,0);
  return (a,b,c)=>{
   const first=b.clone().sub(a).normalize(),second=c.clone().sub(b).normalize();
   const flex=(1-first.dot(second))*.5;
   profile.forEach(([t,r],i)=>{
    const blend=smooth((t-.8)/.4);
    axis.lerpVectors(first,second,blend).normalize();
    across.crossVectors(axis,side).normalize();depth.crossVectors(axis,across);
    if(t<=1)p.lerpVectors(a,b,t);else p.lerpVectors(b,c,t-1);
    for(let j=0;j<n;j++){
     const angle=2*Math.PI*j/n;
     const crease=Math.exp(-Math.pow((t-1)*4.5,2));
     const fold=flex*crease*Math.sin(30*t+2.2*Math.cos(angle));
     const radius=r*(blue?1:1.12)*(1+.018*Math.sin(angle*5+t*4)+(.012+crease*.02)*Math.cos(angle*3+i*1.37)+.061*fold);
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
 const sleeveFabric=wool.clone();
 sleeveFabric.onBeforeCompile=p=>{
  // Retain the weave while letting the physical folds carry the highlights.
  p.fragmentShader=p.fragmentShader.replace('#include <map_fragment>',
   '#include <map_fragment>\n diffuseColor.rgb=mix(diffuseColor.rgb,'+
   (blue?'vec3(.012,.014,.026)':'vec3(.019,.019,.024)')+',.53);');
 };
 sleeveFabric.customProgramCacheKey=()=>blue?'blueSleeve':'redSleeve';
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
   const edge=.013*lapel*(back?0:1)+.008*dart+.003*Math.sin(8*a+14*h);
   pattern.push(s*w*tailoring,h+.044*Math.exp(-s*s*50)*smooth((-.05-h)/.095)*(back?0:1),
    (d+edge)*c*(blue?1:1.18)+.011);
   const u=back?68+18*c:s*span*.94;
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
 // The skirt trails hip rotation while the collar follows the shoulders.
 const hem=coat.attributes.position,rest=hem.array.slice();
 function drape(twist,drive){
  for(let i=0;i<hem.count;i++){
   const y=rest[3*i+1];
   if(y>.22)break;
   const weight=smooth((.22-y)/.36);
   const x=rest[i*3],z=rest[i*3+2],angle=-.58*twist*weight;
   const c=Math.cos(angle),s=Math.sin(angle);
   hem.setXYZ(i,x*c+z*s,y+weight*drive*.021,z*c-x*s-weight*drive*.038);
  }
  hem.needsUpdate=true;coat.computeVertexNormals();
 }
 for(const side of [-1,1]){
  piping(body,blue?0x20243a:0x33303b,.0023,
   [side*.075*tailoring,.036,blue?.144:.169],[side*.121*tailoring,.034,blue?.124:.15],
   [side*.162*tailoring,.03,blue?.098:.117]);
 }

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

  foot.add(dressShoe(shoesMap,s));
  loft(foot,black,[[.002,.032,.044,-.052],[.024,.036,.048,-.052],[.03,.033,.043,-.052]]);
  for(let i=0;i<5;i++){
   const z=.035+i*.013,h=.124-.008*i;
   piping(foot,0x17171d,.0018,[-.024,h-.011,z],[0,h-.004,z+.004],[.024,h-.016,z+.008]);
  }
  const hand=fistMesh();glove.add(hand);
  hand.scale.x=s;
  limbs.push({s,foot,glove,arm,knee:V(),elbow:V(),leg:cloth(root,true),sleeve:cloth(body,false),cuff:segment(body,white,.045,.044)});
 }
 root.traverse(part=>{if(part.isMesh)part.castShadow=true});
 const sign=blue?1:-1;
 return function pose(time,attack,recoil,down,win,variation,shoes,mark,wind,heavy,lose=0){
  const beat=time*(blue?3.92:4.17)+(blue?0:2.7),bob=Math.sin(beat),step=Math.sin(beat*.47);
  const fall=smooth(down),rise=smooth(win),upright=1-fall;
  // Celebration: a bounce on the toes and alternating fist pumps. Dejection: guard drops, head hangs.
  const hop=rise*Math.abs(Math.sin(time*5.4)),pump=Math.sin(time*6.6);
  const slump=smooth(lose)*upright;
  const style=variation%4,punchSide=style===0?sign:-sign;
  const hook=style===2,uppercut=style===3;
  const slip=Math.sin(beat*.64+.2)*.046*upright;
  const load=wind*(heavy?1:.58);
  const stagger=(heavy?.138:.075)*recoil;
  const roll=Math.sin(Math.PI*fall);
  root.position.set(-sign*(.617+.145*fall),0,0);
  root.rotation.y=sign*(1.36-.7*rise);
  // Shift weight through the hips before rotating the shoulders. Feet have
  // separate contact phases so the body can move over a planted lead foot.
  const hip=(blue?.873:.851)+.022*bob*(1-rise)-.036*attack-.067*load-.042*recoil+.03*rise+.045*hop-.035*slump;
  body.position.set(slip,hip*upright+.182*fall-.042*roll,
   (.048*step+.155*attack-.052*load-stagger)*upright+.025*fall);
  const twist=punchSide*(.44*load-.39*attack);
  drape(twist+.045*step,attack-.43*load+.24*recoil);
  body.rotation.set((.237+.036*bob+.115*attack-.36*recoil-.3*rise+.095*load+.2*slump)*upright-1.55*fall,
   -.218*sign+twist+slip*.9,.068*step*upright+.17*recoil+.115*roll,'YXZ');
  head.rotation.set(-.058-.34*recoil+.033*bob+.128*load-.12*rise+.42*slump,-body.rotation.y*.7+.15*sign-.31*recoil*sign,.046*step-.225*recoil);
  body.updateMatrixWorld(true);
  for(const {s,foot,glove,arm,knee,leg,elbow,sleeve,cuff} of limbs){
   const lead=s===sign,swing=s===punchSide?attack:0;
   const shift=lead?attack*.084:-stagger;
   const heel=lead?Math.max(0,-step)*.07:Math.max(0,step)*.15+.27*attack;
   const ankle=V(s*.158,.133+heel*.193*upright,(lead?.254:-.312)+shift+.63*fall);
   foot.position.copy(ankle);foot.position.y+=-.133+.043*fall;
   foot.rotation.set(heel*upright-.38*fall,s*(lead?.13:.48)-twist*.4,0,'YXZ');
   const pelvis=V(s*.114+body.position.x,body.position.y-.027,body.position.z);
   knee.lerpVectors(pelvis,ankle,.53);
   knee.x+=s*.04;
   knee.z+=.092+.055*attack+.081*(lead?1:0)+.067*load;
   knee.y+=.14*roll+.091*fall;
   leg(pelvis,knee,ankle);
   const fist=glove.position;
   const arc=Math.sin(swing*Math.PI);
   fist.set(s*(.146+.035*load),.608+.028*lead+.017*bob-.13*recoil-.052*load,
    .242+.085*lead+.026*Math.cos(beat+s)-.062*load);
   // Both fists overhead, pumping in turn.
   fist.lerp(V(s*(.25+.04*pump*s),1.04+.075*pump*s,.07),rise);
   fist.lerp(V(s*.19,.3,.15),.8*slump);
   if(swing){
    const target=body.worldToLocal(V(sign*.338,(blue?1.465:1.519)-(hook?.047:0),.032));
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
