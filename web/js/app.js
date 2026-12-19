import {createGiftPlayback} from "./playback.mjs";
import {roundSeconds,clockText,matchDefaults,startMatch,resetMatch,settleRound,pauseMatch,tickMatch,healthWinner} from "./match.mjs";
import {createTikFinityAdapter} from "./tikfinity.mjs";
import {createGiftRules,giftDefaults,giftEffect,searchCatalog} from "./gift-rules.mjs";
import {createStateValidator,safePortraitURL,safeSocketURL,MAX_STATE_BYTES} from "./security.mjs";
const catalogResponse=await fetch("./data/catalog.json");
if(!catalogResponse.ok)throw Error("Gift library could not load. Restart Start-Boxing.cmd and refresh.");
const giftCatalog=await catalogResponse.json(),giftRules=createGiftRules(giftCatalog);
let refreshGiftControls=()=>{};
let refreshBridge=()=>{},refreshStats=()=>{},publishState=()=>{};
let serverClock=false,clockReady=false,sendCommand=null;
const translationsHe=["מרכז השליטה בשידור","אולפן מקומי","נהלו את הקרב, התאימו את המתמודדים ובדקו אינטראקציות בשידור.","פתיחת חלון משחק נפרד","העתקת קישור לשידור","מצב הקרב","זמן שנותר","חיים — כחול","חיים — אדום","01 / מתמודדים","הגדרת מתמודדים","ניתן להתאמה","בחירת עימות מוכן","ביבי נגד איזנקוט","מסי נגד רונאלדו","עימות מותאם אישית","המתמודד הכחול","המתמודד האדום","קישור לתמונת המתמודד הכחול","קישור לתמונת המתמודד האדום","לביבי ולאיזנקוט יש דמויות מאוירות מובנות. אפשר להחליף אותן באמצעות קישור לתמונה.","02 / חוקי הקרב","הגדרות הקרב","שפת התצוגה","משך הסיבוב (בשניות)","שמירת הגדרות","התחלת סיבוב","איפוס","03 / אירועי שידור","שליטה בקרב","מצב בדיקה","אגרוף של הכחול","אגרוף של האדום","מתקפה מיוחדת — כחול","מתקפה מיוחדת — אדום","תגובה 1","תגובה 2","מתנה לכחול","מתנה לאדום","הצבעות לכחול: 0","הצבעות לאדום: 0","04 / חיבור לשידור","חיבור TikFinity","התחברות","מצב הדגמה · אין חיבור לשידור חי","יש לפתוח את TikFinity Desktop באותו מחשב ולחבר לשידור. חיבור השקע לבדו אינו מאמת קבלת אירועים חיים.","אירועים אחרונים","תצוגת שידור","תצוגה מקדימה","התצוגה מתעדכנת בזמן אמת. השאירו את לוח הבקרה פתוח בזמן השידור.","זירת האגרוף בשידור חי · גרסת הדגמה מקומית · החיבור לטיקטוק אינו פעיל כברירת מחדל"];
const originalLabels={};

const KEY="boxing-arena-v1";
const defaults={preset:"bibi",maxHp:100,hitLimit:0,arenaView:"2d",streamFormat:"portrait",language:"en",blueName:"BIBI",redName:"EISENKOT",blueImage:"",redImage:"",duration:60,remaining:60,giftInfoPosition:"bottom",blueHp:100,redHp:100,blueVotes:0,redVotes:0,blueCoins:0,redCoins:0,...giftDefaults(),...matchDefaults(),phase:"ready",winner:null,startedAt:0,endsAt:0,action:null,revision:0};
const normalizeState=createStateValidator(defaults,giftRules);
function read(){try{
 const raw=localStorage.getItem(KEY)||"{}";if(new TextEncoder().encode(raw).length>MAX_STATE_BYTES)throw Error("State too large");
 const saved=JSON.parse(raw);
 if(!saved||typeof saved!=="object"||Array.isArray(saved))return {...defaults};
 const next={...defaults,...saved};
 if(!saved.preset)next.preset=presetFor(next);
 for(const field of ["duration","remaining","blueHp","redHp","blueVotes","redVotes","startedAt","endsAt","revision","blueCoins","redCoins"])if(!Number.isFinite(next[field])||next[field]<0)next[field]=defaults[field];
 next.duration=Math.min(300,Math.max(15,Math.round(next.duration)));
 next.blueHp=Math.min(next.maxHp,next.blueHp);next.redHp=Math.min(next.maxHp,next.redHp);
 next.language=next.language==="he"?"he":"en";
 for(const field of ["blueName","redName","blueImage","redImage"])if(typeof next[field]!=="string")next[field]=defaults[field];
 if(!["ready","running","intermission","paused","finished"].includes(next.phase))next.phase="ready";
 if(next.action&&(!["blue","red"].includes(next.action.side)||!Number.isFinite(next.action.at)))next.action=null;
 try{Object.assign(next,giftRules.validate(next))}catch{Object.assign(next,giftDefaults())}
 next.blueVotes=0;next.redVotes=0;
 if(next.action&&(!Number.isSafeInteger(next.action.power)||!next.action.giftId))next.action=null;
 return normalizeState(next);
 }catch{return {...defaults}}}
let state=read();
const playback=document.getElementById("arena")?createGiftPlayback():null;
playback?.observe(state,true);
let giftDraft=giftRules.validate(state);
const channel=typeof BroadcastChannel!=="undefined"?new BroadcastChannel(KEY):null;
function presetFor({blueName,redName}){
 if(blueName==="BIBI"&&redName==="EISENKOT")return "bibi";
 if(blueName==="MESSI"&&redName==="RONALDO")return "football";
 return "custom";
}
function saveStatus(status){
 const el=document.getElementById("saveStatus");
 if(!el)return;
 const labels={
  pending:["Saving…","שומר…"],
  saved:["Settings saved on this computer","ההגדרות נשמרו במחשב הזה"],
  browser:["Saved in this browser","ההגדרות נשמרו בדפדפן הזה"],
  diskError:["Applied, but saving to disk failed.","השינויים הוחלו, אך השמירה במחשב נכשלה."],
  error:["Changes weren’t saved. Check the settings and launcher.","השינויים לא נשמרו. בדקו את ההגדרות ואת השרת המקומי."]
 };
 el.dataset.status=status;
 el.textContent=labels[status][state.language==="he"?1:0];
}
function commit(patch,command){
 if(serverClock&&sendCommand){const keys=["preset","maxHp","hitLimit","arenaView","streamFormat","mode","language","blueName","redName","blueImage","redImage","duration","giftInfoPosition","blueAttackGifts","redAttackGifts","blueHealGift","redHealGift"];sendCommand(command||{type:"settings",patch:Object.fromEntries(keys.filter(key=>Object.hasOwn(patch,key)).map(key=>[key,patch[key]]))});return}
 state=normalizeState({...state,...patch,revision:Math.max(Date.now(),Number(state.revision)+1)});try{localStorage.setItem(KEY,JSON.stringify(state));if(!command||command.type==="settings")saveStatus("browser")}catch{saveStatus("error");log(state.language==="he"?"לא ניתן לשמור בדפדפן":"Browser storage unavailable")}channel?.postMessage(state);publishState(state);renderControls()}
function sync(next){
 // An overlay may poll the server before the dashboard's command returns.
 // Let only the server advance a connected controller's saved revision.
 if(serverClock&&document.getElementById("save"))return;
 try{const verified=normalizeState(next);if(verified.revision>=state.revision){state=verified;playback?.observe(state);renderControls()}}catch{log(state.language==="he"?"מצב סנכרון לא תקין נדחה":"Invalid synchronized state rejected")}}
