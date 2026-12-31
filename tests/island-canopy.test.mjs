import test from "node:test";import assert from "node:assert/strict";
import {CELL_M2,opticalDepth,interceptLayer,crownCoverage,carbonCapacity,partitionRootBudget} from "../js/island-canopy.js";
import {createIslandWorld} from "../js/island-world.js";
const near=(a,b)=>assert(Math.abs(a-b)<1e-10,`${a} != ${b}`);
test("layered Beer-Lambert optics conserve incident photons; no night fixation, no double capture",()=>{
 const a=interceptLayer(500,[{depth:1},{depth:2}]),b=interceptLayer(a.remaining,[{depth:3}]);
 near(a.shares[0]+a.shares[1]+b.absorbed+b.remaining,500);
 near(a.shares[1],2*a.shares[0]);assert(b.remaining>=0&&a.remaining>0);
 near(carbonCapacity(0,"tree"),0);assert(carbonCapacity(100,"tree")<carbonCapacity(500,"tree"));
 near(interceptLayer(500,[{depth:0}]).remaining,500);assert(opticalDepth(.01,"tree",CELL_M2)>0);
 assert(crownCoverage([0,0],[0,0],1)===1&&crownCoverage([0,0],[2,0],.3)===0);
});
test("root quotas partition both energy-limited vapor flux and shallow donor water without order priority",()=>{
 const a=partitionRootBudget(12,6,[3,1,2]),b=partitionRootBudget(12,6,[2,3,1]);
 near(a.total.reduce((n,v)=>n+v),12);near(a.shallow.reduce((n,v)=>n+v),6);
 assert.deepEqual(a.total,[6,2,4]);assert.deepEqual(a.shallow,[3,1,2]);assert.deepEqual(b.total,[4,6,2]);assert.deepEqual(partitionRootBudget(4,8,[0,0,0]).total,[0,0,0]);
});
test("native canopy, soil exposure, and root budgets conserve resources and replay",()=>{
 const w=createIslandWorld({seed:2711});let r;
 try{w.configure({season:"summer",weather:"clear",time:"day"},{immediate:true});for(let i=0;i<96;i++)w.advance(1/30);
 const s=w.snapshot(),fields=w.saveState().field;
 assert(s.ecology.radiation.canopyIncident>0&&s.ecology.radiation.canopyAbsorbed>0&&s.ecology.radiation.canopyAbsorbed<=s.ecology.radiation.canopyIncident);
 assert(fields.some(c=>c.treeLightCapacity>0));assert(fields.some(c=>c.rootDemand[2]>0&&c.rootDemand[0]>0));
 for(const c of fields){assert(c.canopyAbsorbed<=c.canopyIncident+1e-9);assert(c.vegetationCover>=0&&c.vegetationCover<=1);assert(c.rootQuota.every(v=>v>=0));assert(c.rootQuota.reduce((a,b)=>a+b,0)<=c.transpirationBudget+1e-10);assert(c.rootShallow.every((v,i)=>v>=0));}
 const cp=w.saveState();r=createIslandWorld({seed:cp.seed,checkpoint:cp});assert.deepEqual(r.saveState(),cp);
 for(let i=0;i<30;i++){w.advance(1/30);r.advance(1/30);}assert.deepEqual(w.saveState(),r.saveState());assert(w.snapshot().core.audit.ok);
 w.configure({time:"night"},{immediate:true});for(let i=0;i<12;i++)w.advance(1/30);assert(w.snapshot().ecology.radiation.canopyIncident<1e-10);assert(w.snapshot().core.audit.ok);
 }finally{w.dispose();r?.dispose();}
});
