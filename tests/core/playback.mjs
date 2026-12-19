import assert from 'node:assert/strict';
import {createGiftPlayback} from '../../web/js/playback.mjs';

const play=createGiftPlayback();
const state={startedAt:1000,phase:'running',redHp:200,blueHp:300};
const gift=id=>({id,at:1000,type:'gift',side:'blue'});
const observe=(id,previous=[])=>play.observe({...state,action:gift(id),previousActions:previous.map(gift)});

// The previous poll missed two gifts. Equal timestamps are not duplicates.
observe('3',['1','2']);
observe('3',['1','2']);
let t=8000;
assert.deepEqual(play.frame(t,false),{action:gift('1'),age:0});
let seen=[];
for(let i=0;i<48;i++){
 const {action,age}=play.frame(t+=500,false);
 if(action&&age>=180&&age<245)seen.push(action.id);
}
assert.deepEqual(seen,['1','2','3']);
observe('4',['1','2','3']);
assert.equal(play.frame(t+=10,false).action.id,'4');
assert.equal(play.frame(t+=1000,true).age,0);
observe('5');
play.observe({...state,redHp:0,phase:'intermission',action:gift('6')});
assert.equal(play.frame(t+=50,false).action.id,'6');
play.observe({...state,startedAt:2000,action:null});
assert.equal(play.frame(t+=50,false).action,null);
play.observe({...state,action:gift('7')},true);
observe('7');
assert.equal(play.frame(t+=50,false).action,null);
console.log('PASS: missed polls, duplicate snapshots, slow frames, pause, KO priority, round reset and reload.');
