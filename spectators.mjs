import * as T from './vendor/three.module.min.js';

// Coordinates are in metres. Atlas positions refer to the second 1024px
// row of wardrobe.jpg. Bake each spectator's two poses once at load time.
const V=(...a)=>new T.Vector3(...a);
const xAxis=V(1,0,0),up=V(0,1,0),forward=V(0,0,1);
function fan(woman,standing,gesture,tint,active){
 const pos=[],index=[],uv=[],colors=[];
 const shirt=new T.Color(tint),white=new T.Color();
 const trousers=woman?new T.Color(standing?0x47385a:gesture==='clap'?0xe03a89:0xffffff):white;
 const hip=standing?.873:.494,lean=(standing?.045:.093)+.031*active;
 const shoulder=hip+.484;
 const chest=woman?.18:.202;
 const face=woman?1144:385;
 const neck=hip+.582;
 const tilt=.009*active;
 function section(origin,axis,across,rows,n=10,tone=white){
  const depth=across.clone().cross(axis).normalize();
  const side=axis.clone().cross(depth);
  for(let i=0;i<rows.length;i++){
   const [h,w,d,px,py,span,offset=0,backX=px,backY=py]=rows[i];
   const base=pos.length/3;
   for(let j=0;j<n;j++){
    const a=Math.PI*2*j/n,s=Math.sin(a),c=Math.cos(a);
    const v=origin.clone().addScaledVector(axis,h).addScaledVector(side,w*s).addScaledVector(depth,d*c+offset);
    pos.push(v.x,v.y,v.z);
    uv.push((c<-.01?backX+s*span*.32:px+s*span)/1536,(1024+(c<-.01?backY:py))/2048);
    colors.push(tone.r,tone.g,tone.b);
    if(!i)continue;
    const k=base+j,l=base+(j+1)%n;
    index.push(k-n,l-n,k,l-n,l,k);
   }
  }
 }
 function bone(a,b,rows,color=white,steps=8){
  const axis=b.clone().sub(a).normalize();
  section(a,axis,Math.abs(axis.x)>.93?forward:xAxis,rows.map(([t,w,x,y,r])=>[t*a.distanceTo(b),w,w,x,y,r]),steps,color);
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
 const skin=woman?[1145,171]:[384,142];
 bone(V(0,hip+.49,lean),V(0,neck+.07,lean+.024),[[0,.064,...skin,11],[.85,.062,...skin,11],[1,.05,...skin,10]]);
 if(!woman){
  section(V(0,hip+.48,lean-.059),up,xAxis,[[-.117,.01,.02,447,205,4],[0,.125,.114,438,185,16],[.065,.137,.096,445,179,11],[.079,.105,.056,433,166,8]],10,shirt);
 }
 const center=V(0,neck+.093+tilt,lean+.046);
 // Tapered chin and brow. Wrap hair around the back half of the skull.
 const head=woman?[[.0,.03,.05,158,14],[.038,.071,.086,142,27],[.094,.083,.101,112,36],[.15,.087,.102,86,37],[.202,.073,.084,66,26],[.223,.006,.01,60,1]]:
  [[0,.033,.061,133,16],[.045,.075,.083,112,33],[.1,.084,.099,82,40],[.147,.091,.103,58,39],[.19,.083,.095,37,34],[.226,.05,.066,25,19],[.237,0,0,20,1]];
 section(center,up,xAxis,head.map(([h,w,d,v,s])=>[h-.091,w,d,face,v,s,0,face,woman?70:45]),14);
 for(const sign of [-1,1]){
  if(woman){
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
   bone(a,b,[[.32,.057,1037,275,10],[.55,.053,1026,300,12],[1.09,.039,996,345,11]]);
   bone(b,c,[[-.1,.031,994,352,9],[.19,.047,973,378,9],[.95,.029,931,437,6],[1,.026,922,444,5]]);
  }else{
   bone(a,b,[[-.27,.019,278,221,5],[-.12,.069,280,233,13],[.19,.081,272,246,16],[.52,.072,253,269,15],[.86,.069,227,305,19],[1.12,.054,224,321,18]],shirt);
   bone(b,c,[[-.126,.047,221,329,15],[.1,.068,211,341,22],[.54,.064,181,391,15],[.82,.067,161,423,14],[.91,.045,160,433,11],[1,.037,155,451,9]],shirt);
  }
  const tip=c.clone().sub(b).normalize().multiplyScalar(.125).add(c);
  bone(c,tip,[[-.13,.021,...skin,7],[.32,.04,...skin,7],[.78,.033,...skin,7],[1,.012,...skin,5]]);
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
  [true,false,'clap',0xffc5ae],[false,false,'wave',0xe9d89f]
 ].map(args=>{
  const a=fan(...args,0),b=fan(...args,1);
  const geo=new T.BufferGeometry();
  for(const [key,values] of Object.entries({position:a.pos,cheer:b.pos,uv:a.uv,color:a.colors})){
   geo.setAttribute(key,new T.Float32BufferAttribute(values,key==='uv'?2:3));
  }
  geo.setIndex(a.index);geo.computeVertexNormals();
  return {geo,people:[],standing:args[1],gesture:args[2],detailed:true};
 });
}