channel&&(channel.onmessage=e=>sync(e.data));
window.addEventListener("storage",e=>{if(e.key===KEY)sync(read())});
const $=id=>document.getElementById(id);
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
// Keep large health values readable in the small scoreboard: 12,500 → 12.5K.
const hpText=n=>n<10000?String(n):(n<100000?(Math.floor(n/100)/10):Math.floor(n/1000))+"K";
function fighterName(side){const name=state[side+"Name"];return state.language==="he"?({BIBI:"ביבי",EISENKOT:"אייזנקוט"}[name.toUpperCase()]||name):name}
function log(message){const el=$("log");if(!el)return;const row=document.createElement("div");row.dir="auto";row.textContent=new Date().toLocaleTimeString(state.language==="he"?"he-IL":"en-US")+" "+message;el.prepend(row);while(el.children.length>60)el.lastChild.remove()}
function action(side,power,type="gift",details={}){
 if(!["blue","red"].includes(side)||!["gift","heal"].includes(type)||!Number.isSafeInteger(power)||power<1||state.phase!=="running")return;
 if(state.mode!=="untimed"&&Date.now()>=state.endsAt){finish();return}
 const healing=type==="heal",target=(healing?side:side==="blue"?"red":"blue")+"Hp";
 const effect=details.coins?giftEffect(details.coins,details.count??1,state.maxHp,state.hitLimit):power;
 const hp=clamp(state[target]+(healing?effect:-effect),0,state.maxHp),amount=Math.abs(hp-state[target]);
 const patch={[target]:hp,[side+"Coins"]:Math.min(Number.MAX_SAFE_INTEGER,state[side+"Coins"]+power),action:{side,type,power,amount,giftId:details.giftId||"",name:details.name||"",at:Date.now(),id:crypto.randomUUID()}};
 if(!healing&&hp===0)Object.assign(patch,settleRound({...state,...patch},side));
 commit(patch);
 log((state.language==="he"?(side==="blue"?"כחול":"אדום"):side)+" · "+(details.name||"gift")+" · "+power+(state.language==="he"?" מטבעות":" coins")+" ("+(healing?"+":"−")+amount+" HP)");
}
function applyGift(giftId,count=1){
 if(serverClock&&sendCommand){sendCommand({type:"gift",giftId:String(giftId),count});return}
 const event=giftRules.resolve(giftId,count,state);
 if(!event){log(state.language==="he"?"מתנה ללא שיוך התעלמה: "+giftId:"Unassigned/unknown gift ignored: "+giftId);return}
 action(event.side,event.power,event.type,event);
}
function start(){
 const command={type:"start"};
 if(state.phase==="ready"||state.phase==="finished"){
  const field=$("maxHp");
  if(!field.validity.valid){
   $("tab-setup").click();field.reportValidity();return;
  }
  command.maxHp=field.valueAsNumber;
 }
 const patch=startMatch({...state,maxHp:command.maxHp??state.maxHp});
 if(!patch)return;
 if(command.maxHp!==undefined)patch.maxHp=command.maxHp;
 commit(patch,command);
 log(state.language==="he"?"הסיבוב התחיל":"Round started");
}
function reset(){commit(resetMatch(state),{type:"reset"});log(state.language==="he"?"המשחק והניקוד אופסו":"Match and scores reset")}
function finish(){const patch=settleRound(state,healthWinner(state));if(!patch)return;commit(patch);log(state.language==="he"?"הסיבוב הסתיים: "+({blue:state.blueName,red:state.redName,draw:"תיקו"}[patch.winner]):"Round finished: "+patch.winner)}
function pause(){const patch=pauseMatch(state);if(patch){commit(patch,{type:"pause"});log(state.language==="he"?(patch.phase==="finished"?"המשחק הסתיים":"המשחק הושהה"):(patch.phase==="finished"?"Match finished":"Match paused"))}}
function modeName(mode){return (state.language==="he"?{single:"סיבוב בודד",endless:"סיבובים אינסופיים על זמן",untimed:"ללא הגבלת זמן",best3:"הטוב מ־3",best5:"הטוב מ־5"}:{single:"Single round",endless:"Endless timed rounds",untimed:"Endless · No timer",best3:"Best of 3",best5:"Best of 5"})[mode]}
function renderControls(){localize();if(!$("save"))return;$("arenaView").value=state.arenaView;
$("streamFormat").value=state.streamFormat;
$("durationField").hidden=$("duration").disabled=state.mode==="untimed";
$("formatTag").textContent=state.streamFormat==="landscape"?"16:9":"9:16";
refreshStats();refreshGiftControls();document.querySelectorAll("[data-test-gift]").forEach(b=>b.disabled=state.phase!=="running");$("start").disabled=["running","intermission"].includes(state.phase);$("pause").disabled=!["running","intermission"].includes(state.phase);$("maxHp").disabled=$("matchMode").disabled=["running","intermission","paused"].includes(state.phase);
$("start").querySelector("span").textContent=state.language==="he"?(state.phase==="paused"?"המשך משחק":state.phase==="finished"?"משחק חדש":"התחלת משחק"):(state.phase==="paused"?"Resume match":state.phase==="finished"?"New match":"Start match");refreshBridge()}
function fillSetup(){
 for(const field of ["preset","language","blueName","redName","blueImage","redImage","duration","maxHp","hitLimit","giftInfoPosition","matchMode"]){
  $(field).value=field==="matchMode"?state.mode:state[field];
 }
}
if($("save")){
 fillSetup();
 // Commit the focused text or number field on a tab switch or reload too.
 function finishEdit(){
  const field=document.activeElement;
  if(field?.matches("#pane-setup input:not([type=search]),#wsUrl"))field.blur();
 }
 window.addEventListener("pagehide",finishEdit);
 document.addEventListener("visibilitychange",()=>{if(document.hidden)finishEdit()});
$("maxHp").onchange=()=>{
 const field=$("maxHp");
 if(field.disabled||!field.reportValidity()||field.valueAsNumber===state.maxHp)return;
 const maxHp=field.valueAsNumber;
 commit({...resetMatch({...state,maxHp}),maxHp},{type:"settings",patch:{maxHp}});
};
$("streamFormat").onchange=()=>commit({streamFormat:$("streamFormat").value});
$("arenaView").onchange=()=>commit({arenaView:$("arenaView").value});
window.addEventListener("message",e=>{
 if(e.origin===location.origin&&e.source===document.querySelector("iframe")?.contentWindow&&e.data?.type==="arena-renderer")$("viewError").hidden=!e.data.fallback;
});
function fighterSettings(){
 const patch={preset:$("preset").value};
 for(const field of ["blueName","redName","blueImage","redImage"])patch[field]=$(field).value.trim();
 for(const side of ["blue","red"]){
  const image=$(side+"Image"),valid=safePortraitURL(patch[side+"Image"]);
  image.setCustomValidity(valid?"":state.language==="he"?"הזינו כתובת תמונה תקינה מסוג HTTP(S), ללא פרטי כניסה":"Use a valid HTTP(S) portrait URL without embedded credentials");
  if(!valid){saveStatus("error");image.reportValidity();return}
  const key=side+"Name";
  patch[key]=patch[key]||defaults[key];$(key).value=patch[key];
 }
 if(presetFor(patch)!==patch.preset)patch.preset=$("preset").value="custom";
 return patch;
}
for(const field of ["blueName","redName","blueImage","redImage"]){
 $(field).oninput=()=>$(field).setCustomValidity("");
 $(field).onchange=()=>{const patch=fighterSettings();if(patch)commit(patch)};
}
$("preset").onchange=()=>{
 const preset=$("preset").value;
 if(preset!=="custom"){
  $("blueName").value=preset==="bibi"?"BIBI":"MESSI";
  $("redName").value=preset==="bibi"?"EISENKOT":"RONALDO";
  $("blueImage").value=$("redImage").value="";
 }
 const patch=fighterSettings();if(patch)commit(patch);
};
function chosenDuration(){
 const duration=clamp(Math.round(Number($("duration").value)||state.duration),15,300);
 $("duration").value=duration;
 return duration;
}
$("duration").onchange=()=>{
 const duration=chosenDuration(),patch={duration};
 if(["ready","finished"].includes(state.phase)&&state.mode!=="untimed")Object.assign(patch,{remaining:duration,remainingMs:duration*1000});
 commit(patch);
};
$("hitLimit").onchange=()=>commit({hitLimit:Number($("hitLimit").value)});
$("save").onclick=()=>{
 const fighters=fighterSettings();
 if(!fighters||!$("maxHp").reportValidity())return;
 const patch={...fighters,...giftRules.validate(giftDraft),giftInfoPosition:$("giftInfoPosition").value,
  language:$("language").value,hitLimit:Number($("hitLimit").value),duration:chosenDuration()};
 if(["ready","finished"].includes(state.phase)){
  patch.maxHp=$("maxHp").valueAsNumber;
  patch.remaining=state.mode==="untimed"?0:patch.duration;
  patch.remainingMs=patch.remaining*1000;
  const mode=$("matchMode").value;
  if(mode!==state.mode||patch.maxHp!==state.maxHp)Object.assign(patch,resetMatch({...state,...patch,mode}));
 }
 commit(patch);
};
$("start").onclick=start;$("reset").onclick=reset;$("pause").onclick=pause;
$("matchMode").onchange=()=>{if(!["ready","finished"].includes(state.phase)){$("matchMode").value=state.mode;return}commit(resetMatch({...state,mode:$("matchMode").value}));log(state.language==="he"?"מצב המשחק נשמר":"Game mode applied")};
document.querySelectorAll("[data-test-gift]").forEach(b=>b.onclick=()=>{
 const id=$(b.dataset.testGift+"TestGift").value;if(id)applyGift(id);
});
let ws=null,received=0,wantedUrl=null,retryTimer=0,retries=0;
// Stop any automatic reconnect and close the current socket.
function stopBridge(){wantedUrl=null;clearTimeout(retryTimer);retryTimer=0;retries=0;if(ws){const previous=ws;ws=null;previous.close()}}
let replayStorage;try{replayStorage=localStorage}catch{}
const adapter=createTikFinityAdapter({storage:replayStorage,requirePersistence:true}),seen=new Set();
// Remember local ports in this browser only. Never store remote bridge URLs,
// tokens or credentials, and never open a connection without a click.
const bridgeKey="boxing-bridge-v1";
const endpoints={tikfinity:"ws://localhost:21213/",normalized:"ws://127.0.0.1:8765/"};
function localEndpoint(value){
 if(!safeSocketURL(value,{localOnly:true}))return false;
 const url=new URL(value);
 return url.pathname==="/"&&!url.search&&!url.hash;
}
function rememberBridge(){
 const mode=$("bridgeMode").value,url=$("wsUrl").value.trim();
 if(localEndpoint(url))endpoints[mode]=url;
 try{localStorage.setItem(bridgeKey,JSON.stringify({mode,...endpoints}))}catch{}
}
try{
 const saved=JSON.parse(localStorage.getItem(bridgeKey)||"{}");
 for(const mode of Object.keys(endpoints))if(localEndpoint(saved[mode]))endpoints[mode]=saved[mode];
 if(saved.mode==="normalized")$("bridgeMode").value=saved.mode;
}catch{}
$("wsUrl").value=endpoints[$("bridgeMode").value];
$("wsUrl").onchange=rememberBridge;
$("bridgeMode").onchange=()=>{stopBridge();received=0;$("wsUrl").value=endpoints[$("bridgeMode").value];rememberBridge();bridgeStatus(false)};
refreshBridge=()=>bridgeStatus(ws?.readyState===WebSocket.OPEN);
function bridgeStatus(connected){
 for(const id of ["status","connectionBadge"]){const el=$(id);el.dataset.connected=connected?"1":"";}
 const native=$("bridgeMode").value==="tikfinity";
 const reconnecting=!connected&&!!wantedUrl;
 $("bridgeMode").disabled=!!ws||!!wantedUrl;
 $("wsUrl").disabled=!!ws||!!wantedUrl;
 if(reconnecting){
  $("status").textContent=state.language==="he"?"החיבור נותק · מתחבר מחדש אוטומטית…":"Connection lost · reconnecting automatically…";
  $("connectionBadge").textContent=state.language==="he"?"● מתחבר מחדש":"● RECONNECTING";
  $("connect").querySelector("span").textContent=state.language==="he"?"ניתוק":"Disconnect";
  return;
 }
 $("status").textContent=state.language==="he"?(connected?(native?"שקע TikFinity מחובר · אירועים שהתקבלו: "+received:"גשר בדיקה מחובר"):"מצב הדגמה · אין חיבור לשידור חי"):(connected?(native?"TikFinity socket connected · events received: "+received:"Test bridge connected"):"Demo mode · no live connection");
 $("connectionBadge").textContent=connected?(native?"● TikFinity":"● TEST BRIDGE"):(state.language==="he"?"● הדגמה":"● DEMO");
 $("connect").querySelector("span").textContent=state.language==="he"?(connected?"ניתוק":native?"חיבור TikFinity":"התחברות"):(connected?"Disconnect":native?"Connect TikFinity":"Connect bridge");
}
$("connect").onclick=()=>{
 if(ws||wantedUrl){stopBridge();bridgeStatus(false);return}
 const url=$("wsUrl").value.trim();
 if(!safeSocketURL(url,{localOnly:$("bridgeMode").value==="tikfinity"})){log(state.language==="he"?"TikFinity דורש כתובת מקומית ללא פרטי כניסה; חיבור מרוחק דורש WSS":"Use a loopback TikFinity URL without credentials; remote test bridges require WSS");return}
 rememberBridge();wantedUrl=url;retries=0;received=0;openBridge(url);
};
// Retry with backoff (1s, 2s, 4s … up to 10s) until it connects or the user disconnects.
function scheduleReconnect(){
 if(!wantedUrl||retryTimer)return;
 if(retries===0)log(state.language==="he"?"החיבור לשידור נותק — מתחבר מחדש אוטומטית":"Live connection lost — reconnecting automatically");
 const delay=Math.min(10000,1000*2**retries);retries++;
 retryTimer=setTimeout(()=>{retryTimer=0;if(wantedUrl&&!ws)openBridge(wantedUrl)},delay);
 bridgeStatus(false);
}
function openBridge(url){
 try{
 const socket=new WebSocket(url);ws=socket;bridgeStatus(false);
 socket.onopen=()=>{if(ws===socket){const again=retries>0;retries=0;bridgeStatus(true);log(again?(state.language==="he"?"החיבור חודש":"Reconnected"):$("bridgeMode").value==="tikfinity"?"TikFinity socket connected — awaiting events":"Test bridge connected")}};
 socket.onclose=()=>{if(ws===socket){ws=null;bridgeStatus(false);scheduleReconnect()}};
 socket.onerror=()=>{if(ws===socket&&retries===0)log("Bridge error")};
 socket.onmessage=e=>{if(ws!==socket)return;try{
 if(typeof e.data!=="string"||new TextEncoder().encode(e.data).length>262144)throw Error();
 const event=JSON.parse(e.data);
 if($("bridgeMode").value==="tikfinity"){
  const actions=adapter.receive(event);received++;bridgeStatus(true);
  for(const item of actions)applyGift(item.giftId,item.count)
  return;
 }
 if(!event||typeof event!=="object")throw Error();
 if(event.type!=="gift")return;
 if(!/^\d{1,20}$/.test(String(event.giftId)))throw Error();
 if(event.id!==undefined){if(typeof event.id!=="string"||event.id.length>128)throw Error();if(seen.has(event.id))return;seen.add(event.id);if(seen.size>1000)seen.delete(seen.values().next().value)}
 applyGift(event.giftId,event.count??1);
 }catch(error){log(error?.code==="REPLAY_STORAGE"?(state.language==="he"?"הגנת שידור חוזר חסומה: אחסון הדפדפן מלא, פגום או לא זמין":"Gift replay protection blocked: browser storage is full, corrupt or unavailable"):(state.language==="he"?"אירוע לא תקין נדחה":"Invalid event rejected"))}};
 }catch{ws=null;bridgeStatus(false);log("Connection failed");scheduleReconnect()}
}
// Recompute connection text when the UI language changes.
$("language").addEventListener("change",()=>queueMicrotask(()=>bridgeStatus(ws?.readyState===WebSocket.OPEN)));
}



