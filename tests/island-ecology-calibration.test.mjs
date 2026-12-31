import test from "node:test";
import assert from "node:assert/strict";
import {initDuckMetabolism,metabolizeDuck,GUT_CAP,duckCarbon,grazeTurf,accessibleTurfFood,snowMeltCarbonPerVolume,affordableSnowWater,paySnowMelt,chooseDuckAction,advanceDuckHealth,makeBiomass,biomassTotal,herbPhenology} from "../js/island-biology.js";
import {regionalNutrientDeposition,depositionRate,cloverFixation} from "../js/island-ecology-rates.js";
import {advanceNutrient,newLitter} from "../js/island-litter.js";
import {landWater} from "../js/island-aquatic-carbon.js";
import {WORLD} from "../js/island-core.js";
import {spreadGroundLife} from "../js/island-soil-life.js";
import {createPondColumn} from "../js/island-water-cycle.js";
import {createIslandWorld,free} from "../js/island-world.js";
import {createLandHeat,landEnthalpy} from "../js/island-transport.js";
import {canopyRadiationBudget} from "../js/island-environment.js";

const healthy={walking:false,swim:0,coldStress:0,heatStress:0,health:1,hydration:1};
test("full-gut control supplies ordinary rest, walking, swimming; fasting depletes actual reserves",()=>{
 const daily=[];
 for(const [name,walking,swim] of [["rest",false,0],["walk",true,0],["swim",false,1],["activeSwim",true,1]]){
   const m=initDuckMetabolism(1),initial=duckCarbon(m);let exported=0,respired=0;
   for(let i=0;i<900;i++){const q=GUT_CAP-m.gut;m.gut+=q;exported+=q;metabolizeDuck(m,1/30,{...healthy,walking,swim},{respire(q){respired+=q;}});}
   assert(m.reserve>=.035-1e-9,name+" cannot survive even with full gut");assert(m.unmet<1e-12);assert(Math.abs(duckCarbon(m)+respired-initial-exported)<1e-11);
   daily.push({name,delta:m.reserve-.035,assimilated:m.assimilated,required:m.required});
 }
 const m=initDuckMetabolism(0);let respired=0;const initial=duckCarbon(m);
 for(let i=0;i<900*150;i++)metabolizeDuck(m,1/30,{...healthy,walking:true,coldStress:1},{respire(q){respired+=q;}});
 assert(m.reserve===0&&m.body===.15&&m.unmet>0);assert(Math.abs(duckCarbon(m)+respired-initial)<1e-9);console.log("duck daily control",daily);
});
test("grazing transfers living shoot carbon and proportional N, never generates food",()=>{
 const c={grassShoot:.006,grassRoot:.004,grassN:.001,grassHabitat:1,snow:0,water:0,ice:0,pondCell:false},m=initDuckMetabolism(0),C=duckCarbon(m)+c.grassShoot+c.grassRoot,N=c.grassN;
 for(let i=0;i<10000;i++)grazeTurf(c,m,1/30);
 assert(c.grassShoot>=.0012-1e-12&&m.grazed>.004);assert(Math.abs(duckCarbon(m)+c.grassShoot+c.grassRoot-C)<1e-11);assert(Math.abs(c.grassN+m.grazedN-N)<1e-11);
 const before=m.gut;grazeTurf({...c,grassShoot:.008,snow:1},m,30);assert.equal(m.gut,before);
});
test("perennial cold-season dieback stores carbon below ground and spring regrowth spends it",()=>{
 const b=makeBiomass(.12),initial=biomassTotal(b);let litter=0;
 for(let i=0;i<4500;i++)litter+=herbPhenology(b,.2,{dormancy:1,temp:-4,stress:.1}).litter;
 const winterLeaf=b.leaf,root=b.root,reserve=b.reserve;assert(winterLeaf<.01&&root>0&&reserve>.01);
 for(let i=0;i<4500;i++)litter+=herbPhenology(b,.2,{dormancy:0,temp:18,stress:.1}).litter;
 assert(b.leaf>winterLeaf*4&&b.reserve<reserve);assert(Math.abs(biomassTotal(b)+litter-initial)<1e-12);
});
test("regional nutrient deposition uses area and mass conversions, clover fixation consumes C and responds to nutrients",()=>{
 const year=365.2425*WORLD.activeSecondsPerDay,area=WORLD.fieldArea*WORLD.lengthMeters**2,wet=area*1/WORLD.volumeM3,dep=regionalNutrientDeposition(wet,year);
 assert(Math.abs(dep.nitrogen*WORLD.massKg/area*10000-8)<1e-10);assert(Math.abs(dep.phosphorus*WORLD.massKg/area*10000-.4)<1e-10);
 const b=makeBiomass(.12),before=biomassTotal(b),fit={sun:1,warm:1,moisture:1,aeration:1,soilN:0,phosphorus:.003},f=cloverFixation(b,30,fit);assert(f.nitrogen>0&&f.nitrogen<=depositionRate(120)*30*.4);assert(Math.abs(before-biomassTotal(b)-f.cost)<1e-12);
 assert.equal(cloverFixation(b,30,{...fit,soilN:1}).nitrogen,0);assert.equal(cloverFixation(b,30,{...fit,phosphorus:0}).nitrogen,0);
});
test("slow soil humus pool retains most carbon for a full favorable year while releasing N",()=>{
 const c={p:[0,0],soilTemp:20,moisture:.65,rootOxygen:1,humusC:1,humusN:1/14,freshLeafC:0,freshLeafN:0,agedLeafC:0,agedLeafN:0,soilCarbon:0,nMass:0},l=newLitter([]),hydro={depositN(_p,q){c.nMass+=q;}},carbon={deposit(c,q){c.soilCarbon+=q;}};
 for(let i=0;i<365*150;i++)advanceNutrient(c,.2,1,hydro,carbon,l);
 assert(c.humusC>.90&&c.humusC<1&&c.nMass>0);assert(Math.abs(c.humusC+c.soilCarbon-1)<1e-10);assert(Math.abs(c.humusN+c.nMass-1/14)<1e-10);
});
test("soil labile phosphorus is not entirely dissolved in groundwater recharge",()=>{
 const c={soilP:.02,soilDOC:.01},q=.005,load=landWater(c,"soil",q,.02);
 assert(Math.abs(load.dip-q*.0005)<1e-15);assert(Math.abs(c.soilP+load.dip-.02)<1e-15);assert(Math.abs(c.soilDOC+load.doc-.01)<1e-15);
});
test("vegetation intercepts radiation and sends paired heat to the air without hidden heat loss",()=>{
 const make=cover=>{const q=canopyRadiationBudget({incident:625,intercepted:625*cover,cover,albedo:.2,skyEmissivity:.85,airTemp:24,surfaceTemp:13,groundSkyLongwave:-30});return {p:[0,0],pondCell:false,neighbors:[],airTemp:24,windX:0,windZ:0,moisture:.5,shortwaveWm2:q.groundSW,longwaveWm2:q.groundLW,canopyShortwaveWm2:q.canopySW,canopyLongwaveWm2:q.canopyLW,snow:0};};
 const a=make(0),b=make(.65),bare=createLandHeat([a]),covered=createLandHeat([b]);
 // Canopy radiation is allocated upstream and settled one field interval later.
 for(let i=0;i<2;i++){bare.step(.2);covered.step(.2);}assert(b.surfaceTemp<a.surfaceTemp&&b.airSensiblePending>a.airSensiblePending);assert(covered.stats().canopy.solar>0&&Math.abs(covered.stats().canopy.error)<1e-7);assert(Math.abs(covered.stats().error)<1e-7&&Math.abs(bare.stats().error)<1e-7);
});

