import test from "node:test";import assert from "node:assert/strict";
import {createIslandWorld} from "../js/island-world.js";
import {createIslandPhysics} from "../js/island-physics.js";
import {createIslandRuntime} from "../js/island-runtime.js";
import {ACTIVE_LAYOUT} from "../js/island-layout.js";
import {RENDER_FIELD_KEYS} from "../js/island-performance.js";
import {decodeCheckpoint,createIslandSave,encodeCheckpoint,SAVE_KEY,BACKUP_KEY} from "../js/island-save.js";
import {createHash} from "node:crypto";
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
test("lightweight projection preserves every selected field and complete checkpoint exactly",()=>{
 const w=createIslandWorld({seed:231});try{
  for(let i=0;i<4;i++){const before=hash(w.saveState()),a=w.snapshot(),b=w.renderSnapshot();assert.equal(b,w.renderSnapshot());assert.equal(a,w.snapshot());const {fieldCells:af,...ar}=a,{fieldCells:bf,...br}=b;assert.deepEqual(ar,br);assert.equal(af.length,bf.length);
   for(let j=0;j<af.length;j++){assert.deepEqual(Object.keys(bf[j]),RENDER_FIELD_KEYS);for(const k of RENDER_FIELD_KEYS)assert.deepEqual(bf[j][k],af[j][k]);}
   assert(JSON.stringify(b).length<JSON.stringify(a).length*.45);assert.equal(hash(w.saveState()),before);w.advance(.2);
  }
 }finally{w.dispose();}
});
test("independent runtime preserves fixed-step native physics, commands, saves and deterministic restore",async()=>{
 const seed=987,layout=ACTIVE_LAYOUT.id,rt=createIslandRuntime(),direct=createIslandWorld({seed,physics:await createIslandPhysics()});let resumed;
 try{const init=await rt.dispatch("init",{layout,seed});assert.equal(init.chosen,-1);assert.deepEqual(init.frame,direct.renderSnapshot());
  const values={season:"summer",weather:"rain",time:"day"},options={immediate:true};direct.configure(values,options);await rt.dispatch("configure",{values,options});
  const p=[-2,2],strength=.4,kind="rain";assert.deepEqual((await rt.dispatch("intervene",{kind,p,strength,reduced:false})).result,direct.intervene(kind,p,strength));
  for(let i=0;i<12;i++){direct.advance(.1);const r=await rt.dispatch("advance",{delta:.1});assert.deepEqual(r.frame,direct.renderSnapshot());}
  const v=direct.renderSnapshot();assert.equal((await rt.dispatch("frame",{revision:v.revision})).frame,null);assert(v.core.audit.ok);
  const p1=await rt.dispatch("save"),cp=decodeCheckpoint(p1.raw).checkpoint;assert.equal(hash(cp),hash(direct.saveState()));assert.equal(p1.revision,cp.state.revision);
  resumed=createIslandRuntime();const restored=await resumed.dispatch("init",{layout,seed,options:[cp]});assert.equal(restored.chosen,0);// JSON checkpoints represent -0 as 0; compare the canonical saved/view bytes.
  assert.equal(hash(restored.frame),hash(v));const next=await resumed.dispatch("advance",{delta:.1});direct.advance(.1);assert.equal(hash(next.frame),hash(direct.renderSnapshot()));assert.equal(hash(decodeCheckpoint((await resumed.dispatch("save")).raw).checkpoint),hash(direct.saveState()));
 }finally{direct.dispose();rt.dispose();resumed?.dispose();}
});
test("prepared encoded checkpoints keep tab conflict, backup and stale-revision protection",()=>{
 const m=new Map(),store={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)},world={snapshot:()=>({revision:0,physics:{enabled:true}})};
 const cp=rev=>encodeCheckpoint({version:19,seed:3,core:{layout:ACTIVE_LAYOUT.id},physics:{fake:true},state:{revision:rev}},1000+rev);
 const s=createIslandSave(store);s.accept(null,world);assert(s.savePrepared(cp(1),1).ok);const first=m.get(SAVE_KEY);assert(s.savePrepared(cp(2),2).ok);assert.equal(m.get(BACKUP_KEY),first);const second=m.get(SAVE_KEY);
 assert(s.savePrepared(cp(1),1,{force:true}).skipped);assert.equal(m.get(SAVE_KEY),second);
 const rival=createIslandSave(store);rival.accept(rival.options[0],{snapshot:()=>({revision:2})});assert(s.savePrepared(cp(3),3).ok);assert(!rival.savePrepared(cp(4),4).ok);
});
