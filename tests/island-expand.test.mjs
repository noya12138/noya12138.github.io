import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {ACTIVE_LAYOUT} from '../js/island-layout.js';
import {createIslandWorld} from '../js/island-world.js';
import {createIslandPhysics} from '../js/island-physics.js';
import {classicExpansionSources,encodeCheckpoint,decodeCheckpoint} from '../js/island-save.js';
import {landWater,addLandWater,transferSoilWater} from '../js/island-aquatic-carbon.js';
test('direct soil transfer is exactly equivalent to explicit solute transport',()=>{
 for(const q of [0,.00001,.1,1,2]){const a={soilDIC:.01,soilDOC:.2,soilCH4:.03,soilDON:.04,soilAlk:.05,soilCa:.06,soilP:.07},b=structuredClone(a),x=structuredClone(a),y=structuredClone(b);addLandWater(b,'soil',landWater(a,'soil',q,1));transferSoilWater(x,y,q,1);assert.deepEqual(x,a);assert.deepEqual(y,b);}
});
test('classic native checkpoint expands without overwriting its history or source and replays exactly',{skip:!ACTIVE_LAYOUT.expanded},async()=>{
 const child=spawnSync(process.execPath,['--input-type=module','-e',`import {createIslandWorld} from './js/island-world.js';import {createIslandPhysics} from './js/island-physics.js';const w=createIslandWorld({seed:501,physics:await createIslandPhysics()});w.intervene('stone',[-2,2],.8);for(let i=0;i<90;i++)w.advance(1/30);console.log(JSON.stringify(w.saveState()));w.dispose();`],{env:{...process.env,ISLAND_LAYOUT:'compact'},encoding:'utf8',maxBuffer:12e6});assert.equal(child.status,0,child.stderr);const old=JSON.parse(child.stdout.trim().split('\n').at(-1)),original=JSON.stringify(old),encoded=encodeCheckpoint(old),store=new Map([['noya.island.checkpoint.v1','bad'],['noya.island.checkpoint.v1.backup',encoded]]);const sources=classicExpansionSources({getItem:k=>store.get(k)??null});assert.equal(sources.present,true);assert.equal(sources.options.length,1);assert.equal(sources.options[0].isBackup,true);assert.deepEqual(sources.options[0].checkpoint,old);
 let w,r;try{w=createIslandWorld({seed:old.seed,physics:await createIslandPhysics(),checkpoint:old,expandCompact:true});const cp=w.saveState(),s=w.snapshot();assert.equal(JSON.stringify(old),original);assert.equal(cp.field.length,688);assert.equal(cp.core.expansion.sourceCells,395);assert.equal(cp.core.expansion.addedCells,293);assert.equal(cp.state.stepCount,old.state.stepCount);assert.equal(s.physics.steps,old.physics.steps);assert.equal(cp.state.treeCarbon.length,5);assert.deepEqual(cp.state.treeCarbon.slice(0,2),old.state.treeCarbon);assert(s.core.audit.ok);
 const fields=new Map(cp.field.map(c=>[c.p.join(','),c]));for(const c of old.field){const got=fields.get(c.p.join(','));assert(got);for(const k of ['soilV','soilCarbon','nMass','groundV','cloudWater','relief'])assert.equal(got[k],c[k]);}
 const decoded=decodeCheckpoint(encodeCheckpoint(cp)).checkpoint;assert.deepEqual(decoded,cp);r=createIslandWorld({seed:cp.seed,physics:await createIslandPhysics(),checkpoint:decoded});assert.equal(JSON.stringify(r.saveState()),JSON.stringify(cp));for(let i=0;i<30;i++){w.advance(1/30);r.advance(1/30);}assert.equal(JSON.stringify(w.saveState()),JSON.stringify(r.saveState()));assert(w.snapshot().core.audit.ok);
 }finally{w?.dispose();r?.dispose();}
});
