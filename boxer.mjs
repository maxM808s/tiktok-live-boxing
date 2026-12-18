// A local-space rig. Forward is +Z, the floor is Y=0.
import * as T from './vendor/three.module.min.js';
const V=(...a)=>new T.Vector3(...a), up=V(0,1,0);
const sat=x=>Math.max(0,Math.min(1,x));
function smooth(x){x=sat(x);return x*x*(3-2*x)}

// Lee Perry-Smith scan by Infinite-Realities, CC BY 3.0. See README for source.
const [scan,skinMap]=await Promise.all([
 fetch('./assets/models/head.glb').then(r=>{if(!r.ok)throw Error('Head mesh missing');return r.arrayBuffer()}),
 new T.TextureLoader().loadAsync('./assets/models/skin.jpg')
]);
skinMap.flipY=false;
skinMap.colorSpace=T.SRGBColorSpace;

// This bundled GLB has one indexed triangle mesh with tightly packed attributes.
function faceGeometry(blue){
 const len=new DataView(scan).getUint32(12,true);
 const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(scan,20,len)));
 const primitive=doc.meshes[0].primitives[0];
 function data(index,Type,size){
  const a=doc.accessors[index],view=doc.bufferViews[a.bufferView];
  return new Type(scan,28+len+view.byteOffset+(a.byteOffset||0),a.count*size);
 }
 const vertices=data(primitive.attributes.POSITION,Float32Array,3).slice();
 const indices=data(primitive.indices,Uint16Array,1);
 const uv=data(primitive.attributes.TEXCOORD_0,Float32Array,2);
 const geo=new T.BufferGeometry(),faces=[];
 // Trim the scan below the collar, vary chin, cheek width and profile.
 for(let i=0;i<indices.length;i+=3){
  const tri=indices.subarray(i,i+3);
  if(tri.every(k=>vertices[3*k+1]>-1.06))faces.push(...tri);
 }
 for(let i=0;i<vertices.length;i+=3){
  const y=vertices[i+1],z=vertices[i+2];
  vertices[i]*=blue?.059:.065+.011*smooth(1.6-y);
  vertices[i+1]=(y-1.62)*(blue?.059:.056);
  vertices[i+2]=(z-.32)*.061+(blue?.009:-.006)*smooth((z-2)*2.2);
 }
 geo.setIndex(faces);
 geo.setAttribute('position',new T.BufferAttribute(vertices,3));
 geo.setAttribute('uv',new T.BufferAttribute(uv,2));geo.computeVertexNormals();
 return geo;
}

