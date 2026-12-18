// A local-space rig. Forward is +Z, the floor is Y=0.
import * as T from './vendor/three.module.min.js';
const V=(...a)=>new T.Vector3(...a), up=V(0,1,0);
const sat=x=>Math.max(0,Math.min(1,x));
function smooth(x){x=sat(x);return x*x*(3-2*x)}

export function buildBoxer(scene,blue){
 const mats=new Map(),sphere=new T.SphereGeometry(1,16,12);
 const team=blue?0x0670fb:0xe31736, skin=blue?0xe9ad84:0xc88664;
 const suit=blue?0x1d345d:0x342439,lapel=blue?0x375586:0x5d3c51;
 const hair=blue?0xc4ccda:0x45404a, white=0xf5f6ff, black=0x101321;
 function material(color){
  if(!mats.has(color))mats.set(color,new T.MeshStandardMaterial({color,roughness:color===team?.29:.69}));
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
 const root=group(scene),body=group(root),head=group(body,0,.798,.055);
 const width=blue?.255:.292;
 loft(body,suit,[[-.12,0,0],[-.115,.237,.165],[.085,.207,.15],[.32,width,.183],[.465,width+.018,.165],[.545,.165,.105],[.55,0,0]]);
 oval(body,skin,0,.553,.01,.116,.165,.113);
 oval(body,white,0,.466,.129,.144,.108,.067);
 oval(body,white,0,.359,.165,.092,.13,.044);
 oval(body,team,0,.364,.208,.033,.115,.015);
 oval(body,team,0,.471,.206,.041,.039,.027);
 for(const s of [-1,1]){
  oval(body,lapel,s*.112,.376,.168,.055,.183,.036,-s*.48);
  oval(body,lapel,s*.152,.481,.135,.065,.086,.028,s*.65);
 }
 oval(body,white,-.174,.354,.145,.06,.012,.025,.12);
 for(const y of [.056,.14])oval(body,0xe7ba75,0,y,.16,.016,.016,.01);
 // Sculpted jaw, cheeks, brows, hair and ears.
 const w=blue?.207:.231;
 loft(head,skin,[[-.249,.016,.01,.071],[-.228,.105,.126,.055],[-.172,w*.83,.174,.022],[-.062,w,.194,.016],[.068,w,.203],[.176,w*.92,.175],[.24,.122,.119],[.265,0,0]]);
 oval(head,skin,0,-.188,.154,.103,.054,.054);
 oval(head,hair,0,.077,-.081,w*1.04,.198,.159);
 oval(head,hair,0,.201,-.005,w*1.026,blue?.107:.074,.207);
 for(let i=-3;i<=3;i++){
  oval(head,blue?(i%2?0xdee1e5:hair):hair,i*.049,.219-Math.abs(i)*.012,.112-Math.abs(i)*.014,.066,blue?.077:.049,.092,blue?.53:.08);
 }
 for(const s of [-1,1]){
  oval(head,skin,s*w,-.021,0,.042,.067,.044);
  oval(head,0xb76f54,s*w,-.018,.03,.023,.041,.014);
  oval(head,hair,s*w*.92,.093,-.018,.029,.102,.099);
  oval(head,white,s*.085,.015,.191,.052,.031,.022);
  oval(head,black,s*.082,.015,.211,.019,.026,.01);
  oval(head,white,s*.082+.005,.025,.221,.006,.006,.004);
  oval(head,blue?0x625754:0x292532,s*.092,.063,.192,.079,.019,.022,s*.205);
  oval(head,skin,s*.105,-.056,.155,.071,.045,.021);
 }
 oval(head,skin,0,-.021,.208,.035,.068,blue?.052:.04);
 oval(head,skin,0,-.062,.226,.046,.031,.034);
 oval(head,0x63352c,0,-.138,.209,.075,.009,.007);
 const limbs=[];
 for(const s of [-1,1]){
  const foot=group(root),glove=group(body),arm=group(body,s*width,.442,0);
  oval(arm,suit,0,0,0,.108,.111,.115);
  oval(foot,black,0,.06,.065,.111,.051,.202);
  oval(foot,0x252436,0,.102,.064,.105,.069,.179);
  oval(foot,team,0,.066,.078,.113,.019,.19);
  for(let i=0;i<3;i++)oval(foot,white,0,.168-i*.008,.08+i*.03,.059,.007,.009);
  oval(glove,team,0,.018,0,.132,.151,.138);
  oval(glove,team,-s*.094,-.018,.063,.067,.075,.079);
  oval(glove,black,0,-.104,-.049,.117,.062,.112);
  oval(glove,white,0,-.094,-.045,.118,.023,.114);
  oval(glove,white,s*.124,.041,.019,.009,.042,.049);
  limbs.push({s,foot,glove,arm,knee:oval(root,suit,0,0,0,.102,.107,.103),
   thigh:segment(root,suit,.128,.102),shin:segment(root,suit,.1,.081),
   elbow:oval(body,suit,0,0,0,.087,.087,.087),upper:segment(body,suit,.102,.085),lower:segment(body,suit,.086,.065)});
 }
 const sign=blue?1:-1;
 return function pose(time,attack,recoil,down,win,variation,shoes){
  const beat=time*4.2+(blue?0:2.7),bob=Math.sin(beat),step=Math.sin(beat*.46);
  const fall=smooth(down),rise=smooth(win);
  const punchSide=variation%2?1:-1;
  root.position.set(-sign*(.765+.052*step-.18*attack+.125*recoil+.12*fall),0,.065*Math.cos(beat*.5));
  root.rotation.y=sign*1.34;
  const hip=.845+.026*bob-.056*attack-.025*recoil;
  body.position.set(0,hip*(1-fall)+.19*fall,.036*step+.102*attack-.09*recoil+.05*fall);
  body.rotation.set(.145+.041*bob+.17*attack-.35*recoil-1.69*fall-.13*rise,
   -.13*sign+sign*.32*attack-punchSide*.25*attack,.052*step+.102*recoil,'YXZ');
  head.rotation.set(-.068-.32*recoil+.049*bob,-body.rotation.y*.68-.115*sign+.32*attack*sign,.07*step-.25*recoil);
  for(const {s,foot,glove,arm,knee,thigh,shin,elbow,upper,lower} of limbs){
   const lead=s===sign, swing=s===punchSide?attack:0;
   const ankle=V(s*.195,.134+.011*Math.max(0,s*bob),(lead?.29:-.32)+.035*step+.63*fall);
   foot.position.copy(ankle);foot.position.y-=.14;foot.rotation.y=s*.23;
   const pelvis=V(s*.119,body.position.y-.028,body.position.z);
   knee.position.lerpVectors(pelvis,ankle,.53);
   knee.position.z+=.14+.047*attack+.053*(lead?1:0);
   knee.position.y+=.12*fall;
   thigh(pelvis,knee.position);shin(knee.position,ankle);
   const fist=glove.position;
   fist.set(s*(.225-.127*swing+.19*rise),.517+.031*lead+.027*bob+.147*swing+.46*rise-.199*recoil,
    .364+.083*lead+.37*swing-.23*rise);
   fist.y+=(variation%3===2?.21:.124)*swing;
   fist.lerp(V(s*.49,.084,.041),fall);
   glove.rotation.set(.34+1.04*swing,0,-s*(.12+.42*rise));
   const shoulder=arm.position;
   elbow.position.lerpVectors(shoulder,fist,.49);
   elbow.position.y-=.283*(1-swing)*(1-rise);
   elbow.position.x+=s*(.091+((variation%3===1)?.125:0)*swing);
   elbow.position.z-=.096*(1-swing);
   elbow.position.lerp(V(s*.45,.325,.008),fall);
   upper(shoulder,elbow.position);lower(elbow.position,fist);
  }
  root.updateMatrixWorld(true);
  limbs.forEach(({foot},i)=>{
   foot.getWorldPosition(shoes[i].position);shoes[i].position.y=.017;
  });
  return root.position;
 };
}
