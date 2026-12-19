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
 const gifts=new Map(catalog.filter(g=>g.id!=null).map(g=>[String(g.id),g]));
 function validate(settings){
  const out={},used=new Set();
  for(const side of ['blue','red']){
   const attacks=settings[side+'AttackGifts'];
   if(!Array.isArray(attacks)||attacks.length>catalog.length||typeof settings[side+'HealGift']!=='string')throw Error('Invalid gift assignment');
   for(const id of [...attacks,settings[side+'HealGift']||'']){
    if(id==='')continue;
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
function giftSearch(raw,catalog){
 const q=raw.trim().toLowerCase().replace(/(\d),(?=\d{3}\b)/g,'$1')
 if(!q)return ()=>0
 if(q.startsWith('name:'))return g=>giftText(g.name).includes(giftText(q.slice(5)))?1:-1
 const id=q.match(/^(?:#|id\s*:?\s*)(\d+)$/)
 if(id)return g=>g.id===id[1]?1:-1
 const coinValue=t=>parseFloat(t)*(t.endsWith('k')?1000:1)
 const tier=catalog.some(g=>g.coins===Number(q))
 const named=!tier&&catalog.some(g=>g.name.toLowerCase()===q)
 const match=!named&&q.match(/(?:^|\s)(\d+(?:\.\d+)?k?)(?:\s*[-–]\s*(\d+(?:\.\d+)?k?))?(?:\s*(?:coins?|מטבעות))?(?=\s|$)/)
 const lo=match?coinValue(match[1]):null,hi=match?.[2]?coinValue(match[2]):lo
 if(!named&&/^\d+$/.test(q)&&!tier)return g=>g.id===q?1:-1
 const term=giftText(match?q.replace(match[0],' '):q)
 const compact=term.replaceAll(' ','')
 const words=term.split(' ')
 return g=>{
  if(match&&(g.coins==null||g.coins<lo||g.coins>hi))return -1
  if(!term)return match?0:-1
  const name=giftText(g.name),joined=name.replaceAll(' ','')
  if(joined===compact)return 4
  if(joined.startsWith(compact))return 3
  if(joined.includes(compact))return 2
  if(words.every(word=>name.includes(word)))return 1
  return -1
 }
}

export function searchCatalog(catalog,query,filter,order,route){
 const rank=giftSearch(query,catalog),results=[]
 for(const g of catalog){
  if(filter==='local'&&!g.image.startsWith('assets/'))continue
  if(filter==='free'&&(!g.id||route(g.id)))continue
  if(filter==='used'&&!route(g.id))continue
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
