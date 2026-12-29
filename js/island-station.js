// Presentation-only field station. Each metric has one owner, one label and
// a separate value/unit. The UI never changes model state.
export const number=(v,decimals=0)=>Number.isFinite(v)?(Math.abs(v)<.5*10**-decimals?0:v).toFixed(decimals):"—";
export const percent=v=>number(v*100);
export const residual=v=>Number.isFinite(v)?(v===0?"0":v.toExponential(1)):"—";
export const record=(id,label,value,unit="")=>({id,label,value:String(value),unit});
const num=(id,label,v,d=0,unit="")=>record(id,label,number(v,d),unit);
const pct=(id,label,v)=>num(id,label,v*100,0,"%");
const mass=(id,label,v,d=1)=>num(id,label,v*1000,d,"g C");
const vol=(id,label,v,d=1)=>num(id,label,v*1000,d,"L");
const section=(title,rows,advanced=false)=>({title,rows,advanced});
export function ecologyPages(view){
 const e=view.ecology,w=e.waterQuality||{},q=w.carbon||{},g=e.groundwater||{},h=e.landHeat||{},v=e.vaporField||{},s=e.soilLife||{},n=e.nutrients||{},m=e.materials||{},c=e.carbon||{},t=view.treeBiomass||[],b=view.buildingState||[];
 const sum=(key)=>b.length?b.reduce((a,x)=>a+(x[key]||0),0):undefined;
 const avg=(key)=>b.length?sum(key)/b.length:undefined;
 return {
 water:[
  section("Pond",[pct("pond-fill","Capacity filled",e.pondFill),vol("pond-volume","Water volume",e.pondVolume),num("fish","Fish",w.fishCount),num("oxygen","Dissolved O₂",w.oxygen,1,"mg/L"),num("pond-ph","pH",w.pH,2),pct("turbidity","Turbidity",w.turbidity),pct("pond-ice","Ice coverage",e.iceCover)]),
  section("Water layers",[num("surface-temp","Surface temperature",w.surfaceTemp,1,"°C"),num("deep-temp","Deep temperature",w.deepTemp,1,"°C"),num("deep-oxygen","Deep O₂",w.deepOxygen,1,"mg/L"),num("surface-ph","Surface pH",q.surfacePH,2),num("deep-ph","Deep pH",q.deepPH,2)],true),
  section("Aquatic carbon",[mass("pond-c","Total carbon",q.total),num("dic-surface","DIC · surface",q.surfaceDIC,1,"mg/L"),num("dic-deep","DIC · deep",q.deepDIC,1,"mg/L"),mass("organic-c","Organic carbon",(q.doc??NaN)+(q.poc??NaN)),mass("aquatic-living","Living carbon",(q.biomass??NaN)+(q.microbes??NaN)),mass("aquatic-microbes","Microbial carbon",q.microbes),mass("carbonate","Mineral carbon",q.mineralCarbon),mass("aquatic-sediment","Sediment carbon",(q.sediment??NaN)+(q.buried??NaN)),mass("aquatic-fix","Carbon fixed",q.fixed),mass("methane-release","CH₄ released",q.methaneOut,2),num("co2-flux","CO₂ exchange",q.co2Flux*1000,3,"g C/s"),num("ch4-flux","CH₄ emission",q.methaneFlux*1000,3,"g C/s")],true),
  section("Aquatic life",[num("algae","Algae",w.algae*1000,2,"g N"),num("aquatic-plants","Aquatic plants",w.plants*1000,2,"g N"),num("grazers","Grazers",w.grazers*1000,2,"g N"),num("fish-biomass","Fish biomass",w.fishBiomassN*1000,2,"g N"),num("fish-eggs","Eggs",w.eggs*1000,2,"g N"),num("fish-births","Births",w.births),num("fish-deaths","Deaths",w.deaths)],true)
 ],
 soil:[
  section("Soil & water",[pct("soil-moisture","Soil moisture",view.soilMoisture),vol("soil-water","Soil water",e.soil,0),vol("surface-water","Standing water",e.surface),num("wet-cells","Wet ground cells",e.puddleCells),vol("groundwater","Groundwater",g.volume,0),num("water-table","Water table depth",g.meanDepth,2,"m"),num("soil-temperature","Soil temperature",h.soilTemp,1,"°C")]),
  section("Nutrients",[num("humus-c","Organic reserve",n.humusC,2,"kg C"),num("humus-n","Nitrogen reserve",n.humusN,2,"kg N"),mass("soil-microbes","Microbial carbon",s.microbeC),num("soil-living-n","Living soil nitrogen",s.nitrogen*1000,1,"g N"),mass("land-water-c","Dissolved land carbon",e.landWaterCarbon)],true),
  section("Physical processes",[num("ground-temp","Ground temperature",h.surfaceTemp,1,"°C"),vol("dew","Dew / frost",v.dew),vol("sediment","Pond sediment",(e.pondSilt??NaN)+(e.pondSuspended??NaN),2),vol("rain","Rainfall input",e.precipitation,0),vol("evaporation","Evaporation",e.evaporation,0),vol("infiltration","Infiltration",e.infiltration,0),vol("runoff","Runoff export",e.runoff,0),vol("ground-recharge","Groundwater recharge",g.recharge,0),vol("ground-baseflow","Baseflow",g.baseflow,1)],true)
 ],
 life:[
  section("Vegetation",[num("herbs","Herbaceous plants",e.plants),num("grass-cover","Grass cells",s.grassCover),num("moss-cover","Moss cells",s.mossCover),mass("evergreen","Evergreen foliage",t[0]?.leaf,0),mass("deciduous","Deciduous foliage",t[1]?.leaf,0),mass("litter-fresh","Fresh litter",n.fresh),mass("litter-aged","Decaying litter",n.aged)]),
  section("Biomass & growth",[mass("grass-biomass","Grass biomass",e.grassCarbon,0),mass("tree-biomass","Tree biomass",e.treeCarbon,0),mass("herb-biomass","Herb biomass",e.plantCarbon,0),mass("seed-bank","Seed bank",s.seedC),mass("moss-biomass","Moss biomass",s.mossC),num("germinations","Germinations",e.germinations),num("plant-births","New organisms / items",e.births)],true),
  section("Leaf turnover",[mass("litter-air","Airborne leaves",n.air),mass("litter-fallen","Leaves deposited",n.fallen),mass("litter-decayed","Leaves decomposed",n.decayed),num("litter-n","Litter nitrogen",n.litterN*1000,2,"g N")],true)
 ],
 built:[
  section("Structure",[num("building-count","Buildings",b.length),pct("cracks","Maximum cracking",m.buildingDamage),pct("corrosion","Maximum corrosion",m.corrosion),num("settlement","Maximum settlement",m.settlement*1000,1,"mm"),num("materials-damaged","Damaged items",m.damaged),pct("item-damage","Maximum item damage",m.maxDamage),num("impacts","Recorded impacts",m.impacts)]),
  section("Water & temperature",[vol("roof-storage","Roof water / snow",e.roofStorage),vol("wall-water","Wall water",m.wallWater),vol("wall-ice","Wall ice",m.wallIce),num("roof-flow","Roof runoff",sum("roofFlow")*1000,2,"L/s"),num("wall-temp","Mean wall temperature",avg("wallTemp"),1,"°C"),num("interior-temp","Mean indoor temperature",avg("interiorTemp"),1,"°C"),pct("weathering","Mean weathering",avg("weathering"))],true)
 ],
 ledger:[
  section("Total inventory",[num("carbon-total","Carbon",c.total,2,"kg"),num("nitrogen-total","Nitrogen",e.nTotal,2,"kg"),num("water-total","Water",e.waterTotal,2,"m³")]),
  section("Cumulative transfers",[num("carbon-fixed","Carbon fixed",c.photosynthesis,3,"kg C"),num("carbon-input","Carbon input",c.input,3,"kg"),num("carbon-output","Carbon output",c.output,3,"kg"),num("nitrogen-input","Nitrogen input",e.nInput,3,"kg"),num("nitrogen-output","Nitrogen output",e.nOutput,3,"kg")],true),
  section("Conservation residuals",[record("carbon-error","Carbon",residual(c.error),"kg"),record("nitrogen-error","Nitrogen",residual(e.nError),"kg"),record("water-error","Water",residual(e.waterError),"m³"),record("sediment-error","Sediment",residual(e.sedimentError),"m³"),record("heat-error","Land heat",residual(h.error),"J"),record("vapor-error","Water vapor",residual(v.error),"m³"),record("pond-heat-error","Pond heat",residual(w.heatError),"J"),record("oxygen-error","Pond oxygen",residual(w.oxygenError),"g")],true)
 ]
 };
}
export function localRecords(c){return c?[pct("local-moisture","Soil moisture",c.moisture),pct("local-fertility","Mineral fertility",c.nutrient),num("local-temperature","Soil temperature",c.soilTemp,1,"°C"),pct("local-oxygen","Root oxygen",c.rootOxygen),num("local-relief","Terrain change",c.relief*1000,1,"mm"),pct("local-shelter","Shelter",c.shelter),pct("local-compaction","Compaction",c.compaction),num("local-water","Water depth",c.surfaceDepth*1000,1,"mm"),pct("local-ice","Surface ice",c.ice)]:[];}
export function duckRecords(v){return [pct("duck-health","Health",v.duckHealth),pct("duck-wet","Wetness",v.duckWet),num("duck-body","Body temperature",v.duckCoreTemp,1,"°C"),num("duck-feels","Feels like",v.duckFeels,1,"°C"),pct("duck-alert","Alertness",v.duckAlarm),num("duck-memory","Remembered places",v.duckMemorySize),num("duck-vision","Sight range",v.brain?.range,1,"m"),num("duck-food-memory","Food memories",Object.keys(v.brain?.food||{}).length),pct("duck-fuel","Fuel reserve",Math.min(1,(v.duckMetabolism?.reserve??NaN)/.035))];}
export function subjectRecords(v,hit,item){if(!hit)return {title:"Select a subject",status:"",rows:[]};
 if(hit.kind==="tree"){const b=v.treeBiomass?.[hit.index];return {title:hit.index===0?"Evergreen":"Deciduous tree",status:"",rows:[mass("subject-leaf","Foliage",b?.leaf),mass("subject-wood","Wood",b?.stem),mass("subject-root","Roots",b?.root),mass("subject-reserve","Stored carbon",b?.reserve),pct("subject-vital","Vitality",v.treeVital?.[hit.index]) ]};}
 if(hit.kind==="building"){const b=v.buildingState?.[hit.index];return {title:"Building "+["n","o","y","a"][hit.index],status:"",rows:[num("subject-wall","Wall temperature",b?.wallTemp,1,"°C"),num("subject-interior","Indoor temperature",b?.interiorTemp,1,"°C"),vol("subject-roof","Roof water",b?.roofWater),num("subject-flow","Runoff",b?.roofFlow*1000,2,"L/s"),pct("subject-weathering","Weathering",b?.weathering)]};}
 if(hit.kind==="resident"){const p=v.residents?.[hit.index];if(!p)return {title:"Resident",status:"Not available",rows:[]};const status=({home:"At home",away:"Off island",sheltering:"Sheltering",outbound:"To work",inbound:"Returning",yielding:"Giving way"})[p.mode]||p.mode;return {title:"Resident "+(p.id+1),status,rows:[pct("subject-wet","Wetness",p.wet),pct("subject-warmth","Warmth",p.warmth),record("subject-clothing","Clothing",[p.coat?"Coat":"",p.umbrella?"Umbrella":"",p.hat?"Hat":"",p.scarf?"Scarf":"",p.shortSleeves?"Short sleeves":"",p.lantern?"Lantern":""].filter(Boolean).join(", ")||"Normal")]};}
 if(hit.kind==="item"){if(!item)return {title:"Item",status:"No longer present",rows:[]};const name=item.kind[0].toUpperCase()+item.kind.slice(1),p=item.physics;return {title:name,status:item.phase||item.stage,rows:[pct("subject-quality","Condition",item.quality),pct("subject-moisture","Moisture",item.moisture),num("subject-mass","Mass",p?.mass*1000,1,"g"),record("subject-motion","Position",p?p.submerged>.1?(p.grounded?"Submerged":"Floating"):p.grounded?"On ground":"Moving":"On ground")]};}
 return {title:hit.kind==="duck"?"Duck":"Ground",status:"",rows:[]};
}
