// One metre finite-volume surface and unconfined groundwater routing. The
// shared-face potential packet is evaluated at the arithmetic mean hydraulic
// head; its remaining local gravitational work becomes heat. Donor/receiver
// bound prevents the discrete pressure work from making energy uphill.
// No forced inlet or artificial recovery reservoir.
import {createFluxBatch,BOUNDARY} from "./island-control-volume.js?v=0.0.2.0";
import {GRAVITY} from "./island-terrain-energy.js?v=0.0.2.0";
import {AQUATIC_TRANSPORT_FIELDS,AQUATIC_MASS_FIELDS} from './island-regional-foodweb.js?v=0.0.2.0';
import {LAKE_TOP_SOLUTES,LAKE_DEEP_SOLUTES,LAKE_SUBSURFACE_SOLUTES,LAKE_TOP_EXTRA_MASS,LAKE_AQUIFER_MASS} from "./island-regional-lake.js?v=0.0.2.0";
import {HYDRAULIC_PROFILE,MATRIC_FIELDS,createMatricEnergy,mualemConductivity,matricHead,boundedHeadFlux,greenAmptAccepted} from "./island-soil-hydraulics.js?v=0.0.2.0";
const RHO=1000,CP=4186,clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export function createRegionalHydrology({columns,schema,terrain,foodWeb=false,erosion=null}){
 const {ledger,gravity,local,area}=columns;if(!gravity||terrain.count!==ledger.fields.surfaceWater.length)throw Error("Geometry-linked water ledger required");
 const f=ledger.fields,k=Object.fromEntries(schema.map((v,i)=>[v.name,i])),g=terrain.graph,n=terrain.count,geometry=gravity.geometry,batch=createFluxBatch(schema.length,Math.max(64,n*2),Math.max(128,n*6)),head=new Float64Array(n),temp=new Float64Array(n),touched=new Uint8Array(n),affected=[];
 const topMobile=foodWeb?[...AQUATIC_TRANSPORT_FIELDS,...LAKE_TOP_SOLUTES.slice(5)]:[],topMass=new Set([...AQUATIC_MASS_FIELDS,...LAKE_TOP_EXTRA_MASS]),aqMobile=foodWeb?LAKE_SUBSURFACE_SOLUTES.aquifer:[],aqMass=new Set(LAKE_AQUIFER_MASS),keys=[0,0,0],q=[0,0,0],moveKeys=[0,0,0,0],moveQ=[0,0,0,0];
 const profile=HYDRAULIC_PROFILE,matric=columns.matric??createMatricEnergy({ledger,schema,area,porosity:terrain.porosity}),frontWater=new Float64Array(n),frontTheta=new Float64Array(n),frontActive=new Uint8Array(n);
 // Restore the old clayey lake-bed resistance (0.30 m, 2e-8 m/s).
 // Dynamic active mineral thickness & its measured grain/K ratio are in series
 // with 0.12 m of underlying consolidated low-permeability sediment. Both
 // infiltration and groundwater discharge use this same physical resistance.
 function lakeBedResistance(i){const activeMass=(f.bedFine?.[i]??0)+(f.bedCoarse?.[i]??0),actualBed=erosion?activeMass/(1350*area):.18,ratio=clamp((terrain.surfaceHydraulicK?.[i]??terrain.hydraulicK[i])/Math.max(1e-12,terrain.hydraulicK[i]),.025,8),iceFactor=1/(Math.max(.001,1-(f.bedPoreIce?.[i]??0)/Math.max(1,(f.bedPoreWater?.[i]??0)+(f.bedPoreIce?.[i]??0)))**4);return (.12/2e-8+actualBed/(2e-8*ratio))*iceFactor;}
 const commit=()=>{const result=batch.view().size?ledger.stepBatch(batch):null;batch.reset();return result;};
 function route(p,dt,{open=true}={}){
  if(!["surface","aquifer"].includes(p)||!Number.isFinite(dt)||dt<=0)throw Error("Invalid hydraulic interval");
  const water=f[p+"Water"],ice=f[p+"Ice"],aquifer=p==="aquifer",storage=area*(aquifer?geometry.aquiferYield:1),spacing=terrain.cellSizeM,base=aquifer?geometry.subsurfaceElevation:geometry.elevation,lower=i=>aquifer?0:(f.poolWater[i]+f.poolIce[i]),mobile=aquifer?aqMobile:topMobile,massSet=aquifer?aqMass:topMass,mobileIndices=mobile.map(name=>k[name]),fluxes=[];
  touched.fill(0);affected.length=0;for(let i=0;i<n;i++){head[i]=base[i]-(aquifer?3:0)+(water[i]+ice[i]+lower(i))/(RHO*storage);if(water[i]>1e-8)temp[i]=local(p,i).T;}
  keys.length=q.length=3;keys[0]=k[p+"Water"];keys[1]=k[p+"H"];keys[2]=k[p+"G"];let transferred=0,runoff=0,requested=0;
  function packet(a,b,externalHead,side){
    const difference=head[a]-(b<0?externalHead:head[b]);if(difference<=1e-10||water[a]<=1e-8)return;
    const depth=(water[a]+(aquifer?0:f.poolWater[a]))/(RHO*storage),gradient=difference/spacing,wetRough=.033+.055*clamp(((f.plantC[a]??0)+(columns.diversity?.landPlants[a]??0))/1.2,0,1)+(ice[a]>0?.035:0),raw=aquifer?RHO*terrain.hydraulicK[a]*(1.6*spacing)*gradient*dt:RHO*depth**(5/3)*spacing*Math.sqrt(gradient)*dt/ wetRough;
    const m=Math.min(water[a]/4,RHO*storage*difference/8,raw);requested+=raw;if(m<=1e-10)return;
    const toHead=b<0?externalHead:head[b],faceHead=(head[a]+toHead)*.5;
    q[0]=m;q[1]=CP*temp[a]*m;q[2]=GRAVITY*faceHead*m;keys.length=q.length=3;
    if(foodWeb){let carried=0;for(let j=0;j<mobile.length;j++){const name=mobile[j],frac=m/water[a]*(name.startsWith("prey")?.30:1),amount=f[name][a]*frac;if(!amount)continue;keys.push(mobileIndices[j]);q.push(amount);if(massSet.has(name))carried+=amount;}if(carried){const center=i=>base[i]-(aquifer?3:0)+(lower(i)+(water[i]+ice[i])/2)/(RHO*storage),destCenter=b<0?externalHead:center(b),sourceCenter=center(a);keys.push(k[aquifer?"aquiferSoluteG":"aquaticG"]);q.push(GRAVITY*carried*(sourceCenter+destCenter)*.5);}}
    batch.add(a,b,keys,q,b<0?(aquifer?"groundwater-out":"surface-out"):null);fluxes.push([a,b,m,water[a],head[a],toHead,depth]);if(!touched[a]){touched[a]=1;affected.push(a);}if(b>=0&&!touched[b]){touched[b]=1;affected.push(b);}transferred+=m;if(b<0)runoff+=m;
  }
  for(let j=0;j<g.from.length;j++){const a=g.from[j],b=g.to[j];if(head[a]>head[b])packet(a,b,0,0);else if(head[b]>head[a])packet(b,a,0,0);}
  if(open)for(let j=0;j<g.boundaryCells.length;j++){const a=g.boundaryCells[j];packet(a,BOUNDARY,Math.min(0,base[a]-(aquifer?3:0)),g.boundarySides[j]);}
  const factors=commit(),actualFlux=Float64Array.from(fluxes,r=>r[2]*(factors?.[r[0]]??1));if(factors){transferred=0;runoff=0;for(let j=0;j<fluxes.length;j++){transferred+=actualFlux[j];if(fluxes[j][1]<0)runoff+=actualFlux[j];}}const work=gravity.reconcile({only:[p],passive:true,heat:p+"H",cells:affected});if(foodWeb)gravity.reconcile({only:[aquifer?"aquiferSolute":"aquatic"],heat:p+"H",cells:affected});
  if(erosion&&!aquifer){const at=(j,integer=false)=>integer?Int32Array.from(fluxes,r=>r[j]):Float64Array.from(fluxes,r=>r[j]);erosion.captureWaterFlux({dt,from:at(0,true),to:at(1,true),waterKg:actualFlux,donorWaterKg:at(3),headFrom:at(4),headTo:at(5),depth:at(6)});}
  if(!aquifer)columns.lake?.rebalance(affected);
  return {transferredKg:transferred,runoffKg:runoff,frictionHeatJ:-work.netWork,requestedKg:requested,limitedFraction:requested?transferred/requested:1};
 }
 // Matric energy and gravity are integrated from the same hydraulic
 // head potential, and each interface is bounded by its first equilibrium.
 // The hydraulic packet carries donor sensible enthalpy and dissolved
 // concentrations, then the actual potential drop is exchanged as heat.
 function vertical(dt){
  if(!Number.isFinite(dt)||dt<=0)throw Error("Invalid vertical interval");
  matric.reconcile();let infiltration=0,percolation=0,capillaryKg=0,rootRechargeKg=0,tableRechargeKg=0,gravityWorkJ=0,matricWorkJ=0,dissipatedJ=0,maxPotentialRiseJ=0;
  const totalDepth=i=>(f.surfaceWater[i]+f.surfaceIce[i]+f.poolWater[i]+f.poolIce[i])/(RHO*area),aqStorage=RHO*area*geometry.aquiferYield,aqCapacity=profile.aquiferDepth*aqStorage,
   Ksat=i=>(terrain.hydraulicK[i]??0)*(1+.30*clamp((columns.diversity?.soilEngineers[i]??0)/.003,0,1)),
   base=i=>geometry.subsurfaceElevation[i],
   soilHead=(p,i,m=f[p+"Water"][i])=>base(i)-(p==="root"?profile.rootCenter:profile.vadoseCenter)+matric.state(p,i,m).pressureHeadM,
   aqHead=(i,m=f.aquiferWater[i])=>base(i)-profile.aquiferBottom+(m+f.aquiferIce[i])/aqStorage,
   waterPotential=(i,media)=>media.reduce((v,p)=>v+geometry.value(f,i,p),0),
   storedMatric=(i,media)=>media.reduce((v,p)=>v+(p==="root"||p==="vadose"?f[p+"Matric"][i]:0),0),
   currentMatric=(i,media)=>media.reduce((v,p)=>v+(p==="root"||p==="vadose"?matric.state(p,i).matricEnergyJ:0),0);
  function addTransfer(i,donor,dest,m,fromSolutes,toSolutes){
    const a=f[donor+"Water"][i],h=donor==="pool"&&m>=a&&f.poolIce[i]===0?f.poolH[i]:CP*local(donor,i).T*m;
    moveKeys.length=moveQ.length=4;moveKeys[0]=k[donor+"Water"];moveKeys[1]=k[dest+"Water"];moveKeys[2]=k[donor+"H"];moveKeys[3]=k[dest+"H"];moveQ[0]=-m;moveQ[1]=m;moveQ[2]=-h;moveQ[3]=h;
    if(foodWeb&&a>0){for(let j=0;j<fromSolutes.length;j++){const src=fromSolutes[j],dst=toSolutes[j];let q=f[src][i]*m/a;
      // Mineral P partly sorbed; only dissolved mobile fraction is advected.
      if(donor==="root"&&src==="mineralP")q=Math.min(q,m/1000*.0005);if(donor==="root"&&src==="mineralN")q=Math.min(q,m/1000*.05);
      if(q){moveKeys.push(k[src],k[dst]);moveQ.push(-q,q);}}}
    batch.add(i,i,moveKeys,moveQ);
  }
  function finish(packets,media,soluteMedia,heat){
   if(!packets.length)return [];
   const factors=commit(),accepted=packets.map(x=>x.m*factors[x.i]),cells=packets.map(x=>x.i);
   // Independently compare each cell's *actual* potential change after the
   // limiter. No tolerance loosening and no global residual compensation.
   for(let j=0;j<packets.length;j++){const x=packets[j],a=waterPotential(x.i,media)-x.g0,b=currentMatric(x.i,media)-x.m0,rise=a+b,tol=1e-7+8*Number.EPSILON*(Math.abs(x.g0)+Math.abs(x.m0));if(rise>tol)throw Error("Darcy transfer ascended hydraulic free-energy potential "+rise);gravityWorkJ+=a;matricWorkJ+=b;dissipatedJ-=rise;maxPotentialRiseJ=Math.max(maxPotentialRiseJ,rise);}
   gravity.reconcile({only:media,heat,cells});matric.reconcile(cells);
   if(foodWeb)gravity.reconcile({only:soluteMedia,heat,cells});
   columns.equilibrate(cells);return accepted;
  }
  // A ponded wetting front carries cumulative accepted infiltration (m water),
  // not a second water stock. A dry spell recedes the front only by observed
  // root drainage/evaporation relative to its event-start moisture.
  {
   const packets=[],media=["surface","pool","root"];
   for(let i=0;i<n;i++){
    const donor=f.poolWater[i]>1e-10?"pool":"surface",a=f[donor+"Water"][i],r=f.rootWater[i],ice=f.rootIce[i],rhoDepth=RHO*area*profile.rootDepth,theta=r/rhoDepth,
      st=matric.state("root",i,r,ice),sHead=geometry.elevation[i]+totalDepth(i),rootHead=soilHead("root",i,r);
    if(frontActive[i]){frontWater[i]=Math.min(frontWater[i],Math.max(0,(theta-frontTheta[i])*profile.rootDepth));if(frontWater[i]<1e-10&&a<=1e-10)frontActive[i]=0;}
    if(!(a>1e-10&&st.availableKg>1e-10&&sHead>rootHead+1e-10))continue;
    if(!frontActive[i]){frontActive[i]=1;frontTheta[i]=theta;frontWater[i]=0;}
    const Ks=(terrain.surfaceHydraulicK?.[i]??terrain.hydraulicK[i])*(1+.30*clamp((columns.diversity?.soilEngineers[i]??0)/.003,0,1))*(terrain.poolCover[i]?.18:1)*st.freezeImpedance,
      deficit=Math.max(0,terrain.porosity[i]-ice/rhoDepth-frontTheta[i]),suction=-matricHead((1+st.effectiveSaturation)/2),drive=(suction+totalDepth(i))*deficit,
      bedLimit=terrain.poolCover[i]?RHO*area*dt*Math.min(sHead-rootHead,totalDepth(i)+.30)/lakeBedResistance(i):Infinity,
      green=RHO*area*greenAmptAccepted({frontM:frontWater[i],capillaryDriveM:drive,conductivityMS:Ks,seconds:dt,maxM:Math.min(a,st.availableKg,bedLimit)/(RHO*area)}),
      gap=q=>sHead-q/(RHO*area)-soilHead("root",i,r+q);
    if(!(green>1e-10))continue;
    const h=gap(0),m=boundedHeadFlux({gap,conductivityMS:green*profile.rootCenter/(RHO*area*dt*h),distanceM:profile.rootCenter,areaM2:area,seconds:dt,minKg:0,maxKg:green});
    if(!(m>1e-10))continue;
    const g0=waterPotential(i,media),m0=storedMatric(i,media),src=donor==="pool"?LAKE_DEEP_SOLUTES:LAKE_TOP_SOLUTES;addTransfer(i,donor,"root",m,src,LAKE_SUBSURFACE_SOLUTES.root);packets.push({i,m,g0,m0});
   }
   const accepted=finish(packets,media,["aquatic","microbe","mineral"],"rootH");for(let j=0;j<packets.length;j++){const m=accepted[j];infiltration+=m;frontWater[packets[j].i]+=m/(RHO*area);}
   columns.lake?.rebalance(packets.map(x=>x.i));
  }
  // Root midpoint (-0.3 m) ↔ vadose midpoint (-1.0 m); matric suction and
  // gravity can oppose each other. Use midpoint relative conductivity
  // (wetting front can enter a dry receiving pore), with connected ice factor.
  {
   const packets=[],media=["root","vadose"],distance=profile.vadoseCenter-profile.rootCenter;
   for(let i=0;i<n;i++){const a=f.rootWater[i],b=f.vadoseWater[i],r=matric.state("root",i),v=matric.state("vadose",i),gap=q=>soilHead("root",i,a-q)-soilHead("vadose",i,b+q),
     down=Math.min(Math.max(0,a-r.residualKg),v.availableKg),up=Math.min(Math.max(0,b-v.residualKg),r.availableKg),
     K=Ksat(i)*mualemConductivity((r.effectiveSaturation+v.effectiveSaturation)/2)*r.freezeImpedance*v.freezeImpedance,
     q=boundedHeadFlux({gap,conductivityMS:K,distanceM:distance,areaM2:area,seconds:dt,minKg:-up,maxKg:down});
    if(Math.abs(q)<=1e-10)continue;const src=q>0?"root":"vadose",dest=q>0?"vadose":"root",m=Math.abs(q),g0=waterPotential(i,media),m0=storedMatric(i,media);
    addTransfer(i,src,dest,m,LAKE_SUBSURFACE_SOLUTES[src],LAKE_SUBSURFACE_SOLUTES[dest]);packets.push({i,m,g0,m0,sign:q>0?1:-1});
   }
   const accepted=finish(packets,media,["microbe","mineral","vadoseSolute"],"vadoseH");for(let j=0;j<packets.length;j++){const m=accepted[j];if(packets[j].sign>0){percolation+=m;rootRechargeKg+=m;}else capillaryKg+=m;}
  }
  // Vadose midpoint ↔ saturated water table. As the table rises the actual
  // distance and pressure head change; finite specific yield sets capacity.
  {
   const packets=[],media=["vadose","aquifer"];
   for(let i=0;i<n;i++){const a=f.vadoseWater[i],b=f.aquiferWater[i],ice=f.aquiferIce[i],v=matric.state("vadose",i),gap=q=>soilHead("vadose",i,a-q)-aqHead(i,b+q),
     down=Math.min(Math.max(0,a-v.residualKg),Math.max(0,aqCapacity-b-ice)),up=Math.min(b,v.availableKg),dist=Math.max(.10,Math.abs(base(i)-profile.vadoseCenter-aqHead(i,b))),
     K=Ksat(i)*mualemConductivity((v.effectiveSaturation+1)/2)*v.freezeImpedance*(1-clamp(ice/Math.max(1,aqCapacity),0,1))**4,
     q=boundedHeadFlux({gap,conductivityMS:K,distanceM:dist,areaM2:area,seconds:dt,minKg:-up,maxKg:down});
    if(Math.abs(q)<=1e-10)continue;const src=q>0?"vadose":"aquifer",dest=q>0?"aquifer":"vadose",m=Math.abs(q),g0=waterPotential(i,media),m0=storedMatric(i,media);
    addTransfer(i,src,dest,m,LAKE_SUBSURFACE_SOLUTES[src],LAKE_SUBSURFACE_SOLUTES[dest]);packets.push({i,m,g0,m0,sign:q>0?1:-1});
   }
   const accepted=finish(packets,media,["vadoseSolute","aquiferSolute"],"aquiferH");for(let j=0;j<packets.length;j++){const m=accepted[j];if(packets[j].sign>0){percolation+=m;tableRechargeKg+=m;}else capillaryKg+=m;}
  }
  return {infiltrationKg:infiltration,percolationKg:percolation,capillaryKg,rootRechargeKg,tableRechargeKg,gravityWorkJ,matricWorkJ,dissipatedJ,maxPotentialRiseJ};
 }
 function save(){const rows=[];for(let i=0;i<n;i++)if(frontActive[i])rows.push([i,frontTheta[i],frontWater[i]]);return {version:1,rows};}
 function restore(s){if(s?.version!==1||!Array.isArray(s.rows))throw Error("Invalid wetting-front checkpoint");frontActive.fill(0);frontTheta.fill(0);frontWater.fill(0);let previous=-1;for(const row of s.rows){const [i,theta,x]=row??[];if(!Number.isSafeInteger(i)||i<=previous||i>=n||!Number.isFinite(theta)||theta<0||theta>1||!Number.isFinite(x)||x<0||x>profile.rootDepth)throw Error("Invalid wetting-front state");previous=i;frontActive[i]=1;frontTheta[i]=theta;frontWater[i]=x;}}
 function baseflow(dt){
   let proposed=0;const affected=[],packets=[];
   // A saturated aquifer can discharge into a low basin or emerging spring.
   // Compare actual hydraulic heads, including aquifer specific yield and
   // both water layers. If not hydraulically connected, no imposed inflow.
   for(let i=0;i<n;i++){
     const source=f.aquiferWater[i],ice=f.aquiferIce[i],depth=(f.surfaceWater[i]+f.surfaceIce[i]+f.poolWater[i]+f.poolIce[i])/(RHO*area),aqHead=geometry.subsurfaceElevation[i]-3+(source+ice)/(RHO*area*geometry.aquiferYield),sHead=geometry.elevation[i]+depth,dh=aqHead-sHead;
     if(!(source>0&&dh>1e-9))continue;
     const rootSat=(f.rootWater[i]+f.rootIce[i])/Math.max(1,.6*area*RHO*terrain.porosity[i]),vadoseSat=(f.vadoseWater[i]+f.vadoseIce[i])/Math.max(1,.8*area*RHO*terrain.porosity[i]),connected=terrain.poolCover[i]||Math.min(rootSat,vadoseSat)>.85;if(!connected)continue;
     const K=(terrain.surfaceHydraulicK?.[i]??terrain.hydraulicK[i])*(terrain.poolCover[i]?.18:1)*(1-clamp(ice/(source+ice),0,1))**3,dest=f.poolWater[i]>.001?"pool":"surface",
       resistance=terrain.poolCover[i]?lakeBedResistance(i)+1.5/Math.max(1e-12,terrain.hydraulicK[i]):2.5/Math.max(1e-12,K),
       m=Math.min(source/4,RHO*area*geometry.aquiferYield*dh/4,RHO*area*dt*dh/resistance);if(!(m>1e-10))continue;
     const h=m*CP*local("aquifer",i).T,src=LAKE_SUBSURFACE_SOLUTES.aquifer,dst=dest==="pool"?LAKE_DEEP_SOLUTES:LAKE_TOP_SOLUTES;
     moveKeys.length=moveQ.length=4;moveKeys[0]=k.aquiferWater;moveKeys[1]=k[dest+"Water"];moveKeys[2]=k.aquiferH;moveKeys[3]=k[dest+"H"];moveQ[0]=-m;moveQ[1]=m;moveQ[2]=-h;moveQ[3]=h;
     if(foodWeb)for(let j=0;j<src.length;j++){const q=f[src[j]][i]*m/source;if(q){moveKeys.push(k[src[j]],k[dst[j]]);moveQ.push(-q,q);}}
     batch.add(i,i,moveKeys,moveQ);affected.push(i);packets.push([i,m]);proposed+=m;
   }
   if(!affected.length)return {baseflowKg:0,proposedKg:0};
   const scales=commit(),accepted=packets.reduce((sum,[i,m])=>sum+m*scales[i],0);
   gravity.reconcile({only:["surface","pool","aquifer"],passive:true,heat:"surfaceH",cells:affected});if(foodWeb)gravity.reconcile({only:["aquatic","aquiferSolute"],heat:"surfaceH",cells:affected});columns.lake?.rebalance(affected);
   return {baseflowKg:accepted,proposedKg:proposed};
 }
 function step(dt,{open=true,surfaceSubsteps=1}={}){
   if(!Number.isSafeInteger(surfaceSubsteps)||surfaceSubsteps<1||surfaceSubsteps>240)throw Error("Invalid runoff substeps");
   const a=vertical(dt),surface={transferredKg:0,runoffKg:0,frictionHeatJ:0,requestedKg:0};
   for(let n=0;n<surfaceSubsteps;n++){const r=route("surface",dt/surfaceSubsteps,{open});for(const k of Object.keys(surface))surface[k]+=r[k];}
   surface.substeps=surfaceSubsteps;surface.intervalSeconds=dt/surfaceSubsteps;surface.limitedFraction=surface.requestedKg?surface.transferredKg/surface.requestedKg:1;const groundwater=route("aquifer",dt,{open}),up=baseflow(dt);columns.equilibrate();return {...a,...up,surface,groundwater};
 }
 return {route,vertical,baseflow,step,save,restore,reconcileMatric:cells=>matric.reconcile(cells),auditMatric:()=>matric.audit()};
}
