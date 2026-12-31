// Conservative morphodynamics of the unique 1 m regional island. Dry mineral
// soil is a finite, two-grain active layer; the fixed thermal/subsurface matrix
// represents deeper substrate. Only actual accepted hydraulic face fluxes may
// advect sediment. Sediment enthalpy, organic C/N/P and bound water, and
// gravitational work are explicit stocks in the same SI ledger.
import {createFluxBatch,BOUNDARY} from './island-control-volume.js?v=0.0.2.0';
const G=9.81,RHO_W=1000,RHO_GRAIN=2650,BULK=1350,CP_SOLID=800,CP_WATER=4186,CP_ICE=2100,LF=333700,PORE_KG_PER_DRY_KG=RHO_W*(1/BULK-1/RHO_GRAIN);
const clamp=(x,l=0,h=1)=>Math.min(h,Math.max(l,x));
const field=(name,group,nonnegative=true)=>({name,group,...(!nonnegative?{nonnegative:false}:{})});
export const EROSION_FIELDS=Object.freeze([
 ...['bedFine','bedCoarse','suspendedFine','suspendedCoarse','stoneWearMass'].map(n=>field(n,'solidMass')),field('stoneWearH','energy',false),field('stoneWearG','energy',false),
 field('bedPoreWater','water'),field('bedPoreIce','water'),field('bedSedimentH','energy',false),field('suspendedSedimentH','energy',false),
 field('bedSedimentG','energy',false),field('suspendedSedimentG','energy',false),
 field('sedimentC','carbon'),field('sedimentWE','water'),field('sedimentN','nitrogen'),field('sedimentP','phosphorus'),
 field('sedimentChemical','energy'),field('sedimentOrganicH','energy',false),
 field('sedimentMineralN','nitrogen'),field('sedimentMineralP','phosphorus')
]);
const particulate=[['litterC','sedimentC'],['litterWE','sedimentWE'],['litterN','sedimentN'],['litterP','sedimentP'],['litterChemical','sedimentChemical'],['litterH','sedimentOrganicH'],['mineralN','sedimentMineralN'],['mineralP','sedimentMineralP']];
const mobile=['suspendedFine','suspendedCoarse','suspendedSedimentH','suspendedSedimentG',...particulate.map(p=>p[1])];
const attachedMass=['sedimentC','sedimentWE','sedimentN','sedimentP','sedimentMineralN','sedimentMineralP'];
// Ferguson-Church settling equation for approximately quartz-density grains,
// with cohesive silt/clay represented by small floc-equivalent grain size.
// No arbitrary visual clearing: fall time increases with physical depth.
export function settlingVelocity(diameterM,kinematicViscosity=1.004e-6){
 if(!(diameterM>0)||!(kinematicViscosity>0))throw Error('Invalid grain/viscosity');
 const r=RHO_GRAIN/RHO_W-1;
 return r*G*diameterM**2/(18*kinematicViscosity+Math.sqrt(.75*r*G*diameterM**3));
}
export const SEDIMENT_PHYSICS=Object.freeze({dryBulkDensity:BULK,grainDensity:RHO_GRAIN,specificHeat:CP_SOLID,fineDiameterM:25e-6,coarseDiameterM:300e-6});
function bedPotential(m,rock,area,poreMass=0){return G*(m+poreMass)*(rock+m/(2*BULK*area));}
function initialLayer(terrain,i){
 const h=terrain.habitat?.[i]??0,pool=terrain.poolCover?.[i]??0;
 // Deep underlying substrate stays in place; exposed bedrock has a narrow
 // finite weathered layer, alluvial and lake sediment a deeper active layer.
 const depth=pool?.18:h===6?.018:h===7?.055:h===8?.075:h===4?.16:h===3?.14:h===1?.085:.12;
 const fine=pool?.78:h===6?.22:h===4?.72:h===3?.56:h===2?.35:.47;
 return {depth,fine};
}
export function initialRegionalErosion(terrain,initialTemp=15){
 if(!terrain?.elevation||terrain.elevation.length!==terrain.count||!Number.isFinite(initialTemp))throw Error('Invalid initial sediment geometry');
 const area=terrain.cellSizeM**2,n=terrain.count,baseElevation=Float64Array.from(terrain.elevation),bedrockElevation=new Float64Array(n),initial=Object.fromEntries(EROSION_FIELDS.map(s=>[s.name,new Float64Array(n)]));
 for(let i=0;i<n;i++){
  const {depth,fine}=initialLayer(terrain,i),m=depth*area*BULK,rootMoisture=clamp((terrain.waterDepths?.root?.[i]??0)/(.6*(terrain.porosity?.[i]??.43))),poreMass=m*PORE_KG_PER_DRY_KG*rootMoisture,liq=initialTemp>=0?poreMass:0,ice=initialTemp<0?poreMass:0;
  bedrockElevation[i]=baseElevation[i]-depth;initial.bedFine[i]=m*fine;initial.bedCoarse[i]=m*(1-fine);initial.bedPoreWater[i]=liq;initial.bedPoreIce[i]=ice;
  initial.bedSedimentH[i]=(m*CP_SOLID+liq*CP_WATER+ice*CP_ICE)*initialTemp-ice*LF;initial.bedSedimentG[i]=bedPotential(m,bedrockElevation[i],area,poreMass);
 }
 return {initial,baseElevation,bedrockElevation};
}
export function createRegionalErosion({columns,schema,terrain,geometry}){
 const {ledger,area}=columns,f=ledger.fields,n=terrain.count,k=Object.fromEntries(schema.map((x,i)=>[x.name,i])),rock=geometry.bedrockElevation,base=geometry.baseElevation;
 if(!(area>0)||rock.length!==n||EROSION_FIELDS.some(s=>!f[s.name]))throw Error('Erosion requires active sediment schema and initial state');
 const batch=createFluxBatch(schema.length,Math.max(64,n),Math.max(128,n*5)),keys=[],vals=[],dirty=new Set(),slopeDirty=new Set(),suspended=new Set(),poreTouched=new Set(),fluxCells=new Set(),massFlow=new Float64Array(n),shearMass=new Float64Array(n),hydraulicWork=new Float64Array(n),maxDepth=new Float64Array(n),intervalHydraulicWork=new Float64Array(n);
 let active=false,intervalDt=0,revision=0,stats=null; terrain.geometryRevision=0; terrain.surfaceHydraulicK=Float64Array.from(terrain.hydraulicK??new Float64Array(n).fill(1e-5)); terrain.surfaceGrainM=new Float64Array(n);terrain.surfaceShearPa=new Float64Array(n);
 const amount=(name,i)=>f[name]?.[i]??0;
 const bed=i=>f.bedFine[i]+f.bedCoarse[i],pore=i=>f.bedPoreWater[i]+f.bedPoreIce[i],susp=i=>f.suspendedFine[i]+f.suspendedCoarse[i],liquid=i=>amount('surfaceWater',i)+amount('poolWater',i),ice=i=>amount('surfaceIce',i)+amount('poolIce',i);
 const interfacePool=i=>(amount('poolWater',i)+amount('poolIce',i)>0&&k.poolWater!==undefined?'pool':'surface');
 function bedThermo(i){
  const cap=bed(i)*CP_SOLID,m=pore(i),H=f.bedSedimentH[i];
  if(cap+m<=0)return {T:0,liquid:0,ice:0,cap:0};
  if(H>=0)return {T:H/(cap+m*CP_WATER),liquid:m,ice:0,cap:cap+m*CP_WATER};
  if(H>=-m*LF){const frozen=-H/LF;return {T:0,liquid:m-frozen,ice:frozen,cap:cap+m*CP_WATER};}
  return {T:(H+m*LF)/(cap+m*CP_ICE),liquid:0,ice:m,cap:cap+m*CP_ICE};
 }
 function equilibrateBed(cells=null){
  for(let ii=0;ii<(cells?.length??n);ii++){const i=cells?cells[ii]:ii,b=bedThermo(i),d=b.liquid-f.bedPoreWater[i];if(d)reaction(i,{bedPoreWater:d,bedPoreIce:-d},false);}commit();
 }
 const initialMass=i=>geometry.initial.bedFine[i]+geometry.initial.bedCoarse[i]; const currentElevation=(i,data=f)=>base[i]+(data.bedFine[i]+data.bedCoarse[i]-initialMass(i))/(BULK*area);
 const suspendedMass=i=>susp(i)+attachedMass.reduce((s,v)=>s+f[v][i],0);
 const center=i=>terrain.elevation[i]+(liquid(i)+ice(i))/(2*RHO_W*area);
 function commit(){if(!batch.view().size)return null;const factors=ledger.stepBatch(batch);batch.reset();return factors;}
 function reaction(i,o,track=true){
  keys.length=vals.length=0;for(const name in o){const q=o[name];if(q!==0){if(k[name]===undefined||!Number.isFinite(q))throw Error('Invalid sediment reaction '+name);keys.push(k[name]);vals.push(q);}}
  if(keys.length){batch.add(i,i,keys,vals);if(track)dirty.add(i);}
 }
 const add=(o,name,v)=>{o[name]=(o[name]??0)+v;};
 function conversion(o,from,to,q){if(q){add(o,from,-q);add(o,to,q);}}
 function cover(i){
  const live=amount('plantC',i)+(columns.diversity?.landPlants[i]??0),litter=amount('litterC',i),wood=amount('treeLeafC',i);
  const vegetation=1-Math.exp(-(2.5*live+.8*litter+1.2*wood)/area);
  const actualFoundation=amount('buildingMass',i)>1? .02:1;
  const frozen=clamp(ice(i)/Math.max(.001,liquid(i)+ice(i)));
  return {vegetation,exposed:Math.max(.025,1-.96*vegetation)*actualFoundation*(1-frozen)**2,foundation:actualFoundation};
 }
 function threshold(i,fine){
  const {vegetation,foundation}=cover(i),rootMass=amount('plantC',i)+(columns.diversity?.landPlants[i]??0),rootRatio=clamp(rootMass/(area*.4)),litter=clamp(amount('litterC',i)/(area*.5));
  const theta=.045,diam=fine?SEDIMENT_PHYSICS.fineDiameterM:SEDIMENT_PHYSICS.coarseDiameterM;
  const shields=theta*(RHO_GRAIN-RHO_W)*G*diam,cohesion=fine?.22:.06;
  return (shields+cohesion)*(1+6*rootRatio+3*vegetation+1.8*litter)*(foundation===1?1:4);
 }
 const minorHeat=(m,T)=>m*CP_SOLID*T; function transferBed(i,fine,coarse,eroding){
  const mineral=fine+coarse;if(!(mineral>0))return 0;
  const srcMass=eroding?bed(i):susp(i);if(!(srcMass>0))return 0;
  const o={},ratio=Math.min(1,mineral/srcMass),sourceH=eroding?'bedSedimentH':'suspendedSedimentH',destH=eroding?'suspendedSedimentH':'bedSedimentH';
  if(eroding){conversion(o,'bedFine','suspendedFine',fine);conversion(o,'bedCoarse','suspendedCoarse',coarse);}
  else{conversion(o,'suspendedFine','bedFine',fine);conversion(o,'suspendedCoarse','bedCoarse',coarse);}
  const p=interfacePool(i),thermal=bedThermo(i),surfaceT=columns.local(p,i).T;
  if(eroding){
   // Dry grain heat and pore liquid/ice heat follow separate physical paths.
   // The constituent pore water is released locally rather than disappearing
   // with the loss of an abstract porosity fraction.
   const solidH=minorHeat(mineral,thermal.T),wl=f.bedPoreWater[i]*ratio,wi=f.bedPoreIce[i]*ratio,poreH=wl*CP_WATER*thermal.T+wi*(CP_ICE*thermal.T-LF);
   conversion(o,sourceH,destH,solidH);conversion(o,'bedPoreWater',p+'Water',wl);conversion(o,'bedPoreIce',p+'Ice',wi);conversion(o,'bedSedimentH',p+'H',poreH);
  }else{
   conversion(o,sourceH,destH,f[sourceH][i]*ratio);
   // Newly deposited bulk includes real pore volume. Where an inundated bed
   // receives sediment, water filling those pores is withdrawn from the
   // contacting water layer: the full dry bulk volume cannot displace water.
   const wl=Math.min(amount(p+'Water',i),columns.local(p,i).liquid,mineral*PORE_KG_PER_DRY_KG),h=wl*CP_WATER*surfaceT;
   conversion(o,p+'Water','bedPoreWater',wl);conversion(o,p+'H','bedSedimentH',h);
  }
  // Only a bounded fraction of locally present litter and root mineral
  // nutrients adheres to mineral soil. Their actual independent extensive
  // C/WE/N/P/enthalpy/chemical accounts travel and settle with the grains.
  for(const [land,sed] of particulate){
   if(eroding){const attachedFraction=land.startsWith('mineral')?ratio*.18:ratio*.45;conversion(o,land,sed,amount(land,i)*attachedFraction);}
   else conversion(o,sed,land,amount(sed,i)*ratio);
  }
  // Lift newly dislodged grains and attached stock from the layer's integrated
  // potential to the hydraulic suspension center. This is energy exchange
  // with the interfacial water/soil thermal node (hydraulic dissipation has
  // already been credited by the water solver, not an external energy source).
  const newBed=bed(i)+(eroding?-mineral:mineral),newSusp=suspendedMass(i)+(eroding?mineral:-mineral)+attachedMass.reduce((sum,name)=>sum+(o[name]??0),0);
  const newPore=pore(i)+(o.bedPoreWater??0)+(o.bedPoreIce??0),dBed=bedPotential(newBed,rock[i],area,newPore)-f.bedSedimentG[i],dSusp=G*Math.max(0,newSusp)*center(i)-f.suspendedSedimentG[i];
  o.bedSedimentG=dBed;o.suspendedSedimentG=dSusp;add(o,p+"H",-(dBed+dSusp));
  reaction(i,o);suspended.add(i);poreTouched.add(i);return mineral;
 }
 function suspensionPotentialSync(cells){
  for(const i of cells){const d=G*suspendedMass(i)*center(i)-f.suspendedSedimentG[i];if(d)reaction(i,{suspendedSedimentG:d,[interfacePool(i)+"H"]:-d});}commit();
 }
  // Pore exchange changes water stocks during a hydrology substep. Reconcile
 // them before the next passive shared-face route, not only at the end of
 // the whole interval. Litter/mineral and aquatic support move together.
 function reconcilePores(){
  if(!poreTouched.size)return;const cells=[...poreTouched];poreTouched.clear();equilibrateBed(cells);
  columns.gravity?.reconcile({only:['surface','pool','root','aquatic','mineral','litter'],heat:'surfaceH',cells});columns.equilibrate?.(cells);
 }
 function beginInterval(dt){
  if(active||!Number.isFinite(dt)||dt<=0)throw Error('Invalid erosion interval');
  active=true;intervalDt=dt;dirty.clear();slopeDirty.clear();poreTouched.clear();intervalHydraulicWork.fill(0);terrain.surfaceShearPa.fill(0);equilibrateBed();stats={detachedKg:0,depositedKg:0,transportedKg:0,exportedKg:0,incorporatedStoneKg:0,incorporatedMortarKg:0,looseEntrainedKg:0,hydraulicWorkJ:0,raindropWorkJ:0,maxShearPa:0,maxHeightChangeM:0,changedCells:[]};
  // Direct rain detachment only when water actually reached exposed soil.
  // Drop terminal velocity (effective moderate rain 5 m/s) gives incident
  // kinetic energy; a small calibrated detachment efficiency and wet/ice
  // cover cap the mass. It never creates rainfall or sediment.
  for(let i=0;i<n;i++){
   const rain=columns.precipitationLiquid?.[i]??0;if(!(rain>0)||liquid(i)<.01||amount('buildingMass',i)>1)continue;
   const depth=liquid(i)/(RHO_W*area),wetShield=Math.exp(-depth/.008),c=cover(i),work=.5*rain*5**2,cap=.0009*work*c.exposed*wetShield;
   const fine=Math.min(f.bedFine[i],cap*.86),coarse=Math.min(f.bedCoarse[i],cap*.14);stats.raindropWorkJ+=work;stats.detachedKg+=transferBed(i,fine,coarse,true);
  }commit();reconcilePores();
 }
 function captureWaterFlux({dt,from,to,waterKg,donorWaterKg,headFrom,headTo,depth}){
  if(!active||!(dt>0)||![to,waterKg,donorWaterKg,headFrom,headTo,depth].every(a=>a?.length===from?.length))throw Error('Invalid accepted hydraulic face flux');
  fluxCells.clear();for(let j=0;j<from.length;j++){
   const a=from[j],b=to[j],m=waterKg[j],water0=donorWaterKg[j],ha=headFrom[j],hb=headTo[j],d=depth[j];
   if(!Number.isInteger(a)||a<0||a>=n||!Number.isInteger(b)||b<BOUNDARY||b>=n||a===b||![m,water0,ha,hb,d].every(Number.isFinite)||m<0||water0<0||d<0||m>water0+1e-8)throw Error('Invalid accepted hydraulic packet');
   if(!(m>0))continue;if(!fluxCells.has(a)){fluxCells.add(a);massFlow[a]=shearMass[a]=hydraulicWork[a]=maxDepth[a]=0;}
   const slope=Math.max(0,(ha-hb)/terrain.cellSizeM),tau=RHO_W*G*d*slope,w=G*m*Math.max(0,ha-hb);
   massFlow[a]+=m;shearMass[a]+=tau*m;hydraulicWork[a]+=w;maxDepth[a]=Math.max(maxDepth[a],d);stats.hydraulicWorkJ+=w;stats.maxShearPa=Math.max(stats.maxShearPa,tau);
  }
  // Shear stress (Pa) is calculated from accepted donor depth and shared
  // hydraulic-head slope. Detachment has a Shields/cohesive threshold, root,
  // litter, foundation and ice protection; finite layer and available
  // hydraulic work cap the mineral mass that can be entrained.
  for(const a of fluxCells){
   const tau=shearMass[a]/massFlow[a];terrain.surfaceShearPa[a]+=tau*dt/intervalDt;intervalHydraulicWork[a]+=hydraulicWork[a];const c=cover(a),fineExcess=Math.max(0,tau-threshold(a,true)),coarseExcess=Math.max(0,tau-threshold(a,false));
   let fine=Math.min(f.bedFine[a],8e-5*dt*area*fineExcess*c.exposed),coarse=Math.min(f.bedCoarse[a],3e-5*dt*area*coarseExcess*c.exposed);
   const total=fine+coarse;if(total<=0)continue;
   const energetic=hydraulicWork[a]*.12/(G*(maxDepth[a]*.5+.003)+.1),capacity=Math.max(0,18*(liquid(a)+massFlow[a])/RHO_W-susp(a)),factor=Math.min(1,energetic/total,capacity/total);fine*=factor;coarse*=factor;stats.detachedKg+=transferBed(a,fine,coarse,true);
  }commit();reconcilePores();
  // Carry the actual mixed suspension with the accepted donor water fraction.
  // Same immutable donor mixture for all face packets; ledger enforces a
  // shared nonnegative factor if roundoff or another packet exhausts a stock.
  const carried=[];
  for(let j=0;j<from.length;j++){
   const a=from[j],b=to[j],m=waterKg[j],v=donorWaterKg[j];if(!(m>0&&v>0&&susp(a)>0))continue;
   let fraction=Math.min(1,m/Math.max(v+amount("poolWater",a),massFlow[a])),mass=suspendedMass(a);
   // A shallow donor may enter a higher bed while water head falls. Bound
   // suspended solids transported uphill by the accepted water's fall work.
   if(b>=0){const rise=Math.max(0,center(b)-center(a)),available=.25*G*m*Math.max(0,headFrom[j]-headTo[j]);if(rise>0&&mass>0)fraction=Math.min(fraction,available/(G*rise*mass));}
   if(!(fraction>0))continue;keys.length=vals.length=0;for(const name of mobile){const q=f[name][a]*fraction;if(q){keys.push(k[name]);vals.push(q);}}
   if(!keys.length)continue;batch.add(a,b,keys,vals,b===BOUNDARY?'sediment-out':null);const kg=susp(a)*fraction;carried.push({a,b,kg});dirty.add(a);if(b>=0){dirty.add(b);suspended.add(b);}
  }
  const factors=commit();if(factors)for(const p of carried){const kg=p.kg*factors[p.a];stats.transportedKg+=kg;if(p.b===BOUNDARY)stats.exportedKg+=kg;}
  // Both grain sizes settle according to depth, grain size and turbulence.
  // Fine particles stay suspended much longer than coarse sand. Dry cells
  // deposit their remaining suspension instead of discarding it.
  for(const i of suspended){
   const s=susp(i);if(!(s>0)){suspended.delete(i);continue;}
   const h=liquid(i)/(RHO_W*area),tau=fluxCells.has(i)?shearMass[i]/massFlow[i]:0,T=columns.local('surface',i).T,viscosity=clamp(1.79e-6*Math.exp(-.032*Math.max(0,T)),.45e-6,2e-6);
   const frac=(grain,fine)=>h<1e-5?1:-Math.expm1(-settlingVelocity(grain,viscosity)*dt/Math.max(.00001,h)*Math.exp(-tau/Math.max(.05,threshold(i,fine))));
   const mFine=f.suspendedFine[i]*frac(SEDIMENT_PHYSICS.fineDiameterM,true),mCoarse=f.suspendedCoarse[i]*frac(SEDIMENT_PHYSICS.coarseDiameterM,false);stats.depositedKg+=transferBed(i,mFine,mCoarse,false);
  }commit();reconcilePores();suspensionPotentialSync(suspended);
 }
  // Local sediment sorting changes only the surficial hydraulic resistance:
 // a Kozeny-Carman diameter-squared ratio referenced to the existing
 // measured/profile-class K. Deep root/vadose/aquifer properties do not
 // spuriously become sand or clay when a thin layer is deposited.
 function texture(i,data=f){
  const effective=(fine,total)=>1/(clamp(fine/Math.max(1e-12,total))/SEDIMENT_PHYSICS.fineDiameterM+(1-clamp(fine/Math.max(1e-12,total)))/SEDIMENT_PHYSICS.coarseDiameterM);
  const m=data.bedFine[i]+data.bedCoarse[i],d=effective(data.bedFine[i],m),d0=effective(geometry.initial.bedFine[i],initialMass(i)),baseK=terrain.hydraulicK?.[i]??1e-5;
  terrain.surfaceGrainM[i]=m>0?d:0;terrain.surfaceHydraulicK[i]=baseK*(m>0?clamp((d/d0)**2,.025,8):.12);
 }
 for(let i=0;i<n;i++)texture(i);
 function updateGeometry(data,all=false){
  const cells=all?Array.from({length:n},(_,i)=>i):dirty,changed=[];slopeDirty.clear();let maximum=0;
  for(const i of cells){texture(i,data);const h=currentElevation(i,data),delta=h-terrain.elevation[i];if(!Number.isFinite(h)||h<rock[i]-1e-9)throw Error('Invalid active-layer geometry');if(delta!==0){terrain.elevation[i]=h;maximum=Math.max(maximum,Math.abs(delta));changed.push(i);slopeDirty.add(i);const p=terrain.cellGrid[i],w=terrain.width,c=p%w;for(const j of [c>0?p-1:-1,c<w-1?p+1:-1,p-w,p+w]){const q=terrain.graph.ids[j];if(q>=0)slopeDirty.add(q);}}}
  for(const i of slopeDirty){const p=terrain.cellGrid[i],w=terrain.width,c=p%w;let m=0;for(const j of [c>0?p-1:-1,c<w-1?p+1:-1,p-w,p+w]){const q=terrain.graph.ids[j];if(q>=0)m=Math.max(m,Math.abs(terrain.elevation[q]-terrain.elevation[i])/terrain.cellSizeM);}if(terrain.slope)terrain.slope[i]=m;}
  if(changed.length||all){let lo=Infinity,hi=-Infinity;for(const h of terrain.elevation){lo=Math.min(lo,h);hi=Math.max(hi,h);}if(terrain.stats){terrain.stats.minElevation=lo;terrain.stats.maxElevation=hi;}revision++;terrain.geometryRevision=revision;}
  return {changed,maximum};
 }
  // Known mineral fragments from item abrasion and mortar flaking retain
 // provenance, thermal and height stores until finite soil incorporation.
 // Unclassified animal detritus contains bones and cannot be assumed to be
 // quartz sand, so it deliberately does not enter these mineral grain pools.
 function incorporateDebris(dt){
  for(let i=0;i<n;i++){
   const stone=amount('stoneWearMass',i),mortar=amount('buildingDebrisMass',i);if(!(stone+mortar>0))continue;
   const contact=interfacePool(i),q=columns.local(contact,i),wet=clamp(liquid(i)/(area*12)+amount('rootWater',i)/(Math.max(1,600*area*(terrain.porosity?.[i]??.43)))*.5),tau=terrain.surfaceShearPa[i],disturbance=clamp((columns.diversity?.soilEngineers[i]??0)/(area*.003)),iceShield=1-.92*clamp(ice(i)/Math.max(.001,liquid(i)+ice(i))),runoff=tau/(1+tau),rain=clamp((columns.precipitationLiquid?.[i]??0)/Math.max(.001,dt/86400*area*10)),d=dt/86400;
   // Finite mixing/fragmentation timescale in days; moist aggregates, actual
   // runoff, rain impact and soil engineering accelerate the incorporation
   // of already-fragmented material; dry immobile coarse debris persists.
   const mStone=stone*(-Math.expm1(-d*iceShield*(.002+.21*wet+.45*runoff+.09*rain+.10*disturbance))),mMortar=mortar*(-Math.expm1(-d*iceShield*(.008+.38*wet+.70*runoff+.17*rain+.18*disturbance))),m=mStone+mMortar;
   if(!(m>0))continue;
   const depth=liquid(i)/(RHO_W*area),mixRoom=Math.max(0,18*liquid(i)/RHO_W-susp(i)),workLimit=intervalHydraulicWork[i]*.025/(G*(depth*.5+.003)+.15),liftedMass=Math.min(m*.85*runoff*(depth>1e-6?1:0),mixRoom,workLimit),suspendShare=liftedMass/m,bedAdded=m-liftedMass,fine=mStone*.30+mMortar*.78,coarse=m-fine,o={};
   for(const [prefix,source,used] of [['stoneWear',stone,mStone],['buildingDebris',mortar,mMortar]]){
    if(!(used>0))continue;const fraction=used/source,h=amount(prefix+'H',i)*fraction,g=amount(prefix+'G',i)*fraction;
    add(o,prefix+'Mass',-used);add(o,prefix+'H',-h);add(o,prefix+'G',-g);
    add(o,'bedSedimentH',h*(1-suspendShare));add(o,'suspendedSedimentH',h*suspendShare);add(o,contact+'H',g);
   }
   add(o,'bedFine',fine*(1-suspendShare));add(o,'bedCoarse',coarse*(1-suspendShare));
   add(o,'suspendedFine',fine*suspendShare);add(o,'suspendedCoarse',coarse*suspendShare);
   const wl=Math.min(amount(contact+'Water',i),q.liquid,bedAdded*PORE_KG_PER_DRY_KG),wh=wl*CP_WATER*q.T;
   conversion(o,contact+'Water','bedPoreWater',wl);conversion(o,contact+'H','bedSedimentH',wh);
   const dBed=bedPotential(bed(i)+bedAdded,rock[i],area,pore(i)+wl)-f.bedSedimentG[i],dSusp=G*(suspendedMass(i)+liftedMass)*center(i)-f.suspendedSedimentG[i];
   add(o,'bedSedimentG',dBed);add(o,'suspendedSedimentG',dSusp);add(o,contact+'H',-(dBed+dSusp));reaction(i,o);
   if(liftedMass>0)suspended.add(i);if(wl>0)poreTouched.add(i);stats.incorporatedStoneKg+=mStone;stats.incorporatedMortarKg+=mMortar;stats.looseEntrainedKg+=liftedMass;stats.depositedKg+=bedAdded;
  }commit();reconcilePores();
 }

 function synchronizeStoneGravity(cells){
  for(const i of cells){const d=G*amount('stoneWearMass',i)*terrain.elevation[i]-amount('stoneWearG',i);if(d)reaction(i,{stoneWearG:d,surfaceH:-d});}commit();
 }
 function restoreHydraulicShear(data){
  if(!data||data.length!==n||Array.from(data).some(t=>!Number.isFinite(t)||t<0))throw Error('Invalid erosion shear checkpoint');terrain.surfaceShearPa.set(data);
 }
 function finishInterval(dt=intervalDt){
  if(!active||!(dt>0)||Math.abs(dt-intervalDt)>1e-9)throw Error('Erosion interval mismatch');incorporateDebris(dt);
  // A surface layer is neither perfectly insulated nor a duplicate thermal
  // reservoir. Couple mineral grains to the adjacent water/substrate heat
  // capacities with a bounded two-node exchange, preserving total energy.
  for(let i=0;i<n;i++){
   const contact=interfacePool(i),surface=columns.local(contact,i),mat=columns.mat[contact]??0,surfaceCapacity=(typeof mat==='number'?mat:mat[i])+CP_WATER*surface.liquid+CP_ICE*surface.ice;
   if(!(surfaceCapacity>0))continue;
   const thermal=bedThermo(i),m=susp(i),k1=thermal.cap,k2=m*CP_SOLID;
   const stoneCap=amount("stoneWearMass",i)*CP_SOLID;let heat=0;const o={};for(const [field,cap,U,T] of [['bedSedimentH',k1,6*area,thermal.T],['suspendedSedimentH',k2,Math.min(100*area,capConductance(m)),k2?f.suspendedSedimentH[i]/k2:0],["stoneWearH",stoneCap,Math.min(area*25,stoneCap/15),stoneCap?f.stoneWearH[i]/stoneCap:0]]){
    if(!(cap>0)||!(U>0))continue;const inv=1/cap+1/surfaceCapacity,q=(surface.T-heat/surfaceCapacity-T)/inv*(-Math.expm1(-U*inv*dt));o[field]=q;heat+=q;
   }if(heat){o[contact+'H']=-heat;reaction(i,o,false);}
  }commit();
  equilibrateBed();const morph=updateGeometry(f);
  // Elevation changes imply real work against gravity, independent of
  // accounting residuals. Recompute all affected geometry-derived stores
  // and exchange the work with the contacting surface/soil heat node.
  synchronizeStoneGravity(dirty);suspensionPotentialSync(dirty);if(dirty.size){columns.gravity?.reconcile({heat:'surfaceH',cells:[...dirty]});columns.equilibrate?.([...dirty]);}
  stats.changedCells=morph.changed;stats.maxHeightChangeM=morph.maximum;stats.geometryRevision=revision;active=false;return stats;
 }
 function capConductance(m){return m*CP_SOLID/30;}
 function restoreGeometry(data,storedRevision=0){
  if(active||data?.bedFine?.length!==n||data?.bedCoarse?.length!==n||!Number.isSafeInteger(storedRevision)||storedRevision<0)throw Error('Invalid erosion checkpoint geometry');
  updateGeometry(data,true);revision=storedRevision;terrain.geometryRevision=revision;dirty.clear();suspended.clear();for(let i=0;i<n;i++)if((data.suspendedFine?.[i]??0)+(data.suspendedCoarse?.[i]??0)>0)suspended.add(i);
 }
 function settleSupport(){suspensionPotentialSync(suspended);if(suspended.size)columns.equilibrate?.([...suspended]);} function audit(){
  let maxElevationError=0,maxGravityError=0,bedKg=0,suspendedKg=0,poreWaterKg=0,stoneWearKg=0,looseMortarKg=0,unclassifiedDetritusKg=0,maxPoreExcessKg=0,maxIncisionM=0,maxDepositionM=0;
  for(let i=0;i<n;i++){maxElevationError=Math.max(maxElevationError,Math.abs(terrain.elevation[i]-currentElevation(i)));maxGravityError=Math.max(maxGravityError,Math.abs(f.bedSedimentG[i]-bedPotential(bed(i),rock[i],area,pore(i))),Math.abs(f.suspendedSedimentG[i]-G*suspendedMass(i)*center(i)),Math.abs(amount("stoneWearG",i)-G*amount("stoneWearMass",i)*terrain.elevation[i]));bedKg+=bed(i);stoneWearKg+=amount("stoneWearMass",i);looseMortarKg+=amount("buildingDebrisMass",i);unclassifiedDetritusKg+=amount("detritusInert",i);suspendedKg+=susp(i);poreWaterKg+=pore(i);maxPoreExcessKg=Math.max(maxPoreExcessKg,pore(i)-bed(i)*PORE_KG_PER_DRY_KG);const d=terrain.elevation[i]-base[i];maxIncisionM=Math.max(maxIncisionM,-d);maxDepositionM=Math.max(maxDepositionM,d);}
  return {bedKg,suspendedKg,poreWaterKg,stoneWearKg,looseMortarKg,unclassifiedDetritusKg,maxPoreExcessKg,maxElevationError,maxGravityError,maxIncisionM,maxDepositionM,geometryRevision:revision};
 }
 function concentration(i){return susp(i)/(Math.max(.001,liquid(i))/RHO_W);}
 return {beginInterval,captureWaterFlux,finishInterval,restoreGeometry,restoreHydraulicShear,settleSupport,audit,concentration,get geometryRevision(){return revision;},get last(){return stats;}};
}
