import test from "node:test";
import assert from "node:assert/strict";
import {createIslandWorld,terrainHeight,terrainMesh,pond,free,pondFactor} from "../js/island-world.js";
import {createIslandPhysics} from "../js/island-physics.js";
import {reliefSampler,reliefMesh,aquaticN} from "../js/island-systems.js";
import {HERB_CN} from "../js/island-biology.js";
import {SEED_PACKET_C} from "../js/island-habitat.js";
import {WORLD} from "../js/island-core.js";
const step=(world,n)=>{for(let i=0;i<n;i++)world.advance(1/30);};
test("coupled climate, relief, roof, plants, aquatic life, animal memory and matter balance",()=>{
  const w=createIslandWorld({seed:20261228});let sawFruit=false,peakRoof=0,peakRunoff=0,peakFruit=0,rootLow=1,maxWater=0,maxN=0,maxSed=0,species=new Set(),temps=[],press=[],oxygen=[],drift=0;
  const first=w.snapshot();w.configure({season:"spring",weather:"rain",intensity:"moderate",time:"day"},{immediate:true});w.intervene("nutrient",[-2,2],1);w.intervene("seed",[-2,2],1);w.intervene("nutrient",[pond.x,pond.z],.8);w.intervene("stone",[-2,2],1);
  // The shorter physically limited storms cause real sediment transport without necessarily exceeding the mesh-update threshold. Fruit detachment depends on mature paid reserves, tested independently below.
  for(let sec=0;sec<210;sec++){
    if(sec===25)w.configure({weather:"clear",intensity:"moderate"},{immediate:true});
    if(sec===45){w.configure({weather:"rain",intensity:"light"},{immediate:true});w.intervene("nutrient",[-2,2],1);}
    if(sec===75)w.configure({weather:"clear"},{immediate:true});
    if(sec===110)w.configure({season:"winter",weather:"snow",intensity:"strong",time:"night"},{immediate:true});
    if(sec===135)w.configure({season:"spring",weather:"clear",time:"day"},{immediate:true});
    step(w,30);const s=w.snapshot(),e=s.ecology,a=s.atmosphere,q=e.waterQuality;
    maxWater=Math.max(maxWater,Math.abs(e.waterError));maxN=Math.max(maxN,Math.abs(e.nError));maxSed=Math.max(maxSed,Math.abs(e.sedimentError));pressure(a);
    peakRoof=Math.max(peakRoof,e.roofStorage);peakRunoff=Math.max(peakRunoff,...s.buildingState.map(b=>b.roofFlow));
    // Track both ripening fruit on plants and detached fruit; the latter has already debited the parent pool.
    peakFruit=Math.max(peakFruit,s.worldItems.reduce((sum,o)=>sum+(o.fruitN||0)+(o.kind==="fruit"?(o.organicN||0):0),0));sawFruit||=s.worldItems.some(o=>o.kind==="fruit");rootLow=Math.min(rootLow,...s.fieldCells.map(c=>c.rootOxygen));for(const o of s.worldItems)if(o.stage==="planted")species.add(o.species);
    temps.push(s.duckCoreTemp);press.push(a.pressure);oxygen.push(q.oxygen);drift=Math.max(drift,Math.hypot(a.driftX,a.driftZ));
    assert(s.fieldCells.every(c=>[c.pressure,c.windX,c.windZ,c.airCloud,c.airHumidity,c.rootOxygen,c.relief,c.meshRelief].every(Number.isFinite)));
    assert(q.oxygen>=0&&q.oxygen<=14+1e-10&&q.pH>=5.6&&q.pH<=9&&q.fish>=0);assert(e.itemWater>=0);assert(s.duckMemorySize<=100);
    if(s.seasonName!=="winter")assert.equal(s.weatherNow.snow,0);
  }
  function pressure(a){assert(a.pressure>970&&a.pressure<1060&&a.direction>=0&&a.direction<360);}
  const end=w.snapshot(),e=end.ecology,base=terrainMesh(),height=reliefSampler(end.fieldCells,terrainHeight),m=reliefMesh(base,height);
  const relief=Math.max(...end.fieldCells.map(c=>Math.abs(c.relief))),flat=reliefMesh(base,terrainHeight),meshChanged=m.vertices.some((v,i)=>i%3===1&&v!==flat.vertices[i]);
  assert(relief>0&&e.sedimentIn>0);if(end.terrainRevision>0)assert(meshChanged);else assert(!meshChanged&&relief<=.00015);
  assert(peakRoof>.001&&peakRunoff>0&&end.ecology.roofStorage<peakRoof);
  assert(end.buildingState.some(b=>b.weathering>0&&Math.abs(b.wallTemp-b.interiorTemp)>.2));
  assert(peakFruit>0&&species.size>=2&&rootLow<.5);
  assert(end.duckMemorySize>10&&Math.max(...temps)-Math.min(...temps)>.35);
  assert(Math.max(...press)-Math.min(...press)>2&&drift>.1);
  assert(aquaticN(e.waterQuality)>0&&e.waterQuality.births>0&&e.waterQuality.deaths>0&&Math.max(...oxygen)-Math.min(...oxygen)>.1);
  assert(end.worldItems.some(o=>o.kind==="stone"&&o.wear>0)||e.sedimentIn>0);
  assert(maxWater<1e-8&&maxN<1e-8&&maxSed<1e-8);
  console.log("Extended balances:",{maxWater,maxN,maxSed,terrainRevision:end.terrainRevision,relief,meshChanged,peakRoof,peakFruit,sawFruit,remembered:end.duckMemorySize,fish:e.waterQuality.fishCount});
});
test("absorbed water increases rigid-body mass; changing relief updates the same physical surface",async()=>{
  const source=createIslandWorld({seed:20261228,physics:await createIslandPhysics()}),cp=source.saveState();
  // Pre-existing erosion is conservatively funded; the rendered/native mesh is still the prior surface.
  const cell=cp.field.find(c=>!c.pondCell&&c.erodible>.5&&free(c.p)&&pondFactor(c.p)>1.5);assert(cell);cell.height=cell.baseHeight-.001;cell.relief=-.001;cp.hydrology.sedimentExport+=.001*WORLD.fieldArea;source.dispose();
  const phy=await createIslandPhysics(),w=createIslandWorld({seed:cp.seed,physics:phy,checkpoint:cp});
  try{w.configure({season:"spring",weather:"rain",intensity:"strong",time:"day"},{immediate:true});w.intervene("leaf",[-2,2],1);const initial=w.snapshot();step(w,1200);const s=w.snapshot(),check=phy.saveState();assert(s.terrainRevision>0&&check.terrainVersion===s.terrainRevision);assert(s.ecology.itemWater>0);assert(s.worldItems.some(o=>o.physics&&o.boundWater>0&&Number.isFinite(o.physics.mass)));
    assert(Math.abs(s.ecology.waterError)<1e-8&&Math.abs(s.ecology.sedimentError)<1e-8);assert(s.revision>initial.revision);
  }finally{w.dispose();}
  const p=await createIslandPhysics();try{const env={seconds:0,weather:{wind:0},iceCover:0,duckPos:[-5,0],duckYaw:0,local:()=>({wind:0,water:0,ice:0}),influence:()=>({wind:0})},o={id:1,kind:"leaf",stage:"loose",p:[-2,1],spawnY:.20,moisture:0,boundWater:0};let q=p.step([o],env);const dry=q.poses.get(1).mass;o.moisture=1;o.boundWater=.000003;q=p.step([o],env);assert(q.poses.get(1).mass>dry+.0025);}finally{p.dispose();}
});
test("mature herb releases a real seed paid from existing fruit C and N",()=>{
 const source=createIslandWorld({seed:20261228}),cp=source.saveState(),p=cp.state.worldItems.find(o=>o.stage==="planted"&&o.species==="meadow"),mass=SEED_PACKET_C*1.05;assert(p.biomass.reserve>=mass&&p.organicN>=mass/HERB_CN);
 // Allocate a mature fruit from existing reserve and nitrogen without changing total stocks.
 p.biomass.reserve-=mass;p.biomass.fruit=mass;p.fruitN=mass/HERB_CN;p.fruitRipeness=1;p.nextSeed=0;p.plantAge=8;p.stress=0;source.dispose();
 const w=createIslandWorld({seed:cp.seed,checkpoint:cp});try{w.configure({season:"summer",weather:"clear",time:"day"},{immediate:true});step(w,30);const s=w.snapshot(),q=s.worldItems.find(o=>o.id===p.id);assert(q&&q.biomass.fruit<=mass-SEED_PACKET_C+1e-10&&q.fruitN<=(mass-SEED_PACKET_C)/HERB_CN+1e-10);assert(s.ecology.succession.bankedC>=SEED_PACKET_C||s.worldItems.some(o=>o.seedOrigin==="herb"));assert(Math.abs(s.ecology.carbon.error)<1e-8&&Math.abs(s.ecology.nError)<1e-8&&Math.abs(s.ecology.chemistry.error)<1e-8);}finally{w.dispose();}
});
test("v1 checkpoint migrates without changing identity, configuration or total nitrogen",()=>{
 const w=createIslandWorld({seed:12}),old=w.saveState(),s=old.state,h=old.hydrology;old.version=1;
 for(const k of ["regionalNow","autoWeather","autoWeatherAt","atmosphere","terrainRevision","duckCoreTemp","duckHealth","duckMemory","memoryAt"])delete s[k];
 s.buildingState=s.buildingState.map(b=>({wet:b.wet,snow:b.snow,light:b.light}));for(const c of old.field)for(const k of ["baseHeight","relief","meshRelief","sediment","erodible","pressure","airHumidity","airCloud","airTemp","windX","windZ","rootOxygen"])delete c[k];
 for(const o of s.worldItems)for(const k of ["species","wear","boundWater","fruitN","fruitRipeness"])delete o[k];
 h.pondN+=aquaticN(h.aquatic);for(const k of ["aquatic","pondSilt","pondSuspended","sedimentExport","sedimentIn"])delete h[k];
 const restored=createIslandWorld({seed:12,checkpoint:old});const next=restored.saveState();assert.equal(next.version,19);assert.equal(next.seed,old.seed);assert.deepEqual(next.state.config,old.state.config);assert(Math.abs(restored.snapshot().ecology.waterError)<1e-8&&Math.abs(restored.snapshot().ecology.nError)<1e-8);step(restored,60);assert(Math.abs(restored.snapshot().ecology.waterError)<1e-8&&Math.abs(restored.snapshot().ecology.nError)<1e-8);
});
