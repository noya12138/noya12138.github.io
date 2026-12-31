// Dimensional woody ecology: separate actual structural, reserve and leaf
// stores. Crown neighborhoods occupy real 1 m cells and share finite light,
// minerals, water and oxygen with herbs, wild cohorts and soil.
import {createFluxBatch} from "./island-control-volume.js?v=0.0.3.0";
const J=39e6,G=9.81,CP=4186,CV=1850,LV=2450000,OX=32/12,DAY=86400,clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),rate=(r,dt)=>-Math.expm1(-Math.max(0,r)*dt/DAY);
export const TREE_TYPES=Object.freeze({broadleaf:{density:610,E:10e9,leaf:.025,reserve:.045,drag:1.0,root:.26,rootDepth:.95,wet:.60,fall:.055,seed:.0015,deadDecay:.00025},conifer:{density:470,E:9e9,leaf:.028,reserve:.037,drag:.75,root:.31,rootDepth:1.45,wet:.48,fall:.012,seed:.0008,deadDecay:.00014},riparian:{density:420,E:6.8e9,leaf:.032,reserve:.050,drag:1.15,root:.22,rootDepth:.65,wet:.84,fall:.075,seed:.002,deadDecay:.00032}});
const pools=["treeWood","treeReserve","treeLeaf","treeRoot","treeSeed","treeLeafLitter","treeDeadwood","treeDownwood"],suffix=["C","WE","N","P","Chemical","H","G"],groups=["carbon","water","nitrogen","phosphorus","energy","energy","energy"];
export const TREE_FIELDS=Object.freeze(pools.flatMap(p=>suffix.map((s,j)=>({name:p+s,group:groups[j],...(j>=5?{nonnegative:false}:{})}))));
const sumMass=s=>s[0]+s[1]+s[2]+s[3],add=(o,k,v)=>{o[k]=(o[k]??0)+v;};
function position(p,tree,z,life){const h=life?.height??tree.height;return z+(p==="treeSeed"||p==="treeLeafLitter"||p==="treeDownwood"?0:p==="treeRoot"?-Math.min(.6,(TREE_TYPES[tree.kind]?.rootDepth??1)*.45):p==="treeDeadwood"?(life?.deadHeight??tree.height)*.46:h*(p==="treeLeaf"?.79:p==="treeReserve"?.35:.46));}
function targetLeaf(t,c){if(t.kind==="conifer")return .8+.2*(c.season==="summer"?1:.6);const m=c.month,d=c.day/31,v=m===3?.1+.35*d:m===4?.45+.5*d:m===5?1:m>=6&&m<=8?1:m===9?1-.45*d:m===10?.55*(1-d):.025;return clamp(v,.025,1);}
function reserveColonizationPatches(terrain){
 // A potential patch is initially empty soil, not a free seedling. Fixed
 // geometry only reserves disjoint ownership neighbourhood and stable renderer
 // and solver IDs. Its viable seed and every subsequent tissue must arrive
 // from finite reproductive parent stock. Do not create patches in managed
 // gardens, paths, buildings, steep rock or open water.
 if(terrain.count<1000||!terrain.habitat||!terrain.slope||!terrain.garden||terrain.trees.some(t=>t.potential))return;
 const old=terrain.trees.slice(),limit=Math.ceil(old.length*.6);let added=0;
 for(let i=0;i<terrain.count&&added<limit;i++){const hab=terrain.habitat[i],g=terrain.cellGrid[i],x=g%terrain.width,z=Math.floor(g/terrain.width);if(![0,1,3].includes(hab)||terrain.poolCover[i]||terrain.garden[i]||terrain.slope[i]>.24||x%7!==3||z%7!==3)continue;
  let nearest=null,d=Infinity,spacing=Infinity;for(const t of terrain.trees){const distance=Math.hypot(t.x-terrain.x[i],t.z-terrain.z[i]);spacing=Math.min(spacing,distance);if(!t.potential&&distance<d){nearest=t;d=distance;}}
  if(!nearest||spacing<8||d>23)continue;const kind=hab===3?"riparian":nearest.kind==="riparian"?"broadleaf":nearest.kind,height=nearest.height*.82,radius=nearest.radius*.82;
  terrain.trees.push({cell:i,x:terrain.x[i],z:terrain.z[i],height,radius,kind,potential:true});added++;
 }
}
export function initialTreeEcology(terrain,T=15){
 reserveColonizationPatches(terrain);
 const n=terrain.count,initial=Object.fromEntries(TREE_FIELDS.map(k=>[k.name,new Float64Array(n)])),owner=new Int32Array(n).fill(-1),cellsByTree=terrain.trees.map(()=>[]),capacity=new Float64Array(n),height=new Float64Array(n),cells=[];
 // Overlapping crown cells belong to the nearest trunk, deterministically.
 for(let j=0;j<terrain.trees.length;j++){const tree=terrain.trees[j],p=terrain.cellGrid[tree.cell],row=Math.floor(p/terrain.width),col=p%terrain.width,rad=Math.max(2,Math.min(4,Math.round(tree.height*.29)));
  for(let dz=-rad;dz<=rad;dz++)for(let dx=-rad;dx<=rad;dx++){if(dx*dx+dz*dz>rad*rad)continue;const x=col+dx,z=row+dz;if(x<0||z<0||x>=terrain.width||z>=terrain.height)continue;const i=terrain.graph.ids[z*terrain.width+x];if(i<0||terrain.poolCover[i])continue;const old=owner[i];if(old>=0){const q=terrain.trees[old];if((q.x-terrain.x[i])**2+(q.z-terrain.z[i])**2<=dx*dx+dz*dz)continue;}owner[i]=j;}
 }
 for(let i=0;i<n;i++)if(owner[i]>=0){cells.push(i);cellsByTree[owner[i]].push(i);}
 for(let j=0;j<terrain.trees.length;j++){const tree=terrain.trees[j],type=TREE_TYPES[tree.kind]??TREE_TYPES.broadleaf,arr=cellsByTree[j];if(!arr.length)continue;
  const structuralMass=.5*type.density*Math.PI*tree.radius**2*tree.height,C=structuralMass*.5,leafMax=C*type.leaf,reserve=C*type.reserve,leaf=leafMax*(tree.kind==="conifer"?.92:.65);
  tree.woodMass=structuralMass;tree.leafCapacity=leafMax;
  for(const i of arr){capacity[i]=leafMax/arr.length;height[i]=tree.height;if(tree.potential)continue;for(const [p,c] of [["treeWood",C/arr.length],["treeReserve",(reserve+leafMax-leaf)/arr.length],["treeLeaf",leaf/arr.length],["treeRoot",C*type.root/arr.length]]){
   // Carbon tissue chemistry follows the existing carbohydrate-equivalent
   // convention; wood has lower N/P concentration than foliage.
   const N=c/(p==="treeWood"?180:p==="treeRoot"?55:25),P=c/(p==="treeWood"?1600:p==="treeRoot"?500:200),WE=1.5*c,H=WE*CP*T,G0=G*(c+WE+N+P)*position(p,tree,terrain.elevation[i]),q=[c,WE,N,P,J*c,H,G0];for(let k=0;k<7;k++)initial[p+suffix[k]][i]=q[k];
  }}
 }
 return {initial,owner,cells,cellsByTree,capacity,height};
}
export function createTreeEcology({terrain,columns,schema,geometry}){
 const f=columns.ledger.fields,k=Object.fromEntries(schema.map((x,i)=>[x.name,i])),batch=createFluxBatch(schema.length,Math.max(64,geometry.cells.length*2),Math.max(128,geometry.cells.length*14)),changed=new Set();
 const type=i=>terrain.trees[geometry.owner[i]],z=i=>terrain.elevation[i],keys=[],vals=[],demand=new Map();
 // A slot is a finite crown/soil patch. A dead individual never changes back
 // into that individual: only a conserved viable seed may found a new generation.
 const lives=terrain.trees.map((t,j)=>({alive:!t.potential,generation:t.potential?0:1,age:t.potential?0:Math.max(2,t.height*2)*365*DAY,stressTime:0,height:t.potential?0:t.height,radius:t.potential?0:t.radius,deadHeight:0,deadRadius:0,downHeight:0,downRadius:0,deadInitial:0,deadAge:0,seedAge:0,seedPrevious:0,leafFallTotal:0,damage:0,initialWood:t.potential?(t.woodMass??1)*.5:geometry.cellsByTree[j].reduce((s,i)=>s+f.treeWoodC[i],0)}));
 let elapsed=0,seedProduced=0,recruits=0,deaths=0,decayed=0,fallen=0;
 const livePools=["treeWood","treeReserve","treeLeaf","treeRoot"];
 function stock(p,i){return suffix.map(s=>f[p+s][i]);}
 function avail(name,i){return Math.max(0,f[name][i]-(demand.get(name+":"+i)??0));}
 function deltaG(p,i,s){return G*sumMass(s)*position(p,type(i),z(i),lives[geometry.owner[i]]);}
 function emit(i,o){keys.length=vals.length=0;let factor=1;for(const name in o){const q=o[name];if(q<0&&schema[k[name]].nonnegative!==false)factor=Math.min(factor,avail(name,i)/-q);}if(!(factor>0))return 0;for(const name in o){const q=o[name]*factor;if(q){keys.push(k[name]);vals.push(q);if(q<0&&schema[k[name]].nonnegative!==false){const id=name+":"+i;demand.set(id,(demand.get(id)??0)-q);}}}if(keys.length){batch.add(i,i,keys,vals);changed.add(i);}return factor;}
 function commit({air=true}={}){const cells=[...changed];if(batch.view().size){const factors=columns.ledger.stepBatch(batch);for(const i of cells)if(factors[i]<1-1e-9)throw Error("Tree ecology donor overdraw");}batch.reset();demand.clear();changed.clear();if(cells.length){columns.gravity?.reconcile({heat:"rootH",only:["root","vadose","litter","mineral","microbe"],cells});if(air)columns.gravity?.reconcile({heat:"airH",only:["air"],cells});columns.equilibrate(cells);}return cells;}
 function inventory(j,p){return geometry.cellsByTree[j].reduce((s,i)=>s+f[p+"C"][i],0);}
 function rootConditions(i){const t=type(i),traits=TREE_TYPES[t.kind]??TREE_TYPES.broadleaf,cap=terrain.porosity[i]*600,root=columns.local("root",i),deep=columns.local("vadose",i),sat=(root.liquid+root.ice)/Math.max(1,cap),wet=clamp(root.liquid/(cap*.5)),deepWet=clamp(deep.liquid/(terrain.porosity[i]*800*.45)),deepShare=clamp((traits.rootDepth-.6)/1.2)*clamp(f.treeRootC[i]/Math.max(.001,geometry.capacity[i]*3)),oxygen=clamp(f.soilO2[i]/Math.max(.0005,cap/1000*Math.max(.035,1-sat)*.12));
  // Oxygen availability, water ice, dry root and deep root strata jointly
  // limit uptake. Distinct root-water masses actually fund transpiration.
  const flood=traits.wet>.8?clamp(1-Math.max(0,sat-1)*.25):clamp((1.08-sat)/.30),aeration=clamp(Math.max(oxygen,(1-sat)*1.7)*flood+(traits.wet>.8?.2:0));
  return {traits,cap,root,deep,wet:clamp(wet*(1-deepShare)+deepWet*deepShare),deepShare,aeration,sat};
 }
 function photo(dt,forcing){
  const cal=forcing.calendar;for(const i of geometry.cells){const life=lives[geometry.owner[i]],leaf=f.treeLeafC[i];if(!life.alive||leaf<=0||f.leafRadiation[i]<=0)continue;const tree=type(i),r=rootConditions(i),plant=columns.bio.aboveground(i)+(columns.diversity?.landPlants[i]??0),share=leaf*3/(leaf*3+plant+1e-9),light=f.leafRadiation[i]*share,T=columns.airTemp(i),warm=clamp((T+1)/15)*clamp((42-T)/12),vpd=Math.max(0,columns.saturationKg(T)-f.vapor[i]),trans=tree.kind==="conifer"?125:165,rw=1-r.deepShare,dw=r.deepShare,temp=r.root.T*rw+r.deep.T*dw,latent=trans*(LV+(CV-CP)*temp),cap=geometry.capacity[i]*clamp((life.height/tree.height)**2,.000001,3),desired=cap*(cal?targetLeaf(tree,cal):.8);
   const c=Math.min(leaf*rate(.20*r.wet*r.aeration*warm,dt),light*.045/J,light/(J+latent),avail("co2C",i),avail("co2O",i)/OX,avail("mineralN",i)*25,avail("mineralP",i)*200,avail("rootWater",i)/Math.max(1e-12,(trans+1.5)*rw),dw>0?avail("vadoseWater",i)/((trans+1.5)*dw):Infinity,vpd/trans);if(!(c>0))continue;
   const rootFrac=clamp(.24+.15*(1-r.wet),.18,.42),leafFrac=leaf<desired?.35:.075,reserveFrac=.25,woodFrac=1-rootFrac-leafFrac-reserveFrac;
   const o={leafRadiation:-light,co2C:-c,co2O:-c*OX,o2:c*OX,rootWater:-c*(1.5+trans)*rw,vadoseWater:-c*(1.5+trans)*dw,vapor:c*trans,airH:c*trans*(LV+CV*temp),rootH:-c*(1.5+trans)*rw*CP*r.root.T,vadoseH:-c*(1.5+trans)*dw*CP*r.deep.T};
   let N=0,P=0;for(const [p,fraction] of [["treeLeaf",leafFrac],["treeReserve",reserveFrac],["treeWood",woodFrac],["treeRoot",rootFrac]]){const m=c*fraction,n=m/(p==="treeWood"?180:p==="treeRoot"?55:25),ph=m/(p==="treeWood"?1600:p==="treeRoot"?500:200),a=[m,1.5*m,n,ph,J*m,1.5*m*CP*temp,0];a[6]=deltaG(p,i,a);N+=n;P+=ph;for(let j=0;j<7;j++)add(o,p+suffix[j],a[j]);}
   o.mineralN=-N;o.mineralP=-P;let energy=0;for(const name in o)if(schema[k[name]].group==="energy")energy+=o[name];add(o,"rootH",-energy);emit(i,o);
  }commit({air:false});
 }
 function transfer(i,from,to,fraction){
  if(fraction<=0)return 0;const a=stock(from,i).map(v=>v*clamp(fraction)),o={};for(let j=0;j<7;j++)o[from+suffix[j]]=-a[j];
  if(to==="litter"){for(let j=0;j<6;j++)o[to+suffix[j]]=a[j];o.rootH=a[6];}
  else{let dg;if(from==="treeLeaf"&&to==="treeLeafLitter"&&lives[geometry.owner[i]].alive){const n=.45*a[2],p=.55*a[3],q=[0,0,n,p,0,0,0];a[2]-=n;a[3]-=p;o.treeReserveN=n;o.treeReserveP=p;const g=deltaG("treeReserve",i,q);o.treeReserveG=g;dg=deltaG(to,i,a);o.rootH=-g;}else dg=deltaG(to,i,a);for(let j=0;j<6;j++)o[to+suffix[j]]=a[j];o[to+"G"]=dg;o.rootH=(o.rootH??0)+a[6]-dg;}
  return a[0]*emit(i,o);
 }
 function kill(j){
  const l=lives[j];if(!l.alive)return;l.alive=false;l.deadHeight=l.height;l.deadRadius=l.radius;l.deadAge=0;l.deadInitial=inventory(j,"treeWood");deaths++;
  for(const i of geometry.cellsByTree[j]){const fall=transfer(i,"treeLeaf","treeLeafLitter",1);fallen+=fall;l.leafFallTotal+=fall;transfer(i,"treeReserve","litter",1);transfer(i,"treeRoot","litter",1);transfer(i,"treeWood","treeDeadwood",1);}commit();
 }
 function fallDeadwood(j){const l=lives[j];for(const i of geometry.cellsByTree[j])transfer(i,"treeDeadwood","treeDownwood",1);commit();l.downHeight=l.deadHeight;l.downRadius=l.deadRadius;l.deadHeight=0;l.deadRadius=0;}
 function reconcileGeometry(){for(const i of geometry.cells){const o={};let work=0;for(const p of pools){const v=stock(p,i),dg=deltaG(p,i,v)-v[6];if(dg){o[p+"G"]=dg;work+=dg;}}if(work)o.rootH=-work;if(Object.keys(o).length)emit(i,o);}commit({air:false});}
 function allometry(j){const l=lives[j],t=terrain.trees[j];if(!l.alive){l.height=0;l.radius=0;return;}const ratio=clamp(inventory(j,"treeWood")/Math.max(.001,l.initialWood),1e-9,3),scale=Math.cbrt(ratio);l.height=Math.max(.035,t.height*scale);l.radius=Math.max(.001,t.radius*scale);}
 function moveSeed(source,dest,fraction){const q=stock("treeSeed",source).map(x=>x*clamp(fraction));if(q[0]<=0||source===dest)return;const idx=suffix.map(s=>k["treeSeed"+s]);batch.add(source,dest,idx,q);changed.add(source);changed.add(dest);}
 // Wind and distance select actual seed landing cells; no external seed rain.
 // One seed bank per owner type prevents cross-species tissue transformation.
 function dispersal(dt,forcing){const routes=[],wx=forcing.windX??0,wz=forcing.windZ??0,wind=Math.hypot(wx,wz);
  for(let j=0;j<lives.length;j++){const l=lives[j],t=terrain.trees[j];if(!l.alive||l.age<5*365*DAY)continue;
   const n=geometry.cellsByTree[j],traits=TREE_TYPES[t.kind],season=forcing.calendar?.season??"summer";if(!["autumn","summer"].includes(season))continue;
   for(const i of n){const reserve=f.treeReserveC[i];seedProduced+=transfer(i,"treeReserve","treeSeed",rate(traits.seed*(reserve>geometry.capacity[i]*.14?1:.03),dt));}
   // Disperse among compatible patches within a finite wind-dependent range.
   const dests=terrain.trees.map((q,h)=>({h,dx:q.x-t.x,dz:q.z-t.z,kind:q.kind})).filter(q=>q.h!==j&&q.kind===t.kind&&geometry.cellsByTree[q.h].length&&Math.hypot(q.dx,q.dz)<12+wind*2);
   dests.sort((a,b)=>(Math.hypot(a.dx,a.dz)-(a.dx*wx+a.dz*wz)/Math.max(1,wind)*.6+(lives[a.h].alive?4:0))-(Math.hypot(b.dx,b.dz)-(b.dx*wx+b.dz*wz)/Math.max(1,wind)*.6+(lives[b.h].alive?4:0)));if(!dests.length)continue;
   const nearest=dests.slice(0,3),weight=nearest.map(q=>1/Math.max(1,Math.hypot(q.dx,q.dz))**2),total=weight.reduce((a,b)=>a+b,0);for(let k=0;k<nearest.length;k++){const q=nearest[k],dest=terrain.trees[q.h].cell,land=geometry.owner[dest]===q.h?dest:geometry.cellsByTree[q.h][0];routes.push([n,land,weight[k]/total]);}
  }commit();for(const [n,land,share] of routes)for(const i of n)moveSeed(i,land,rate(.06,dt)*share);commit();reconcileGeometry();
 }
 function germinate(j,dt,cal){const l=lives[j];if(l.alive||inventory(j,"treeDeadwood")+inventory(j,"treeDownwood")>Math.max(.05,l.deadInitial*.15)||!["spring","summer"].includes(cal.season))return false;const cells=geometry.cellsByTree[j],total=inventory(j,"treeSeed"),kind=terrain.trees[j].kind,minAge=(kind==="riparian"?2:kind==="conifer"?14:7)*DAY;if(total<.006||l.seedAge<minAge)return false;
  let best=null;for(const i of cells){const r=rootConditions(i),T=r.root.T;if(T>6&&T<32&&r.wet>.32&&r.aeration>.3&&f.treeSeedC[i]>.006&&(best===null||f.treeSeedC[i]>f.treeSeedC[best]))best=i;}if(best===null)return false;
  // Each recruitment consumes real seed tissue. No state restoration/revival.
  const fraction=Math.min(1,.012/f.treeSeedC[best]);l.alive=true;l.generation++;l.age=0;l.stressTime=0;l.damage=0;l.height=.12;l.radius=.004;recruits++;
  transfer(best,"treeSeed","treeRoot",fraction*.35);commit();
  transfer(best,"treeSeed","treeLeaf",Math.min(1, fraction*.30/(1-fraction*.35)));commit();
  transfer(best,"treeSeed","treeWood",Math.min(1,fraction*.20/(1-fraction*.65)));commit();
  transfer(best,"treeSeed","treeReserve",Math.min(1,fraction*.15/(1-fraction*.85)));commit();
  allometry(j);reconcileGeometry();return true;
 }
 function step(dt,forcing){
  const cal=forcing.calendar??{season:"spring",month:4,day:15};let leafFall=0,flush=0,respiration=0,rootLitter=0,deadwoodDecay=0;const cells=geometry.cells;columns.airMechanics?.snapshot(cells);
  for(const i of cells){
   const tree=type(i),l=lives[geometry.owner[i]],leaf=f.treeLeafC[i],r=rootConditions(i),target=geometry.capacity[i]*clamp((l.height/tree.height)**2,0,3)*targetLeaf(tree,cal),dry=1-r.wet,hot=clamp((columns.airTemp(i)-30)/14),stress=Math.max(dry,hot,1-r.aeration);
   if(l.alive){
    if(leaf>target){const m=(leaf-target)*rate(cal.season==="autumn"?.11:.06,dt),fall=transfer(i,"treeLeaf","treeLeafLitter",m/Math.max(1e-12,leaf));leafFall+=fall;l.leafFallTotal+=fall;}
    const fall=transfer(i,"treeLeaf","treeLeafLitter",rate(.0008+.045*stress,dt));leafFall+=fall;l.leafFallTotal+=fall;
    const reserve=f.treeReserveC[i],newLeaf=Math.min(Math.max(0,target-leaf),reserve*rate(.07*(1-stress),dt));if(newLeaf>0)flush+=transfer(i,"treeReserve","treeLeaf",newLeaf/reserve);
    rootLitter+=transfer(i,"treeRoot","litter",rate(.00065+.007*stress,dt));
   }
   const warm=2**clamp((r.root.T-15)/10,-4,3),oxygen=clamp(f.soilO2[i]/.005),water=clamp(r.wet*2);
   // Slow deadwood fragmentation and separate moist leaf-litter decay release
   // real organic material to the shared microbial food web. Oxygen and
   // moisture gate decay. Residual leaf material remains visible on the ground.
   const leafDecay=transfer(i,"treeLeafLitter","litter",rate(.025*warm*water*oxygen,dt));decayed+=leafDecay;
   deadwoodDecay+=transfer(i,"treeDeadwood","litter",rate(r.traits.deadDecay*warm*water*oxygen,dt));deadwoodDecay+=transfer(i,"treeDownwood","litter",rate(1.7*r.traits.deadDecay*warm*water*oxygen,dt));
   transfer(i,"treeSeed","litter",rate(.0006+.02*stress,dt));
  }commit();
  for(const i of cells){if(!lives[geometry.owner[i]].alive)continue;const T=columns.airTemp(i),factor=2**clamp((T-18)/10,-3,3);for(const [p,r] of [["treeLeaf",.007],["treeReserve",.003],["treeWood",.00002],["treeRoot",.009]]){const c=f[p+"C"][i];if(c<=0)continue;const below=p==="treeRoot",ox=below?"soilO2":"o2",co=below?"soilDIC":"co2C",coO=below?"soilCO2O":"co2O",m=Math.min(c*rate(r*factor,dt),avail(ox,i)/OX);if(!(m>0))continue;const d=stock(p,i).map(v=>v*m/c),o={[co]:m,[coO]:m*OX,[ox]:-m*OX,rootWater:d[1],mineralN:d[2],mineralP:d[3],rootH:d[4]+d[5]+d[6]};for(let j=0;j<7;j++)o[p+suffix[j]]=-d[j];respiration+=m*emit(i,o);}}
  commit({air:false});columns.airMechanics?.massExchange({cells});columns.gravity?.reconcile({heat:"airH",only:["air"],cells});
  for(let j=0;j<lives.length;j++){const l=lives[j],arr=geometry.cellsByTree[j];if(!arr.length)continue;if(l.alive){
    l.age+=dt;let stress=0,weight=0;for(const i of arr){const r=rootConditions(i),w=f.treeRootC[i];stress+=w*Math.max(0,1-r.wet/.18,1-r.aeration/.18);weight+=w;}stress/=Math.max(1e-12,weight);
    const reserve=inventory(j,"treeReserve"),wood=inventory(j,"treeWood"),roots=inventory(j,"treeRoot"),struct=wood+roots;
    const severe=stress>.65||reserve<Math.max(.00002,struct*.002)||roots<Math.max(.00001,wood*.015);
    l.stressTime=Math.max(0,l.stressTime+(severe?dt:-dt*.4));
    if(l.stressTime>45*DAY||struct<.00005||(!Number.isFinite(struct)))kill(j);
    else allometry(j);
   }else{
    l.deadAge+=dt;const residual=inventory(j,"treeDeadwood");if(l.deadInitial>0&&residual<l.deadInitial*.35&&l.deadHeight>0){fallDeadwood(j);}
   }
  }
  for(let j=0;j<lives.length;j++){const l=lives[j],m=inventory(j,"treeSeed");l.seedAge=m>0?(l.seedAge+dt)*Math.min(m,l.seedPrevious)/m:0;l.seedPrevious=m;}
  const prev=elapsed;elapsed+=dt;const dayCount=Math.floor(elapsed/DAY)-Math.floor(prev/DAY);if(dayCount>0){dispersal(dayCount*DAY,forcing);for(let j=0;j<lives.length;j++){const l=lives[j],m=inventory(j,"treeSeed");l.seedAge=m>0?l.seedAge*Math.min(m,l.seedPrevious)/m:0;l.seedPrevious=m;germinate(j,dt,cal);l.seedPrevious=inventory(j,"treeSeed");}}
  reconcileGeometry();fallen+=leafFall;return {leafFall,flush,respiration,rootLitter,deadwoodDecay,seedProduced,recruits,deaths,decayed,fallen};
 }
 function snapshot(){const n=lives.length,foliage=new Float32Array(n),wood=new Float32Array(n),visualHeight=new Float32Array(n),visualRadius=new Float32Array(n),alive=new Uint8Array(n),generation=new Uint32Array(n),deadwood=new Float32Array(n),totalDeadwood=new Float32Array(n),seed=new Float32Array(n),root=new Float32Array(n),deadHeight=new Float32Array(n),deadRadius=new Float32Array(n),downwood=new Float32Array(n),downHeight=new Float32Array(n),downRadius=new Float32Array(n),leafFallTotal=new Float64Array(n);
  for(let j=0;j<n;j++){const l=lives[j],t=terrain.trees[j],cap=t.leafCapacity*clamp((l.height/t.height)**2,1e-8,3);foliage[j]=l.alive?clamp(inventory(j,"treeLeaf")/Math.max(.000001,cap),0,1.15):0;wood[j]=inventory(j,"treeWood");root[j]=inventory(j,"treeRoot");alive[j]=l.alive?1:0;generation[j]=l.generation;deadwood[j]=inventory(j,"treeDeadwood");totalDeadwood[j]=deadwood[j]+inventory(j,"treeDownwood");seed[j]=inventory(j,"treeSeed");visualHeight[j]=l.alive?l.height:l.deadHeight;visualRadius[j]=l.alive?l.radius:l.deadRadius;deadHeight[j]=l.deadHeight;deadRadius[j]=l.deadRadius;downwood[j]=inventory(j,"treeDownwood");downHeight[j]=l.downHeight;downRadius[j]=l.downRadius;leafFallTotal[j]=l.leafFallTotal;}
  return {foliage,wood,visualHeight,visualRadius,alive,generation,deadwood,totalDeadwood,seed,root,deadHeight,deadRadius,downwood,downHeight,downRadius,leafFallTotal,leafLitter:Float32Array.from(f.treeLeafLitterC)};
 }
 function audit(){let gravityError=0;for(const i of geometry.cells)for(const p of pools){const s=stock(p,i);gravityError=Math.max(gravityError,Math.abs(s[6]-deltaG(p,i,s)));}return {gravityError,trees:terrain.trees.length,liveTrees:lives.filter(l=>l.alive).length,deaths,recruits,seedProduced};}
 function mechanicalDamage(cell,stressPa,dt){if(!Number.isFinite(stressPa)||stressPa<0||!Number.isFinite(dt)||dt<=0)throw Error("Invalid tree load");const j=geometry.owner[cell],l=lives[j],t=terrain.trees[j];if(!l||t.cell!==cell||(!l.alive&&l.deadHeight===0))return false;
  let sat=0;const cells=geometry.cellsByTree[j];for(const i of cells)sat+=rootConditions(i).sat;sat/=Math.max(1,cells.length);const rootRatio=inventory(j,"treeRoot")/Math.max(.00001,inventory(j,"treeWood")),anchorage=clamp(rootRatio/(TREE_TYPES[t.kind].root*.85),.20,1)*(1-.45*clamp((sat-.72)/.28)),strength=(t.kind==="broadleaf"?70e6:t.kind==="conifer"?53e6:45e6)*(l.alive?Math.min(1,anchorage):.35),ratio=stressPa/strength;
  l.damage=clamp(l.damage+Math.max(0,ratio-.55)**3*dt/180,0,1);
  if(ratio>=1||l.damage>=1){if(l.alive)kill(j);fallDeadwood(j);reconcileGeometry();return true;}return false;
 }
 function isStandingObstacle(cell){const j=geometry.owner[cell],l=lives[j];return !!(l&&terrain.trees[j].cell===cell&&(l.alive?l.height:l.deadHeight)>.5);}
 function beamSpecs(){return lives.map((l,j)=>{const t=terrain.trees[j],traits=TREE_TYPES[t.kind],standing=!l.alive&&l.deadHeight>0&&inventory(j,"treeDeadwood")>0,h=l.alive?l.height:l.deadHeight,r=l.alive?l.radius:l.deadRadius,wood=l.alive?inventory(j,"treeWood"):inventory(j,"treeDeadwood"),leaf=l.alive?inventory(j,"treeLeaf"):0;return {cell:t.cell,alive:l.alive||standing,height:h,radius:r,woodMass:wood*2,crownMass:l.alive?leaf*2.5:0,density:traits.density,E:traits.E*(standing?.55:1),dragArea:Math.max(.001,h*.45*traits.drag*(l.alive?( .22+.78*clamp(leaf/Math.max(.001,t.leafCapacity),0,1)): .15))};});}
 function save(){return {lives:lives.map(x=>({...x})),elapsed,seedProduced,recruits,deaths,decayed,fallen};}
 function restore(raw){if(!raw||!Array.isArray(raw.lives)||raw.lives.length!==lives.length)throw Error("Invalid tree lifecycle checkpoint");for(let j=0;j<lives.length;j++){const x=raw.lives[j];if(typeof x.alive!=="boolean"||!Number.isSafeInteger(x.generation)||x.generation<0||(!terrain.trees[j].potential&&x.generation<1)||x.alive&&x.generation<1||Object.keys(lives[j]).filter(k=>k!=="alive").some(k=>!Number.isFinite(x[k])||x[k]<0)||x.initialWood!==lives[j].initialWood)throw Error("Invalid tree lifecycle record");Object.assign(lives[j],x);}
  for(const x of ["elapsed","seedProduced","recruits","deaths","decayed","fallen"])if(!Number.isFinite(raw[x])||raw[x]<0)throw Error("Invalid tree lifecycle counters");
  ({elapsed,seedProduced,recruits,deaths,decayed,fallen}=raw);if(audit().gravityError>1e-6)throw Error("Tree lifecycle geometry differs from ledger");
 }
 return {photo,step,snapshot,audit,save,restore,reconcileGeometry,beamSpecs,mechanicalDamage,isStandingObstacle,leaf:f.treeLeafC};
}
