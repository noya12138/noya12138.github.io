// Small solid objects with SI gravity, resolved impact restitution, Coulomb
// tangential friction, terrain-supported rest and floating light material.
// Discrete energy loss is independently checked against contact work. The
// regional scene uses a dimensional reduced-order sphere/contact solver.
import {createFluxBatch,BOUNDARY} from "./island-control-volume.js?v=0.0.3.0";
import {GRAVITY} from "./island-terrain-energy.js?v=0.0.3.0";
import {ITEM_MATERIALS,newMaterial,itemMass,itemMatrixCapacity,itemPhase,materialCapacity,updateMaterialShape,phaseFatigue,impactResponse,wearFraction,contactOffset,buoyantDraft} from "./island-item-material.js?v=0.0.3.0";
const KEYS=[["itemMass","solidMass"],["itemC","carbon"],["itemWE","water"],["itemN","nitrogen"],["itemP","phosphorus"],["itemChemical","energy"],["itemH","energy",1],["itemG","energy",1],["itemK","energy"],["itemPx","momentumX",1],["itemPz","momentumZ",1],["itemLiquid","water"],["itemIce","water"],["itemFracture","energy"]];
export const ITEM_FIELDS=Object.freeze(KEYS.map(([name,group,signed])=>({name,group,...(signed?{nonnegative:false}:{})})));
const names=KEYS.map(v=>v[0]),mass=itemMass,sq=v=>v[0]**2+v[1]**2+v[2]**2,clamp=(a,l,h)=>Math.min(h,Math.max(l,a));
export function regionGroundSampler(t){
 const w=t.width,h=t.height,row=w+1,z=new Float32Array((w+1)*(h+1)),count=new Uint8Array(z.length);
 for(let i=0;i<t.count;i++){const p=t.cellGrid[i],j=Math.floor(p/w)*row+p%w;for(const c of [j,j+1,j+row,j+row+1]){z[c]+=t.elevation[i];count[c]++;}}
 for(let i=0;i<z.length;i++)z[i]=count[i]?z[i]/count[i]:0;
 function sample(x,y){const xx=x+w/2,zz=y+h/2,c=Math.floor(xx),r=Math.floor(zz);if(c<0||c>=w||r<0||r>=h)return null;const cell=t.graph.ids[r*w+c];if(cell<0)return null;const a=r*row+c,b=a+1,d=a+row,e=d+1,u=xx-c,v=zz-r;
  const slopeX=u+v<=1?z[b]-z[a]:z[e]-z[d],slopeZ=u+v<=1?z[d]-z[a]:z[e]-z[b],height=u+v<=1?z[a]+slopeX*u+slopeZ*v:z[e]-slopeX*(1-u)-slopeZ*(1-v),len=Math.hypot(slopeX,1,slopeZ);
  return {cell,height,normal:[-slopeX/len,1/len,-slopeZ/len],slope:Math.hypot(slopeX,slopeZ)};
 }return sample;
}
export function createRegionalItems({terrain,columns,schema,agents,buildings=null}){
 const f=columns.ledger.fields,k=Object.fromEntries(schema.map((v,i)=>[v.name,i])),batch=createFluxBatch(schema.length,256,2048),items=[],histories=new Map();let serial=0,time=0,groundRevision=terrain.geometryRevision??0,groundSample=regionGroundSampler(terrain);
 function refreshTerrain(){groundSample=regionGroundSampler(terrain);groundRevision=terrain.geometryRevision??0;}
 function sampler(x,z){if((terrain.geometryRevision??0)!==groundRevision)refreshTerrain();return groundSample(x,z);}
 function packet(a,b,s,tag){const ks=[],q=[];for(const name in s){if(s[name]){ks.push(k[name]);q.push(s[name]);}}if(ks.length)batch.add(a,b,ks,q,tag);}
 function commit(){if(batch.view().size)columns.ledger.stepBatch(batch);batch.reset();}
 function support(o,x,z,forceRoof=false){const s=sampler(x,z);if(!s)return null;const roof=buildings?.roofAt(x,z);if(roof&&(forceRoof||o.onRoof||o.y>=roof.height-o.radius*.5))return {...s,height:roof.height,normal:roof.normal,slope:roof.slope,roofCell:roof.cell};
  const depth=(f.surfaceWater[s.cell]+(f.poolWater?.[s.cell]??0))/1000,ice=(f.surfaceIce[s.cell]+(f.poolIce?.[s.cell]??0))/1000;
  if(ice>.02)return {...s,height:s.height+depth+ice,normal:[0,1,0],slope:0};
  if(o.density<1000&&depth>.001){const draft=buoyantDraft(o),height=s.height+depth-draft;if(height+o.axes[1]>s.height+contactOffset(o,s.normal))return {...s,height,normal:[0,1,0],slope:0,floating:true};}return s;}
 const floorAt=(o,s)=>s.height+contactOffset(o,s.normal);
 function drop(cell,kind="stone",strength=.6){
  if(items.length>=128||!Number.isSafeInteger(cell)||cell<0||cell>=terrain.count||!Object.hasOwn(ITEM_MATERIALS,kind))return false;
  const m=newMaterial(kind,columns.airTemp(cell)),x=terrain.x[cell],z=terrain.z[cell],s=support(m,x,z,true),y=floorAt(m,s)+.35+.55*clamp(strength,0,1),o={...m,id:++serial,kind,cell,x,y,z,v:[0,0,0],held:false,rest:false,grounded:false,onRoof:s.roofCell!==undefined,age:0,quiet:0,carryAge:0};o.stores.itemG=mass(o.stores)*GRAVITY*y;packet(BOUNDARY,cell,o.stores,"intervention-item-"+kind);commit();items.push(o);return true;
 }
 // Exact ballistic integration, bisection of first contact with the same
 // triangulated terrain projected by the GPU. No force/energy boost at impact.
 function physical(o,dt,trace){const roofHits=[];let collisionEnergy=0,contacts=0,frictionWork=0;
  const M=mass(o.stores);let heat=0,remaining=dt,oldEnergy=o.stores.itemG+o.stores.itemK,steps=0;
  while(remaining>1e-8&&steps++<20000){
   const elapsed=dt-remaining;if(steps===1||elapsed-(trace.at(-1)?.[0]??-1)>=.048)trace.push([elapsed,o.x,o.y,o.z]);
   const s=support(o,o.x,o.z);if(!s)return {heat,escaped:true,roofHits,collisionEnergy,contacts,frictionWork};
   const floor=floorAt(o,s),speed=Math.sqrt(sq(o.v));
   if(o.rest&&Math.abs(o.y-floor)<1e-5&&s.slope<=o.friction){break;}
   if(o.rest){const rise=floor-o.y; // Actual buoyant change: paid by water work.
     if(rise>1e-6){o.y=floor;heat-=M*GRAVITY*rise;}else if(rise< -1e-6)o.rest=false;
     if(o.rest&&s.slope<=o.friction)break;}
   let h=Math.min(1/60,remaining);remaining-=h;
   // Once normal rebound has died, switch to a terrain-constrained
   // sliding contact. Finite Coulomb work and measured height change
   // determine the speed; no repeated zero-time penetration/bounce.
   if(o.grounded||Math.abs(o.y-floor)<1e-5&&speed<.12&&s.slope>o.friction){
    if(speed<.015&&s.slope<=o.friction){heat+=.5*M*sq(o.v);o.v=[0,0,0];o.rest=true;break;}
    const gX=GRAVITY*s.normal[0]*s.normal[1],gZ=GRAVITY*s.normal[2]*s.normal[1],vx=o.v[0]+gX*h,vz=o.v[2]+gZ*h,vh=Math.hypot(vx,vz),fshift=o.friction*GRAVITY*s.normal[1]*s.normal[1]*h,r=vh>0?Math.max(0,1-fshift/vh):0,dx=(o.v[0]+vx*r)*h*.5,dz=(o.v[2]+vz*r)*h*.5;
    if(Math.hypot(dx,dz)<1e-12){heat+=.5*M*sq(o.v);o.v=[0,0,0];o.rest=true;break;}
    let fraction=1,next=support(o,o.x+dx,o.z+dz);
    if(!next){o.x+=dx;o.z+=dz;return {heat,escaped:true,roofHits,collisionEnergy,contacts,frictionWork};}
    const energy=.5*M*sq(o.v),evalStep=f=>{const x=o.x+dx*f,z=o.z+dz*f,p=support(o,x,z);if(!p)return null;const y=floorAt(o,p),d=Math.hypot(dx*f,dz*f,y-o.y),potential=M*GRAVITY*(o.y-y),friction=M*GRAVITY*o.friction*s.normal[1]*d;return {x,z,y,p,energy:energy+potential-friction,friction};};
    let v=evalStep(1);if(v.energy<0){let a=0,b=1;for(let j=0;j<36;j++){const m=(a+b)*.5,q=evalStep(m);if(q&&q.energy>=0)a=m;else b=m;}fraction=a;v=evalStep(fraction);}
    const horizontal=Math.hypot(dx,dz),ux=dx/horizontal,uz=dz/horizontal,tangentY=-(v.p.normal[0]*ux+v.p.normal[2]*uz)/v.p.normal[1],length=Math.hypot(ux,tangentY,uz),newSpeed=Math.sqrt(2*Math.max(0,v.energy)/M),velocity=newSpeed/length;
    o.x=v.x;o.z=v.z;o.y=v.y;o.v=[ux*velocity,tangentY*velocity,uz*velocity];heat+=v.friction;frictionWork+=v.friction;if(v.p.roofCell!==undefined&&v.friction>0)roofHits.push({cell:v.p.roofCell,energy:v.friction});o.onRoof=v.p.roofCell!==undefined;o.grounded=true;
    if(fraction<1&&v.p.slope<=o.friction){heat+=.5*M*sq(o.v);o.v=[0,0,0];o.rest=true;break;}continue;
   }
   const x0=o.x,y0=o.y,z0=o.z,v0=[...o.v],at=t=>[x0+v0[0]*t,y0+v0[1]*t-.5*GRAVITY*t*t,z0+v0[2]*t],trial=at(h),dest=support(o,trial[0],trial[2]);
   if(!dest){o.x=trial[0];o.y=trial[1];o.z=trial[2];o.v[1]-=GRAVITY*h;return {heat,escaped:true,roofHits,collisionEnergy,contacts,frictionWork};}
   if(trial[1]>=floorAt(o,dest)){o.x=trial[0];o.y=trial[1];o.z=trial[2];o.v[1]-=GRAVITY*h;if(dest.roofCell===undefined)o.onRoof=false;continue;}
   let lo=0,hi=h;for(let j=0;j<30;j++){const p=at((lo+hi)*.5),sup=support(o,p[0],p[2]);if(sup&&p[1]>=floorAt(o,sup))lo=(lo+hi)*.5;else hi=(lo+hi)*.5;}
   const hit=at(lo),contact=support(o,hit[0],hit[2])??s;o.x=hit[0];o.z=hit[2];o.y=floorAt(o,contact);o.v=[v0[0],v0[1]-GRAVITY*lo,v0[2]];
   const n=contact.normal,vn=o.v[0]*n[0]+o.v[1]*n[1]+o.v[2]*n[2],before=.5*M*sq(o.v);
   if(vn<0){const tangent=o.v.map((v,i)=>v-vn*n[i]),vt=Math.sqrt(sq(tangent)),factor=vt>0?Math.max(0,1-o.friction*(1+o.restitution)*(-vn)/vt):0;o.v=tangent.map((v,i)=>factor*v-o.restitution*vn*n[i]);}
   const collisionLoss=Math.max(0,before-.5*M*sq(o.v));heat+=collisionLoss;if(collisionLoss>1e-10){collisionEnergy+=collisionLoss;contacts++;}o.onRoof=contact.roofCell!==undefined;if(o.onRoof&&collisionLoss>0)roofHits.push({cell:contact.roofCell,energy:collisionLoss});
   // A stable shallow contact rests, while a steep surface can slide.
   if(Math.abs(vn)*o.restitution<.12)o.grounded=true;
   if(Math.sqrt(sq(o.v))<.09&&contact.slope<=o.friction){const stop=.5*M*sq(o.v);heat+=stop;collisionEnergy+=stop;if(o.onRoof&&stop>0)roofHits.push({cell:contact.roofCell,energy:stop});o.v=[0,0,0];o.rest=true;break;}
   if(lo<h-1e-6)remaining+=h-lo;
  }
  if(steps>=20000)throw Error("Regional item substep budget exceeded");
  const end=dt-remaining;if(end>(trace.at(-1)?.[0]??-1))trace.push([end,o.x,o.y,o.z]);if(dt>end)trace.push([dt,o.x,o.y,o.z]);
  const delta=.5*M*sq(o.v)+M*GRAVITY*o.y-oldEnergy;
  if(Math.abs(delta+heat)>Math.max(1e-6,Math.abs(oldEnergy)*1e-6))throw Error("Unresolved solid contact work");
  return {heat:-delta,escaped:false,roofHits,collisionEnergy,contacts,frictionWork};
 }
  function alter(o,delta){packet(o.cell,o.cell,delta);commit();for(const name of names)if(delta[name])o.stores[name]+=delta[name];}
 function changePhase(o){const phase=itemPhase(o),d=phase.ice-o.stores.itemIce;if(Math.abs(d)>1e-15)alter(o,{itemLiquid:-d,itemIce:d});return itemPhase(o);}
 function mediumTemp(p,i){return p==="air"?columns.airTemp(i):p==="roof"?buildings.roofTemperature(i):p==="building"?buildings.temperature(i):columns.local(p,i).T;}
 function thermal(o,p,i,dt,U){const phase=changePhase(o),A=itemMatrixCapacity(o)+4186*phase.liquid+2100*phase.ice,T=mediumTemp(p,i),B=p==="air"?1005*columns.dryMass(i)+1850*f.vapor[i]:p==="roof"?4186*f.roofWater[i]+2100*f.roofIce[i]:p==="building"?880*f.buildingMass[i]+4186*f.wallWater[i]+2100*f.wallIce[i]:(columns.matrixCapacity?.(p,i)??columns.mat[p])+4186*f[p+"Water"][i]+2100*f[p+"Ice"][i];
  if(!(B>0&&A>0))return;const inv=1/A+1/B,q=(T-phase.T)/inv*Math.min(.35,-Math.expm1(-U*inv*dt)),key=p==="air"?"airH":p+"H";if(!q)return;
  packet(i,i,{[key]:-q,itemH:q});commit();if(o.cell!==i){packet(i,o.cell,{itemH:q});commit();}o.stores.itemH+=q;
 }
 function absorb(o,source,i,m,T){if(!(m>0))return;const src=source==="air"?"vapor":source+"Water",H=(source==="air"?2450000+1850*T:4186*T)*m,key=source==="air"?"airH":source+"H";
  packet(i,i,{[src]:-m,[key]:-H,itemLiquid:m,itemH:H});commit();if(i!==o.cell){packet(i,o.cell,{itemLiquid:m,itemH:H});commit();}o.stores.itemLiquid+=m;o.stores.itemH+=H;}
 function drain(o,source,i,m,T){if(!(m>0))return;const H=(source==="air"?2450000+1850*T:4186*T)*m,field=source==="air"?"vapor":source+"Water",key=source==="air"?"airH":source+"H";
  if(i!==o.cell){packet(o.cell,i,{itemLiquid:m,itemH:H});commit();}packet(i,i,{itemLiquid:-m,itemH:-H,[field]:m,[key]:H});commit();o.stores.itemLiquid-=m;o.stores.itemH-=H;
 }
 function mechanicalMass(o){const M=mass(o.stores),G=GRAVITY*M*o.y,K=.5*M*sq(o.v),px=M*o.v[0],pz=M*o.v[2],dg=G-o.stores.itemG,dk=K-o.stores.itemK,dx=px-o.stores.itemPx,dz=pz-o.stores.itemPz;alter(o,{itemG:dg,itemK:dk,itemPx:dx,itemPz:dz,surfaceH:-dg-dk,groundPx:-dx,groundPz:-dz});}
 function materialStep(o,dt){
  const i=o.cell,s=o.stores,ground=support(o,o.x,o.z),roof=ground?.roofCell,depth=(f.surfaceWater[i]+f.poolWater[i])/1000,atWater=depth>.0001&&o.y-o.axes[1]<((sampler(o.x,o.z)?.height??terrain.elevation[i])+depth+.001),pool=f.surfaceWater[i]<.001&&f.poolWater[i]>0,medium=roof!==undefined?"roof":atWater?(pool?"pool":"surface"):"surface",source=roof??i,
  area=4*Math.PI*(o.axes[0]*o.axes[1]*o.axes[2])**(2/3),p=ITEM_MATERIALS[o.kind],affected=source===i?[i]:[i,source];
  columns.airMechanics?.snapshot(affected);thermal(o,"air",i,dt,12*area);if((o.grounded||o.rest)&&!o.held)thermal(o,medium==="roof"&&f.roofWater[source]+f.roofIce[source]<=0?"building":medium,source,dt,(atWater||roof!==undefined?85:22)*area);
  if(o.rest&&!o.held){
   const max=materialCapacity(o),held=s.itemLiquid+s.itemIce,soil=clamp(f.rootWater[i]/(600*(terrain.porosity?.[i]??.45)),0,1),kind=roof!==undefined?"roof":atWater?medium:soil>.50?"root":"surface",j=roof??i,available=kind==="root"?Math.max(0,f.rootWater[j]-60*(terrain.porosity?.[j]??.45)):f[kind+"Water"][j],tau={stone:43200,seed:7200,leaf:300,flower:600,fruit:3600}[o.kind],contact=kind==="root"?soil**2:1,
   q=Math.min(Math.max(0,max-held),available,(Math.max(0,max-held))*(-Math.expm1(-dt/tau))*contact*(1-s.itemIce/Math.max(1e-12,held)));
   if(q>0)absorb(o,kind,j,q,mediumTemp(kind,j));const excess=Math.min(s.itemLiquid,Math.max(0,s.itemLiquid+s.itemIce-materialCapacity(o)));if(excess>0)drain(o,medium,source,excess,itemPhase(o).T);
  }
  const a=columns.airTemp(i),phase=changePhase(o),deficit=columns.saturationKg(a)-f.vapor[i],room=Math.max(0,materialCapacity(o)-s.itemLiquid-s.itemIce);
  // Actual dew/frost receives the vapor enthalpy; no weather-only moisture.
  const dew=Math.min(room,f.vapor[i],Math.max(0,f.vapor[i]-columns.saturationKg(phase.T))*(-Math.expm1(-dt*area*.004/columns.airVolume)));
  if(dew>0)absorb(o,"air",i,dew,a);
  else if(deficit>0&&phase.T>0&&s.itemLiquid>0&&!atWater){
   const q=Math.min(s.itemLiquid,deficit,Math.max(0,columns.saturationKg(phase.T)-f.vapor[i])*dt*area*.005/columns.airVolume,(itemMatrixCapacity(o)+4186*s.itemLiquid)*phase.T/(2450000+1850*phase.T));
   if(q>0)drain(o,"air",i,q,phase.T);
  }
  changePhase(o);phaseFatigue(o,dt);if(o.rest&&!o.held){const q=support(o,o.x,o.z);if(q)o.y=floorAt(o,q);}
  mechanicalMass(o);columns.airMechanics?.massExchange({cells:affected});columns.gravity?.reconcile({heat:"surfaceH",only:["air","root","surface","pool","roof","aquatic","microbe"],cells:affected});columns.equilibrate(affected);if(roof!==undefined)buildings?.settleSupport();
 }
 function abrade(o,work){const fraction=wearFraction(o,work);if(!(fraction>1e-12))return;const s=o.stores,i=o.cell,delta={},old=mass(s),T=itemPhase(o).T;
   // Fragment constituents move together and retain energy. Mineral fragments
   // are a separate inert soil/debris stock; organics enter real litter.
   for(const key of ["itemMass","itemC","itemWE","itemN","itemP","itemChemical","itemH","itemLiquid","itemIce","itemFracture","itemG","itemK","itemPx","itemPz"])delta[key]=-s[key]*fraction;
   for(const suffix of ["C","WE","N","P","Chemical"])delta["litter"+suffix]=-delta["item"+suffix];
   const boundH=-delta.itemWE*4186*T;delta.litterH=boundH;if(o.kind==="stone"&&k.stoneWearMass!==undefined){delta.stoneWearMass=-delta.itemMass;delta.stoneWearH=delta.stoneWearMass*800*T;delta.stoneWearG=delta.stoneWearMass*GRAVITY*terrain.elevation[i];}else delta.detritusInert=-delta.itemMass;delta.surfaceWater=-delta.itemLiquid;delta.surfaceIce=-delta.itemIce;
   delta.surfaceH=-delta.itemH-boundH-delta.itemFracture-delta.itemG-delta.itemK-(delta.stoneWearH??0)-(delta.stoneWearG??0);delta.groundPx=-delta.itemPx;delta.groundPz=-delta.itemPz;alter(o,delta);o.material.abrasionKg+=old*fraction;
   columns.gravity?.reconcile({heat:"surfaceH",only:["surface","litter","aquatic"],cells:[i]});columns.equilibrate([i]);changePhase(o);updateMaterialShape(o);
 }
 function step(dt){
  time+=dt;histories.clear();
  for(let j=items.length-1;j>=0;j--){const o=items[j],old=o.cell;o.age+=dt;const duck=agents.views().find(a=>a.kind==="duck");
   if(o.held&&(!duck?.alive||o.carryAge>95)){o.held=false;o.rest=false;o.grounded=false;o.v=[0,0,0];}
   if(o.held){
     o.carryAge+=dt;const y=duck.y+.38,deltaG=mass(o.stores)*GRAVITY*y-o.stores.itemG,work=Math.max(0,deltaG)+mass(o.stores)*2*Math.hypot(duck.x-o.x,duck.z-o.z);
     if(!agents.canWork("duck-1",work)){o.held=false;o.rest=false;o.grounded=false;}else{
      if(old!==duck.cell){packet(old,duck.cell,o.stores);commit();o.cell=duck.cell;}
      if(agents.performItemWork("duck-1",work,deltaG)){o.x=duck.x;o.z=duck.z;o.y=y;o.stores.itemG+=deltaG;materialStep(o,dt);continue;}o.held=false;o.rest=false;o.grounded=false;
     }
   }
   const trace=[];histories.set(o.id,trace);const result=physical(o,dt,trace),M=mass(o.stores),newG=M*GRAVITY*o.y,newK=.5*M*sq(o.v),dG=newG-o.stores.itemG,dK=newK-o.stores.itemK,loss=-(dG+dK);
   if(Math.abs(loss-result.heat)>1e-5)throw Error("Solid impact heat check failed");
   const px=M*o.v[0],pz=M*o.v[2],dx=px-o.stores.itemPx,dz=pz-o.stores.itemPz;packet(o.cell,o.cell,{itemG:dG,itemK:dK,itemPx:dx,itemPz:dz,groundPx:-dx,groundPz:-dz,surfaceH:loss});commit();o.stores.itemG=newG;o.stores.itemK=newK;o.stores.itemPx=px;o.stores.itemPz=pz;
   const contactWork=result.collisionEnergy+result.frictionWork,fracture=impactResponse(o,contactWork,result.contacts,result.frictionWork);
   if(fracture>0)alter(o,{surfaceH:-fracture,itemFracture:fracture});const fraction=contactWork>0?fracture/contactWork:0;
   for(const hit of result.roofHits??[])buildings?.impact(hit.cell,hit.energy*(1-fraction),{sourceCell:o.cell});
   const next=sampler(o.x,o.z);
   if(result.escaped||!next){packet(o.cell,BOUNDARY,o.stores,"item-export");commit();items.splice(j,1);continue;}
   if(next.cell!==old){packet(o.cell,next.cell,o.stores);commit();o.cell=next.cell;}abrade(o,result.frictionWork+.05*result.collisionEnergy);materialStep(o,dt);if(trace.length&&trace.at(-1)[0]===dt)trace[trace.length-1]=[dt,o.x,o.y,o.z];else trace.push([dt,o.x,o.y,o.z]);
   // Pickup is autonomous, only a small reachable object, with actual work.
   if(o.rest&&!o.onRoof&&duck?.alive&&duck.cell===o.cell&&Math.abs(o.y-duck.y)<.6&&o.age>5&&o.carryAge===0&&!items.some(v=>v.held)&&mass(o.stores)<=.04){
     const target=duck.y+.38,dg=mass(o.stores)*GRAVITY*target-o.stores.itemG,cost=Math.max(0,dg)+.2;
     if(agents.performItemWork("duck-1",cost,dg)){o.held=true;o.rest=false;o.grounded=false;o.y=target;o.x=duck.x;o.z=duck.z;o.stores.itemG+=dg;}
   }
   if(!o.held&&o.rest&&!o.onRoof&&o.kind!=="stone"){
     const T=columns.local("root",o.cell).T,wet=f.rootWater[o.cell]>25;if(T>5&&T<32&&wet)o.quiet+=dt*(1+.35*o.material.damage);else o.quiet=Math.max(0,o.quiet-dt*.25);
     if(o.quiet>=(o.kind==="seed"?86400:43200)){const p=o.kind==="seed"?"plant":"litter",ch=Object.fromEntries(names.map(k=>[k,-o.stores[k]]));for(const suffix of ["C","WE","N","P","Chemical"])ch[p+suffix]=o.stores["item"+suffix];ch[p+"H"]=o.stores.itemWE*4186*itemPhase(o).T;ch.surfaceWater=o.stores.itemLiquid;ch.surfaceIce=o.stores.itemIce;ch.surfaceH=o.stores.itemG+o.stores.itemK+o.stores.itemFracture+o.stores.itemH-ch[p+"H"];ch.detritusInert=o.stores.itemMass;packet(o.cell,o.cell,ch);commit();columns.gravity?.reconcile({only:[p,"surface","aquatic"],heat:"surfaceH",cells:[o.cell]});columns.equilibrate([o.cell]);items.splice(j,1);}
   }
  }
  return views();
 }
 function views({motion=false}={}){return items.map(o=>({id:o.id,kind:o.kind,x:o.x,y:o.y,z:o.z,cell:o.cell,radius:o.radius,axes:o.axes.slice(),density:o.density,material:{...o.material},moisture:Math.min(1,(o.stores.itemLiquid+o.stores.itemIce)/Math.max(1e-12,materialCapacity(o))),iceKg:o.stores.itemIce,waterKg:o.stores.itemLiquid,temperature:itemPhase(o).T,roughness:o.roughness,friction:o.friction,restitution:o.restitution,held:o.held,rest:o.rest,onRoof:o.onRoof,...(motion?{trace:histories.get(o.id)??[]}: {})}));}
 function audit(){let max=0,energy=0,maxPhaseError=0,maxMaterialError=0;const sum=new Map();for(const o of items){const m=mass(o.stores),derived=structuredClone(o);updateMaterialShape(derived);maxPhaseError=Math.max(maxPhaseError,Math.abs(itemPhase(o).ice-o.stores.itemIce));maxMaterialError=Math.max(maxMaterialError,Math.abs(derived.density-o.density),...derived.axes.map((v,i)=>Math.abs(v-o.axes[i])));energy=Math.max(energy,Math.abs(o.stores.itemG-m*GRAVITY*o.y),Math.abs(o.stores.itemK-.5*m*sq(o.v)),Math.abs(o.stores.itemPx-m*o.v[0]),Math.abs(o.stores.itemPz-m*o.v[2]));const q=sum.get(o.cell)??Object.fromEntries(names.map(k=>[k,0]));for(const k of names)q[k]+=o.stores[k];sum.set(o.cell,q);}for(const k of names)for(let i=0;i<f[k].length;i++)max=Math.max(max,Math.abs(f[k][i]-(sum.get(i)?.[k]??0)));return {count:items.length,maxRecordError:max,mechanicalError:energy,maxPhaseError,maxMaterialError};}
 function save(){return {version:1,serial,time,items:structuredClone(items)};}
 function restore(s){if(s?.version!==1||!Number.isSafeInteger(s.serial)||s.serial<0||!Array.isArray(s.items)||s.items.length>128)throw Error("Invalid item checkpoint");for(const o of s.items){if(!Object.hasOwn(ITEM_MATERIALS,o.kind)||!o.material||Object.values(o.material).some(v=>typeof v!=="boolean"&&!Number.isFinite(v))||o.material.damage<0||o.material.damage>1||!Array.isArray(o.axes)||o.axes.length!==3||o.axes.some(v=>!Number.isFinite(v)||v<=0)||names.some(k=>!Number.isFinite(o.stores?.[k])))throw Error("Invalid item material checkpoint");}histories.clear();items.splice(0,items.length,...structuredClone(s.items));serial=s.serial;time=s.time;const a=audit();if(a.maxRecordError>1e-7||a.mechanicalError>1e-7||a.maxPhaseError>1e-7||a.maxMaterialError>1e-7||!Number.isFinite(a.maxMaterialError))throw Error("Item checkpoint mismatch");}
 return {drop,step,views,audit,save,restore,refreshTerrain};
}
