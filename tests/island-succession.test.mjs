
import test from "node:test";import assert from "node:assert/strict";
import {createIslandWorld,islandResidents,pondFactor,free,terrainHeight} from "../js/island-world.js";
import {makeResidents,residentViews} from "../js/island-residents.js";
import {treePhenology,biomassTotal} from "../js/island-biology.js";
import {initSoilLife,advanceSoilLife,spreadGroundLife,soilLifeC,soilLifeN} from "../js/island-soil-life.js";
import {turfCarbon} from "../js/island-vegetation.js";
import {surfaceWaterSample,wetLandCells,WATER_VISIBLE} from "../js/island-surface-water.js";
test("resident entry/exit opacity varies continuously over shoreline segments; absent off island",()=>{
 const p=islandResidents.plans[0],r=makeResidents(islandResidents.plans,0);
 for(const d of [.65,.45,.25,.08]){r[0].distance=p.length-d;const o=residentViews(r,islandResidents.plans)[0];assert(o.visible&&o.arrival>0&&o.arrival<=1);}
 let last=1;for(let d=.65;d>0;d-=.02){r[0].distance=p.length-d;const a=residentViews(r,islandResidents.plans)[0].arrival;assert(a<=last+1e-9);last=a;}
 r[0].distance=p.length;assert.equal(residentViews(r,islandResidents.plans)[0].visible,false);
});
test("reserve-powered budburst after leafless winter transfers carbon without creating it",()=>{
 const b={leaf:.58,root:.35,stem:.35,reserve:.28,fruit:0},initial=biomassTotal(b);let litter=0;
 for(let i=0;i<400;i++)litter+=treePhenology(b,.2,{winter:1,temp:-5}).litter;
 assert(b.leaf<.03);const winter=b.leaf;
 for(let i=0;i<200;i++)litter+=treePhenology(b,.2,{winter:0,temp:16}).litter;
 assert(b.leaf>winter*10&&b.leaf>.25);assert(Math.abs(biomassTotal(b)+litter-initial)<1e-10);
 const old={leaf:0,root:.25,stem:.3,reserve:.005,fruit:0},base=biomassTotal(old);for(let i=0;i<300;i++)treePhenology(old,.2,{temp:18});assert(old.leaf>.02);assert(Math.abs(biomassTotal(old)-base)<1e-10);
});
test("microbial growth/death, moss spread, seed colonization share conserved carbon and N",()=>{
 const make=i=>({i,j:0,p:[i,0],grassHabitat:1,grassShoot:i===0?.008:0,grassRoot:i===0?.005:0,grassN:i===0?.013/18:0,soilCarbon:.08,nMass:.032,soilTemp:19,moisture:.64,rootOxygen:.9,compaction:0,water:0,snow:0,sun:.35,neighbors:[]});
 const a=make(0),b=make(1),cells=[a,b];a.neighbors=[b];b.neighbors=[a];let air=.5;
 const hydro={takeN:(p,q)=>{const c=cells[p[0]],n=Math.min(c.nMass,q);c.nMass-=n;return n;},depositN:(p,q)=>cells[p[0]].nMass+=q,transpire:(_p,q)=>q},carbon={fix:q=>{const m=Math.min(air,q);air-=m;return m;},deposit:(c,q)=>c.soilCarbon+=q,respire:q=>air+=q};
 const total=()=>air+cells.reduce((s,c)=>s+c.soilCarbon+turfCarbon(c)+soilLifeC(c),0),nitrogen=()=>cells.reduce((s,c)=>s+c.nMass+c.grassN+soilLifeN(c),0),C0=total(),N0=nitrogen();
 cells.forEach(c=>initSoilLife(c,hydro));a.mossC+=b.mossC;a.mossN+=b.mossN;b.mossC=b.mossN=0;a.grassSeedC+=b.grassSeedC;a.grassSeedN+=b.grassSeedN;b.grassSeedC=b.grassSeedN=0;
 const initial=a.microbeC;
 for(let i=0;i<1050;i++){for(const c of cells)advanceSoilLife(c,.2,1,hydro,carbon);spreadGroundLife(cells,.2,i,hydro,carbon);}
 assert(b.grassShoot>.0002&&b.mossC>0&&a.microbeC!==initial);assert(Math.abs(total()-C0)<1e-10&&Math.abs(nitrogen()-N0)<1e-10);console.log("Colonized bare soil",b.grassShoot,b.mossC,"Microbes",a.microbeC);
});
test("hydraulic water mesh responds to new irregular hollows only when storage exists",()=>{
 const p=[-2.7,.3],i=9,j=9,c={p,i,j,height:.10,surfaceV:0,iceV:0,pondCell:false},grid=(a,b)=>a===i&&b===j?c:null,eligible=()=>true;
 assert.equal(surfaceWaterSample(grid,...p,.09,eligible).alpha,0);
 c.height=.04;c.surfaceV=.0108;let wet=surfaceWaterSample(grid,...p,.04,eligible);assert(wet.depth>.025&&wet.alpha>.5);
 assert.equal(surfaceWaterSample(grid,...p,.16,eligible).alpha,0);
 assert.equal(surfaceWaterSample(grid,...p,.04,()=>false).alpha,0);
 assert.deepEqual(wetLandCells([c],eligible),[c]);c.surfaceV=0;assert.equal(surfaceWaterSample(grid,...p,.04,eligible).alpha,0);
});
test("actual v10 checkpoint seeds soil life from existing stores, preserves budgets and five identities",()=>{
 const w=createIslandWorld({seed:87}),cp=w.saveState(),base=w.snapshot().ecology;
 cp.version=10;cp.state.residentRouteVersion=2;cp.state.residents=cp.state.residents.slice(0,5);
 for(const c of cp.field){c.soilCarbon+=soilLifeC(c);c.nMass+=soilLifeN(c);for(const k of ["microbeC","microbeN","mossC","mossN","grassSeedC","grassSeedN"])delete c[k];}
 const r=createIslandWorld({seed:cp.seed,checkpoint:cp}),v=r.snapshot();assert.equal(v.residents.length,20);assert(v.ecology.soilLife.microbeC>0);assert(Math.abs(v.ecology.carbon.total-base.carbon.total)<1e-9&&Math.abs(v.ecology.nTotal-base.nTotal)<1e-9);assert(Math.abs(v.ecology.carbon.error)<1e-9&&Math.abs(v.ecology.nError)<1e-9);
 for(let i=0;i<600;i++)r.advance(1/30);const final=r.snapshot().ecology;assert(Math.abs(final.carbon.error)<1e-8&&Math.abs(final.nError)<1e-8&&Math.abs(final.waterError)<1e-8);
 const copy=createIslandWorld({seed:cp.seed,checkpoint:r.saveState()});assert.deepEqual(copy.saveState(),r.saveState());w.dispose();r.dispose();copy.dispose();
});

