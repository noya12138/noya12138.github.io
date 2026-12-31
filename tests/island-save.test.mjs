import test from "node:test";
import assert from "node:assert/strict";
import {createIslandWorld,FIXED_DT} from "../js/island-world.js";
import {createIslandPhysics} from "../js/island-physics.js";
import {ACTIVE_LAYOUT} from "../js/island-layout.js";
import {createIslandSave,encodeCheckpoint,decodeCheckpoint,SAVE_KEY,BACKUP_KEY} from "../js/island-save.js";
const same=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
const step=(w,n)=>{for(let i=0;i<n;i++)w.advance(FIXED_DT);};
function perturb(w){
  w.configure({season:"autumn",weather:"rain",intensity:"strong",time:"dusk"});
  w.intervene("rain",[-2,1],.8);w.intervene("wind",[2,2],.7);w.intervene("seed",[1,1],.9);
  w.intervene("stone",[-1,2],.9);w.intervene("leaf",[1.65,3.25],.9);
}
function memory(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};}
test("pure world checkpoint retains transitions, randomness, hydrology and fixed-step remainder",()=>{
  const a=createIslandWorld({seed:927});perturb(a);step(a,821);a.advance(.01);
  const saved=JSON.parse(JSON.stringify(a.saveState()));
  const b=createIslandWorld({seed:927,checkpoint:saved});
  same(b.saveState(),a.saveState());same(b.snapshot(),a.snapshot());
  step(a,1500);step(b,1500);same(b.saveState(),a.saveState());same(b.snapshot(),a.snapshot());
});
test("Rapier native snapshot restores loose items and deterministic continuation",async()=>{
  const a=createIslandWorld({seed:141,physics:await createIslandPhysics()});let b;
  try{perturb(a);step(a,600);a.configure({season:"winter",weather:"snow",intensity:"strong",time:"night"});step(a,311);a.intervene("stone",[-2,2],.8);a.advance(.012);
    const saved=JSON.parse(JSON.stringify(a.saveState()));
    b=createIslandWorld({seed:141,physics:await createIslandPhysics(),checkpoint:saved});
    same(b.snapshot(),a.snapshot());
    step(a,900);step(b,900);
    same(b.snapshot(),a.snapshot());
    same(b.saveState(),a.saveState());
    assert.ok(Math.abs(b.snapshot().ecology.waterError)<1e-8);assert.ok(Math.abs(b.snapshot().ecology.nError)<1e-9);
  }finally{a.dispose();b?.dispose();}
});
test("storage backup, damage detection, competing tabs and quota failure",()=>{
  const store=memory(),mock={snapshot:()=>({revision:rev,physics:{enabled:true}}),saveState:()=>({version:1,seed:1,core:{layout:ACTIVE_LAYOUT.id},physics:{fake:true},state:{revision:rev}})};let rev=0;
  const a=createIslandSave(store);a.accept(null,mock);assert.ok(a.save(mock).ok);const first=store.getItem(SAVE_KEY);rev++;assert.ok(a.save(mock).ok);assert.equal(store.getItem(BACKUP_KEY),first);
  const b=createIslandSave(store);assert.equal(b.options[0].checkpoint.state.revision,1);b.accept(b.options[0],mock);rev++;assert.ok(a.save(mock).ok);assert.equal(b.save(mock).ok,false);
  const latest=store.getItem(SAVE_KEY);store.setItem(SAVE_KEY,"broken");const recovered=createIslandSave(store);assert.equal(recovered.options[0].isBackup,true);recovered.accept(recovered.options[0],mock);rev++;assert.ok(recovered.save(mock).ok);
  assert.throws(()=>decodeCheckpoint(latest.replace(/checksum":"./,'checksum":"!')));
  store.setItem(SAVE_KEY,"bad");store.setItem(BACKUP_KEY,"bad");const damaged=createIslandSave(store);damaged.accept(null,mock);assert.equal(damaged.save(mock).ok,false);assert.equal(store.getItem(SAVE_KEY),"bad");
  const future=memory();future.setItem(SAVE_KEY,encodeCheckpoint({version:20,seed:1,core:{layout:ACTIVE_LAYOUT.id},physics:{}}));future.setItem(BACKUP_KEY,first);const older=createIslandSave(future);assert.equal(older.options.length,1);older.accept(older.options[0],mock);assert.equal(older.save(mock,{force:true}).ok,false);assert.equal(JSON.parse(JSON.parse(future.getItem(SAVE_KEY)).payload).version,20);
  const limited=memory();const save=createIslandSave(limited);save.accept(null,mock);assert.ok(save.save(mock).ok);const prior=limited.getItem(SAVE_KEY);limited.setItem=()=>{throw new Error("Quota");};rev++;assert.equal(save.save(mock).ok,false);assert.equal(limited.getItem(SAVE_KEY),prior);
});
test("invalid checkpoint is rejected",()=>{const a=createIslandWorld({seed:42});const c=a.saveState();c.field.pop();assert.throws(()=>createIslandWorld({seed:42,checkpoint:c}));});
