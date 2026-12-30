import test from "node:test";
import assert from "node:assert/strict";
import {createIslandWorld} from "../js/island-world.js";
import {createCloudCycle} from "../js/island-cloud-cycle.js";
import {FUSION,VAPORIZATION} from "../js/island-transport.js";
import {conservationAccounts,createConservationAudit} from "../js/island-core.js";
const near=(a,b,tol)=>assert(Math.abs(a-b)<tol,`${a} != ${b}`);
test("liquid cloud condensation, virga and frozen precipitation transfer phase heat exactly once",()=>{
 const c=Array.from({length:3},(_,i)=>({p:[i*.6,0],height:0,temp:-5,airTemp:-7,airWater:.025,airHumidity:.8,windX:1,windZ:0,neighbors:[]}));
 for(let i=0;i<c.length;i++)c[i].neighbors=c.filter((_,j)=>Math.abs(i-j)===1);
 const model=createCloudCycle(c,.06);
 for(let i=0;i<100;i++)model.step(.2,{weather:{snow:.95,rain:0,cloud:.99,wind:.5,storm:.5},regional:{pressure:997},daylight:.2,season:"winter",time:i*.2,manual:true});
 const m=model.stats(),heat=c.reduce((s,x)=>s+x.airPhaseHeat,0);
 assert(m.condensed>0&&m.snow>0);
 near(heat,VAPORIZATION*(m.condensed-m.evaporated)+FUSION*m.snow,1e-5);
 near(m.error,0,1e-10);
});
test("moist enthalpy reconciles surface, boundary and cloud fluxes and migrates a legacy save",()=>{
 const seed=4812,w=createIslandWorld({seed});
 for(const [season,weather,time] of [["summer","rain","day"],["winter","snow","night"],["spring","clear","day"]]){
  w.configure({season,weather,time,intensity:"strong"},{immediate:true});
  for(let i=0;i<360;i++)w.advance(1/30);
  const s=w.snapshot(),e=s.ecology,m=e.moistEnergy;assert(s.core.audit.ok);
  near(m.vaporEnergy,e.vapor*VAPORIZATION,1e-6);near(m.vaporError,0,.02);near(m.phaseError,0,.02);
  assert(m.surfaceAndBoundaryInput>=0&&m.surfaceAndBoundaryOutput>=0&&m.dewHeat>=0);
 }
 const saved=w.saveState(),v=w.snapshot(),legacy=structuredClone(saved);
 delete legacy.hydrology.moistEnergyBase;delete legacy.hydrology.airField.frost;delete legacy.core.audit.peaks.vaporLatent;delete legacy.core.audit.peaks.cloudPhaseHeat;
 const r=createIslandWorld({seed,checkpoint:legacy}),restored=r.snapshot();
 near(restored.ecology.waterTotal,v.ecology.waterTotal,1e-10);near(restored.ecology.moistEnergy.vaporError,0,.02);assert(restored.core.audit.ok);
 const cp=r.saveState(),again=createIslandWorld({seed,checkpoint:cp});for(let i=0;i<30;i++){r.advance(1/30);again.advance(1/30);}assert.deepEqual(r.saveState(),again.saveState());
 const audited=conservationAccounts(r.snapshot().ecology);audited.cloudPhaseHeat.residual=25;const audit=createConservationAudit();audit.sample(30,audited);assert(audit.view(audited).currentFailed.includes("cloudPhaseHeat"));
 w.dispose();r.dispose();again.dispose();
});