test("storm water accumulates in a new eroded hollow away from legacy puddles, with conserved water and sediment",()=>{
 const a=createIslandWorld({seed:902}),cp=a.saveState(),cell=cp.field.filter(c=>free(c.p)&&pondFactor(c.p)>1.5&&c.p[0]>0&&c.p[1]>1&&c.erodible>0).sort((a,b)=>Math.hypot(a.p[0]-3.3,a.p[1]-2.7)-Math.hypot(b.p[0]-3.3,b.p[1]-2.7))[0],idx=cp.field.indexOf(cell);
 cell.height=cell.baseHeight-.1;cell.relief=cell.meshRelief=-.1;cp.state.terrainRevision++;cp.hydrology.sedimentExport+=.1*.36;
 const w=createIslandWorld({seed:cp.seed,checkpoint:cp});assert.equal(w.snapshot().fieldCells[idx].surfaceDepth,0);w.configure({season:"summer",weather:"storm",intensity:"strong",time:"auto"},{immediate:true});
 // Give the physically limited storm a complete simulated day; the previous forced daytime 2/3-day experiment infiltrated the rain into unsaturated soil.
 for(let i=0;i<900;i++)w.advance(1/30);const v=w.snapshot(),q=v.fieldCells[idx],neighbors=v.fieldCells.filter(c=>Math.abs(c.i-q.i)+Math.abs(c.j-q.j)===1);
 // The new surface solver permits infiltration and routing: test actual visible puddling, not an arbitrary 12.5 cm depth.
 assert(q.surfaceDepth>2*WATER_VISIBLE&&q.surfaceDepth>Math.max(...neighbors.map(c=>c.surfaceDepth))*2&&v.ecology.puddleCells>3);
 assert(wetLandCells(v.fieldCells,free).some(c=>c.i===q.i&&c.j===q.j));const grid=(i,j)=>v.fieldCells.find(c=>c.i===i&&c.j===j);assert(surfaceWaterSample(grid,...q.p,q.height,free).alpha>0);assert(Math.abs(v.ecology.waterError)<1e-8&&Math.abs(v.ecology.sedimentError)<1e-10);a.dispose();w.dispose();
});
test("herbaceous clonal reproduction establishes new coordinates using parent C and N",()=>{
 const a=createIslandWorld({seed:113}),cp=a.saveState();
 const parent=cp.state.worldItems.find(o=>o.stage==="planted");parent.species="clover";parent.growth=.72;parent.plantAge=9;parent.quality=.90;parent.nextSpread=0;parent.stress=.01;
 const b=parent.biomass;const move=Math.min(b.leaf*.40,.025);b.leaf-=move;b.reserve+=move;
 const w=createIslandWorld({seed:cp.seed,checkpoint:cp});w.configure({season:"summer",weather:"cloudy",intensity:"light",time:"day"},{immediate:true});let offspring=null;
 for(let i=0;i<1500;i++){w.advance(1/30);if(i%30===0){offspring=w.snapshot().worldItems.find(o=>o.origin==="vegetative");if(offspring)break;}}
 assert(offspring&&offspring.id!==parent.id&&Math.hypot(offspring.p[0]-parent.p[0],offspring.p[1]-parent.p[1])>.35);const v=w.snapshot().ecology;assert(Math.abs(v.carbon.error)<1e-8&&Math.abs(v.nError)<1e-8);a.dispose();w.dispose();
});
