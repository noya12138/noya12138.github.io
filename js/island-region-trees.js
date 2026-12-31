// Dimensional woody ecology: separate actual structural, reserve and leaf
// stores. Crown neighborhoods occupy real 1 m cells and share finite light,
// minerals, water and oxygen with herbs, wild cohorts and soil.
import {createFluxBatch} from "./island-control-volume.js?v=0.0.1.0";
const J=39e6,G=9.81,CP=4186,CV=1850,LV=2450000,OX=32/12,DAY=86400,clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),rate=(r,dt)=>-Math.expm1(-Math.max(0,r)*dt/DAY);
export const TREE_TYPES=Object.freeze({broadleaf:{density:610,E:10e9,leaf:.025,reserve:.045,drag:1.0},conifer:{density:470,E:9e9,leaf:.028,reserve:.037,drag:.75},riparian:{density:420,E:6.8e9,leaf:.032,reserve:.050,drag:1.15}});
const pools=["treeWood","treeReserve","treeLeaf"],suffix=["C","WE","N","P","Chemical","H","G"],groups=["carbon","water","nitrogen","phosphorus","energy","energy","energy"];
export const TREE_FIELDS=Object.freeze(pools.flatMap(p=>suffix.map((s,j)=>({name:p+s,group:groups[j],...(j>=5?{nonnegative:false}:{})}))));
const sumMass=s=>s[0]+s[1]+s[2]+s[3],add=(o,k,v)=>{o[k]=(o[k]??0)+v;};
function position(p,tree,z){return z+tree.height*(p==="treeLeaf"?.79:p==="treeReserve"?.35:.46);}
function targetLeaf(t,c){if(t.kind==="conifer")return .8+.2*(c.season==="summer"?1:.6);const m=c.month,d=c.day/31,v=m===3?.1+.35*d:m===4?.45+.5*d:m===5?1:m>=6&&m<=8?1:m===9?1-.45*d:m===10?.55*(1-d):.025;return clamp(v,.025,1);}
export function initialTreeEcology(terrain,T=15){
 const n=terrain.count,initial=Object.fromEntries(TREE_FIELDS.map(k=>[k.name,new Float64Array(n)])),owner=new Int32Array(n).fill(-1),cellsByTree=terrain.trees.map(()=>[]),capacity=new Float64Array(n),height=new Float64Array(n),cells=[];
 // Overlapping crown cells belong to the nearest trunk, deterministically.
 for(let j=0;j<terrain.trees.length;j++){const tree=terrain.trees[j],p=terrain.cellGrid[tree.cell],row=Math.floor(p/terrain.width),col=p%terrain.width,rad=Math.max(2,Math.min(4,Math.round(tree.height*.29)));
  for(let dz=-rad;dz<=rad;dz++)for(let dx=-rad;dx<=rad;dx++){if(dx*dx+dz*dz>rad*rad)continue;const x=col+dx,z=row+dz;if(x<0||z<0||x>=terrain.width||z>=terrain.height)continue;const i=terrain.graph.ids[z*terrain.width+x];if(i<0||terrain.poolCover[i])continue;const old=owner[i];if(old>=0){const q=terrain.trees[old];if((q.x-terrain.x[i])**2+(q.z-terrain.z[i])**2<=dx*dx+dz*dz)continue;}owner[i]=j;}
 }
 for(let i=0;i<n;i++)if(owner[i]>=0){cells.push(i);cellsByTree[owner[i]].push(i);}
 for(let j=0;j<terrain.trees.length;j++){const tree=terrain.trees[j],type=TREE_TYPES[tree.kind]??TREE_TYPES.broadleaf,arr=cellsByTree[j];if(!arr.length)continue;
  const structuralMass=.5*type.density*Math.PI*tree.radius**2*tree.height,C=structuralMass*.5,leafMax=C*type.leaf,reserve=C*type.reserve,leaf=leafMax*(tree.kind==="conifer"?.92:.65);
  tree.woodMass=structuralMass;tree.leafCapacity=leafMax;
  for(const i of arr){capacity[i]=leafMax/arr.length;height[i]=tree.height;for(const [p,c] of [["treeWood",C/arr.length],["treeReserve",(reserve+leafMax-leaf)/arr.length],["treeLeaf",leaf/arr.length]]){
   // Carbon tissue chemistry follows the existing carbohydrate-equivalent
   // convention; wood has lower N/P concentration than foliage.
   const N=c/(p==="treeWood"?180:25),P=c/(p==="treeWood"?1600:200),WE=1.5*c,H=WE*CP*T,G0=G*(c+WE+N+P)*position(p,tree,terrain.elevation[i]),q=[c,WE,N,P,J*c,H,G0];for(let k=0;k<7;k++)initial[p+suffix[k]][i]=q[k];
  }}
 }
 return {initial,owner,cells,cellsByTree,capacity,height};
}
export function createTreeEcology({terrain,columns,schema,geometry}){
 const f=columns.ledger.fields,k=Object.fromEntries(schema.map((x,i)=>[x.name,i])),batch=createFluxBatch(schema.length,Math.max(64,geometry.cells.length*2),Math.max(128,geometry.cells.length*14)),changed=new Set();
 const type=i=>terrain.trees[geometry.owner[i]],z=i=>terrain.elevation[i],keys=[],vals=[],demand=new Map();
 function stock(p,i){return suffix.map(s=>f[p+s][i]);}
 function avail(name,i){return Math.max(0,f[name][i]-(demand.get(name+":"+i)??0));}
 function deltaG(p,i,s){return G*sumMass(s)*position(p,type(i),z(i));}
 function emit(i,o){keys.length=vals.length=0;let factor=1;for(const name in o){const q=o[name];if(q<0&&schema[k[name]].nonnegative!==false)factor=Math.min(factor,avail(name,i)/-q);}if(!(factor>0))return 0;for(const name in o){const q=o[name]*factor;if(q){keys.push(k[name]);vals.push(q);if(q<0&&schema[k[name]].nonnegative!==false){const id=name+":"+i;demand.set(id,(demand.get(id)??0)-q);}}}if(keys.length){batch.add(i,i,keys,vals);changed.add(i);}return factor;}
 function commit({air=true}={}){const cells=[...changed];if(batch.view().size){const factors=columns.ledger.stepBatch(batch);for(const i of cells)if(factors[i]<1-1e-9)throw Error("Tree ecology donor overdraw");}batch.reset();demand.clear();changed.clear();if(cells.length){columns.gravity?.reconcile({heat:"rootH",only:["root","litter","mineral"],cells});if(air)columns.gravity?.reconcile({heat:"airH",only:["air"],cells});columns.equilibrate(cells);}return cells;}
 function photo(dt,forcing){
  const cal=forcing.calendar;for(const i of geometry.cells){const leaf=f.treeLeafC[i];if(leaf<=0||f.leafRadiation[i]<=0)continue;const tree=type(i),plant=f.plantC[i]+(columns.diversity?.landPlants[i]??0),share=leaf*3/(leaf*3+plant+1e-9),light=f.leafRadiation[i]*share,T=columns.airTemp(i),root=columns.local("root",i),wet=clamp(root.liquid/(terrain.porosity[i]*600*.60)),warm=clamp((T+1)/15)*clamp((42-T)/12),vpd=Math.max(0,columns.saturationKg(T)-f.vapor[i]),trans=tree.kind==="conifer"?125:165,latent=trans*(LV+(CV-CP)*root.T),cap=geometry.capacity[i],desired=cap*(cal?targetLeaf(tree,cal):.8);
   const c=Math.min(leaf*rate(.20*wet*warm,dt),light*.045/J,light/(J+latent),avail("co2C",i),avail("co2O",i)/OX,avail("mineralN",i)*25,avail("mineralP",i)*200,avail("rootWater",i)/(trans+1.5),vpd/trans);if(!(c>0))continue;
   let leafFrac=leaf<desired?.55:.08,reserveFrac=.45,woodFrac=1-leafFrac-reserveFrac;if(woodFrac<0){reserveFrac+=woodFrac;woodFrac=0;}
   const o={leafRadiation:-light,co2C:-c,co2O:-c*OX,o2:c*OX,rootWater:-c*(1.5+trans),vapor:c*trans,airH:c*trans*(LV+CV*root.T),rootH:-c*(1.5+trans)*CP*root.T};
   let N=0,P=0;for(const [p,fraction] of [["treeLeaf",leafFrac],["treeReserve",reserveFrac],["treeWood",woodFrac]]){const m=c*fraction,n=m/(p==="treeWood"?180:25),ph=m/(p==="treeWood"?1600:200),a=[m,1.5*m,n,ph,J*m,1.5*m*CP*root.T,0];a[6]=deltaG(p,i,a);N+=n;P+=ph;for(let j=0;j<7;j++)add(o,p+suffix[j],a[j]);}
   o.mineralN=-N;o.mineralP=-P;let energy=0;for(const name in o)if(schema[k[name]].group==="energy")energy+=o[name];add(o,"rootH",-energy);emit(i,o);
  }commit({air:false});
 }
 function transfer(i,from,to,fraction){
  if(fraction<=0)return 0;const a=stock(from,i).map(v=>v*clamp(fraction)),o={};for(let j=0;j<7;j++)o[from+suffix[j]]=-a[j];
  if(to==="litter"){for(let j=0;j<6;j++)o[to+suffix[j]]=a[j];o.rootH=a[6];}
  else{let dg=deltaG(to,i,a);for(let j=0;j<6;j++)o[to+suffix[j]]=a[j];o[to+"G"]=dg;o.rootH=a[6]-dg;}
  return a[0]*emit(i,o);
 }
 function step(dt,forcing){
  const cal=forcing.calendar??{season:"spring",month:4,day:15};let leafFall=0,flush=0,respiration=0;
  const cells=geometry.cells;columns.airMechanics?.snapshot(cells);
  for(const i of cells){
   const tree=type(i),leaf=f.treeLeafC[i],target=geometry.capacity[i]*targetLeaf(tree,cal),root=columns.local("root",i),dry=clamp(1-root.liquid/Math.max(1,terrain.porosity[i]*600*.35)),hot=clamp((columns.airTemp(i)-30)/14),stress=Math.max(dry,hot);
   if(leaf>target){const m=(leaf-target)*rate(cal.season==="autumn"?.11:.06,dt);leafFall+=transfer(i,"treeLeaf","litter",m/Math.max(1e-12,leaf));}
   leafFall+=transfer(i,"treeLeaf","litter",rate(.0008+.045*stress,dt));
   const reserve=f.treeReserveC[i],newLeaf=Math.min(Math.max(0,target-leaf),reserve*rate(.07*(1-stress),dt));if(newLeaf>0)flush+=transfer(i,"treeReserve","treeLeaf",newLeaf/reserve);
  }commit();
  for(const i of cells){const T=columns.airTemp(i),factor=2**clamp((T-18)/10,-3,3);for(const [p,r] of [["treeLeaf",.007],["treeReserve",.003],["treeWood",.00002]]){const c=f[p+"C"][i];if(c<=0)continue;const m=Math.min(c*rate(r*factor,dt),avail("o2",i)/OX);if(!(m>0))continue;const d=stock(p,i).map(v=>v*m/c),o={co2C:m,co2O:m*OX,o2:-m*OX,rootWater:d[1],mineralN:d[2],mineralP:d[3],rootH:d[4]+d[5]+d[6]};for(let j=0;j<7;j++)o[p+suffix[j]]=-d[j];respiration+=m*emit(i,o);}}
  commit({air:false});columns.airMechanics?.massExchange({cells});columns.gravity?.reconcile({heat:"airH",only:["air"],cells});
  return {leafFall,flush,respiration};
 }
 function snapshot(){const foliage=new Float32Array(terrain.trees.length),wood=new Float32Array(terrain.trees.length);for(let j=0;j<terrain.trees.length;j++){let C=0,M=0;for(const i of geometry.cellsByTree[j]){C+=f.treeLeafC[i];M+=f.treeWoodC[i];}foliage[j]=clamp(C/Math.max(.001,terrain.trees[j].leafCapacity),0,1.15);wood[j]=M;}return {foliage,wood};}
 function audit(){let gravityError=0;for(const i of geometry.cells)for(const p of pools){const s=stock(p,i);gravityError=Math.max(gravityError,Math.abs(s[6]-deltaG(p,i,s)));}return {gravityError,trees:terrain.trees.length};}
 return {photo,step,snapshot,audit,leaf:f.treeLeafC};
}
