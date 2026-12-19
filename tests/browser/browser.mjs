import {waitForState} from './wait-state.mjs';
// Dependency-free Chromium CDP smoke tests. Start the server and Chromium as in README.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
const base=process.env.BOXING_URL||'http://127.0.0.1:8766';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function page(path){
 const target=await (await fetch('http://127.0.0.1:9222/json/new?'+encodeURIComponent(base+path),{method:'PUT'})).json();
 const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
 let seq=0;const pending=new Map(),errors=[];
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){pending.get(m.id)?.(m);pending.delete(m.id)}if(m.method==='Page.javascriptDialogOpening')ws.send(JSON.stringify({id:++seq,method:'Page.handleJavaScriptDialog',params:{accept:false}}));if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails)};
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,m=>m.error?reject(m.error):resolve(m.result));ws.send(JSON.stringify({id,method,params}))});
 await call('Runtime.enable');await call('Page.enable');
 const evalJS=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value};
 await delay(800);return {call,evalJS,errors,ws};
}
for(const target of await(await fetch('http://127.0.0.1:9222/json')).json())if(target.url.startsWith(base))await fetch('http://127.0.0.1:9222/json/close/'+target.id);
// Minimal WebSocket fixture; all payloads below are synthetic, never real provider events.
let bridgeSocket;const bridgeSockets=new Set();
const bridge=createServer();
bridge.on('upgrade',(req,socket)=>{const accept=createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');bridgeSocket=socket;bridgeSockets.add(socket);socket.on('close',()=>bridgeSockets.delete(socket));socket.on('data',data=>{if((data[0]&15)===8)socket.end(Buffer.from([0x88,0]))});socket.on('error',()=>{});});
await new Promise(r=>bridge.listen(0,'127.0.0.1',r));
const send=event=>{const text=typeof event==='string'?event:JSON.stringify(event);const data=Buffer.from(text);assert(data.length<65536);const header=data.length<126?Buffer.from([0x81,data.length]):Buffer.from([0x81,126,data.length>>8,data.length&255]);bridgeSocket.write(Buffer.concat([header,data]));};
const p=await page('/index.html'),e=p.evalJS;
const catalog=await e('fetch("./data/catalog.json").then(r=>r.json())');
const five=catalog.find(g=>g.coins===5).id,ten=catalog.find(g=>g.coins===10).id;
await e('localStorage.clear();location.reload()');await delay(700);
assert.equal(await e('document.querySelector("#start").disabled'),false);
assert.equal(await e('document.querySelectorAll("[data-hit],[data-special],[data-vote]").length'),0,'no non-gift gameplay buttons');
// Reproduce an overlay broadcasting the updated state before the dashboard
// receives its own HTTP response. The controller must still save the revision.
await waitForState(e,s=>s.phase==='ready','dashboard did not bootstrap');
await e(`(()=>{
 const original=window.fetch;
 const channel=new BroadcastChannel('boxing-arena-v1');
 window.fetch=async(...args)=>{
  const response=await original(...args);
  if(String(args[0]).includes('/api/')){
   if(String(args[0]).endsWith('/command'))channel.postMessage((await response.clone().json()).state);
   await new Promise(resolve=>setTimeout(resolve,400));
  }
  return response;
 };
 window.restoreFetch=()=>{window.fetch=original;channel.close()};
 document.querySelector("#start").click();
})()`);
await waitForState(e,s=>s.phase==='running','start not saved after early overlay update');
await e('window.restoreFetch()');
await e('document.querySelector("[data-test-gift=blue]").click()');
await waitForState(e,s=>s.redHp===99,'one-coin gift was not applied');
assert.equal(await e('JSON.parse(localStorage.getItem("boxing-arena-v1")).redHp'),99,'one-coin gift deals one damage');
await e('document.querySelector("[data-test-gift=blue]").click();document.querySelector("[data-test-gift=blue]").click()');
await waitForState(e,s=>s.redHp===97,'rapid gifts were not applied');
assert.equal(await e('JSON.parse(localStorage.getItem("boxing-arena-v1")).redHp'),97,'rapid gifts are not lost to animation cooldown');
await e('location.reload()');await delay(700);
assert.equal(await e('document.querySelector("#start").disabled'),true);
const o=await page('/overlay.html');
await e('document.querySelector("#reset").click();document.querySelector("[data-tab=setup]").click();document.querySelector("#language").value="he";document.querySelector("#language").dispatchEvent(new Event("change"))');
await waitForState(e,s=>s.phase==='ready'&&s.language==='he','language not confirmed');
assert.equal(await e('document.documentElement.dir'),'rtl');
await delay(200);assert.equal(await o.evalJS('document.documentElement.lang'),'he');
// Assign a five-coin healing gift to blue and a ten-coin damage gift to red.
await e(`document.querySelector('#giftSlot').value='blue:heal';document.querySelector('#giftSlot').dispatchEvent(new Event('change'));document.querySelector('[data-gift-id="${five}"]').click();document.querySelector('#giftSlot').value='red:gift';document.querySelector('#giftSlot').dispatchEvent(new Event('change'));document.querySelector('[data-gift-id="${ten}"]').click();document.querySelector('#duration').value='60';document.querySelector('#save').click()`);
await waitForState(e,s=>s.blueHealGift===five&&s.redAttackGifts.includes(ten),'assignments not confirmed');
let saved=await e('JSON.parse(localStorage.getItem("boxing-arena-v1"))');assert.equal(saved.blueHealGift,five);assert(saved.redAttackGifts.includes(ten));
await p.call('Emulation.setDeviceMetricsOverride',{width:1440,height:1050,deviceScaleFactor:1,mobile:false});
await p.call('Page.bringToFront');await delay(400);
assert(await e('[...document.querySelectorAll(".gift-card img")].some(i=>i.complete&&i.naturalWidth>0)'),'gift icons load');
await writeFile('/tmp/boxing-gift-library.png',Buffer.from((await p.call('Page.captureScreenshot')).data,'base64'));
await e('document.querySelector("#start").click();document.querySelector("[data-tab=connection]").click()');
await waitForState(e,s=>s.phase==='running','match not started before connecting');
await e(`document.querySelector('#wsUrl').value='ws://127.0.0.1:${bridge.address().port}';document.querySelector('#connect').click()`);await delay(200);
assert.equal(await e('document.querySelector("#connectionBadge").dataset.connected'),'1');
const before=await e('localStorage.getItem("boxing-arena-v1")');
send({event:'chat',data:{userId:'u',comment:'1',msgId:'c1'}});send({event:'like',data:{userId:'u',likeCount:1000,msgId:'l1'}});await delay(200);
assert.equal(await e('localStorage.getItem("boxing-arena-v1")'),before,'comments and likes change neither health, score nor assignments');
send({event:'gift',data:{giftId:ten,giftType:1,repeatCount:3,repeatEnd:false,groupId:'combo',userId:'u',msgId:'g1'}});await delay(150);
assert.equal(await e('JSON.parse(localStorage.getItem("boxing-arena-v1")).blueHp'),100,'unfinished combo ignored');
send({event:'gift',data:{giftId:ten,giftType:1,repeatCount:3,repeatEnd:true,groupId:'combo',userId:'u',msgId:'g1'}});
send({event:'gift',data:{giftId:ten,giftType:1,repeatCount:3,repeatEnd:true,groupId:'combo',userId:'u',msgId:'g2'}});
await waitForState(e,s=>s.blueHp===70,'server did not confirm g2');
assert.equal(await e('JSON.parse(localStorage.getItem("boxing-arena-v1")).blueHp'),70,'10 coins × 3 causes exactly 30 damage once');
send({event:'gift',data:{giftId:five,giftType:0,repeatCount:2,msgId:'heal1'}});
await waitForState(e,s=>s.blueHp===80,'server did not confirm heal1');
assert.equal(await e('JSON.parse(localStorage.getItem("boxing-arena-v1")).blueHp'),80,'healing restores coin value × combo count');
assert.equal(await e('JSON.parse(localStorage.getItem("boxing-arena-v1")).redHp'),100,'healing does not damage opponent');
await delay(200);assert.match(await o.evalJS('document.querySelector("canvas").getAttribute("aria-label")'),/80/,'healing reaches overlay');
send({event:'gift',data:{giftId:five,giftType:0,repeatCount:100,msgId:'heal2'}});
await waitForState(e,s=>s.blueHp===100,'server did not confirm heal2');
assert.equal(await e('JSON.parse(localStorage.getItem("boxing-arena-v1")).blueHp'),100,'healing caps at maximum health');
send({event:'gift',data:{giftId:'999999999',giftType:0,repeatCount:1,msgId:'unknown'}});send('null');send('{broken');await delay(150);
assert.equal(await e('JSON.parse(localStorage.getItem("boxing-arena-v1")).blueHp'),100);
// High-value gifts retain their full value; health is bounded at zero and the match ends.
send({event:'gift',data:{giftId:ten,giftType:0,repeatCount:100,msgId:'ko'}});
await waitForState(e,s=>s.phase==='finished','server did not confirm ko');
saved=await e('JSON.parse(localStorage.getItem("boxing-arena-v1"))');assert.equal(saved.blueHp,0);assert.equal(saved.winner,'red');assert.equal(saved.phase,'finished');
send({event:'gift',data:{giftId:five,giftType:0,repeatCount:100,msgId:'afterko'}});await delay(150);
assert.equal(await e('JSON.parse(localStorage.getItem("boxing-arena-v1")).blueHp'),0,'finished rounds cannot be revived');
await e('document.querySelector("#connect").click()');for(const socket of bridgeSockets)socket.destroy();await new Promise(r=>bridge.close(r));
// Saved assignment survives reload; customization and English restoration remain available.
await e('document.querySelector("#reset").click();document.querySelector("[data-tab=setup]").click();document.querySelector("#blueName").value="CUSTOM BLUE";document.querySelector("#duration").value="500";document.querySelector("#language").value="en";document.querySelector("#language").dispatchEvent(new Event("change"));document.querySelector("#save").click()');
await waitForState(e,s=>s.blueName==='CUSTOM BLUE'&&s.language==='en'&&s.duration===300,'customization not confirmed');
await e('location.reload()');await delay(700);
assert.equal(await e('document.querySelector("#blueName").value'),'CUSTOM BLUE');assert.equal(await e('document.querySelector("#duration").value'),'300');assert.equal(await e('document.documentElement.dir'),'ltr');
assert.equal(await e('JSON.parse(localStorage.getItem("boxing-arena-v1")).blueHealGift'),five);
await p.call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
assert.equal(await e('document.documentElement.scrollWidth<=innerWidth'),true);
await p.call('Browser.grantPermissions',{origin:base,permissions:['clipboardReadWrite','clipboardSanitizedWrite']});await e('document.querySelector("#copyOverlay").click()');await delay(1900);
assert.equal(await e('!!document.querySelector("#copyOverlay [data-i18n]")'),true);
assert.deepEqual(p.errors,[]);assert.deepEqual(o.errors,[]);
await p.call('Page.close');await o.call('Page.close');p.ws.close();o.ws.close();console.log('PASS: gift library/icons, assignments, gifts-only events, exact coin/combo damage, healing/caps, no cooldown loss, deduplication, KO, overlay sync, reload, RTL, customization and mobile layout.');