if($("preset")){
$("language").addEventListener("change",()=>{commit({language:$("language").value})});
$("openCapture").onclick=async event=>{
 event.preventDefault();const url=new URL("./overlay.html?capture=1",location.href).href;
 try{const response=await fetch("./api/capture-window",{method:"POST",headers:{"Content-Type":"application/json","X-Boxing-Request":"1"},body:"{}",signal:AbortSignal.timeout(2000)});if(response.ok&&(await response.json()).opened){log(state.language==="he"?"חלון משחק נפרד נפתח. ב־LIVE Studio בחרו לכידת חלון":"Separate game window opened. Select Game Capture in LIVE Studio Window Capture");return}}catch{}
 const wide=state.streamFormat==="landscape",ratio=wide?16/9:9/16;
 const height=Math.floor(Math.min(screen.availHeight||960,(screen.availWidth||1920)/ratio,wide?810:960));
 const width=Math.round(height*ratio);
 const view=window.open(url,"boxing-game-capture","popup=yes,width="+width+",height="+height+",menubar=no,toolbar=no,location=no,resizable=yes,scrollbars=no");
 if(view){view.opener=null;view.focus();log(state.language==="he"?"חלון משחק נפרד נפתח; לחצו F למסך מלא":"Separate capture window opened; press F for fullscreen")}
 else log(state.language==="he"?"הדפדפן חסם את החלון. אפשרו חלונות קופצים לאתר המקומי":"Allow popups for this local site to open the separate capture window");
};
$("copyOverlay").onclick=async()=>{const url=new URL("./overlay.html",location.href).href;try{await navigator.clipboard.writeText(url);$("copyOverlay").querySelector("span").textContent=state.language==="he"?"✓ הועתק":"✓ Copied";setTimeout(()=>localize(),1800)}catch{window.prompt("Copy overlay URL:",url)}};
function stats(){const remaining=roundSeconds(state);$("matchStatus").textContent=state.language==="he"?({ready:"מוכן",running:"מתנהל",intermission:"בין סיבובים",paused:"מושהה",finished:"הסתיים"}[state.phase]||state.phase):state.phase.toUpperCase();$("timeStat").textContent=remaining===null?"∞":remaining+(state.language==="he"?" שנ׳":"s");$("blueStat").textContent=state.blueHp+" / "+state.maxHp;$("redStat").textContent=state.redHp+" / "+state.maxHp;$("roundStat").textContent=(state.language==="he"?"סיבוב ":"Round ")+state.round;$("modeStat").textContent=modeName(state.mode);$("blueScore").textContent=state.blueScore;$("redScore").textContent=state.redScore;$("blueScoreName").textContent=fighterName("blue");$("redScoreName").textContent=fighterName("red");$("blueCoinsStat").textContent=(state.language==="he"?"מטבעות לכחול: ":"Blue gift coins: ")+state.blueCoins;$("redCoinsStat").textContent=(state.language==="he"?"מטבעות לאדום: ":"Red gift coins: ")+state.redCoins}
refreshStats=stats;setInterval(stats,150);stats();
}


