// Roof, wall and indoor thermal storage share the conserved regional ledger.
// Each actual roof footprint cell represents one square metre of envelope,
// with finite structure mass and thermal capacity, roof water/ice and drain.
import {createFluxBatch} from "./island-control-volume.js?v=0.0.1.0";
import {GRAVITY} from "./island-terrain-energy.js?v=0.0.1.0";
export const BUILD_FIELDS=Object.freeze([
 {name:"buildingMass",group:"solidMass"},{name:"buildingH",group:"energy",nonnegative:false},{name:"buildingG",group:"energy",nonnegative:false},
 {name:"roofWater",group:"water"},{name:"roofIce",group:"water"},{name:"roofH",group:"energy",nonnegative:false}
]);
const CP=4186,CI=2100,LF=333700,LV=2450000,CV=1850,solidCp=880;
export function buildingGeometry(terrain,initialTemp=15){
 const n=terrain.count,cover=new Uint8Array(n),roofHeight=new Float64Array(n),owner=new Int32Array(n).fill(-1),initial=Object.fromEntries(BUILD_FIELDS.map(x=>[x.name,new Float64Array(n)]));
 let area=0;
 for(let b=0;b<terrain.buildings.length;b++){const p=terrain.buildings[b],center=terrain.cellGrid[p.cell],row=Math.floor(center/terrain.width),col=center%terrain.width;
  for(let dz=-Math.floor(p.depth/2);dz<=Math.floor(p.depth/2);dz++)for(let dx=-Math.floor(p.width/2);dx<Math.ceil(p.width/2);dx++){
   const c=terrain.graph.ids[(row+dz)*terrain.width+col+dx];if(c<0||c===undefined||owner[c]>=0)throw Error("Building footprint overlap or off-island");
   owner[c]=b;cover[c]=1;roofHeight[c]=p.height+.3;initial.buildingMass[c]=600;initial.buildingH[c]=600*solidCp*initialTemp;initial.buildingG[c]=GRAVITY*600*(terrain.elevation[c]+p.height*.5);area++;
  }
 }
 return {cover,roofHeight,owner,homes:terrain.buildings.map(p=>p.cell),elevation:terrain.elevation,initial,area,count:terrain.buildings.length};
}
export function createRegionalBuildings({columns,schema,geometry}){
 const f=columns.ledger.fields,k=Object.fromEntries(schema.map((v,i)=>[v.name,i])),cells=[];for(let i=0;i<geometry.cover.length;i++)if(geometry.cover[i])cells.push(i);
 const batch=createFluxBatch(schema.length,Math.max(64,cells.length*4),Math.max(128,cells.length*16));
 const commit=()=>{if(batch.view().size)columns.ledger.stepBatch(batch);batch.reset();};
 const reaction=(i,a,b,q)=>{if(q)batch.add(i,i,[k[a],k[b]],[-q,q]);};
 const transfer=(i,a,b,h1,h2,m,h)=>{if(m)batch.add(i,i,[k[a],k[b],k[h1],k[h2]],[-m,m,-h,h]);};
 function temperature(i){return f.buildingMass[i]>0?f.buildingH[i]/(solidCp*f.buildingMass[i]):columns.local("surface",i).T;}
 function roofTemperature(i){const m=f.roofWater[i],ice=f.roofIce[i],h=f.roofH[i],c=CP*m+CI*ice;return c>0?(h+LF*ice)/c:temperature(i);}
 function advance(dt){
   let sensible=0,evaporationKg=0,drainKg=0,cisternKg=0;
   for(const i of cells){
    const a=temperature(i),b=columns.airTemp(i),s=columns.local("surface",i),cap=solidCp*f.buildingMass[i],airCap=1005*columns.dryMass(i)+1850*f.vapor[i],soilCap=columns.mat.surface+CP*s.liquid+CI*s.ice;
    const q1=(a-b)/(1/cap+1/airCap)*Math.min(.4,-Math.expm1(-2.8*(1/cap+1/airCap)*dt)),q2=(a-s.T)/(1/cap+1/soilCap)*Math.min(.4,-Math.expm1(-.7*(1/cap+1/soilCap)*dt));
    reaction(i,"buildingH","airH",q1);reaction(i,"buildingH","surfaceH",q2);sensible+=q1;
    const roofCap=CP*f.roofWater[i]+CI*f.roofIce[i];if(roofCap>0){const r=roofTemperature(i),q=(a-r)/(1/cap+1/roofCap)*Math.min(.2,-Math.expm1(-8*(1/cap+1/roofCap)*dt));reaction(i,"buildingH","roofH",q);}
   }commit();columns.equilibrate(cells);
   columns.airMechanics?.snapshot(cells);
   for(const i of cells){const m=f.roofWater[i],r=roofTemperature(i),a=columns.airTemp(i);if(m<=0||r<=0)continue;
     // Retain only a small water film; vaporization is energy limited.
     const deficit=Math.max(0,(610.94*Math.exp(17.625*a/(243.04+a)))/(461.5*(a+273.15))*columns.airVolume-f.vapor[i]),kg=Math.min(m,deficit,m*CP*r/(LV+CV*r),dt*.00008*Math.max(0,r-a+3)),h=kg*(LV+CV*r);if(kg>0){transfer(i,"roofWater","vapor","roofH","airH",kg,h);evaporationKg+=kg;}
   }commit();columns.airMechanics?.massExchange({cells});columns.gravity?.reconcile({heat:"airH",only:["roof","air"],cells});columns.equilibrate(cells);
   const collected=[],room=geometry.homes.map(i=>Math.max(0,300-f.pantryWater[i]));
   for(const i of cells){const m=Math.max(0,f.roofWater[i]-.2)*(-Math.expm1(-dt/80)),T=roofTemperature(i),owner=geometry.owner[i],home=geometry.homes[owner],q=Math.min(m*.65,room[owner]),g=GRAVITY*q*(geometry.elevation[home]+1),h=q*CP*T;
    if(q>0){batch.add(i,i,[k.roofWater,k.roofH,k.pantryWater,k.pantryH,k.pantryG,k.surfaceH],[-q,-h,q,h,g,-g]);room[owner]-=q;cisternKg+=q;if(i!==home)collected.push({i,home,q,h,g});}
    transfer(i,"roofWater","surfaceWater","roofH","surfaceH",m-q,(m-q)*CP*T);drainKg+=m-q;}
   commit();for(const o of collected)batch.add(o.i,o.home,[k.pantryWater,k.pantryH,k.pantryG],[o.q,o.h,o.g]);commit();
   columns.gravity?.reconcile({heat:"surfaceH",only:["roof","surface"],passive:true,cells});columns.equilibrate(cells);
   return {count:geometry.count,roofArea:geometry.area,sensibleJ:sensible,evaporationKg,drainKg,cisternKg};
 }
 return {geometry,cells,temperature,roofTemperature,advance};
}
