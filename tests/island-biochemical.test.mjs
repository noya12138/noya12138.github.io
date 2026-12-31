import test from "node:test";
import assert from "node:assert/strict";
import {makeColumns} from "../js/island-column.js";
import {BIO} from "../js/island-biochemical.js";
const close=(e,t=1e-6)=>assert(Math.abs(e)<t,JSON.stringify(e));
const check=w=>{for(const a of Object.values(w.ledger.audit().conserved))close(a.residual,Math.max(1e-8,Math.abs(a.initial)*1e-12));w.domainCheck();};
test("actual absorbed canopy light makes chemical energy, carbon and oxygen atoms move stoichiometrically",()=>{
 const w=makeColumns({count:1,initialTemp:20,humidity:.2,waterDepths:{root:.15},biology:{plantC:.1,mineralN:.01,mineralP:.002}}),f=w.ledger.fields,c0=f.plantC[0],air=f.co2C[0],o=f.o2[0],chem=f.plantChemical[0];
 const b=w.ledger.save(),i=b.schema.findIndex(s=>s.name==="leafRadiation"),q=new Float64Array(b.schema.length);q[i]=100000;w.ledger.step([{from:-1,to:0,port:"sun",q}]);w.bio.photosynthesize(300);
 const gain=f.plantC[0]-c0;assert(gain>0);close(f.co2C[0]-air+gain);close(f.o2[0]-o-gain*BIO.oxygenPerC);close(f.plantChemical[0]-chem-gain*BIO.chemicalJPerKgC,1e-7);assert(f.rootWater[0]<150);close(f.leafRadiation[0]);check(w);
});
test("N or P starvation prevents fixation without inventing energy or suppressing incoming light heat",()=>{
 const w=makeColumns({count:1,initialTemp:20,humidity:.2,waterDepths:{root:.15},biology:{plantC:.1,mineralN:0,mineralP:.001}}),f=w.ledger.fields,c=f.plantC[0],h=f.airH[0],a=w.ledger.save(),q=new Float64Array(a.schema.length);q[a.schema.findIndex(s=>s.name==="leafRadiation")]=10000;w.ledger.step([{from:-1,to:0,port:"sun",q}]);w.bio.photosynthesize(300);assert.equal(f.plantC[0],c);close(f.airH[0]-h-10000);check(w);
});
test("senescence moves the same carbon nutrients water and chemical stock; actual respiration consumes O2 and releases heat",()=>{
 const w=makeColumns({count:1,initialTemp:20,humidity:.5,waterDepths:{root:.15},biology:{plantC:.3,litterC:.2,mineralN:.02,mineralP:.005}}),f=w.ledger.fields,c=f.plantC[0],total=c+f.litterC[0],chem=f.plantChemical[0]+f.litterChemical[0],o=f.o2[0],h=f.rootH[0];w.bio.turnover(86400*10);assert(f.plantC[0]<c);close(f.plantC[0]+f.litterC[0]-total);close(f.plantChemical[0]+f.litterChemical[0]-chem);w.bio.respire(86400*5);const used=total-f.plantC[0]-f.litterC[0];assert(used>0);close(f.o2[0]-o+used*BIO.oxygenPerC);assert(f.rootH[0]>h);check(w);
});
test("living batched columns survive repeated day/night energy and mass exchange, exact restart",()=>{
 const o={count:6,initialTemp:16,humidity:.5,waterDepths:{surface:.004,root:.13},biology:{plantC:.25,litterC:.2,mineralN:.02,mineralP:.002}},w=makeColumns(o),forcing={regionalTemp:18,regionalRH:.45,shortwave:500,longwave:-50,windSpeed:2};for(let d=0;d<8;d++)for(let t=0;t<16;t++){w.advanceBatch(1800,{...forcing,shortwave:t<8?500:0});check(w);}
 const f=w.ledger.fields;assert(f.plantC[0]>0);assert(f.plantChemical[0]>0);assert.notEqual(f.plantC[0],.25);const b=makeColumns(o);b.ledger.restore(w.ledger.save());for(const x of [w,b])x.advanceBatch(300,forcing);assert.deepEqual(b.ledger.save(),w.ledger.save());
});
