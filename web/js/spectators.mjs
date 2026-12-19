import * as T from '../vendor/three.module.min.js';

// Coordinates are in metres. Atlas positions refer to the second 1024px
// row of wardrobe.jpg or the 480 × 270 supporter portrait grid. Bake each spectator's two poses once at load time.
const V=(...a)=>new T.Vector3(...a);
// Rows: [height, width, depth, u, v, span, offset, backU, backV]. Shape values follow a
// Catmull-Rom curve through the rows; texture coordinates are interpolated linearly.
function smoothRows(rows){
 if(rows.length<3)return rows;
 const full=rows.map(([h,w,d,px,py,span,offset=0,backX=px,backY=py])=>[h,w,d,px,py,span,offset,backX,backY]);
 const curve=(a,b,c,d,t=.5)=>.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t*t*t);
 const out=[];
 for(let i=0;i<full.length-1;i++){
  const p0=full[Math.max(0,i-1)],p1=full[i],p2=full[i+1],p3=full[Math.min(full.length-1,i+2)];
  out.push(p1);
  const mid=p1.map((value,k)=>[0,1,2,6].includes(k)?curve(p0[k],value,p2[k],p3[k]):(value+p2[k])/2);
  // Keep the mid ring between its neighbours and never inside-out.
  mid[0]=Math.min(Math.max(mid[0],Math.min(p1[0],p2[0])),Math.max(p1[0],p2[0]));
  mid[1]=Math.max(0,mid[1]);mid[2]=Math.max(0,mid[2]);
  out.push(mid);
 }
 out.push(full[full.length-1]);
 return out;
}
const xAxis=V(1,0,0),up=V(0,1,0),forward=V(0,0,1);
function fan(woman,standing,gesture,tint,active,look){
 const pos=[],index=[],uv=[],colors=[];
 const shirt=new T.Color(tint),white=new T.Color();
 const trousers=woman?new T.Color(standing?0x47385a:gesture==='clap'?0xe03a89:0xffffff):white;
 const hip=standing?.873:.494,lean=(standing?.045:.093)+.031*active;
 const shoulder=hip+.484;
 const chest=woman?.18:.202;
 const face=woman?1144:385;
 const neck=hip+.561;
 const tilt=.009*active;
 function section(origin,axis,across,rawRows,rawN=10,tone=white,portrait=false){
  // Smoother silhouettes: more segments around each ring (fingers keep theirs) and an
  // extra Catmull-Rom ring between each pair. Shapes, colours and UVs follow the same rows.
  const n=rawN>=8?Math.round(rawN*1.5):rawN;
  const rows=smoothRows(rawRows);
  const depth=across.clone().cross(axis).normalize();
  const side=axis.clone().cross(depth);
  for(let i=0;i<rows.length;i++){
   const [h,w,d,px,py,span,offset=0,backX=px,backY=py]=rows[i];
   const base=pos.length/3;
   for(let j=0;j<n;j++){
    const a=Math.PI*2*j/n,s=Math.sin(a),c=Math.cos(a);
    const v=origin.clone().addScaledVector(axis,h).addScaledVector(side,w*s).addScaledVector(depth,d*c+offset);
    pos.push(v.x,v.y,v.z);
    const u=c<-.01?backX+s*span*.32:px+s*span;
    const y=c<-.01?backY:py;
    uv.push(portrait?u/480:u/1536,(portrait?1024+y*3.2:y)/1888);
    colors.push(tone.r,tone.g,tone.b);
    if(!i)continue;
    const k=base+j,l=base+(j+1)%n;
    index.push(k-n,l-n,k,l-n,l,k);
   }
  }
 }
 function bone(a,b,rows,color=white,steps=8,portrait=false){
  const axis=b.clone().sub(a).normalize();
  section(a,axis,Math.abs(axis.x)>.93?forward:xAxis,rows.map(([t,w,x,y,r])=>[t*a.distanceTo(b),w,w,x,y,r]),steps,color,portrait);
 }
 const body=V(0,hip,0);
 const shirtRows=woman?
  [[-.01,.151,.12,1145,413,68],[.08,.143,.106,1145,391,66],[.17,.128,.102,1145,349,60],
   [.24,.141,.114,1145,312,64],[.32,.163,.135,1145,281,70],[.4,.172,.124,1145,243,74],
   [.472,.184,.099,1145,219,72],[.495,.142,.09,1145,211,62],[.532,.071,.075,1145,195,31]]:
  [[-.062,.178,.126,385,488,91],[-.043,.194,.137,385,480,96],[.009,.202,.136,385,458,99],
   [.128,.186,.137,385,390,91],[.236,.18,.129,385,317,85],[.346,.193,.141,385,260,80],
   [.459,.212,.124,385,208,91],[.494,.186,.102,385,191,83],[.54,.09,.086,385,170,38]];
 section(body,up,xAxis,shirtRows.map(([h,w,d,u,v,s])=>[h,w,d,u,v,s,h*lean*2,face+49,270]),14,shirt);
 // Match exposed skin to the cheek of the same portrait.
 const cheek=[[100,99],[202,127],[315,96],[424,133]][look];
 const skin=cheek||(woman?[1145,171]:[384,142]);
 function skinBone(a,b,rows,steps=8){
  bone(a,b,rows.map(([t,w])=>[t,w,...skin,cheek?2:6]),white,steps,!!cheek);
 }
 skinBone(V(0,hip+.49,lean),V(0,neck+.07,lean+.024),[[0,.067],[.65,.053],[1,.05]]);
 if(!woman){
  section(V(0,hip+.48,lean-.059),up,xAxis,[[-.117,.01,.02,447,205,4],[0,.125,.114,438,185,16],[.065,.137,.096,445,179,11],[.079,.105,.056,433,166,8]],10,shirt);
 }
 const center=V(0,neck+.093+tilt,lean+.046);
 // Tapered chin and brow. Wrap hair around the back half of the skull.
 if(look!==undefined){
  // Chin, jaw, mouth, eyes, brow, hairline and crown for each portrait.
  const [x,ys,hair,scale]=[
   [81,[137,125,114,91,80,69,55,50],58,1.04],
   [185,[162,150,138,119,109,96,87,84],88,.97],
   [298,[131,120,108,87,76,62,51,46],53,1],
   [407,[165,157,145,123,112,97,88,84],88,.95]
  ][look];
  const profile=[[0,.031,.049,9],[.024,.061,.074,18],[.052,.076,.093,23],
   [.105,.087,.102,26],[.134,.09,.104,26],[.177,.088,.099,23],
   [.215,.063,.075,13],[.236,0,0,0]];
  section(center,up,xAxis,profile.map(([y,w,d,span],i)=>
   [y-.091,w*scale,d,x,ys[i],span,i<3?.019:0,x,hair]),18,white,true);
  if(look===0){
   // Baseball cap bill.
   section(V(0,center.y+.075,center.z+.088),up,xAxis,
    [[-.005,.097,.083,x,62,17],[.002,.099,.084,x,59,17],[.008,0,0,x,58,1]],14,white,true);
  }
  if(look===3){
   section(V(0,center.y,center.z-.105),up,xAxis,
    [[-.225,.015,.016,x,88,3,-.047],[-.14,.036,.042,x,89,8,-.059],
     [.026,.045,.044,x,91,9,-.031],[.088,.033,.032,x,90,7],[.102,0,0,x,87,1]],10,white,true);
  }
 }else{
  const head=woman?[[.0,.03,.05,158,14],[.038,.071,.086,142,27],[.094,.083,.101,112,36],[.15,.087,.102,86,37],[.202,.073,.084,66,26],[.223,.006,.01,60,1]]:
  [[0,.033,.061,133,16],[.045,.075,.083,112,33],[.1,.084,.099,82,40],[.147,.091,.103,58,39],[.19,.083,.095,37,34],[.226,.05,.066,25,19],[.237,0,0,20,1]];
  section(center,up,xAxis,head.map(([h,w,d,v,s])=>[h-.091,w,d,face,v,s,0,face,woman?70:45]),14);
 }
 for(const sign of [-1,1]){
  if(look===1){
   for(let i=0;i<3;i++){
    const base=V(sign*(.082-.013*i),center.y+.072,center.z-.047*i);
    section(base,up,xAxis,[[-.252,.012,.013,185,90,4,.068-.07*i],
     [-.159,.018,.018,185,88,5,.021-.051*i],[-.043,.019,.021,185,87,6],
     [.036,.016,.018,185,90,3],[.043,0,0,185,90,0]],7,white,true);
   }
  }else if(look!==undefined){
   section(V(.084*sign,center.y,center.z),up,xAxis,
    [[-.026,0,0,...skin,2],[0,.014,.018,...skin,6],[.023,.01,.014,...skin,5],[.028,0,0,...skin,1]],7,white,true);
  }else if(woman){
   const bun=V(.119*sign,center.y+.115,center.z-.052);
   const bx=face+sign*66;
   section(bun,up,xAxis,[[-.081,.008,.006,bx,74,4],[-.049,.06,.065,bx,63,23],[.002,.082,.081,bx,48,28],[.048,.068,.071,bx,33,18],[.078,.02,.02,bx,29,9]],9);
   const ear=V(.087*sign,center.y,center.z);
   const ex=face+sign*51;
   section(ear,up,xAxis,[[-.043,.01,.015,ex,132,2],[-.025,.021,.041,ex,118,5],[.022,.021,.041,ex,107,4],[.046,.009,.016,ex,98,3]],8);
  }
  const a=V(sign*chest,shoulder-.023,lean);
  let b,c;
  if(gesture==='clap'){
   b=V(sign*(.246-.065*active),shoulder-.215,lean+.179);
   c=V(sign*(.172-.136*active),shoulder+.002,lean+.36);
  }else if(gesture==='wave'&&(sign>0||standing)){
   b=V(sign*(.369-.05*active),shoulder+.16+.047*active,lean+.083);
   c=V(sign*(.309+.139*active),shoulder+.447+.014*active,lean+.137);
  }else{
   b=V(sign*.218,shoulder-.286,lean+.045);
   c=V(sign*.146,hip+.089+tilt,lean+.268);
  }
  if(woman){
   bone(a,b,[[-.22,.015,1058,231,2],[0,.071,1057,238,10],[.38,.063,1050,246,9],[.41,.062,1046,252,10]],shirt);
   if(cheek){
    skinBone(a,b,[[.32,.057],[.55,.053],[.95,.042],[1.12,.03]]);
    skinBone(b,c,[[-.12,.028],[.19,.047],[.95,.029],[1,.026]]);
   }else{
   bone(a,b,[[.32,.057,1037,275,10],[.55,.053,1026,300,12],[1.09,.039,996,345,11]]);
   bone(b,c,[[-.1,.031,994,352,9],[.19,.047,973,378,9],[.95,.029,931,437,6],[1,.026,922,444,5]]);
   }
  }else{
   bone(a,b,[[-.27,.019,278,221,5],[-.12,.069,280,233,13],[.19,.081,272,246,16],[.52,.072,253,269,15],[.86,.069,227,305,19],[1.12,.054,224,321,18]],shirt);
   bone(b,c,[[-.126,.047,221,329,15],[.1,.068,211,341,22],[.54,.064,181,391,15],[.82,.067,161,423,14],[.91,.045,160,433,11],[1,.037,155,451,9]],shirt);
  }
  // Broad palm with a projecting thumb and a relaxed group of fingers.
  const reach=c.clone().sub(b).normalize();
  const waving=gesture==='wave'&&c.y>shoulder;
  const across=reach.clone().cross(waving?forward:xAxis).normalize();
  if(waving)across.multiplyScalar(-sign);
  const tip=c.clone().addScaledVector(reach,.143);
  skinBone(c,tip,[[-.08,.019],[.16,.031],[.43,.038],[.58,.03],[.63,.013]]);
  const thumb=c.clone().addScaledVector(reach,.085).addScaledVector(across,.046);
  skinBone(c.clone().lerp(tip,.17),thumb,[[0,.013],[.44,.019],[.92,.012],[1,0]],6);
  for(let finger=0;finger<4;finger++){
   const base=c.clone().lerp(tip,.48).addScaledVector(across,(1.5-finger)*.016);
   const end=base.clone().addScaledVector(reach,[.069,.076,.068,.055][finger]);
   if(waving)end.addScaledVector(across,(1.5-finger)*.013);
   else end.x-=sign*.011;
   skinBone(base,end,[[0,.012],[.84,.009],[1,0]],5);
  }
  const thigh=V(sign*.092,hip,0);
  const knee=V(sign*.129,hip-(standing?.386:.015),standing?.049:.392);
  const ankle=V(sign*.16,.085,standing?.012:.386+.047*sign);
  const pants=woman?1085:319;
  bone(thigh,knee,[[-.205,.067,pants,512,18],[.014,.105,pants,546,29],[.471,.101,pants,623,28],[.97,.079,pants,697,24],[1.14,.05,pants,708,20]],trousers);
  bone(knee,ankle,[[-.16,.035,pants,704,13],[0,.085,pants,723,25],[.27,.085,pants,769,22],[.67,.07,pants,808,21],[.9,.073,pants,850,22],[1.04,.052,pants,869,17]],trousers);
  const shoe=woman?1075:285;
  section(ankle,up,xAxis,[[-.08,.063,.144,shoe,978,22,.054],[-.055,.066,.145,shoe,966,25,.054],[-.021,.062,.128,shoe,940,21,.05],[.046,.055,.064,shoe,911,21],[.058,0,0,shoe,906,0]]);
 }
 return {pos,index,uv,colors};
}