test("critical dehydration takes priority over accumulated fatigue rather than trapping the duck in a rest loop",()=>{
 const result=chooseDuckAction({hydration:0,energy:0,full:.3,alarm:0,feels:18,wet:0,waterAvailable:true,food:{quality:1,distance:.1},curiosity:null,sleepPressure:1,waterRisk:.9});
 assert.equal(result.action,"drink");assert.equal(chooseDuckAction({hydration:.95,energy:0,full:.9,alarm:0,feels:18,wet:0,waterAvailable:true,food:null,curiosity:null,sleepPressure:1}).action,"rest");
});

test("ordinary thirst is not illness, severe dehydration and unmet fuel demand harm health",()=>{
 let health=.65;const conditions={hydration:.65,coldStress:0,heatStress:0,fuel:1,adequacy:1};for(let i=0;i<300;i++)health=advanceDuckHealth(health,.2,conditions);assert(health>.65);const recovered=health;for(let i=0;i<300;i++)health=advanceDuckHealth(health,.2,{...conditions,hydration:0,fuel:0,adequacy:0});assert(health<recovered-.3);
});

test("pre-calibration v19 checkpoint adds only zeroed diagnostic counters, never changes inventories",()=>{
 const w=createIslandWorld({seed:4}),cp=w.saveState(),before=w.snapshot().ecology;delete cp.state.ecosystemInputs;for(const k of ["required","unmet","grazed","grazedN","walkingSeconds","swimSeconds","restSeconds","snowWater","snowMeltCarbon","seedGrazed"])delete cp.state.duckMetabolism[k];
 const restored=createIslandWorld({seed:4,checkpoint:cp}),after=restored.snapshot().ecology;assert.equal(after.carbon.total,before.carbon.total);assert.equal(after.nTotal,before.nTotal);assert.equal(after.chemistry.total,before.chemistry.total);assert.equal(after.waterTotal,before.waterTotal);assert.deepEqual(after.ecosystemInputs,{depositedN:0,depositedP:0,fixedN:0});assert.equal(restored.snapshot().duckMetabolism.grazed,0);w.dispose();restored.dispose();
});

