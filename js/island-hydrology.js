import {createSoilChemistry} from "./island-chemistry.js?v=0.1.11.1";
import {ENV,vaporCapacityRatio,radiationBudget,pondTurbulentFlux,pondVaporExchange,evaporationLimit,infiltrationCapacity,criticalShear} from "./island-environment.js?v=0.1.11.1";
import {WORLD,TRANSPORT_DT,createWaterBoundary,CALENDAR_RATE,VELOCITY_TO_MS,SOIL_PROFILE,rootWaterVolume,aquiferWaterVolume} from "./island-core.js?v=0.1.11.1";
import {createCloudCycle,RAIN_DEPTH_PER_ACTIVE_SECOND,SNOW_DEPTH_PER_ACTIVE_SECOND} from "./island-cloud-cycle.js?v=0.1.11.1";
import {createPondBiogeochemistry,LAND_C,initLandCarbon,landCarbon,landOrganicN,landWater,addLandWater,scaleLoad,carbonLoad,organicNitrogenLoad,soilCarbonTransform} from "./island-aquatic-carbon.js?v=0.1.11.1";
import {WALL_CAP} from "./island-materials.js?v=0.1.11.1";
// Conservative finite-cell water and dissolved-nutrient bookkeeping.
// Model time is accelerated; water volumes are m³, nutrient masses kg.
import {initAquatic,aquaticN,advanceAquatic} from "./island-systems.js?v=0.1.11.1";
import {surfaceFluxPlan,hydraulicSubsteps,FUSION,VAPORIZATION,WATER_CP,ICE_CP,soilLiquid,unfrozenFraction,surfaceCapacity,changeLandWater} from "./island-transport.js?v=0.1.11.1";
import {soilNutrientProfile} from "./island-soil-nutrients.js?v=0.1.11.1";
import {springWaterProfile,rootCoverFraction,evapotranspirationPartition,landEvaporationEnvelope} from "./island-soil-water.js?v=0.1.11.1";
import {createGroundwater,createVaporField,createPondColumn} from "./island-water-cycle.js?v=0.1.11.1";
export function createHydrology(cells,{terrain,pondFactor,localEnv,buildings=[],roofAt=()=>-1,roofDrain=()=>null,erodibility=()=>1,itemWater=()=>0,refugeWater=()=>0,refugeRoofAt=()=>false,refugeIntercept=()=>{},initialSoilProfile=null,soilProfileForCell=null,rootCanopy=()=>0}){
  const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),area=WORLD.fieldArea,soilCap=rootWaterVolume(area),wilting=rootWaterVolume(area,SOIL_PROFILE.wiltingPoint),residual=rootWaterVolume(area,SOIL_PROFILE.residualWater),fieldCapacity=rootWaterVolume(area,SOIL_PROFILE.fieldCapacity),surfaceCap=area*.050,snowCap=area*.085,Ncap=.035;
  const airCap=5.0,duckCap=.00075;
  let vapor=2.8,pondLiquid=terrain.capacity*.76,pondIce=0,pondN=.008,duckWater=duckCap*.82,externalIn=0,externalOut=0,rainTotal=0,evapTotal=0,runoffTotal=0,infiltrationTotal=0,nExport=0,lastRain=0,lastRunoff=0,lastEvap=0,pondSilt=0,pondSuspended=0,sedimentExport=0,sedimentIn=0;
  const waterBoundary=createWaterBoundary();
  const pondInKeys=["precipitation","runoff","roof","baseflow","dew","otherIn"],pondOutKeys=["evaporation","seepage","overflow","drinking","otherOut"],pondKeys=[...pondInKeys,...pondOutKeys];
  const blankPondBudget=()=>({initial:pondLiquid+pondIce,areaDays:0,...Object.fromEntries(pondKeys.map(k=>[k,0]))});
  let pondBudget=blankPondBudget();
  function pondBudgetStats(){const input=pondInKeys.reduce((s,k)=>s+pondBudget[k],0),output=pondOutKeys.reduce((s,k)=>s+pondBudget[k],0),stock=pondLiquid+pondIce;return {...pondBudget,input,output,stock,error:stock-pondBudget.initial-input+output,evaporationMmDay:pondBudget.areaDays>0?pondBudget.evaporation*WORLD.volumeM3*1000/pondBudget.areaDays:0,seepageMmDay:pondBudget.areaDays>0?pondBudget.seepage*WORLD.volumeM3*1000/pondBudget.areaDays:0};}
  let moistEnergyBase={vapor,net:0,cloud:0,air:0},itemVaporUptake=0;
  let plantTranspired=0,duckWaterRequested=0,duckWaterVapor=0,duckWaterExcreted=0;
  const pondEnergyKeys=["radiation","sensible","liquid","phase","unresolved","evaporation","condensation"];let pondEnergy=Object.fromEntries(pondEnergyKeys.map(k=>[k,0]));
  let aquatic=initAquatic(pondN);pondN-=aquaticN(aquatic);const bio=createPondBiogeochemistry();let carbonCycle=null;
  let cachedPondVolume=-1,cachedPondLevel=0;const pondCapacity=()=>Math.max(terrain.capacity*.70,terrain.capacity-pondSilt),pondSurface=()=>{const v=pondLiquid+pondIce+pondSilt;if(v!==cachedPondVolume){cachedPondVolume=v;cachedPondLevel=terrain.pondLevel(v);}return cachedPondLevel;};
  // Capture the genuine pre-profile initial geometry for old saves. New
  // seasonal root/aquifer water becomes part of the initial inventory before
  // the thermal, chemistry and global water budgets are established.
  const legacySoilInitial=cells.reduce((sum,c)=>sum+area*.15*c.moisture,0),profiles=new Map(),dryMasses=new Map(),springGround=new Map(),initialPondLevel=pondSurface();
  for(const c of cells){c.baseHeight=c.height=terrain.height(c.p);c.relief=0;c.meshRelief=0;c.sediment=0;c.erodible=erodibility(c.p);c.pondCell=pondFactor(c.p)<1.04;
    const profile=initialSoilProfile&&!c.pondCell?initialSoilProfile(c.p):null;if(profile){profiles.set(c,profile);const wet=springWaterProfile(c,{profile,edgeDistance:terrain.edgeDistance(c.p),pondLevel:initialPondLevel});c.moisture=wet.moisture;springGround.set(c,wet.groundFraction);}
    c.soilV=soilCap*c.moisture;c.surfaceV=surfaceCap*c.water;c.snowV=snowCap*c.snow;c.iceV=surfaceCap*c.ice;const nutrientProfile=profile?soilNutrientProfile(c,profile):null,staticProfile=!profile&&soilProfileForCell&&!c.pondCell?soilProfileForCell(c.p):null;
    const dryMass=nutrientProfile?.dryMass??(staticProfile?soilNutrientProfile(c,staticProfile).dryMass:WORLD.fieldArea*WORLD.lengthMeters**2*SOIL_PROFILE.rootDepthM*1350/WORLD.massKg);
    dryMasses.set(c,dryMass);
    c.nMass=nutrientProfile?.mineralN??Ncap*c.nutrient;c.erosion=0;c.runoff=0;c.infiltrationDepthM=0;c.infiltrationRateMmHr=0;c.transpirationBudget=0;c.flowVelocity=0;c.shearStressPa=0;c.criticalShearPa=criticalShear(c);}
  const groundwater=createGroundwater(cells,{area,soilCap,edgeDistance:p=>terrain.edgeDistance(p),pondBedArea:terrain.pondArea,pondFloor:terrain.pondFloor,initialGroundwater:springGround.size?c=>springGround.get(c)??0:null}),air=createVaporField(cells,airCap,vapor),column=createPondColumn(pondLiquid,aquatic.waterTemp,aquatic.oxygen);
  const clouds=createCloudCycle(cells,airCap);
  const pondCells=cells.filter(c=>c.pondCell),pondAir=pondCells[0]||cells[0],chem=createSoilChemistry(cells,bio,profiles.size===cells.length-pondCells.length&&profiles.size>0?p=>profiles.get(localEnv(p)):null);let restoredChemistry=null;
  function initChemistry(){if(restoredChemistry!==null){if(!bio.phosphorusEnabled())throw Error("Missing pond phosphorus state");chem.restore(restoredChemistry);restoredChemistry=null;}else{bio.enablePhosphorus(aquatic,pondLiquid);chem.initialize();}}
  const pondAdd=(q,temp=0,o=8,load={},layer="top",kind=null,source=null)=>{if(q>0){
    pondBudget[source??(kind==="runoff"?"runoff":kind==="baseflow"?"baseflow":"otherIn")]+=q;
    // Supercooled inflow releases just enough fusion heat to enter at 0 C.
    const freeze=Math.min(q,Math.max(0,-temp)*WATER_CP*q/FUSION),liquid=q-freeze;
    bio.waterIn(liquid,pondLiquid,load,layer,kind);column.add(liquid,Math.max(0,temp),o,layer);pondLiquid+=liquid;pondIce+=freeze;
  }};
  const pondRemove=(q,mode="solvent",layer="top",heatOut=null,source=null)=>{const load=bio.waterOut(q,pondLiquid,mode,layer);if(q>0){if(mode!=="freeze")pondBudget[source??(mode==="seepage"?"seepage":mode==="overflow"?"overflow":mode==="drink"?"drinking":"otherOut")]+=q;const heat=column.remove(q,layer);if(heatOut)heatOut(heat);pondLiquid=Math.max(0,pondLiquid-q);}return load;};
  function exportCarbon(load){if(!load)return;chem.exportP(load);if(!carbonCycle)return;carbonCycle.output(carbonLoad(load));nExport+=organicNitrogenLoad(load);}
  function initCarbon(cycle,raw=null,version=9){carbonCycle=cycle;for(let i=0;i<cells.length;i++){if(!raw||!Object.hasOwn(raw[i],"soilDOC")){if(raw&&version>=9)throw Error("Missing land aqueous carbon");initLandCarbon(cells[i]);}else if(LAND_C.some(k=>!Number.isFinite(raw[i][k])||raw[i][k]<0))throw Error("Invalid land aqueous carbon");}bio.seed(aquatic,pondLiquid,cycle,cells,q=>{const n=Math.min(q,pondN);pondN-=n;return n;});}
  function carbonTotal(){return bio.total(aquatic)+cells.reduce((s,c)=>s+landCarbon(c),0);}
  function depositOrganic(p,q,n=0){if(pondFactor(p)<1.04&&bio.initialized())bio.depositOrganic(q,n);else {carbonCycle.deposit(localEnv(p),q);if(n)depositN(p,n);}}
  const waterTotal=()=>vapor+pondLiquid+pondIce+duckWater+itemWater()+refugeWater()+buildings.reduce((sum,b)=>sum+b.roofWater+b.roofSnow+b.wallWater,0)+cells.reduce((sum,c)=>sum+c.soilV+c.surfaceV+c.snowV+c.iceV+c.groundV+c.cloudWater,0);
  const freshInitial=waterTotal(),legacyInitial=freshInitial+legacySoilInitial-cells.reduce((sum,c)=>sum+c.soilV+c.groundV,0);let initial=freshInitial,legacyGeometry=false;
  const nTotal=()=>pondN+aquaticN(aquatic)+bio.organicN()+cells.reduce((sum,c)=>sum+c.nMass+c.groundN+landOrganicN(c),0);
  let initialN=nTotal();
  function waterIn(q,route){externalIn+=q;waterBoundary.add(route,"in",q);}
  function waterOut(q,route){externalOut+=q;waterBoundary.add(route,"out",q);}
  function airAdd(q,c){q=Math.max(0,q);const a=Math.min(q,Math.max(0,airCap-vapor));air.add(a,c);vapor+=a;waterOut(q-a,"evapOverflow");}

  function evap(q,c=pondAir){if(!q)return;airAdd(q,c);evapTotal+=q;lastEvap+=q;}
  function exportWater(q,route="surfaceRunoff"){waterOut(q,route);runoffTotal+=q;lastRunoff+=q;}
  function overflow(){const total=pondLiquid+pondIce;if(total>pondCapacity()){const q=Math.min(pondLiquid,total-pondCapacity());if(q>0){const n=Math.min(pondN,pondN*q/Math.max(pondLiquid,1e-12)*.65);pondN-=n;nExport+=n;const sediment=Math.min(pondSuspended,pondSuspended*q/Math.max(pondLiquid,1e-12));pondSuspended-=sediment;sedimentExport+=sediment;exportCarbon(pondRemove(q,"overflow"));exportWater(q,"pondOverflow");}const frozen=Math.max(0,pondLiquid+pondIce-pondCapacity());if(frozen){exportCarbon(bio.iceExport(frozen,pondIce));pondIce-=frozen;pondBudget.overflow+=frozen;exportWater(frozen,"pondOverflow");}}}
  function normalize(c){c.moisture=C(soilLiquid(c)/soilCap,0,1);c.soilSaturation=C(c.soilV/soilCap,0,1);c.plantAvailableWater=C((soilLiquid(c)-wilting)/(rootWaterVolume(area,SOIL_PROFILE.fieldCapacity)-wilting),0,1);c.water=C(c.surfaceV/surfaceCap,0,1);c.snow=C(c.snowV/snowCap,0,1);c.ice=C(c.iceV/surfaceCap,0,1);c.nutrient=nutrientIndex(c);c.surfaceDepth=c.surfaceV/area;}
  function flowStep(dt){
    const plan=surfaceFluxPlan(cells,{dt,area,pondLevel:pondSurface(),edgeDistance:p=>terrain.edgeDistance(p)}),credits=[];
    for(const {src,targets,total:q} of plan){
      const before=src.surfaceV,load=landWater(src,"surface",q,before,true);
      const n=Math.min(src.nMass,src.nMass*q/Math.max(soilCap*.2,src.soilV+before)*.18,q*.008);
      const donorTemp=src.surfaceTemp;changeLandWater(src,"surfaceV",-q);src.nMass-=n;src.runoff+=q;src.erosion=C(src.erosion+q*1.8*(.3+src.compaction));
      const shear=targets.reduce((s,e)=>s+e.shearPa*e.q,0)/Math.max(q,1e-12),velocity=targets.reduce((s,e)=>s+e.velocity*e.q,0)/Math.max(q,1e-12),threshold=criticalShear(src),excess=C((shear-threshold)/(threshold+6));src.shearStressPa=Math.max(src.shearStressPa||0,shear);src.flowVelocity=Math.max(src.flowVelocity||0,velocity);src.criticalShearPa=threshold;
      const eroded=Math.min(q*.075*(.38+src.compaction)*src.erodible*excess*(1-.45*C((src.grassRoot||0)/.008)-.25*C((src.mossC||0)/.004)),Math.max(0,(src.relief+.12)*area));
      src.relief-=eroded/area;src.height=src.baseHeight+src.relief;src.sediment+=eroded;
      const moving=Math.min(src.sediment,eroded+src.sediment*q/Math.max(q,before)*(.25+.75*excess));src.sediment-=moving;const pLoad=chem.wash(src,q,moving);load.dip=(load.dip||0)+pLoad.dip;load.pop=(load.pop||0)+pLoad.pop;
      if(carbonCycle&&!src.pondCell){const doc=Math.min(src.soilCarbon,q*.004),poc=Math.min(src.soilCarbon-doc,moving*.60);src.soilCarbon-=doc+poc;load.doc+=doc;load.poc+=poc;}
      for(const {dst,q:volume} of targets){if(volume>(src.flowRate||0)){src.flowRate=volume;src.flowTo=dst?dst.p.slice():null;}credits.push({dst,volume,n:n*volume/q,sediment:moving*volume/q,temp:donorTemp,load:scaleLoad(load,volume/q)});}
    }
    for(const {dst,volume,n,sediment,temp,load} of credits){if(!dst){nExport+=n;sedimentExport+=sediment;exportWater(volume);exportCarbon(load);}else if(dst.pondCell){pondAdd(volume,temp,8,load,"top","runoff");pondN+=n;pondSuspended+=sediment;}else{changeLandWater(dst,"surfaceV",volume,temp);dst.nMass+=n;dst.sediment+=sediment;addLandWater(dst,"surface",load);}}
  }
  function view(){
    const total=pondLiquid+pondIce,level=pondSurface();
    return {pondVolume:total,pondLiquid,pondIce,pondLevel:level,pondExtent:terrain.pondExtent(level),pondFill:C(total/pondCapacity(),0,1),iceCover:total>.001?C(pondIce/total,0,1):0,humidity:C(vapor/airCap,0,1),hydration:C(duckWater/duckCap,0,1),pondN,pondCapacity:pondCapacity(),waterQuality:{...aquatic,...column.stats(),carbon:bio.stats(aquatic,pondLiquid,aquatic.waterTemp),oxygen:aquatic.oxygen,fishBiomassN:aquatic.fish,fishCount:Math.min(12,Math.max(0,aquatic.fish>.00002?Math.max(1,Math.round(aquatic.fish/.00008)):0)),sediment:pondSilt,turbidity:aquatic.turbidity}};
  }
  function step(dt,{airTemperature,daylight,solar,weather,mulchAt,regional,season,time,local,manual}){
    lastRain=lastRunoff=lastEvap=0;
    const humidity=C(vapor/airCap,0,1),stepPondLevel=pondSurface(),stepPondWater=pondLiquid+pondIce;
    const cloudFlux=clouds.step(dt,{weather,regional,daylight,season,time,local,manual});vapor+=cloudFlux.vaporDelta;waterIn(cloudFlux.input,"localMoisture");waterOut(cloudFlux.output,"cloudOutflow");
    for(const c of cells){
      const oldShear=c.shearStressPa||0;c.runoff=0;c.flowRate=0;c.flowTo=null;c.flowVelocity=0;c.shearStressPa=0;c.criticalShearPa=criticalShear(c);const groundTemp=c.pondCell?c.temp:c.surfaceTemp,warm=Math.max(0,groundTemp),cold=Math.max(0,-groundTemp),mulch=mulchAt(c.p);
      const rain=dt*area*c.cloudRain*RAIN_DEPTH_PER_ACTIVE_SECOND,snow=dt*area*c.cloudSnow*SNOW_DEPTH_PER_ACTIVE_SECOND;rainTotal+=rain+snow;lastRain+=rain+snow;c.rain=c.cloudRain*(1-c.shelter*.66);c.snowRate=c.cloudSnow*(1-c.shelter*.42);
      const roof=roofAt(c.p);if(roof>=0&&buildings[roof]){const b=buildings[roof];b.roofWater+=rain;b.roofSnow+=snow;}
      else if(refugeRoofAt(c.p))refugeIntercept(rain,snow);
      else if(c.pondCell){pondAdd(rain,Math.max(0,c.airTemp),8,{},"top",null,"precipitation");pondIce+=snow;pondBudget.precipitation+=snow;}
      else{changeLandWater(c,"surfaceV",rain,Math.max(0,c.airTemp));changeLandWater(c,"snowV",snow,Math.min(0,c.airTemp));}
      // Land ice/snow phase is solved once in the surface heat budget after
      // this step. Legacy subgrid pond-bed stores retain their old proxy.
      const melt=c.pondCell?Math.min(c.snowV,dt*area*(warm*.00019+c.sun*.00042+c.rain*.00035)):0;c.snowV-=melt;c.surfaceV+=melt;
      const freeze=c.pondCell?Math.min(c.surfaceV,dt*area*cold*.00022):0,thaw=c.pondCell?Math.min(c.iceV,dt*area*(warm*.00032+c.sun*.0003)):0;c.surfaceV+=thaw-freeze;c.iceV+=freeze-thaw;
      c.infiltrationRateMmHr=0;
      const demand=dt*area*(.00008+warm*.000014+c.sun*.00032)*(.55+c.wind*.95)*(1-(c.airHumidity??humidity)*.55)*(1-c.rain*.70),potential=evaporationLimit({airTemp:c.airTemp,surfaceTemp:c.pondCell?groundTemp:c.surfaceTemp,humidity:c.airHumidity??humidity,wind:Math.hypot(c.windX,c.windZ)*VELOCITY_TO_MS,netRadiation:c.netRadiationWm2||0},area,dt);
      // Living canopy reserves its share of the same finite weather/energy
      // envelope before soil evaporation. No second ET energy source; all
      // photosynthetic roots still request actual finite liquid water.
      // Synchronous stage from the beginning of the forcing interval. When
      // inundated, pond water/ice is the actual exposed interface and its
      // separate solver owns water-air exchange. Do not discard underlying
      // proxy soil/surface stocks; the dry bed can evaporate once uncovered.
      const envelope=landEvaporationEnvelope(potential.volume,c,stepPondLevel,stepPondWater);
      const partition=evapotranspirationPartition(envelope,c.pondCell?0:rootCoverFraction(c,rootCanopy(c.p,c))),e=Math.min(demand,partition.soilBudget);
      const a=Math.min(c.surfaceV,e);changeLandWater(c,"surfaceV",-a);const b=Math.min(Math.max(0,soilLiquid(c)-residual),Math.max(0,e-a)*C((soilLiquid(c)-residual)/(fieldCapacity-residual))**2*(mulch?.42:1)*(1-.25*C((c.mossC||0)/.004))*(c.surfaceV>.002?.25:1));changeLandWater(c,"soilV",-b);evap(a+b,c);if(!c.pondCell)c.latentPending-=VAPORIZATION*(a+b);
      // Unspent canopy energy is not converted into fictitious water. It remains
      // available to the heat budget. Root uptake itself still debits latent heat.
      c.transpirationBudget=c.pondCell?0:Math.min(partition.rootBudget,Math.max(0,soilLiquid(c)-wilting));
      c.compaction=C(c.compaction-dt*(.006+c.moisture*.012+thaw*.8),0,1);c.erosion=C(c.erosion-dt*.0006,0,1);c.rootOxygen=C(c.rootOxygen+dt*.45*(C(1-.67*c.water-.35*(c.soilV/soilCap)-.30*c.compaction)-c.rootOxygen),.01,1);
      if(!c.pondCell&&c.erodible>0){const settled=Math.min(c.sediment,Math.max(0,(.12-c.relief)*area),c.sediment*dt*(.24+.9*(1-c.water))*Math.exp(-oldShear/(c.criticalShearPa+5))*c.erodible);c.sediment-=settled;c.relief+=settled/area;c.height=c.baseHeight+c.relief;}
    }
    if(carbonCycle)for(const c of cells){nExport+=chem.step(c,dt);soilCarbonTransform(c,dt,carbonCycle);}
    // Roof reservoirs intercept precipitation exactly once. Melt, runoff and
    // evaporation return to the same water ledger, instead of duplicating rain.
    for(let i=0;i<buildings.length;i++){
      const b=buildings[i],outlet=roofDrain(i),melt=Math.min(b.roofSnow,dt*(Math.max(0,b.wallTemp)*.00036+daylight*.0006));b.roofSnow-=melt;b.roofWater+=melt;
      const q=Math.min(b.roofWater,dt*(.018*b.roofWater+Math.max(0,b.roofWater-.006)*1.8));b.roofWater-=q;
      const soak=Math.min(q*(.10+.12*b.structure.crack),Math.max(0,WALL_CAP-b.wallWater));b.wallWater+=soak;
      const capillary=outlet&&!outlet.pondCell?Math.min(soilLiquid(outlet),Math.max(0,WALL_CAP-b.wallWater),dt*.00019*Math.max(0,(outlet.soilV/soilCap)-.48)*(1+b.structure.crack)):0;
      if(capillary>0){const t=outlet.soilTemp;changeLandWater(outlet,"soilV",-capillary);b.wallWater+=capillary;b.wallTemp=(1.8e6*b.wallTemp+WATER_CP*capillary*t)/(1.8e6+WATER_CP*capillary);}
      // Ice is a subset of pore water. Latent heat limits phase change before
      // the wall temperature can cross freezing, and only liquid drains.
      const heatCapacity=1.8e6,freeze=Math.min(Math.max(0,b.wallWater-b.wallIce),dt*b.wallWater*.10*Math.max(0,-b.wallTemp),Math.max(0,-b.wallTemp)*heatCapacity/FUSION),thaw=Math.min(b.wallIce,dt*b.wallWater*.14*Math.max(0,b.wallTemp),Math.max(0,b.wallTemp)*heatCapacity/FUSION);
      b.wallIce+=freeze-thaw;b.wallTemp+=(freeze-thaw)*FUSION/heatCapacity;
      const drain=Math.min(Math.max(0,b.wallWater-b.wallIce),dt*.055*Math.max(0,b.wallWater-b.wallIce-WALL_CAP*.24));b.wallWater-=drain;
      const runoff=q-soak+drain;b.roofFlow=runoff/Math.max(dt,1e-9);if(outlet){if(outlet.pondCell)pondAdd(runoff,b.wallTemp,8,{},"top",null,"roof");else changeLandWater(outlet,"surfaceV",runoff,b.wallTemp);}else exportWater(runoff,"roofOutflow");
      const roofAir=outlet||pondAir,dewPoint=roofAir.dewPointC??roofAir.airTemp,evapBudget=()=>Math.max(0,b.wallTemp-Math.max(-35,dewPoint))*heatCapacity/VAPORIZATION;
      const e=Math.min(b.roofWater,evapBudget(),dt*(.00012+Math.max(0,b.wallTemp)*.000015+daylight*.00026)*(1-humidity*.50));b.roofWater-=e;b.wallTemp-=e*VAPORIZATION/heatCapacity;evap(e,roofAir);
      const wallEvap=Math.min(Math.max(0,b.wallWater-b.wallIce),evapBudget(),dt*(.00005+Math.max(0,b.wallTemp)*.000006+daylight*.00008)*C(b.wallWater/WALL_CAP)*(1-humidity*.55));b.wallWater-=wallEvap;b.wallTemp-=wallEvap*VAPORIZATION/heatCapacity;b.wallIce=Math.max(0,Math.min(b.wallIce,b.wallWater));evap(wallEvap,outlet||pondAir);
    }
    // Pairwise flux: each transfer is debited exactly once and credited exactly once.
    for(const c of cells)for(const n of c.neighbors){
      if(n.i<c.i||n.i===c.i&&n.j<c.j)continue;
      const delta=soilLiquid(c)-soilLiquid(n);if(Math.abs(delta)<1e-10)continue;
      const a=delta>0?c:n,b=delta>0?n:c,q=Math.min(Math.abs(delta)*dt*.052*unfrozenFraction(a)**3,soilLiquid(a),soilCap-b.soilV);if(q>0){addLandWater(b,"soil",landWater(a,"soil",q,soilLiquid(a)));const t=a.soilTemp;changeLandWater(a,"soilV",-q);changeLandWater(b,"soilV",q,t);}
    }
    pondBudget.areaDays+=terrain.pondArea(pondSurface())*WORLD.lengthMeters**2*dt/WORLD.activeSecondsPerDay;
    groundwater.step(dt,{pondLevel:pondSurface(),pondIn:(q,n,t,load)=>{pondAdd(q,t,5,load,"deep","baseflow");pondN+=n;},pondOut:req=>{const q=Math.min(req,pondLiquid),n=Math.min(pondN,pondN*q/Math.max(pondLiquid,1e-12)*.80);pondN-=n;let temp=0;const load=pondRemove(q,"seepage","deep",h=>{temp=h/(WATER_CP*q);});return {q,n,load,temp};},exportOut:(q,n,load)=>{exportWater(q,"groundwater");nExport+=n;exportCarbon(load);}});
    // Infiltration and surface routing share the calendar-scaled transport
    // interval. Incoming runoff is available to infiltrate in the next
    // substep instead of bypassing an entire forcing interval.
    const substeps=hydraulicSubsteps(cells,{dt,area,pondLevel:pondSurface(),edgeDistance:p=>terrain.edgeDistance(p)}),subDt=dt/substeps;
    for(let i=0;i<substeps;i++){
      for(const c of cells){
        if(c.pondCell||c.surfaceV<=1e-12||c.soilV>=soilCap)continue;
        const potentialIn=infiltrationCapacity(c,area,subDt,c.infiltrationDepthM||0,mulchAt(c.p));
        const infiltration=Math.max(0,Math.min(c.surfaceV,soilCap-c.soilV,potentialIn.volume));
        if(infiltration>0){
          c.infiltrationRateMmHr+=infiltration/area*WORLD.lengthMeters*3.6e6/(dt*CALENDAR_RATE);
          c.infiltrationDepthM=C((c.infiltrationDepthM||0)+infiltration/area*WORLD.lengthMeters,0,3);
          addLandWater(c,"soil",landWater(c,"surface",infiltration,c.surfaceV));
          const t=c.surfaceTemp;changeLandWater(c,"surfaceV",-infiltration);changeLandWater(c,"soilV",infiltration,t);infiltrationTotal+=infiltration;
        }
      }
      flowStep(subDt);
    }
    for(const c of cells)if(c.surfaceV<.00001)c.infiltrationDepthM*=Math.exp(-dt*.07);
    // Pond liquid/ice and vapor use the same volume ledger.
    const total=pondLiquid+pondIce,level=pondSurface(),pondArea=terrain.pondArea(level);
    // A shared air/pond sensible transfer and energy-limited phase transitions.
    const iceFraction=pondIce/Math.max(1e-9,total),surfaceTemp=column.stats().surfaceTemp,receivers=pondCells.length?pondCells:[pondAir],mean=k=>receivers.reduce((s,c)=>s+(c[k]||0),0)/receivers.length,localAir=mean("airTemp"),cloudMean=mean("airCloud"),rh=mean("airHumidity"),wind=receivers.reduce((s,c)=>s+Math.hypot(c.windX||0,c.windZ||0)*VELOCITY_TO_MS,0)/receivers.length,pressurePa=(regional?.pressure??1013.25)*100;
    const skin=surfaceTemp*(1-iceFraction)+Math.min(0,localAir*.65)*iceFraction,pondExchange={airTemp:localAir,surfaceTemp:skin,humidity:rh,wind,pressurePa};
    const rad=radiationBudget(solar||{cosZenith:daylight,vector:[0,daylight,0]},{cloud:cloudMean,albedo:.08+.52*iceFraction,airTemp:localAir,surfaceTemp:skin,humidity:rh});const factor=pondArea*WORLD.lengthMeters**2*CALENDAR_RATE/WORLD.thermalJ*dt,radJ=rad.net*factor,sensJ=pondTurbulentFlux(pondExchange).sensibleWm2*factor,qNet=radJ+sensJ;
    pondEnergy.radiation+=radJ;pondEnergy.sensible+=sensJ;for(const c of receivers)c.pondSensiblePending=(c.pondSensiblePending||0)-sensJ/receivers.length;
    function applyPondHeat(energy){let remaining=energy,phase=0,liquid=0;
    if(remaining<0){
      // Never freeze more than the cooled surface layer; entrained deep water
      // must give up its own sensible heat before it can freeze.
      for(let pass=0;pass<32&&remaining< -1e-8&&pondLiquid>1e-12;pass++){
        const need=-remaining,unused=column.coolSurface(need);liquid-=need-unused;remaining=-unused;
        const freeze=Math.min(column.surfaceVolume(),pondLiquid,-remaining/FUSION);
        if(freeze<=1e-15)break;
        pondRemove(freeze,"freeze");pondIce+=freeze;const j=-freeze*FUSION;phase+=j;remaining-=j;
      }
    }
    else{const thaw=Math.min(pondIce,remaining/FUSION);if(thaw>0){const load=bio.thaw(thaw,pondIce);bio.meltIn(thaw,pondLiquid,load);column.add(thaw,0,0);pondLiquid+=thaw;pondIce-=thaw;phase=thaw*FUSION;remaining-=phase;}const unused=column.warmSurface(remaining);liquid=remaining-unused;remaining=unused;}
    pondEnergy.liquid+=liquid;pondEnergy.phase+=phase;pondEnergy.unresolved+=remaining;}
    applyPondHeat(qNet);
    const liquidTemp=column.stats().surfaceTemp,openFraction=pondLiquid/Math.max(1e-12,pondLiquid+pondIce),potential=pondVaporExchange(pondTurbulentFlux({...pondExchange,surfaceTemp:liquidTemp}),pondArea*openFraction,dt,{surfaceTemp:liquidTemp,capacity:WATER_CP*column.surfaceVolume()});
    const demand=Math.min(pondLiquid,Math.max(0,potential),column.availableSurfaceHeat()/VAPORIZATION),latent=demand*VAPORIZATION,accepted=latent-column.coolSurface(latent),pondEvap=accepted/VAPORIZATION;
    pondEnergy.evaporation+=accepted;pondEnergy.liquid-=accepted;pondRemove(pondEvap,"solvent","top",null,"evaporation");for(const c of receivers)evap(pondEvap/receivers.length,c);
    // Exchange with the surrounding atmosphere replenishes vapor during storms and exports excess in dry weather.
    const target=airCap*C((.35+.49*Math.max(weather.rain||0,weather.snow||0)+.30*(weather.fog||0)+.42*(weather.cloud||0)+(!manual?.15*((regional?.moisture??.5)-.5):0))*vaporCapacityRatio(airTemperature),.18,.97),exchange=dt*(.18+.22*(weather.wind||0))*(target-vapor);if(exchange>0){airAdd(exchange);waterIn(exchange,"regionalVapor");}else{const q=Math.min(vapor,-exchange);air.take(q,vapor);vapor-=q;waterOut(q,"regionalVapor");}const settled=Math.min(pondSuspended,pondSuspended*dt*.22);pondSuspended-=settled;pondSilt+=settled;if(pondSilt>terrain.capacity*.30){const loss=pondSilt-terrain.capacity*.30;exportCarbon(bio.sedimentExport(loss/pondSilt));sedimentExport+=loss;pondSilt=terrain.capacity*.30;}
    air.step(dt,(c,q,frozen)=>{vapor=Math.max(0,vapor-q);if(c.pondCell){if(frozen){pondIce+=q;pondBudget.dew+=q;}else pondAdd(q,column.stats().surfaceTemp,8,{},"top",null,"dew");const j=(VAPORIZATION+(frozen?FUSION:0))*q;pondEnergy.condensation+=j;applyPondHeat(j);}else{const roof=roofAt(c.p);if(roof>=0&&buildings[roof]){if(frozen)buildings[roof].roofSnow+=q;else buildings[roof].roofWater+=q;buildings[roof].wallTemp+=(VAPORIZATION+(frozen?FUSION:0))*q/1.8e6;}else if(refugeRoofAt(c.p))refugeIntercept(frozen?0:q,frozen?q:0);else{changeLandWater(c,frozen?"snowV":"surfaceV",q,c.surfaceTemp);c.latentPending+=(VAPORIZATION+(frozen?FUSION:0))*q;}}},c=>{
      if(c.pondCell&&pondLiquid+pondIce>1e-12)return {deposits:humidity=>{
        const water=pondLiquid+pondIce,frozenFraction=pondIce/water,cellArea=terrain.pondArea(pondSurface())/receivers.length,liquidTemp=column.stats().surfaceTemp,iceTemp=Math.min(0,c.airTemp*.65),conditions={airTemp:c.airTemp,humidity,wind:Math.hypot(c.windX||0,c.windZ||0)*VELOCITY_TO_MS,pressurePa};
        return [{temperature:liquidTemp,frozen:false,fraction:1-frozenFraction,capacity:WATER_CP*column.surfaceVolume()},{temperature:iceTemp,frozen:true,fraction:frozenFraction,capacity:Infinity}].map(({temperature,frozen,fraction,capacity})=>({frozen,volume:Math.max(0,-pondVaporExchange(pondTurbulentFlux({...conditions,surfaceTemp:temperature,frozen}),cellArea*fraction,dt,{surfaceTemp:temperature,capacity,latent:VAPORIZATION+(frozen?FUSION:0)}))}));
      }};
      if(c.pondCell)return {temperature:c.surfaceTemp,capacity:surfaceCapacity(c)}; // exposed dry basin
      const roof=roofAt(c.p);if(roof>=0&&buildings[roof])return {temperature:buildings[roof].wallTemp,capacity:1.8e6};
      if(refugeRoofAt(c.p))return {temperature:c.airTemp,capacity:18000};
      return {temperature:c.surfaceTemp,capacity:surfaceCapacity(c)};
    });
    overflow();const ice=pondIce/Math.max(1e-9,pondLiquid+pondIce),light=daylight*(1-cells.reduce((s,c)=>s+c.airCloud,0)/cells.length*.6),bed=pondCells.length?pondCells.reduce((s,c)=>s+c.soilTemp,0)/pondCells.length:airTemperature;column.heat(dt,{airTemp:airTemperature,light,wind:weather.wind,ice,bedTemp:bed,surfaceHandled:true});if(bio.initialized())bio.step(aquatic,dt,{volume:pondLiquid,airTemp:airTemperature,light,wind:weather.wind,iceCover:ice,silt:pondSuspended,column,takeN:q=>{const u=Math.min(pondN,q);pondN-=u;return u;},releaseN:q=>{pondN+=q;},carbon:carbonCycle});else advanceAquatic(aquatic,dt,{liquid:pondLiquid,airTemp:airTemperature,light,wind:weather.wind,ice,silt:pondSuspended,nutrient:pondN,column,take:q=>{const u=Math.min(pondN,q);pondN-=u;return u;},release:q=>{pondN+=q;}});for(const c of cells)normalize(c);
  }
  function depositN(p,q,external=false){q=Math.max(0,q);if(pondFactor(p)<1.04)pondN+=q;else{const c=localEnv(p);c.nMass+=q;if(!external)chem.turnover(c,q);normalize(c);}return q;}
  function absorbItem(p,q){q=Math.max(0,q);const c=localEnv(p);let n=0;if(c?.pondCell){n=Math.min(pondLiquid,q);pondRemove(n);}else if(c){const a=Math.min(c.surfaceV,q);changeLandWater(c,"surfaceV",-a);const b=Math.min(soilLiquid(c),q-a);changeLandWater(c,"soilV",-b);n=a+b;normalize(c);}if(n<q){const a=Math.min(vapor,q-n);air.take(a,vapor,c);vapor-=a;itemVaporUptake+=a;n+=a;}return n;}
  function releaseItemWater(q,exported=false,p){q=Math.max(0,q);if(exported)exportWater(q,"carriedItem");else evap(q,p?localEnv(p):pondAir);}
  function depositSediment(p,q){q=Math.max(0,q);const c=localEnv(p);if(!c||!Number.isFinite(q))return;sedimentIn+=q;if(c.pondCell)pondSuspended+=q;else c.sediment+=q;}
  // Reference-equivalent kg/kg cancels the common WORLD.massKg conversion.
  // A concentration-based reduced-order sufficiency response replaces the
  // legacy arbitrary Ncap=.035 scale without changing actual nutrient pools.
  function nutrientIndex(c){const mgkg=chem.availableN(c)*unfrozenFraction(c)/Math.max(1e-9,dryMasses.get(c))*1e6;return mgkg/(mgkg+12);}
  function nutrientAvailability(p){return nutrientIndex(localEnv(p));}
  function availableN(p){const c=localEnv(p);return chem.availableN(c)*unfrozenFraction(c);}
  function takeN(p,q){const c=localEnv(p),n=Math.max(0,Math.min(availableN(p),q));c.nMass-=n;chem.uptake(c,n);normalize(c);return n;}
  function transpire(p,q){const c=localEnv(p),n=Math.max(0,Math.min(soilLiquid(c)-wilting,q,c.transpirationBudget??0));c.transpirationBudget=Math.max(0,(c.transpirationBudget??0)-n);plantTranspired+=n;changeLandWater(c,"soilV",-n);evap(n,c);if(!c.pondCell)c.latentPending-=VAPORIZATION*n;normalize(c);return n;}
  function indoorCondensate(i,kg){const q=Math.max(0,kg/1000/WORLD.volumeM3);if(!q)return 0;const b=buildings[i],accepted=Math.min(q,Math.max(0,WALL_CAP-b.wallWater));b.wallWater+=accepted;const excess=q-accepted,drain=roofDrain(i);if(excess>0){if(drain?.pondCell)pondAdd(excess,b.wallTemp);else if(drain)changeLandWater(drain,"surfaceV",excess,b.wallTemp);else exportWater(excess,"roofOutflow");}waterIn(q,"indoorCondensate");return q;}
  function drinkLand(p,q,transfer){const c=localEnv(p);if(!c||c.pondCell||c.ice>.48)return 0;const n=Math.max(0,Math.min(c.surfaceV,duckCap-duckWater,q));if(!n)return 0;const load=transfer?landWater(c,"surface",n,c.surfaceV,false):{};changeLandWater(c,"surfaceV",-n);normalize(c);chem.drink(load);if(transfer&&carbonCycle){carbonCycle.giveAir(load.dic);carbonCycle.emitMethane(load.ch4);transfer(load.doc,load.don);}duckWater+=n;return n;}
  // Direct snow ingestion: transfer water-equivalent stock, not a land heat melt.
  // Its metabolic fusion energy is charged by the animal model before consumption.
  function importRefugeWater(q){if(!Number.isFinite(q)||q<0)throw Error("Invalid refuge water delivery");if(q)waterIn(q,"residentSupply");}
  function acceptRefugeWater(q){const n=Math.max(0,Math.min(duckCap-duckWater,q));duckWater+=n;return n;}
  function drinkSnow(p,q){const c=localEnv(p);if(!c||c.pondCell)return 0;const n=Math.max(0,Math.min(c.snowV,duckCap-duckWater,q));changeLandWater(c,"snowV",-n);duckWater+=n;normalize(c);return n;}
  function drink(q,transfer=null){if(pondIce/(pondLiquid+pondIce||1)>.58)return 0;const n=Math.max(0,Math.min(pondLiquid,duckCap-duckWater,q));const load=pondRemove(n,transfer?"drink":"solvent","top",null,"drinking");if(transfer){chem.drink(load);}if(transfer&&carbonCycle){carbonCycle.giveAir(load.dic);carbonCycle.emitMethane(load.ch4);transfer(load.doc,load.don);}duckWater+=n;return n;}
  function returnCarcassWater(p,fraction){const c=localEnv(p)||pondAir,f=C(fraction),q=duckWater*f;duckWater-=q;const phosphorus=chem.returnAnimalP(c,f);if(q){if(c.pondCell)pondAdd(q,Math.max(0,c.airTemp));else changeLandWater(c,"surfaceV",q,Math.max(0,c.airTemp));normalize(c);}return {water:q,phosphorus};}
  function metabolize(q,p,evaporativeShare=.45){const c=p?localEnv(p):pondAir,n=Math.max(0,Math.min(duckWater,q)),v=n*C(evaporativeShare),liquid=n-v;duckWaterRequested+=Math.max(0,q);duckWaterVapor+=v;duckWaterExcreted+=liquid;duckWater-=n;chem.excrete(c,liquid);if(liquid){if(c.pondCell)pondAdd(liquid,Math.max(0,c.airTemp));else changeLandWater(c,"surfaceV",liquid,Math.max(0,c.airTemp));}evap(v,c);return n;}
  function subsurfaceStats(){const total=waterTotal();return {...view(),chemistry:chem.stats(),groundwater:groundwater.stats(),vaporField:air.stats(vapor),cloudCycle:clouds.stats(),soil:cells.reduce((s,c)=>s+c.soilV,0),soilIce:cells.reduce((s,c)=>s+(c.soilIceV||0),0),groundIce:cells.reduce((s,c)=>s+(c.groundIceV||0),0),surface:cells.reduce((s,c)=>s+c.surfaceV,0),snow:cells.reduce((s,c)=>s+c.snowV,0),ice:cells.reduce((s,c)=>s+c.iceV,0),vapor,duckWater,initialWater:initial,itemWater:itemWater(),refugeWater:refugeWater(),waterIn:externalIn,waterOut:externalOut,waterBoundary:waterBoundary.stats(externalIn,externalOut),pondEnergy:{...pondEnergy,error:pondEnergy.radiation+pondEnergy.sensible+pondEnergy.condensation-pondEnergy.evaporation-pondEnergy.liquid-pondEnergy.phase-pondEnergy.unresolved},pondBudget:pondBudgetStats(),plantTranspired,duckWaterTurnover:{requested:duckWaterRequested,vapor:duckWaterVapor,excreted:duckWaterExcreted,unmet:Math.max(0,duckWaterRequested-duckWaterVapor-duckWaterExcreted)},waterTotal:total,waterError:total-initial-externalIn+externalOut,precipitation:rainTotal,evaporation:evapTotal,runoff:runoffTotal,infiltration:infiltrationTotal,lastRain,lastRunoff,lastEvap,initialN,nTotal:nTotal(),nExport,roofStorage:buildings.reduce((s,b)=>s+b.roofWater+b.roofSnow,0),sedimentIn,sedimentExport,pondSilt,pondSuspended,landWaterCarbon:cells.reduce((s,c)=>s+landCarbon(c),0),sedimentError:cells.reduce((s,c)=>s+c.relief*area+c.sediment,0)+pondSilt+pondSuspended+sedimentExport-sedimentIn};}
  // Vapor enthalpy is Lv times the actual vapor stock, not an independent
  // adjustable energy reservoir. The water and sensible heat ledgers are
  // independently reconciled; historical saves start a new phase baseline.
  function moistTerms(b,q,a){
    const r=b.routes,input=evapTotal+r.regionalVapor.in+r.localMoisture.in,output=r.regionalVapor.out+r.evapOverflow.out+a.dew+itemVaporUptake;
    return {input,output,net:input-output+q.evaporated-q.condensed,cloud:VAPORIZATION*(q.condensed-q.evaporated)+FUSION*q.snow};
  }
  function moistEnergyStats(water,airPhase){
    const m=moistTerms(water.waterBoundary,water.cloudCycle,water.vaporField),base=moistEnergyBase;
    const vaporEnergy=vapor*VAPORIZATION,expected=(base.vapor+m.net-base.net)*VAPORIZATION;
    const phaseHeat=m.cloud-base.cloud,actual=airPhase-base.air;
    return {vaporEnergy,expectedVaporEnergy:expected,vaporError:vaporEnergy-expected,cloudPhaseExpected:phaseHeat,cloudPhaseActual:actual,phaseError:actual-phaseHeat,surfaceAndBoundaryInput:m.input*VAPORIZATION,surfaceAndBoundaryOutput:m.output*VAPORIZATION,dewHeat:water.vaporField.dew*VAPORIZATION+water.vaporField.frost*FUSION,itemVaporUptake,itemSorptionLatent:itemVaporUptake*VAPORIZATION};
  }
  function rebaseMoistEnergy(airPhase){
    if(moistEnergyBase)return;
    const m=moistTerms(waterBoundary.stats(externalIn,externalOut),clouds.stats(),air.stats(vapor));
    moistEnergyBase={vapor,net:m.net,cloud:m.cloud,air:airPhase};
  }
  function saveState(){return {pondBudget:{...pondBudget},plantTranspired,duckWaterRequested,duckWaterVapor,duckWaterExcreted,itemVaporUptake,moistEnergyBase:{...moistEnergyBase},soilGeometry:1,initialWater:initial,initialN,vapor,pondLiquid,pondIce,pondN,duckWater,externalIn,externalOut,rainTotal,evapTotal,runoffTotal,infiltrationTotal,nExport,lastRain,lastRunoff,lastEvap,pondSilt,pondSuspended,sedimentExport,sedimentIn,waterBoundary:waterBoundary.save(),pondEnergyConvention:1,pondEnergy:{...pondEnergy},chemistry:chem.save(),aquatic:{...aquatic},pondBiogeochemistry:bio.save(),groundwater:groundwater.save(),airField:air.save(),cloudCycle:clouds.save(),column:column.save()};}
  function restoreState(s,version=1){if(s?.initialN!==undefined){if(!Number.isFinite(s.initialN)||s.initialN<0)throw Error("Invalid initial hydrological nitrogen diagnostic");initialN=s.initialN;}plantTranspired=s?.plantTranspired??0;duckWaterRequested=s?.duckWaterRequested??0;duckWaterVapor=s?.duckWaterVapor??0;duckWaterExcreted=s?.duckWaterExcreted??0;if(![plantTranspired,duckWaterRequested,duckWaterVapor,duckWaterExcreted].every(v=>Number.isFinite(v)&&v>=0)||duckWaterVapor+duckWaterExcreted>duckWaterRequested+1e-9)throw Error("Invalid biological water ledger");itemVaporUptake=version>=19?s?.itemVaporUptake??0:0;if(!Number.isFinite(itemVaporUptake)||itemVaporUptake<0)throw Error("Invalid item vapor uptake");moistEnergyBase=version>=19?s?.moistEnergyBase??null:null;if(moistEnergyBase&&(!["vapor","net","cloud","air"].every(k=>Number.isFinite(moistEnergyBase[k]))||moistEnergyBase.vapor<0))throw Error("Invalid moisture energy baseline");if(s?.soilGeometry!==undefined&&s.soilGeometry!==1)throw Error("Unknown soil geometry");legacyGeometry=s?.soilGeometry===undefined;initial=legacyGeometry?legacyInitial:s.initialWater;if(!Number.isFinite(initial)||initial<0)throw Error("Invalid initial water budget");chem.pause();restoredChemistry=version>=18?s?.chemistry??null:null;if(version>=18&&!restoredChemistry)throw Error("Missing chemistry ledger");if(version>=4&&(!s?.groundwater||!s?.airField||!s?.column))throw Error("Missing water cycle ledgers");const keys=["vapor","pondLiquid","pondIce","pondN","duckWater","externalIn","externalOut","rainTotal","evapTotal","runoffTotal","infiltrationTotal","nExport","lastRain","lastRunoff","lastEvap"];if(!s||keys.some(k=>!Number.isFinite(s[k])||s[k]<0))throw new Error("Invalid water ledger");({vapor,pondLiquid,pondIce,pondN,duckWater,externalIn,externalOut,rainTotal,evapTotal,runoffTotal,infiltrationTotal,nExport,lastRain,lastRunoff,lastEvap}=s);waterBoundary.restore(s.waterBoundary,version,externalIn,externalOut);pondBudget=version>=19&&s.pondBudget?{...s.pondBudget}:blankPondBudget();if(!["initial","areaDays",...pondKeys].every(k=>Number.isFinite(pondBudget[k])&&pondBudget[k]>=0))throw Error("Invalid pond water budget");if(version>=17){if(!s.pondEnergy||pondEnergyKeys.some(k=>k!=="condensation"&&!Number.isFinite(s.pondEnergy[k])))throw Error("Invalid pond surface energy ledger");pondEnergy=Object.fromEntries(pondEnergyKeys.map(k=>[k,s.pondEnergy[k]??0]));if(s.pondEnergyConvention===undefined)pondEnergy.liquid-=pondEnergy.evaporation;else if(s.pondEnergyConvention!==1)throw Error("Unknown pond energy convention");}
    if(s.aquatic){if(Object.keys(aquatic).some(k=>!Number.isFinite(s.aquatic[k])||(k==="waterTemp"?s.aquatic[k]<-60||s.aquatic[k]>80:s.aquatic[k]<0)))throw new Error("Invalid aquatic state");aquatic={...s.aquatic,waterTemp:Math.max(0,s.aquatic.waterTemp)};}
    else{aquatic=initAquatic(pondN);pondN-=aquaticN(aquatic);}
    for(const k of ["pondSilt","pondSuspended","sedimentExport","sedimentIn"])if(s[k]!==undefined&&(!Number.isFinite(s[k])||s[k]<0))throw new Error("Invalid sediment state");
    pondSilt=s.pondSilt??0;pondSuspended=s.pondSuspended??0;sedimentExport=s.sedimentExport??0;sedimentIn=s.sedimentIn??0;groundwater.restore(s.groundwater);air.restore(s.airField);clouds.restore(s.cloudCycle,version);if(s.column)column.restore(s.column,pondLiquid);else column.reset(pondLiquid,aquatic.waterTemp,aquatic.oxygen);if(version>=9&&!s.pondBiogeochemistry)throw Error("Missing pond carbon state");bio.restore(s.pondBiogeochemistry);
  }
  function restoreFields(version){for(const c of cells){c.transpirationBudget??=0;if(!Number.isFinite(c.transpirationBudget)||c.transpirationBudget<0)throw Error("Invalid transpiration budget");if(version<17){c.infiltrationDepthM=c.infiltrationRateMmHr=c.flowVelocity=c.shearStressPa=0;c.criticalShearPa=criticalShear(c);}else if(![c.infiltrationDepthM,c.infiltrationRateMmHr,c.flowVelocity,c.shearStressPa,c.criticalShearPa].every(n=>Number.isFinite(n)&&n>=0))throw Error("Invalid hydraulic state");}vapor+=clouds.validate(version);if(version<4){groundwater.reset();air.reset(vapor);}else{groundwater.validate();groundwater.finalizeRestore();air.validate(vapor);}}
  // Redistribute physically impossible legacy root stores, rather than discarding water.
  // Move liquid solutes with water; carry donor heat when moving to skin.
  function migratePores(){if(!legacyGeometry)return;for(const c of cells){const excess=Math.max(0,c.soilV-soilCap);if(excess>0){const liquid=Math.min(excess,soilLiquid(c)),solid=excess-liquid,room=c.pondCell?0:Math.max(0,aquiferWaterVolume(area)-c.groundV),toGround=Math.min(liquid,room),toSurface=liquid-toGround,t=c.soilTemp;
    if(toGround>0){const load=landWater(c,"soil",toGround,soilLiquid(c));c.soilV-=toGround;c.groundV+=toGround;addLandWater(c,"ground",load);groundwater.recordMigration(toGround);}
    if(toSurface>0){const load=landWater(c,"soil",toSurface,soilLiquid(c));changeLandWater(c,"soilV",-toSurface);changeLandWater(c,"surfaceV",toSurface,t);addLandWater(c,"surface",load);}
    if(solid>0){c.soilV-=solid;c.soilIceV-=solid;changeLandWater(c,"iceV",solid,t);if(!c.pondCell)c.advectivePending-=(ICE_CP*t-FUSION)*solid;}
   }normalize(c);}groundwater.updateHeads();legacyGeometry=false;}
  for(const c of cells)normalize(c);
  return Object.freeze({moistEnergyStats,rebaseMoistEnergy,migratePores,addSurfaceWater:(c,rain,snow,temp)=>{changeLandWater(c,"surfaceV",rain,Math.max(0,temp));changeLandWater(c,"snowV",snow,Math.min(0,temp));normalize(c);},restoreFields,initCarbon,initChemistry,availableN,nutrientAvailability,transferBioticP:(fromP,toP,n)=>chem.transferBioticP(localEnv(fromP),localEnv(toP),n),grazePhosphorus:(p,n)=>chem.consumeBioticP(localEnv(p),n),excretePhosphorus:(p,fraction)=>chem.returnAnimalP(localEnv(p),fraction),addPhosphorus:(p,q)=>chem.addP(localEnv(p),q),carbonTotal,depositOrganic,exportLitterN:q=>{nExport+=Math.max(0,q);},step,view,humidity:()=>C(vapor/airCap),hydration:()=>C(duckWater/duckCap),pondLiquid:()=>pondLiquid,pondLevel:pondSurface,iceCover:()=>pondLiquid+pondIce>.001?C(pondIce/(pondLiquid+pondIce)):0,stats:subsurfaceStats,depositN,depositSediment,absorbItem,releaseItemWater,takeN,transpire,drink,drinkLand,drinkSnow,importRefugeWater,acceptRefugeWater,indoorCondensate,metabolize,returnCarcassWater,normalize,saveState,restoreState});
}
