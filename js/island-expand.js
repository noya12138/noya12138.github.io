import {faunaC,faunaN} from "./island-food-web.js?v=layout-26";
import {forestCellC,forestCellN} from "./island-forest.js?v=layout-26";
import {seedBankC,seedBankN} from "./island-habitat.js?v=layout-26";
// Explicit compact -> expanded domain migration, never weather/resource
// replenishment. All old concentrations and inventories are retained; only
// the geographically new cells and organisms add a documented baseline.
import {createIslandLayout,COMPACT_OUTLINE,polygonContains} from "./island-layout.js?v=layout-26";
import {ENV} from "./island-environment.js?v=layout-26";
import {landEnthalpy,equilibratePorePhase,equilibrateSurfacePhase} from "./island-transport.js?v=layout-26";
import {landCarbon,landOrganicN} from "./island-aquatic-carbon.js?v=layout-26";
import {soilLifeC,soilLifeN} from "./island-soil-life.js?v=layout-26";
import {turfCarbon} from "./island-vegetation.js?v=layout-26";
import {nutrientN} from "./island-litter.js?v=ecology-8";
import {biomassTotal,itemCarbon} from "./island-biology.js?v=layout-26";
import {P_FIELDS} from "./island-chemistry.js?v=layout-26";
import {residentPosition} from "./island-residents.js?v=layout-26";
const C=(x,a,b)=>Math.max(a,Math.min(b,x)),key=(i,j)=>i+","+j,sum=(xs,f)=>xs.reduce((a,x)=>a+f(x),0);
const cellWater=c=>c.soilV+c.surfaceV+c.snowV+c.iceV+c.groundV+(c.vadoseV||0)+c.cloudWater;
const cellC=c=>c.soilCarbon+c.humusC+c.freshLeafC+c.agedLeafC+landCarbon(c)+turfCarbon(c)+soilLifeC(c)+seedBankC(c)+forestCellC(c)+faunaC(c);
const cellN=c=>c.nMass+c.groundN+(c.vadoseN||0)+landOrganicN(c)+c.grassN+soilLifeN(c)+seedBankN(c)+forestCellN(c)+faunaN(c)+nutrientN(c);
function residentProjection(r,oldPlan,plan){
 if(r.mode==="away")return {...r,distance:plan.length};
 if(r.distance<=1e-6)return {...r,distance:0};
 const p=residentPosition(oldPlan,r.distance).p;let nearest=Infinity,distance=0;
 for(let i=1;i<plan.pts.length;i++){const a=plan.pts[i-1],b=plan.pts[i],dx=b[0]-a[0],dz=b[1]-a[1],l2=dx*dx+dz*dz,f=l2?C(((p[0]-a[0])*dx+(p[1]-a[1])*dz)/l2,0,1):0,d=Math.hypot(p[0]-a[0]-f*dx,p[1]-a[1]-f*dz);if(d<nearest){nearest=d;distance=plan.dist[i-1]+f*(plan.dist[i]-plan.dist[i-1]);}}
 if(nearest>.08)throw Error("Resident route migration would displace a person");
 return {...r,distance};
}
export function expandCompactCheckpoint(old,fresh,{oldResidents,newResidents}){
 const a=createIslandLayout("compact"),b=createIslandLayout("expanded");
 if(old?.version!==19||old.core?.layout&&old.core.layout!=="compact"||old.core?.schema!==1||old.core.lengthMeters!==5||old.field?.length!==a.cellCount||old.hydrology?.soilGeometry!==1||!old.core.audit||!old.hydrology.moistEnergyBase||!old.hydrology.groundwater?.budget||!old.hydrology.pondBudget||old.hydrology.pondEnergyConvention!==1)throw Error("Classic save must be upgraded in the classic world before expansion");
 if(fresh?.core?.layout!=="expanded"||fresh.field.length!==b.cellCount||old.seed!==fresh.seed||old.state?.treeCarbon?.length!==2||fresh.state?.treeCarbon?.length!==5||old.state?.residents?.length!==oldResidents.length||newResidents.length!==oldResidents.length||Boolean(old.physics)!==Boolean(fresh.physics))throw Error("Invalid expansion source or target");
 const cp=structuredClone(old),map=new Map(),indexMap=new Map();
 for(let i=0;i<old.field.length;i++){const c=old.field[i],k=key(c.i,c.j),p=a.fieldPoint(c.i,c.j);if(!Number.isInteger(c.i)||!Number.isInteger(c.j)||!polygonContains(COMPACT_OUTLINE,p)||c.p?.[0]!==p[0]||c.p?.[1]!==p[1]||map.has(k))throw Error("Invalid classic field topology");map.set(k,{c,index:i});}
 let retained=0;const added=[];
 cp.field=fresh.field.map((f,index)=>{
  const k=key(f.i-b.offset[0],f.j-b.offset[1]),entry=map.get(k);
  if(entry){const c=structuredClone(entry.c);if(c.p[0]!==f.p[0]||c.p[1]!==f.p[1]||c.pondCell!==f.pondCell)throw Error("Expansion lattice mismatch");indexMap.set(entry.index,index);retained++;return {...c,i:f.i,j:f.j,draw:f.draw,erodible:f.erodible,grassHabitat:f.grassHabitat};}
  const c=structuredClone(f);if(c.pondCell||polygonContains(COMPACT_OUTLINE,c.p)||c.cloudWater!==0||c.relief!==0||c.sediment!==0)throw Error("Unexpected newly added basin/initial cloud stock");
  // Initialize new air and soil thermally from the nearest existing column,
  // without copying that column's existing soil, nutrients or history.
  let nearest=null,d=Infinity;for(const p of old.field){const q=(p.p[0]-c.p[0])**2+(p.p[1]-c.p[1])**2;if(q<d){d=q;nearest=p;}}
  for(const k of ["airTemp","airWater","airCapacity","airHumidity","temp","surfaceTemp","soilTemp","pressure","windX","windZ"])c[k]=nearest[k];
  c.airPhaseHeat=c.airSensiblePending=c.pondSensiblePending=c.latentPending=c.advectivePending=0;
  equilibratePorePhase(c);equilibrateSurfacePhase(c);added.push(c);return c;
 });
 if(retained!==a.cellCount||added.length!==b.cellCount-a.cellCount)throw Error("Expansion lost classic cells");
 const s=cp.state,fs=fresh.state;
 for(const k of ["treeN","treeCarbon","treeLifecycle","treeShake","treeDropAt","shakeStress","treeVital"]){s[k].push(...structuredClone(fs[k].slice(2)));if(k==="treeDropAt")for(let i=2;i<s[k].length;i++)s[k][i]=s.seconds;}
 s.litter.pending.push(...structuredClone(fs.litter.pending.slice(2)));
 const plants=fs.worldItems.filter(o=>(o.stage==="planted"||o.stage==="woody")&&!polygonContains(COMPACT_OUTLINE,o.p)).map(o=>({...structuredClone(o),id:s.nextItemId++}));s.worldItems.push(...plants);
 s.residents=s.residents.map((r,i)=>residentProjection(r,oldResidents[i],newResidents[i]));
 const remapMemory=m=>Object.fromEntries(Object.entries(m).map(([k,v])=>{if(k==="pond"||k==="refuge")return [k,v];const m=/^(\d+),(\d+)$/.exec(k);if(!m||!map.has(k))throw Error("Invalid classic coordinate memory");return [key(Number(m[1])+b.offset[0],Number(m[2])+b.offset[1]),v];}));
 s.duckMemory=remapMemory(s.duckMemory);s.duckWellbeing.waterMemory=remapMemory(s.duckWellbeing.waterMemory);
 if(s.destination&&["drinkLand","drinkSnow"].includes(s.destination.kind)){const index=indexMap.get(s.destination.index);if(index===undefined)throw Error("Invalid classic destination");s.destination.index=index;}
 const vapor=sum(added,c=>c.airWater),airC=old.carbon.air*added.length/retained,methaneC=(old.carbon.methaneAir??0)*added.length/retained;
 const additions={water:sum(added,cellWater)+vapor+sum(plants,o=>o.boundWater||0),carbon:sum(added,cellC)+airC+methaneC+sum(fs.treeCarbon.slice(2),biomassTotal)+sum(plants,itemCarbon),nitrogen:sum(added,cellN)+sum(fs.treeN.slice(2),n=>n)+sum(plants,o=>o.organicN),phosphorus:sum(added,c=>sum(P_FIELDS,k=>c[k])),soilOxygen:sum(added,c=>c.soilO2),landHeat:sum(added,landEnthalpy),airHeat:sum(added,c=>c.airTemp*ENV.airHeatCapacity),vapor,groundwater:sum(added,c=>c.groundV),airC,methaneC};
 if(!Object.values(additions).every(Number.isFinite))throw Error("Invalid expanded inventory");
 const h=cp.hydrology;h.initialWater+=additions.water;h.vapor+=vapor;h.moistEnergyBase.vapor+=vapor;h.groundwater.budget.initial+=additions.groundwater;
 h.chemistry.initialP+=additions.phosphorus;h.chemistry.initialO2+=additions.soilOxygen;
 cp.thermal.initial+=additions.landHeat;cp.airThermal.initial+=additions.airHeat;
 cp.carbon.air+=airC;cp.carbon.methaneAir=(cp.carbon.methaneAir??0)+methaneC;cp.carbon.initial+=additions.carbon;s.nInitial+=additions.nitrogen;
 // Historical flux totals, audit counts and peaks remain untouched. The
 // manifest makes all new initial-domain stocks explicit, not natural growth.
 cp.core.layout="expanded";cp.core.expansion={version:1,source:"compact",step:s.stepCount,sourceCells:retained,addedCells:added.length,addedTrees:3,addedPlants:plants.length,additions};
 return cp;
}
