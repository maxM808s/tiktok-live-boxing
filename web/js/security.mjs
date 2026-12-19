import {MATCH_MODES,winsNeeded} from "./match.mjs";
import {MAX_HP,HIT_LIMITS} from "./gift-rules.mjs";
// Validation at every browser input boundary: storage, tab messages and HTTP relay.
export const MAX_STATE_BYTES=32768;
const validText=v=>typeof v==='string'&&!/[\uD800-\uDFFF]/u.test(v);
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
export function safePortraitURL(value){
 if(value==='')return true;
 if(!validText(value)||value.length>2048||/[\u0000-\u0020]/.test(value))return false;
 try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password}catch{return false}
}
export function safeSocketURL(value,{localOnly=false}={}){
 if(!validText(value)||value.length>2048||/[\u0000-\u0020]/.test(value))return false;
 try{const url=new URL(value),local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);return ['ws:','wss:'].includes(url.protocol)&&!url.username&&!url.password&&(!localOnly||local)&&(url.protocol==='wss:'||local)}catch{return false}
}
export function createStateValidator(defaults,giftRules){
 return function normalize(value,now=Date.now()){
  if(!record(value))throw Error('Invalid state');
  const encoded=JSON.stringify(value);if(new TextEncoder().encode(encoded).length>MAX_STATE_BYTES)throw Error('State too large');
  const out={};for(const key of Object.keys(defaults))out[key]=value[key]??defaults[key];
  if(!['en','he'].includes(out.language)||!['ready','running','intermission','paused','finished'].includes(out.phase)||![null,'blue','red','draw'].includes(out.winner))throw Error('Invalid match flags');
  if('preset' in out&&!['bibi','football','custom'].includes(out.preset))throw Error('Invalid preset');
  const maximum=out.maxHp??100;
  if(!integer(maximum,1,MAX_HP))throw Error('Invalid maximum health');
  if(!HIT_LIMITS.includes(out.hitLimit??0))throw Error('Invalid damage limit');
  if('streamFormat' in out&&!['portrait','landscape'].includes(out.streamFormat))throw Error('Invalid stream format');
  if('arenaView' in out&&!['2d','3d','ringside','high','overhead'].includes(out.arenaView))throw Error('Invalid arena view');
  if(!['bottom','aboveNames'].includes(out.giftInfoPosition))throw Error('Invalid gift information position');
  if((['ready','running'].includes(out.phase)&&out.winner!==null)||(['finished','intermission'].includes(out.phase)&&out.winner===null))throw Error('Invalid winner');
  if(!MATCH_MODES.includes(out.mode)||!integer(out.round,1,Number.MAX_SAFE_INTEGER)||!integer(out.blueScore,0,Number.MAX_SAFE_INTEGER)||!integer(out.redScore,0,Number.MAX_SAFE_INTEGER)||!integer(out.remainingMs,0,300000)||!integer(out.nextRoundAt,0,now+60000)||![null,'blue','red'].includes(out.seriesWinner))throw Error('Invalid match mode state');
  if(out.blueScore+out.redScore>out.round-(out.winner?0:1))throw Error('Invalid round score');
  if(out.phase==='intermission'?(out.mode==='single'||!out.nextRoundAt||out.endsAt!==0):out.nextRoundAt!==0)throw Error('Invalid round transition');
  if(out.seriesWinner!==null&&(out.phase!=='finished'||out.seriesWinner!==out.winner||out[out.seriesWinner+'Score']<winsNeeded(out.mode)))throw Error('Invalid series winner');
  if(out.phase==='intermission'&&(out.blueScore>=winsNeeded(out.mode)||out.redScore>=winsNeeded(out.mode)))throw Error('Series already finished');
  for(const side of ['blue','red']){
   if(!validText(out[side+'Name'])||out[side+'Name'].length>26||!safePortraitURL(out[side+'Image']))throw Error('Invalid fighter');
   if(!integer(out[side+'Hp'],0,maximum)||!integer(out[side+'Coins'],0,Number.MAX_SAFE_INTEGER)||out[side+'Votes']!==0)throw Error('Invalid fighter numbers');
  }
  if(!integer(out.duration,15,300)||!integer(out.remaining,0,300)||!integer(out.revision,0,now+60000)||!integer(out.startedAt,0,now+60000)||!integer(out.endsAt,0,now+360000))throw Error('Invalid match numbers');
  if(out.mode==='untimed'&&out.endsAt)throw Error('Unexpected deadline');
  if(out.phase==='running'&&(!out.startedAt||(out.mode!=='untimed'&&!out.endsAt)))throw Error('Invalid round timing');
  Object.assign(out,giftRules.validate(out));
  function validateAction(a){
   if(!record(a)||!['blue','red'].includes(a.side)||!['gift','heal'].includes(a.type)||!integer(a.power,1,Number.MAX_SAFE_INTEGER)||!integer(a.amount,0,maximum)||!integer(a.at,0,now+60000)||!validText(a.id)||!a.id||a.id.length>200||!validText(a.name)||a.name.length>120||typeof a.giftId!=='string'||!giftRules.gifts.has(a.giftId))throw Error('Invalid action');
   return Object.fromEntries(['side','type','power','amount','giftId','name','at','id'].map(key=>[key,a[key]]));
  }
  if(out.action!==null){
   out.action=validateAction(out.action);
   if(value.previousActions!==undefined){
    if(!Array.isArray(value.previousActions)||value.previousActions.length>5)throw Error('Invalid gift history');
    out.previousActions=value.previousActions.map(validateAction);
   }
  }
  return out;
 };
}
