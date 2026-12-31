// Root-zone nutrient inventory derived from the existing geological horizons.
// The concentrations are synthetic temperate-loam scenarios, NOT measured site values.
// USDA NRCS National Agronomy Manual 503.13 and Soil Health Assessment:
// soil P supply involves mineral weathering, desorption and organic mineralization.
// https://www.nrcs.usda.gov/sites/default/files/2022-10/National-Agronomy-Manual.pdf#page=68
// https://www.nrcs.usda.gov/conservation-basics/soil/soil-health/soil-health-assessment
import {WORLD,SOIL_PROFILE} from "./island-core.js?v=0.1.11.1";
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
// bulk density kg dry soil/m³, SOC mass fraction, mineral N and P concentration mg/kg.
// P labile includes rapidly exchangeable P, not solely dissolved pore-water P.
const H={
 O:{density:180,organicC:.21,active:.22,cn:19,n:95,p:700,labile:.035,organic:.58,sorbed:.18,ph:5.9},
 A:{density:1250,organicC:.020,active:.14,cn:13,n:34,p:580,labile:.035,organic:.30,sorbed:.36,ph:6.35},
 E:{density:1450,organicC:.006,active:.10,cn:13,n:12,p:350,labile:.02,organic:.12,sorbed:.29,ph:5.95},
 B:{density:1450,organicC:.0045,active:.075,cn:12,n:15,p:540,labile:.025,organic:.10,sorbed:.46,ph:6.45},
 C:{density:1500,organicC:.001,active:.05,cn:12,n:7,p:620,labile:.012,organic:.03,sorbed:.25,ph:6.75},
 R:{density:2200,organicC:0,active:0,cn:12,n:0,p:600,labile:0,organic:0,sorbed:0,ph:6.9}
};
export function soilNutrientProfile(c,profile){
 if(!profile||!Array.isArray(profile.horizons))throw new TypeError("Soil nutrient profile requires horizons");
 const area=WORLD.fieldArea*WORLD.lengthMeters**2,rock=C(profile.parentMaterial??.5),wet=C(profile.drainageTendency??.2),cover=C(c.grassHabitat??1);
 const result={dryMass:0,activeC:0,humusC:0,humusN:0,mineralN:0,labileP:0,sorbedP:0,organicP:0,mineralP:0,pH:0};
 for(const h of profile.horizons){
  const q=H[h.code],depth=Math.max(0,Math.min(SOIL_PROFILE.rootDepthM,h.bottomM)-h.topM);if(!q||depth<=0)continue;
  const mass=area*depth*q.density/WORLD.massKg,org=mass*q.organicC*(.85+.30*cover)*(.90+.20*wet),stable=org*(1-q.active);
  const p=mass*q.p*1e-6*(.72+.56*rock),labile=p*q.labile,sorbed=p*q.sorbed,organic=p*q.organic;
  result.dryMass+=mass;result.activeC+=org-stable;result.humusC+=stable;
  // Active organic N remains in the explicit organic-N store; total C/N is preserved.
  result.humusN+=org/q.cn;
  result.mineralN+=mass*q.n*1e-6*(.8+.4*cover);
  result.labileP+=labile;result.sorbedP+=sorbed;result.organicP+=organic;result.mineralP+=p-labile-sorbed-organic;
  result.pH+=mass*(q.ph+.35*(rock-.5)-.20*wet);
 }
 result.pH=result.dryMass?result.pH/result.dryMass:6.5;
 return result;
}
