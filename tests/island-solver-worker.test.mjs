import test from "node:test";
import assert from "node:assert/strict";
import {Worker} from "node:worker_threads";
import {createIslandWorld} from "../js/island-world.js";
import {createIslandPhysics} from "../js/island-physics.js";
import {MASTER_DT} from "../js/island-core.js";
import {createIslandSave,decodeCheckpoint,encodeCheckpoint,SAVE_KEY,BACKUP_KEY} from "../js/island-save.js";

function thread(){
 const url=new URL("../js/island-solver-worker.js",import.meta.url).href;
 const worker=new Worker('const {parentPort,workerData}=require("node:worker_threads");import(workerData).then(({createSolverRuntime})=>{const r=createSolverRuntime({post:m=>parentPort.postMessage(m)});parentPort.on("message",m=>r.handle(m));});',{eval:true,workerData:url});
 let seq=0;const pending=new Map();
 worker.on("message",m=>{if(m.type==="fatal"){for(const p of pending.values())p.reject(Error(m.error));pending.clear();return;}const p=pending.get(m.id);if(p){pending.delete(m.id);m.ok?p.resolve(m):p.reject(Error(m.error));}});
 worker.on("error",e=>{for(const p of pending.values())p.reject(e);pending.clear();});
 function call(type,data={}){return new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});worker.postMessage({id,type,...data});});}
 return {call,close:()=>worker.terminate()};
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const step=(w,n)=>{for(let i=0;i<n;i++)w.advance(MASTER_DT);};
function same(a,b){const x=JSON.stringify(a),y=JSON.stringify(b);if(x===y)return;let i=0;while(x[i]===y[i]&&i<x.length)i++;throw Error("Mismatch at "+i+" vs "+y.length+": "+x.slice(Math.max(0,i-100),i+110)+" != "+y.slice(Math.max(0,i-100),i+110));}

test("separate worker preserves Rapier, exact command order, checkpoints, and all five clock modes",async()=>{
 const w=createIslandWorld({seed:123,physics:await createIslandPhysics()}),remote=thread();let second;
 try{
  const init=await remote.call("init",{seed:123,checkpoints:[]});assert.equal(init.chosenIndex,-1);same(init.view,w.snapshot());
  for(const mode of ["normal","eightfold","sixtyfold","halfHourFast","accelerated"]){
   w.setTimeMode(mode);same((await remote.call("time",{mode})).view,w.snapshot());
   step(w,6);same((await remote.call("step",{count:6})).view,w.snapshot());
  }
  const values={season:"autumn",weather:"rain",intensity:"strong",time:"dusk"};
  w.configure(values,{immediate:true});same((await remote.call("climate",{values,immediate:true})).view,w.snapshot());
  const outcome=w.intervene("rain",[-2,1],.8);assert(outcome.ok);const r=await remote.call("influence",{kind:"rain",point:[-2,1],strength:.8,manualAdvance:true});same(r.outcome,outcome);w.advance(.2);same(r.view,w.snapshot());
  step(w,12);same((await remote.call("step",{count:12})).view,w.snapshot());
  const saved=await remote.call("save"),checkpoint=decodeCheckpoint(saved.encoded).checkpoint;same(checkpoint,w.saveState());assert.equal(saved.revision,w.snapshot().revision);assert(w.snapshot().core.audit.ok);
  second=thread();const restored=await second.call("init",{seed:1,checkpoints:[checkpoint]});assert.equal(restored.chosenIndex,0);same(restored.view,w.snapshot());step(w,6);same((await second.call("step",{count:6})).view,w.snapshot());
  const start=w.snapshot().stepCount;await second.call("running",{value:true});let actual=start;for(let i=0;i<30&&actual===start;i++){await sleep(40);const v=(await second.call("view",{})).view;actual=v.stepCount;}
  assert(actual>start);const paused=await second.call("running",{value:false});assert.equal(paused.diagnostics.running,false);await sleep(120);same((await second.call("view",{})).view,paused.view);
  step(w,paused.view.stepCount-start);same(paused.view,w.snapshot());same(decodeCheckpoint((await second.call("save")).encoded).checkpoint,w.saveState());
 }finally{w.dispose();await remote.close();await second?.close();}
});
test("worker encoded saves retain competing-tab guard, backup, and reject stale responses",()=>{
 const m=new Map(),store={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)},s=createIslandSave(store);
 const enc=rev=>encodeCheckpoint({version:19,seed:123,physics:{ok:true},state:{revision:rev}},rev+1);
 assert(s.commitEncoded(enc(5),5).ok);const first=m.get(SAVE_KEY);
 assert(s.commitEncoded(enc(4),4,{force:true}).skipped);assert.equal(m.get(SAVE_KEY),first);
 assert(s.commitEncoded(enc(6),6).ok);assert.equal(m.get(BACKUP_KEY),first);
 const newer=enc(7);m.set(SAVE_KEY,newer);assert(!s.commitEncoded(enc(8),8).ok);assert.equal(m.get(SAVE_KEY),newer);
});

test("client coalesces snapshot requests and does not rewind the latest committed view",async()=>{
 const {createSolverClient}=await import("../js/island-solver-client.js");
 const sent=[];const worker={postMessage:m=>sent.push(m),terminate(){}};
 const c=createSolverClient({workerFactory:()=>worker});
 const deliver=(m,revision)=>worker.onmessage({data:{type:"response",id:m.id,ok:true,view:{revision},diagnostics:{running:false}}});
 const init=c.init(123,[]);deliver(sent[0],1);await init;
 c.requestView();c.requestView();c.requestView();assert.equal(sent.length,2);
 const command=c.setTimeMode("normal");deliver(sent[2],3);await command;deliver(sent[1],2);
 await new Promise(r=>setTimeout(r,0));assert.equal(c.snapshot().revision,3);
 c.requestView();assert.equal(sent.length,4);deliver(sent[3],4);await new Promise(r=>setTimeout(r,0));assert.equal(c.snapshot().revision,4);
 c.dispose();
});
