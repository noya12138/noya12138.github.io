import test from "node:test";
import assert from "node:assert/strict";
import {POND_BED,pondBedExchange} from "../js/island-water-cycle.js";
import {createIslandWorld} from "../js/island-world.js";
const near=(a,b,t=1e-9)=>assert(Math.abs(a-b)<t,`${a} != ${b}`);
test("pond bed resistance gives finite disconnected leakage, reversible connected flow and no draw from a dry pond",()=>{
 const p={stageM:1,bedM:0,groundHeadM:-3,areaM2:50,seconds:86400},q=pondBedExchange(p),rate=-q/50*1000;
 assert(q<0&&rate>=2.5&&rate<=15); // FAO natural clayey-loam seepage range, representative scenario only
 near(pondBedExchange({...p,groundHeadM:-30}),q);
 near(pondBedExchange({...p,groundHeadM:.9}),-pondBedExchange({...p,groundHeadM:1.1}));
 near(pondBedExchange({...p,stageM:0}),0);
 assert(pondBedExchange({...p,stageM:0,groundHeadM:.1})>0);
 near(pondBedExchange({...p,areaM2:100}),2*q);
 assert(Math.abs(pondBedExchange({...p,conductivityMS:POND_BED.conductivityMS/2}))<Math.abs(q));
});
test("published FAO daily volume example converts 14 mm/day over 1500 m2 to 21 m3/day",()=>{
 // Hydraulic unit-gradient benchmark, not a fit to an observed pond site.
 const q=pondBedExchange({stageM:1,bedM:0,groundHeadM:.7,areaM2:1500,seconds:86400,conductivityMS:.014/86400,thicknessM:.30,aquiferPathM:0});
 near(q,-21);
});
test("world independently closes pond mass across rain, runoff, groundwater, evaporation and melt and resumes exactly",()=>{
 const seed=1717,w=createIslandWorld({seed});
 for(const [season,weather] of [["summer","rain"],["winter","snow"],["spring","clear"]]){
  w.configure({season,weather,intensity:"strong"},{immediate:true});for(let i=0;i<450;i++)w.advance(1/30);
  const v=w.snapshot(),e=v.ecology,b=e.pondBudget;assert(v.core.audit.ok);near(b.stock,e.pondVolume);near(b.error,0,1e-8);assert(b.areaDays>=0&&b.seepageMmDay>=0);
 }
 const s=w.snapshot();assert(s.ecology.pondBudget.precipitation>0&&s.ecology.pondBudget.seepage>0);
 const cp=w.saveState(),r=createIslandWorld({seed,checkpoint:cp});assert.deepEqual(r.saveState(),cp);for(let i=0;i<30;i++){w.advance(1/30);r.advance(1/30);}assert.deepEqual(r.saveState(),w.saveState());r.dispose();w.dispose();
});
