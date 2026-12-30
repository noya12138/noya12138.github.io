import test from 'node:test';
import assert from 'node:assert/strict';
import {ROOT_HYDRAULICS,rootHydraulicState,rootAquiferExchange,createGroundwater} from '../js/island-water-cycle.js';
import {WORLD,SOIL_PROFILE,rootWaterVolume,aquiferWaterVolume} from '../js/island-core.js';
import {createIslandWorld} from '../js/island-world.js';
const near=(a,b,t=1e-9)=>assert(Math.abs(a-b)<t,`${a} != ${b}`);
const A=9,rootCapacity=A*SOIL_PROFILE.rootDepthM*SOIL_PROFILE.rootPorosity,groundCapacity=A*SOIL_PROFILE.aquiferDepthM*SOIL_PROFILE.specificYield;
const props={areaM2:A,seconds:576,rootCapacity,groundCapacity,groundWater:groundCapacity*.5};
const rootAt=theta=>A*SOIL_PROFILE.rootDepthM*theta;
test('USDA loam hydraulic benchmark and monotone Mualem-van Genuchten retention',()=>{
 const sat=rootHydraulicState(SOIL_PROFILE.rootPorosity),mid=rootHydraulicState(.25),dry=rootHydraulicState(.15);
 near(sat.pressureHeadM,0);near(sat.conductivityMS*8640000,24.96,1e-8);
 const {alphaPerM,n,conductivityMS}=ROOT_HYDRAULICS,m=1-1/n,theta=.25,se=(theta-.05)/(.45-.05);
 const pressure=-((se**(-1/m)-1)**(1/n))/alphaPerM,k=conductivityMS*Math.sqrt(se)*(1-(1-se**(1/m))**m)**2;
 near(mid.pressureHeadM,pressure,1e-12);near(mid.conductivityMS,k,1e-14);
 assert(dry.pressureHeadM<mid.pressureHeadM&&dry.conductivityMS<mid.conductivityMS&&mid.conductivityMS<sat.conductivityMS);
 near(rootHydraulicState(.05).conductivityMS,0);
});
test('head-driven root transfer reproduces Darcy flux in SI, reverses at equilibrium and respects finite stores',()=>{
 const d=.3+.8,{alphaPerM,n}=ROOT_HYDRAULICS,m=1-1/n,se=(1+(alphaPerM*d)**n)**(-m),theta=.05+.4*se;
 const q0=rootAquiferExchange({...props,rootWater:rootAt(theta)});near(q0,0,1e-12);
 const wet=rootAt(.35),dry=rootAt(.16),f=rootHydraulicState(.35),q=rootAquiferExchange({...props,rootWater:wet});
 near(q,f.conductivityMS*(d+f.pressureHeadM)/d*A*props.seconds,1e-11);
 assert(q>0&&rootAquiferExchange({...props,rootWater:dry})<0);
 assert(rootAquiferExchange({...props,rootWater:wet,compaction:1})<q);
 near(rootAquiferExchange({...props,rootWater:dry,groundWater:0}),0);
 near(rootAquiferExchange({...props,rootWater:rootAt(.40),groundWater:groundCapacity}),0);
 near(rootAquiferExchange({...props,rootWater:wet,rootIce:wet}),0);
 const frozen=rootAquiferExchange({...props,rootWater:wet,groundIce:props.groundWater});near(frozen,0);
 for(const rootWater of [wet,dry]){const v=rootAquiferExchange({...props,rootWater,seconds:86400*365});
  assert(v!==0);const after={...props,rootWater:rootWater-v,groundWater:props.groundWater+v};
  assert(after.rootWater>=0&&after.rootWater<=rootCapacity&&after.groundWater>=0&&after.groundWater<=groundCapacity);
  const next=rootAquiferExchange(after);assert(v*next>=-1e-12);near(after.rootWater+after.groundWater,rootWater+props.groundWater);
 }
});
test('independent aquifer mass budget follows real recharge, capillary flow and pond transfer',()=>{
 const w=createIslandWorld({seed:1919});
 for(const [season,weather,time] of [['summer','storm','day'],['summer','clear','day'],['winter','snow','night'],['spring','rain','day']]){
  w.configure({season,weather,time,intensity:'strong'},{immediate:true});
  for(let i=0;i<450;i++)w.advance(1/30);
  const s=w.snapshot(),g=s.ecology.groundwater;
  assert(s.core.audit.ok);near(g.budget.stock,g.volume);near(g.budget.error,0,1e-8);assert(g.budget.input>=0&&g.budget.output>=0);
 }
 let s=w.snapshot();// In two variable-weather days a new, initially empty vadose store may retain recharge.
 assert(s.ecology.groundwater.vadose.rootIn>0&&s.ecology.groundwater.leakage>0&&s.ecology.groundwater.vadose.volume>0);
 const cp=w.saveState(),legacy=structuredClone(cp);delete legacy.hydrology.groundwater.budget;delete legacy.hydrology.groundwater.overflow;delete legacy.hydrology.groundwater.migrationIn;delete legacy.core.audit.peaks.groundwaterWater;
 const r=createIslandWorld({seed:cp.seed,checkpoint:legacy});const b=r.snapshot().ecology.groundwater.budget;near(b.initial,b.stock);near(b.error,0);
 const saved=r.saveState(),r2=createIslandWorld({seed:saved.seed,checkpoint:saved});assert.deepEqual(r2.saveState(),saved);
 for(let i=0;i<30;i++){r.advance(1/30);r2.advance(1/30);}assert.deepEqual(r.saveState(),r2.saveState());w.dispose();r.dispose();r2.dispose();
});
