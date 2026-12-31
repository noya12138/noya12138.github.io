import test from "node:test";import assert from "node:assert/strict";
import {createIslandWorld} from "../js/island-world.js";
import {initTurf,advanceTurf,turfCarbon,turfAppearance,crownAppearance,turfTurnoverRates} from "../js/island-vegetation.js";
import {createCanopyMotion,canopyHinge} from "../js/island-motion.js";
import {rotatePoint} from "../js/island-materials.js";
const fixture=()=>({p:[0,0],grassHabitat:1,grassShoot:0,grassRoot:0,grassN:0,nMass:.05,soilCarbon:.08,soilTemp:22,moisture:.5,rootOxygen:.95,compaction:0,water:0,snow:0,sun:.9,freshLeafC:0,freshLeafN:0,agedLeafC:0,agedLeafN:0});
test("turf fixes carbon, consumes nitrogen and returns litter; roots survive cold, regrowth follows spring",()=>{
 const c=fixture(),air={c:1},hydro={takeN:(p,q)=>{const n=Math.min(c.nMass,q);c.nMass-=n;return n;},depositN:(p,q)=>{c.nMass+=q;},transpire:(_p,q)=>q},carbon={fix:q=>{const n=Math.min(air.c,q);air.c-=n;return n;},deposit:(p,q)=>p.soilCarbon+=q,respire:q=>air.c+=q};
 const beforeC=air.c+c.soilCarbon,beforeN=c.nMass;initTurf(c,hydro);const initial=c.grassShoot,step=(sec,light)=>{for(let i=0;i<sec*5;i++)advanceTurf(c,.2,light,hydro,carbon);};
 // Calibrated growth and turnover occur across calendar weeks, not two days.
 step(270,1);const lush=c.grassShoot;assert(lush>initial*1.25);const lushVisual=turfAppearance(c);
 Object.assign(c,{soilTemp:-4,snow:.8,water:.7,rootOxygen:.3,sun:.1});step(30*75,.1);const winter=c.grassShoot,root=c.grassRoot;assert(winter<lush*.55&&root>0);assert(turfAppearance(c).height<lushVisual.height*.4);
 Object.assign(c,{soilTemp:22,snow:0,water:0,rootOxygen:.95,sun:.9});step(470,1);assert(c.grassShoot>winter*2);assert(Math.abs(air.c+c.soilCarbon+turfCarbon(c)+c.freshLeafC+c.agedLeafC-beforeC)<1e-10);assert(Math.abs(c.nMass+c.grassN+c.freshLeafN+c.agedLeafN-beforeN)<1e-10);console.log({initial,lush,winter,regrowth:c.grassShoot,root});
});
test("live world conserves water, N and C including grass and migrates old grass-less checkpoint",()=>{
 const w=createIslandWorld({seed:109});w.configure({season:"spring",weather:"clear",time:"day"},{immediate:true});const first=w.snapshot(),before=first.ecology.grassCarbon;for(let i=0;i<900;i++)w.advance(1/30);const end=w.snapshot();assert(end.ecology.grassCarbon!==before);assert.equal(end.treeBiomass.length,first.treeBiomass.length);assert(Math.abs(end.ecology.waterError)<1e-8&&Math.abs(end.ecology.nError)<1e-8&&Math.abs(end.ecology.carbon.error)<1e-8);
 const cp=w.saveState();assert.equal(cp.version,19);const r=createIslandWorld({seed:cp.seed,checkpoint:cp});assert.deepEqual(r.saveState(),cp);
 // The historical v6 format only existed on the original compact layout.
 if(first.core.region.cellCount!==395){w.dispose();r.dispose();return;}
 // A true v6-style state has grass carbon and N in the pre-existing soil pools.
 cp.version=6;for(const c of cp.field){c.soilCarbon+=c.grassShoot+c.grassRoot;c.nMass+=c.grassN;delete c.grassShoot;delete c.grassRoot;delete c.grassN;delete c.grassHabitat;}
 const migrated=createIslandWorld({seed:cp.seed,checkpoint:cp});const m=migrated.snapshot();assert(m.ecology.grassCarbon>0);assert(Math.abs(m.ecology.nError)<1e-8&&Math.abs(m.ecology.carbon.error)<1e-8);console.log({before,after:end.ecology.grassCarbon,migrated:m.ecology.grassCarbon,nError:m.ecology.nError,cError:m.ecology.carbon.error});w.dispose();r.dispose();migrated.dispose();
});
test("woody growth changes crown dimensions and leaf count, scaled branch joint remains attached",()=>{
 const s={winter:0,autumn:0,leafFall:0},small=crownAppearance({leaf:.002,stem:.20},s,1,0,false),large=crownAppearance({leaf:.03,stem:.50},s,1,0,false);assert(large.width>small.width&&large.height>small.height&&large.fill>small.fill);
 const frozen=crownAppearance({leaf:.0001,stem:.50},{winter:1,autumn:0,leafFall:0},1,0,false);assert(frozen.fill<large.fill*.05);
 const p=[.018,.65,-.027],scale=[large.width,large.height,large.width],{q,offset}=canopyHinge(p,.05,-.06,scale);const a=rotatePoint(p.map((x,i)=>x*scale[i]),q).map((x,i)=>x+offset[i]);assert(Math.hypot(...a.map((x,i)=>x-p[i]))<1e-12);
});
test("calm trunk remains almost fixed, strong wind bends gradually by species, gust is bounded",()=>{
 const steady=(i,strength)=>{const m=createCanopyMotion(i);let peak=0;for(let j=0;j<=180;j++){const a=m.sample(j/30,{strength,windX:4,windZ:1,shake:j===120?1:0});if(j>30)peak=Math.max(peak,Math.hypot(a.x,a.z));}return peak;};
 const calm=steady(0,.15),breeze=steady(0,.40),strong=steady(0,1),deciduous=steady(1,1);assert(calm<.012&&breeze<strong*.4&&deciduous>strong&&deciduous<.12);console.log({calm,breeze,strong,deciduous});
});

