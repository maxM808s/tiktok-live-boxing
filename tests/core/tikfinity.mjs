import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createTikFinityAdapter} from '../../web/js/tikfinity.mjs';
import {createGiftRules,giftDefaults,giftEffect,searchCatalog} from '../../web/js/gift-rules.mjs';
const catalog=JSON.parse(await readFile(new URL('../../web/data/catalog.json',import.meta.url),'utf8'));
assert.equal(catalog.length,2576);
for(const gift of catalog){assert(Number.isSafeInteger(gift.coins)&&gift.coins>0);if(gift.image.startsWith('assets/'))await readFile(new URL('../../web/'+gift.image,import.meta.url));
else assert.match(gift.image,/^https:\/\/maxm808s\.github\.io\/tiktok-live-battle\/assets\/gifts\/\d+\.webp$/);}
const rules=createGiftRules(catalog),settings={...giftDefaults(),blueHealGift:'6064'};
assert.deepEqual(rules.validate(settings),settings);
assert.equal(rules.gifts.size,2384);
assert.equal(rules.gifts.has('null'),false);
const events=createTikFinityAdapter();
for(const gift of rules.gifts.values()){
 const [event]=events.receive({event:'gift',data:{giftId:Number(gift.id),giftType:0,msgId:'single-'+gift.id}});
 assert.deepEqual(event,{giftId:gift.id,count:1});
 for(const side of ['blue','red']){
  const empty={...giftDefaults(),blueAttackGifts:[],redAttackGifts:[]};
  for(const type of ['gift','heal']){
   const assigned=rules.validate(type==='gift'?{...empty,[side+'AttackGifts']:[gift.id]}:{...empty,[side+'HealGift']:gift.id});
   const result=rules.resolve(event.giftId,event.count,assigned);
   assert.deepEqual([result.type,result.side,result.power],[type,side,gift.coins]);
  }
 }
}
for(const patch of [{id:'bad'},{id:''},{id:1},{coins:-5},{image:'assets/gifts/../index.html'},
                    {image:'https://example.org/1.webp'},{image:'https://maxm808s.github.io/other/1.webp'}]){
 assert.throws(()=>createGiftRules([{...catalog[0],...patch}]));
}
assert.throws(()=>createGiftRules([catalog[0],catalog[0]]));
for(const id of [null,'','null',1])assert.throws(()=>rules.validate({...settings,redAttackGifts:[id]}));
for(const price of new Set(catalog.map(g=>g.coins))){
 assert.deepEqual(searchCatalog(catalog,String(price),'all','default'),catalog.filter(g=>g.coins===price));
}
const route=id=>['5655','5269','6064'].includes(id);
for(const [filter,count] of Object.entries({all:2576,ready:2384,preview:192,online:2422,local:154,free:2381,used:3})){
 assert.equal(searchCatalog(catalog,'',filter,'default',route).length,count);
}
assert.equal(searchCatalog(catalog,'500','ready','default').length,127);
assert.equal(searchCatalog(catalog,'500','preview','default').length,6);
assert.equal(searchCatalog(catalog,'id:1487248','online','default')[0].name,'Punk Mohawk');
assert.equal(searchCatalog(catalog,'live fest 26','all','default')[0].id,'1444192');
assert.equal(searchCatalog(catalog,'name:2025','all','default')[0].name,'2025');
assert.equal(searchCatalog(catalog,'rose 1','ready','default')[0].id,'5655');
for(const [order,compare] of [['name',(a,b)=>a.name.localeCompare(b.name)],['high',(a,b)=>b.coins-a.coins]]){
 assert.deepEqual(searchCatalog(catalog,'','all',order),[...catalog].sort(compare));
}
for(const [query,lo,hi] of [['500',500,500],['1k',1000,1000],['500-1k',500,1000],['500 coins — 1,000 coins',500,1000],['500 מטבעות',500,500]]){
 const results=searchCatalog(catalog,query,'all','low');
 assert.deepEqual(results,catalog.filter(g=>g.coins>=lo&&g.coins<=hi).sort((a,b)=>a.coins-b.coins));
}
assert.equal(searchCatalog(catalog,'moneygun','all','default')[0].id,'7168');
assert.equal(searchCatalog(catalog,'#5655','all','default')[0].name,'Rose');
assert.equal(rules.resolve('5655',1,settings).power,1,'one coin deals one damage');
assert.equal(rules.resolve('5655',20,settings).power,20,'combo multiplies coin value');
assert.equal(rules.resolve('6064',7,settings).type,'heal');
assert.equal(rules.resolve('6064',7,settings).power,7,'healing equals coin value × count');
const expensive=catalog.find(g=>g.coins>100);settings.redAttackGifts.push(expensive.id);
assert.equal(rules.resolve(expensive.id,2,settings).power,expensive.coins*2,'no old 12 damage or 100 coin cap');
assert.equal(rules.resolve('999999999',1,settings),null);
assert.equal(giftEffect(5000,1,1000,0),5000,'no limit keeps 1 coin = 1 HP');
assert.equal(giftEffect(5000,1,1000,25),250,'a single gift is capped at the chosen share of health');
assert.equal(giftEffect(5000,3,1000,25),750,'the cap applies per gift, so streaks add up');
assert.equal(giftEffect(10,4,1000,25),40,'gifts below the cap are unchanged');
assert.equal(giftEffect(5,1,3,10),1,'the cap never drops below 1 HP');
assert.equal(rules.resolve(catalog.find(g=>!['5655','5269','6064',expensive.id].includes(g.id)).id,1,settings),null);
assert.throws(()=>rules.validate({...settings,redHealGift:'5655'}),'one gift cannot affect both sides');
for(const n of [0,-1,1.5,NaN,100001])assert.throws(()=>rules.resolve('5655',n,settings));
const adapter=createTikFinityAdapter();
for(const giftType of [[],false,'',{},'1.2',-1,Number.MAX_SAFE_INTEGER+1]){
 assert.throws(()=>adapter.receive({event:'gift',data:{giftType,giftId:'5655',msgId:'malformed'}}));
}
assert.deepEqual(adapter.receive({event:'gift',data:{gift:{gift_id:'1487248',gift_type:'1',repeat_end:1},repeatCount:2,common:{msgId:'nested'}}}),[{giftId:'1487248',count:2}]);
for(const event of ['chat','like','vote','punch','special','follow'])assert.deepEqual(adapter.receive({event,data:{comment:'1',likeCount:1000,userId:'viewer'}}),[],'only gifts affect the game');
const gift=extra=>({event:'gift',data:{giftId:5655,giftType:1,repeatCount:4,userId:'u',groupId:'combo1',msgId:'g1',...extra}});
assert.deepEqual(adapter.receive(gift({repeatEnd:false})),[]);
assert.deepEqual(adapter.receive(gift({repeatEnd:true})),[{giftId:'5655',count:4}]);
assert.deepEqual(adapter.receive(gift({repeatEnd:true,msgId:'g2'})),[],'completed combo counted once');
for(const msgId of ['single1','single2'])assert.deepEqual(adapter.receive(gift({giftType:0,groupId:'0',msgId,repeatCount:1})),[{giftId:'5655',count:1}]);
for(const invalid of [null,[],{}, {event:'gift',data:null},gift({msgId:'',groupId:'',repeatEnd:true}),gift({repeatEnd:true,repeatCount:-1}),gift({giftType:undefined})])assert.throws(()=>adapter.receive(invalid));
console.log('PASS: 2576 catalog entries, exclusive assignments, exact coin damage/healing, gift-only events, combo completion and replay prevention.');