function localize(){
const hebrew=state.language==="he";
const translate=(el,label)=>{if(el.textContent!==label)el.textContent=label};
document.querySelectorAll("[data-tab-en]").forEach(el=>translate(el,hebrew?el.dataset.tabHe:el.dataset.tabEn));
document.documentElement.dataset.format=state.streamFormat;
document.documentElement.lang=hebrew?"he":"en";
document.documentElement.dir=hebrew?"rtl":"ltr";
const arena=$("arena");if(arena){arena.setAttribute("aria-label",state.blueName+": "+state.blueHp+" · "+state.redName+": "+state.redHp);arena.dataset.mode=state.mode;arena.dataset.maxHp=state.maxHp;arena.dataset.giftInfoPosition=state.giftInfoPosition;arena.dataset.round=state.round;arena.dataset.blueScore=state.blueScore;arena.dataset.redScore=state.redScore;arena.dataset.phase=state.phase;arena.dataset.winner=state.winner||"";arena.dataset.clock=serverClock?"server":"browser";arena.setAttribute("aria-description",hebrew?"תוויות אגרוף וריפוי "+(state.giftInfoPosition==="aboveNames"?"מעל שמות המתמודדים":"מתחת לשמות המתמודדים"):"Punch and healing gifts "+(state.giftInfoPosition==="aboveNames"?"above fighter names":"below fighter names"))}
document.querySelectorAll("[data-i18n]").forEach(el=>{const key=el.dataset.i18n;if(!(key in originalLabels))originalLabels[key]=el.textContent;const n=Number(key.slice(1))-1;translate(el,hebrew?(translationsHe[n]||originalLabels[key]):originalLabels[key])});
const status=$("status");if(status&&!status.dataset.connected)status.textContent=hebrew?"מצב הדגמה · אין חיבור לשידור חי":"Demo mode · no live connection";refreshBridge();
}


if(document.querySelector(".tabs")){
const tabs=[...document.querySelectorAll("[data-tab]")];
function activateTab(name){tabs.forEach(b=>{const active=b.dataset.tab===name;b.classList.toggle("active",active);b.setAttribute("aria-selected",String(active));b.tabIndex=active?0:-1});document.querySelectorAll("[data-pane]").forEach(p=>p.hidden=p.dataset.pane!==name)}
tabs.forEach(b=>b.addEventListener("click",()=>activateTab(b.dataset.tab)));
tabs.forEach((b,i)=>b.addEventListener("keydown",e=>{let next=i;const rtl=state.language==="he";if(e.key==="ArrowRight")next=(i+(rtl?2:1))%3;else if(e.key==="ArrowLeft")next=(i+(rtl?1:2))%3;else if(e.key==="Home")next=0;else if(e.key==="End")next=2;else return;e.preventDefault();activateTab(tabs[next].dataset.tab);tabs[next].focus()}));
activateTab("live");
}

// Snapshot each complete assignment so rapid choices stay ordered while the server confirms them.
if($("giftLibrary")){
 let pageSize=154,previousSearch="",matches=[];
 const routes=new Map();
 let librarySignature="",testSignature="",healingSignature="";
 const slotLabel=(side,type)=>state.language==="he"?(side==="blue"?"כחול":"אדום")+" · "+(type==="heal"?"ריפוי":"נזק"):(side==="blue"?"Blue":"Red")+" · "+(type==="heal"?"Heal":"Damage");
 const route=id=>routes.get(id);
 function choose(id){
  const [side,type]=$("giftSlot").value.split(":"),old=route(id),remove=old?.[0]===side&&old?.[1]===type;
  for(const corner of ["blue","red"]){giftDraft[corner+"AttackGifts"]=giftDraft[corner+"AttackGifts"].filter(x=>x!==id);if(giftDraft[corner+"HealGift"]===id)giftDraft[corner+"HealGift"]=""}
  if(!remove){if(type==="heal")giftDraft[side+"HealGift"]=id;else giftDraft[side+"AttackGifts"].push(id)}
  refreshGiftControls();
  commit(giftRules.validate(giftDraft));
 }
 function setHealingGift(side,id){
  giftDraft[side+"HealGift"]="";
  if(id){for(const corner of ["blue","red"]){giftDraft[corner+"AttackGifts"]=giftDraft[corner+"AttackGifts"].filter(x=>x!==id);if(giftDraft[corner+"HealGift"]===id)giftDraft[corner+"HealGift"]=""}giftDraft[side+"HealGift"]=id}
  refreshGiftControls();
  commit(giftRules.validate(giftDraft));
 }
 refreshGiftControls=(resetDraft=false)=>{
  if(resetDraft)giftDraft=giftRules.validate(state);
  const he=state.language==="he",query=$("giftSearch").value.trim().toLowerCase(),slot=$("giftSlot").value;
  const healingKey=JSON.stringify([he,state.blueName,state.redName]);
  if(healingKey!==healingSignature){healingSignature=healingKey;for(const side of ["blue","red"]){
   $(side+"HealHeading").textContent=fighterName(side)+(he?" · מתנת ריפוי":" · healing gift");
   const select=$(side+"HealGift");select.replaceChildren();const none=document.createElement("option");none.value="";none.textContent=he?"ללא מתנת ריפוי":"No healing gift";select.append(none);
   for(const gift of giftRules.gifts.values()){const option=document.createElement("option");option.value=gift.id;option.textContent=gift.name+" · "+gift.coins+(he?" מטבעות":" coins")+" · #"+gift.id;select.append(option)}
  }}
  for(const side of ["blue","red"]){
   const select=$(side+"HealGift"),id=giftDraft[side+"HealGift"];
   if(select.value!==id)select.value=id;
   const image=$(side+"HealIcon"),gift=giftRules.gifts.get(id);
   if(!gift){if(!image.hidden)image.hidden=true;if(image.hasAttribute("src"))image.removeAttribute("src")}
   else if(image.getAttribute("src")!==gift.image){
    image.referrerPolicy="no-referrer";image.alt=gift.name;image.hidden=false;
    image.onerror=()=>{image.hidden=true};image.src=gift.image;
   }
  }
  const filter=$("giftFilter").value,sort=$("giftOrder").value;
  const searchKey=JSON.stringify([query,filter,sort]);
  if(previousSearch!==searchKey){previousSearch=searchKey;pageSize=154;$("giftLibrary").scrollTop=0}
  const signature=JSON.stringify([giftDraft,query,slot,he,filter,sort]);
  const list=$("giftLibrary"),changed=signature!==librarySignature;
  if(changed){
   librarySignature=signature;list.replaceChildren();routes.clear();
   for(const side of ["blue","red"]){
    for(const id of giftDraft[side+"AttackGifts"])routes.set(id,[side,"gift"]);
    const heal=giftDraft[side+"HealGift"];
    if(heal)routes.set(heal,[side,"heal"]);
   }
   matches=searchCatalog(giftCatalog,query,filter,sort,route);
  }
  if(changed||list.childElementCount<Math.min(pageSize,matches.length)){
   const more=$("giftMore");more.hidden=matches.length<=pageSize;
   more.textContent=(he?"הצגת עוד · ":"Show more · ")+pageSize+" / "+matches.length;
   for(const gift of matches.slice(list.childElementCount,pageSize)){const assigned=route(gift.id),button=document.createElement("button");button.type="button";button.className="gift-card"+(assigned?" assigned-"+assigned[0]+(assigned[1]==="heal"?" healing":""):"");if(gift.id)button.dataset.giftId=gift.id;else button.disabled=true;button.setAttribute("aria-pressed",String(assigned?.join(":")===slot));button.onclick=()=>choose(gift.id);
    const image=document.createElement("img");image.loading="lazy";image.decoding="async";image.referrerPolicy="no-referrer";image.onerror=()=>{image.hidden=true};image.src=gift.image;image.alt="";button.append(image);
    for(const [className,value]of [["gift-name",gift.name],["gift-value",gift.coins+(he?" מטבעות":" coins")+(gift.id?" · #"+gift.id:"")],["gift-route",!gift.id?(he?"ללא מזהה · תצוגה בלבד":"No ID · preview only"):assigned?slotLabel(...assigned):(he?"ללא שיוך":"Unassigned")]]){const span=document.createElement(className==="gift-value"?"small":"span");span.className=className;span.textContent=value;button.append(span)}
    button.setAttribute("aria-label",gift.name+", "+gift.coins+(he?" מטבעות. ":" coins. ")+(!gift.id?(he?"ללא מזהה · תצוגה בלבד":"No ID · preview only"):assigned?slotLabel(...assigned):(he?"ללא שיוך":"Unassigned")));list.append(button);
   }
   $("giftCount").textContent=he?matches.length+" מתוך "+giftCatalog.length+" מתנות · מספריית TikTok LIVE Battle":matches.length+" of "+giftCatalog.length+" gifts · TikTok LIVE Battle library";
   const summary=$("giftAssignments");summary.replaceChildren();
   for(const side of ["blue","red"]){const row=document.createElement("div"),names=giftDraft[side+"AttackGifts"].map(id=>giftRules.gifts.get(id).name).join(", ")||(he?"ללא":"None"),heal=giftRules.gifts.get(giftDraft[side+"HealGift"]);row.textContent=slotLabel(side,"gift")+": "+names+" | "+(he?"ריפוי: ":"Heal: ")+(heal?heal.name+" ("+heal.coins+")":he?"ללא":"None");summary.append(row)}
  }
  const tests=JSON.stringify([state.blueAttackGifts,state.redAttackGifts,state.blueHealGift,state.redHealGift,he]);
  if(tests!==testSignature){testSignature=tests;for(const side of ["blue","red"]){const select=$(side+"TestGift"),previous=select.value;select.replaceChildren();for(const id of [...state[side+"AttackGifts"],state[side+"HealGift"]].filter(Boolean)){const gift=giftRules.gifts.get(id),option=document.createElement("option");option.value=id;option.textContent=gift.name+" · "+gift.coins+(he?" מטבעות · ":" coins · ")+(id===state[side+"HealGift"]?(he?"ריפוי":"Heal"):(he?"נזק":"Damage"));select.append(option)}if([...select.options].some(o=>o.value===previous))select.value=previous}}
 };
 for(const side of ["blue","red"])$(side+"HealGift").onchange=()=>setHealingGift(side,$(side+"HealGift").value);
 $("giftInfoPosition").onchange=()=>commit({giftInfoPosition:$("giftInfoPosition").value});
 $("giftMore").onclick=()=>{pageSize+=154;refreshGiftControls()};
 $("giftFilter").onchange=$("giftOrder").onchange=()=>refreshGiftControls();
 $("giftSearch").oninput=()=>refreshGiftControls();$("giftSlot").onchange=()=>refreshGiftControls();
}

