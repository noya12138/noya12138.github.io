import test from 'node:test';
import assert from 'node:assert/strict';
import {pondTurbulentFlux,pondVaporExchange} from '../js/island-environment.js';
import {WORLD} from '../js/island-core.js';
import {WATER_CP,VAPORIZATION} from '../js/island-transport.js';
import {createIslandWorld} from '../js/island-world.js';
const near=(a,b,t=1e-9)=>assert(Math.abs(a-b)<t,`${a} != ${b}`);
test('bulk lake evaporation independently reproduces the USGS transfer law in SI',()=>{
 const p={airTemp:20,surfaceTemp:20,humidity:.5,wind:3,pressurePa:101325},f=pondTurbulentFlux(p);
 // 20 C saturation pressure approximately 2338 Pa; USGS CE=0.0015.
 const es=2338,ea=1169,rho=(101325-.378*ea)/(287.05*293.15),q=e=>.622*e/(101325-.378*e),expected=rho*.0015*3*(q(es)-q(ea));
 near(f.vaporKgM2S,expected,2e-7);near(f.sensibleWm2,0);
 const volume=pondVaporExchange(f,100/WORLD.lengthMeters**2,30,{surfaceTemp:20});
 near(volume*WORLD.volumeM3/100*1000,f.vaporKgM2S*86400,1e-9);
 assert(volume*WORLD.volumeM3/100*1000>2&&volume*WORLD.volumeM3/100*1000<5);
 near(pondTurbulentFlux({...p,humidity:1}).vaporKgM2S,0);
 near(pondTurbulentFlux({...p,wind:0}).vaporKgM2S,0);
 near(pondTurbulentFlux({...p,wind:6}).vaporKgM2S,2*f.vaporKgM2S);
 const cold=pondTurbulentFlux({...p,surfaceTemp:5});assert(cold.vaporKgM2S<0&&cold.sensibleWm2>0);
 const warm=pondTurbulentFlux({...p,surfaceTemp:30});assert(warm.vaporKgM2S>f.vaporKgM2S&&warm.sensibleWm2<0);
});
test('finite storage limits evaporation and condensation without crossing equilibrium',()=>{
 const f=pondTurbulentFlux({airTemp:20,surfaceTemp:25,humidity:.5,wind:12}),cap=WATER_CP*.0001;
 const q=pondVaporExchange(f,1,30,{surfaceTemp:25,capacity:cap});
 assert(q>0);near(q*VAPORIZATION,(25-f.equilibriumTemp)*cap,1e-7);
 const d=pondTurbulentFlux({airTemp:20,surfaceTemp:5,humidity:.95,wind:12}),v=pondVaporExchange(d,1,30,{surfaceTemp:5,capacity:cap});
 assert(v<0);near(-v*VAPORIZATION,(d.equilibriumTemp-5)*cap,1e-7);
 near(pondVaporExchange(f,0,30,{surfaceTemp:25}),0);
});
test('pond water and actual latent cooling reconcile with radiation, sensible heat, phase and deposition',()=>{
 const w=createIslandWorld({seed:1818});
 for(const [season,weather,time] of [['summer','clear','day'],['winter','snow','night'],['spring','rain','day']]){
  w.configure({season,weather,time,intensity:'strong'},{immediate:true});
  for(let i=0;i<450;i++)w.advance(1/30);
  const s=w.snapshot(),e=s.ecology,p=e.pondEnergy;
  assert(s.core.audit.ok);near(p.error,0,.02);near(e.pondBudget.error,0,1e-8);
  near(p.evaporation,e.pondBudget.evaporation*VAPORIZATION,.02);near(e.airHeat.pondPairError,0,.02);
 }
 const cp=w.saveState(),legacy=structuredClone(cp);
 legacy.hydrology.pondEnergy.liquid+=legacy.hydrology.pondEnergy.evaporation;delete legacy.hydrology.pondEnergyConvention;
 const r=createIslandWorld({seed:cp.seed,checkpoint:legacy});near(r.snapshot().ecology.pondEnergy.error,0,.02);
 for(let i=0;i<30;i++){w.advance(1/30);r.advance(1/30);}
 near(w.snapshot().ecology.pondEnergy.liquid,r.snapshot().ecology.pondEnergy.liquid,.02);
 const saved=r.saveState(),r2=createIslandWorld({seed:saved.seed,checkpoint:saved});assert.deepEqual(r2.saveState(),saved);
 w.dispose();r.dispose();r2.dispose();
});