export function buildBoxer(scene,blue){
 const mats=new Map(),sphere=new T.SphereGeometry(1,16,12);
 const team=blue?0x0670fb:0xe31736, skin=blue?0xca9275:0xb57b5e;
 const suit=blue?0x151f39:0x19192c,lapel=blue?0x29354b:0x2e293c;
 const hair=blue?0xbbbfc5:0x646069, white=0xf5f6ff, black=0x101321;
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
   [[-.19,.012],[-.15,.055],[-.06,.081],[.08,.088],[.29,.08],[.65,.068],[.8,.064],[.9,.069],[.94,.062],[1,.063],[1.07,.059],[1.13,.063],[1.22,.058],[1.49,.054],[1.8,.049],[1.96,.05],[2,.049],[2,.035]];
  const n=16,geo=new T.BufferGeometry(),indices=[];
  const pos=new T.BufferAttribute(new Float32Array(n*profile.length*3),3);
  pos.setUsage(T.DynamicDrawUsage);
  for(let i=1;i<profile.length;i++)for(let j=0;j<n;j++){
   const a=i*n+j,b=i*n+(j+1)%n;
   indices.push(a-n,b-n,a,a,b-n,b);
  }
  geo.setAttribute('position',pos);geo.setIndex(indices);
  const surface=part(parent,geo,suit);surface.frustumCulled=false;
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
     const radius=r*(1+.024*Math.sin(angle*5+t*4)+.029*Math.cos(angle*3+i*1.3));
     const u=radius*Math.cos(angle),v=radius*Math.sin(angle);
     pos.setXYZ(i*n+j,p.x+across.x*u+depth.x*v,p.y+across.y*u+depth.y*v,p.z+across.z*u+depth.z*v);
    }
   });
   pos.needsUpdate=true;geo.computeVertexNormals();
  };
 }
 function panel(parent,color,points){
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(points.flat(),3));
  const faces=[];for(let i=2;i<points.length;i++)faces.push(0,i-1,i);
  geo.setIndex(faces);geo.computeVertexNormals();
  const patch=part(parent,geo,color);patch.material.side=T.DoubleSide;
 }
 function piping(parent,color,r,...points){
  part(parent,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(a=>V(...a))),12,r,6),color);
 }
 const root=group(scene),body=group(root),head=group(body,0,.698,.058);
 const width=blue?.213:.236;
 body.scale.set(blue?1:1.08,blue?1:.988,blue?1:1.11);
 loft(body,suit,[[-.159,0,0],[-.158,.211,.159],[-.152,.212,.158],[-.085,.209,.152],[-.028,.194,.141],[.063,.19,.132],[.095,.187,.134],[.113,.187,.129],[.13,.189,.131],[.27,.213,.149],[.375,.226,.146],[.44,width+.01,.128],[.483,.193,.11],[.512,.115,.095],[.535,.079,.077],[.54,0,0]]);
 oval(body,skin,0,.539,.017,.077,.116,.074);
 loft(body,white,[[.478,.098,.095,.016],[.534,.09,.09,.017],[.55,.081,.084,.018]]);
 panel(body,white,[[0,.158,.145],[-.112,.47,.127],[0,.495,.129],[.112,.47,.127]]);
 panel(body,team,[[0,.199,.157],[-.031,.25,.157],[-.016,.459,.146],[.016,.459,.146],[.031,.25,.157]]);
 panel(body,team,[[0,.43,.155],[-.03,.472,.148],[.029,.472,.148]]);
 for(const s of [-1,1]){
  panel(body,white,[[s*.01,.473,.145],[s*.085,.51,.105],[s*.08,.407,.147]]);
  panel(body,lapel,[[0,.122,.143],[s*.161,.389,.12],[s*.122,.411,.134],[s*.097,.48,.128]]);
  panel(body,lapel,[[s*.062,.363,.152],[s*.086,.528,.071],[s*.162,.433,.113]]);
  piping(body,lapel,.003,[s*.077,.053,.127],[s*.131,.05,.105],[s*.164,.049,.071]);
 }
 panel(body,white,[[-.177,.32,.103],[-.145,.341,.122],[-.106,.329,.14],[-.112,.31,.14]]);
 for(const y of [.048,.135])oval(body,0x68606a,0,y,.135,.011,.011,.007);
 // Tailored jacket vents and edge piping.
 for(const s of [-1,1]){
  piping(body,lapel,.0025,[s*.124,-.149,-.129],[s*.119,-.07,-.12],[s*.11,.044,-.107]);
  piping(body,lapel,.0022,[s*.024,.158,.144],[s*.091,.291,.149],[s*.139,.397,.13]);
 }
 const face=new T.Mesh(faceGeometry(blue),new T.MeshStandardMaterial({map:skinMap,color:blue?0xffe4d6:0xe4b896,roughness:.79}));
 head.add(face);
 // Form the hairline directly on the scan. The part, crown and nape have
 // different lengths, with color streaks swept back from the forehead.
 const base=face.geometry,scalp=base.getAttribute('position').clone();
 const colors=[],triangles=[],coverage=[];
 for(let i=0;i<scalp.count;i++){
  const x=scalp.getX(i),y=scalp.getY(i),z=scalp.getZ(i);
  const temple=Math.exp(-(((z-.057)/.024)**2));
  const hairline=-.029+.073*smooth((z+.087)/.08)+.048*smooth((z-.028)/.051)
   +.016*temple+(blue?.077*x:.025*smooth((z+.03)/.13));
  const density=smooth((y-hairline+.014)/.024);
  coverage.push(y-hairline);
  const wave=Math.sin((x*1.3+z*.65+y)*428);
  const tint=(blue?.77:.57)+.109*wave+.18*temple-.12*smooth(-z*9);
  colors.push(tint,tint,tint);
  const length=density*(blue?.014:.006)+.0018;
  const lift=blue?smooth((y-.072)/.058)*.017:0;
  const normal=V().fromBufferAttribute(base.attributes.normal,i).normalize();
  scalp.setXYZ(i,x+normal.x*length-lift*.65,y+normal.y*length+lift,z+normal.z*length-lift*.28);
 }
 const index=base.index.array;
 for(let i=0;i<index.length;i+=3){
  const a=index[i],b=index[i+1],c=index[i+2];
  if(coverage[a]+coverage[b]+coverage[c]>0)triangles.push(a,b,c);
 }
 const cap=new T.BufferGeometry();
 cap.setAttribute('position',scalp);cap.setIndex(triangles);cap.computeVertexNormals();
 cap.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 const crown=part(head,cap,hair);
 crown.material.vertexColors=true;
 crown.material.side=T.DoubleSide;
 for(const s of [-1,1]){
  piping(head,hair,.004,[s*.093,.009,.026],[s*.092,.037,.033],[s*.081,.067,.045]);
  if(!blue){
   const lens=new T.Mesh(new T.TorusGeometry(.031,.0028,5,24),material(black));
   lens.scale.set(1.18,.78,1);lens.position.set(.047*s,.006,.119);head.add(lens);
   piping(head,black,.003,[s*.081,.012,.118],[s*.098,.016,.065],[s*.1,.012,-.022]);
  }
 }
 if(!blue)piping(head,black,.003,[-.012,.011,.12],[0,.014,.127],[.012,.011,.12]);
 const limbs=[];
 for(const s of [-1,1]){
  const foot=group(root),glove=group(body),arm=group(body,s*width,.427,0);
  oval(arm,suit,0,-.007,0,.078,.071,.079);
  loft(foot,0x0b0a10,[[.008,0,0],[.009,.067,.165,.049],[.032,.069,.167,.049],[.035,0,0]]);
  loft(foot,black,[[.03,.067,.161,.049],[.057,.066,.157,.048],[.078,.062,.137,.033],[.096,.058,.104,.003],[.14,.054,.065,-.016],[.145,0,0]]);
  for(let i=0;i<4;i++)oval(foot,0x35313c,0,.107-i*.005,.073+i*.012,.029,.003,.003);
  piping(foot,0x373443,.0019,[-.059,.05,.135],[0,.082,.142],[.059,.05,.135]);
  piping(foot,0x292532,.002,[-.059,.038,.103],[0,.035,.206],[.059,.038,.103]);
  // Curled fingers and opposing thumb, with a shirt cuff at the wrist.
  oval(glove,skin,0,0,0,.051,.061,.052);
  for(let i=0;i<4;i++){
   oval(glove,skin,s*.013,.037-i*.023,.034,.044,.014,.023);
   oval(glove,skin,-s*.026,.037-i*.023,.019,.022,.014,.033);
  }
  oval(glove,skin,-s*.044,.012,.002,.021,.042,.026,s*.45);
  limbs.push({s,foot,glove,arm,knee:V(),elbow:V(),leg:cloth(root,true),sleeve:cloth(body,false),cuff:segment(body,white,.045,.044)});
 }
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
  body.rotation.set((.216+.036*bob+.115*attack-.36*recoil-.122*rise+.095*load)*upright-1.55*fall,
   -.172*sign+twist+slip*.9,.068*step*upright+.17*recoil+.115*roll,'YXZ');
  head.rotation.set(-.093-.34*recoil+.033*bob+.128*load,-body.rotation.y*.7+.15*sign-.31*recoil*sign,.046*step-.225*recoil);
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
   fist.set(s*(.146+.14*rise+.035*load),.631+.028*lead+.017*bob+.323*rise-.13*recoil-.052*load,
    .242+.085*lead-.19*rise+.026*Math.cos(beat+s)-.062*load);
   if(swing){
    const target=body.worldToLocal(V(sign*.39,uppercut?1.525:hook?1.48:1.526,.029));
    fist.lerp(target,swing);
    if(hook)fist.x+=s*.247*arc;
    if(uppercut)fist.y-=.245*arc;
   }
   fist.lerp(V(s*.49,.084,.041),fall);
   glove.rotation.set(.25+(uppercut?.28:1.17)*swing,0,-s*(.14+.42*rise+(hook?.7:0)*swing));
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
   const wrist=fist.clone().lerp(elbow,.21);
   cuff(wrist,fist.clone().lerp(elbow,.106));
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