const canvas=$("arena");
if(canvas){
if(new URLSearchParams(location.search).get("capture")==="1"){
 document.title="Boxing Arena — Game Capture";document.body.classList.add("capture-window");
 const tools=$("captureTools");if(tools){tools.hidden=false;let hide;
 const show=()=>{tools.classList.add("visible");clearTimeout(hide);hide=setTimeout(()=>tools.classList.remove("visible"),1800)};
 const full=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{}tools.classList.remove("visible")};
 $("captureFullscreen").onclick=full;window.addEventListener("keydown",e=>{if(e.key.toLowerCase()==="f"&&!e.ctrlKey&&!e.metaKey){e.preventDefault();full()}});window.addEventListener("pointermove",show);show();
 }
}
const ctx=canvas.getContext("2d");
const portraits={blue:new Image(),red:new Image()},urls={blue:"",red:""},giftIcons=new Map();
function giftIcon(id,x,y,size=24){const gift=giftRules.gifts.get(id);if(!gift)return;let image=giftIcons.get(id);if(!image){image=new Image();image.referrerPolicy="no-referrer";if(gift.image.startsWith("https:"))image.crossOrigin="anonymous";image.src=gift.image;giftIcons.set(id,image)}if(image.complete&&image.naturalWidth)ctx.drawImage(image,x,y,size,size)}
const particles=[];
let lastBurstId;
const mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>1-Math.pow(1-clamp(t,0,1),3);
const rnd=(a,b)=>a+Math.random()*(b-a);
function path(points,fill,stroke,width=2){ctx.beginPath();ctx.moveTo(...points[0]);for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}}
function ellipse(x,y,rx,ry,color){ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=color;ctx.fill()}
function line(points,color,width=5){ctx.beginPath();ctx.moveTo(...points[0]);for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap="round";ctx.lineJoin="round";ctx.stroke()}
function box(x,y,w,h,color,r=0){ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill()}
function txt(t,x,y,size=24,color="#fff",align="center"){const hebrew=/[\u0590-\u05FF]/.test(String(t));ctx.font=(hebrew?"800 ":"900 ")+size+"px "+(hebrew?'"Rubik",Arial,sans-serif':'"Barlow Condensed","Rubik",Arial,sans-serif');ctx.direction=hebrew?"rtl":"ltr";ctx.textAlign=align;ctx.lineWidth=4;ctx.strokeStyle="#071027";ctx.strokeText(String(t),x,y);ctx.fillStyle=color;ctx.fillText(String(t),x,y)}
function glow(x,y,r,color){const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,"transparent");ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2)}
function portrait(side,url){if(url===urls[side])return;urls[side]=url;portraits[side]=new Image();portraits[side].referrerPolicy="no-referrer";if(safePortraitURL(url)&&url)portraits[side].src=url}
function burst(x,y,side,special){for(let i=0;i<(special?40:18);i++){const a=rnd(0,Math.PI*2),speed=rnd(2,special?14:9);particles.push({x,y,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,life:rnd(16,35),max:35,r:rnd(2,special?8:5),color:i%3===0?"#fff":side==="blue"?"#65d7ff":"#ffb44b"})}}
function limb(a,b,c,color,edge,w){line([a,b,c],edge,w+7);line([a,b,c],color,w)}
function boxingBoot(x,eisenkot,rear){
 ctx.save();ctx.translate(x,0);if(rear)ctx.scale(-1,1);
 const upper=eisenkot?"#491d2c":"#102b57",trim=eisenkot?"#d5dce5":"#ebcf83",top=eisenkot?116:106;
 path([[-15,top],[10,top],[13,132],[29,136],[33,144],[29,150],[-20,150],[-21,139]],upper,"#071021",4);
 path([[-11,top+3],[3,top+3],[7,139],[-9,141]],eisenkot?"#9d354b":"#f1eee2",null);
 box(-15,top,26,6,trim,2);
 if(eisenkot){path([[9,126],[22,132],[17,138],[7,133]],"#eceff2",null);line([[-16,134],[-15,143],[7,145]],"#b85366",2)}
 else{path([[10,124],[16,133],[9,141],[4,137]],trim,null);line([[-16,115],[-16,137]],"#6c90bc",2)}
 for(let i=0;i<(eisenkot?3:5);i++){const y=top+10+i*5;line([[-8,y],[4,y+3]],eisenkot?"#eee6da":"#243c5b",2);ellipse(-9,y,1.7,1.7,trim);ellipse(5,y+2,1.7,1.7,trim)}
 line([[-18,147],[27,147]],"#e1e5eb",5);line([[-18,151],[28,151]],"#091426",3);
 ellipse(20,139,7,2,"#ffffff26");ctx.restore();
}
function fighterHead(side,bibi,eisenkot){
 const image=portraits[side],skin=ctx.createLinearGradient(-35,-70,38,-35);
 skin.addColorStop(0,"#bd8166");skin.addColorStop(.5,"#f2c7a6");skin.addColorStop(1,"#d89e7d");
 if(eisenkot){
  // Broad cheeks, a wide jaw and thick neck give Eisenkot a different silhouette.
  ellipse(0,-34,25,20,"#bd866a");
  ctx.beginPath();ctx.moveTo(-33,-82);ctx.bezierCurveTo(-45,-62,-39,-31,-24,-20);ctx.bezierCurveTo(-7,-8,23,-13,34,-30);ctx.bezierCurveTo(48,-45,46,-76,29,-90);ctx.bezierCurveTo(12,-103,-19,-101,-33,-82);ctx.closePath();ctx.fillStyle=skin;ctx.fill();ctx.strokeStyle="#483c38";ctx.lineWidth=3.5;ctx.stroke();
 }else{
  ellipse(0,-34,17,17,"#bf876b");
  path([[-29,-81],[-18,-98],[8,-102],[27,-88],[31,-61],[40,-47],[31,-39],[27,-21],[9,-16],[-14,-22],[-26,-43]],skin,"#493b38",3.5);
 }
 if(image.complete&&image.naturalWidth){ctx.save();ctx.beginPath();ctx.ellipse(0,-58,eisenkot?39:32,39,0,0,Math.PI*2);ctx.clip();ctx.drawImage(image,eisenkot?-39:-32,-97,eisenkot?78:64,78);ctx.restore();return}
 if(bibi){
  // Swept silver hair, high forehead, hooded eyes and long angular nose.
  path([[-32,-74],[-35,-92],[-22,-108],[1,-114],[25,-109],[35,-98],[33,-83],[18,-92],[-2,-88],[-20,-82]],"#929eae","#263245",3);
  path([[-31,-93],[-17,-106],[5,-109],[25,-103],[30,-97],[7,-100],[-11,-95]],"#e3e8ed",null);
  line([[-24,-88],[-8,-95],[17,-96]],"#f6f6ed",3);
  line([[-27,-78],[-26,-63]],"#ced3d9",5);
  line([[-13,-70],[-1,-73],[9,-70]],"#58504b",4);line([[17,-70],[28,-68]],"#62534a",4);
  ellipse(1,-63,8,4,"#f4e9dc");ellipse(23,-61,6,3.5,"#f3e3d2");ellipse(4,-63,2.5,3,"#2c4257");ellipse(25,-61,2,2.5,"#2c4257");
  line([[-6,-67],[7,-67]],"#9c705c",2);line([[18,-65],[28,-64]],"#a4755e",2);
  path([[17,-64],[20,-51],[29,-45],[19,-42],[15,-45]],"#d79e7a","#9c6a53",1.5);
  line([[25,-48],[31,-46]],"#f7ccaa",2);
  line([[-1,-82],[13,-83],[25,-80]],"#ba8a72",1.4);line([[-4,-77],[12,-78]],"#c39077",1.2);
  path([[-17,-48],[-8,-41],[-9,-31],[-19,-38]],"#c28b71",null);
  line([[3,-31],[19,-29],[27,-32]],"#925d52",2.8);line([[8,-25],[22,-25]],"#f3c8ac",2);
  line([[25,-41],[30,-34],[28,-28]],"#b37a63",1.5);
 }else if(eisenkot){
  // Receding close crop, rounded temples, dark straight brows and fuller lower face.
  path([[-39,-66],[-38,-82],[-28,-96],[-9,-104],[16,-102],[34,-92],[42,-74],[36,-66],[30,-83],[14,-90],[-5,-91],[-25,-84],[-31,-65]],"#6c7075","#303740",3);
  path([[-25,-92],[-6,-99],[16,-97],[30,-89],[24,-86],[7,-91],[-12,-91]],"#babdc1",null);
  for(let i=0;i<9;i++){const x=-27+i*7;line([[x,-86-Math.sin(i/2)*8],[x+2,-90-Math.sin(i/2)*7]],"#d0d0cb",1.7)}
  ellipse(-34,-54,7,12,"#bd8569");ellipse(38,-52,6,11,"#cb9476");
  line([[-21,-67],[-8,-70],[2,-68]],"#433b36",5.5);line([[14,-67],[27,-65]],"#433b36",5.5);
  ellipse(-8,-61,8,4,"#f4e5d0");ellipse(22,-59,7,4,"#f4e5d0");ellipse(-5,-61,3,3,"#322f2a");ellipse(24,-59,2.8,3,"#322f2a");
  line([[-17,-55],[-7,-53],[1,-55]],"#bb886f",1.7);line([[17,-53],[28,-53]],"#b37d62",1.7);
  path([[10,-61],[17,-49],[27,-44],[17,-40],[8,-43]],"#d09b79","#986a52",1.6);ellipse(22,-44,3,1.6,"#8d5e48");
  ellipse(-18,-43,12,8,"#e9b190");ellipse(29,-42,8,7,"#dc9e7c");
  line([[-4,-29],[12,-27],[28,-30]],"#81594b",3.5);line([[0,-24],[14,-21],[25,-25]],"#f2c5a5",2);
  path([[-24,-27],[-10,-17],[14,-14],[30,-25],[21,-18],[-3,-14]],"#bd8d73",null);
  line([[-11,-80],[10,-81],[26,-77]],"#b8886c",1.5);
 }else{
  path([[-30,-76],[-27,-96],[0,-108],[27,-93],[29,-76],[5,-86],[-13,-82]],"#252a38","#111a2b",3);
  line([[-10,-67],[2,-69]],"#4b372d",4);line([[17,-66],[28,-65]],"#4b372d",4);
  ellipse(0,-60,3,4,"#202b3d");ellipse(23,-59,3,3,"#202b3d");line([[3,-30],[24,-30]],"#986453",2.5);
 }
 // Ears and jaw outlines remain different from the costume and never cover the eyes.
 if(!eisenkot){ellipse(-28,-55,5,10,"#c78d72");line([[-29,-59],[-26,-53],[-28,-50]],"#94644e",1.8)}
}
function fighter(x,y,side,t,a,age){
const blue=side==="blue",dir=blue?1:-1,main=blue?"#2377f7":"#f23e60",light=blue?"#79d7ff":"#ff9a74",dark=blue?"#163c95":"#91243e";
const name=String(state[side+"Name"]||"").toLowerCase(),bibi=/bibi|netanyahu|ביבי|נתניהו/.test(name),eisenkot=/eisenkot|איזנקוט|אייזנקוט/.test(name);
const skin=eisenkot?"#dda780":"#e7b594",outline="#12213a";
const att=a?.type!=="heal"&&a?.side===side&&age<660,hit=!!a&&a.type!=="heal"&&a.side!==side&&age>=258&&age<650;
const special=att&&a.power>=20,p=att?clamp(age/660,0,1):0,wind=att?Math.sin(Math.PI*Math.min(1,p*1.45)):0;
const punch=att?(p<.27?-.18*Math.sin(Math.PI*p/.27):p<.43?ease((p-.27)/.16):1-ease((p-.43)/.57)):0;
const recoil=hit?Math.sin(Math.PI*clamp((age-258)/392,0,1)):0;
const victory=["finished","intermission","paused"].includes(state.phase)&&state.winner===side;
const bounce=Math.sin(t/145+(blue?0:1.7))*3.5;
const knock=["finished","intermission","paused"].includes(state.phase)&&state[side+"Hp"]===0;
const fall=knock?ease((age-258)/650):0;
ctx.save();ctx.translate(x+dir*(punch*31-recoil*22),y+(eisenkot?6:bibi?-6:0)+(knock?0:bounce)+fall*76);ctx.scale(dir*(eisenkot ? 1.1 : bibi ? 0.96 : 1),eisenkot ? 0.96 : bibi ? 1.03 : 1);
if(knock){ctx.rotate(-1.35*fall);ctx.translate(-25*fall,20*fall)}
else ctx.rotate(-recoil*.18+wind*.08);
ellipse(0,143,67,11,"#07102688");
// feet and independently moving legs
const step=(knock?0:1)*Math.sin(t/240+(blue?0:Math.PI))*7;
limb([-22,70],[-31+step,106],[-40+step,137],"#263b60","#0a1731",19);
limb([22,70],[35-step,108],[49-step,137],"#263b60","#0a1731",19);
boxingBoot(-40+step,eisenkot,true);boxingBoot(49-step,eisenkot,false);
// Sculpted arcade shoulders, skin shading and singlet panels.
ellipse(-27,-10,eisenkot?29:21,eisenkot?28:24,"#bd866a");ellipse(27,-10,eisenkot?29:22,eisenkot?28:24,skin);
// torso and shorts
const jersey=ctx.createLinearGradient(-40,0,42,25);jersey.addColorStop(0,dark);jersey.addColorStop(.55,main);jersey.addColorStop(1,dark);
path(eisenkot?[[-43,-5],[-34,-34],[30,-34],[47,8],[40,71],[-40,71]]:[[-35,-5],[-22,-37],[21,-37],[38,5],[29,71],[-31,71]],jersey,"#091832",5);
if(eisenkot){line([[-31,-25],[-20,-7],[18,-7],[30,-25]],"#e9e5df",3);path([[-39,20],[-30,23],[-27,64],[-38,64]],"#f2dfcf",null);path([[30,17],[41,14],[36,65],[27,65]],"#84263c",null)}
else{line([[-20,-32],[-15,-6],[15,-6],[22,-31]],"#e6ce8c",3);path([[-30,7],[-24,4],[-19,52],[-26,52]],"#d9e7f5",null);line([[25,15],[23,48]],"#79b5e3",2)}
path([[-35,56],[34,56],[32,80],[-34,80]],dark,"#0c1731",4);
box(-32,51,64,9,eisenkot?"#e0e3e8":"#e6c879",3);
path([[-22,-26],[0,-17],[13,32],[-12,29]],"#ffffff24");
// Chest panels, piping, belt hardware and fabric folds.
path([[-29,-26],[-20,-35],[-14,24],[-27,47]],light,null);
path([[25,-29],[35,-8],[25,47],[14,33]],dark,null);
line([[-20,4],[-8,11],[12,11]],"#ffffff45",2);
line([[-27,62],[-5,65],[-7,78]],"#080f2855",3);
line([[24,63],[8,65],[11,78]],"#080f2855",3);
box(-9,50,18,11,eisenkot?"#8b253c":"#fff0b1",2);
// Character-specific face geometry and neck silhouette.
fighterHead(side,bibi,eisenkot);
// Chest-level guard: tucked elbows and gloves in front of the upper torso.
limb([-27,-13],[-33,28],[-6,-9],skin,outline,eisenkot?20:16);
ellipse(-6,-9,21,20,dark);ellipse(-11,-15,9,6,light);box(-20,1,29,10,"#e1e8f2",3);
// front arm: shoulder -> elbow -> glove, jab/uppercut
const elbow=[mix(36,62,punch),victory&&age>440?-56:mix(30,-42,punch)];
const glove=[mix(43,123,punch),victory&&age>440?-118:mix(-10,special?-105:-62,punch)];
limb([29,-15],elbow,glove,skin,outline,eisenkot?21:16);
ctx.save();ctx.translate(...glove);ctx.rotate(-.18-punch*.35);
ellipse(0,0,23,21,main);box(-18,7,30,12,dark,5);ellipse(7,-7,10,7,light);line([[-13,-11],[-2,-16],[9,-13]],"#ffffff60",2);box(-16,11,26,7,"#e1e8f2",2);ctx.restore();
ctx.restore();
}
// One scoreboard for the classic canvas and WebGL capture.
function scoreboard(){
 const he=state.language==="he",above=state.giftInfoPosition==="aboveNames";
 const mint="#61ebbb",ink="#f5f8ff";
 const text=(value,x,y,size,color=ink,align="center",width=240)=>{
  ctx.textAlign=align;ctx.direction=/[\u0590-\u05ff]/.test(value)?"rtl":"ltr";
  ctx.font="800 "+size+"px Arial,sans-serif";ctx.fillStyle=color;
  ctx.fillText(String(value),x,y,width);
 };
 ctx.save();
 const wide=state.streamFormat==="landscape";
 const start=wide?92:7,boardW=wide?776:526,boardH=wide?94:145;
 const grad=ctx.createLinearGradient(0,10,0,boardH+9);
 grad.addColorStop(0,"#17243b");grad.addColorStop(1,"#091120");
 box(start,9,boardW,boardH,"#43516c",8);box(start+1,10,boardW-2,boardH-2,grad,7);
 if(wide){
  const secs=roundSeconds(state);
  box(424,10,112,92,"#080f1f");
  text((he?"סיבוב ":"ROUND ")+state.round,480,40,14,"#b6c9e5","center",100);
  text(clockText(secs),480,76,30,"#fff","center",100);
 }else box(269,13,2,134,"#33435e");
 for(const [i,side] of ["blue","red"].entries()){
  const x=wide?94+i*442:9+i*263,hp=state[side+"Hp"],ratio=hp/state.maxHp;
  const inner=wide?318:251,tone=i?"#ff7082":"#60b8ff";
  box(x+5,10,inner,2,tone,1);
  const nameY=above?(wide?74:111):37,top=above?16:(wide?44:43);
  const photo=portraits[side],show=photo.complete&&photo.naturalWidth;
  const edge=he?x+inner-3:x+12,sign=he?-1:1;
  if(show){
   ctx.save();ctx.beginPath();ctx.arc(edge+sign*11,nameY-7,12,0,Math.PI*2);ctx.clip();
   ctx.drawImage(photo,edge+sign*11-12,nameY-19,24,24);ctx.restore();
  }
  text(fighterName(side),edge+(show?sign*30:0),nameY,20,ink,he?"right":"left",inner-(show?139:106));
  const score=state[side+"Score"];
  text(score+" "+(he?(score===1?"ניצחון":"ניצחונות"):(score===1?"WIN":"WINS")),he?x+11:x+inner-2,nameY-1,14,tone,he?"left":"right",83);
  const attacks=state[side+"AttackGifts"],heal=state[side+"HealGift"];
  const capacity=heal?3:4,slots=attacks.slice(0,capacity);
  if(heal)slots.push(heal);
  if(!slots.length)text(he?"אין מתנות משויכות":"No assigned gifts",x+inner/2+5,top+(wide?21:39),15,"#a7b8d4");
  const spacing=Math.min(97,(inner-5)/slots.length);
  slots.forEach((id,k)=>{
   const cx=x+inner/2+5+(k-(slots.length-1)/2)*spacing*sign;
   const iconX=wide?cx-sign*20:cx;
   const labelX=wide?cx+sign*15:cx;
   const radius=wide?15:17;
   giftIcon(id,iconX-radius,top,radius*2);
   text(id===heal?(he?"ריפוי":"Heal"):(he?"אגרוף":"Punch"),labelX,top+(wide?13:48),13,id===heal?mint:ink,"center",wide?43:spacing);
   text(giftRules.gifts.get(id).coins,labelX,top+(wide?29:65),14,"#ffdc92","center",wide?42:spacing-3);
   if(attacks.length>capacity&&k===capacity-1){
    box(iconX-11,top-3,23,14,"#203452",4);
    text("+"+(attacks.length-capacity),iconX,top+8,11,ink,"center",21);
   }
  });
  const barY=wide?84:130;
  text(hpText(hp)+" / "+hpText(state.maxHp),x+10,barY+9,13,ink,"left",65);
  const w=inner-82;
  box(x+81,barY,w,9,"#354259",4);
  if(hp)box(x+81+(he?w*(1-ratio):0),barY,w*ratio,9,ratio<=.2?"#ff625d":mint,4);
 }
 ctx.restore();
}
let stage,loading=false,failed=false;
function viewStatus(mode){
 if(canvas.dataset.renderer===mode)return;
 canvas.dataset.renderer=mode;
 if(parent!==window)parent.postMessage({type:"arena-renderer",fallback:mode==="fallback"},location.origin);
}
function fail3d(error){
 console.warn("Using 2D arena",error);
 failed=true;stage?.dispose();stage=null;
}
function arena(t){
 if(state.arenaView==="2d"){
  if(stage){stage.dispose();stage=null}
  failed=false;viewStatus("2d");
 }else if(!failed){
  if(stage){
   try{
    stage.draw(state,t);
    viewStatus("3d");
    return;
   }catch(error){fail3d(error)}
  }else if(!loading){
   loading=true;
   import("./arena3d.mjs").then(({createArena})=>{
    if(state.arenaView!=="2d")stage=createArena({ctx,fighterName,scoreboard,txt,box,playback});
   }).catch(fail3d).finally(()=>loading=false);
  }
 }
 if(failed)viewStatus("fallback");
 const {action:a,age}=loading&&!failed?{action:null,age:Infinity}:playback.frame(t,state.phase==="paused");
 if(a&&a.type==="gift"&&age>=258&&age<396){
  const shake=a.power>=20?8:3;ctx.translate(rnd(-shake,shake),rnd(-shake,shake));
 }
 classic(t,a,age);
 if(a&&a.type==="gift"&&age>=258&&age<660&&a.id!==lastBurstId){
  lastBurstId=a.id;burst(a.side==="blue"?315:225,a.power>=20?484:522,a.side,a.power>=20);
 }
}
function classic(t,a,age){
const wide=state.streamFormat==="landscape";
// Keep the fighter rig and effects in ring coordinates, and extend both
// sides of the crowd, canvas and ropes to fill the wider camera.
const left=wide?-210:0,right=540-left,width=right-left;
ctx.save();
if(wide)ctx.translate(210,-279);
const bg=ctx.createLinearGradient(0,wide?279:0,0,wide?819:960);
bg.addColorStop(0,"#060d20");bg.addColorStop(.52,"#162c56");bg.addColorStop(1,"#091126");
ctx.fillStyle=bg;ctx.fillRect(left-10,0,width+20,960);
glow(70,310,230,"#1b74ff55");glow(460,300,230,"#fa315b44");
for(let x=left+40;x<right;x+=77){glow(x,315,65,"#a7d6ff25");ellipse(x,315,8,8,"#cceaff")}
for(let row=0;row<5;row++){
 for(let i=0;i<width/35;i++){
  const x=left+12+i*35+row%2*17,y=374+row*28,lit=(i+row*3)%7===0;
  ellipse(x,y+16,14,12,lit?"#334973":"#0e1a39");
  ellipse(x,y,8,10,lit?"#526b96":"#152547");
 }
}
box(left,523,width,241,"#1b365d");
for(let i=0;i<3;i++)line([[left,539+i*53],[right,539+i*53]],"#bed7f3",5);
box(left,754,width,64,"#90a9cb");
for(let x=left;x<right;x+=54)line([[x,754],[x+25,818]],"#b9c9dc44",2);
if(!wide){
scoreboard();
txt((state.language==="he"?"סיבוב ":"ROUND ")+state.round,270,195,18,"#c6d7f1");
const rem=roundSeconds(state);
const clockLabel=rem===null?"∞":String(rem).padStart(2,"0");
const clockY=210;
box(204,clockY,132,62,"#070d1e",17);
if(["intermission","paused"].includes(state.phase)){txt(state.language==="he"?(state.phase==="paused"?"מושהה":"סיבוב הבא"):(state.phase==="paused"?"PAUSED":"NEXT ROUND"),270,clockY+17,12,"#bbcee8");txt(clockLabel,270,clockY+49,30,"#ffe4a1")}
else txt(clockLabel,270,clockY+44,38,"#ffe4a1");
}
fighter(165,590,"blue",t,a,age);fighter(377,590,"red",t,a,age);
if(a&&age<660){
 if(a.type==="heal"){const x=a.side==="blue"?165:377;glow(x,550,120,"#46e7a166");txt("+"+a.amount,x,485-age/15,32,"#83ffc4")}
 else if(age>=258&&age<530){const x=a.side==="blue"?310:230;glow(x,524,90,a.side==="blue"?"#38aaff99":"#ff5b6799");txt("−"+a.amount,x,510,32,"#fff0b3")}}

ctx.restore();
if(wide)scoreboard();
if(state.phase!=="running"){
ctx.save();
if(wide){ctx.translate(480,112);ctx.scale(.76,.76);ctx.translate(-270,0)}
const resultY=wide?0:289;box(45,resultY,450,state.phase==="intermission"?94:62,"#071329f2",18);
const result=state.winner?(state.winner==="draw"?(state.language==="he"?"תיקו!":"TIE!"):fighterName(state.winner==="blue"?"blue":"red")+(state.language==="he"?" ניצח!":" WON!")):(state.phase==="paused"?(state.language==="he"?"המשחק מושהה":"MATCH PAUSED"):(state.language==="he"?"מוכנים לקרב?":"READY TO FIGHT?"));
txt(result.slice(0,23),270,resultY+41,30,"#ffe69b");
if(state.phase==="intermission"){const next=Math.max(0,Math.ceil((state.nextRoundAt-Date.now())/1000));txt(state.language==="he"?"הסיבוב הבא בעוד "+next+"…":"NEXT ROUND IN "+next+"…",270,resultY+76,18,"#b8d8ff")}
ctx.restore()}
}
let lastFrame=0;
function draw(t){const dt=Math.min(2.5,(t-lastFrame)/16.67||1);lastFrame=t;
const wide=state.streamFormat==="landscape",pixelScale=parent===window?2:1;
const width=(wide?960:540)*pixelScale,height=(wide?540:960)*pixelScale;
if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
ctx.save();ctx.scale(pixelScale,pixelScale);ctx.save();
arena(t);ctx.restore();
if(wide)ctx.translate(210,-279);
for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=.22*dt;p.life-=dt;ctx.globalAlpha=clamp(p.life/p.max,0,1);ellipse(p.x,p.y,p.r,p.r,p.color);ctx.globalAlpha=1;if(p.life<=0)particles.splice(i,1)}
ctx.restore();
portrait("blue",state.blueImage);portrait("red",state.redImage);
requestAnimationFrame(draw)}
requestAnimationFrame(draw)}

