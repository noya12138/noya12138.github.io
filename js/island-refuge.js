import {CALENDAR_RATE} from "./island-core.js?v=layout-26";
import {FUSION,VAPORIZATION} from "./island-transport.js?v=layout-26";

// One insulated dwelling beside the settlement: a bounded drinking bowl,
// dry grain tray and thermostatic electric heat. Units are reference-equivalent.
export const REFUGE=Object.freeze({p:Object.freeze([0,.62]),radius:.35,waterCapacity:.0012,foodCapacity:.014,waterDelivery:.00042,foodDelivery:.0045,grainCN:30,heatCapacity:18000,conductance:.40,heaterPower:12,target:10,roofSnowMax:.012});
// Shared obstacle geometry for navigation, Rapier and WebGL. Open front faces soil path.
export const REFUGE_PARTS=Object.freeze([
 {kind:"wall",x:0,y:.27,z:-.40,w:1.10,h:.54,d:.065},
 {kind:"wall",x:-.52,y:.27,z:0,w:.065,h:.54,d:.80},
 {kind:"wall",x:.52,y:.27,z:0,w:.065,h:.54,d:.80},
 {kind:"roof",x:0,y:.59,z:0,w:1.19,h:.075,d:.94}
].map(Object.freeze));
const CP=4.18e6,CI=2.1e6;
export function initRefuge(){return {roofWater:0,roofSnow:0,roofInput:0,roofRunoff:0,roofSnowSlide:0,water:0,foodC:0,foodN:0,enthalpy:0,heatInitial:0,heatElectric:0,heatSupply:0,heatAmbient:0,heatDrink:0,heatEvap:0,waterImported:0,rainCaptured:0,heatRain:0,waterDrunk:0,waterEvaporated:0,foodImportedC:0,foodImportedN:0,foodEatenC:0,foodEatenN:0,foodSpoiledC:0,foodSpoiledN:0,serviceDay:-1,lastReturns:0,services:0};}
export function refugePhase(r){const latent=FUSION*r.water;if(r.enthalpy>=0)return {temperature:r.enthalpy/(REFUGE.heatCapacity+CP*r.water),liquid:r.water,ice:0};if(r.enthalpy>=-latent){const ice=Math.min(r.water,-r.enthalpy/FUSION);return {temperature:0,liquid:r.water-ice,ice};}return {temperature:(r.enthalpy+latent)/(REFUGE.heatCapacity+CI*r.water),liquid:0,ice:r.water};}
export function refugeView(r){const p=refugePhase(r);return {...r,...p,heatError:r.enthalpy-r.heatInitial-r.heatElectric-r.heatSupply-r.heatRain-r.heatAmbient+r.heatDrink+r.heatEvap,waterError:r.water-r.waterImported-r.rainCaptured+r.waterDrunk+r.waterEvaporated,foodCError:r.foodC-r.foodImportedC+r.foodEatenC+r.foodSpoiledC,foodNError:r.foodN-r.foodImportedN+r.foodEatenN+r.foodSpoiledN,roofError:r.roofWater+r.roofSnow-r.roofInput+r.roofRunoff+r.roofSnowSlide};}
export function validRefuge(r){if(!r||!Object.keys(initRefuge()).every(k=>Number.isFinite(r[k])))return false;const p=refugeView(r);return r.roofWater>=0&&r.roofSnow>=0&&r.water>=0&&r.water<=REFUGE.waterCapacity+1e-12&&r.foodC>=0&&r.foodC<=REFUGE.foodCapacity+1e-12&&r.foodN>=0&&r.services>=0&&Number.isInteger(r.serviceDay)&&Number.isInteger(r.lastReturns)&&r.lastReturns>=0&&p.temperature>=-60&&p.temperature<=80&&["waterError","foodCError","foodNError","roofError"].every(k=>Math.abs(p[k])<1e-8)&&Math.abs(p.heatError)<.02;}
// Trade supplies enter only after a completed off-island resident trip, no
// more than once per active calendar day; absent residents cannot refill.
export function serviceRefuge(r,{returns,day,cold,dry=false,waterInput,foodInput}){const arrived=returns>r.lastReturns;r.lastReturns=returns;if(!arrived||(!cold&&!dry)||day<=r.serviceDay)return false;
 const q=Math.min(REFUGE.waterDelivery,REFUGE.waterCapacity-r.water),c=cold?Math.min(REFUGE.foodDelivery,REFUGE.foodCapacity-r.foodC):0,n=c/REFUGE.grainCN;
 if(q>0){waterInput(q);r.water+=q;r.waterImported+=q;const h=CP*q*10;r.enthalpy+=h;r.heatSupply+=h;}
 if(c>0){foodInput(c,n);r.foodC+=c;r.foodN+=n;r.foodImportedC+=c;r.foodImportedN+=n;}
 r.serviceDay=day;r.services++;return true;
}
export function interceptRefugeRoof(r,rain,snow){r.roofWater+=rain;r.roofSnow+=snow;r.roofInput+=rain+snow;}
export function stepRefuge(r,dt,{ambient,day,sun=0,heatEnabled=true,exchangeAir=()=>{},evaporate=()=>{},spoil=()=>{},roofDrain=()=>{}}){
 const melt=Math.min(r.roofSnow,dt*(Math.max(0,ambient)*.00008+sun*.00004));r.roofSnow-=melt;r.roofWater+=melt;
 const runoff=Math.min(r.roofWater,dt*2*r.roofWater),slide=Math.max(0,r.roofSnow-REFUGE.roofSnowMax);r.roofWater-=runoff;r.roofSnow-=slide;r.roofRunoff+=runoff;r.roofSnowSlide+=slide;const catchment=Math.min(runoff*.65,Math.max(0,REFUGE.waterCapacity-r.water));if(catchment>0){const h=CP*catchment*Math.max(0,ambient);r.water+=catchment;r.rainCaptured+=catchment;r.enthalpy+=h;r.heatRain+=h;}if(runoff>catchment||slide)roofDrain(runoff-catchment,slide);
 const t=dt*CALENDAR_RATE,p=refugePhase(r),targetH=ambient>=0?(REFUGE.heatCapacity+CP*r.water)*ambient:-FUSION*r.water+(REFUGE.heatCapacity+CI*r.water)*ambient;
 const dh=targetH-r.enthalpy,q=Math.sign(dh)*Math.min(Math.abs(dh),t*REFUGE.conductance*Math.abs(ambient-p.temperature));r.enthalpy+=q;r.heatAmbient+=q;exchangeAir(-q);
 if(heatEnabled&&r.serviceDay>=0&&day-r.serviceDay<=2){const target=(REFUGE.heatCapacity+CP*r.water)*REFUGE.target,h=Math.min(t*REFUGE.heaterPower,Math.max(0,target-r.enthalpy));r.enthalpy+=h;r.heatElectric+=h;}
 // Very small exposed drinking surface under cover; latent heat is debited.
 const after=refugePhase(r),e=Math.min(after.liquid,dt*.00000025*Math.max(0,after.temperature/10),Math.max(0,r.enthalpy)/(VAPORIZATION+CP*Math.max(0,after.temperature)));
 if(e>0){const h=e*(VAPORIZATION+CP*after.temperature);r.water-=e;r.waterEvaporated+=e;r.enthalpy-=h;r.heatEvap+=h;evaporate(e);}
 // A covered dry tray still slowly loses viability; return the real nutrients.
 const decay=Math.min(r.foodC,dt*.000025*r.foodC*Math.max(.15,1+after.temperature/20)),n=r.foodC>0?Math.min(r.foodN,r.foodN*(decay/r.foodC)):0;
 if(decay>0){r.foodC-=decay;r.foodN-=n;r.foodSpoiledC+=decay;r.foodSpoiledN+=n;spoil(decay,n);}
}
export function drinkRefuge(r,request,accept){const p=refugePhase(r),q=accept(Math.max(0,Math.min(p.liquid,request)));if(q>0){const h=CP*q*Math.max(0,p.temperature);r.water-=q;r.waterDrunk+=q;r.enthalpy-=h;r.heatDrink+=h;}return q;}
export function eatRefuge(r,request){const c=Math.max(0,Math.min(r.foodC,request)),n=r.foodC>0?Math.min(r.foodN,r.foodN*(c/r.foodC)):0;r.foodC-=c;r.foodN-=n;r.foodEatenC+=c;r.foodEatenN+=n;return {c,n};}
