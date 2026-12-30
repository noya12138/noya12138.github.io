// Reference-equivalent regional boundary inputs, not stock restoration.
import {WORLD} from "./island-core.js?v=root-flow-19";
import {saturationVaporPa} from "./island-environment.js?v=root-flow-19";
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const areaM2=WORLD.fieldArea*WORLD.lengthMeters**2,year=365.2425*WORLD.activeSecondsPerDay;
export function depositionRate(kgHaYear){return kgHaYear*areaM2/10000/WORLD.massKg/year;}
// Rain/snow liquid equivalent: 0.6 mg N/L and 0.03 mg P/L. Dry N input
// 2 kg/ha/year; dry P 0.1 kg/ha/year. Rates represent a synthetic temperate
// regional atmosphere, not measured chemistry for a particular site.
export function regionalNutrientDeposition(precipitation,dt){
 return {nitrogen:Math.max(0,precipitation)*.0006+Math.max(0,dt)*depositionRate(2),phosphorus:Math.max(0,precipitation)*.00003+Math.max(0,dt)*depositionRate(.1)};
}
// Reference-equivalent gross C uptake per m3 of actual transpiration.
 // Representative C3 vegetation: 4 g C/kg H2O at 1 kPa vapor deficit;
 // constrain to 2–6 g/kg, rather than assigning independent arbitrary GPP.
export function waterUseEfficiency(temp,humidity){
 const deficit=Math.max(.25,saturationVaporPa(temp)*(1-C(humidity??.60))/1000);
 return C(4/Math.sqrt(deficit),2,6);
}
export function waterLimitedCarbon(potential,waterSupply,efficiency){
 if(!Number.isFinite(potential)||potential<0||!Number.isFinite(efficiency)||efficiency<=0)throw Error("Invalid photosynthetic water demand");
 if(!potential)return 0;
 const received=waterSupply(potential/efficiency);
 if(!Number.isFinite(received)||received<0||received>potential/efficiency+1e-12)throw Error("Invalid photosynthetic water supply");
 return Math.min(potential,received*efficiency);
}
// Reference equivalent water turnover for an adult duck. Heat, activity and
// vapor deficit increase loss; a separate share leaves as wet excreta.
export function duckWaterDemand(dt,{temp,humidity,heatStress,walking,bodyC=.22}){
 const vpd=Math.max(0,saturationVaporPa(temp)*(1-C(humidity??.6))/1000),scale=C(bodyC/.22,.6,1.2);
 const amount=Math.max(0,dt)*scale*(.0000032+Math.max(0,temp-20)*.00000032+C(heatStress)*.000003+(walking?.0000014:0))*(.8+.2*C(vpd/1.2,0,2.5));
 return {amount,evaporativeShare:C(.30+.28*C(heatStress)+.08*C(vpd/2),.30,.70)};
}
// N fixation scales with the occupied fraction of a cell, available light,
// oxygen, water and phosphate, and consumes reserve carbon. It is suppressed
// by soil mineral N, not driven by a missing global stock.
export function cloverFixation(b,dt,{sun,warm,moisture,aeration,soilN,phosphorus}){
 const fit=C(sun)*C(warm)*C(moisture)*C(aeration)*C((phosphorus||0)/.0008)*(1-C(soilN/.50));
 const n=Math.min(Math.max(0,b.reserve-.004)/6,depositionRate(120)*Math.max(0,dt)*C((b.leaf+b.root)/.060)*.4*fit),cost=n*6;
 b.reserve-=cost;return {nitrogen:n,cost};
}