test("calendar turnover distinguishes moderate water limits and severe injury; senescence enters organic litter",()=>{
 const healthy=turfTurnoverRates({soilTemp:14,leafTemp:14,availableWater:1}),moderate=turfTurnoverRates({soilTemp:14,leafTemp:14,availableWater:.55}),dry=turfTurnoverRates({soilTemp:14,leafTemp:14,availableWater:0}),anoxic=turfTurnoverRates({soilTemp:14,leafTemp:14,oxygen:0}),covered=turfTurnoverRates({soilTemp:1,leafTemp:-9,snow:1}),bare=turfTurnoverRates({soilTemp:1,leafTemp:-9,snow:0});
 assert(Math.abs(healthy.shoot-10/460)<1e-12);assert.equal(healthy.root,1/220);assert.deepEqual(moderate,healthy);assert(dry.shoot>healthy.shoot&&anoxic.root>healthy.root&&covered.shoot<bare.shoot);
 const c=fixture();c.grassShoot=.006;c.grassRoot=.004;c.grassN=.0005;c.sun=0;c.soilTemp=14;c.airTemp=14;c.plantAvailableWater=.55;c.rootOxygen=1;
 const C0=turfCarbon(c)+c.soilCarbon,N0=c.grassN+c.nMass,initialMineral=c.nMass;let respiration=0;
 const hydro={takeN:()=>0,depositN:()=>{throw Error("senescence cannot immediately mineralize N");},transpire:()=>0};const carbon={fix:()=>0,respire:q=>respiration+=q,deposit:(c,q)=>c.soilCarbon+=q};
 for(let i=0;i<150*7;i++)advanceTurf(c,.2,0,hydro,carbon);
 assert(c.freshLeafC>0&&c.agedLeafC>0&&c.freshLeafN>0&&c.agedLeafN>0);assert.equal(c.nMass,initialMineral);assert(Math.abs(turfCarbon(c)+c.soilCarbon+c.freshLeafC+c.agedLeafC+respiration-C0)<1e-12);assert(Math.abs(c.nMass+c.grassN+c.freshLeafN+c.agedLeafN-N0)<1e-12);
});
