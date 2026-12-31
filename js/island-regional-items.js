// Small solid objects with SI gravity, resolved impact restitution, Coulomb
// tangential friction, terrain-supported rest and floating light material.
// Discrete energy loss is independently checked against contact work. The
// regional scene uses a dimensional reduced-order sphere/contact solver.
import {createFluxBatch,BOUNDARY} from "./island-control-volume.js?v=0.0.1.0";
import {GRAVITY} from "./island-terrain-energy.js?v=0.0.1.0";
const KEYS=[["itemMass","solidMass"],["itemC","carbon"],["itemWE","water"],["itemN","nitrogen"],["itemP","phosphorus"],["itemChemical","energy"],["itemH","energy",1],["itemG","energy",1],["itemK","energy"],["itemPx","momentumX",1],["itemPz","momentumZ",1]];
export const ITEM_FIELDS=Object.freeze(KEYS.map(([name,group,signed])=>({name,group,...(signed?{nonnegative:false}:{})})));
const names=KEYS.map(v=>v[0]),mass=s=>s.itemMass+s.itemC+s.itemWE+s.itemN+s.itemP,sq=v=>v[0]**2+v[1]**2+v[2]**2,clamp=(a,l,h)=>Math.min(h,Math.max(l,a));
export function regionGroundSampler(t){
 const w=t.width,h=t.height,row=w+1,z=new Float32Array((w+1)*(h+1)),count=new Uint8Array(z.length);
 for(let i=0;i<t.count;i++){const p=t.cellGrid[i],j=Math.floor(p/w)*row+p%w;for(const c of [j,j+1,j+row,j+row+1]){z[c]+=t.elevation[i];count[c]++;}}
 for(let i=0;i<z.length;i++)z[i]=count[i]?z[i]/count[i]:0;
 function sample(x,y){const xx=x+w/2,zz=y+h/2,c=Math.floor(xx),r=Math.floor(zz);if(c<0||c>=w||r<0||r>=h)return null;const cell=t.graph.ids[r*w+c];if(cell<0)return null;const a=r*row+c,b=a+1,d=a+row,e=d+1,u=xx-c,v=zz-r;
  const slopeX=u+v<=1?z[b]-z[a]:z[e]-z[d],slopeZ=u+v<=1?z[d]-z[a]:z[e]-z[b],height=u+v<=1?z[a]+slopeX*u+slopeZ*v:z[e]-slopeX*(1-u)-slopeZ*(1-v),len=Math.hypot(slopeX,1,slopeZ);
  return {cell,height,normal:[-slopeX/len,1/len,-slopeZ/len],slope:Math.hypot(slopeX,slopeZ)};
 }return sample;
}
function material(kind,T){
 const stone=kind==="stone",seed=kind==="seed",C=stone?0:seed?.0018:.0028,s={itemMass:stone?.028:0,itemC:C,itemWE:1.5*C,itemN:C/25,itemP:C/200,itemChemical:C*39e6,itemH:(stone?.028*800:1.5*C*4186)*T,itemG:0,itemK:0,itemPx:0,itemPz:0};return {stores:s,radius:stone?.014:seed?.012:.022,density:stone?2700:seed?700:350,restitution:stone?.22:.10,friction:stone?.56:.48};
}
export function createRegionalItems({terrain,columns,schema,agents}){
 const f=columns.ledger.fields,k=Object.fromEntries(schema.map((v,i)=>[v.name,i])),sampler=regionGroundSampler(terrain),batch=createFluxBatch(schema.length,256,2048),items=[],histories=new Map();let serial=0,time=0;
 function packet(a,b,s,tag){const ks=[],q=[];for(const name in s){if(s[name]){ks.push(k[name]);q.push(s[name]);}}if(ks.length)batch.add(a,b,ks,q,tag);}
 function commit(){if(batch.view().size)columns.ledger.stepBatch(batch);batch.reset();}
 function support(o,x,z){const s=sampler(x,z);if(!s)return null;const depth=f.surfaceWater[s.cell]/1000;if(o.density<1000&&depth>o.radius*2){return {...s,height:Math.max(s.height,s.height+depth-o.radius*o.density/1000),normal:[0,1,0],slope:0};}return s;}
 function drop(cell,kind="stone",strength=.6){
  if(items.length>=128||!Number.isSafeInteger(cell)||cell<0||cell>=terrain.count||!["stone","seed","leaf"].includes(kind))return false;
  const m=material(kind,columns.airTemp(cell)),x=terrain.x[cell],z=terrain.z[cell],s=support(m,x,z),y=s.height+m.radius+.35+.55*clamp(strength,0,1),o={...m,id:++serial,kind,cell,x,y,z,v:[0,0,0],held:false,rest:false,grounded:false,age:0,quiet:0,carryAge:0};o.stores.itemG=mass(o.stores)*GRAVITY*y;packet(BOUNDARY,cell,o.stores,"intervention-item-"+kind);commit();items.push(o);return true;
 }
 // Exact ballistic integration, bisection of first contact with the same
 // triangulated terrain projected by the GPU. No force/energy boost at impact.
 function physical(o,dt,trace){
  const M=mass(o.stores);let heat=0,remaining=dt,oldEnergy=o.stores.itemG+o.stores.itemK,steps=0;
  while(remaining>1e-8&&steps++<20000){
   const elapsed=dt-remaining;if(steps===1||elapsed-(trace.at(-1)?.[0]??-1)>=.048)trace.push([elapsed,o.x,o.y,o.z]);
   const s=support(o,o.x,o.z);if(!s)return {heat,escaped:true};
   const floor=s.height+o.radius,speed=Math.sqrt(sq(o.v));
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
    if(!next){o.x+=dx;o.z+=dz;return {heat,escaped:true};}
    const energy=.5*M*sq(o.v),evalStep=f=>{const x=o.x+dx*f,z=o.z+dz*f,p=support(o,x,z);if(!p)return null;const y=p.height+o.radius,d=Math.hypot(dx*f,dz*f,y-o.y),potential=M*GRAVITY*(o.y-y),friction=M*GRAVITY*o.friction*s.normal[1]*d;return {x,z,y,p,energy:energy+potential-friction,friction};};
    let v=evalStep(1);if(v.energy<0){let a=0,b=1;for(let j=0;j<36;j++){const m=(a+b)*.5,q=evalStep(m);if(q&&q.energy>=0)a=m;else b=m;}fraction=a;v=evalStep(fraction);}
    const horizontal=Math.hypot(dx,dz),ux=dx/horizontal,uz=dz/horizontal,tangentY=-(v.p.normal[0]*ux+v.p.normal[2]*uz)/v.p.normal[1],length=Math.hypot(ux,tangentY,uz),newSpeed=Math.sqrt(2*Math.max(0,v.energy)/M),velocity=newSpeed/length;
    o.x=v.x;o.z=v.z;o.y=v.y;o.v=[ux*velocity,tangentY*velocity,uz*velocity];heat+=v.friction;o.grounded=true;
    if(fraction<1&&v.p.slope<=o.friction){heat+=.5*M*sq(o.v);o.v=[0,0,0];o.rest=true;break;}continue;
   }
   const x0=o.x,y0=o.y,z0=o.z,v0=[...o.v],at=t=>[x0+v0[0]*t,y0+v0[1]*t-.5*GRAVITY*t*t,z0+v0[2]*t],trial=at(h),dest=support(o,trial[0],trial[2]);
   if(!dest){o.x=trial[0];o.y=trial[1];o.z=trial[2];o.v[1]-=GRAVITY*h;return {heat,escaped:true};}
   if(trial[1]>=dest.height+o.radius){o.x=trial[0];o.y=trial[1];o.z=trial[2];o.v[1]-=GRAVITY*h;continue;}
   let lo=0,hi=h;for(let j=0;j<30;j++){const p=at((lo+hi)*.5),sup=support(o,p[0],p[2]);if(sup&&p[1]>=sup.height+o.radius)lo=(lo+hi)*.5;else hi=(lo+hi)*.5;}
   const hit=at(lo),contact=support(o,hit[0],hit[2])??s;o.x=hit[0];o.z=hit[2];o.y=contact.height+o.radius;o.v=[v0[0],v0[1]-GRAVITY*lo,v0[2]];
   const n=contact.normal,vn=o.v[0]*n[0]+o.v[1]*n[1]+o.v[2]*n[2],before=.5*M*sq(o.v);
   if(vn<0){const tangent=o.v.map((v,i)=>v-vn*n[i]),vt=Math.sqrt(sq(tangent)),factor=vt>0?Math.max(0,1-o.friction*(1+o.restitution)*(-vn)/vt):0;o.v=tangent.map((v,i)=>factor*v-o.restitution*vn*n[i]);}
   heat+=Math.max(0,before-.5*M*sq(o.v));
   // A stable shallow contact rests, while a steep surface can slide.
   if(Math.abs(vn)*o.restitution<.12)o.grounded=true;
   if(Math.sqrt(sq(o.v))<.09&&contact.slope<=o.friction){heat+=.5*M*sq(o.v);o.v=[0,0,0];o.rest=true;break;}
   if(lo<h-1e-6)remaining+=h-lo;
  }
  if(steps>=20000)throw Error("Regional item substep budget exceeded");
  const end=dt-remaining;if(end>(trace.at(-1)?.[0]??-1))trace.push([end,o.x,o.y,o.z]);if(dt>end)trace.push([dt,o.x,o.y,o.z]);
  const delta=.5*M*sq(o.v)+M*GRAVITY*o.y-oldEnergy;
  if(Math.abs(delta+heat)>Math.max(1e-6,Math.abs(oldEnergy)*1e-6))throw Error("Unresolved solid contact work");
  return {heat:-delta,escaped:false};
 }
 function step(dt){
  time+=dt;histories.clear();
  for(let j=items.length-1;j>=0;j--){const o=items[j],old=o.cell;o.age+=dt;const duck=agents.views().find(a=>a.kind==="duck");
   if(o.held&&(!duck?.alive||o.carryAge>95)){o.held=false;o.rest=false;o.grounded=false;o.v=[0,0,0];}
   if(o.held){
     o.carryAge+=dt;const y=duck.y+.38,deltaG=mass(o.stores)*GRAVITY*y-o.stores.itemG,work=Math.max(0,deltaG)+mass(o.stores)*2*Math.hypot(duck.x-o.x,duck.z-o.z);
     if(!agents.canWork("duck-1",work)){o.held=false;o.rest=false;o.grounded=false;}else{
      if(old!==duck.cell){packet(old,duck.cell,o.stores);commit();o.cell=duck.cell;}
      if(agents.performItemWork("duck-1",work,deltaG)){o.x=duck.x;o.z=duck.z;o.y=y;o.stores.itemG+=deltaG;continue;}o.held=false;o.rest=false;o.grounded=false;
     }
   }
   const trace=[];histories.set(o.id,trace);const result=physical(o,dt,trace),M=mass(o.stores),newG=M*GRAVITY*o.y,newK=.5*M*sq(o.v),dG=newG-o.stores.itemG,dK=newK-o.stores.itemK,loss=-(dG+dK);
   if(Math.abs(loss-result.heat)>1e-5)throw Error("Solid impact heat check failed");
   const px=M*o.v[0],pz=M*o.v[2],dx=px-o.stores.itemPx,dz=pz-o.stores.itemPz;packet(o.cell,o.cell,{itemG:dG,itemK:dK,itemPx:dx,itemPz:dz,groundPx:-dx,groundPz:-dz,surfaceH:loss});commit();o.stores.itemG=newG;o.stores.itemK=newK;o.stores.itemPx=px;o.stores.itemPz=pz;
   const next=sampler(o.x,o.z);
   if(result.escaped||!next){packet(o.cell,BOUNDARY,o.stores,"item-export");commit();items.splice(j,1);continue;}
   if(next.cell!==old){packet(o.cell,next.cell,o.stores);commit();o.cell=next.cell;}
   // Pickup is autonomous, only a small reachable object, with actual work.
   if(o.rest&&duck?.alive&&duck.cell===o.cell&&o.age>5&&o.carryAge===0&&!items.some(v=>v.held)&&M<=.04){
     const target=duck.y+.38,dg=M*GRAVITY*target-o.stores.itemG,cost=Math.max(0,dg)+.2;
     if(agents.performItemWork("duck-1",cost,dg)){o.held=true;o.rest=false;o.grounded=false;o.y=target;o.x=duck.x;o.z=duck.z;o.stores.itemG+=dg;}
   }
   if(!o.held&&o.rest&&o.kind!=="stone"){
     const T=columns.local("root",o.cell).T,wet=f.rootWater[o.cell]>25;if(T>5&&T<32&&wet)o.quiet+=dt;else o.quiet=Math.max(0,o.quiet-dt*.25);
     if(o.quiet>=(o.kind==="seed"?86400:43200)){const p=o.kind==="seed"?"plant":"litter",ch=Object.fromEntries(names.map(k=>[k,-o.stores[k]]));for(const suffix of ["C","WE","N","P","Chemical","H"])ch[p+suffix]=o.stores["item"+suffix];ch.surfaceH=o.stores.itemG+o.stores.itemK;ch.detritusInert=o.stores.itemMass;packet(o.cell,o.cell,ch);commit();columns.gravity?.reconcile({only:[p],heat:"surfaceH",cells:[o.cell]});items.splice(j,1);}
   }
  }
  return views();
 }
 function views({motion=false}={}){return items.map(o=>({id:o.id,kind:o.kind,x:o.x,y:o.y,z:o.z,cell:o.cell,radius:o.radius,held:o.held,rest:o.rest,...(motion?{trace:histories.get(o.id)??[]}: {})}));}
 function audit(){let max=0,energy=0;const sum=new Map();for(const o of items){const m=mass(o.stores);energy=Math.max(energy,Math.abs(o.stores.itemG-m*GRAVITY*o.y),Math.abs(o.stores.itemK-.5*m*sq(o.v)),Math.abs(o.stores.itemPx-m*o.v[0]),Math.abs(o.stores.itemPz-m*o.v[2]));const q=sum.get(o.cell)??Object.fromEntries(names.map(k=>[k,0]));for(const k of names)q[k]+=o.stores[k];sum.set(o.cell,q);}for(const k of names)for(let i=0;i<f[k].length;i++)max=Math.max(max,Math.abs(f[k][i]-(sum.get(i)?.[k]??0)));return {count:items.length,maxRecordError:max,mechanicalError:energy};}
 function save(){return {version:1,serial,time,items:structuredClone(items)};}
 function restore(s){if(s?.version!==1||!Number.isSafeInteger(s.serial)||s.serial<0||!Array.isArray(s.items)||s.items.length>128)throw Error("Invalid item checkpoint");histories.clear();items.splice(0,items.length,...structuredClone(s.items));serial=s.serial;time=s.time;const a=audit();if(a.maxRecordError>1e-7||a.mechanicalError>1e-7)throw Error("Item checkpoint mismatch");}
 return {drop,step,views,audit,save,restore};
}
