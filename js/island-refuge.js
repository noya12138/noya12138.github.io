import {CALENDAR_RATE} from "./island-core.js?v=0.1.11.1";
import {FUSION,VAPORIZATION} from "./island-transport.js?v=0.1.11.1";

// A natural, roofless ground nest is distinct from the residents' occasional
// exposed water/grain supply station. The nest has no rigid obstacle, electricity
// or separate rain interception. Quantities remain reference-equivalent.
export const REFUGE=Object.freeze({p:Object.freeze([4.2,3.3]),radius:.35,supplyP:Object.freeze([4.55,2.50]),supplyRadius:.40,waterCapacity:.0012,foodCapacity:.014,waterDelivery:.00042,foodDelivery:.0045,grainCN:30,heatCapacity:18000,conductance:.85});
export const REFUGE_PARTS=Object.freeze([]);
const CP=4.18e6,CI=2.1e6;
export function initRefuge(){return {roofWater:0,roofSnow:0,roofInput:0,roofRunoff:0,roofSnowSlide:0,water:0,foodC:0,foodN:0,enthalpy:0,heatInitial:0,heatElectric:0,heatSupply:0,heatAmbient:0,heatDrink:0,heatEvap:0,waterImported:0,waterDrunk:0,waterEvaporated:0,foodImportedC:0,foodImportedN:0,foodEatenC:0,foodEatenN:0,foodSpoiledC:0,foodSpoiledN:0,serviceDay:-1,lastReturns:0,services:0};}
export function refugePhase(r){const latent=FUSION*r.water;if(r.enthalpy>=0)return {temperature:r.enthalpy/(REFUGE.heatCapacity+CP*r.water),liquid:r.water,ice:0};if(r.enthalpy>=-latent){const ice=Math.min(r.water,-r.enthalpy/FUSION);return {temperature:0,liquid:r.water-ice,ice};}return {temperature:(r.enthalpy+latent)/(REFUGE.heatCapacity+CI*r.water),liquid:0,ice:r.water};}
export function refugeView(r){const p=refugePhase(r);return {...r,...p,heatError:r.enthalpy-r.heatInitial-r.heatElectric-r.heatSupply-r.heatAmbient+r.heatDrink+r.heatEvap,waterError:r.water-r.waterImported+r.waterDrunk+r.waterEvaporated,foodCError:r.foodC-r.foodImportedC+r.foodEatenC+r.foodSpoiledC,foodNError:r.foodN-r.foodImportedN+r.foodEatenN+r.foodSpoiledN,roofError:r.roofWater+r.roofSnow-r.roofInput+r.roofRunoff+r.roofSnowSlide};}
export function validRefuge(r){if(!r||!Object.keys(initRefuge()).every(k=>Number.isFinite(r[k])))return false;const p=refugeView(r);return r.roofWater>=0&&r.roofSnow>=0&&r.water>=0&&r.water<=REFUGE.waterCapacity+1e-12&&r.foodC>=0&&r.foodC<=REFUGE.foodCapacity+1e-12&&r.foodN>=0&&r.services>=0&&Number.isInteger(r.serviceDay)&&Number.isInteger(r.lastReturns)&&r.lastReturns>=0&&p.temperature>=-60&&p.temperature<=80&&["waterError","foodCError","foodNError","roofError"].every(k=>Math.abs(p[k])<1e-8)&&Math.abs(p.heatError)<.02;}
// Trade supplies enter only after a completed off-island resident trip, no
// more than once per active calendar day; absent residents cannot refill.
export function serviceRefuge(r,{returns,day,cold,dry=false,ambient=10,waterInput,foodInput}){const arrived=returns>r.lastReturns;r.lastReturns=returns;if(!arrived||(!cold&&!dry)||day<=r.serviceDay)return false;
 const q=Math.min(REFUGE.waterDelivery,REFUGE.waterCapacity-r.water),c=cold?Math.min(REFUGE.foodDelivery,REFUGE.foodCapacity-r.foodC):0,n=c/REFUGE.grainCN;
 if(q>0){waterInput(q);r.water+=q;r.waterImported+=q;const h=CP*q*Math.max(0,Math.min(40,ambient));r.enthalpy+=h;r.heatSupply+=h;}
 if(c>0){foodInput(c,n);r.foodC+=c;r.foodN+=n;r.foodImportedC+=c;r.foodImportedN+=n;}
 r.serviceDay=day;r.services++;return true;
}
// Retained only for clearing historic intercepted precipitation from old
// checkpoints. New landscape rainfall lands normally on soil, not this ledger.
export function interceptRefugeRoof(r,rain,snow){r.roofWater+=rain;r.roofSnow+=snow;r.roofInput+=rain+snow;}
export function stepRefuge(r,dt,{ambient,wind=0,humidity=.65,rain=0,snow=0,exchangeAir=()=>{},evaporate=()=>{},spoil=()=>{},roofDrain=()=>{}}){
 const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
 // Transfer any old roof stock exactly once to exposed ground. A natural nest
 // cannot retain rain on a nonexistent canopy; this conserves old checkpoints.
 if(r.roofWater||r.roofSnow){const runoff=r.roofWater,slide=r.roofSnow;r.roofWater=0;r.roofSnow=0;r.roofRunoff+=runoff;r.roofSnowSlide+=slide;roofDrain(runoff,slide);}
 // The open station exchanges heat with outdoor air; the nest is not a heater.
 // Cooling/freezing is inevitable without ambient energy, even after a delivery.
 const t=dt*CALENDAR_RATE,p=refugePhase(r),targetH=ambient>=0?(REFUGE.heatCapacity+CP*r.water)*ambient:-FUSION*r.water+(REFUGE.heatCapacity+CI*r.water)*ambient;
 const dh=targetH-r.enthalpy,q=Math.sign(dh)*Math.min(Math.abs(dh),t*REFUGE.conductance*(1+.65*clamp(wind))*Math.abs(ambient-p.temperature));r.enthalpy+=q;r.heatAmbient+=q;exchangeAir(-q);
 // Sub-grid bowl precipitation collection is not resolved independently;
 // all precipitation is delivered to land. Finite bowl evaporation responds
 // to humidity/wind and is limited by liquid water and sensible/latent energy.
 const after=refugePhase(r),e=Math.min(after.liquid,dt*.0000007*Math.max(0,after.temperature/10)*(1-clamp(humidity))*(1+1.6*clamp(wind)),Math.max(0,r.enthalpy)/(VAPORIZATION+CP*Math.max(0,after.temperature)));
 if(e>0){const h=e*(VAPORIZATION+CP*after.temperature);r.water-=e;r.waterEvaporated+=e;r.enthalpy-=h;r.heatEvap+=h;evaporate(e);}
 // Exposed grain weathers, spoils faster in wet air and rain, and returns
 // conserved C/N to the local soil. It is not an inexhaustible food source.
 const wetStress=1+3*clamp(rain)+1.5*clamp(snow)+1.2*clamp(humidity);
 const decay=Math.min(r.foodC,dt*.000025*r.foodC*Math.max(.15,1+after.temperature/20)*wetStress),n=r.foodC>0?Math.min(r.foodN,r.foodN*(decay/r.foodC)):0;
 if(decay>0){r.foodC-=decay;r.foodN-=n;r.foodSpoiledC+=decay;r.foodSpoiledN+=n;spoil(decay,n);}
}
export function drinkRefuge(r,request,accept){const p=refugePhase(r),q=accept(Math.max(0,Math.min(p.liquid,request)));if(q>0){const h=CP*q*Math.max(0,p.temperature);r.water-=q;r.waterDrunk+=q;r.enthalpy-=h;r.heatDrink+=h;}return q;}
export function eatRefuge(r,request){const c=Math.max(0,Math.min(r.foodC,request)),n=r.foodC>0?Math.min(r.foodN,r.foodN*(c/r.foodC)):0;r.foodC-=c;r.foodN-=n;r.foodEatenC+=c;r.foodEatenN+=n;return {c,n};}
