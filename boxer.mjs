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
 const hair=blue?0xafafae:0x575259, white=0xf5f6ff, black=0x101321;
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
 const width=blue?.211:.226;
 loft(body,suit,[[-.122,0,0],[-.121,.202,.142],[-.065,.204,.14],[.063,.19,.132],[.095,.187,.134],[.113,.187,.129],[.13,.189,.131],[.27,.213,.149],[.375,.226,.146],[.44,width+.01,.128],[.483,.193,.11],[.512,.115,.095],[.535,.079,.077],[.54,0,0]]);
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
 const face=new T.Mesh(faceGeometry(blue),new T.MeshStandardMaterial({map:skinMap,color:blue?0xffe4d6:0xe4b896,roughness:.79}));
 head.add(face);
 // A swept crown and trimmed temple line follow the scan's cranium.
 const strands=[],shades=[],faces=[],n=112;
 for(let row=0;row<=14;row++)for(let j=0;j<n;j++){
  const a=j*2*Math.PI/n,f=Math.cos(a),s=Math.sin(a);
  const temple=Math.exp(-(((f-.59)/.26)**2));
  const edge=1.59-.47*f-.15*f*f-.21*temple+(blue ? .08*s : -.16*f);
  const theta=row/14*edge;
  const volume=blue ? .016+.012*f-.009*s : .002;
  const shade=.83+.091*Math.sin(39*a+theta*4)+.083*Math.cos(29*a+theta*3)-.22*row/14;
  shades.push(shade,shade,shade);
  const ridge=.00082*Math.sin(27*a+theta*6)*Math.sin(theta);
  strands.push(((blue?.109:.11)+ridge)*s*Math.sin(theta)+(blue?.01:0)*Math.cos(theta),
   .019+(.14+volume+ridge)*Math.cos(theta),-.018+(.142+ridge)*f*Math.sin(theta));
  const a0=row*n+j,b=row*n+(j+1)%n;
  if(row)faces.push(a0-n,a0,b,b,b-n,a0-n);
 }
 const cap=new T.BufferGeometry();cap.setAttribute('position',new T.Float32BufferAttribute(strands,3));cap.setIndex(faces);cap.computeVertexNormals();
 cap.setAttribute('color',new T.Float32BufferAttribute(shades,3));
 const crown=part(head,cap,hair);
 crown.material=crown.material.clone();
 crown.material.side=T.DoubleSide;crown.material.vertexColors=true;
 // Taper the temple hair above the ear.
 for(const s of [-1,1]){
  piping(head,hair,.006,[s*.097,.009,.025],[s*.095,.047,.038],[s*.078,.075,.049]);
 }
 for(const s of [-1,1]){
  oval(head,hair,s*.095,.037,.019,.012,.038,.026,s*.11);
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
 return function pose(time,attack,recoil,down,win,variation,shoes,mark){
  const beat=time*4.2+(blue?0:2.7),bob=Math.sin(beat),step=Math.sin(beat*.46);
  const fall=smooth(down),rise=smooth(win);
  const punchSide=variation%2?1:-1;
  root.position.set(-sign*(.622+.03*step-.124*attack+.125*recoil+.12*fall),0,.065*Math.cos(beat*.5));
  root.rotation.y=sign*1.37;
  const hip=.882+.017*bob-.056*attack-.025*recoil;
  body.position.set(0,hip*(1-fall)+.19*fall,.036*step+.102*attack-.09*recoil+.05*fall);
  body.rotation.set(.185+.028*bob+.085*attack-.35*recoil-1.69*fall-.13*rise,
   -.13*sign+sign*.32*attack-punchSide*.25*attack,.052*step+.102*recoil,'YXZ');
  head.rotation.set(-.058-.32*recoil+.049*bob,-body.rotation.y*.68-.115*sign+.32*attack*sign,.07*step-.25*recoil);
  for(const {s,foot,glove,arm,knee,leg,elbow,sleeve,cuff} of limbs){
   const lead=s===sign, swing=s===punchSide?attack:0;
   const ankle=V(s*.154,.126+.011*Math.max(0,s*bob),(lead?.26:-.318)+.035*step+.63*fall);
   foot.position.copy(ankle);foot.position.y-=.133;foot.rotation.y=s*.23;
   const pelvis=V(s*.119,body.position.y-.028,body.position.z);
   knee.lerpVectors(pelvis,ankle,.53);
   knee.z+=.081+.047*attack+.074*(lead?1:0);
   knee.y+=.12*fall;
   leg(pelvis,knee,ankle);
   const fist=glove.position;
   fist.set(s*(.149-.11*swing+.133*rise),.649+.018*lead+.013*bob+.055*swing+.32*rise-.18*recoil,
    .246+.12*lead+(.47-.12*lead)*swing-.21*rise);
   fist.y+=(variation%3===2?.126:.07)*swing;
   fist.lerp(V(s*.49,.084,.041),fall);
   glove.rotation.set(.34+1.04*swing,0,-s*(.12+.42*rise));
   const shoulder=arm.position;
   elbow.lerpVectors(shoulder,fist,.49);
   elbow.y-=.326*(1-swing)*(1-rise);
   elbow.x+=s*(.047+((variation%3===1)?.108:0)*swing);
   elbow.z-=.096*(1-swing);
   elbow.lerp(V(s*.45,.325,.008),fall);
   const wrist=fist.clone().lerp(elbow,.21);
   cuff(wrist,fist.clone().lerp(elbow,.09));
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
