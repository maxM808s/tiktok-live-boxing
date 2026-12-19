// Each overlay advances effects on frames it can actually draw. A slow GPU
// must still show contact, even when the server has already applied damage.
export function createGiftPlayback(){
 const queue=[];
 let lastId,roundStart,action=null,age=0,lastFrame;
 function observe(state,initial=false){
  const next=state.action;
  if(roundStart!==state.startedAt||!next){
   queue.length=0;action=null;lastId=undefined;roundStart=state.startedAt;
  }
  if(!next||next.id===lastId)return;
  if(initial){
   // Opening or reloading an overlay must not replay the previous combo.
   lastId=next.id;
   return;
  }
  if(state.phase==='paused')return;
  if(state.blueHp===0||state.redHp===0){
   // Keep the decisive punch and fall inside the result announcement.
   queue.length=0;action=null;
   queue.push(next);
  }else{
   const history=state.previousActions||[];
   const first=history.findIndex(item=>item.id===lastId)+1;
   queue.push(...history.slice(first),next);
   // Stay close to live play during a flood. All gifts have already scored.
   if(queue.length>6)queue.splice(0,queue.length-6);
  }
  lastId=next.id;
 }
 function frame(t,paused){
  const dt=Math.max(0,t-(lastFrame??t));
  lastFrame=t;
  if(!paused){
   if(action){
    const speed=1+Math.min(queue.length,4)*.35;
    age+=Math.min(65,dt*speed);
    if(age>=(queue.length?570:940))action=null;
   }
   if(!action&&queue.length){
    action=queue.shift();
    age=0;
   }
  }
  return {action,age:action?age:Infinity};
 }
 return {observe,frame};
}
