// Server commands are asynchronous. Wait for the dashboard's confirmed
// snapshot before simulating the next click or inspecting local storage.
export async function waitForState(evaluate,predicate,message){
 const deadline=Date.now()+8000;
 while(Date.now()<deadline){
  const state=await evaluate('JSON.parse(localStorage.getItem("boxing-arena-v1"))');
  if(state&&predicate(state))return state;
  await new Promise(resolve=>setTimeout(resolve,60));
 }
 throw Error(message);
}
