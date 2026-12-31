// Autonomous dimensional residents/duck. Per-agent stores are mirrored in the
// same spatial ledger and checked against it. Coarse locomotion starts/ends at
// rest each interval: explicit metabolic cost of distance and elevation gain,
// dissipated as body/environment heat; no free motion or direct user control.
import {createFluxBatch,BOUNDARY} from "./island-control-volume.js?v=0.0.2.1";
import {GRAVITY} from "./island-terrain-energy.js?v=0.0.2.1";
import {initialResidentApparel,stepResidentApparel,apparelConductance,validResidentApparel} from "./island-regional-apparel.js?v=0.0.2.1";
const J=39e6,OX=32/12,CP=4186,clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const fields=(prefix,pairs)=>pairs.map(([name,group,signed])=>({name:prefix+name,group,...(signed?{nonnegative:false}:{})}));
const animalPairs=[["BodyC","carbon"],["ReserveC","carbon"],["Water","water"],["WE","water"],["N","nitrogen"],["P","phosphorus"],["Inert","solidMass"],["Chemical","energy"],["LampEnergy","energy"],["H","energy",1],["G","energy",1]];
const pantryPairs=[["C","carbon"],["WE","water"],["Water","water"],["N","nitrogen"],["P","phosphorus"],["Chemical","energy"],["H","energy",1],["G","energy",1]];
export const AGENT_FIELDS=Object.freeze([...fields("animal",animalPairs),...fields("pantry",pantryPairs),{name:"detritusInert",group:"solidMass"},{name:"detritusBatteryEnergy",group:"energy"}]);
const AK=animalPairs.map(([k])=>"animal"+k),PK=pantryPairs.map(([k])=>"pantry"+k);
const mass=a=>a.animalBodyC+a.animalReserveC+a.animalWater+a.animalWE+a.animalN+a.animalP+a.animalInert;
const bodyHeatCapacity=a=>Math.max(1,mass(a)*3500),height=a=>a.kind==="duck"?.18:.88,temp=a=>a.stores.animalH/bodyHeatCapacity(a.stores);
function point(t,c){return [t.x[c],t.z[c]];}
function neighbor(t,c){const p=t.cellGrid[c],w=t.width,row=Math.floor(p/w),col=p%w;return [col>0?t.graph.ids[p-1]:-1,col<w-1?t.graph.ids[p+1]:-1,row>0?t.graph.ids[p-w]:-1,row<t.height-1?t.graph.ids[p+w]:-1].filter(j=>j>=0);}
const stepDistance=(t,a,b)=>Math.hypot(t.x[a]-t.x[b],t.z[a]-t.z[b],t.elevation[a]-t.elevation[b]);
function findPath(t,start,target,pass,limit=16000){
 if(start===target)return [start];const queue=[start],prev=new Map([[start,-1]]);
 for(let j=0;j<queue.length&&j<limit;j++){const a=queue[j];for(const b of neighbor(t,a)){if(prev.has(b)||!pass(a,b))continue;prev.set(b,a);if(b===target){const route=[b];let c=a;while(c>=0){route.push(c);c=prev.get(c);}return route.reverse();}queue.push(b);}}
 return [start];
}
function stockFor(kind,z){
 const duck=kind==="duck",BodyC=duck?.16:9,ReserveC=duck?.023:.25,Water=duck?.7:40,WE=1.5*(BodyC+ReserveC),N=duck?.03:1.8,P=duck?.005:.65;
 const s={animalBodyC:BodyC,animalReserveC:ReserveC,animalWater:Water,animalWE:WE,animalN:N,animalP:P,animalInert:Math.max(0,(duck?1.2:70)-BodyC-ReserveC-Water-WE-N-P),animalChemical:(BodyC+ReserveC)*J,animalLampEnergy:duck?0:18000,animalH:0,animalG:0};s.animalH=bodyHeatCapacity(s)*(duck?40:37);s.animalG=GRAVITY*mass(s)*(z+(duck?.18:.88));return s;
}
const pantryMass=s=>s.pantryC+s.pantryWE+s.pantryWater+s.pantryN+s.pantryP;
function provisions(c,z,water=2.5,ambient=15){const s={pantryC:c,pantryWE:c*1.5,pantryWater:water,pantryN:c/25,pantryP:c/200,pantryChemical:J*c,pantryH:(1.5*c+water)*CP*ambient,pantryG:0};s.pantryG=GRAVITY*pantryMass(s)*(z+1);return s;}
export function initialRegionalAgents(t,initialTemp=15,buildingLayout=null){
 const n=t.count,initial=Object.fromEntries(AGENT_FIELDS.map(p=>[p.name,new Float64Array(n)])),agents=[],roadStart=t.route[0]??-1;
 const add=(id,kind,cell,home=-1,route=[])=>{const stores=stockFor(kind,t.elevation[cell]);if(kind==="duck"&&initialTemp>=0){const depth=(t.waterDepths?.surface?.[cell]??0)+(t.waterDepths?.pool?.[cell]??0);stores.animalG=GRAVITY*mass(stores)*(t.elevation[cell]+Math.max(0,depth-mass(stores)/(1000*.035))+.18);}const a={id,kind,cell,home,route,routeIndex:0,alive:true,health:1,deprivation:0,carry:0,yaw:0,trail:[cell],distanceMeters:0,motionSeconds:0,goal:null,goalReason:null,recent:[],decision:0,action:kind==="duck"?"Exploring":"At home",apparel:kind==="resident"?initialResidentApparel():null,lanternPowerW:0,stores};agents.push(a);for(const k of AK)initial[k][cell]+=stores[k];};
 const treeCells=new Set(t.trees?.filter(q=>!q.potential&&q.height>.5).map(q=>q.cell)??[]),owner=buildingLayout?.owner,walkable=(a,b)=>!t.poolCover[b]&&!treeCells.has(b)&&Math.abs(t.elevation[b]-t.elevation[a])<.55;
 for(let i=0;i<t.buildings.length;i++){const home=t.buildings[i].cell;let route;
   if(owner){const door=[home],w=t.width;let c=home;for(let j=0;j<Math.ceil(t.buildings[i].depth/2)+2;j++){const next=t.graph.ids[t.cellGrid[c]+w];if(next===undefined||next<0||owner[next]>=0&&owner[next]!==i)break;door.push(next);c=next;if(owner[c]<0)break;}
    const outside=owner[c]<0,pass=(a,b)=>owner[b]<0&&walkable(a,b),road=t.route.filter(b=>owner[b]<0),goal=road.at(-1)??c;
    if(outside&&road.length){let best=[];for(const start of road.slice(0,8)){const link=findPath(t,c,start,pass,16000),idx=road.indexOf(start),rest=road.slice(idx+1),valid=link.at(-1)===start&&rest.every((b,j)=>neighbor(t,j?rest[j-1]:start).includes(b)&&pass(j?rest[j-1]:start,b));if(valid&&(!best.length||link.length<best.length))best=[...link,...rest];}if(!best.length)best=findPath(t,c,goal,pass,16000);route=[...door,...best.slice(1)];}else route=outside?door:[home];
   }else{const link=roadStart>=0?findPath(t,home,roadStart,walkable):[home];route=link.at(-1)===roadStart?[...link,...t.route.slice(1)]:[home];}
   for(let j=0;j<2;j++)add("resident-"+(i*2+j+1),"resident",home,home,route);
   const provision=provisions(5,t.elevation[home],80,initialTemp);for(const k of PK)initial[k][home]+=provision[k];
 }
 let duck=0,best=Infinity;
 // A shore-accessible cell beside the actual largest-valley water feature,
 // never spawn inside a house or deep unreached water.
 for(let i=0;i<n;i++)if(!t.poolCover[i]&&t.habitat[i]!==7&&neighbor(t,i).some(j=>t.poolCover[j])){const q=(t.x[i]+15)**2+(t.z[i]-25)**2;if(q<best){duck=i;best=q;}}
 if(!Number.isFinite(best)){for(let i=0;i<n;i++)if(!t.poolCover[i]&&t.habitat[i]!==7){duck=i;break;}}
 add("duck-1","duck",duck);return {initial,agents};
}
export function createRegionalAgents({terrain:t,columns,schema,initial}){
 const f=columns.ledger.fields,k=Object.fromEntries(schema.map((v,i)=>[v.name,i])),batch=createFluxBatch(schema.length,512,4096);
 let agents=structuredClone(initial.agents),physSeconds=0;
 const keys=[],vals=[],used=new Map(),touched=new Set();
 function available(name,i){return Math.max(0,f[name][i]-(used.get(name+":"+i)||0));}
 function reserve(name,i,q){if(q>0){const key=name+":"+i;used.set(key,(used.get(key)||0)+q);}}
 function emit(a,b,changes,tag){keys.length=vals.length=0;for(const name in changes){const q=changes[name];if(!Number.isFinite(q))throw Error("Nonfinite animal flow "+name);if(q){keys.push(k[name]);vals.push(q);if(a>=0&&schema[k[name]].nonnegative!==false)reserve(name,a,a===b?-q:q);}}if(keys.length){batch.add(a,b,keys,vals,tag);if(a>=0)touched.add(a);}}
 function commit(){
   if(batch.view().size){const factor=columns.ledger.stepBatch(batch);for(const i of touched)if(factor[i]<1-1e-10)throw Error("Animal donor proposal overdraw "+i);}
   batch.reset();used.clear();touched.clear();
 }
 function change(a,delta,cell=a.cell){for(const k of AK){const v=a.stores[k]+(delta[k]??0);if(!Number.isFinite(v)||(k!=="animalG"&&k!=="animalH"&&v< -1e-10))throw Error("Animal body overdraw "+k);a.stores[k]=k==="animalH"||k==="animalG"?v:Math.max(0,v);}a.cell=cell;}
 const waterAt=i=>f.surfaceWater[i]+(f.poolWater?.[i]??0);
 function support(a,cell,stores=a.stores){const depth=waterAt(cell)/1000,draft=mass(stores)/(1000*.035);return t.elevation[cell]+(a.kind==="duck"?Math.max(0,depth-draft):0)+height(a);}
 function addGravity(a,ch,cell=a.cell){
   const post={};for(const key of AK)post[key]=a.stores[key]+(ch[key]??0);
   const d=GRAVITY*mass(post)*support(a,cell,post)-a.stores.animalG;ch.animalG=d;return d;
 }
 function active(){return agents.filter(a=>a.alive);}
 function feedAndDrink(dt){
   const settled=active(),cells=[...new Set(settled.map(a=>a.cell))],plantTaken=new Map();for(const a of settled){
    const i=a.cell,duck=a.kind==="duck",home=!duck&&i===a.home,r=a.stores.animalReserveC,goal=duck?.028:.26;let ch={};
    const wildSource=duck?columns.diversity?.duckFood(i):null,harvest=!duck&&t.garden?.[i]&&columns.bio.aboveground(i)>.04;
      let source=duck?(wildSource?"wild":f.preyC[i]>1e-6?"prey":t.habitat[i]!==7?"plant":null):home?"pantry":harvest?"plant":null;
    if(source&&r<goal){
      const stock=source==="wild"?wildSource.s[0]:f[source+"C"][i],c=Math.min(available(source+"C",i),stock,source==="plant"?Math.max(0,columns.bio.aboveground(i)-(plantTaken.get(i)??0)):Infinity),m=Math.min(c,Math.max(0,goal-r),dt*(duck?.000014:.00010));if(m>0&&stock>0){
       const ratio=m/stock,digest=duck?.78:.88;let srcG=0;
       for(const [suffix,dest] of [["C","animalReserveC"],["WE","animalWE"],["N","animalN"],["P","animalP"],["Chemical","animalChemical"],["H","animalH"]]){
         const amount=source==="wild"?wildSource.s[["C","WE","N","P","Chemical","H"].indexOf(suffix)]*ratio:source==="pantry"&&suffix==="H"?f.pantryWE[i]*ratio*CP*(f.pantryH[i]/Math.max(1,CP*(f.pantryWE[i]+f.pantryWater[i]))):f[source+suffix][i]*ratio;ch[source+suffix]=-amount;ch[dest]=amount*digest;ch["litter"+suffix]=(ch["litter"+suffix]??0)+amount*(1-digest);
       }
       if(source==="wild"){srcG=wildSource.s[6]*ratio;ch.wildG=-srcG;}else if(source==="pantry"){srcG=GRAVITY*(m+(-ch.pantryWE)+(-ch.pantryN)+(-ch.pantryP))*(t.elevation[i]+1);ch.pantryG=-srcG;}
       const dg=addGravity(a,ch);ch.surfaceH=srcG-dg;emit(i,i,ch);change(a,ch);if(source==="wild")columns.diversity.duckTake(wildSource,ratio);if(source==="plant")plantTaken.set(i,(plantTaken.get(i)??0)+m);a.action=duck?"Foraging":"Eating at home";
      }
    }
    const sourceWater=duck?"surfaceWater":home&&f.pantryWater[i]>0?"pantryWater":f.surfaceWater[i]>5?"surfaceWater":null,target=duck?.70:40;
    if(sourceWater&&a.stores.animalWater<target){const m=Math.min(available(sourceWater,i),Math.max(0,target-a.stores.animalWater),dt*(duck?.0001:.0015));
      if(m>0){const h=m*CP*(sourceWater==="surfaceWater"?columns.local("surface",i).T:f.pantryH[i]/Math.max(1,CP*(f.pantryWE[i]+f.pantryWater[i]))),sourceH=sourceWater==="surfaceWater"?"surfaceH":"pantryH";ch={[sourceWater]:-m,[sourceH]:-h,animalWater:m,animalH:h};let sg=0;if(sourceWater==="pantryWater"){sg=GRAVITY*m*(t.elevation[i]+1);ch.pantryG=-sg;}const dg=addGravity(a,ch);ch.airH=sg-dg;emit(i,i,ch);change(a,ch);a.action=duck?"Drinking":"Drinking at home";}
    }
   }
   commit();columns.bio.removeCanopyBatch([...plantTaken].map(([i,m])=>[i,m,0]));columns.gravity?.reconcile({only:["plant","litter","surface","pool","aquatic"],heat:"surfaceH",cells});
 }
 function chooseDuck(a,phase,weather){
   const origin=a.cell,grid=t.cellGrid[origin],r=Math.floor(grid/t.width),c=grid%t.width,thirst=a.stores.animalWater<.59,hunger=a.stores.animalReserveC<.018,reason=thirst?"Seeking water":hunger?"Foraging":phase<.19||phase>.85||weather==="storm"?"Resting":"Exploring";
   const pass=(x,y)=>Math.abs(t.elevation[x]-t.elevation[y])<.55&&(columns.buildings?columns.buildings.geometry.owner[y]<0:t.habitat[y]!==7)&&!columns.treeEcology?.isStandingObstacle(y);
   // A need can override a persistent goal, but a render frame or unrelated UI
   // event cannot. The duck remembers recent patches rather than following a
   // repeating sine trajectory.
   if(a.goalReason===reason&&a.goal!==null&&a.goal!==origin){const path=findPath(t,origin,a.goal,pass,2500);if(path.at(-1)===a.goal)return path;}
   if(a.goal===origin){a.recent.push(origin);if(a.recent.length>36)a.recent.shift();}
   if(reason==="Resting"&&waterAt(origin)<10&&t.slope[origin]<.18){a.goal=origin;a.goalReason=reason;return [origin];}
   a.decision++;let best=origin,score=-Infinity;
   function rnd(i){let u=Math.imul(i+137,0x45d9f3b)^Math.imul(a.decision+12138,0x119de1f3);u=Math.imul(u^(u>>>16),0x45d9f3b);return ((u^(u>>>16))>>>0)/4294967296;}
   for(let dz=-18;dz<=18;dz++)for(let dx=-18;dx<=18;dx++){const x=c+dx,z=r+dz;if(x<0||x>=t.width||z<0||z>=t.height||dx*dx+dz*dz>324)continue;const i=t.graph.ids[z*t.width+x];if(i<0||(columns.buildings?columns.buildings.geometry.owner[i]>=0:t.habitat[i]===7)||columns.treeEcology?.isStandingObstacle(i)||t.slope[i]>.50)continue;
    const d=Math.hypot(dx,dz),water=waterAt(i),food=columns.bio.aboveground(i)+f.preyC[i]*4+(columns.diversity?.duckFood(i)?.s[0]??0)*4,visited=a.recent.includes(i),shelter=t.habitat[i]===1||t.habitat[i]===3;
    const v=thirst?(water>3?4+Math.min(.3,water/1000)*2:-2)-d*.09:hunger?Math.log1p(food)*2-(water>250?2:0)-d*.05:reason==="Resting"?(water<10?2:0)+(shelter?1:0)-d*.12:rnd(i)*1.1+(shelter?.20:0)-d*.027-(visited?1.3:0)-(i===origin?.7:0);
    if(v>score){score=v;best=i;}
   }
   a.goal=best;a.goalReason=reason;return findPath(t,origin,best,pass,2500);
 }
 function phaseFor(a,phase,weather){
   if(a.kind==="duck")return chooseDuck(a,phase,weather);
   const home=a.home,origin=a.cell,hungry=a.stores.animalReserveC<.14,thirst=a.stores.animalWater<33,work=(phase>=.34&&phase<.75||hungry&&f.pantryC[home]<.04||thirst&&f.pantryWater[home]<1)&&weather!=="storm";
   const owner=columns.buildings?.geometry.owner,own=owner?.[home]??-1,door=new Set(a.route.filter(c=>owner?.[c]===own&&own>=0)),outsideDoor=a.route.find(c=>owner?.[c]<0),homeSide=(i,j)=>!owner||owner[i]<0&&owner[j]<0||door.has(i)&&door.has(j)||door.has(i)&&j===outsideDoor||i===outsideDoor&&door.has(j);
   const pass=(i,j)=>homeSide(i,j)&&!columns.treeEcology?.isStandingObstacle(j)&&!t.poolCover[j]&&waterAt(j)<130&&Math.abs(t.elevation[j]-t.elevation[i])<.55;
   if(!work)return findPath(t,origin,home,pass,16000);
   if(thirst&&f.pantryWater[home]<1){let best=-1,score=Infinity;for(let i=0;i<t.count;i++){if(t.poolCover[i]||f.surfaceWater[i]<5||waterAt(i)>130)continue;const d=(t.x[i]-t.x[origin])**2+(t.z[i]-t.z[origin])**2;if(d<score){score=d;best=i;}}if(best>=0){const path=findPath(t,origin,best,pass,16000);if(path.at(-1)===best)return path;}}
   const target=a.route.at(-1)??home;
   // When present in the cultivation area, seek actual edible living stock
   // nearby. No building export/arrival, purchased food or perpetual refill.
   if(t.garden?.[origin]){let best=origin,score=-Infinity;const grid=t.cellGrid[origin],row=Math.floor(grid/t.width),col=grid%t.width;for(let dz=-7;dz<=7;dz++)for(let dx=-7;dx<=7;dx++){const x=col+dx,z=row+dz,i=x<0||x>=t.width||z<0||z>=t.height?-1:t.graph.ids[z*t.width+x];if(i<0||!t.garden[i]||!pass(origin,i))continue;const v=Math.min(1.5,columns.bio.aboveground(i))-.045*Math.hypot(dx,dz);if(v>score){score=v;best=i;}}return findPath(t,origin,best,pass,2000);}
   const j=a.route.indexOf(origin);const remainder=j>=0?a.route.slice(j):[];return remainder.length&&remainder.slice(1).every((cell,i)=>pass(remainder[i],cell))?remainder:findPath(t,origin,target,pass,16000);
 }
 function metabolismAndMovement(dt,phase,weather,forcing){
  const moves=[],settled=active(),cells=[...new Set(settled.map(a=>a.cell))];columns.airMechanics?.snapshot(cells);
  for(const a of settled){
    const i=a.cell,duck=a.kind==="duck",body=a.stores,M=mass(body),T=temp(a),sheltered=!duck&&i===a.home,room=sheltered&&(f.buildingInteriorMass?.[i]??0)>0,ambient=sheltered&&columns.buildingTemperature?columns.buildingTemperature(i):columns.airTemp(i),ox=room?"roomO2":"o2",co=room?"roomCO2C":"co2C",coO=room?"roomCO2O":"co2O";
    const wind=columns.airMechanics?Math.hypot(...columns.airMechanics.velocity(i)):(forcing.windSpeed??0),localRain=(columns.precipitationLiquid?.[i]??0)*3600/Math.max(1,forcing.precipitationInterval??dt),localSnow=(columns.precipitationIce?.[i]??0)*3600/Math.max(1,forcing.precipitationInterval??dt);
    if(!duck)a.apparel=stepResidentApparel(a.apparel,dt,{airTemp:columns.airTemp(i),rainMMH:localRain,snowMMH:localSnow,windSpeed:wind,exposed:!sheltered,solarAltitude:forcing.solar?.altitudeDeg??(phase>.25&&phase<.75?30:-10)});
    const power=(duck?3.8:85)+(duck?Math.max(0,18-ambient)*.12:Math.max(0,18-ambient)*1.7),availableEnergy=Math.min(body.animalReserveC*J,body.animalChemical,available(ox,i)*J/OX),basal=Math.min(availableEnergy,power*dt),path=phaseFor(a,phase,weather),speed=(duck?.58:1.15)*(weather==="storm"?.55:1)*clamp(body.animalWater/(duck?.62:36),.0,1),distanceBudget=dt*speed+a.carry;
    let dest=i,travel=0,work=0;const trail=[i];
    for(let j=1;j<path.length;j++){const p=path[j-1],next=path[j],d=stepDistance(t,p,next),cost=M*(duck?11:3.6)*d+Math.max(0,support(a,next)-support(a,p))*GRAVITY*M;
      if(travel+d>distanceBudget||basal+work+cost>availableEnergy+1e-7)break;travel+=d;work+=cost;dest=next;trail.push(next);
    }
    a.trail=trail;a.distanceMeters+=travel;a.motionSeconds=speed>0?Math.min(dt,travel/speed):0;a.carry=dest!==i?Math.min(1,distanceBudget-travel):Math.min(1,distanceBudget);
    const release=Math.min(availableEnergy,basal+work),carbon=release/J,metWater=Math.min(body.animalWE,1.5*carbon),urine=Math.min(body.animalWater,dt*(duck?.00000125:.000021)),excreteN=Math.min(Math.max(0,body.animalN-(duck?.03:1.8)),carbon/25),excreteP=Math.min(Math.max(0,body.animalP-(duck?.005:.65)),carbon/200),water=metWater+urine,h=water*CP*T;
    const latentPerKg=2450000+(1850-CP)*T,breath=room?Math.min(metWater,release*.12/Math.max(1,latentPerKg)):0,latent=breath*latentPerKg;
    const ch={animalReserveC:-carbon,[co]:carbon,[ox]:-carbon*OX,[coO]:carbon*OX,animalWE:-metWater,animalWater:-urine,surfaceWater:water-breath,animalChemical:-release,animalN:-excreteN,mineralN:excreteN,animalP:-excreteP,mineralP:excreteP,animalH:-h,surfaceH:h-breath*CP*T};
    if(breath){ch.roomVapor=breath;ch.buildingInteriorH=breath*(2450000+1850*T);}
    const dg=addGravity(a,ch,dest),thermal=release-dg-latent;
    const newMass=M-carbon-metWater-urine-excreteN-excreteP,cap=Math.max(1,newMass*3500),warm=body.animalH-h+thermal,newT=warm/cap,U=duck?.22:(sheltered?4.7:5.5)*apparelConductance(a.apparel,{windSpeed:wind,exposed:!sheltered}),exchange=(newT-ambient)*cap*(-Math.expm1(-U*dt/cap));
    ch.animalH=-h+thermal-exchange;const heatTarget=room?"buildingInteriorH":sheltered&&f.buildingMass[i]>0?"buildingH":"airH";ch[heatTarget]=(ch[heatTarget]??0)+exchange;
    // Portable lamp is a finite household-powered battery, not decorative
    // free energy. Consumption becomes radiative/sensible local heat.
    if(!duck){const lamp=!sheltered&&a.apparel.lantern?Math.min(body.animalLampEnergy,2*dt):0,draw=room?Math.min(available("buildingElectric",i),Math.max(0,18000-body.animalLampEnergy)/.90,5*dt):0,charge=.90*draw;ch.animalLampEnergy=charge-lamp;if(draw>0){ch.buildingElectric=-draw;ch.buildingInteriorH=(ch.buildingInteriorH??0)+draw-charge;}if(lamp>0)ch.airH=(ch.airH??0)+lamp;a.lanternPowerW=lamp/dt;a.apparel.lantern=lamp>0;}
    emit(i,i,ch);change(a,ch);if(dest!==i){a.yaw=Math.atan2(t.x[dest]-t.x[i],t.z[dest]-t.z[i]);moves.push({a,from:i,to:dest});a.action=duck?a.goalReason??"Exploring":phase>=.34&&phase<.75?"Walking to work":"Heading home";}
    else if(duck&&a.goalReason==="Resting")a.action="Resting";else if(!duck&&i===a.home)a.action="At home";else if(!duck&&t.garden?.[i])a.action="Cultivating / foraging";else if(!duck)a.action="On island";
    if(basal<power*dt*.95||body.animalWater<(duck?.50:30)||temp(a)<(duck?33:30)||temp(a)>(duck?45:42)){a.health=Math.max(0,a.health-dt/172800);a.deprivation+=dt;}else{a.health=Math.min(1,a.health+dt/604800);a.deprivation=Math.max(0,a.deprivation-dt*.5);}
  }
  commit();columns.airMechanics?.massExchange({cells});columns.gravity?.reconcile({heat:"airH",only:["air","surface","mineral"],cells});columns.equilibrate(cells);
  for(const {a,from,to} of moves){emit(from,to,a.stores);a.cell=to;}
  commit();
 }
 function death(){
  const cells=[];for(const a of active())if((a.deprivation>=(a.kind==="duck"?172800:604800)||a.health<=0)){
   const i=a.cell,s=a.stores,ch=Object.fromEntries(AK.map(k=>[k,-s[k]]));ch.litterC=s.animalBodyC+s.animalReserveC;ch.litterWE=s.animalWE;ch.litterN=s.animalN;ch.litterP=s.animalP;ch.litterChemical=s.animalChemical;ch.litterH=s.animalH-s.animalWater*CP*temp(a);ch.surfaceWater=s.animalWater;ch.surfaceH=s.animalWater*CP*temp(a)+s.animalG;ch.detritusInert=s.animalInert;ch.detritusBatteryEnergy=s.animalLampEnergy;emit(i,i,ch);change(a,ch);a.alive=false;a.action="Decomposing";cells.push(i);
  }commit();if(cells.length){columns.gravity?.reconcile({only:["surface","litter"],heat:"surfaceH",cells});columns.equilibrate(cells);}
 }
 // After excretion, grazing or hydrology, a floating body follows the actual
 // displaced water surface. Potential work is exchanged with that cell,
 // not an arbitrary numerical residual correction.
 function reconcilePantrySupport(cells=null){
  for(const i of cells??t.buildings.map(b=>b.cell)){const q=(f.pantryC[i]+f.pantryWE[i]+f.pantryWater[i]+f.pantryN[i]+f.pantryP[i])*GRAVITY*(t.elevation[i]+1)-f.pantryG[i];if(q)emit(i,i,{pantryG:q,surfaceH:-q});}
  commit();
 }
 function settleSupport(){
  for(let repeat=0;repeat<4;repeat++){const cells=[];for(const a of active()){const i=a.cell,d=GRAVITY*mass(a.stores)*support(a,i)-a.stores.animalG;if(Math.abs(d)<1e-10)continue;const ch={animalG:d,surfaceH:-d};emit(i,i,ch);change(a,ch);cells.push(i);}commit();if(!cells.length)break;columns.equilibrate(cells);}
 }
 function step(dt,forcing={}){
  if(!Number.isFinite(dt)||dt<=0)throw Error("Invalid physiology interval");const phase=forcing.calendar?.phase??((.34+physSeconds/86400)%1),weather=forcing.name??"clear";
  feedAndDrink(dt);metabolismAndMovement(dt,phase,weather,forcing);death();for(let i=0;i<t.count;i++){const d=f.detritusBatteryEnergy[i]*(-Math.expm1(-dt/(30*86400)));if(d)emit(i,i,{detritusBatteryEnergy:-d,surfaceH:d});}commit();settleSupport();physSeconds+=dt;
  return views();
 }
 function canWork(id,work){const a=agents.find(x=>x.id===id);return !!(a?.alive&&Number.isFinite(work)&&work>=0&&Math.min(a.stores.animalReserveC*J,a.stores.animalChemical,f.o2[a.cell]*J/OX)>=work);}
 function performItemWork(id,work,deltaG){
   const a=agents.find(x=>x.id===id);if(!canWork(id,work)||!Number.isFinite(deltaG)||work<Math.max(0,deltaG))return false;const i=a.cell,c=work/J,we=Math.min(a.stores.animalWE,c*1.5),H=we*CP*temp(a);
   const ch={animalReserveC:-c,co2C:c,o2:-c*OX,co2O:c*OX,animalWE:-we,surfaceWater:we,animalChemical:-work,animalH:-H,surfaceH:H,itemG:deltaG};
   const dg=addGravity(a,ch);ch.airH=work-deltaG-dg;columns.airMechanics?.snapshot([i]);emit(i,i,ch);change(a,ch);commit();columns.airMechanics?.massExchange({cells:[i]});columns.gravity?.reconcile({only:["air","surface"],heat:"airH",cells:[i]});columns.equilibrate([i]);a.action="Carrying an object";return true;
 }
 function performBuildingWork(id,work){
   const a=agents.find(x=>x.id===id),i=a?.cell;if(!a?.alive||a.kind!=="resident"||i!==a.home||!Number.isFinite(work)||work<0||!(f.buildingInteriorMass?.[i]>0))return false;
   const c=work/J,we=Math.min(a.stores.animalWE,c*1.5),H=we*CP*temp(a);
   if(Math.min(a.stores.animalReserveC*J,a.stores.animalChemical,f.roomO2[i]*J/OX)<work)return false;
   const vapor=Math.min(we,work*.12/Math.max(1,2450000+(1850-CP)*temp(a))),latent=vapor*(2450000+(1850-CP)*temp(a));
   const ch={animalReserveC:-c,roomCO2C:c,roomO2:-c*OX,roomCO2O:c*OX,animalWE:-we,surfaceWater:we-vapor,roomVapor:vapor,animalChemical:-work,animalH:-H,surfaceH:(we-vapor)*CP*temp(a),buildingInteriorH:vapor*(2450000+1850*temp(a))};
   const dg=addGravity(a,ch);ch.buildingInteriorH+=work-latent-dg;emit(i,i,ch);change(a,ch);commit();columns.gravity?.reconcile({only:["surface","pool","aquatic"],heat:"surfaceH",cells:[i]});columns.equilibrate([i]);a.action="Maintaining home";return true;
 }
 function views(){return agents.map(a=>({id:a.id,kind:a.kind,cell:a.cell,home:a.home,x:t.x[a.cell],z:t.z[a.cell],y:support(a,a.cell)-height(a),swimming:a.kind==="duck"&&waterAt(a.cell)/1000>mass(a.stores)/(1000*.035),yaw:a.yaw,distanceMeters:a.distanceMeters,motionSeconds:a.motionSeconds,alive:a.alive,action:a.action,trail:(a.trail??[a.cell]).map(i=>[t.x[i],support(a,i)-height(a),t.z[i]]),health:a.health,energy:clamp(a.stores.animalReserveC/(a.kind==="duck"?.028:.26),0,1),hydration:clamp(a.stores.animalWater/(a.kind==="duck"?.70:40),0,1),bodyTemp:temp(a),apparel:a.apparel?{...a.apparel}:null,lanternPowerW:a.lanternPowerW}));}
 function audit(){
  const totals=new Map(),found=new Set();for(const a of active()){const i=a.cell,prior=totals.get(i)??Object.fromEntries(AK.map(k=>[k,0]));for(const k of AK)prior[k]+=a.stores[k];totals.set(i,prior);found.add(i);}
  let max=0,gravityError=0;for(const k of AK){const stock=f[k];for(let i=0;i<stock.length;i++)max=Math.max(max,Math.abs(stock[i]-(totals.get(i)?.[k]??0)));}
  for(const a of active())gravityError=Math.max(gravityError,Math.abs(a.stores.animalG-GRAVITY*mass(a.stores)*support(a,a.cell)));
  return {maxRecordError:max,gravityError,active:active().length,residentsOnIsland:agents.filter(a=>a.kind==="resident"&&a.alive).length,aliveDuck:agents.find(a=>a.kind==="duck")?.alive??false};
 }
 function save(){return {version:1,physSeconds,agents:structuredClone(agents)};}
 function restore(s){if(s?.version!==1||!Number.isFinite(s.physSeconds)||s.physSeconds<0||!Array.isArray(s.agents)||s.agents.length!==initial.agents.length)throw Error("Agent checkpoint mismatch");for(let j=0;j<s.agents.length;j++){const a=s.agents[j],orig=initial.agents[j];if(a.id!==orig.id||a.kind!==orig.kind||a.home!==orig.home||(a.kind==="resident"&&(!validResidentApparel(a.apparel)||!Number.isFinite(a.lanternPowerW)||a.lanternPowerW<0||a.lanternPowerW>2))||!Number.isSafeInteger(a.cell)||a.cell<0||a.cell>=t.count||AK.some(k=>!Number.isFinite(a.stores?.[k]))||JSON.stringify(a.route)!==JSON.stringify(orig.route))throw Error("Invalid agent checkpoint");}agents=structuredClone(s.agents);physSeconds=s.physSeconds;const a=audit();if(a.maxRecordError>1e-5||a.gravityError>1e-7)throw Error("Agent ledger does not match checkpoint");}
 return {step,views,audit,save,restore,canWork,performItemWork,performBuildingWork,settleSupport,reconcilePantrySupport};
}