test("surface seeds are real accessible food and snow melt consumes carbon",()=>{
 const c={grassShoot:0,grassRoot:0,grassN:0,grassSeedC:.004,grassSeedN:.0002,grassHabitat:1,snow:.1,water:0,ice:0,pondCell:false},m=initDuckMetabolism(0),stock=duckCarbon(m)+c.grassSeedC,n=c.grassSeedN;assert(accessibleTurfFood(c)>0);grazeTurf(c,m,20);assert(m.seedGrazed>0&&Math.abs(duckCarbon(m)+c.grassSeedC-stock)<1e-12&&Math.abs(c.grassSeedN+m.grazedN-n)<1e-12);assert.equal(accessibleTurfFood({...c,snow:1}),0);
 const before=duckCarbon(m),q=Math.min(.0002,affordableSnowWater(m,-5));let respired=0;const cost=paySnowMelt(m,q,-5,{respire(c){respired+=c;}});assert.equal(m.snowWater,q);assert(Math.abs(cost-q*snowMeltCarbonPerVolume(-5))<1e-13&&Math.abs(before-duckCarbon(m)-respired)<1e-12);assert.throws(()=>paySnowMelt(m,10,-5,{respire(){}}));
});
test("depleted energy stores prioritize reachable food over indefinite rest",()=>{
 const result=chooseDuckAction({hydration:.7,energy:0,full:.05,alarm:0,feels:0,wet:0,waterAvailable:false,food:{quality:1,distance:.1},curiosity:null,sleepPressure:1,fuel:0});assert.equal(result.action,"forage");
});

