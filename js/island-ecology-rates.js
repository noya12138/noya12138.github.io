// Reference-equivalent regional boundary inputs, not stock restoration.
import {WORLD} from "./island-core.js?v=enthalpy-11b";
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const areaM2=WORLD.fieldArea*WORLD.lengthMeters**2,year=365.2425*WORLD.activeSecondsPerDay;
export function depositionRate(kgHaYear){return kgHaYear*areaM2/10000/WORLD.massKg/year;}
// Rain/snow liquid equivalent: 0.6 mg N/L and 0.03 mg P/L. Dry N input
// 2 kg/ha/year; dry P 0.1 kg/ha/year. Rates represent a synthetic temperate
// regional atmosphere, not measured chemistry for a particular site.
export function regionalNutrientDeposition(precipitation,dt){
 return {nitrogen:Math.max(0,precipitation)*.0006+Math.max(0,dt)*depositionRate(2),phosphorus:Math.max(0,precipitation)*.00003+Math.max(0,dt)*depositionRate(.1)};
}
// N fixation scales with the occupied fraction of a cell, available light,
// oxygen, water and phosphate, and consumes reserve carbon. It is suppressed
// by soil mineral N, not driven by a missing global stock.
export function cloverFixation(b,dt,{sun,warm,moisture,aeration,soilN,phosphorus}){
 const fit=C(sun)*C(warm)*C(moisture)*C(aeration)*C((phosphorus||0)/.0008)*(1-C(soilN/.50));
 const n=Math.min(Math.max(0,b.reserve-.004)/6,depositionRate(120)*Math.max(0,dt)*C((b.leaf+b.root)/.060)*.4*fit),cost=n*6;
 b.reserve-=cost;return {nitrogen:n,cost};
}
