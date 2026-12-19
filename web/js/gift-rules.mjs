// Gift metadata and shared artwork from maxM808s/tiktok-live-battle/catalog.json.
export const MAX_HP=100000;
// Optional per-gift cap, as a percentage of maximum health. 0 means no cap.
export const HIT_LIMITS=[0,10,25,50];
// Health change for `count` gifts. The cap applies to each single gift, so streaks still add up.
export function giftEffect(coins,count,maxHp,hitLimit){
 const perGift=hitLimit?Math.min(coins,Math.max(1,Math.floor(maxHp*hitLimit/100))):coins;
 return perGift*count;
}
export const giftDefaults=()=>({blueAttackGifts:['5655'],redAttackGifts:['5269'],blueHealGift:'',redHealGift:''});
export function createGiftRules(catalog){
 const gifts=new Map();
 const icon=/^(?:https:\/\/maxm808s\.github\.io\/tiktok-live-battle\/)?assets\/gifts\/[0-9]+\.webp$/;
 for(const g of catalog){
  if(typeof g.image!=='string'||!icon.test(g.image)||typeof g.name!=='string'||!g.name.trim()||g.name.length>120||
     !Number.isSafeInteger(g.coins)||g.coins<1||!Number.isSafeInteger(g.coins*100000))throw Error('Invalid gift metadata');
  if(g.id===null)continue;
  if(typeof g.id!=='string'||!/^[1-9]\d{0,19}$/.test(g.id)||gifts.has(g.id))throw Error('Invalid or duplicate gift ID');
  gifts.set(g.id,g);
 }
 function validate(settings){
  const out={},used=new Set();
  for(const side of ['blue','red']){
   const attacks=settings[side+'AttackGifts'];
   if(!Array.isArray(attacks)||attacks.length>gifts.size||typeof settings[side+'HealGift']!=='string')throw Error('Invalid gift assignment');
   const heal=settings[side+'HealGift'];
   for(const id of heal?[...attacks,heal]:attacks){
    if(typeof id!=='string'||!gifts.has(id)||used.has(id))throw Error('Each gift can have only one assignment');
    used.add(id);
   }
   out[side+'AttackGifts']=[...attacks];out[side+'HealGift']=settings[side+'HealGift']||'';
  }
  return out;
 }
 return {gifts,validate,
  resolve(giftId,count,settings){
   const gift=gifts.get(String(giftId));
   if(!gift)return null;
   if(!Number.isSafeInteger(count)||count<1||count>100000)throw Error('Invalid gift repeat count');
   const power=gift.coins*count;
   if(!Number.isSafeInteger(power)||power<1)throw Error('Invalid gift coin value');
   for(const side of ['blue','red']){
    if(settings[side+'HealGift']===String(giftId))return {side,type:'heal',power,giftId:String(giftId),count,name:gift.name,coins:gift.coins};
    if(settings[side+'AttackGifts'].includes(String(giftId)))return {side,type:'gift',power,giftId:String(giftId),count,name:gift.name,coins:gift.coins};
   }
   return null;
  }
 };
}

function giftText(value){
 return value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
}
const names=new WeakMap();
function searchName(g){
 if(!names.has(g)){
  const name=giftText(g.name);
  names.set(g,{name,joined:name.replaceAll(' ','')});
 }
 return names.get(g);
}
function giftSearch(raw,catalog){
 const q=raw.trim().toLowerCase().replace(/(\d),(?=\d{3}\b)/g,'$1')
 if(!q)return ()=>0
 if(q.startsWith('name:')){
  const term=giftText(q.slice(5));
  return g=>term&&searchName(g).name.includes(term)?1:-1
 }
 const id=q.match(/^(?:#|id\s*:?\s*)(\d+)$/)
 if(id)return g=>g.id===id[1]?1:-1
 // A bare number is an exact price. Keep bare ID lookup when no such tier exists.
 if(/^\d+$/.test(q)){
  const coins=Number(q);
  if(catalog.some(g=>g.coins===coins))return g=>g.coins===coins?1:-1
  return g=>g.id===q?1:-1
 }
 const coinValue=t=>t.endsWith('k')?Math.round(parseFloat(t)*1000):Number(t)
 const match=q.match(/(?:^|\s)(\d+(?:\.\d{1,3}k|k)?)(?:\s*(?:coins?|מטבעות))?(?:\s*[-–—]\s*(\d+(?:\.\d{1,3}k|k)?)(?:\s*(?:coins?|מטבעות))?)?(?=\s|$)/)
 const lo=match?coinValue(match[1]):null,hi=match?.[2]?coinValue(match[2]):lo
 const term=giftText(match?q.replace(match[0],' '):q)
 // A complete name such as "LIVE FEST 26" includes a number that is not its price.
 if(match&&term&&catalog.some(g=>g.name.toLowerCase()===q))return g=>g.name.toLowerCase()===q?4:-1
 const compact=term.replaceAll(' ','')
 const words=term.split(' ')
 return g=>{
  if(match&&(g.coins==null||g.coins<lo||g.coins>hi))return -1
  if(!term)return match?0:-1
  const {name,joined}=searchName(g)
  if(joined===compact)return 4
  if(joined.startsWith(compact))return 3
  if(joined.includes(compact))return 2
  if(words.every(word=>name.includes(word)))return 1
  return -1
 }
}

export function searchCatalog(catalog,query,filter,order,route=()=>null){
 const rank=giftSearch(query,catalog),results=[]
 for(const g of catalog){
  if(filter==='ready'&&!g.id)continue
  if(filter==='preview'&&g.id)continue
  if(filter==='online'&&g.image.startsWith('assets/'))continue
  if(filter==='local'&&!g.image.startsWith('assets/'))continue
  if(filter==='free'&&(!g.id||route(g.id)))continue
  if(filter==='used'&&(!g.id||!route(g.id)))continue
  const score=rank(g)
  if(score>=0)results.push({gift:g,score})
 }
 return results.sort((a,b)=>{
  if(order==='name')return a.gift.name.localeCompare(b.gift.name)
  if(order==='low')return a.gift.coins-b.gift.coins
  if(order==='high')return b.gift.coins-a.gift.coins
  return b.score-a.score
 }).map(r=>r.gift)
}