test("frozen pond and local snow trigger conserved autonomous winter hydration",()=>{
 const a=createIslandWorld({seed:17}),cp=a.saveState(),c=cp.field.filter(c=>!c.pondCell&&free(c.p)).sort((a,b)=>Math.hypot(a.p[0]-cp.state.duckPos[0],a.p[1]-cp.state.duckPos[1])-Math.hypot(b.p[0]-cp.state.duckPos[0],b.p[1]-cp.state.duckPos[1]))[0];
 const water=cp.hydrology,oldVolume=water.pondLiquid,column=createPondColumn(oldVolume);column.restore(water.column,oldVolume);const frozen=oldVolume*.95;column.remove(frozen);water.pondLiquid-=frozen;water.pondIce+=frozen;water.column=column.save();
 // Construct the cold initial condition explicitly. Repartitioning liquid
 // into snow and setting the skin temperature changes initial enthalpy;
 // book the initialization difference instead of fabricating a live heat flux.
 const initialH=landEnthalpy(c);
 cp.state.iceCover=.95;const delta=water.duckWater-.00005;water.duckWater-=delta;c.snowV+=delta+.006;c.soilV-=.006;c.surfaceTemp=-5;c.snow=Math.min(1,c.snowV/(WORLD.fieldArea*.085));c.moisture=c.soilV/(WORLD.fieldArea*.60*.45/WORLD.lengthMeters);c.soilSaturation=c.moisture;
 cp.thermal.initial+=landEnthalpy(c)-initialH;
 cp.state.duckPos=c.p.slice();cp.state.pause=0;cp.state.route=[];cp.state.routeAt=0;cp.state.destination=null;
 const w=createIslandWorld({seed:17,checkpoint:cp});w.configure({season:"winter",weather:"snow",intensity:"strong",time:"day"},{immediate:true});
 for(let i=0;i<180&&!w.snapshot().duckMetabolism.snowWater;i++)w.advance(1/30);
 const v=w.snapshot();assert(v.duckMetabolism.snowWater>0&&v.duckMetabolism.snowMeltCarbon>0);assert(v.ecology.hydration>.10);assert(v.core.audit.ok);assert(Math.abs(v.ecology.waterError)<1e-8);assert(Math.abs(v.ecology.carbon.error)<1e-8);w.dispose();a.dispose();
});

test("the last exposed seed transfers its entire nitrogen stock exactly, never a negative remainder",()=>{const c={grassShoot:0,grassRoot:0,grassN:0,grassSeedC:.00000123,grassSeedN:.000000234,grassHabitat:1,snow:0,water:0,ice:0,pondCell:false},m=initDuckMetabolism(0),n=c.grassSeedN;const q=grazeTurf(c,m,30);assert.equal(c.grassSeedC,0);assert.equal(c.grassSeedN,0);assert.equal(q.nitrogen,n);assert.equal(m.grazedN,n);});

test("late-season grass seeds are funded by living shoots, dormant in winter and germinate in spring",()=>{const c={i:0,j:0,p:[0,0],pondCell:false,grassHabitat:1,grassShoot:.01,grassRoot:.004,grassN:.001,grassSeedC:0,grassSeedN:0,mossC:0,mossN:0,soilTemp:15,moisture:.65,rootOxygen:1,compaction:0,water:0,snow:0,neighbors:[],soilCarbon:0,nMass:0},hydro={depositN(_p,q){c.nMass+=q;}},carbon={deposit(c,q){c.soilCarbon+=q;}},total=()=>c.grassShoot+c.grassRoot+c.grassSeedC+c.soilCarbon,n=()=>c.grassN+c.grassSeedN+c.nMass,C=total(),N=n();for(let i=0;i<150*60;i++)spreadGroundLife([c],.2,i,hydro,carbon,"autumn");const autumn=c.grassSeedC;assert(autumn>.001&&autumn<=.003&&c.grassShoot<.01);c.soilTemp=-3;c.snow=.4;for(let i=0;i<150*90;i++)spreadGroundLife([c],.2,i,hydro,carbon,"winter");const winter=c.grassSeedC;assert(winter>autumn*.8&&winter<autumn);c.soilTemp=17;c.snow=0;for(let i=0;i<150*20;i++)spreadGroundLife([c],.2,i,hydro,carbon,"spring");assert(c.grassSeedC<winter*.4);assert(Math.abs(total()-C)<1e-11&&Math.abs(n()-N)<1e-11);});