// Static hosting fallback. The launcher runs the server clock.
renderControls();
if($("save"))setInterval(()=>{if(!clockReady||serverClock)return;const patch=tickMatch(state);if(patch){commit(patch);log(state.language==="he"?(patch.phase==="running"?"סיבוב חדש התחיל":"תוצאת הסיבוב נשמרה"):(patch.phase==="running"?"New round started":"Round result recorded"))}},150);


// The local server owns deadlines. Controller commands never overwrite newer rounds.
(async function relay(){
 const controller=!!$("save");let queue=Promise.resolve(),legacyPublishing=Promise.resolve();
 function adopt(next,force=false){
  const verified=normalizeState(next);
  if(!force&&verified.revision<=state.revision)return;
  state=verified;
  playback?.observe(state,force);
  if(controller){
   try{localStorage.setItem(KEY,JSON.stringify(state))}catch{}
   channel?.postMessage(state);
  }
  renderControls();
 }
 // Give an empty server (first start or restart) this dashboard's match.
 async function seed(){
  try{
   const response=await fetch("./api/state",{method:"POST",headers:{"Content-Type":"application/json","X-Boxing-Request":"1"},body:JSON.stringify(state),signal:AbortSignal.timeout(2000)});
   if(response.ok){
    const body=await response.json();adopt(body.state,true);
    if(body.settingsSaved===false)saveStatus("diskError");
    return true;
   }
   const current=await readRelay();if(current){adopt(current,true);return true}
  }catch{}
  return false;
 }
 async function readRelay(initial=false){const response=await fetch("./api/state",{cache:"no-store",signal:AbortSignal.timeout(2000)});if(!response.ok)throw Error();const body=await response.json();if(body.protocol!==KEY)throw Error();serverClock=body.clock==="server";
  // A cold launch gets the saved setup. An already open controller can
  // still recover its live match if only the launcher restarted.
  if(initial&&body.state===null&&body.savedSetup)adopt(body.savedSetup,true);
  return body.state===null?null:normalizeState(body.state)
 }
 try{
 const remote=await readRelay(true);
 if(controller&&serverClock){
  let lastSave=0;
  sendCommand=command=>{
   const saving=command.type==="settings"?++lastSave:0;
   if(saving)saveStatus("pending");
   queue=queue.catch(()=>{}).then(async()=>{
   const post=()=>fetch("./api/command",{method:"POST",headers:{"Content-Type":"application/json","X-Boxing-Request":"1"},body:JSON.stringify(command),keepalive:!!saving,signal:AbortSignal.timeout(3000)});
   let response=await post();
   // A restarted server starts empty. Reload this match into it, then retry the command once.
   if(!response.ok&&await readRelay().catch(()=>undefined)===null&&await seed())response=await post();
   if(!response.ok)throw Error();const body=await response.json();adopt(body.state);
   if(saving===lastSave&&saving)saveStatus(body.settingsSaved===false?"diskError":body.settingsSaved?"saved":"browser");
  }).catch(()=>{
   if(saving===lastSave&&saving)saveStatus("error");
   log(state.language==="he"?"הפעולה לא אושרה בשרת. בדקו שהשרת פועל":"Server did not confirm the action. Check the launcher.");
  })};
  if(remote)adopt(remote,true);
  else await seed();
 }else if(controller){
  // Old/static servers retain the browser clock as a development fallback.
  publishState=next=>{const snapshot=JSON.stringify(next);legacyPublishing=legacyPublishing.catch(()=>{}).then(async()=>{const response=await fetch("./api/state",{method:"POST",headers:{"Content-Type":"application/json","X-Boxing-Request":"1"},body:snapshot,signal:AbortSignal.timeout(2000)});if(!response.ok)throw Error()}).catch(()=>log(state.language==="he"?"סנכרון מקומי נכשל":"Local relay sync failed"))};
  if(remote)adopt(remote,true);else publishState(state);
 }else if(remote)adopt(remote,true);
 if(controller){fillSetup();refreshGiftControls(true)}
 clockReady=true;
 if(!controller||serverClock){async function poll(){try{const next=await readRelay();if(next)adopt(next);else if(controller&&next===null&&await seed())log(state.language==="he"?"השרת הופעל מחדש — המשחק שוחזר":"Server restarted — match restored")}catch{}setTimeout(poll,120)}poll()}
 }catch{clockReady=true}
})();
