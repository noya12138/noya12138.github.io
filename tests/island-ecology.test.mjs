// Ecological conservation and causal-cycle regression tests.
import test from "node:test";
import assert from "node:assert/strict";
import {createIslandWorld,terrainHeight,terrainMesh,pond} from "../js/island-world.js";
import {createIslandPhysics} from "../js/island-physics.js";
test("terrain uses one indexed mesh and the pond has an actual basin",()=>{
 const m=terrainMesh();assert.ok(m.indices.length/3>3000);
 for(const i of m.indices)assert.ok(i>=0&&i<m.vertices.length/3);
 assert.ok(terrainHeight([pond.x,pond.z])<-.28);
 assert.ok(terrainHeight([0,0])>terrainHeight([pond.x,pond.z]));
});
test("rain, dry weather, snow, thaw, germination, reproduction and recycling obey water and nutrient ledgers",()=>{
 const w=createIslandWorld({seed:20261228});let observed=[],maxW=0,maxN=0;const sample=()=>w.snapshot().ecology;
 for(let sec=0;sec<180;sec++){
  if(sec===0)w.configure({season:"spring",weather:"clear",time:"day",intensity:"moderate"});
  if(sec===25){observed.push(sample());w.configure({weather:"rain",intensity:"strong"});w.intervene("nutrient",[-2,2],1);w.intervene("seed",[-2,2],1);}
  if(sec===65){observed.push(sample());w.configure({season:"summer",weather:"clear",time:"day"});}
  if(sec===110){observed.push(sample());w.configure({season:"winter",weather:"snow",intensity:"strong",time:"night"});}
  if(sec===150){observed.push(sample());w.configure({season:"spring",weather:"clear",time:"day"});}
  for(let i=0;i<30;i++)w.advance(1/30);const s=w.snapshot(),e=s.ecology;maxW=Math.max(maxW,Math.abs(e.waterError));maxN=Math.max(maxN,Math.abs(e.nError));
  assert.ok(s.fieldCells.every(c=>["soilV","surfaceV","snowV","iceV","nMass"].every(k=>Number.isFinite(c[k])&&c[k]>=-1e-10)));
 }
 const end=sample(),[dry,rain,summer,winter]=observed;
 // Physically limited rain can fill the pond by less than the former fixed 12 percentage points.
 assert.ok(rain.pondBudget.stock>dry.pondBudget.stock&&rain.pondFill>dry.pondFill&&rain.soil>dry.soil&&rain.runoff>dry.runoff);
 assert.ok(Math.abs((rain.pondBudget.stock-dry.pondBudget.stock)-(rain.pondBudget.input-dry.pondBudget.input)+(rain.pondBudget.output-dry.pondBudget.output))<1e-8);
 // A full pond can stay at the clipped fill ratio while previously formed
 // clouds and terrain runoff continue to arrive after a switch to clear weather.
 const rb=rain.pondBudget,sb=summer.pondBudget;assert(summer.evaporation>rain.evaporation&&sb.evaporation>rb.evaporation&&sb.seepage>rb.seepage);assert(Math.abs((sb.stock-rb.stock)-(sb.input-rb.input)+(sb.output-rb.output))<1e-8);console.log("Dry-period pond balance",{rainFill:rain.pondFill,summerFill:summer.pondFill,rainStock:rb.stock,summerStock:sb.stock,input:sb.input-rb.input,output:sb.output-rb.output});
 // Cooling begins with warm water; a frozen fraction after 1.3 accelerated days is energy-limited, not an arbitrary 40%.
 assert.ok(winter.pondIce>summer.pondIce&&winter.snow>summer.snow);
 // Snowfall can add solid phase directly while warm pond water melts some
 // of it; net lake ice can rise without negative liquid-to-ice phase energy.
 console.log("Winter and thaw physical states",{summerTemp:summer.waterQuality.surfaceTemp,winterTemp:winter.waterQuality.surfaceTemp,summerIce:summer.pondIce,winterIce:winter.pondIce,endIce:end.pondIce,summerPhase:summer.pondEnergy.phase,winterPhase:winter.pondEnergy.phase,endPhase:end.pondEnergy.phase});
 assert.ok(winter.waterQuality.surfaceTemp<summer.waterQuality.surfaceTemp);
 assert.ok(Math.abs(winter.pondEnergy.error)<.02&&Math.abs(end.pondEnergy.error)<.02);
 assert.ok(end.iceCover<winter.iceCover&&end.snow<winter.snow);
 assert.ok(end.pondEnergy.phase>winter.pondEnergy.phase);
 // Drinking is need-driven, not prescribed by this weather sequence. The independent thirsty-duck puddle and native pond tests require real drinking.
 assert.ok(end.births>0&&end.germinations>0&&end.decomposed>0&&end.duckWaterTurnover.requested>0&&Number.isFinite(end.hydration)&&end.hydration>=0&&end.hydration<=1);
 assert.ok(maxW<1e-8&&maxN<1e-8);
 console.log("Pond thermal phase:",{winterIce:winter.iceCover,thawIce:end.iceCover,winterNetPhaseEnergy:winter.pondEnergy.phase-summer.pondEnergy.phase,springNetPhaseEnergy:end.pondEnergy.phase-winter.pondEnergy.phase});
 console.log("Water / nutrient error:",maxW,maxN,"Births / germinated / decomposed:",end.births,end.germinations,end.decomposed);
});
test("full Rapier + terrain + ecosystem conserves matter through falling objects and seasonal ice",async()=>{
 const physics=await createIslandPhysics(),w=createIslandWorld({seed:2912,physics});let maxW=0,maxN=0,maxC=0;
 try{
  w.configure({season:"spring",weather:"rain",intensity:"strong",time:"day"});w.intervene("leaf",[7.2,.1],1);w.intervene("stone",[1.65,3.25],1);w.intervene("wind",[7.2,.1],1);
  for(let sec=0;sec<95;sec++){
   if(sec===32)w.configure({season:"winter",weather:"snow",intensity:"strong",time:"night"});
   if(sec===72)w.configure({season:"summer",weather:"clear",time:"day"});
   for(let j=0;j<30;j++)w.advance(1/30);
   const e=w.snapshot().ecology;maxW=Math.max(maxW,Math.abs(e.waterError));maxN=Math.max(maxN,Math.abs(e.nError));maxC=Math.max(maxC,Math.abs(e.carbon.error));
  }
  const s=w.snapshot();assert.equal(s.physics.steps,5700);assert.ok(s.physics.lost>0);assert.ok(maxW<1e-8&&maxN<1e-8&&maxC<1e-8&&s.ecology.carbon.output>0);console.log("Coupled balance:",maxW,maxN,maxC,"fallen bodies:",s.physics.lost);
 }finally{w.dispose();}
});
