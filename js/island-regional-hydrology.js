// One metre finite-volume surface and unconfined groundwater routing. The
// shared-face potential packet is evaluated at the arithmetic mean hydraulic
// head; its remaining local gravitational work becomes heat. Donor/receiver
// bound prevents the discrete pressure work from making energy uphill.
// No forced inlet or artificial recovery reservoir.
import {createFluxBatch,BOUNDARY} from "./island-control-volume.js?v=control-1";
import {GRAVITY} from "./island-terrain-energy.js?v=control-1";
import {AQUATIC_TRANSPORT_FIELDS,AQUATIC_MASS_FIELDS} from './island-regional-foodweb.js?v=control-1';
const RHO=1000,CP=4186,clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export function createRegionalHydrology({columns,schema,terrain,foodWeb=false}){
 const {ledger,gravity,local,area}=columns;if(!gravity||terrain.count!==ledger.fields.surfaceWater.length)throw Error("Geometry-linked water ledger required");
 const f=ledger.fields,k=Object.fromEntries(schema.map((v,i)=>[v.name,i])),g=terrain.graph,n=terrain.count,geometry=gravity.geometry,batch=createFluxBatch(schema.length,Math.max(64,n*2),Math.max(128,n*6)),head=new Float64Array(n),temp=new Float64Array(n),touched=new Uint8Array(n),affected=[];
 const mobile=foodWeb?AQUATIC_TRANSPORT_FIELDS:[],massSet=new Set(AQUATIC_MASS_FIELDS),mobileIndices=mobile.map(name=>k[name]),keys=[0,0,0],q=[0,0,0],moveKeys=[0,0,0,0],moveQ=[0,0,0,0];
 const commit=()=>{if(batch.view().size)ledger.stepBatch(batch);batch.reset();};
 function route(p,dt,{open=true}={}){
  if(!["surface","aquifer"].includes(p)||!Number.isFinite(dt)||dt<=0)throw Error("Invalid hydraulic interval");
  const water=f[p+"Water"],ice=f[p+"Ice"],aquifer=p==="aquifer",storage=area*(aquifer?geometry.aquiferYield:1),spacing=terrain.cellSizeM,base=geometry.elevation;
  touched.fill(0);affected.length=0;for(let i=0;i<n;i++){head[i]=base[i]-(aquifer?3:0)+(water[i]+ice[i])/(RHO*storage);if(water[i]>1e-8)temp[i]=local(p,i).T;}
  keys.length=q.length=3;keys[0]=k[p+"Water"];keys[1]=k[p+"H"];keys[2]=k[p+"G"];let transferred=0,runoff=0,requested=0;
  function packet(a,b,externalHead,side){
    const difference=head[a]-(b<0?externalHead:head[b]);if(difference<=1e-10||water[a]<=1e-8)return;
    const depth=water[a]/(RHO*storage),gradient=difference/spacing,wetRough=.033+.055*clamp(((f.plantC[a]??0)+(columns.diversity?.landPlants[a]??0))/1.2,0,1)+(ice[a]>0?.035:0),raw=aquifer?RHO*terrain.hydraulicK[a]*(1.6*spacing)*gradient*dt:RHO*depth**(5/3)*spacing*Math.sqrt(gradient)*dt/ wetRough;
    const m=Math.min(water[a]/4,RHO*storage*difference/8,raw);requested+=raw;if(m<=1e-10)return;
    const toHead=b<0?externalHead:head[b],faceHead=(head[a]+toHead)*.5;
    q[0]=m;q[1]=CP*temp[a]*m;q[2]=GRAVITY*faceHead*m;keys.length=q.length=3;
    if(foodWeb&&!aquifer){let carried=0;for(let j=0;j<mobile.length;j++){const name=mobile[j],frac=m/water[a]*(name.startsWith("prey")?.30:1),amount=f[name][a]*frac;if(!amount)continue;keys.push(mobileIndices[j]);q.push(amount);if(massSet.has(name))carried+=amount;}if(carried){const destCenter=b<0?externalHead:base[b]+(water[b]+ice[b])/(2*RHO*storage),sourceCenter=base[a]+(water[a]+ice[a])/(2*RHO*storage);keys.push(k.aquaticG);q.push(GRAVITY*carried*(sourceCenter+destCenter)*.5);}}
    batch.add(a,b,keys,q,b<0?(aquifer?"groundwater-out":"surface-out"):null);if(!touched[a]){touched[a]=1;affected.push(a);}if(b>=0&&!touched[b]){touched[b]=1;affected.push(b);}transferred+=m;if(b<0)runoff+=m;
  }
  for(let j=0;j<g.from.length;j++){const a=g.from[j],b=g.to[j];if(head[a]>head[b])packet(a,b,0,0);else if(head[b]>head[a])packet(b,a,0,0);}
  if(open)for(let j=0;j<g.boundaryCells.length;j++){const a=g.boundaryCells[j];packet(a,BOUNDARY,Math.min(0,base[a]-(aquifer?3:0)),g.boundarySides[j]);}
  commit();const work=gravity.reconcile({only:[p],passive:true,heat:p+"H",cells:affected});if(foodWeb&&!aquifer)gravity.reconcile({only:["aquatic"],heat:"surfaceH",cells:affected});return {transferredKg:transferred,runoffKg:runoff,frictionHeatJ:-work.netWork,requestedKg:requested,limitedFraction:requested?transferred/requested:1};
 }
 function vertical(dt){
  if(!Number.isFinite(dt)||dt<=0)throw Error("Invalid vertical interval");
  const layers=["surface","root","vadose","aquifer"],capacity=[0,.6,.8,1.6];let infiltration=0,percolation=0;
  // Consecutive compartments have physically known depth/available pore
  // capacity, one batch per interface. Unsaturated hydraulic conductivity
  // decreases with effective saturation; ice reduces connected liquid.
  for(let j=0;j<3;j++){
    const from=layers[j],to=layers[j+1];moveKeys.length=moveQ.length=4;moveKeys[0]=k[from+"Water"];moveKeys[1]=k[to+"Water"];moveKeys[2]=k[from+"H"];moveKeys[3]=k[to+"H"];
    for(let i=0;i<n;i++){
      const a=f[from+"Water"][i],b=f[to+"Water"][i]+f[to+"Ice"][i],cap=capacity[j+1]*area*RHO*(to==="aquifer"?geometry.aquiferYield:terrain.porosity[i]);
      const donorCap=j===0?Math.max(a,1):capacity[j]*area*RHO*terrain.porosity[i],saturation=clamp(a/Math.max(1,donorCap),0,1),limit=j===0?a:Math.max(0,a-.50*donorCap),frozen=f[to+"Ice"][i]/Math.max(1,cap),K=terrain.hydraulicK[i]*(1+.30*clamp((columns.diversity?.soilEngineers[i]??0)/.003,0,1))*(j===0&&terrain.poolCover[i]?.18:1)*(1-frozen)**3*(j===0?1:saturation**3);
      const mass=Math.min(limit,Math.max(0,cap-b),RHO*K*area*dt);if(mass<=1e-10)continue;const h=CP*local(from,i).T*mass;
      moveQ[0]=-mass;moveQ[1]=mass;moveQ[2]=-h;moveQ[3]=h;moveKeys.length=moveQ.length=4;if(foodWeb&&j===0&&a>0){for(const [src,dst] of [["waterN","mineralN"],["waterP","mineralP"],["waterC","soilDIC"],["waterCO2O","soilCO2O"],["waterO2","soilO2"]]){const q=f[src][i]*mass/a;if(q){moveKeys.push(k[src],k[dst]);moveQ.push(-q,q);}}}batch.add(i,i,moveKeys,moveQ);if(j===0)infiltration+=mass;else percolation+=mass;
    }
    commit();gravity.reconcile({only:[from,to],passive:true,heat:to+"H"});if(foodWeb&&j===0)gravity.reconcile({only:["aquatic","microbe","mineral"],heat:"rootH"});
  }
  return {infiltrationKg:infiltration,percolationKg:percolation};
 }
 function step(dt,{open=true,surfaceSubsteps=1}={}){
   if(!Number.isSafeInteger(surfaceSubsteps)||surfaceSubsteps<1||surfaceSubsteps>240)throw Error("Invalid runoff substeps");
   const a=vertical(dt),surface={transferredKg:0,runoffKg:0,frictionHeatJ:0,requestedKg:0};
   for(let n=0;n<surfaceSubsteps;n++){const r=route("surface",dt/surfaceSubsteps,{open});for(const k of Object.keys(surface))surface[k]+=r[k];}
   surface.substeps=surfaceSubsteps;surface.intervalSeconds=dt/surfaceSubsteps;surface.limitedFraction=surface.requestedKg?surface.transferredKg/surface.requestedKg:1;const groundwater=route("aquifer",dt,{open});columns.equilibrate();return {...a,surface,groundwater};
 }
 return {route,vertical,step};
}
