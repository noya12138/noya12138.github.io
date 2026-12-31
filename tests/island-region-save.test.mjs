import test from "node:test";
import assert from "node:assert/strict";
import {packRegionalCheckpoint,unpackRegionalCheckpoint,encodeRegionalRecord,decodeRegionalRecord} from "../js/island-region-save.js";
import {makeColumns} from "../js/island-column.js";
import {ISLAND_VERSION} from "../js/island-version.js";
function fixture(){const w=makeColumns({count:9,initialTemp:15,waterDepths:{root:.12}});w.advanceBatch(60,{regionalTemp:17,regionalRH:.6,shortwave:100,longwave:-40});return {version:ISLAND_VERSION,seed:12138,count:9,time:60,intervals:1,enableBeams:true,ledger:w.ledger.save({typed:true}),beams:{x:[],z:[]}};}
test("binary exact Float64 save, settings, corruption rejection and gzip replay",async()=>{
 const cp=fixture(),settings={season:"spring",time:"auto"},raw=packRegionalCheckpoint(cp,settings),out=unpackRegionalCheckpoint(raw);
 assert.deepEqual(out.checkpoint,cp);assert.deepEqual(out.settings,settings);const corrupt=raw.slice();corrupt[corrupt.length-17]^=1;assert.throws(()=>unpackRegionalCheckpoint(corrupt),/checksum/);
 const record=await encodeRegionalRecord(cp,settings);assert.deepEqual((await decodeRegionalRecord(record)).checkpoint,cp);
 const w=makeColumns({count:9,initialTemp:15,waterDepths:{root:.12}});w.ledger.restore(out.checkpoint.ledger);assert.deepEqual(w.ledger.save({typed:true}),cp.ledger);
});

test("pre-release version rejects every old-format checkpoint",()=>{const cp=fixture();assert.match(ISLAND_VERSION,/^0\.\d+\.\d+\.\d+$/);assert.throws(()=>packRegionalCheckpoint({...cp,version:2}),/Invalid/);assert.throws(()=>packRegionalCheckpoint({...cp,version:"0.0.0.1"}),/Invalid/);});