export function spectators(){
 return [
  [false,true,'clap',0xffffff],[true,false,'rest',0xffffff],
  [false,false,'clap',0xf13649],[true,true,'wave',0x86b9ff],
  [false,true,'wave',0x4586f4],[false,false,'rest',0x505366],
  [true,false,'clap',0xffc5ae],[false,false,'wave',0xe9d89f],
  [false,false,'clap',0xb6d3ff,0],[true,true,'clap',0xfa4b54,1],
  [false,true,'wave',0xffad41,2],[true,false,'wave',0x39334b,3],
  [false,true,'clap',0x4366bb,0],[true,false,'rest',0xffc752,1],
  [false,false,'rest',0xb2a9d9,2],[true,true,'clap',0x7df8fc,3]
 ].map(([woman,standing,gesture,tint,look])=>{
  const pose=active=>fan(woman,standing,gesture,tint,active,look);
  const a=pose(0),b=pose(1);
  const geo=new T.BufferGeometry();
  for(const [key,values] of Object.entries({position:a.pos,cheer:b.pos,uv:a.uv,color:a.colors})){
   geo.setAttribute(key,new T.Float32BufferAttribute(values,key==='uv'?2:3));
  }
  geo.setIndex(a.index);geo.computeVertexNormals();
  return {geo,people:[],standing,gesture,detailed:true};
 });
}
