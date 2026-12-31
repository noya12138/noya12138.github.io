import {VELOCITY_TO_MS} from "./island-core.js?v=worker-1";
import {matureTreeBiomass,treeCrownState,treeNitrogenRequirement,lowPlantState,lowPlantBiomass,lowPlantReference,herbVegetativeN} from "./island-allometry.js?v=worker-1";
import {CELL_M2,opticalDepth,interceptLayer,crownCoverage,carbonCapacity} from "./island-canopy.js?v=worker-1";
import {rootVentilation,rootFloodStress} from "./island-stress.js?v=worker-1";
import {MOSAIC_TREES,MOSAIC_HERBS,MOSAIC_SHRUBS,MOSAIC_CONTROL,mosaicExtra,mosaicProfile,mosaicTreeKind,mosaicHerbKind,mosaicWoodKind,disperseMosaic,initMosaicStats,validMosaicStats} from "./island-mosaic.js?v=worker-1";
import {rootingDepth,initHousehold,validHousehold,irrigateHousehold,householdCompost,habitatSummary} from "./island-resilience.js?v=worker-1";
import {FAUNA_FIELDS,faunaC,faunaN,validFauna,initFauna,initFoodWeb,validFoodWeb,accessibleFauna,consumeFauna,colonizeFauna,advanceFauna,foodWebSummary,rankPondContacts} from "./island-food-web.js?v=worker-1";
import {WOODY,WOODY_SPECIES,WOOD_SEED_C,WOOD_CN,forestCellC,forestCellN,woodSeedC,woodSeedN,initForestCell,validForestCell,FOREST_FIELDS,initialForest,validForest,emptyWoodBank,addWoodSeed,addDeadwood,advanceForestSoil,mycorrhizalTrade,advanceWoodSeedBank,forestSummary} from "./island-forest.js?v=worker-1";
import {HERB_SPECIES,SEED_PACKET_C,emptySeedBank,seedBankC,seedBankN,validSeedBank,addSeed,initialSuccession,validSuccession,herbEnvironment,initHerbViability,validHerbViability,updateHerbViability,advanceHerbSeedBank,immigrantExpectation,seedLandingCells} from "./island-habitat.js?v=worker-1";
import {PN,INITIAL_MINERAL_N_CAP} from "./island-chemistry.js?v=worker-1";
import {initRoom,validRoom,stepRoom,roomStats,serviceBuilding,initResidentNeeds,validNeeds,initDuckWellbeing,validDuckWellbeing,stepDuckWellbeing,rememberWater,waterRisk,selectWater} from "./island-behavior.js?v=worker-1";
import {CHEM_FIELDS} from "./island-chemistry.js?v=worker-1";
import {ENV,solarPosition,radiationBudget,terrainNormal,createAirHeat,canopyRadiationBudget,evaporationLimit,CANOPY_ALBEDO} from "./island-environment.js?v=worker-1";
import {WORLD,CADENCE,MASTER_DT,FIELD_DT,FIELD_STRIDE,regionGeometry,createSimulationKernel,conservationAccounts,createConservationAudit,toPascal,timeDomains} from "./island-core.js?v=worker-1";
import {DAY_SECONDS,INITIAL_PHASE,SEASONS,islandCalendar,seasonOffset,migrateCalendar,climateProfile,seasonalBlend,calendarWeather} from "./island-calendar.js?v=worker-1";
import {wetLandCells,WATER_VISIBLE} from "./island-surface-water.js?v=worker-1";
import {initNutrient,validNutrient,nutrientN,newLitter,validLitter,litterAir,shedLeaf,advanceLitter,advanceNutrient,driftLitter,nutrientStats} from "./island-litter.js?v=ecology-8";
import {initSoilLife,checkSoilLife,soilLifeC,soilLifeN,soilLifeStats,advanceSoilLife,spreadGroundLife,soilMicrobialActivity} from "./island-soil-life.js?v=worker-1";
import {residentLayout,legacyResidentLayout,migrateResidentRoutes,makeResidents,advanceResidents,residentViews,checkResidents,residentPosition} from "./island-residents.js?v=worker-1";
import {initTurf,advanceTurf,checkTurf,turfCarbon} from "./island-vegetation.js?v=worker-1";
import {immutableCopy as readonlyCopy,createFieldSnapshotter,createRenderFieldSnapshotter,FIELD_COLUMNS,FIELD_ROWS,fieldIndex,gridAt} from "./island-performance.js?v=worker-1";
import {MATERIALS,makeMaterial,checkMaterial,materialCapacity,advanceMaterial,impactMaterial,initBuildingMaterial,checkBuilding,buildingImpact,advanceStructure,WALL_CAP} from "./island-materials.js?v=behavior-1";
import {createCarbonCycle,makeBiomass,biomassTotal,itemCarbon,checkBiomass,takeBiomass,defaultCarbon,HERB_CN,TREE_CN,FOOD_CN,plantMetabolism,treePhenology,growthCarbonCapacity,allocateGrowth,allocateFruit,initDuckMetabolism,duckCarbon,checkDuck,metabolizeDuck,GUT_CAP,herbPhenology,grazeTurf,accessibleTurfFood,affordableSnowWater,paySnowMelt,normalizeDuckCounters,advanceDuckHealth,initBrain,senseItems,chooseDuckAction} from "./island-biology.js?v=worker-1";
import {createLandHeat} from "./island-transport.js?v=worker-1";
import {initDuckLifecycle,validDuckLifecycle,updateDuckLifecycle,decayFraction,initTreeLifecycle,validTreeLifecycle,updateTreeLifecycle} from "./island-lifecycle.js?v=worker-1";
import {createTerrain} from "./island-terrain.js?v=worker-1";
import {ACTIVE_LAYOUT,COMPACT_OUTLINE,polygonContains} from "./island-layout.js?v=worker-1";
import {expandCompactCheckpoint} from "./island-expand.js?v=worker-1";
import {cloudFields,RAIN_DEPTH_PER_ACTIVE_SECOND,SNOW_DEPTH_PER_ACTIVE_SECOND} from "./island-cloud-cycle.js?v=worker-1";
import {regionalNutrientDeposition,cloverFixation,waterUseEfficiency,duckWaterDemand} from "./island-ecology-rates.js?v=worker-1";
import {REFUGE,REFUGE_PARTS,initRefuge,validRefuge,refugePhase,refugeView,serviceRefuge,stepRefuge,interceptRefugeRoof,drinkRefuge as transferRefugeDrink,eatRefuge} from "./island-refuge.js?v=worker-1";
import {createHydrology} from "./island-hydrology.js?v=worker-1";
import {PLANTS,initAir,advanceAtmosphere,reliefSampler,reliefMesh,initRoof,thermalBuilding} from "./island-systems.js?v=worker-1";
// Pure simulation. No DOM, canvas, or browser scheduling dependencies.
      const forceLabels={rain:"Local rain",wind:"Wind gust",heat:"Warm air",cold:"Cold air",shade:"Shade",nutrient:"Nutrient deposit",seed:"Scattered seed",stone:"Dropped pebbles",leaf:"Falling leaves"};
      const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
      const outline=ACTIVE_LAYOUT.outline;
      function allowedWeather(season,weather){return ["auto","clear","cloudy","fog","wind","rain"].includes(weather)||(season==="winter"?weather==="snow":weather==="storm");}
      const seasonLabel={spring:"Spring",summer:"Summer",autumn:"Autumn",winter:"Winter"},weatherLabel={clear:"Clear",cloudy:"Cloudy",rain:"Rain",snow:"Snow",fog:"Fog",wind:"Wind",storm:"Storm"};
      function mixHex(a,b,t){t=clamp(t,0,1);const x=parseInt(a.slice(1),16),y=parseInt(b.slice(1),16);return "#"+[16,8,0].map(k=>Math.round(((x>>k)&255)*(1-t)+((y>>k)&255)*t).toString(16).padStart(2,"0")).join("");}
      const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
      const wave=(t,period,offset=0)=>.5+.5*Math.sin(t*(Math.PI*2/period)+offset);
      const random01=n=>{const v=Math.sin(n*127.1+311.7)*43758.5453;return v-Math.floor(v);};
      const trailZ=x=>2.04+.30*Math.sin(x*.72)+.14*Math.sin(x*1.16);
      const letters=[
        ["00000","00000","11111","10001","10001","10001","10001"], // n
        ["00000","00000","11111","10001","10001","10001","11111"], // o
        ["00000","10001","10001","10001","01111","00001","11111"], // y
        ["00000","00000","01111","00001","11111","10001","11111"]  // a
      ];
      const bw=.49,bh=.54,gap=.42,span=4*(5*bw)+3*gap,startX=-span/2;
      const treeSpecs=[[5.95,3.35,1.43],[-5.7,3.18,1.53],...(ACTIVE_LAYOUT.expanded?[[-8.2,-3.6,1.48],[8.0,-3.6,1.38],[.5,-5.4,1.30]]:[]),...(ACTIVE_LAYOUT.mosaic?MOSAIC_TREES.map(t=>t.slice(0,3)):[])];
      const treeKinds=treeSpecs.map((_,i)=>i===0?"conifer":i<5?"broadleaf":mosaicTreeKind(MOSAIC_TREES[i-5][3]));const treeNeedle=i=>Boolean(WOODY[treeKinds[i]]?.needle);
      const margin=.65, cell=.23, originNav=ACTIVE_LAYOUT.navOrigin;
      const buildingZones=letters.map((_,i)=>({x1:startX+i*(5*bw+gap)-.11,x2:startX+i*(5*bw+gap)+5*bw+.11,z1:-2.3,z2:-1.06}));
      const treeZones=treeSpecs;

      const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
      function segDistance(p,a,b) {
        const dx=b[0]-a[0],dz=b[1]-a[1],den=dx*dx+dz*dz,f=den>0?clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dz)/den,0,1):0;
        return Math.hypot(p[0]-a[0]-f*dx,p[1]-a[1]-f*dz);
      }
      function free(p) {
        const [x,z]=p;
        let inside=false;
        for(let i=0,j=outline.length-1;i<outline.length;j=i++){
          const a=outline[i],b=outline[j];
          if(segDistance(p,a,b)<margin)return false;
          if((a[1]>z)!==(b[1]>z) && x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
        }
        if(!inside)return false;
        for(const b of buildingZones){
          const dx=x-clamp(x,b.x1,b.x2),dz=z-clamp(z,b.z1,b.z2);
          if(Math.hypot(dx,dz)<.65)return false;
        }
        for(const b of REFUGE_PARTS){if(b.kind!=="wall")continue;const dx=Math.max(0,Math.abs(x-REFUGE.p[0]-b.x)-b.w/2),dz=Math.max(0,Math.abs(z-REFUGE.p[1]-b.z)-b.d/2);if(Math.hypot(dx,dz)<.13)return false;}
        for(const [tx,tz,s] of treeZones)if(Math.hypot(x-tx,z-tz)<.53+.33*s)return false;
        return true;
      }
      // Exact continuous clearance of the swept duck center. A sampled line
      // can miss a narrow tangency at a rounded building corner.
      const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
      function segmentGap(a,b,c,d){const ab1=cross(a,b,c),ab2=cross(a,b,d),cd1=cross(c,d,a),cd2=cross(c,d,b);if(ab1*ab2<=0&&cd1*cd2<=0&&Math.max(Math.min(a[0],b[0]),Math.min(c[0],d[0]))<=Math.min(Math.max(a[0],b[0]),Math.max(c[0],d[0]))&&Math.max(Math.min(a[1],b[1]),Math.min(c[1],d[1]))<=Math.min(Math.max(a[1],b[1]),Math.max(c[1],d[1])))return 0;return Math.min(segDistance(a,c,d),segDistance(b,c,d),segDistance(c,a,b),segDistance(d,a,b));}
      const clearanceRects=[...buildingZones.map(b=>({...b,r:.65})),...REFUGE_PARTS.filter(b=>b.kind==="wall").map(b=>({x1:REFUGE.p[0]+b.x-b.w/2,x2:REFUGE.p[0]+b.x+b.w/2,z1:REFUGE.p[1]+b.z-b.d/2,z2:REFUGE.p[1]+b.z+b.d/2,r:.13}))].map(b=>({...b,edges:[[b.x1,b.z1],[b.x2,b.z1],[b.x2,b.z2],[b.x1,b.z2]]}));
      function clearSegment(a,b) {
        if(!free(a)||!free(b))return false;
        for(let i=0,j=outline.length-1;i<outline.length;j=i++)if(segmentGap(a,b,outline[j],outline[i])<margin)return false;
        for(const rect of clearanceRects){if(Math.max(a[0],b[0])<rect.x1-rect.r||Math.min(a[0],b[0])>rect.x2+rect.r||Math.max(a[1],b[1])<rect.z1-rect.r||Math.min(a[1],b[1])>rect.z2+rect.r)continue;for(let i=0,j=3;i<4;j=i++)if(segmentGap(a,b,rect.edges[j],rect.edges[i])<rect.r)return false;}
        for(const [x,z,s] of treeZones)if(segDistance([x,z],a,b)<.53+.33*s)return false;
        return true;
      }
      const itemTypes={seed:{name:"Seed",color:"#d5a54d",use:"Feed"},flower:{name:"Flower",color:"#e7a3bb",use:"Plant"},leaf:{name:"Leaf",color:"#c38a47",use:"Mulch"},stone:{name:"Stone",color:"#929c97",use:"Place"},fruit:{name:"Fruit",color:"#d79063",use:"Feed"}};
      const puddles=[[-3.8,1.5,.62,.39],[2.9,.65,.55,.35],[-.94,3.30,.43,.26]];
      const pond={x:1.65,z:3.25,rx:1.19,rz:.73};
      const pondFactor=([x,z])=>Math.sqrt(((x-pond.x)/pond.rx)**2+((z-pond.z)/pond.rz)**2);
      function onIsland(p){
        let inside=false;for(let i=0,j=outline.length-1;i<outline.length;j=i++){
          const a=outline[i],b=outline[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
        }return inside;
      }
const residentConfig={outline,letters,bw,gap,startX,buildingZones,trailZ,onIsland,pondFactor};
export const islandResidents=residentLayout(residentConfig);
const legacyResidents=legacyResidentLayout(residentConfig),trailResidents=residentLayout(residentConfig,5),tenResidents=residentLayout(residentConfig,10);
// Twin steel transfer girders carry the elevated left arm into the existing
// right-hand core. No new vertical member in the letter's negative space.
const yLeft=startX+2*(5*bw+gap)+.5*bw,yRight=yLeft+4*bw,yCenterZ=(buildingZones[2].z1+buildingZones[2].z2)/2;
export const yTransferBeams=Object.freeze([-1,1].map(side=>Object.freeze({x:(yLeft+yRight)/2,z:yCenterZ+side*.26,y:.09+3*bh-.12,w:yRight-yLeft+.40,h:.24,d:.18})));
const terrain=createTerrain(outline,pond,puddles,buildingZones,ACTIVE_LAYOUT);
export const terrainHeight=terrain.height,terrainMesh=terrain.mesh;
export {forceLabels,clamp,outline,allowedWeather,seasonLabel,weatherLabel,mixHex,smooth,wave,random01,trailZ,letters,bw,bh,gap,span,startX,treeSpecs,treeKinds,treeNeedle,buildingZones,dist,free,clearSegment,itemTypes,puddles,pond,pondFactor,onIsland};
export {REFUGE,REFUGE_PARTS};
export const FIXED_DT=MASTER_DT,DUCK_SCALE=.5;
function rng(seed){let n=seed>>>0;const draw=()=>{n=(n+0x6D2B79F5)>>>0;let t=n;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};draw.state=()=>n;draw.restore=value=>{if(!Number.isInteger(value)||value<0||value>0xffffffff)throw new Error('Invalid random state');n=value;};return draw;}
export function influenceAtPoint(disturbances,p){
  const out={rain:0,wind:0,heat:0,cold:0,shade:0};
  for(const f of disturbances){const d=dist(p,f.p)/f.radius;if(d>=1)continue;const weight=f.strength*(1-d*d)*Math.exp(-f.age/f.decay);out[f.kind]=(out[f.kind]||0)+weight;}return out;
}
// Land heat and conservative transport are independent of renderer cadence.
export function createIslandWorld({seed=(Math.random()*4294967296)>>>0,physics=null,checkpoint=null,expandCompact=false}={}){
let config={season:"auto",weather:"auto",intensity:"auto",time:"auto"},instant=false;
let seconds=0,stepCount=0,accumulator=0,revision=0, cachedRevision=-1,cached=null,renderCachedRevision=-1,renderCached=null,calendarOffsetDays=0,expansionRecord=null;
const audit=createConservationAudit();
let residents=makeResidents(islandResidents.plans),duckWellbeing=initDuckWellbeing();
const simulationRandom=rng(seed),visualRandom=rng(seed^0x9e3779b9);
let actionText="Exploring the island";const showAction=label=>{actionText=label;};
let solar=solarPosition(islandCalendar(0)),solarPhase=.34,daylight=.84,nightMix=.16,twilight=0,airTemperature=13,iceCover=0,soilMoisture=.43,canopyStress=0,leafFall=0,weatherEnergy=.5;
let timeChoice="auto",timeFrom=.34,timeAt=-100,hop=-100;
let regionalNow=calendarWeather(islandCalendar(0,calendarOffsetDays),.56,seed),autoWeather="clear",autoWeatherAt=-100,atmosphere={pressure:1014,humidity:.56,cloud:.1,windX:0,windZ:0,direction:0,speed:0,driftX:0,driftZ:0};
let duckCoreTemp=41.1,duckHealth=1,duckMemory={},memoryAt=-100,terrainRevision=0;
let held=null,disturbances=[],influenceEvents=0,duckAlarm=0,avoidedAt=-100;

      const palettes={
        spring:{grass1:"#a4c497",grass2:"#7fb77d",grass3:"#548b64",rim:"#719c66",edge:"#4e8158",trail:"#adc09a",trim:"#d7deaf",leaf:"#75a45d",leafLight:"#b3ce89",sky:"#e1ebdb",flower:1,autumn:0,winter:0},
        summer:{grass1:"#79a776",grass2:"#568c60",grass3:"#3c7352",rim:"#4f8358",edge:"#2c6048",trail:"#819f70",trim:"#c7ce9e",leaf:"#316c42",leafLight:"#68a156",sky:"#e2eadb",flower:0,autumn:0,winter:0},
        autumn:{grass1:"#c6bc82",grass2:"#a99762",grass3:"#7d8356",rim:"#aa9665",edge:"#757b4c",trail:"#d0bd87",trim:"#f0daaa",leaf:"#ba6b35",leafLight:"#e1a658",sky:"#f0e4ca",flower:0,autumn:1,winter:0},
        winter:{grass1:"#a0a38a",grass2:"#7f8b79",grass3:"#626f65",rim:"#7e8d7c",edge:"#596b61",trail:"#aeb0a0",trim:"#d1d5c7",leaf:"#436b5a",leafLight:"#83a99b",sky:"#e1edf0",flower:0,autumn:0,winter:1}
      };
      // Weather is a vector of independent channels; presets guide the evolving field.
      const weatherKinds={
        clear:{cloud:.10,rain:0,snow:0,wind:.12,fog:.015,storm:0},
        cloudy:{cloud:.82,rain:0,snow:0,wind:.29,fog:.15,storm:0},
        rain:{cloud:.88,rain:.81,snow:0,wind:.43,fog:.29,storm:.08},
        snow:{cloud:.85,rain:0,snow:.85,wind:.40,fog:.31,storm:0},
        fog:{cloud:.60,rain:0,snow:0,wind:.10,fog:.87,storm:0},
        wind:{cloud:.49,rain:0,snow:0,wind:.90,fog:.07,storm:0},
        storm:{cloud:.98,rain:.96,snow:0,wind:.87,fog:.48,storm:.90}
      };
      const seasonCycle=SEASONS,dayDuration=DAY_SECONDS;
      function mixObj(a,b,t){const o={};for(const k of Object.keys(b))o[k]=typeof b[k]==="string"?mixHex(a[k],b[k],t):a[k]*(1-t)+b[k]*t;return o;}
      let seasonName="spring",weatherName="clear",sFrom=palettes.spring,sAt=-100,wFrom=weatherKinds.clear,wAt=-100,seasonNow=palettes.spring,weatherNow={...weatherKinds.clear},weatherForcing={...weatherKinds.clear};
      let priorSeasonChoice="auto",manualSeasonStart=0,seasonFade=8,lastIntensity="auto",tempFrom=14,tempMean=14,dayLengthNow=.52,lengthFrom=.52;
      function timeAtPhase(t){
        const pick=config.time;
        if(pick!==timeChoice){timeFrom=solarPhase;timeChoice=pick;timeAt=t;}
        const today=solarPosition(islandCalendar(t,calendarOffsetDays)),rising=today.sunrisePhase,setting=today.sunsetPhase;
        const target=pick==="auto"?islandCalendar(t,calendarOffsetDays).phase:({dawn:rising+.022,day:.5,dusk:setting-.018,night:.035}[pick]??.5);
        const delta=((target-timeFrom+1.5)%1)-.5;
        solarPhase=((timeFrom+delta*(instant?1:smooth((t-timeAt)/1.8)))%1+1)%1;
        solar=solarPosition(islandCalendar(t,calendarOffsetDays),solarPhase);dayLengthNow=solar.dayLength;const sunAltitude=solar.vector[1];
        daylight=smooth((sunAltitude+.12)/.38);nightMix=1-daylight;
        twilight=(1-smooth(Math.abs(sunAltitude)/.27))*.85;
        return {rising,setting,sunAltitude};
      }
      function weatherVector(name,strength,t){
        const v=weatherKinds[name],amp=clamp(strength,0,1),gust=wave(t,4.7,.7)*.15+wave(t,9.3,2.4)*.10;
        const out={cloud:clamp(v.cloud*(.60+.55*amp)+.035*wave(t,8.3)+Math.max(0,hydro.humidity()-.65)*.14,0,1),
          rain:v.rain*amp,snow:v.snow*amp,
          wind:clamp(v.wind*(.42+.75*amp)+gust*(.22+amp),0,1),
          fog:clamp(v.fog*(.35+.72*amp)+soilMoisture*.10*(1-daylight)+Math.max(0,hydro.humidity()-.50)*.17,0,1),
          storm:v.storm*amp};
        if(name==="rain"||name==="storm")out.fog=clamp(out.fog+out.rain*.12,0,1);
        if(name==="snow")out.wind=clamp(out.wind+amp*.21,0,1);
        return out;
      }
      function landscapePalette(base){
        const p={...base},snow=clamp(snowCover,0,1),damp=soilMoisture*.22,stress=canopyStress*.32;
        for(const [key,ice] of Object.entries({grass1:"#f4f8f4",grass2:"#e1ece8",grass3:"#bdd4ce",rim:"#b4cbc4",edge:"#86aaa3",trail:"#c2cfcb",trim:"#eff6f3"})){
          let c=p[key];if(key.startsWith("grass"))c=mixHex(c,"#517d52",damp*(1-p.winter));
          c=mixHex(c,"#b5a878",stress*(1-p.winter));p[key]=mixHex(c,ice,snow);
        }
        p.leaf=mixHex(p.leaf,"#a18f54",stress*(1-p.winter));p.leafLight=mixHex(p.leafLight,"#cab476",stress*(1-p.winter));
        p.flower=clamp(p.flower*(.64+soilMoisture*.52)*(1-snow),0,1);p.leafFall=leafFall;p.snowCover=snow;p.iceCover=iceCover;
        return p;
      }
      function climateAt(t){
        const cal=islandCalendar(t,calendarOffsetDays),profile=climateProfile(cal);
        if(config.season!=="auto"&&config.season!==cal.season)config.season="auto";
        const choice=config.season,targetS=cal.season;
        if(choice!==priorSeasonChoice){manualSeasonStart=t;priorSeasonChoice=choice;}
        if(targetS!==seasonName){sFrom=seasonNow;sAt=t;tempFrom=tempMean;lengthFrom=dayLengthNow;seasonName=targetS;seasonFade=choice==="auto"?9:3.2;}
        const sf=instant?1:smooth((t-sAt)/seasonFade),blend=seasonalBlend(cal),natural=mixObj(palettes[blend.a],palettes[blend.b],blend.f);
        seasonNow=mixObj(sFrom,natural,sf);
        tempMean=tempFrom+(profile.temp-tempFrom)*sf;dayLengthNow=lengthFrom+(profile.dayLength-lengthFrom)*sf;
        timeAtPhase(t);
        if(!allowedWeather(targetS,config.weather))config.weather="auto";
        regionalNow=calendarWeather(cal,hydro.humidity(),seed);
        if(!allowedWeather(targetS,autoWeather)||(t-autoWeatherAt>5.4&&autoWeather!==regionalNow.name)){autoWeather=regionalNow.name;autoWeatherAt=t;}
        const automatic=regionalNow,targetW=config.weather==="auto"?autoWeather:config.weather,intensity=config.intensity;
        const autoEnergy=config.weather==="auto"?automatic.strength:clamp(.60+.18*Math.sin(t*.32)+.11*Math.sin(t*.91),.23,.96);
        weatherEnergy=intensity==="auto"?autoEnergy:({light:.28,moderate:.61,strong:1}[intensity]??autoEnergy);
        if(targetW!==weatherName||intensity!==lastIntensity){wFrom=weatherForcing;wAt=t;weatherName=targetW;lastIntensity=intensity;}
        let target;
        if(config.weather==="auto"){const amp=intensity==="auto"?1:({light:.48,moderate:.82,strong:1.35}[intensity]??1);target={cloud:clamp(automatic.cloud*(.8+.2*amp),0,1),rain:clamp(automatic.rain*amp,0,1),snow:clamp(automatic.snow*amp,0,1),wind:clamp(automatic.wind*amp,0,1),fog:clamp(automatic.fog*amp,0,1),storm:clamp(automatic.storm*amp,0,1)};}
        else target=weatherVector(weatherName,weatherEnergy,t);
        const wf=instant?1:smooth((t-wAt)/2.7);weatherForcing=mixObj(wFrom,target,wf);
        if(seasonName!=="winter")weatherForcing.snow=0;
        if(seasonName==="winter")weatherForcing.storm=0;
        airTemperature=tempMean+(daylight-.45)*7-(atmosphere.rain||0)*3-weatherForcing.wind*1.4+(config.weather==="auto"?automatic.tempAnomaly:0);
        weatherNow={...weatherForcing,cloud:atmosphere.cloud,fog:atmosphere.fog||0,rain:atmosphere.rain||0,snow:seasonName==="winter"?atmosphere.snow||0:0,storm:weatherForcing.storm*clamp((atmosphere.rain||0)*2,0,1)};
        if(seasonName==="summer"||seasonName==="autumn")seasonNow={...seasonNow,winter:0};
        // A date/lighting jump commits the transition endpoint. Returning to
        // ordinary ticking must never replay the previous season for a frame.
        if(instant){sFrom=seasonNow;tempFrom=tempMean;lengthFrom=dayLengthNow;sAt=t-seasonFade;wFrom=weatherForcing;wAt=t-2.7;timeFrom=solarPhase;timeAt=t-1.8;}
      }
      const nav=new Map();
      const key=(i,j)=>i+","+j;
      for(let i=0;i<=Math.ceil(ACTIVE_LAYOUT.navWidth/cell);i++)for(let j=0;j<=Math.ceil(ACTIVE_LAYOUT.navDepth/cell);j++){
        const p=[originNav[0]+i*cell,originNav[1]+j*cell];
        if(free(p))nav.set(key(i,j),{i,j,p,k:key(i,j),neighbors:[]});
      }
      for(const node of nav.values())for(let di=-1;di<=1;di++)for(let dj=-1;dj<=1;dj++){
        if(di===0&&dj===0)continue;
        const n=nav.get(key(node.i+di,node.j+dj));
        if(n&&clearSegment(node.p,n.p))node.neighbors.push(n);
      }
      let duckPos=[0,2.12],duckYaw=.55,route=[],routeAt=0,pause=.4,walking=false;
      let destination=null,activityKind="roam",intentWeather="clear",wetness=0,snowCover=0,stepDistance=0,footSide=1,actionUntil=0,peckUntil=0;
      const treeShake=treeSpecs.map(()=>0),treeDropAt=treeSpecs.map(()=>-100),footprints=[],bursts=[],ripples=[];
      let duckEnergy=.85,duckFull=.76,duckWet=0,duckFeels=13,carried=null,carryUntil=0,nextItemId=1,nextNaturalDrop=5,lastRetarget=-100;
      const shakeStress=treeSpecs.map(()=>0),treeVital=treeSpecs.map(()=>1),buildingState=letters.map(()=>({...initRoof(),...initBuildingMaterial(),household:initHousehold()}));
      const roomFor=(b,i)=>initRoom(buildingZones[i],letters[i].length*bh,letters[i].join("").replace(/0/g,"").length/(letters[i].length*5),b.interiorTemp);for(let i=0;i<buildingState.length;i++)buildingState[i].room=roomFor(buildingState[i],i);
      const worldItems=[],worldCapacity=ACTIVE_LAYOUT.mosaic?112:ACTIVE_LAYOUT.expanded?60:34;
      const swimmingAt=p=>iceCover>.58||hydro.pondLiquid()<.01||(ACTIVE_LAYOUT.expanded&&pondFactor(p)>terrain.pondExtent(hydro.pondLevel()))?0:clamp((hydro.pondLevel()-surfaceHeight(p))/(.17*DUCK_SCALE),0,1)*(1-smooth(iceCover/.58));
      function nearest(p,nodes) {
        let best=null,v=Infinity;
        for(const n of nodes){const score=dist(p,n.p);if(score<v&&clearSegment(p,n.p)){best=n;v=score;}}
        return best;
      }
      const navSeed=nearest(duckPos,nav.values());
      const component=[];
      if(navSeed){
        const visited=new Set([navSeed.k]);const queue=[navSeed];
        for(let i=0;i<queue.length;i++){
          const n=queue[i];component.push(n);
          for(const o of n.neighbors)if(!visited.has(o.k)){visited.add(o.k);queue.push(o);}
        }
      }
      // Local environmental state: a conservative, fixed-step coarse field.
      // Weather is an input, whereas soil moisture, water, ice, fertility and compaction retain history.
      const fieldCellSize=WORLD.fieldSpacing,fieldOrigin=WORLD.fieldOrigin,field=new Array(FIELD_COLUMNS*FIELD_ROWS),fieldCells=[],fieldInterval=FIELD_DT;
      let fieldClock=0,fieldTick=0;

      for(let i=0;i<FIELD_COLUMNS;i++)for(let j=0;j<FIELD_ROWS;j++){
        const p=ACTIVE_LAYOUT.fieldPoint(i,j);if(!onIsland(p))continue;
        const low=Math.max(0,...puddles.map(([x,z,rx,rz])=>Math.max(0,1-Math.hypot((p[0]-x)/(rx+.60),(p[1]-z)/(rz+.50))))),bank=clamp(1.65-pondFactor(p),0,.65);
        const ii=i-ACTIVE_LAYOUT.offset[0],jj=j-ACTIVE_LAYOUT.offset[1],newLand=ACTIVE_LAYOUT.expanded&&!polygonContains(COMPACT_OUTLINE,p),wetHollow=newLand?clamp(-terrain.height(p)/.16,0,1):0,profile=mosaicExtra(p)?mosaicProfile(p):null;
        const c={i,j,p,moisture:clamp(.35+.13*random01(41700+ii*23+jj)+wetHollow*.12+(profile?.moistureDelta||0),.14,.90),water:profile&&profile.wet>.68&&terrain.height(p)<-.085?clamp((profile.wet-.68)*1.8,.10,.58):0,snow:0,ice:0,nutrient:.28+.16*random01(42200+ii*23+jj),compaction:0,temp:13,sun:.8,shelter:0,wind:0,rain:0,snowRate:0,low:clamp(low+bank*.25+wetHollow*.7,0,1),draw:free(p)&&pondFactor(p)>1.25,grassHabitat:pondFactor(p)>1.19&&!buildingZones.some(b=>p[0]>=b.x1-.12&&p[0]<=b.x2+.12&&p[1]>=b.z1-.12&&p[1]<=b.z2+.12)?clamp((Math.abs(p[1]-trailZ(p[0]))-.40)/.45,.08,1):0,grassShoot:0,grassRoot:0,grassN:0,neighbors:[]};
        if(ACTIVE_LAYOUT.mosaic){c.substrate=profile?.wet>.45?"clayey-alluvium":profile?.ridge>.38?"gravelly-loam":profile?.wood>.46?"organic-loam":"loam";c.hydraulicScale=profile?clamp(1-.83*profile.wet+.40*profile.ridge+.14*profile.wood,.17,1.48):1;}initAir(c);field[fieldIndex(i,j)]=c;fieldCells.push(c);
      }
      for(const c of fieldCells)for(const [di,dj] of [[-1,0],[1,0],[0,-1],[0,1]]){const n=gridAt(field,c.i+di,c.j+dj);if(n)c.neighbors.push(n);}
      for(const c of fieldCells){c.airPhaseHeat=c.airSensiblePending=c.pondSensiblePending=0;c.shortwaveWm2=c.longwaveWm2=c.netRadiationWm2=0;c.albedo=.20;}
      const snapshotField=createFieldSnapshotter(fieldCells),snapshotRenderField=createRenderFieldSnapshotter(fieldCells),region=regionGeometry(outline,fieldCells.length);
      function localEnv(p){
        const i=Math.round((p[0]-fieldOrigin[0])/fieldCellSize),j=Math.round((p[1]-fieldOrigin[1])/fieldCellSize),direct=gridAt(field,i,j);if(direct)return direct;
        let best=fieldCells[0],d=Infinity;for(let di=-2;di<=2;di++)for(let dj=-2;dj<=2;dj++){const c=gridAt(field,i+di,j+dj);if(c){const q=dist(p,c.p);if(q<d){best=c;d=q;}}}return best;
      }
      const roofAt=p=>buildingZones.findIndex(b=>p[0]>=b.x1&&p[0]<=b.x2&&p[1]>=b.z1&&p[1]<=b.z2);
      const roofDrain=i=>{const b=buildingZones[i],x=(b.x1+b.x2)/2,a=localEnv([x,b.z1-.60]),d=localEnv([x,b.z2+.60]);const tilt=buildingState[i].structure?.tiltX||0;return Math.abs(tilt)>.001?(tilt>0?d:a):a.height<d.height?a:d;};
      const erodibility=p=>{if(pondFactor(p)<1.22||terrain.edgeDistance(p)<.52)return 0;for(const b of buildingZones)if(Math.hypot(p[0]-clamp(p[0],b.x1,b.x2),p[1]-clamp(p[1],b.z1,b.z2))<.65)return 0;for(const [x,z] of treeSpecs)if(dist(p,[x,z])<.65)return 0;return 1;};
      let refuge=initRefuge();
      const inRefuge=()=>dist(duckPos,REFUGE.p)<REFUGE.radius;
      const refugeRoofAt=p=>Math.abs(p[0]-REFUGE.p[0])<.595&&Math.abs(p[1]-REFUGE.p[1])<.47;
      const refugeOutlet=()=>localEnv([REFUGE.p[0],REFUGE.p[1]+.78]);
      const hydro=createHydrology(fieldCells,{terrain,pondFactor,localEnv,buildings:buildingState,roofAt,roofDrain,erodibility,itemWater:()=>worldItems.reduce((s,o)=>s+(o.boundWater||0),0)+(held?.boundWater||0),refugeWater:()=>refuge.water+refuge.roofWater+refuge.roofSnow,refugeRoofAt,refugeIntercept:(rain,snow)=>interceptRefugeRoof(refuge,rain,snow)});
      const landHeat=createLandHeat(fieldCells),airHeat=createAirHeat(fieldCells);
      const surfaceHeight=reliefSampler(fieldCells,terrainHeight);
      let meshVersion=-1,meshCache=null;
      function committedMesh(){if(meshVersion!==terrainRevision){meshCache=reliefMesh(terrainMesh(),surfaceHeight);meshVersion=terrainRevision;}return meshCache;}
      const speciesFor=(p,id=0)=>{const c=localEnv(p);if(mosaicExtra(p)&&!MOSAIC_CONTROL){const m=mosaicProfile(p);if(m.wet>.42)return "sedge";if(m.ridge>.35)return "steppe";if(m.wood>.46)return "shadeforb";return id%3===0?"clover":"forb";}if(pondFactor(p)<1.65||(ACTIVE_LAYOUT.expanded&&!polygonContains(COMPACT_OUTLINE,p)&&terrain.height(p)<-.045))return "marsh";if(treeSpecs.some(t=>dist(p,t)<2.5)||c.shelter>.32)return "woodland";if(terrain.height(p)>.12||c.moisture<.34)return "dryland";return id%3===0?"clover":"meadow";};
      for(const c of fieldCells){c.herbSeedBank=emptySeedBank();c.pSeed=0;}let succession=initialSuccession(),forest=initialForest(),foodWeb=initFoodWeb(),mosaicStats=initMosaicStats();
      let treeN=treeSpecs.map(()=>.065),duckN=.004,nInput=0,nLost=0,nInitial=0,lastDropping=0,births=0,germinations=0,decomposed=0,drinks=0;
      let ecosystemInputs={depositedN:0,depositedP:0,fixedN:0};
      let litter=newLitter(treeSpecs);const treeCarbon=treeN.map((n,i)=>matureTreeBiomass(n*TREE_CN,treeSpecs[i][2],treeNeedle(i)));let duckMetabolism=initDuckMetabolism(duckFull),brain=initBrain(),duckLifecycle=initDuckLifecycle(),treeLifecycle=treeCarbon.map(b=>initTreeLifecycle(biomassTotal(b)));
      const carbon=createCarbonCycle(fieldCells,()=>worldItems.reduce((a,o)=>a+itemCarbon(o),0)+itemCarbon(held)+treeCarbon.reduce((a,b)=>a+biomassTotal(b),0)+duckCarbon(duckMetabolism)+refuge.foodC+fieldCells.reduce((a,c)=>a+turfCarbon(c)+soilLifeC(c)+seedBankC(c)+forestCellC(c)+faunaC(c),0)+litterAir(litter,"c"),()=>hydro.carbonTotal());
      hydro.initCarbon(carbon);
      for(const c of fieldCells){initTurf(c,hydro);initSoilLife(c,hydro);initNutrient(c,treeSpecs,roofAt,trailZ);}// Fresh-world nitrogen is redistributed once, before the initial audit.
      // Existing saves restore their original pools, never rebalance retrospectively.
      for(let i=0;i<treeSpecs.length;i++){const [x,z]=treeSpecs[i],c=localEnv([x,z]),roots=[c,...c.neighbors,...c.neighbors.flatMap(r=>r.neighbors)].filter((r,k,a)=>a.indexOf(r)===k&&!r.pondCell&&roofAt(r.p)<0),need=Math.min(treeN[i],treeNitrogenRequirement(treeCarbon[i])),surplus=treeN[i]-need;if(roots.length){treeN[i]=need;for(const r of roots)r.humusN+=surplus/roots.length;}}
      // Fresh soil mineral N is a finite representative soil-test stock; retain
      // the remainder in the local organic pool before the first audit.
      for(const c of fieldCells)if(!c.pondCell&&c.nMass>INITIAL_MINERAL_N_CAP){c.humusN+=c.nMass-INITIAL_MINERAL_N_CAP;c.nMass=INITIAL_MINERAL_N_CAP;hydro.normalize(c);}
      hydro.initChemistry();for(const c of fieldCells){initForestCell(c,clamp(1-Math.min(...treeSpecs.map(t=>dist(c.p,t)))/3,0,1));initFauna(c,true);}
      const organicOf=kind=>({seed:.0018,flower:.0015,leaf:.0011,stone:0,fruit:.0022}[kind]||0);
      function rayRect(p,dir,b,limit){
        let lo=0,hi=limit;for(const [k,min,max] of [[0,b.x1,b.x2],[1,b.z1,b.z2]]){if(Math.abs(dir[k])<1e-7){if(p[k]<min||p[k]>max)return false;continue;}let a=(min-p[k])/dir[k],v=(max-p[k])/dir[k];if(a>v)[a,v]=[v,a];lo=Math.max(lo,a);hi=Math.min(hi,v);if(hi<lo)return false;}return hi>=0&&lo<=limit;
      }
      function rayCircle(p,dir,x,z,r,limit){const dx=x-p[0],dz=z-p[1],u=clamp(dx*dir[0]+dz*dir[1],0,limit);return Math.hypot(dx-dir[0]*u,dz-dir[1]*u)<r;}
function influenceAt(p){return influenceAtPoint(disturbances,p);}
      function applyInfluence(kind,p,strength){
        if(!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||!onIsland(p)||!forceLabels[kind])return {ok:false,message:"Invalid influence location."};
        let message="";
        strength=clamp(Number(strength)||.75,.1,1);
        if(["seed","stone","leaf"].includes(kind)){
          let count=0;const label=kind==="seed"?"seeds":kind==="stone"?"pebbles":"leaves";
          for(let i=0;i<Math.round(1+strength*3);i++){const a=i*2.4,r=i*.19,q=[p[0]+Math.cos(a)*r,p[1]+Math.sin(a)*r];if(!onIsland(q))continue;const placed=addGroundItem(kind,q,"loose",null,physics?dropHeight(q,strength)+i*.14:null);if(placed){count++;nInput+=placed.organicN;}}
          if(!count)return {ok:false,message:"No room for more "+label+"."};
          message=kind==="seed"?count+" seeds scattered · wildlife or germination.":count+" "+label+" released · gravity and collisions act.";

        }else if(kind==="nutrient"){
          nInput+=hydro.depositN(p,.018*strength,true);hydro.addPhosphorus(p,.018*.13*strength);message="Nutrients deposited · soil and plants respond over time.";
        }else{
          const f={kind,p:p.slice(),strength,radius:1.65+.65*strength,age:0,decay:kind==="wind"?2.1:5.5};
          disturbances.push(f);if(disturbances.length>48)disturbances.shift();
          message=forceLabels[kind]+" · local influence will fade.";
        }
        influenceEvents++;return {ok:true,message};
      }
      function exposureAt(p,w){
        const sunD=solar.vector,h=Math.hypot(sunD[0],sunD[2])||1,dir=[sunD[0]/h,sunD[2]/h],shadowLength=solar.altitudeDeg>0?clamp(h/Math.max(.06,sunD[1]),.10,8):0;
        let shade=0,shelter=0;const cell=localEnv(p),speed=Math.hypot(cell.windX,cell.windZ),windDir=speed>.1?[-cell.windX/speed,-cell.windZ/speed]:[-Math.cos(regionalNow.angle),-Math.sin(regionalNow.angle)];
        for(let i=0;i<buildingZones.length;i++){const b=buildingZones[i];if(rayRect(p,dir,b,(i===2?3.2:2.7)*shadowLength))shade=Math.max(shade,.86);
          if(rayRect(p,windDir,b,2.15))shelter=Math.max(shelter,.62);
          const dx=p[0]-clamp(p[0],b.x1,b.x2),dz=p[1]-clamp(p[1],b.z1,b.z2);shelter=Math.max(shelter,.48*clamp(1-Math.hypot(dx,dz)/1.10,0,1));
        }
        const buildingShade=shade;for(let i=0;i<treeSpecs.length;i++){const [x,z,size]=treeSpecs[i],shape=treeCrownState(treeCarbon[i],size,treeNeedle(i),treeLifecycle[i].initialC),foliage=clamp(shape.lai/(treeNeedle(i)?5:3.5),0,1),r=.44*size*shape.width;
          if(rayCircle(p,dir,x,z,r,1.55*size*shadowLength))shade=Math.max(shade,.55*foliage);
          if(rayCircle(p,windDir,x,z,r,1.5*size))shelter=Math.max(shelter,.43*foliage);
          shelter=Math.max(shelter,.70*foliage*clamp(1-dist(p,[x,z])/(r+.75),0,1));
        }
        shade=Math.max(shade,.35*(cell.understoryCover||0));shelter=Math.max(shelter,.25*(cell.understoryCover||0));if(refugeRoofAt(p)){shade=1;shelter=Math.max(shelter,.9);}
        const f=influenceAt(p),sun=daylight*(1-cell.airCloud*.73)*(1-shade*.86)*(1-.9*clamp(f.shade,0,1)),wind=clamp((Math.hypot(cell.windX,cell.windZ)/5.8+f.wind)*(1-shelter*.65),0,1),rain=clamp((cell.cloudRain||0)*(1-shelter*.66),0,1),snowRate=clamp((cell.cloudSnow||0)*(1-shelter*.42),0,1);
        return {sun,shelter,wind,rain,snowRate,shade,buildingShade,thermal:clamp(f.heat-f.cold,-1.5,1.5)*12,disturbance:clamp(f.wind+f.rain*.48+Math.abs(f.heat-f.cold)*.32,0,1)};
      }
      function depositImpact(p,impact){
        const c=localEnv(p);if(!c)return;
        const distribute=(cell,weight)=>{const v=impact.compaction||0;cell.compaction=clamp(cell.compaction+v*weight*(v>=0?1-cell.compaction:cell.compaction),0,1);};
        distribute(c,1);for(const n of c.neighbors)distribute(n,.17);
      }
      // Light is computed on the field clock. Shared root demand weights are
      // apportioned over the exact root neighbourhood used by each plant.
      function rootWaterSupply(roots,weights,depth,group,q,source){const accessible=roots.map((r,i)=>!r.pondCell&&roofAt(r.p)<0&&!refugeRoofAt(r.p)?weights[i]*hydro.rootWaterFit(r.p,depth):0),sum=accessible.reduce((n,w)=>n+w,0);return sum>0?roots.reduce((n,r,i)=>n+(accessible[i]>0?hydro.transpire(r.p,q*accessible[i]/sum,depth,group,source.p):0),0):0;}
      function rootRespirationSupply(roots,weights,spec,q){const sum=weights.reduce((n,w)=>n+w,0);if(!(q>0&&sum>0))return 0;let paid=0;for(let i=0;i<roots.length;i++){const r=roots[i];if(r.pondCell||roofAt(r.p)>=0||refugeRoofAt(r.p))continue;const want=q*weights[i]/sum,internal=want*rootVentilation(spec,0,r.compaction,r.hydroperiod,r.water);paid+=hydro.recordRootInternalOxygen(internal)+hydro.consumeSoilOxygen(r.p,want-internal,"root");}return Math.min(q,paid);}
      function allocateCanopy(){
        const adult=new Map(),low=new Map(),add=(map,c,e)=>{if(!map.has(c))map.set(c,[]);map.get(c).push(e);};
        const treeRoots=c=>[c,...c.neighbors,...c.neighbors.flatMap(r=>r.neighbors)].filter((r,k,a)=>a.indexOf(r)===k&&!r.pondCell&&roofAt(r.p)<0&&!refugeRoofAt(r.p));
        const demand=(roots,weights,group,amount)=>{const sum=weights.reduce((n,w)=>n+w,0);if(sum>0)for(let i=0;i<roots.length;i++)roots[i].rootDemand[group]+=amount*weights[i]/sum;};
        for(const c of fieldCells){c.rootDemand=[0,0,0];c.treeLightCapacity=0;c.turfLightCapacity=0;c.mossLightCapacity=0;c.treeVaporRate=c.turfVaporRate=c.mossVaporRate=0;c.vegetationCover=0;c.canopyAbsorbed=c.canopyShortwaveWm2=c.canopyLongwaveWm2=c.canopyReflectedWm2=0;}
        for(let i=0;i<treeSpecs.length;i++){
          const [x,z,size]=treeSpecs[i],b=treeCarbon[i],center=localEnv([x,z]),kind=treeNeedle(i)?"needle":"tree",r=.44*size*treeCrownState(b,size,treeNeedle(i),treeLifecycle[i].initialC).width;
          if(treeLifecycle[i].phase!=="alive"||b.leaf<=0)continue;
          const candidates=treeRoots(center).map(c=>[c,crownCoverage(c.p,[x,z],r)]).filter(q=>q[1]>0),area=Math.PI*(r*WORLD.lengthMeters)**2;
          if(!candidates.length)candidates.push([center,Math.min(1,area/CELL_M2)]);
          // Fractional crown footprint. Effective optical depth is based
          // on saturation within the crown, not arbitrary total leaf area.
          const within=opticalDepth(b.leaf,kind,area),coverSum=candidates.reduce((n,q)=>n+q[1],0),scale=Math.min(1,area/CELL_M2/Math.max(1e-12,coverSum));
          for(const [c,f] of candidates){const cover=clamp(f*scale,0,1),abs=cover*(-Math.expm1(-within));add(adult,c,{center,kind,depth:-Math.log(Math.max(1e-9,1-abs))});}
        }
        for(const o of worldItems)if(o.stage==="planted"||o.stage==="woody"){o.lightCapacity=0;o.vaporRate=0;const c=localEnv(o.p),woody=o.stage==="woody",spec=woody?{...WOODY[o.woodKind],shape:o.woodKind}:PLANTS[o.species]||PLANTS.meadow,shape=lowPlantState(o.biomass,spec,woody),candidates=[c,...c.neighbors].filter(r=>!r.pondCell&&roofAt(r.p)<0&&!refugeRoofAt(r.p)).map(r=>[r,crownCoverage(r.p,o.p,shape.radius)]).filter(q=>q[1]>0);if(!candidates.length&&!c.pondCell&&roofAt(c.p)<0)candidates.push([c,Math.min(1,shape.area/CELL_M2)]);const sum=candidates.reduce((n,q)=>n+q[1],0),scale=Math.min(1,shape.area/CELL_M2/Math.max(1e-12,sum)),within=opticalDepth(o.biomass.leaf,shape.kind,shape.area);for(const [r,f] of candidates){const cover=clamp(f*scale,0,1),abs=cover*(-Math.expm1(-within));add(low,r,{o,kind:shape.kind,depth:-Math.log(Math.max(1e-9,1-abs))});}}
        for(const c of fieldCells){
          if(c.pondCell||roofAt(c.p)>=0||refugeRoofAt(c.p))continue;
          const incoming=c.canopyIncident,top=adult.get(c)||[],lower=low.get(c)||[];
          const turfDepth=opticalDepth(c.grassShoot||0,"turf")*(1-.92*c.snow),mossDepth=opticalDepth(c.mossC||0,"moss")*(1-.85*c.snow),t=interceptLayer(incoming,top),l=interceptLayer(t.remaining,[...lower,{depth:turfDepth}]),m=interceptLayer(l.remaining,[{depth:mossDepth}]);
          const depth=top.concat(lower).reduce((n,e)=>n+e.depth,0)+turfDepth+mossDepth,cover=clamp(-Math.expm1(-depth),0,1),captured=Math.max(0,incoming-m.remaining);
          const r=canopyRadiationBudget({incident:incoming,intercepted:captured,cover,albedo:c.albedo,skyEmissivity:c.skyEmissivity,airTemp:c.airTemp,surfaceTemp:c.surfaceTemp,groundSkyLongwave:c.longwaveWm2});
          c.vegetationCover=cover;c.canopyAbsorbed=r.canopySW;c.canopyShortwaveWm2=r.canopySW;c.canopyLongwaveWm2=r.canopyLW;c.canopyReflectedWm2=r.reflected;c.shortwaveWm2=r.groundSW;c.longwaveWm2=r.groundLW;c.netRadiationWm2=r.groundSW+r.groundLW;
          const vapor=evaporationLimit({airTemp:c.airTemp,surfaceTemp:c.airTemp,humidity:c.airHumidity,wind:Math.hypot(c.windX,c.windZ)*VELOCITY_TO_MS,netRadiation:r.canopySW+r.canopyLW,aeroFraction:cover},WORLD.fieldArea,1).volume,share=q=>captured>0?vapor*q/captured:0,absorb=q=>q*(1-CANOPY_ALBEDO);
          top.forEach((e,i)=>{e.center.treeLightCapacity+=carbonCapacity(absorb(t.shares[i]),e.kind);e.center.treeVaporRate+=share(t.shares[i]);});
          lower.forEach((e,i)=>{e.o.lightCapacity+=carbonCapacity(absorb(l.shares[i]),e.kind);e.o.vaporRate+=share(l.shares[i]);});
          c.turfLightCapacity=carbonCapacity(absorb(l.shares[lower.length]),"turf");c.turfVaporRate=share(l.shares[lower.length]);
          c.mossLightCapacity=carbonCapacity(absorb(m.absorbed),"moss");c.mossVaporRate=share(m.absorbed);
          const wue=waterUseEfficiency(c.airTemp,c.airHumidity);c.rootDemand[0]+=Math.min(c.turfLightCapacity/wue,c.turfVaporRate)+Math.min(c.mossLightCapacity/wue,c.mossVaporRate);
        }
        for(let i=0;i<treeSpecs.length;i++){const [x,z]=treeSpecs[i],c=localEnv([x,z]),roots=treeRoots(c),depth=rootingDepth(WOODY[treeKinds[i]],treeCarbon[i].root,treeLifecycle[i].initialC*.23,true),weights=roots.map(r=>hydro.rootWaterFit(r.p,depth)/(.45+dist(r.p,[x,z])));demand(roots,weights,2,Math.min(c.treeLightCapacity/waterUseEfficiency(c.airTemp,c.airHumidity),c.treeVaporRate));}
        for(const o of worldItems)if(o.stage==="planted"||o.stage==="woody"){const c=localEnv(o.p),woody=o.stage==="woody",spec=woody?WOODY[o.woodKind]:PLANTS[o.species]||PLANTS.meadow,depth=rootingDepth(spec,o.biomass.root,woody?.025:.012),roots=[c,...c.neighbors].filter(r=>!r.pondCell&&roofAt(r.p)<0&&!refugeRoofAt(r.p)),reach=clamp(o.biomass.root/(.25*Math.max(.00015,itemCarbon(o))),.08,1.5)*clamp(Math.sqrt(itemCarbon(o)/.04),.25,1),weights=roots.map(r=>(woody?(r===c?1:.45*clamp(Math.sqrt(o.biomass.root/.006),.05,1)):(r===c?1:spec.roots*.6*reach)*(.15+r.nutrient)*(.15+r.rootOxygen))*hydro.rootWaterFit(r.p,depth));demand(roots,weights,woody?2:1,Math.min(o.lightCapacity/waterUseEfficiency(c.airTemp,c.airHumidity),o.vaporRate));}
      }
      function advanceField(h){
        fieldTick++;
        for(const c of fieldCells)c.understoryCover=0;for(const o of worldItems)if(o.stage==="woody"){const c=localEnv(o.p),cover=clamp((o.biomass.leaf||0)/.018,0,1);c.understoryCover=clamp(c.understoryCover+cover,0,1);for(const n of c.neighbors)n.understoryCover=clamp(n.understoryCover+.19*cover,0,1);}
        const boundary=config.weather==='auto'?regionalNow:{...regionalNow,pressure:1019-17*Math.max(weatherForcing.rain,weatherForcing.snow)-7*weatherForcing.storm-4*weatherForcing.cloud};
        const energyBefore=airHeat.energy(),driftX=atmosphere.cloudDriftX||0,driftZ=atmosphere.cloudDriftZ||0;atmosphere=advanceAtmosphere(fieldCells,h,{t:seconds,weather:weatherForcing,regional:boundary,temp:airTemperature,humidity:hydro.humidity(),daylight,previous:atmosphere});airHeat.boundary(energyBefore);
        for(const c of fieldCells){const ex=exposureAt(c.p,weatherNow);Object.assign(c,ex);let heat=0;for(let i=0;i<buildingZones.length;i++){const b=buildingZones[i],d=Math.hypot(c.p[0]-clamp(c.p[0],b.x1,b.x2),c.p[1]-clamp(c.p[1],b.z1,b.z2));if(d<1.6)heat+=(buildingState[i].wallTemp-c.airTemp)*.19*Math.exp(-d*2.1);}
          c.buildingHeat=heat;c.temp=c.airTemp+3.1*c.sun-1.45*ex.shade-c.snow*.68+ex.thermal+heat;
          const albedo=c.pondCell?.08:clamp(.23-.07*c.moisture+.05*(c.grassShoot||0)/.02+.55*c.snow+.18*c.ice,.08,.86),rad=radiationBudget(solar,{cloud:c.airCloud,shade:Math.max(ex.shade,influenceAt(c.p).shade||0),albedo,airTemp:c.airTemp,surfaceTemp:c.pondCell?c.temp:c.surfaceTemp,humidity:c.airHumidity,normal:c.pondCell?[0,1,0]:terrainNormal(c)});const roofed=(roofAt(c.p)>=0||refugeRoofAt(c.p))&&!c.pondCell;c.shortwaveWm2=roofed?0:rad.shortwave;c.longwaveWm2=roofed?0:rad.longwave;c.netRadiationWm2=c.shortwaveWm2+c.longwaveWm2;c.albedo=rad.albedo;c.skyEmissivity=rad.skyEmissivity;const canopyShade=clamp(Math.max(ex.buildingShade,influenceAt(c.p).shade||0),0,1);c.canopyIncident=roofed?0:rad.directUnshaded*(1-canopyShade)+rad.diffuseUnshaded*(1-.25*canopyShade);}
        allocateCanopy();const f=influenceAt([pond.x,pond.z]),temp=airTemperature+clamp(f.heat-f.cold,-1.5,1.5)*12;
        hydro.step(h,{airTemperature:temp,daylight,solar,weather:weatherForcing,regional:boundary,season:seasonName,time:seconds,local:influenceAt,manual:config.weather!=="auto",intensity:config.intensity,mulchAt:p=>{const c=localEnv(p);return c.freshLeafC+c.agedLeafC>.003||worldItems.some(o=>o.stage==="mulch"&&dist(o.p,p)<.85)}});
        hydro.prepareRootBudgets();landHeat.step(h);airHeat.step();for(const c of fieldCells){hydro.normalize(c);
          if(!c.pondCell&&roofAt(c.p)<0){const precipitation=h*WORLD.fieldArea*(c.cloudRain*RAIN_DEPTH_PER_ACTIVE_SECOND+c.cloudSnow*SNOW_DEPTH_PER_ACTIVE_SECOND),dep=regionalNutrientDeposition(precipitation,h);const at=refugeRoofAt(c.p)?refugeOutlet().p:c.p,n=hydro.depositN(at,dep.nitrogen,true);hydro.addPhosphorus(at,dep.phosphorus);nInput+=n;ecosystemInputs.depositedN+=n;ecosystemInputs.depositedP+=dep.phosphorus;}
          advanceSoilLife(c,h,daylight,hydro,carbon);advanceForestSoil(c,h,carbon,forest,hydro);advanceFauna(c,h,{carbon,hydro,stats:foodWeb});advanceNutrient(c,h,soilMicrobialActivity(c),hydro,carbon,litter);advanceTurf(c,h,daylight,hydro,carbon);}spreadGroundLife(fieldCells,h,fieldTick,hydro,carbon,seasonName);if(fieldTick%150===75)herbSuccessionDay();driftLitter(fieldCells,h,roofAt,hydro);carbon.step(h);for(let i=0;i<buildingZones.length;i++){const b=buildingZones[i],state=buildingState[i],c=localEnv([(b.x1+b.x2)/2,(b.z1+b.z2)/2]),corners=[[b.x1,b.z1],[b.x2,b.z1],[b.x1,b.z2],[b.x2,b.z2]].map(localEnv),occupants=residents.filter((r,k)=>islandResidents.plans[k].building===i&&r.distance<=1e-6).length,phase=islandCalendar(seconds,calendarOffsetDays).phase,awake=phase<.23||phase>.91?0:occupants;stepRoom(state.room,h,{outside:c.airTemp,humidity:c.airHumidity,wallTemp:state.wallTemp,wind:c.wind,rain:c.rain,snow:c.snowRate,storm:weatherNow.storm,sun:c.sun,night:nightMix,occupants,awake,crack:state.structure.crack,corrosion:state.structure.corrosion,condense:q=>hydro.indoorCondensate(i,q)});state.interiorTemp=state.room.temp;serviceBuilding(state,h,{occupants:awake,daylight,rain:c.rain,storm:weatherNow.storm});const loss=advanceStructure(state,h,{corners,width:b.x2-b.x1,depth:b.z2-b.z1,wind:c.wind,roofSnow:state.roofSnow,occupants});if(loss>0)hydro.depositSediment(roofDrain(i).p,loss);}atmosphere.humidity=fieldCells.reduce((s,c)=>s+c.airHumidity,0)/fieldCells.length;atmosphere.cloud=fieldCells.reduce((s,c)=>s+c.airCloud,0)/fieldCells.length;const cloudy=fieldCells.reduce((s,c)=>s+c.airCloud,0);atmosphere.cloudBaseM=cloudy>.01?fieldCells.reduce((s,c)=>s+c.cloudBaseM*c.airCloud,0)/cloudy:null;atmosphere.cloudTopM=cloudy>.01?fieldCells.reduce((s,c)=>s+c.cloudTopM*c.airCloud,0)/cloudy:null;atmosphere.cloudWindX=fieldCells.reduce((s,c)=>s+c.cloudWindX,0)/fieldCells.length;atmosphere.cloudWindZ=fieldCells.reduce((s,c)=>s+c.cloudWindZ,0)/fieldCells.length;atmosphere.cloudDriftX=driftX+atmosphere.cloudWindX*h*.24;atmosphere.cloudDriftZ=driftZ+atmosphere.cloudWindZ*h*.24;atmosphere.rain=fieldCells.reduce((s,c)=>s+c.cloudRain,0)/fieldCells.length;atmosphere.snow=fieldCells.reduce((s,c)=>s+c.cloudSnow,0)/fieldCells.length;atmosphere.fog=fieldCells.reduce((s,c)=>s+clamp((c.airHumidity-.72)/.25,0,1)*(1-.65*clamp(Math.hypot(c.windX,c.windZ)/5.8,0,1))*(.55+.45*(1-daylight)),0)/fieldCells.length;weatherNow={...weatherForcing,cloud:atmosphere.cloud,fog:atmosphere.fog,rain:atmosphere.rain,snow:atmosphere.snow,storm:weatherForcing.storm*clamp(atmosphere.rain*2,0,1)};
        if(fieldTick%5===0&&fieldCells.some(c=>Math.abs(c.relief-c.meshRelief)>.00015)){for(const c of fieldCells)c.meshRelief=c.relief;terrainRevision++;}
        const n=fieldCells.length;soilMoisture=fieldCells.reduce((s,c)=>s+c.moisture,0)/n;snowCover=fieldCells.reduce((s,c)=>s+c.snow,0)/n;wetness=clamp(fieldCells.reduce((s,c)=>s+c.water+Math.max(0,c.moisture-.4)*.4,0)/n,0,1);iceCover=hydro.iceCover();
      }
      function stampTrack(p,yaw){
        const c=localEnv(p),inSnow=c.snow>.15||snowCover>.32,visible=inSnow||c.moisture>.30||c.water>.09;
        const press=(.032+.095*c.moisture+.065*c.snow)*(1+c.compaction*.12)*DUCK_SCALE;
        depositImpact(p,{compaction:press,water:duckWet*.009,moisture:duckWet*.002});
        if(!visible)return;
        const existing=footprints.find(f=>dist(f.p,p)<.13*DUCK_SCALE&&f.snow===inSnow);
        if(existing){existing.strength=clamp((existing.strength||.5)+press*.94,0,1);existing.age=Math.max(0,existing.age-2);existing.yaw=yaw;}
        else{footprints.push({p:p.slice(),yaw,age:0,snow:inSnow,strength:clamp(.28+.48*c.moisture+.35*c.snow,0,1)});if(footprints.length>95)footprints.shift();}
      }
      function usableSpot(p,space=.28){
        if(free(p)&&pondFactor(p)>1.14&&!worldItems.some(o=>dist(o.p,p)<space))return p.slice();
        let best=null,d=Infinity;for(const n of component){if(pondFactor(n.p)<1.14||worldItems.some(o=>dist(o.p,n.p)<space))continue;const e=dist(n.p,p);if(e<d){best=n.p;d=e;}}
        return best?best.slice():null;
      }
      function dropHeight(p,strength=.75){
        let y=1.15+.6*strength;
        for(const b of buildingZones)if(p[0]>=b.x1&&p[0]<=b.x2&&p[1]>=b.z1&&p[1]<=b.z2)y=Math.max(y,4.25);
        for(const [x,z,size] of treeSpecs)if(dist(p,[x,z])<size*.55)y=Math.max(y,size*1.65+.5);
        return y;
      }
      function addGroundItem(kind,p,stage="loose",existing=null,spawnY=null,nutrientMass=null,carbonMass=null){
        if(worldItems.length+(held?1:0)>=worldCapacity||!itemTypes[kind])return null;
        const spot=physics&&stage==="loose"&&Number.isFinite(spawnY)&&onIsland(p)?p.slice():usableSpot(p);if(!spot)return null;
        const cell=localEnv(spot),item=existing?{...existing,p:spot,stage,groundAge:0,growth:stage==="planted"?.12:0,stress:existing.stress||0}:{id:nextItemId++,kind,p:spot,stage,groundAge:0,age:0,quality:1,moisture:cell.moisture*.25,growth:stage==="planted"?.12:0,stress:0};
        item.species=existing?.species??speciesFor(spot,item.id);item.wear=existing?.wear??0;item.boundWater=existing?.boundWater??0;item.fruitN=existing?.fruitN??0;item.fruitRipeness=existing?.fruitRipeness??0;delete item.physics;delete item.spawnY;if(Number.isFinite(spawnY))item.spawnY=spawnY+Math.max(0,surfaceHeight(spot));item.organicN=existing?.organicN??nutrientMass??organicOf(kind);if(stage==="planted"){item.plantAge=0;item.phase="seedling";item.nextSeed=0;}
        if(!existing){const mass=carbonMass??(stage==="planted"?item.organicN*HERB_CN:defaultCarbon(kind,item.organicN));if(stage==="planted")item.biomass=lowPlantBiomass(mass,PLANTS[item.species]||PLANTS.meadow);else item.carbon=mass;if(carbonMass===null)carbon.input(mass);}
        if(!item.material||item.material.kind!==item.kind)item.material=makeMaterial(item.kind,cell.temp,itemCarbon(item));
        if(stage==="planted")item.viability??=initHerbViability(item.biomass);if(stage==="mulch")item.quality=Math.max(.25,item.quality);
        worldItems.push(item);return item;
      }
      function initLife(){
        for(const [kind,p] of [["seed",[0,1.03]],["seed",[-2.75,2.48]],["flower",[-3.8,.72]],["flower",[3.85,1.0]],["leaf",[-4.55,2.9]],["leaf",[4.68,3.30]],["stone",[-1.85,3.44]],["stone",[4.0,2.16]]])addGroundItem(kind,p);
        for(const p of [[-4.2,-.1],[3.9,.35],[-1.75,3.1],...(ACTIVE_LAYOUT.expanded?[[-8.35,3.1],[7.7,4.75],[-3.5,-5.45],[3.5,-5.45]]:[])]){const o=addGroundItem("flower",p,"planted",null,null,.006);if(o){o.growth=.57;o.phase="vegetative";}}
        for(const p of [[-3.9,2.25],...(ACTIVE_LAYOUT.expanded?[[7.65,-1.85],[-7.25,1.4]]:[])])addWoody(p,"shrub",.012,.012/WOOD_CN,true);
        if(ACTIVE_LAYOUT.mosaic){for(const [x,z,kind,control] of MOSAIC_HERBS){const o=addGroundItem("flower",[x,z],"planted",null,null,.006);if(o){o.species=mosaicHerbKind(kind,control);o.growth=.57;o.phase="vegetative";}}for(const [x,z,kind] of MOSAIC_SHRUBS)addWoody([x,z],mosaicWoodKind(kind),.012,.012/WOOD_CN,true);}
      }
      function addWoody(p,kind,m,n,fresh=false){if(!Object.hasOwn(WOODY,kind))return null;const o=addGroundItem("flower",p,"planted",null,null,n,m);if(!o)return null;o.stage="woody";o.woodKind=kind;o.species=kind;o.biomass=lowPlantBiomass(m,{...WOODY[kind],shape:kind},true);o.growth=fresh?.31:.08;o.origin=fresh?"initial-understory":"woody-seed-bank";o.viability=initHerbViability(o.biomass);o.phase=fresh?"juvenile":"seedling";return o;}

      function findGroundItem(id){return worldItems.find(o=>o.id===id);}
      function canCollect(o){return o&&o.stage!=="mulch"&&o.stage!=="planted"&&o.stage!=="woody"&&(!o.physics||(!o.physics.fallingOut&&o.physics.y<.52&&o.physics.speed<1.4&&free(o.p)));}
      function flattenCarbon(o){if(o.biomass){o.carbon=biomassTotal(o.biomass);delete o.biomass;}}
      function decayCarbon(o,p,fraction){flattenCarbon(o);const q=itemCarbon(o)*clamp(fraction,0,1);o.carbon=Math.max(0,itemCarbon(o)-q);if(pondFactor(p)<1.04)hydro.depositOrganic(p,q);else{carbon.deposit(localEnv(p),q);}}
      function consumeSeed(o){
        remember(duckPos,.8);duckN+=o.organicN||0;hydro.releaseItemWater(o.boundWater||0,false,o.p);o.boundWater=0;if(o.material)o.material.frozenWater=0;duckMetabolism.ingested+=itemCarbon(o);duckMetabolism.gut+=itemCarbon(o);o.carbon=0;delete o.biomass;delete brain.food[o.id];duckFull=clamp(duckMetabolism.gut/GUT_CAP,0,1);duckEnergy=clamp(duckEnergy+.03,0,1);
        carried={...o};carryUntil=seconds+.85;peckUntil=seconds+1.1;pause=Math.max(pause,1.0);showAction(o.kind==="fruit"?"Eating fruit · feeling better":"Eating seeds · feeling better");actionUntil=seconds+2.2;burst(duckPos[0],duckPos[1],.38,"flower",4);
      }
      function collectItem(id,forage=false){
        const i=worldItems.findIndex(o=>o.id===id),o=worldItems[i];
        if(!canCollect(o)||dist(duckPos,o.p)>.26||held)return false;
        worldItems.splice(i,1);
        if(forage&&(o.kind==="seed"||o.kind==="fruit")){consumeSeed(o);return true;}
        held={...o,p:null,stage:"held",heldAt:seconds};carried=held;carryUntil=Infinity;peckUntil=seconds+.65;pause=.65;
        showAction("Duck investigates a "+itemTypes[o.kind].name.toLowerCase());actionUntil=seconds+2;return true;
      }
      function requestPickup(id,forage=false){
        const o=findGroundItem(id);if(!canCollect(o)||held)return false;
        if(dist(duckPos,o.p)<.23){route=[];destination=null;activityKind="roam";return collectItem(id,forage);}
        if(!toward(o.p,forage?"forage":"pickup",id))return false;
        showAction(forage?"Searching for food":"Curious about a "+itemTypes[o.kind].name.toLowerCase());return true;
      }
      function releaseHeld(){
        if(!held)return false;
        const o=held,target=physics?[duckPos[0]+Math.cos(duckYaw)*.36,duckPos[1]+Math.sin(duckYaw)*.36]:duckPos,spot=usableSpot(target,.24);if(!spot||dist(spot,duckPos)>.9)return false;
        held=null;
        const placed=addGroundItem(o.kind,spot,"loose",o,physics ? .55 : null);
        if(!placed){held=o;return false;}
        placed.lastHandled=seconds;carried=null;carryUntil=0;peckUntil=seconds+.5;pause=.6;
        showAction("Duck leaves the "+itemTypes[o.kind].name.toLowerCase());actionUntil=seconds+2;return true;
      }
      function releaseTreeItem(index){
        if(treeLifecycle[index].phase!=="alive")return;
        const needle=treeNeedle(index),interval=needle?7.5:seasonName==="autumn"?3.4:6.4;if(seconds-treeDropAt[index]<interval||worldItems.length>=worldCapacity)return;
        treeDropAt[index]=seconds;const [x,z]=treeSpecs[index],kind=needle?(seasonName==="winter"||simulationRandom()<.64?"seed":"leaf"):seasonName==="spring"?(simulationRandom()<.55?"flower":"seed"):seasonName==="autumn"?"leaf":seasonName==="winter"?"seed":(simulationRandom()<.56?"seed":"leaf");
        const n=Math.min(organicOf(kind),kind==="seed"?.00035:kind==="leaf"?.00045:.00040),mass=defaultCarbon(kind,n),pool=treeCarbon[index];const poolKey=kind==="leaf"?"leaf":"reserve",target=treeCrownState(pool,treeSpecs[index][2],needle,treeLifecycle[index].initialC).target,floor=poolKey==="leaf"?target*(needle?.70:seasonName==="autumn"?.04:.55):(.02*(pool.stem+pool.root));if(treeN[index]<n+.008||pool[poolKey]-floor<mass)return;
        const child=addGroundItem(kind,[x+(x>0?-1.25:1.25)+weatherNow.wind*.21,z-.33+(simulationRandom()-.5)*.6],"loose",null,physics?treeSpecs[index][2]*1.25:null,n,mass);if(child){if(kind==="seed"){child.seedOrigin="tree";child.woodKind=treeKinds[index];}treeN[index]-=n;takeBiomass(pool,mass,[poolKey]);births++;}
      }
      function ensureMaterial(o,temp=13){if(!o.material||o.material.kind!==o.kind){const prior=o.material;o.material=makeMaterial(o.kind,prior?.temp??temp,itemCarbon(o));o.material.frozenWater=Math.min(o.boundWater||0,prior?.frozenWater||0);}return o.material;}
      function exchangeItemWater(o,p,dt){
        const c=localEnv(p),m=ensureMaterial(o,c.temp),spec=MATERIALS[o.kind],cap=materialCapacity(o.kind,m),prior=o.boundWater||0,target=cap*o.moisture,rate=1-Math.exp(-dt*spec.rate*(1+.6*m.damage));
        if(target>prior){o.boundWater=prior+hydro.absorbItem(p,(target-prior)*rate);}
        else{const liquid=Math.max(0,prior-m.frozenWater),q=Math.min(liquid,Math.max(0,prior-target)*rate);o.boundWater=prior-q;hydro.releaseItemWater(q,false,p);}
        const submerged=o.physics?.submerged||0,waterTemp=submerged>.1?hydro.view().waterQuality.surfaceTemp:c.temp;
        advanceMaterial(m,dt,{air:c.temp,ground:c.surfaceTemp,waterTemp,submerged,boundWater:o.boundWater,grounded:!o.physics||o.physics.grounded||(o.physics.contacts||0)>0,speed:o.physics?.speed||0,moisture:o.moisture,wind:c.wind});
      }
      const pondNodes=component.filter(n=>pondFactor(n.p)<1.22);
      function pondDepth(p,water=hydro.view()){return pondFactor(p)<Math.min(1.20,water.pondExtent+.02)&&water.pondLiquid>1e-8&&water.iceCover<.58?Math.max(0,water.pondLevel-surfaceHeight(p)):0;}
      function pondContact(p,water=hydro.view()){return pondDepth(p,water)>.003;}
      function pondContactSite(water){if(water.pondLiquid<=1e-8||water.iceCover>=.58)return null;if(pondContact(duckPos,water))return {p:duckPos.slice(),distance:0};return rankPondContacts(pondNodes,{position:duckPos,depth:p=>pondDepth(p,water),reach:()=>false,dist});}
      function eatWeb(q,kind){if(!(q.c>0))return;duckMetabolism.gut+=q.c;duckMetabolism.ingested+=q.c;duckN+=q.n;if(kind==="fauna"){hydro.acceptFoodP(q.p);foodWeb.faunaConsumedC+=q.c;foodWeb.faunaConsumedN+=q.n;foodWeb.faunaConsumedP+=q.p;}else{foodWeb.aquaticConsumedC+=q.c;foodWeb.aquaticConsumedN+=q.n;foodWeb.aquaticConsumedP+=q.p;}}
      function contactDrink(dt,local,sheltered){const h=hydro.hydration();if(h>=.83||duckAlarm>.65||activityKind==="avoid"||!(brain.decision==="drink"||h<.22))return 0;let q=0;if(pondContact(duckPos))q=drinkFromPond(dt*.00014);else if(sheltered)q=drinkAtRefuge(dt*.00016);else if(local.surfaceV>.000005&&local.ice<.25&&dist(local.p,duckPos)<.47)q=drinkFromPuddle(local,dt*.00014);if(q>0){foodWeb.waterContactDrinks++;foodWeb.waterContactVolume+=q;route=[];routeAt=0;destination=null;pause=Math.max(pause,.24);walking=false;showAction("Drinking from accessible water");}return q;}
      function drinkFromPond(volume){const quality=hydro.view().waterQuality,q=hydro.drink(volume,(c,n)=>{duckMetabolism.feces+=c;duckN+=n;});if(q>0){const penalty=clamp(quality.turbidity*.4+Math.abs(quality.pH-7.2)*.08+Math.max(0,4-quality.oxygen)*.08,0,1);duckHealth=clamp(duckHealth-q/.00075*penalty*.0015,0,1);rememberWater(duckWellbeing,"pond",penalty,seconds);}return q;}
      function drinkAtRefuge(q){const n=transferRefugeDrink(refuge,q,hydro.acceptRefugeWater);if(n>0)rememberWater(duckWellbeing,"refuge",0,seconds);return n;}
      function maintainRefuge(dt){const c=localEnv(REFUGE.p),day=Math.floor(seconds/DAY_SECONDS);stepRefuge(refuge,dt,{ambient:c.airTemp,day,sun:daylight,heatEnabled:c.airTemp<12,exchangeAir:q=>airHeat.refugeExchange(c,q),roofDrain:(rain,snow)=>{const d=refugeOutlet();hydro.addSurfaceWater(d,rain,snow,c.airTemp);},evaporate:q=>hydro.releaseItemWater(q,false,REFUGE.p),spoil:(c,n)=>{carbon.deposit(localEnv(REFUGE.p),c);hydro.depositN(REFUGE.p,n);}});}
      function householdGardens(){return buildingZones.map(b=>fieldCells.filter(c=>!c.pondCell&&roofAt(c.p)<0&&!refugeRoofAt(c.p)&&free(c.p)&&c.grassHabitat>.45&&Math.abs(c.p[1]-trailZ(c.p[0]))>.55&&dist(c.p,[(b.x1+b.x2)/2,b.z2+.8])<2.9).sort((a,z)=>dist(a.p,[(b.x1+b.x2)/2,b.z2+.8])-dist(z.p,[(b.x1+b.x2)/2,b.z2+.8])).slice(0,3));}
      const gardens=householdGardens();
      function maintainHouseholds(dt){const day=Math.floor(seconds/DAY_SECONDS);for(let i=0;i<buildingState.length;i++){const b=buildingState[i].household,candidates=gardens[i],home=residents.some((r,k)=>islandResidents.plans[k].building===i&&r.distance<=.001),returns=residents.reduce((s,r,k)=>s+(islandResidents.plans[k].building===i?r.returns:0),0),c=candidates.slice().sort((a,b)=>(a.plantAvailableWater||0)-(b.plantAvailableWater||0))[0];if(!c)continue;
        if(c.soilTemp>3&&b.temperature>0)irrigateHousehold(b,dt,{home,daylight,deficit:clamp(1-c.plantAvailableWater,0,1),accept:(q,temp)=>{if(c.surfaceDepth>.006)return 0;hydro.addSurfaceWater(c,q,0,temp);return q;}});
        householdCompost(b,{day,returns,available:home&&c.humusC<.25,deposit:(m,n,p)=>{carbon.input(m);nInput+=n;hydro.addPhosphorus(c.p,p);c.soilP-=p;c.pOrganic+=p;c.freshLeafC+=m;c.freshLeafN+=n;}});
      }}
      function residentRefugeService(){const day=Math.floor(seconds/DAY_SECONDS),cold=airTemperature<8||seasonName==="winter";serviceRefuge(refuge,{returns:residents.reduce((s,r)=>s+r.returns,0),day,cold,dry:hydro.pondLiquid()<.01,waterInput:hydro.importRefugeWater,foodInput:(c,n)=>{carbon.input(c);nInput+=n;}});}
      function returnDetritus(p,c,n){
        const cell=localEnv(p);
        if(cell.pondCell)hydro.depositOrganic(p,c,n);else{cell.humusC+=c;cell.humusN+=n;}
      }
      function duckDeath(){
        duckHealth=duckEnergy=duckFull=duckAlarm=0;walking=false;route=[];routeAt=0;destination=null;pause=0;
        carried=null;carryUntil=0;
        if(held&&!releaseHeld()){const o=held;held=null;o.p=duckPos.slice();o.stage="loose";delete o.physics;worldItems.push(o);}
        showAction("Duck died: "+duckLifecycle.cause);
      }
      function decayDuck(dt,cell){
        if(duckLifecycle.phase!=="carcass")return;
        const fraction=duckCarbon(duckMetabolism)<1e-6?1:decayFraction(dt,cell.soilTemp,cell.moisture,.12);
        let c=0;for(const k of ["gut","reserve","body","feces"]){const q=duckMetabolism[k]*fraction;duckMetabolism[k]-=q;c+=q;}
        const n=duckN*fraction;duckN-=n;returnDetritus(duckPos,c,n);
        const q=hydro.returnCarcassWater(duckPos,fraction);duckLifecycle.returnedC+=c;duckLifecycle.returnedN+=n;duckLifecycle.returnedWater+=q.water;duckLifecycle.returnedP+=q.phosphorus;
        duckCoreTemp+=Math.min(1,dt*.08)*(cell.temp-duckCoreTemp);
        if(fraction===1){duckLifecycle.phase="decomposed";showAction("Duck returned to the ecosystem");}
      }
      function herbSuccessionDay(){
        // Wind-borne seeds may cross the narrow edge safety margin before
        // landing. The outermost lattice centers are all inside that margin;
        // choose the first accessible land band instead of an empty candidate list.
        const herbPool=ACTIVE_LAYOUT.mosaic&&MOSAIC_CONTROL?HERB_SPECIES.slice(0,5):HERB_SPECIES,woodPool=ACTIVE_LAYOUT.mosaic&&MOSAIC_CONTROL?WOODY_SPECIES.slice(0,3):WOODY_SPECIES;const eligible=seedLandingCells(fieldCells,{edgeDistance:p=>terrain.edgeDistance(p),isFree:p=>roofAt(p)<0&&!refugeRoofAt(p)&&free(p)});
        const wind=eligible.reduce((n,c)=>n+Math.hypot(c.windX,c.windZ),0)/Math.max(1,eligible.length),expectation=immigrantExpectation(fieldCells.length*WORLD.fieldArea*WORLD.lengthMeters**2,seasonName)*(.15+.85*clamp(wind/5.8,0,1)),count=Math.floor(expectation)+(simulationRandom()<expectation%1?1:0);
        for(let k=0;k<count&&eligible.length;k++){const weights=eligible.map(c=>.03+Math.max(0,-(c.p[0]*c.windX+c.p[1]*c.windZ))),sum=weights.reduce((a,b)=>a+b,0);let pick=simulationRandom()*sum,i=0;while(i<weights.length-1&&(pick-=weights[i])>0)i++;const c=eligible[i],species=herbPool[Math.floor(simulationRandom()*herbPool.length)],n=SEED_PACKET_C/HERB_CN,p=n*PN;if(addSeed(c,species,SEED_PACKET_C,n)){carbon.input(SEED_PACKET_C);nInput+=n;hydro.addPhosphorus(c.p,p);c.soilP-=p;succession.seedRainC+=SEED_PACKET_C;succession.seedRainN+=n;succession.seedRainP+=p;succession.immigrants++;}}
        const woodyExpectation=expectation*.12,woodCount=Math.floor(woodyExpectation)+(simulationRandom()<woodyExpectation%1?1:0);
        for(let k=0;k<woodCount&&eligible.length;k++){const weights=eligible.map(c=>.03+Math.max(0,-(c.p[0]*c.windX+c.p[1]*c.windZ))),sum=weights.reduce((a,b)=>a+b,0);let pick=simulationRandom()*sum,i=0;while(i<weights.length-1&&(pick-=weights[i])>0)i++;const c=eligible[i],kind=woodPool[Math.floor(simulationRandom()*woodPool.length)],m=WOOD_SEED_C,n=m/WOOD_CN,p=n*PN;if(addWoodSeed(c,kind,m,n)){carbon.input(m);nInput+=n;hydro.addPhosphorus(c.p,p);c.soilP-=p;forest.woodSeedRainC+=m;forest.woodSeedRainN+=n;forest.woodSeedRainP+=p;}}
        if(eligible.length&&simulationRandom()<.14){const viable=eligible.filter(q=>q.moisture>.18&&q.soilTemp>3&&q.soilTemp<34);if(viable.length){const c=viable[Math.floor(simulationRandom()*viable.length)],q=colonizeFauna(c,.00012,foodWeb);carbon.input(q.c);nInput+=q.n;hydro.addPhosphorus(c.p,q.p);c.soilP-=q.p;}}
        if(ACTIVE_LAYOUT.mosaic)disperseMosaic(fieldCells,c=>roofAt(c.p)<0&&!refugeRoofAt(c.p)&&free(c.p),mosaicStats);
        for(const c of fieldCells)if(woodSeedC(c)>0)advanceWoodSeedBank(c,1,{stats:forest,carbon,recruit:(c,kind,m,n)=>{if(worldItems.length>=worldCapacity-1||roofAt(c.p)>=0||refugeRoofAt(c.p)||!free(c.p)||worldItems.some(o=>(o.stage==="planted"||o.stage==="woody")&&dist(o.p,c.p)<.55))return false;const o=addWoody(c.p.slice(),kind,m,n);if(!o)return false;germinations++;return true;}});
        for(const c of fieldCells)if(seedBankC(c)>0)advanceHerbSeedBank(c,1,{stats:succession,returnToSoil:(c,m,n,p)=>{carbon.deposit(c,m);c.nMass+=n;c.soilP+=p;},recruit:(c,species,m,n)=>{if(worldItems.length>=worldCapacity-1||roofAt(c.p)>=0||refugeRoofAt(c.p)||!free(c.p)||worldItems.some(o=>o.stage==="planted"&&dist(o.p,c.p)<.42))return false;const child=addGroundItem("flower",c.p.slice(),"planted",null,null,n,m);if(!child)return false;child.species=species;child.biomass=lowPlantBiomass(m,PLANTS[species]||PLANTS.meadow);child.growth=.10;child.origin="seed-bank";child.viability=initHerbViability(child.biomass);germinations++;return true;}});
      }
      function advanceLife(dt){
        const w=weatherNow,swim=swimmingAt(duckPos),warm=Math.max(0,airTemperature),dryRate=.008+daylight*.011+w.wind*.017+warm*.00055,local=localEnv(duckPos),sheltered=inRefuge(),c=sheltered?{...local,temp:refugePhase(refuge).temperature,wind:local.wind*.14,rain:local.rain*.04,water:local.water*.10}:local;
        if(duckLifecycle.phase==="alive"){
        const wetInput=c.rain*.16+swim*.28+c.water*.055*(walking?1:.25),dry=(.016+c.sun*.034+Math.max(0,c.temp)*.0009)*(.62+c.wind*1.18)*(1-c.rain)*(1-swim);
        duckWet=clamp(duckWet+dt*(wetInput*(1-duckWet)-dry*duckWet),0,1);
        duckFeels=c.temp-(2.5+6*duckWet)*c.wind-duckWet*Math.max(0,8-c.temp)*.19;
        const heatTarget=41.1+clamp((duckFeels-19)*.07,-3.7,2.5)+(walking?.35:0)-(1-duckFull)*.5-(1-hydro.hydration())*.45;duckCoreTemp=clamp(duckCoreTemp+dt*.16*(heatTarget-duckCoreTemp),35,44);
        const coldStress=clamp((4-duckFeels)/17+(40.2-duckCoreTemp)*.18,0,1),heatStress=clamp((duckCoreTemp-41.8)*.52,0,1),effort=(.0065+.009*duckWet*c.wind+.009*coldStress+.006*c.compaction*c.moisture);
        if(!walking&&swim<.1&&duckFull<.68&&duckAlarm<.6){if(sheltered&&refuge.foodC>0){const q=eatRefuge(refuge,Math.min(GUT_CAP-duckMetabolism.gut,dt*.00025));duckMetabolism.gut+=q.c;duckMetabolism.ingested+=q.c;duckN+=q.n;}else{eatWeb(consumeFauna(local,Math.max(0,Math.min(GUT_CAP-duckMetabolism.gut,dt*.00010))),"fauna");const bite=grazeTurf(local,duckMetabolism,dt);duckN+=bite.nitrogen;}}
        if(!walking&&duckFull<.68&&duckAlarm<.6&&pondContact(duckPos)&&swim<.85)eatWeb(hydro.harvestAquatic(Math.max(0,Math.min(GUT_CAP-duckMetabolism.gut,dt*.00017))),"aquatic");
        const metabolism=metabolizeDuck(duckMetabolism,dt,{walking,swim,coldStress,heatStress,health:duckHealth,hydration:hydro.hydration()},carbon);duckFull=metabolism.full;
        const waterDemand=duckWaterDemand(dt,{temp:c.temp,humidity:c.airHumidity,heatStress,walking,bodyC:duckMetabolism.body});hydro.metabolize(waterDemand.amount,duckPos,waterDemand.evaporativeShare);
        const hydration=hydro.hydration();duckEnergy=clamp(duckEnergy+dt*(walking?-effort*(1+.35*(1-hydration))*(1+.40*(1-duckHealth))*(1+.25*(1-metabolism.fuel)):.032*duckHealth*(.55+.45*metabolism.fuel)*metabolism.adequacy*(.55+.45*duckFull)*(1-.48*coldStress)*(.55+.45*hydration)),0,1);
        duckHealth=advanceDuckHealth(duckHealth,dt,{hydration,coldStress,heatStress,fuel:metabolism.fuel,adequacy:metabolism.adequacy});
        contactDrink(dt,local,sheltered);
        if(seconds-lastDropping>15&&(duckN>.003||duckMetabolism.feces>.0001)){const n=Math.min(.0016,Math.max(0,duckN-.0025));duckN-=n;if(pondFactor(duckPos)<1.04)hydro.depositOrganic(duckPos,duckMetabolism.feces,n);else{hydro.depositN(duckPos,n);carbon.deposit(localEnv(duckPos),duckMetabolism.feces);}duckMetabolism.feces=0;lastDropping=seconds;}
        if(carried&&seconds>carryUntil){carried=null;carryUntil=0;}
        if(held){held.age+=dt;held.moisture=clamp(held.moisture+dt*(c.rain*.1-dryRate*.18),0,1);exchangeItemWater(held,duckPos,dt);if(held.kind!=="stone"){const prior=held.quality;held.quality=clamp(prior-dt*.004*(.7+held.moisture),.05,1);decayCarbon(held,duckPos,(prior-held.quality)/Math.max(.05,prior));}}
        if(updateDuckLifecycle(duckLifecycle,dt,{health:duckHealth,hydration:hydro.hydration(),adequacy:metabolism.adequacy,body:duckMetabolism.body,reserve:duckMetabolism.reserve,coreTemp:duckCoreTemp},seconds,duckCarbon(duckMetabolism)))duckDeath();
        }else decayDuck(dt,local);
        for(let i=worldItems.length-1;i>=0;i--){
          const o=worldItems[i],c=localEnv(o.p);o.age+=dt;if(o.physics?.fallingOut)continue;if(!o.physics||o.physics.grounded)o.groundAge+=dt;
          const localDry=(.012+Math.max(0,c.temp)*.001+c.sun*.04)*(.55+1.2*c.wind),input=c.rain*.25+c.snowRate*.055+c.water*.12+c.moisture*.016+(o.physics?.submerged||0)*.35;
          o.moisture=clamp(o.moisture+dt*(input*(1-o.moisture)-localDry*o.moisture*(1-c.rain)),0,1);exchangeItemWater(o,o.p,dt);
          if(o.stage==="mulch"){
            const thermal=clamp((c.temp+4)/20,.06,1.35),moistureFactor=clamp(.18+1.4*o.moisture-.72*c.water,.08,1.25),decomposition=(.014+.031*moistureFactor)*thermal*dt*(.35+.65*clamp(soilMicrobialActivity(c),0,2)),prior=o.quality;o.quality=clamp(o.quality-decomposition,0,1);
            const release=(o.organicN||0)*clamp((prior-o.quality)/Math.max(.015,prior),0,1);o.organicN-=release;hydro.depositN(o.p,release);decayCarbon(o,o.p,(prior-o.quality)/Math.max(.015,prior));
            if(o.quality<=.015){decayCarbon(o,o.p,1);hydro.depositN(o.p,o.organicN);hydro.releaseItemWater(o.boundWater||0,false,o.p);decomposed++;worldItems.splice(i,1);}continue;
          }
          if(o.stage==="woody"){
            const spec=WOODY[o.woodKind],b=o.biomass,depthM=rootingDepth(spec,b.root,.025),roots=[c,...c.neighbors.filter(r=>!r.pondCell&&roofAt(r.p)<0)],weights=roots.map((r,i)=>i===0?1:.45*clamp(Math.sqrt(b.root/.006),.05,1)),sum=weights.reduce((a,b)=>a+b,0),avg=f=>roots.reduce((n,r,i)=>n+f(r)*weights[i]/sum,0),env=herbEnvironment({...spec,shape:o.woodKind},{water:avg(r=>hydro.rootWaterFit(r.p,depthM)),moisture:avg(r=>r.moisture),oxygen:avg(r=>r.rootOxygen),light:c.sun,temp:c.temp,compaction:c.compaction,flood:c.water,hydroperiod:c.hydroperiod}),dormancy=clamp(Math.max(seasonNow.winter*.9,env.droughtDormancy),0,1),competition=1/(1+.5*clamp(c.grassShoot/.012,0,1)+.45*worldItems.filter(q=>q!==o&&(q.stage==="woody"||q.stage==="planted")&&dist(q.p,o.p)<.6).length);
            o.stress=clamp(o.stress+dt*(env.stress*.035-(1-env.stress)*.012),0,1);const phen=treePhenology(b,dt,{needle:spec.needle,winter:seasonNow.winter,autumn:seasonNow.autumn,temp:c.temp,stress:o.stress,vital:1,initialC:o.viability.initialC,juvenile:true,rootFit:env.moistureFit,rootO:env.rootAeration,cycle:carbon,lowTarget:lowPlantState(b,{...spec,shape:o.woodKind},true).target});if(phen.litter>0){const n=Math.min(o.organicN,phen.litter/WOOD_CN*.55);o.organicN-=n;returnDetritus(o.p,phen.litter,n);}
            const bio=plantMetabolism(b,dt,{sun:c.sun*(1-.8*dormancy),temp:c.temp,moistureFit:env.moistureFit,rootAeration:env.rootAeration,nutrientFit:clamp(o.organicN*WOOD_CN/Math.max(.00001,biomassTotal(b)),.05,1),competition,stress:o.stress,tree:true,traits:spec,dormancy,soilCell:c,lightCapacity:o.lightCapacity??0,waterEfficiency:waterUseEfficiency(c.airTemp,c.airHumidity),waterSupply:q=>rootWaterSupply(roots,weights,depthM,2,Math.min(q,dt*(o.vaporRate??0)),c),rootOxygenSupply:q=>rootRespirationSupply(roots,weights,spec,q)},carbon);const demand=Math.min(dt*.00007*env.moistureFit,growthCarbonCapacity(b,{tree:true,traits:spec})/WOOD_CN,biomassTotal(b)*.03*dt/WORLD.activeSecondsPerDay/WOOD_CN);let n=0;for(let k=0;k<roots.length;k++){const r=roots[k],want=demand*weights[k]/sum*rootVentilation(spec,r.rootOxygen,r.compaction,r.hydroperiod,r.water),trade=mycorrhizalTrade(r,b,dt,{hydro,carbon,stats:forest,rootFit:env.moistureFit,needN:want*.5});n+=trade+hydro.takeN(r.p,Math.max(0,want-trade));}o.organicN+=n;allocateGrowth(b,n,WOOD_CN,{moistureFit:env.moistureFit,rootAeration:env.rootAeration,sun:c.sun,growth:o.growth,cycle:carbon,tree:true,traits:spec,leafLimit:lowPlantState(b,{...spec,shape:o.woodKind},true).target});o.plantAge+=dt;o.growth=clamp(lowPlantState(b,{...spec,shape:o.woodKind},true).scale,.02,1);o.quality=clamp(o.quality+dt*(.003*env.moistureFit*(1-o.quality)-.003*o.stress-.01*bio.shortfall),0,1);o.phase=dormancy>.6?"dormant":o.growth<.25?"seedling":"juvenile";
            if(o.woodKind==="shrub"&&o.growth>.55&&dormancy<.3&&o.quality>.6&&seconds>(o.nextSeed||0)&&b.reserve>WOOD_SEED_C+.003&&o.organicN>WOOD_SEED_C/WOOD_CN){const a=simulationRandom()*Math.PI*2,p=[o.p[0]+Math.cos(a)*.7,o.p[1]+Math.sin(a)*.7],dst=localEnv(p),n=WOOD_SEED_C/WOOD_CN;if(free(p)&&onIsland(p)&&c.pBiota>=n*PN&&addWoodSeed(dst,"shrub",WOOD_SEED_C,n)){c.pBiota-=n*PN;b.reserve-=WOOD_SEED_C;o.organicN-=n;forest.woodBankedC+=WOOD_SEED_C;}o.nextSeed=seconds+30;}
            if(updateHerbViability(o.viability,b,dt,spec,env)){forest.woodDeaths++;const m=biomassTotal(b),n=o.organicN,p=Math.min(c.pBiota,n*PN);c.pBiota-=p;addDeadwood(c,m,n,p,forest);hydro.releaseItemWater(o.boundWater||0,false,o.p);worldItems.splice(i,1);}continue;
          }
          if(o.stage==="planted"){
            const spec=PLANTS[o.species]||PLANTS.meadow,depthM=rootingDepth(spec,o.biomass.root,.012),rootReach=clamp(o.biomass.root/(.25*Math.max(.00015,itemCarbon(o))),.08,1.5)*clamp(Math.sqrt(itemCarbon(o)/.04),.25,1),roots=[c,...c.neighbors],qual=roots.map((r,i)=>(i===0?1:spec.roots*.6*rootReach)*(.15+r.nutrient)*(.15+r.rootOxygen)),rootSum=qual.reduce((a,b)=>a+b,0),weighted=f=>roots.reduce((sum,r,i)=>sum+f(r)*qual[i]/rootSum,0),rootN=weighted(r=>r.nutrient),rootO=weighted(r=>r.rootOxygen),rootWater=weighted(r=>hydro.rootWaterFit(r.p,depthM)),rootMoisture=weighted(r=>r.moisture),env=herbEnvironment(spec,{water:rootWater,moisture:rootMoisture,oxygen:rootO,light:c.sun,temp:.75*c.temp+.25*c.soilTemp,compaction:c.compaction,flood:c.water,hydroperiod:c.hydroperiod}),{moistureFit,thermalFit,lightFit,rootAeration}=env,nutrientFit=clamp(Math.min(rootN*2.8,weighted(r=>clamp(hydro.availableN(r.p)/.010,0,1))),0,1),competition=1/(1+.4*worldItems.filter(q=>q!==o&&(q.stage==="planted"||q.stage==="woody")&&dist(q.p,o.p)<(.65+spec.roots*.4)).length+.45*clamp(c.grassShoot/.012,0,1)),growthDt=.19*(.85+.15*Math.min(1,rootReach))*moistureFit*thermalFit*lightFit*nutrientFit*rootAeration*competition*(1-(o.stress||0)*.65),stressInput=env.stress;
            o.stress=clamp((o.stress||0)+dt*(stressInput*.045-(1-stressInput)*.018),0,1);
            const dormancy=clamp(Math.max(seasonNow.winter*.92,(5-c.temp)/10,env.droughtDormancy),0,1),phenology=herbPhenology(o.biomass,dt,{dormancy,temp:c.temp,stress:o.stress,cycle:carbon,lowTarget:lowPlantState(o.biomass,spec).target});if(phenology.litter>0){const n=Math.min(o.organicN-(o.fruitN||0),phenology.litter/HERB_CN*.55);o.organicN-=Math.max(0,n);hydro.depositN(o.p,Math.max(0,n));carbon.deposit(c,phenology.litter);}
            const bio=plantMetabolism(o.biomass,dt,{sun:c.sun*(1-.85*dormancy),temp:c.temp,moistureFit,rootAeration,nutrientFit:clamp((o.organicN-(o.fruitN||0))*HERB_CN/Math.max(.00001,o.biomass.leaf+o.biomass.root+o.biomass.stem),0,1),competition,stress:o.stress,dormancy,traits:spec,soilCell:c,lightCapacity:o.lightCapacity??0,waterEfficiency:waterUseEfficiency(c.airTemp,c.airHumidity),waterSupply:q=>rootWaterSupply(roots,qual,depthM,1,Math.min(q,dt*(o.vaporRate??0)),c),rootOxygenSupply:q=>rootRespirationSupply(roots,qual,spec,q)},carbon);o.photoRate=bio.photosynthesis/dt;o.respirationRate=bio.respiration/dt;
            o.plantAge=(o.plantAge||0)+dt;const cloneReserve=spec.clonal&&o.growth>.45?lowPlantReference(spec)*.15:0,demand=Math.min(Math.min(1-o.growth,dt*growthDt)*.014,Math.max(0,Math.min(growthCarbonCapacity(o.biomass),o.biomass.reserve-cloneReserve))/HERB_CN,biomassTotal(o.biomass)*.10*dt/WORLD.activeSecondsPerDay/HERB_CN);let uptake=0;for(let k=0;k<roots.length;k++){const ratio=qual[k]/rootSum,n=hydro.takeN(roots[k].p,demand*ratio);uptake+=n;/* root oxygen is supplied by the finite soil reservoir */}if(o.species==="clover"&&dormancy<.4){const fixed=cloverFixation(o.biomass,dt,{sun:c.sun,warm:thermalFit,moisture:moistureFit,aeration:rootAeration,soilN:rootN,phosphorus:c.soilP});nInput+=fixed.nitrogen;ecosystemInputs.fixedN+=fixed.nitrogen;uptake+=fixed.nitrogen;carbon.respire(fixed.cost);}
            o.organicN+=uptake;const built=allocateGrowth(o.biomass,uptake,HERB_CN,{moistureFit,rootAeration,sun:c.sun,growth:o.growth,cycle:carbon,leafLimit:lowPlantState(o.biomass,spec).target});o.growth=clamp(lowPlantState(o.biomass,spec).scale,0,1);
            o.quality=clamp(o.quality+dt*(.0025*moistureFit*thermalFit*(1-dormancy)*(1-o.quality)-.003*o.stress*(1-.85*dormancy)-.006*bio.shortfall),0,1);
            o.phase=o.growth<.27?"seedling":o.growth<spec.maturity?"vegetative":o.growth<spec.maturity+.10?"flowering":"fruiting";
            if(o.growth>=spec.maturity&&dormancy<.4&&o.quality>.45&&o.stress<.65){const allocation=Math.min(Math.max(0,o.organicN-herbVegetativeN(o.biomass)-(o.fruitN||0)),dt*.00016*thermalFit*moistureFit*rootAeration,Math.max(0,Math.min(growthCarbonCapacity(o.biomass),o.biomass.reserve-cloneReserve))/HERB_CN);o.fruitN=(o.fruitN||0)+allocateFruit(o.biomass,allocation,HERB_CN,carbon);o.fruitRipeness=clamp((o.fruitRipeness||0)+dt*.075*thermalFit*lightFit*(1-o.stress),0,1);}
            if(dormancy>.65)o.phase="dormant";else if(o.quality<.30)o.phase="senescent";
            if(o.growth>=spec.maturity&&o.quality>.52&&o.stress<.55&&c.temp>8&&seconds>(o.nextSeed||0)&&o.fruitRipeness>.72&&o.fruitN>=SEED_PACKET_C/HERB_CN&&o.biomass.fruit>=SEED_PACKET_C&&o.organicN>.00004){
              const a=simulationRandom()*Math.PI*2,r=.45+simulationRandom()*1.05,q=[o.p[0]+Math.cos(a)*r+c.windX*.12,o.p[1]+Math.sin(a)*r+c.windZ*.12],cost=SEED_PACKET_C/HERB_CN,target=localEnv(q);
              if(onIsland(q)&&pondFactor(q)>1.13&&free(q)){let sent=false;if(simulationRandom()<.75&&c.pBiota>=cost*PN&&addSeed(target,o.species,SEED_PACKET_C,cost)){c.pBiota-=cost*PN;succession.bankedC+=SEED_PACKET_C;succession.bankedN+=cost;sent=true;}else if(worldItems.length<worldCapacity-1){const born=addGroundItem("fruit",q,"loose",null,physics?.38:null,cost,SEED_PACKET_C);if(born){born.species=o.species;born.seedOrigin="herb";sent=true;}}if(sent){o.organicN-=cost;o.fruitN-=cost;o.biomass.fruit-=SEED_PACKET_C;o.fruitRipeness=0;births++;}}
              o.nextSeed=seconds+7+simulationRandom()*7;
            }
            // Clonal spread is a living offspring funded by the parent, not a visual clone.
            if(spec.clonal&&o.growth>.55&&dormancy<.4&&o.plantAge>6&&o.quality>.55&&o.stress<.48&&c.temp>9&&seconds>(o.nextSpread||0)&&growthCarbonCapacity(o.biomass)>lowPlantReference(spec)*.08&&o.organicN>herbVegetativeN(o.biomass)+lowPlantReference(spec)*.08/HERB_CN&&worldItems.length<worldCapacity-4){
              const ang=simulationRandom()*Math.PI*2,r=.46+simulationRandom()*.72,m=Math.min(.00045*HERB_CN,lowPlantReference(spec)*.08),n=m/HERB_CN;o.nextSpread=seconds+9+simulationRandom()*11;
              for(let attempt=0;attempt<5;attempt++){const a=ang+attempt*2.399963,q=[o.p[0]+Math.cos(a)*r,o.p[1]+Math.sin(a)*r],cell=localEnv(q);if(free(q)&&pondFactor(q)>1.16&&cell.moisture>.32&&cell.rootOxygen>.35&&cell.compaction<.6&&!worldItems.some(p=>dist(p.p,q)<.40)){const child=addGroundItem("flower",q,"planted",null,null,n,m);if(child){child.species=o.species;child.biomass=lowPlantBiomass(m,spec);child.growth=.10;child.origin="vegetative";child.parentId=o.id;o.biomass.reserve-=m*1.25;carbon.respire(m*.25);carbon.recordPlant("herb",0,0,0,0,0,m*.25);o.organicN-=n;births++;germinations++;break;}}}
            }
            o.viability??=initHerbViability(o.biomass);const cause=updateHerbViability(o.viability,o.biomass,dt,spec,env);if(cause){succession.herbDeaths++;if(cause==="exhaustion")succession.exhaustionDeaths++;else succession.stressDeaths++;flattenCarbon(o);o.stage="mulch";o.kind="leaf";ensureMaterial(o,c.temp);o.quality=.60;o.phase="decay";}
            continue;
          }
          if(o.kind==="seed"&&o.seedOrigin==="tree"&&(!o.physics||o.physics.grounded&&o.physics.submerged<.05&&o.physics.y-surfaceHeight(o.p)<.22)&&o.groundAge>4&&o.quality>.55&&!c.pondCell){const n=o.organicN,m=itemCarbon(o);if(c.soilP>=n*PN&&addWoodSeed(c,o.woodKind||"broadleaf",m,n)){c.soilP-=n*PN;forest.woodBankedC+=m;hydro.releaseItemWater(o.boundWater||0,false,o.p);worldItems.splice(i,1);continue;}}
          if(o.kind==="seed"&&o.seedOrigin!=="tree"&&(!o.physics||o.physics.grounded&&o.physics.submerged<.05&&pondFactor(o.p)>1.10&&o.physics.y-surfaceHeight(o.p)<.22)&&o.groundAge>4&&o.quality>.55&&!c.pondCell){
            const n=o.organicN,m=itemCarbon(o);if(c.soilP>=n*PN&&addSeed(c,o.species,m,n,{ready:o.seedOrigin!=="herb"})){c.soilP-=n*PN;succession.bankedC+=m;succession.bankedN+=n;hydro.releaseItemWater(o.boundWater||0,false,o.p);worldItems.splice(i,1);continue;}
          }
          if(!physics&&["leaf","flower","seed"].includes(o.kind)&&c.wind>.40&&o.moisture<.55&&o.groundAge>1){const drift=c.wind*(1-o.moisture)*(.17+.08*c.wind)*(o.kind==="leaf"?1:o.kind==="flower"?.55:.28);const nx=[o.p[0]+dt*drift,o.p[1]+dt*drift*.30*Math.sin(seconds*2+o.id)];if(free(nx)&&pondFactor(nx)>1.19&&clearSegment(o.p,nx))o.p=nx;}
          if(o.kind==="stone"){const before=o.wear||0;o.wear=clamp(before+dt*(.00008+.00034*o.moisture+.00018*c.rain+.00026*c.ice+.00080*o.material.damage+.00030*o.material.frozenWater/Math.max(o.boundWater||0,1e-9)),0,1);hydro.depositSediment(o.p,(o.wear-before)*.24*.55/2550);continue;}
          if(o.kind==="fruit"&&o.groundAge>6&&o.quality<.65&&o.moisture>.30){const seedN=Math.min(organicOf("seed"),o.organicN);hydro.depositN(o.p,o.organicN-seedN);o.organicN=seedN;const retained=Math.min(itemCarbon(o),defaultCarbon("seed",seedN));decayCarbon(o,o.p,1-retained/Math.max(itemCarbon(o),1e-12));o.kind="seed";ensureMaterial(o,c.temp);o.quality=.88;o.groundAge=0;o.fruitRipeness=0;continue;}
          const rate=o.kind==="fruit"?(.010+.022*o.moisture)*clamp((c.temp+4)/20,.1,1.45):o.kind==="flower"?.010*(1.15-o.moisture)+Math.max(0,c.temp-25)*.0012+Math.max(0,3-c.temp)*.0012+c.wind*(1-o.moisture)*.008:o.kind==="leaf"?(.004+.015*o.moisture)*clamp((c.temp+4)/20,.10,1.45):.000020+o.moisture*.00010;
          const priorQuality=o.quality;o.quality=clamp(o.quality-dt*rate,0,1);decayCarbon(o,o.p,(priorQuality-o.quality)/Math.max(.055,priorQuality));
          if(o.quality<.055){if((o.kind==="leaf"||o.kind==="flower")&&(!o.physics||o.physics.grounded&&o.physics.submerged<.05&&o.physics.y-surfaceHeight(o.p)<.22)){o.stage="mulch";o.kind="leaf";ensureMaterial(o,c.temp);o.phase="decay";o.quality=.55;}else {decayCarbon(o,o.p,1);hydro.depositN(o.p,o.organicN||0);hydro.releaseItemWater(o.boundWater||0,false,o.p);decomposed++;worldItems.splice(i,1);}}
        }
        if(seconds>=nextNaturalDrop){nextNaturalDrop=seconds+5+simulationRandom()*5;const eligible=treeN.map((n,i)=>({n,i})).filter(q=>q.n>.012&&treeLifecycle[q.i].phase==="alive");if(eligible.length&&worldItems.length<worldCapacity-1)releaseTreeItem(eligible[Math.floor(simulationRandom()*eligible.length)].i);}
        if(w.wind>.55&&seasonName==="autumn"&&simulationRandom()<dt*w.wind*.28)releaseTreeItem(Math.floor(simulationRandom()*treeSpecs.length));
        if(destination&&["pickup","forage"].includes(destination.kind)&&seconds-lastRetarget>.65&&visibleItem(destination.index)){const o=findGroundItem(destination.index);if(canCollect(o)&&dist(o.p,destination.p)>.36){lastRetarget=seconds;requestPickup(o.id,destination.kind==="forage");}}
        if(walking&&duckWet>.55)depositImpact(duckPos,{water:dt*duckWet*.012});
        
      }
      initLife();for(const o of worldItems)if(o.stage==="planted"){
        const spec=PLANTS[o.species]||PLANTS.meadow,old=itemCarbon(o),total=Math.min(old,.65*lowPlantReference(spec)),fraction=total/Math.max(old,1e-12),c=localEnv(o.p),excessN=o.organicN*(1-fraction);
        c.humusC+=old-total;c.humusN+=excessN;o.organicN-=excessN;o.biomass=lowPlantBiomass(total,spec);o.material=makeMaterial(o.kind,c.temp,itemCarbon(o));o.viability=initHerbViability(o.biomass);o.growth=lowPlantState(o.biomass,spec).scale;
      }carbon.captureInitial();nInitial=hydro.stats().nTotal+treeN.reduce((a,b)=>a+b,0)+duckN+worldItems.reduce((a,o)=>a+o.organicN,0)+fieldCells.reduce((a,c)=>a+c.grassN+soilLifeN(c)+seedBankN(c)+forestCellN(c)+faunaN(c)+nutrientN(c),0);
      function remember(p,reward=0){const c=localEnv(p),id=c.i+","+c.j,m=duckMemory[id]||{score:0,visits:0,last:seconds};const old=m.score*Math.exp(-(seconds-m.last)/75);duckMemory[id]={score:clamp(old*.75+reward*.35,-1,1),visits:Math.min(999,m.visits+1),last:seconds};if(Object.keys(duckMemory).length>100){const oldest=Object.entries(duckMemory).sort((a,b)=>a[1].last-b[1].last)[0][0];delete duckMemory[oldest];}}
      function memoryScore(p){const c=localEnv(p),m=duckMemory[c.i+","+c.j];return m?m.score*Math.exp(-(seconds-m.last)/75):0;}
      function travelCost(a,b,kind="roam"){const c=localEnv(b),water=pondFactor(b)<1.04,slope=Math.abs(surfaceHeight(a)-surfaceHeight(b))/Math.max(.05,dist(a,b)),risk=(water&&(kind==="drink"||kind==="pond")?.12:c.water*.75+c.ice*.50)+(c.disturbance||0)*.72+c.compaction*c.moisture*.22+slope*.60;return dist(a,b)*(1+Math.max(0,risk-.18*memoryScore(b)));}
      function findPath(start,goal,kind="roam") {
        const open=[start],cost=new Map([[start.k,0]]),prev=new Map(),visited=new Set();
        while(open.length){
          let best=0;
          for(let i=1;i<open.length;i++)if(cost.get(open[i].k)+dist(open[i].p,goal.p)<cost.get(open[best].k)+dist(open[best].p,goal.p))best=i;
          const n=open.splice(best,1)[0];
          if(n.k===goal.k){
            const path=[n.p];let k=n.k;while(prev.has(k)){const p=prev.get(k);path.push(p.p);k=p.k;}return path.reverse();
          }
          if(visited.has(n.k))continue;visited.add(n.k);
          for(const o of n.neighbors){
            const g=cost.get(n.k)+travelCost(n.p,o.p,kind);
            if(g<(cost.get(o.k)??Infinity)){cost.set(o.k,g);prev.set(o.k,n);open.push(o);}
          }
        }
        return [];
      }
      function simplify(path,kind="roam") {
        const cumulative=[0];for(let k=1;k<path.length;k++)cumulative.push(cumulative[k-1]+travelCost(path[k-1],path[k],kind));const result=[path[0]];let i=0;
        while(i<path.length-1){
          let j=path.length-1;while(j>i+1){const a=path[i],b=path[j];if(!clearSegment(a,b)){j--;continue;}const n=Math.ceil(dist(a,b)/.23);let shortcut=0,last=a;for(let k=1;k<=n;k++){const p=[a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n];shortcut+=travelCost(last,p,kind);last=p;}if(shortcut<= (cumulative[j]-cumulative[i])*1.08)break;j--;}
          result.push(path[j]);i=j;
        }
        return result;
      }
      function curved(path) {
        const result=[path[0]];
        for(let i=0;i<path.length-1;i++){
          const a=path[i],b=path[i+1],before=path[i-1]||a,after=path[i+2]||b;
          const dx=b[0]-a[0],dz=b[1]-a[1],length=dist(a,b);
          if(length<.001)continue;
          const side=(simulationRandom()<.5?-1:1)*Math.min(.95,length*.24)*(.45+.55*simulationRandom());
          const normal=[-dz/length*side,dx/length*side];
          let accepted=[];
          for(const ease of [1,.62,.31,0]){
            const c=[a[0]+dx/3+ease*((b[0]-before[0])/6-dx/3+normal[0]),a[1]+dz/3+ease*((b[1]-before[1])/6-dz/3+normal[1])];
            const d=[b[0]-dx/3+ease*((a[0]-after[0])/6+dx/3+normal[0]),b[1]-dz/3+ease*((a[1]-after[1])/6+dz/3+normal[1])];
            const samples=[],count=Math.max(5,Math.ceil(length/.065));let okay=true,last=a;
            for(let k=1;k<=count;k++){
              const t=k/count,u=1-t;
              const p=[u*u*u*a[0]+3*u*u*t*c[0]+3*u*t*t*d[0]+t*t*t*b[0],u*u*u*a[1]+3*u*u*t*c[1]+3*u*t*t*d[1]+t*t*t*b[1]];
              if(!clearSegment(last,p)){okay=false;break;}samples.push(p);last=p;
            }
            if(okay){accepted=samples;break;}
          }
          if(!accepted.length){if(!clearSegment(a,b))return [];accepted=[b];}
          result.push(...accepted);
        }
        return result;
      }
      const zones=[
        n=>n.p[1]>1.25&&n.p[0]<0,
        n=>n.p[1]>1.25&&n.p[0]>=0,
        n=>n.p[1]<-3.0,
        n=>n.p[0]<-5.8,
        n=>n.p[0]>5.8,
        n=>n.p[1]>=-.3&&n.p[1]<=1.25
      ].map(test=>component.filter(test)).filter(z=>z.length);
      function makeRoute(p) {
        if(!component.length)return [];
        const start=nearest(p,component);
        if(!start)return [];
        const options=zones.map(z=>z.filter(n=>dist(n.p,p)>2.1)).filter(z=>z.length);
        const pool=options.length?options[Math.floor(simulationRandom()*options.length)]:component;
        const samples=Array.from({length:8},()=>pool[Math.floor(simulationRandom()*pool.length)]).filter(Boolean);const goal=samples.sort((a,b)=>memoryScore(b.p)-memoryScore(a.p))[0]||pool[0];
        const path=findPath(start,goal);
        if(path.length<2)return [];
        return curved(simplify([p,...path]));
      }
      function toward(p,kind,index=-1) {
        const start=nearest(duckPos,component);
        if(!start)return false;
        let goal=null,best=Infinity;
        for(const n of component){const d=dist(n.p,p);if(d<best){goal=n;best=d;}}
        if(!goal)return false;
        const path=findPath(start,goal,kind),reduced=path.length?simplify([duckPos,...path],kind):[],urgent=kind.startsWith("drink")&&hydro.hydration()<.3,next=reduced.length?(urgent?reduced:curved(reduced)):[];
        if(next.length<2)return false;
        
        route=next;routeAt=1;pause=0;destination={p:goal.p.slice(),kind,index};activityKind=kind;return true;
      }
      function burst(x,z,y,type,count=9){
        for(let i=0;i<count;i++){const a=visualRandom()*Math.PI*2,s=.25+visualRandom()*.75;bursts.push({x,z,y,vx:Math.cos(a)*s,vz:Math.sin(a)*s,vy:type==="leaf"?.3+visualRandom()*.45:.9+visualRandom()*.8,age:0,life:type==="leaf"?1.8:1.0,type});}
        if(bursts.length>140)bursts.splice(0,bursts.length-140);
      }
      function shakeTree(index){
        if(treeLifecycle[index].phase!=="alive")return;
        const [x,z,size]=treeSpecs[index];treeShake[index]=clamp(treeShake[index]+.74+.31*weatherNow.wind,0,1.7);shakeStress[index]=clamp(shakeStress[index]+.23*(1-shakeStress[index])*(1+.5*weatherNow.wind),0,1);
        burst(x,z,size*.99,seasonName==="winter"?"snow":seasonName==="spring"?"flower":"leaf",13);releaseTreeItem(index);
      }
      function splash(x,z){
        ripples.push({x,z,age:0});burst(x,z,.06,"water",7);
        if(ripples.length>25)ripples.shift();
      }
      const puddleNear=p=>pondFactor(p)>1.04&&free(p)&&localEnv(p).surfaceDepth>WATER_VISIBLE;
      const activePuddles=()=>wetLandCells(fieldCells,free);
      function climateEffectsBefore(dt){
        const w=weatherNow;
        const warm=Math.max(0,airTemperature);
        canopyStress=clamp(canopyStress+dt*(Math.max(0,.38-soilMoisture)*.035+Math.max(0,warm-29)*.002-w.rain*.035-soilMoisture*.004),0,1);
        leafFall=clamp(leafFall+dt*(seasonName==="autumn"?.010+w.wind*.036:seasonName==="winter"?.025:-.032),0,1);
        for(let i=0;i<treeShake.length;i++){treeShake[i]=Math.max(0,treeShake[i]-dt*(1.25-weatherNow.wind*.31));shakeStress[i]=clamp(shakeStress[i]+dt*(weatherNow.wind*.023-(.019+.028*weatherNow.rain)*shakeStress[i]),0,1);}
        // Tracks retain the impact, then weather accelerates erosion or snow burial.
        for(let i=footprints.length-1;i>=0;i--){const f=footprints[i],cell=localEnv(f.p),wash=cell.rain*(1.5+cell.water*1.8),bury=cell.snowRate*(1.8+(f.snow?1.0:0)),melt=f.snow?Math.max(0,cell.temp)*.12:0;f.age+=dt*(.48+wash+bury+melt+cell.wind*.12);f.strength=clamp((f.strength||.5)-dt*(.005+wash*.025+bury*.034+melt*.013),0,1);if(f.age>19||f.strength<.03)footprints.splice(i,1);}
        for(let i=bursts.length-1;i>=0;i--){const q=bursts[i];q.age+=dt;q.x+=q.vx*dt;q.z+=q.vz*dt;q.y+=q.vy*dt;q.vy-=dt*(q.type==="leaf"?.9:2.7);if(q.age>q.life||q.y<0)bursts.splice(i,1);}
        for(let i=ripples.length-1;i>=0;i--){ripples[i].age+=dt;if(ripples[i].age>1.05)ripples.splice(i,1);}
        intentWeather=weatherName;
        for(const f of disturbances)f.age+=dt;disturbances=disturbances.filter(f=>f.age<f.decay*4);
      }
      function climateEffectsAfter(dt){
        const w=weatherNow;
        for(let i=0;i<treeSpecs.length;i++){
          const [x,z]=treeSpecs[i],c=localEnv([x,z]),life=treeLifecycle[i];
          if(life.phase==="standingDead"){
            const pool=treeCarbon[i],before=biomassTotal(pool);let fine=0,coarse=0;
            for(const k of ["root","leaf","reserve","fruit","stem"]){const f=decayFraction(dt,c.soilTemp,c.moisture,k==="stem"?.001:.05),q=pool[k]*f;pool[k]-=q;if(k==="stem"||k==="root")coarse+=q;else fine+=q;}
            const n=before>0?treeN[i]*(coarse+fine)/before:0,nCoarse=coarse+fine>0?n*coarse/(coarse+fine):0;treeN[i]-=n;const pCoarse=Math.min(c.pBiota,nCoarse*PN);c.pBiota-=pCoarse;addDeadwood(c,coarse,nCoarse,pCoarse,forest);returnDetritus([x,z],fine,n-nCoarse);life.returnedC+=coarse+fine;life.returnedN+=n;treeVital[i]=0;
            const weakness=clamp(1-pool.stem/Math.max(.001,life.initialC*.21),0,1);life.snagLoad=(life.snagLoad||0)+dt/WORLD.activeSecondsPerDay*Math.max(0,w.wind-.30)*weakness;if(!life.snagBroken&&weakness>.52&&life.snagLoad>.15&&pool.stem>0){const m=pool.stem*.45,n=treeN[i]*m/Math.max(1e-12,biomassTotal(pool)),p=Math.min(c.pBiota,n*PN),a=Math.atan2(c.windZ,c.windX),dst=localEnv([x+Math.cos(a)*.55,z+Math.sin(a)*.55]);if(!dst.pondCell&&roofAt(dst.p)<0&&addDeadwood(dst,m,n,p,forest,a)){pool.stem-=m;treeN[i]-=n;c.pBiota-=p;life.returnedC+=m;life.returnedN+=n;life.snagBroken=true;life.breakAt=seconds;life.breakAngle=a;forest.snagBreaks++;physics?.updateSnags({treeLifecycle,treeBiomass:treeCarbon,height:surfaceHeight});}}
            continue;
          }
          const ex=exposureAt([x,z],w),spec=WOODY[treeKinds[i]];
          const depthM=rootingDepth(WOODY[treeKinds[i]],treeCarbon[i].root,life.initialC*.23,true),roots=[c,...c.neighbors,...c.neighbors.flatMap(r=>r.neighbors)].filter((r,k,a)=>a.indexOf(r)===k&&!r.pondCell&&roofAt(r.p)<0),weights=roots.map(r=>1/(.45+dist(r.p,[x,z]))),weightSum=weights.reduce((a,b)=>a+b,0),rootO=roots.reduce((sum,r,k)=>sum+rootVentilation(spec,r.rootOxygen,r.compaction,r.hydroperiod,r.water)*weights[k],0)/Math.max(.001,weightSum),rootFit=roots.reduce((sum,r,k)=>sum+hydro.rootWaterFit(r.p,depthM)*weights[k],0)/Math.max(.001,weightSum);
          const flood=roots.reduce((n,r,k)=>n+rootFloodStress(spec,{moisture:r.moisture,oxygen:rootVentilation(spec,r.rootOxygen,r.compaction,r.hydroperiod,r.water),flood:r.water,hydroperiod:r.hydroperiod})*weights[k],0)/Math.max(.001,weightSum),stress=clamp(.78*clamp((spec.drought-rootFit)/Math.max(.06,spec.drought),0,1)+.85*flood+.45*clamp((.35-rootO)/.35,0,1)+Math.max(0,c.temp-spec.heat)*.05+Math.max(0,spec.frost-c.temp)*.035,0,1),dormancy=clamp(Math.max(seasonNow.winter*(treeNeedle(i)?.48:.96)+seasonNow.autumn*(treeNeedle(i)?.10:.38),.78*clamp((.22-rootFit)/.22,0,1)),0,1),canopySun=daylight*(1-c.airCloud*.65)*(1-dormancy*.78),pool=treeCarbon[i],phenology=treePhenology(pool,dt,{needle:treeNeedle(i),winter:seasonNow.winter,autumn:seasonNow.autumn,temp:c.temp,stress,vital:treeVital[i],initialC:life.initialC,rootFit,rootO,cycle:carbon,crownSize:treeSpecs[i][2]}),bio=plantMetabolism(pool,dt,{sun:canopySun,temp:c.temp,moistureFit:rootFit,rootAeration:rootO,nutrientFit:clamp(treeN[i]/Math.max(1e-9,treeNitrogenRequirement(pool)),.12,1),stress,tree:true,traits:spec,dormancy,soilCell:c,mature:true,lightCapacity:c.treeLightCapacity??0,waterEfficiency:waterUseEfficiency(c.airTemp,c.airHumidity),waterSupply:q=>rootWaterSupply(roots,weights,depthM,2,Math.min(q,dt*(c.treeVaporRate??0)),c),rootOxygenSupply:q=>rootRespirationSupply(roots,weights,spec,q)},carbon);const demand=Math.min(dt*.000022*canopySun*rootFit,Math.min(growthCarbonCapacity(pool,{tree:true,traits:spec,mature:true}),Math.max(0,pool.reserve-.03*(pool.stem+pool.root)))/TREE_CN,biomassTotal(pool)*.005*dt/WORLD.activeSecondsPerDay/TREE_CN);let n=0;for(let k=0;k<roots.length;k++){const r=roots[k],share=weights[k]/Math.max(.001,weightSum);const want=demand*share*rootVentilation(spec,r.rootOxygen,r.compaction,r.hydroperiod,r.water),trade=mycorrhizalTrade(r,pool,dt,{hydro,carbon,stats:forest,rootFit,needN:want*.5});n+=trade+hydro.takeN(r.p,Math.max(0,want-trade));}const litterN=Math.min(treeN[i],phenology.litter/TREE_CN*.55);treeN[i]+=n-litterN;shedLeaf(litter,i,phenology.litter,litterN);allocateGrowth(pool,n,TREE_CN,{moistureFit:rootFit,rootAeration:rootO,sun:canopySun,growth:treeVital[i],cycle:carbon,tree:true,traits:spec,mature:true,crownSize:treeSpecs[i][2],initialC:life.initialC});treeVital[i]=clamp(treeVital[i]+dt*(.018*(1-stress)-.035*stress-(treeN[i]<.60*treeNitrogenRequirement(pool)?.012:0)-.02*bio.shortfall),.12,1);
          if(updateTreeLifecycle(life,dt,pool,seconds,{hypoxic:rootO<.12&&flood>.45&&bio.rootMaintenanceDemand>1e-12&&bio.rootMaintenancePaid<.25*bio.rootMaintenanceDemand,toleranceDays:spec.criticalDays})){treeVital[i]=0;}else if(ex.wind>.64&&simulationRandom()<dt*(ex.wind-.55)*.9)shakeTree(i);
        }
        advanceLitter(litter,dt,{trees:treeSpecs,random:simulationRandom,localEnv,height:surfaceHeight,onIsland,pondFactor,roofAt,hydro,carbon});
        for(let i=0;i<buildingZones.length;i++){
          const b=buildingZones[i],state=buildingState[i],pos=[(b.x1+b.x2)/2,(b.z1+b.z2)/2],f=influenceAt(pos),c=localEnv(pos),rain=c.rain,temp=airTemperature+clamp(f.heat-f.cold,-1.5,1.5)*12;
          thermalBuilding(state,dt,{air:temp,sun:c.sun,rain,snow:c.snowRate,night:nightMix,cloud:c.airCloud});state.wet=Math.max(state.wet,.82*state.wallWater/WALL_CAP);
        }
        if(w.rain>.05&&visualRandom()<dt*(.6+5*w.rain)){const wet=activePuddles(),q=visualRandom()<.43||!wet.length?[pond.x,pond.z,pond.rx,pond.rz]:(()=>{const c=wet[Math.floor(visualRandom()*wet.length)];return [c.p[0],c.p[1],.38,.38];})();const p=[q[0]+(visualRandom()-.5)*q[2],q[1]+(visualRandom()-.5)*q[3]];if(localEnv(p).cloudRain>.03&&(pondFactor(p)<1.04||puddleNear(p)))ripples.push({x:p[0],z:p[1],age:0});if(ripples.length>40)ripples.shift();}
        if(w.wind>.5&&seasonName==="autumn"&&visualRandom()<dt*w.wind*.65){const i=Math.floor(visualRandom()*treeSpecs.length),[x,z,size]=treeSpecs[i];burst(x,z,size*.9,"leaf",3);}
      }
      function visibleItem(id){return brain.visible.some(m=>m.id===id);}
      function sense(force=false){
        if(!force&&seconds-brain.at<.55)return;
        const occluded=(a,b)=>{const d=dist(a,b);if(d<.001)return false;const dir=[(b[0]-a[0])/d,(b[1]-a[1])/d];return buildingZones.some(box=>rayRect(a,dir,box,d*.98))||treeSpecs.some(([x,z,size])=>rayCircle(a,dir,x,z,size*.13,d*.98));};
        senseItems({items:worldItems,pos:duckPos,yaw:duckYaw,daylight,fog:weatherNow.fog,rain:weatherNow.rain,occluded,canSee:canCollect,seconds,brain});
      }
      function puddleRisk(c){return clamp(.12+c.surfaceDOC/Math.max(c.surfaceV,.00001)*22+(c.surfaceP||0)/Math.max(c.surfaceV,.00001)*100+.7*c.sediment,0,1);}
      function drinkFromPuddle(c,volume){const risk=puddleRisk(c),q=hydro.drinkLand(c.p,volume,(carbonMass,n)=>{duckMetabolism.feces+=carbonMass;duckN+=n;});if(q>0){duckHealth=clamp(duckHealth-q/.00075*risk*.0015,0,1);duckWellbeing.drinksFromPuddles++;rememberWater(duckWellbeing,c.i+","+c.j,risk,seconds);}return q;}
      function motives(){
        let food=Object.values(brain.food).filter(m=>m.quality>.25).map(m=>({...m,distance:dist(m.p,duckPos),remembered:!visibleItem(m.id)})).sort((a,b)=>(a.distance+.9*(a.remembered?1:0)-a.quality)-(b.distance+.9*(b.remembered?1:0)-b.quality))[0]||null;
        const curiosity=brain.visible.filter(m=>!["seed","fruit"].includes(m.kind)&&seconds-(findGroundItem(m.id)?.lastHandled??-100)>15).sort((a,b)=>dist(a.p,duckPos)-dist(b.p,duckPos))[0]||null;
        const c=localEnv(duckPos),water=hydro.view(),quality=water.waterQuality,candidates=[],pondSite=pondContactSite(water);
        if(duckFull<.72){const grass=fieldCells.filter(q=>!q.pondCell&&accessibleTurfFood(q)+accessibleFauna(q)>.000025&&free(q.p)&&dist(q.p,duckPos)<Math.max(1.3,brain.range)*(duckMetabolism.reserve<.012?1.65:1)).map(q=>({p:q.p,grassCell:true,quality:clamp((accessibleTurfFood(q)+accessibleFauna(q)*2)/.006,.2,.85),distance:dist(q.p,duckPos),remembered:false})).sort((a,b)=>(a.distance-a.quality*1.5)-(b.distance-b.quality*1.5))[0];if(grass&&(!food||grass.distance+.4-grass.quality<food.distance-food.quality))food=grass;}if(pondSite){const p=pondSite.p,risk=clamp(quality.turbidity*.4+Math.abs(quality.pH-7.2)*.08+Math.max(0,4-quality.oxygen)*.08,0,1);candidates.push({p,kind:"drink",index:-1,risk:waterRisk(duckWellbeing,"pond",risk,seconds),distance:pondSite.distance,volume:water.pondLiquid});}for(let index=0;index<fieldCells.length;index++){const cell=fieldCells[index],distance=dist(cell.p,duckPos);if(!cell.pondCell&&free(cell.p)&&cell.ice<.25&&cell.surfaceV>.000045&&distance<Math.max(1.2,brain.range)*(water.hydration<.25?1.6:1)){const key=cell.i+","+cell.j;candidates.push({p:cell.p,kind:"drinkLand",index,risk:waterRisk(duckWellbeing,key,puddleRisk(cell),seconds),distance,volume:cell.surfaceV});}}
        // Thin liquid films are drinkable even below the visual puddle threshold.
        // Rank emergency snow alongside available liquids during critical thirst.
        // Nearby meltwater can be too far away to be a viable winter drinking site.
        const shelter=refugePhase(refuge),refugeDistance=dist(duckPos,REFUGE.p),warmRefuge=shelter.temperature>c.temp+2;
        if(shelter.liquid>.00002)candidates.push({p:REFUGE.p,kind:"drinkRefuge",index:-1,risk:0,distance:refugeDistance,volume:shelter.liquid});
        if(pondSite&&duckFull<.72&&(quality.plants*11+quality.grazers*5)>.00003){const aq={p:pondSite.p,aquaticFood:true,quality:clamp((quality.plants*11+quality.grazers*5)/.008,.18,.82),distance:pondSite.distance,remembered:false};if(!food||aq.distance-aq.quality<food.distance-food.quality)food=aq;}
        if(refuge.foodC>.00004&&duckFull<.72&&(seasonName==="winter"||!food||refugeDistance<food.distance)){const supplied={p:REFUGE.p,refugeFood:true,quality:1,distance:refugeDistance,remembered:false};if(!food||warmRefuge||supplied.distance<food.distance+.5)food=supplied;}
        if(water.hydration<.58){let best=null;for(let i=0;i<fieldCells.length;i++){const cell=fieldCells[i],distance=dist(cell.p,duckPos);if(cell.pondCell||!free(cell.p)||cell.snowV<.00006||distance>Math.max(1.4,brain.range)*(water.hydration<.25?1.6:1)||affordableSnowWater(duckMetabolism,cell.surfaceTemp)<.00004)continue;if(!best||distance<best.distance)best={p:cell.p,kind:"drinkSnow",index:i,risk:.48,distance};}if(best&&(!candidates.length||water.hydration<.30))candidates.push(best);}
        const waterSite=selectWater(candidates,water.hydration),choice=chooseDuckAction({hydration:water.hydration,energy:duckEnergy,full:duckFull,alarm:duckAlarm,feels:duckFeels,wet:duckWet,waterAvailable:!!waterSite,waterRisk:waterSite?.risk||0,fuel:clamp(duckMetabolism.reserve/.035,0,1),refugeAvailable:warmRefuge,outsideCold:clamp((8-airTemperature)/12,0,1),sleepPressure:duckWellbeing.sleepPressure,food,curiosity,localRisk:clamp((c.disturbance||0)+c.rain*.45+c.wind*.35,0,1)});
        return {...choice,food,curiosity,waterSite};
      }
      function setDecision(choice){
        if(brain.decision!==choice.action)brain.switches++;brain.decision=choice.action;brain.reason=choice.reason;brain.score=choice.score;brain.scores=choice.scores;brain.lastDecision=seconds;
      }
      function executeMotive(choice){
        setDecision(choice);
        if(choice.action==="drink"&&choice.waterSite){const site=choice.waterSite;if((site.kind==="drink"?pondContact(duckPos):site.kind==="drinkRefuge"?inRefuge():dist(duckPos,site.p)<.40)){destination={kind:site.kind,index:site.index};arrived();walking=false;return true;}if(toward(site.p,site.kind,site.index)){showAction("Thirsty - seeking water");return true;}}
        if(choice.action==="rest"||choice.action==="shelter"){
          if(refugePhase(refuge).temperature>localEnv(REFUGE.p).temp+2&&airTemperature<10){if(inRefuge()){pause=4;walking=false;showAction("Resting inside the shelter");return true;}if(toward(REFUGE.p,"refugeRest")){showAction("Seeking the warm shelter");return true;}}
          const goals=treeSpecs.map(([x,z],i)=>({i,p:[x+(x>0?-1.4:1.4),z-.35]})).sort((a,b)=>{const sa=localEnv(a.p),sb=localEnv(b.p);return (dist(a.p,duckPos)+sa.wind+sa.rain-sa.shelter*1.5)-(dist(b.p,duckPos)+sb.wind+sb.rain-sb.shelter*1.5);});
          for(const goal of goals){if(dist(duckPos,goal.p)<.40){pause=choice.action==="rest"?5:3.6;walking=false;showAction("Resting by the tree");return true;}if(toward(goal.p,choice.action,goal.i)){showAction(choice.action==="rest"?"Tired · seeking rest":"Seeking shelter");return true;}}
        }
        if(choice.action==="forage"&&choice.food){if(choice.food.aquaticFood){if(pondContact(duckPos)){pause=4;walking=false;showAction("Dabbling for aquatic food");return true;}if(toward(choice.food.p,"aquaticFood")){showAction("Seeking shallow-water food");return true;}return false;}if(choice.food.refugeFood){if(inRefuge()){pause=4;walking=false;showAction("Feeding at the shelter");return true;}if(toward(REFUGE.p,"refugeFood")){showAction("Seeking the covered grain tray");return true;}return false;}if(choice.food.grassCell){if(localEnv(duckPos)===localEnv(choice.food.p)){pause=4;walking=false;showAction("Grazing on living grass");return true;}if(toward(choice.food.p,"graze")){showAction("Searching for a grassy feeding patch");return true;}return false;}if(visibleItem(choice.food.id)&&requestPickup(choice.food.id,true))return true;if(toward(choice.food.p,"search",choice.food.id)){showAction("Searching a remembered food site");return true;}delete brain.food[choice.food.id];}
        if(choice.action==="curiosity"&&choice.curiosity&&requestPickup(choice.curiosity.id))return true;
        return false;
      }
      function arrived(){
        if(!destination){activityKind="roam";return;}
        const {kind,index}=destination;destination=null;
        if(kind==="pickup"||kind==="forage"){const o=findGroundItem(index);if(canCollect(o)&&dist(duckPos,o.p)>.26&&visibleItem(index)){if(requestPickup(index,kind==="forage")){showAction("The visible item moved");return;}}else if(canCollect(o)&&dist(duckPos,o.p)<=.26)collectItem(index,kind==="forage");else delete brain.food[index];}
        else if(kind==="search"){sense(true);if(visibleItem(index)&&requestPickup(index,true))return;delete brain.food[index];showAction("Remembered food site checked");pause=.5;}
        else if(kind==="carry"){releaseHeld();}
        else if(kind==="graze"){pause=4;showAction("Grazing on living grass");}
        else if(kind==="rest"){pause=5;showAction("Resting · recovering energy");}
        else if(kind==="shelter"){pause=3.6;showAction("Resting by the tree");}
        else if(kind==="tree"){peckUntil=seconds+1.1;pause=1.4;showAction("The duck explores beneath the tree");}
        else if(kind==="building"){pause=1.5;showAction("Visiting the little house");}
        else if(kind==="puddle"){splash(...duckPos);hop=seconds;pause=1.2;showAction("Splashing in the puddle");}
        else if(kind==="drink"){const q=pondContact(duckPos)?drinkFromPond(.00043):0;if(q>0){drinks++;remember(duckPos,.9);showAction("Duck drinks from the pond");peckUntil=seconds+1.3;}else showAction("No accessible liquid water");pause=2;}
        else if(kind==="drinkRefuge"){if(inRefuge()){const q=drinkAtRefuge(.00043);if(q>0){drinks++;showAction("Drinking at the shelter");peckUntil=seconds+1.3;}}pause=1.5;}
        else if(kind==="aquaticFood"){pause=4;showAction("Dabbling for aquatic food");}
        else if(kind==="refugeFood"){pause=4;showAction("Feeding at the shelter");}
        else if(kind==="refugeRest"){pause=4;showAction("Resting inside the shelter");}
        else if(kind==="drinkLand"){const c=fieldCells[index];if(c&&dist(duckPos,c.p)<.55){const q=drinkFromPuddle(c,.00038);if(q>0){drinks++;showAction("Drinking from a puddle");peckUntil=seconds+1.3;}else showAction("Puddle has dried");}pause=1.5;}
        else if(kind==="drinkSnow"){const c=fieldCells[index];if(c&&dist(duckPos,c.p)<.55){const volume=Math.min(.00038,affordableSnowWater(duckMetabolism,c.surfaceTemp)),q=hydro.drinkSnow(c.p,volume);if(q>0){paySnowMelt(duckMetabolism,q,c.surfaceTemp,carbon);drinks++;showAction("Eating snow for water");peckUntil=seconds+1.3;}}pause=1.5;}
        else if(kind==="pond"){pause=2.0;showAction(iceCover>.58?"Visiting the frozen pond":hydro.pondLiquid()<.01?"Exploring the dry pond":"Floating on the pond");if(iceCover<.58)splash(...duckPos);}
        else if(kind==="avoid"){pause=1.6;showAction("The duck found a calmer spot");}
        actionUntil=seconds+pause+1;activityKind="roam";
      }
      function advanceDuck(dt) {
        if(duckLifecycle.phase!=="alive"){walking=false;return;}
        sense();let nearestHuman=100,humanWalking=false;for(let i=0;i<residents.length;i++){const r=residents[i],p=islandResidents.plans[i];if(r.distance<=.001||r.distance>=p.length-.001)continue;const d=dist(duckPos,residentPosition(p,r.distance).p);if(d<nearestHuman){nearestHuman=d;humanWalking=r.walking;}}stepDuckWellbeing(duckWellbeing,dt,{night:nightMix,resting:pause>0&&!walking,moving:walking,humanDistance:nearestHuman,humanWalking});const c=localEnv(duckPos);if(seconds-memoryAt>.6){memoryAt=seconds;remember(duckPos,clamp(.35*c.shelter-.6*(c.disturbance||0)-.4*c.water-.3*c.ice,-1,1));}const cover=inRefuge()?.16:1;const stress=clamp((c.disturbance||0)*.75+c.wind*.24*cover+c.rain*.14*cover+Math.max(0,-duckFeels)*.025+duckWellbeing.humanAlert*.38,0,1);
        duckAlarm=clamp(duckAlarm+dt*(stress*.70-(1-stress)*.34),0,1);
        if(duckAlarm>.53&&seconds-avoidedAt>5&&activityKind!=="avoid"){
          const candidates=component.filter(n=>dist(n.p,duckPos)>1.5&&dist(n.p,duckPos)<6).map(n=>{const e=localEnv(n.p);return {n,score:(e.disturbance||0)+e.wind*.34+e.rain*.18-e.shelter*.22+.02*dist(n.p,duckPos)};}).sort((a,b)=>a.score-b.score);
          if(!inRefuge()&&airTemperature<8&&refugePhase(refuge).temperature>c.temp+2&&toward(REFUGE.p,"refugeRest")){avoidedAt=seconds;showAction("Seeking the sheltered refuge");}
          else if(candidates.length&&toward(candidates[0].n.p,"avoid")){avoidedAt=seconds;setDecision({action:"shelter",reason:"Immediate disturbance",score:1,scores:brain.scores});showAction("Duck seeks shelter from the disturbance");}
        }
        if(!held&&route.length&&activityKind!=="avoid"&&seconds-brain.lastDecision>1.4){const ch=motives();if(ch.score>.78&&ch.action!==brain.decision&&ch.score>(ch.scores[brain.decision]||0)+.34)executeMotive(ch);else brain.lastDecision=seconds;}
        if(pause>0){pause=Math.max(0,pause-dt);walking=false;return;}
        if(!route.length||routeAt>=route.length){
          if(seconds>actionUntil)showAction(weatherName==="snow"?"Exploring the snowy island":"Exploring the island");
          activityKind="roam";
          if(held){if(seconds-held.heldAt>8||duckEnergy<.30){releaseHeld();}else{const candidates=component.filter(n=>pondFactor(n.p)>1.25&&dist(n.p,duckPos)>1&&dist(n.p,duckPos)<3);if(candidates.length)toward(candidates[Math.floor(simulationRandom()*candidates.length)].p,"carry");}}
          else if(executeMotive(motives())){}
          else if((weatherName==="rain"||weatherName==="storm")&&wetness>.4&&simulationRandom()<.6){
            const wet=activePuddles(),q=wet[Math.floor(simulationRandom()*wet.length)];
            if(q&&toward(q.p,"puddle"))showAction("Heading to a puddle");
          }else if(iceCover<.30&&dist(duckPos,[pond.x,pond.z])>1.5&&simulationRandom()<.28){
            if(toward([pond.x,pond.z],"pond"))showAction("Heading to the pond");
          }else if(simulationRandom()<.22){
            const i=Math.floor(simulationRandom()*treeSpecs.length),[x,z]=treeSpecs[i];
            if(toward([x+(x>0?-1.4:1.4),z-.35],"tree",i))showAction("Curious about a tree");
          }
          if(pause>0)return;
          if(!route.length||routeAt>=route.length){route=makeRoute(duckPos);routeAt=1;}
          if(route.length<2){pause=.7;walking=false;return;}
        }
        const old=duckPos.slice();let travel=dt*1.36*Math.sqrt(DUCK_SCALE)*(.65+.35*duckEnergy)*(.83+.17*duckFull)*(1-.45*swimmingAt(duckPos))*(1-.32*weatherNow.snow-.16*weatherNow.rain-.10*weatherNow.wind)*(1-.18*nightMix)*(1-.32*c.ice-.25*c.water)*(Math.abs(duckPos[1]-trailZ(duckPos[0]))<.43?1.12:1);
        while(travel>0&&routeAt<route.length){
          const to=route[routeAt],length=dist(duckPos,to);
          const next=length<=travel?to.slice():[duckPos[0]+(to[0]-duckPos[0])*travel/length,duckPos[1]+(to[1]-duckPos[1])*travel/length];
          if(!free(next)){route=[];routeAt=0;destination=null;pause=.15;travel=0;break;}
          duckPos=next;if(length<=travel){travel-=length;routeAt++;}else travel=0;
        }
        const moved=dist(old,duckPos);
        walking=moved>1e-4;
        if(walking){
          const desired=Math.atan2(duckPos[1]-old[1],duckPos[0]-old[0]);
          const delta=Math.atan2(Math.sin(desired-duckYaw),Math.cos(desired-duckYaw));
          duckYaw+=clamp(delta,-dt*5.5,dt*5.5);
          stepDistance+=moved;if(stepDistance>.29*DUCK_SCALE){stepDistance=0;footSide*=-1;const fp=[duckPos[0]-Math.sin(duckYaw)*.12*DUCK_SCALE*footSide,duckPos[1]+Math.cos(duckYaw)*.12*DUCK_SCALE*footSide];if(swimmingAt(duckPos)<.15)stampTrack(fp,duckYaw);if(localEnv(duckPos).ice<.13&&localEnv(duckPos).water>.13&&puddleNear(duckPos))splash(...duckPos);}

        }
        if(swimmingAt(duckPos)>.40&&activityKind==="roam"&&seconds>actionUntil)showAction("Swimming in the pond");
        if(routeAt>=route.length){route=[];pause=.45+simulationRandom()*1.05;arrived();}
      }

// Explicit coupling boundary: physics reads atmosphere and terrain; ecology
// receives contact poses, immersion, impact energy, and fallen-off-island events.
function updatePhysics(advance=false){
  if(!physics)return;
  const h=duckLifecycle.phase==="alive"?(seconds-hop)/.55:-1,water=hydro.view(),swim=swimmingAt(duckPos),env={seconds,weather:weatherNow,iceCover,pondLevel:water.pondLevel,pondExtent:water.pondExtent,pondLiquid:water.pondLiquid,groundY:surfaceHeight(duckPos)*(1-swim)+water.pondLevel*swim,terrainRevision,terrainMesh:terrainRevision?committedMesh():null,height:surfaceHeight,buildingState,treeLifecycle,treeBiomass:treeCarbon,duckPos:duckPos.slice(),duckYaw,duckPresent:duckLifecycle.phase!=="decomposed",swim,jump:h>=0&&h<=1?Math.sin(Math.PI*h)*.48*DUCK_SCALE:0,local:localEnv,influence:influenceAt};
  const result=advance?physics.step(worldItems,env):physics.sync(worldItems,env);
  for(let i=worldItems.length-1;i>=0;i--){
    const o=worldItems[i];
    if(result.lost.includes(o.id)){carbon.output(itemCarbon(o));nLost+=o.organicN||0;hydro.releaseItemWater(o.boundWater||0,true);worldItems.splice(i,1);continue;}
    const pose=result.poses.get(o.id);
    if(o.stage!=="loose"||!pose){delete o.physics;continue;}
    const prev=o.physics;o.p=pose.p.slice();o.physics=pose;if(advance&&pose.impactEnergy>0){impactMaterial(ensureMaterial(o,localEnv(o.p).temp),pose.impactEnergy,pose.impactImpulse);for(const i of pose.impactBuildings||[])buildingImpact(buildingState[i],pose.impactEnergy);}
    if(advance&&prev){const energy=.5*pose.mass*Math.max(0,prev.velocity[1]*prev.velocity[1]-pose.velocity[1]*pose.velocity[1]);if(prev.velocity[1]<-.75&&pose.grounded&&energy>.003)depositImpact(o.p,{compaction:clamp(energy*.04,0,.15)});if(prev.submerged<.08&&pose.submerged>.15&&prev.velocity[1]<-.15)splash(...o.p);}
  }
}
// Coupling phases are ordered; field and audit run on integer tick divisors.
const kernel=createSimulationKernel({begin(clock){stepCount=clock.tick;seconds=clock.activeSeconds;},end(){revision++;}});
kernel.register("calendar",1,()=>climateAt(seconds),{clock:"calendar"});
kernel.register("surface-effects",1,({dt})=>climateEffectsBefore(dt),{clock:"effective-ecology",after:["calendar"]});
kernel.register("environment",FIELD_STRIDE,({dt})=>advanceField(dt),{clock:"effective-field",phaseOffset:true,after:["surface-effects"]});
kernel.register("vegetation-structures",1,({dt})=>climateEffectsAfter(dt),{clock:"effective-ecology",after:["environment"]});
kernel.register("refuge",FIELD_STRIDE,({dt})=>(maintainRefuge(dt),maintainHouseholds(dt)),{clock:"effective-field",phaseOffset:true,after:["environment"]});
kernel.register("life",1,({dt})=>advanceLife(dt),{clock:"effective-ecology",after:["vegetation-structures"]});
kernel.register("duck",1,({dt})=>advanceDuck(dt),{clock:"local-motion",after:["life"]});
kernel.register("residents",1,({dt})=>{advanceResidents(residents,islandResidents.plans,dt,{phase:islandCalendar(seconds,calendarOffsetDays).phase,season:seasonName,day:islandCalendar(seconds,calendarOffsetDays).dayIndex,weather:weatherNow,airTemperature,night:nightMix,localEnv,duckPos,rooms:buildingState.map(b=>b.room),heightAt:surfaceHeight,impact:(p,q)=>{if(onIsland(p))depositImpact(p,{compaction:q});}});residentRefugeService();},{clock:"local-motion/calendar-schedule",after:["duck"]});
kernel.register("rigid-bodies",1,()=>updatePhysics(true),{clock:"local-mechanics",after:["residents"]});
kernel.register("conservation-audit",CADENCE.masterHz/CADENCE.auditHz,({clock})=>audit.sample(clock.tick,conservationAccounts(collectEcology())),{clock:"diagnostic",after:["rigid-bodies"]});
function advance(delta){const count=kernel.advance(delta),state=kernel.state();accumulator=state.remainder;fieldClock=state.fieldClock;return count;}
function configure(values,{immediate=false}={}){
  const choices={season:["auto",...seasonCycle],weather:["auto",...Object.keys(weatherKinds)],intensity:["auto","light","moderate","strong"],time:["auto","dawn","day","dusk","night"]};
  let changed=false,dateJump=false;for(const key of Object.keys(choices))if(choices[key].includes(values[key])&&config[key]!==values[key]){if(key==="season"&&values[key]!=="auto"){const before=calendarOffsetDays;calendarOffsetDays=seasonOffset(seconds,calendarOffsetDays,values[key]);dateJump=before!==calendarOffsetDays;if(dateJump)autoWeatherAt=seconds-6;}config[key]=values[key];changed=true;}
  if(!changed&&!immediate)return {...config};
  instant=!!immediate||dateJump;climateAt(seconds);if(dateJump&&seasonName!=="winter"){for(const c of fieldCells){c.cloudSnow=0;c.snowRate=0;}atmosphere.snow=0;weatherNow.snow=0;}instant=false;revision++;
  return {...config};
}
function intervene(kind,p,strength){const result=applyInfluence(kind,p,strength);if(result.ok){updatePhysics();revision++;}return result;}
function collectEcology(){
  const water=hydro.stats(),organic=worldItems.reduce((n,o)=>n+(o.organicN||0),0)+(held?.organicN||0),trees=treeN.reduce((a,b)=>a+b,0),grassN=fieldCells.reduce((a,c)=>a+c.grassN,0),grassCarbon=fieldCells.reduce((a,c)=>a+turfCarbon(c),0),soilLife=soilLifeStats(fieldCells),nutrients=nutrientStats(fieldCells,litter),nTotal=water.nTotal+organic+trees+duckN+refuge.foodN+grassN+soilLife.nitrogen+fieldCells.reduce((a,c)=>a+nutrientN(c)+seedBankN(c)+forestCellN(c)+faunaN(c),0)+litterAir(litter,"n");
  const mean=k=>fieldCells.reduce((s,c)=>s+(c[k]||0),0)/fieldCells.length,hydraulics={maxVelocityMS:Math.max(0,...fieldCells.map(c=>c.flowVelocity||0)),meanInfiltrationMmHr:mean("infiltrationRateMmHr"),meanShearPa:mean("shearStressPa"),erodingCells:fieldCells.filter(c=>(c.shearStressPa||0)>(c.criticalShearPa||Infinity)).length},radiation={shortwave:mean("shortwaveWm2"),longwave:mean("longwaveWm2"),net:mean("netRadiationWm2"),canopyIncident:mean("canopyIncident"),canopyAbsorbed:mean("canopyAbsorbed"),canopyShortwave:mean("canopyShortwaveWm2"),canopyLongwave:mean("canopyLongwaveWm2"),canopyReflected:mean("canopyReflectedWm2"),vegetationCover:mean("vegetationCover")};
  const allometry=treeCarbon.map((b,i)=>treeCrownState(b,treeSpecs[i][2],treeNeedle(i),treeLifecycle[i].initialC));const lowAllometry=worldItems.filter(o=>o.stage==="planted"||o.stage==="woody").map(o=>({id:o.id,stage:o.stage,...lowPlantState(o.biomass,o.stage==="woody"?{...WOODY[o.woodKind],shape:o.woodKind}:PLANTS[o.species]||PLANTS.meadow,o.stage==="woody")}));const ecology={...water,allometry,lowAllometry,mosaic:{...mosaicStats,layout:ACTIVE_LAYOUT.id},habitats:habitatSummary(fieldCells,worldItems,treeCarbon,treeLifecycle,treeSpecs,treeKinds),households:buildingState.reduce((v,b)=>{for(const k of ["cistern","captured","irrigated","compostC","compostN","compostP","deliveries"])v[k]+=b.household[k];return v;},{cistern:0,captured:0,irrigated:0,compostC:0,compostN:0,compostP:0,deliveries:0}),foodWeb:foodWebSummary(fieldCells,foodWeb),forest:forestSummary(fieldCells,forest,worldItems),succession:{...succession,seedCarbon:fieldCells.reduce((a,c)=>a+seedBankC(c),0),seedNitrogen:fieldCells.reduce((a,c)=>a+seedBankN(c),0),species:Object.fromEntries(HERB_SPECIES.map(k=>[k,worldItems.filter(o=>o.stage==="planted"&&o.species===k).length]))},refuge:refugeView(refuge),ecosystemInputs:{...ecosystemInputs},indoor:roomStats(buildingState.map(b=>b.room)),residents:{atHome:residents.filter(r=>r.distance<=1e-6).length,meanHealth:residents.reduce((s,r)=>s+r.needs.health,0)/residents.length,meanFatigue:residents.reduce((s,r)=>s+r.needs.fatigue,0)/residents.length,missedTrips:residents.reduce((s,r)=>s+r.needs.missedTrips,0),encounters:residents.reduce((s,r)=>s+r.needs.encounters,0)},hydraulics,radiation,landHeat:landHeat.stats(),airHeat:airHeat.stats(landHeat.stats().exchange.air,water.pondEnergy?.sensible||0,refuge.heatAmbient),carbon:carbon.stats(),materials:{damaged:worldItems.filter(o=>o.material?.damage>.01).length,impacts:worldItems.reduce((s,o)=>s+(o.material?.impactCount||0),0),maxDamage:Math.max(0,...worldItems.map(o=>o.material?.damage||0)),buildingDamage:Math.max(0,...buildingState.map(b=>b.structure.crack)),settlement:Math.max(0,...buildingState.map(b=>b.structure.settlement)),corrosion:Math.max(0,...buildingState.map(b=>b.structure.corrosion)),wallWater:buildingState.reduce((s,b)=>s+b.wallWater,0),wallIce:buildingState.reduce((s,b)=>s+b.wallIce,0)},grassN,grassCarbon,soilLife,nutrients,puddleCells:activePuddles().length,plantCarbon:worldItems.filter(o=>o.stage==="planted").reduce((a,o)=>a+itemCarbon(o),0),treeCarbon:treeCarbon.reduce((a,b)=>a+biomassTotal(b),0),nInitial,nInput,nOutput:water.nExport+nLost,nTotal,nError:nTotal-nInitial-nInput+water.nExport+nLost,organicN:organic,treeN:trees,duckN,births,germinations,decomposed,drinks,plants:worldItems.filter(o=>o.stage==="planted").length};
  ecology.moistEnergy=hydro.moistEnergyStats(water,ecology.airHeat.exchange.cloudPhase+fieldCells.reduce((s,c)=>s+(c.airPhaseHeat||0),0));
  return ecology;
}
function snapshot(renderOnly=false){
  if(renderOnly?renderCached&&renderCachedRevision===revision:cached&&cachedRevision===revision)return renderOnly?renderCached:cached;
  const ecology=collectEcology(),accounts=conservationAccounts(ecology),clock=kernel.state();
  const root=readonlyCopy({ecology,core:{schema:1,region,...(expansionRecord?{expansion:expansionRecord}:{}),units:{lengthMetersPerUnit:WORLD.lengthMeters,volumeM3PerReference:WORLD.volumeM3,massKgPerReference:WORLD.massKg,inventoryBasis:"reference-equivalent (uncalibrated)"},clock:{...timeDomains(clock.tick),calendarOffsetDays},cadence:CADENCE,stages:kernel.description(),audit:audit.view(accounts),boundary:{residentsAway:residents.filter(r=>r.mode==="away").length,residentDepartures:residents.reduce((s,r)=>s+r.trips,0),residentReturns:residents.reduce((s,r)=>s+r.returns,0),itemsExported:physics?.stats().lost??0}},atmosphere:{...atmosphere,pressurePa:toPascal(atmosphere.pressure)},solar,terrainRevision,duckWellbeing,duckCoreTemp,duckHealth,duckLifecycle,treeLifecycle,duckMemorySize:Object.keys(duckMemory).length,duckMetabolism,brain,physics:physics?physics.stats():{enabled:false},seed,revision,config:{...config},seconds,stepCount,calendar:islandCalendar(seconds,calendarOffsetDays),regionalClimate:regionalNow,solarPhase,daylight,nightMix,twilight,airTemperature,iceCover,soilMoisture,canopyStress,leafFall,weatherEnergy,seasonName,weatherName:weatherNow.storm>.18?"storm":weatherNow.snow>.015&&weatherNow.snow>=weatherNow.rain?"snow":weatherNow.rain>.012?"rain":weatherNow.fog>.55?"fog":weatherNow.wind>.65?"wind":weatherNow.cloud>.20?"cloudy":"clear",dayLengthNow,weatherNow,renderPalette:landscapePalette(seasonNow),wetness,snowCover,duckPos,duckYaw,walking,hop,peckUntil,duckWet,duckEnergy,duckFull,duckFeels,duckAlarm,held,carried,carryUntil,destination,activityKind,route,routeAt,pause,treeShake,shakeStress,treeVital,treeBiomass:treeCarbon,fallingLeaves:litter.air,residents:residentViews(residents,islandResidents.plans),buildingState,worldItems,footprints,bursts,ripples,disturbances,influenceEvents,fieldTick,actionText});
  if(renderOnly){renderCached=Object.freeze({...root,fieldCells:snapshotRenderField()});renderCachedRevision=revision;return renderCached;}
  cached=Object.freeze({...root,fieldCells:snapshotField()});
  cachedRevision=revision;return cached;
}
// Checkpoint captures all model state, rather than the renderer's derived view.
// Static navigation and field topology are rebuilt from the versioned terrain.
function saveState(){
  const state={config,ecosystemInputs,succession,forest,foodWeb,mosaicStats,refuge,duckWellbeing,duckLifecycle,treeLifecycle,calendarOffsetDays,seconds,stepCount,accumulator,revision,regionalNow,autoWeather,autoWeatherAt,atmosphere,terrainRevision,duckCoreTemp,duckHealth,duckMemory,memoryAt,duckMetabolism,brain,treeCarbon,litter,residents,residentRouteVersion:3,actionText,solarPhase,daylight,nightMix,twilight,airTemperature,iceCover,soilMoisture,canopyStress,leafFall,weatherEnergy,timeChoice,timeFrom,timeAt,hop,held,disturbances,influenceEvents,duckAlarm,avoidedAt,seasonName,weatherName,sFrom,sAt,wFrom,wAt,seasonNow,weatherNow,weatherForcing,priorSeasonChoice,manualSeasonStart,seasonFade,lastIntensity,tempFrom,tempMean,dayLengthNow,lengthFrom,duckPos,duckYaw,route,routeAt,pause,walking,destination,activityKind,intentWeather,wetness,snowCover,stepDistance,footSide,actionUntil,peckUntil,duckEnergy,duckFull,duckWet,duckFeels,carried,carryUntil,nextItemId,nextNaturalDrop,lastRetarget,fieldClock,fieldTick,treeN,duckN,nInput,nLost,nInitial,lastDropping,births,germinations,decomposed,drinks,treeShake,treeDropAt,footprints,bursts,ripples,shakeStress,treeVital,buildingState,worldItems};
  state.carryUntil=Number.isFinite(carryUntil)?carryUntil:null;
  return structuredClone({version:19,seed,core:{schema:1,lengthMeters:WORLD.lengthMeters,...(ACTIVE_LAYOUT.expanded?{layout:ACTIVE_LAYOUT.id}:{}),...(expansionRecord?{expansion:expansionRecord}:{}),audit:audit.save()},random:[simulationRandom.state(),visualRandom.state()],state,
    field:fieldCells.map(({neighbors,...c})=>c),hydrology:hydro.saveState(),thermal:landHeat.saveState(),airThermal:airHeat.save(),carbon:carbon.save(),physics:physics?.saveState()??null});
}
function restoreState(raw,fromCompact=false){
  if(![1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19].includes(raw?.version)||raw.seed!==seed||!raw.state||!Array.isArray(raw.random)||raw.random.length!==2||!Array.isArray(raw.field)||raw.field.length!==fieldCells.length||Boolean(raw.physics)!==Boolean(physics))throw new Error("Incompatible ecosystem checkpoint");
  const {state:s,field:cells,hydrology}=structuredClone(raw);s.mosaicStats??=initMosaicStats();if(!validMosaicStats(s.mosaicStats))throw Error("Invalid dispersal state");
  if(!s.foodWeb){s.foodWeb=initFoodWeb();for(const c of cells)for(const k of FAUNA_FIELDS)c[k]??=0;}else{if(raw.version<18)for(const c of cells){c.pDetritivore??=PN*c.detritivoreN;c.pArthropod??=PN*c.arthropodN;}if(!validFoodWeb(s.foodWeb)||cells.some(c=>!validFauna(c)))throw Error("Invalid food web");}
  const legacyForest=!s.forest,forestMigrate=[];if(legacyForest){s.forest=initialForest(),foodWeb=initFoodWeb(),mosaicStats=initMosaicStats();for(const [i,c] of cells.entries()){if(c.fungalC===undefined)forestMigrate.push(i);for(const k of FOREST_FIELDS)c[k]??=0;c.woodSeedBank??=emptyWoodBank();c.woodAz??=0;c.understoryCover??=0;}}else{if(raw.version<18)for(const c of cells){for(const k of ["pFungal","pMyco","pWood"])c[k]??=0;c.pWoodSeed??=PN*woodSeedN(c);}if(!validForest(s.forest)||cells.some(c=>!validForestCell(c)))throw Error("Invalid forest state");}
  if(raw.version<18)for(const c of cells)c.pSeed??=PN*seedBankN(c);
  if(!s.succession){s.succession=initialSuccession();for(const c of cells){c.herbSeedBank??=emptySeedBank();c.pSeed??=0;}}else if(!validSuccession(s.succession)||cells.some(c=>!validSeedBank(c)))throw Error("Invalid herb seed bank");
  for(const o of s.worldItems||[])if(o.stage==="planted"&&o.biomass){o.viability??=initHerbViability(o.biomass);if(!validHerbViability(o.viability))throw Error("Invalid herb viability");}
  const vadoseFields=["wetDays","dryDays","hydroperiod","vadoseV","vadoseIceV","vadoseN","vadoseDOC","vadoseDIC","vadoseCH4","vadoseDON","vadoseAlk","vadoseCa","vadoseP"];
  if(raw.version<19||hydrology?.vadoseGeometry===undefined){for(const c of cells)for(const k of vadoseFields)c[k]??=0;}else if(hydrology.vadoseGeometry!==1||!hydrology.groundwater?.vadoseBudget||cells.some(c=>vadoseFields.some(k=>!Number.isFinite(c[k])||c[k]<0)||c.hydroperiod>1||c.wetDays>0&&c.dryDays>0))throw Error("Invalid vadose checkpoint");
  if(raw.version>=18&&cells.some(c=>CHEM_FIELDS.some(k=>!Number.isFinite(c[k])||c[k]<0)||c.soilPH<3||c.soilPH>10||c.redox>1))throw Error("Invalid saved chemistry field");
  if((raw.core?.layout??"compact")!==ACTIVE_LAYOUT.id)throw Error("Incompatible island layout");
  expansionRecord=raw.core?.expansion?structuredClone(raw.core.expansion):null;
  if(raw.version>=16&&(raw.core?.schema!==1||raw.core.lengthMeters!==WORLD.lengthMeters))throw Error("Incompatible world units");
  const reference=saveState().state;
  if(raw.version<15){s.weatherForcing??=structuredClone(s.weatherNow);s.weatherNow={...s.weatherNow,cloud:0,rain:0,snow:0,storm:0};if(s.atmosphere)s.atmosphere={...s.atmosphere,cloud:0,rain:0,snow:0};}
  if(raw.version<14&&!Object.hasOwn(s,"calendarOffsetDays")){s.calendarOffsetDays=migrateCalendar(s.seconds,s.seasonName);const c=islandCalendar(s.seconds,s.calendarOffsetDays);s.regionalNow={...calendarWeather(c,.56,seed),...s.regionalNow};}
  if(!Number.isSafeInteger(s.calendarOffsetDays)||Math.abs(s.calendarOffsetDays)>3000000)throw Error("Invalid calendar");
  if(raw.version<12){
    s.litter??=newLitter(treeSpecs);
    const initial=makeResidents(islandResidents.plans,islandCalendar(s.seconds,s.calendarOffsetDays).phase,s.seasonName,islandCalendar(s.seconds,s.calendarOffsetDays).dayIndex);
    if(Array.isArray(s.residents)){
      if(s.residents.length===islandResidents.plans.length&&s.residentRouteVersion===3){if(!checkResidents(s.residents,islandResidents.plans))throw Error("Invalid resident state");}
      else{const old=s.residentRouteVersion===3?tenResidents:s.residentRouteVersion===2?trailResidents:legacyResidents;if(!checkResidents(s.residents,old.plans))throw Error("Invalid legacy resident state");const migrated=old===tenResidents?s.residents:migrateResidentRoutes(s.residents,old.plans,islandResidents.plans);s.residents=initial.map((r,i)=>migrated[i]||r);}
    }else s.residents=initial;
    s.residentRouteVersion=3;
  }
  if(raw.version<19){s.duckWellbeing??=initDuckWellbeing();for(const r of s.residents||[])r.needs??=initResidentNeeds();}if(!validDuckWellbeing(s.duckWellbeing)||!s.residents?.every(r=>validNeeds(r.needs)))throw Error("Invalid autonomous behavior state");
  if(!checkResidents(s.residents,islandResidents.plans)||!validLitter(s.litter,treeSpecs.length))throw Error("Invalid resident or leaf state");
  if(raw.version===1){for(const k of ["regionalNow","autoWeather","autoWeatherAt","atmosphere","terrainRevision","duckCoreTemp","duckHealth","duckMemory","memoryAt"])if(!Object.hasOwn(s,k))s[k]=structuredClone(reference[k]);s.buildingState=s.buildingState.map(b=>({...initRoof(),...b}));for(let i=0;i<cells.length;i++){const c=cells[i],orig=fieldCells[i];for(const k of ["baseHeight","relief","meshRelief","sediment","erodible","pressure","airHumidity","airCloud","airTemp","windX","windZ","rootOxygen"])if(!Object.hasOwn(c,k))c[k]=orig[k];}for(const o of [...s.worldItems,...(s.held?[s.held]:[]),...(s.carried?[s.carried]:[])]){o.species??=speciesFor(o.p||s.duckPos,o.id);o.wear??=0;o.boundWater??=0;o.fruitN??=0;o.fruitRipeness??=0;}}
  if(raw.version<5){s.duckMetabolism=initDuckMetabolism(s.duckFull);s.brain=initBrain();s.treeCarbon=s.treeN.map(n=>makeBiomass(n*TREE_CN));for(const o of [...s.worldItems,...(s.held?[s.held]:[])]){if(o.stage==="woody"&&o.biomass)continue;delete o.biomass;delete o.carbon;if(o.stage==="planted")o.biomass=makeBiomass(o.organicN*HERB_CN,(o.fruitN||0)*HERB_CN);else o.carbon=defaultCarbon(o.kind,o.organicN);}}
  if(raw.version<6){s.buildingState=s.buildingState.map(b=>({...b,...initBuildingMaterial()}));for(const o of [...s.worldItems,...(s.held?[s.held]:[])])o.material=makeMaterial(o.kind,13,itemCarbon(o));}
  if(raw.version<19&&Array.isArray(s.buildingState))for(let i=0;i<s.buildingState.length;i++)s.buildingState[i].room??=roomFor(s.buildingState[i],i);
  for(const [i,b] of (s.buildingState||[]).entries())if(!b.household){b.household=initHousehold();b.household.lastReturns=(s.residents||[]).reduce((sum,r,k)=>sum+(islandResidents.plans[k]?.building===i?r.returns:0),0);}if(s.buildingState?.some(b=>!validHousehold(b.household)))throw Error("Invalid household resource state");
  if(!Array.isArray(s.buildingState)||s.buildingState.length!==buildingZones.length||s.buildingState.some(b=>!checkBuilding(b)||!validRoom(b.room)))throw Error("Invalid building material state");
  if(!Object.hasOwn(s,"ecosystemInputs"))s.ecosystemInputs={depositedN:0,depositedP:0,fixedN:0};
  if(s.refuge===undefined){s.refuge=initRefuge();s.refuge.lastReturns=s.residents.reduce((sum,r)=>sum+r.returns,0);if(!free(s.duckPos)){const safe=nearest(s.duckPos,component);if(safe)s.duckPos=safe.p.slice();}if(s.route.some((p,i)=>!free(p)||(i>0&&!clearSegment(s.route[i-1],p)))){s.route=[];s.routeAt=0;s.destination=null;s.pause=0;s.walking=false;}}s.refuge.rainCaptured??=0;s.refuge.heatRain??=0;if(!validRefuge(s.refuge))throw Error("Invalid refuge state");
  s.duckLifecycle??=initDuckLifecycle();s.treeLifecycle??=treeSpecs.map(()=>initTreeLifecycle(.065*TREE_CN));if(!validDuckLifecycle(s.duckLifecycle)||!Array.isArray(s.treeLifecycle)||s.treeLifecycle.length!==treeSpecs.length||s.treeLifecycle.some(x=>!validTreeLifecycle(x)))throw Error("Invalid lifecycle checkpoint");
  if(s.duckMetabolism&&typeof s.duckMetabolism==="object")normalizeDuckCounters(s.duckMetabolism);
  for(const o of s.worldItems)if(o.stage==="planted"){o.viability??=initHerbViability(o.biomass);if(!validHerbViability(o.viability))throw Error("Invalid herb viability");}
  if(!checkDuck(s.duckMetabolism)||!Array.isArray(s.treeCarbon)||s.treeCarbon.length!==treeSpecs.length||s.treeCarbon.some(b=>!checkBiomass(b))||!s.brain||!Array.isArray(s.brain.visible)||s.brain.visible.length>worldCapacity||!s.brain.food||Object.keys(s.brain.food).length>24)throw Error("Invalid biology state");
  const validSense=m=>m&&Number.isSafeInteger(m.id)&&Array.isArray(m.p)&&m.p.length===2&&m.p.every(Number.isFinite)&&Object.hasOwn(itemTypes,m.kind)&&Number.isFinite(m.quality)&&m.quality>=0&&m.quality<=1&&Number.isFinite(m.seenAt);if(!s.brain.visible.every(validSense)||!Object.values(s.brain.food).every(validSense)||![s.brain.at,s.brain.lastDecision,s.brain.range,s.brain.score,s.brain.switches].every(Number.isFinite)||Object.values(s.brain.scores||{}).some(v=>!Number.isFinite(v)))throw Error("Invalid animal perception state");
  if(!Number.isSafeInteger(s.terrainRevision)||s.terrainRevision<0||!s.duckMemory||Object.keys(s.duckMemory).length>100)throw new Error("Invalid extended ecosystem state");
  const check=(x,y)=>{if(y===null)return x===null||typeof x==="object";if(Array.isArray(y))return Array.isArray(x)&&x.length<=5000;if(typeof y==="object")return x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(y).every(k=>check(x[k],y[k]));return typeof x===typeof y&&(typeof x!=="number"||Number.isFinite(x));};
  if(Object.keys(reference).some(k=>!Object.hasOwn(s,k)||!(k==="carryUntil"?s[k]===null||Number.isFinite(s[k]):check(s[k],reference[k]))))throw new Error("Incomplete ecosystem checkpoint");
  if(!Number.isSafeInteger(s.stepCount)||s.stepCount<0||s.seconds!==s.stepCount*FIXED_DT||!Number.isSafeInteger(s.revision)||s.revision<s.stepCount||s.accumulator<0||s.accumulator>.26||!seasonCycle.includes(s.seasonName)||!Object.hasOwn(weatherKinds,s.weatherName)||s.worldItems.length+(s.held?1:0)>worldCapacity||!Array.isArray(s.duckPos)||s.duckPos.length!==2||!s.duckPos.every(Number.isFinite))throw new Error("Invalid ecosystem state");
  if(!["auto",...seasonCycle].includes(s.config.season)||!["auto",...Object.keys(weatherKinds)].includes(s.config.weather)||!["auto","light","moderate","strong"].includes(s.config.intensity)||!["auto","dawn","day","dusk","night"].includes(s.config.time))throw new Error("Invalid climate settings");
  for(const o of s.worldItems)if(o.stage==="woody"&&(!Object.hasOwn(WOODY,o.woodKind)||!validHerbViability(o.viability)))throw Error("Invalid woody checkpoint");
  const ids=new Set();for(const o of [...s.worldItems,...(s.held?[s.held]:[])]){if(!o||!Object.hasOwn(itemTypes,o.kind)||!Number.isSafeInteger(o.id)||ids.has(o.id)||!Number.isFinite(o.organicN)||o.organicN<0||!checkMaterial(o.material,o.kind,o.boundWater||0)||((o.stage==="planted"||o.stage==="woody")?!checkBiomass(o.biomass):!Number.isFinite(o.carbon)||o.carbon<0))throw new Error("Invalid saved item");ids.add(o.id);}
  for(let i=0;i<cells.length;i++){const c=cells[i],original=fieldCells[i];if(ACTIVE_LAYOUT.mosaic&&(!c||c.substrate!==original.substrate||c.hydraulicScale!==original.hydraulicScale))throw Error("Invalid mosaic substrate");if(!c||(raw.version>=16&&Object.keys(cloudFields).some(k=>!Object.hasOwn(c,k)))||c.i!==original.i||c.j!==original.j||c.p?.[0]!==original.p[0]||c.p?.[1]!==original.p[1]||Object.hasOwn(c,"neighbors")||!["soilV","surfaceV","snowV","iceV","nMass","temp"].every(k=>Number.isFinite(c[k])))throw new Error("Invalid saved field");}
  const migrateTurf=[];for(let i=0;i<cells.length;i++){const c=cells[i],orig=fieldCells[i];if(raw.version<7&&!Object.hasOwn(c,"grassShoot")){c.grassHabitat=orig.grassHabitat;c.grassShoot=c.grassRoot=c.grassN=0;migrateTurf.push(i);}if(!checkTurf(c)||c.grassHabitat!==orig.grassHabitat)throw Error("Invalid grass state");}
  const migrateSoil=[];for(let i=0;i<cells.length;i++){const c=cells[i];if(raw.version<11&&!Object.hasOwn(c,"microbeC"))migrateSoil.push(i);else if(!checkSoilLife(c))throw Error("Invalid soil life state");}
  const migrateNutrients=[];for(let i=0;i<cells.length;i++){if(raw.version<12&&!Object.hasOwn(cells[i],"humusC"))migrateNutrients.push(i);else if(!validNutrient(cells[i]))throw Error("Invalid soil nutrient reserve");}
  simulationRandom.restore(raw.random[0]);visualRandom.restore(raw.random[1]);hydro.restoreState(hydrology,raw.version);
  config=s.config;calendarOffsetDays=s.calendarOffsetDays;
  ({regionalNow,autoWeather,autoWeatherAt,atmosphere,terrainRevision,duckCoreTemp,duckHealth,duckMemory,memoryAt}=s);
  succession=s.succession;forest=s.forest;foodWeb=s.foodWeb;mosaicStats=s.mosaicStats;refuge=s.refuge;duckWellbeing=s.duckWellbeing;duckLifecycle=s.duckLifecycle;treeLifecycle=s.treeLifecycle;duckMetabolism=normalizeDuckCounters(s.duckMetabolism);brain=s.brain;treeCarbon.splice(0,treeCarbon.length,...s.treeCarbon);residents=s.residents;litter=s.litter;
  seconds=s.seconds;
  stepCount=s.stepCount;
  accumulator=s.accumulator;
  revision=s.revision;
  actionText=s.actionText;
  solarPhase=s.solarPhase;
  daylight=s.daylight;
  nightMix=s.nightMix;
  twilight=s.twilight;
  airTemperature=s.airTemperature;
  iceCover=s.iceCover;
  soilMoisture=s.soilMoisture;
  canopyStress=s.canopyStress;
  leafFall=s.leafFall;
  weatherEnergy=s.weatherEnergy;
  timeChoice=s.timeChoice;
  timeFrom=s.timeFrom;
  timeAt=s.timeAt;
  hop=s.hop;
  held=s.held;
  disturbances=s.disturbances;
  influenceEvents=s.influenceEvents;
  duckAlarm=s.duckAlarm;
  avoidedAt=s.avoidedAt;
  seasonName=s.seasonName;
  weatherName=s.weatherName;
  sFrom=s.sFrom;
  sAt=s.sAt;
  wFrom=s.wFrom;
  wAt=s.wAt;
  seasonNow=s.seasonNow;
  weatherNow=s.weatherNow;weatherForcing=s.weatherForcing;
  priorSeasonChoice=s.priorSeasonChoice;
  manualSeasonStart=s.manualSeasonStart;
  seasonFade=s.seasonFade;
  lastIntensity=s.lastIntensity;
  tempFrom=s.tempFrom;
  tempMean=s.tempMean;
  dayLengthNow=s.dayLengthNow;
  lengthFrom=s.lengthFrom;
  duckPos=s.duckPos;
  duckYaw=s.duckYaw;
  route=s.route;
  routeAt=s.routeAt;
  pause=s.pause;
  walking=s.walking;
  destination=s.destination;
  activityKind=s.activityKind;
  intentWeather=s.intentWeather;
  wetness=s.wetness;
  snowCover=s.snowCover;
  stepDistance=s.stepDistance;
  footSide=s.footSide;
  actionUntil=s.actionUntil;
  peckUntil=s.peckUntil;
  duckEnergy=s.duckEnergy;
  duckFull=s.duckFull;
  duckWet=s.duckWet;
  duckFeels=s.duckFeels;
  carried=s.carried;
  carryUntil=s.carryUntil===null?Infinity:s.carryUntil;
  nextItemId=s.nextItemId;
  nextNaturalDrop=s.nextNaturalDrop;
  lastRetarget=s.lastRetarget;
  fieldClock=s.fieldClock;kernel.restore(stepCount,accumulator,fieldClock);fieldClock=kernel.state().fieldClock;audit.restore(raw.core?.audit,raw.version,stepCount);
  fieldTick=s.fieldTick;
  treeN=s.treeN;
  duckN=s.duckN;
  nInput=s.nInput;
  ecosystemInputs=s.ecosystemInputs??{depositedN:0,depositedP:0,fixedN:0};if(!["depositedN","depositedP","fixedN"].every(k=>Number.isFinite(ecosystemInputs[k])&&ecosystemInputs[k]>=0))throw Error("Invalid ecosystem boundary inputs");
  nLost=s.nLost;
  nInitial=s.nInitial;
  lastDropping=s.lastDropping;
  births=s.births;
  germinations=s.germinations;
  decomposed=s.decomposed;
  drinks=s.drinks;
  if(held&&carried?.id===held.id)carried=held;
  treeShake.splice(0,treeShake.length,...s.treeShake);
  treeDropAt.splice(0,treeDropAt.length,...s.treeDropAt);
  footprints.splice(0,footprints.length,...s.footprints);
  bursts.splice(0,bursts.length,...s.bursts);
  ripples.splice(0,ripples.length,...s.ripples);
  shakeStress.splice(0,shakeStress.length,...s.shakeStress);
  treeVital.splice(0,treeVital.length,...s.treeVital);
  buildingState.splice(0,buildingState.length,...s.buildingState);
  worldItems.splice(0,worldItems.length,...s.worldItems);
  for(let i=0;i<cells.length;i++)Object.assign(fieldCells[i],cells[i]);
  if(raw.version<3)landHeat.reset(true);else landHeat.restoreState(raw.thermal);hydro.restoreFields(raw.version);for(const c of fieldCells){for(const k of ["treeLightCapacity","turfLightCapacity","mossLightCapacity","vegetationCover","canopyIncident","canopyAbsorbed","canopyShortwaveWm2","canopyReflectedWm2","treeVaporRate","turfVaporRate","mossVaporRate"])if(c[k]!==undefined&&(!Number.isFinite(c[k])||c[k]<0))throw Error("Invalid canopy field");if(c.canopyLongwaveWm2!==undefined&&!Number.isFinite(c.canopyLongwaveWm2))throw Error("Invalid canopy longwave");if(raw.version<17){c.airPhaseHeat=c.airSensiblePending=c.pondSensiblePending=0;c.shortwaveWm2=c.longwaveWm2=c.netRadiationWm2=0;c.albedo=.20;}else if(![c.airPhaseHeat,c.airSensiblePending,c.pondSensiblePending,c.shortwaveWm2,c.longwaveWm2,c.netRadiationWm2,c.albedo].every(Number.isFinite))throw Error("Invalid environment field");}solar=solarPosition(islandCalendar(seconds,calendarOffsetDays),solarPhase);airHeat.restore(raw.airThermal,raw.version,landHeat.stats().exchange.air,hydro.stats().pondEnergy?.sensible||0,refuge.heatAmbient);if(raw.version<5)carbon.reset();else carbon.restore(raw.carbon);for(const i of migrateTurf)initTurf(fieldCells[i],hydro);for(const i of migrateSoil)initSoilLife(fieldCells[i],hydro);hydro.initCarbon(carbon,cells,raw.version);if(raw.version<5)carbon.captureInitial();for(const i of migrateNutrients){const [c,n]=initNutrient(fieldCells[i],treeSpecs,roofAt,trailZ);carbon.input(c);nInput+=n;}
  hydro.initChemistry(raw.version);for(const i of forestMigrate){const c=fieldCells[i];initForestCell(c,clamp(1-Math.min(...treeSpecs.map(t=>dist(c.p,t)))/3,0,1));}hydro.migratePores();if(raw.version<3){/* No independent thermal state existed: establish baseline only after legacy water/soil reconstruction. */landHeat.reset(true);}hydro.rebaseMoistEnergy(airHeat.stats().exchange.cloudPhase+fieldCells.reduce((s,c)=>s+(c.airPhaseHeat||0),0));if(physics){physics.restoreState(raw.physics,worldItems,buildingState);if(fromCompact)physics.expandTerrain(committedMesh(),terrainRevision);physics.updateSnags({treeLifecycle,treeBiomass:treeCarbon,height:surfaceHeight});}
  cached=null;cachedRevision=-1;renderCached=null;renderCachedRevision=-1;
}
climateAt(0);updatePhysics();
if(checkpoint&&expandCompact){
 if(ACTIVE_LAYOUT.id!=="expanded")throw Error("Classic migration is only supported by the original expanded world");
 const compactPlans=residentLayout({...residentConfig,outline:COMPACT_OUTLINE,onIsland:p=>polygonContains(COMPACT_OUTLINE,p)}).plans;
 const migrated=expandCompactCheckpoint(checkpoint,saveState(),{oldResidents:compactPlans,newResidents:islandResidents.plans});restoreState(migrated,true);
 const v=snapshot();if(!v.core.audit.ok)throw Error("Expansion conservation audit: "+v.core.audit.currentFailed.join(","));
}else if(checkpoint)restoreState(checkpoint);
return Object.freeze({advance,configure,intervene,snapshot,renderSnapshot:()=>snapshot(true),saveState,resetClock(){kernel.resetClock();accumulator=0;},dispose(){physics?.dispose();}});
}
