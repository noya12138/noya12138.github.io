import {WORLD} from './island-core.js?v=0.1.10.1';
import {soilNutrientProfile} from "./island-soil-nutrients.js?v=0.1.10.1";
import {validLeafTone,legacyLeafTone,mixLeafTone,airLeafTone,groundLeafTone} from "./island-leaf-tone.js?v=0.1.10.1";
// Conservative leaf litter and soil organic nutrient stores (kg C/N).
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export const HUMUS_TURNOVER_PER_YEAR=.025;
const fields=["humusC","humusN","freshLeafC","freshLeafN","agedLeafC","agedLeafN"];
export const nutrientN=c=>(c.humusN||0)+(c.freshLeafN||0)+(c.agedLeafN||0);
export function validNutrient(c){return fields.every(k=>Number.isFinite(c[k])&&c[k]>=0)&&["freshLeafTone","agedLeafTone"].every(k=>c[k]===undefined||validLeafTone(c[k]));}
export function initNutrient(c,trees,roofAt,trailZ,profile=null){
 for(const k of fields)c[k]=0;delete c.freshLeafTone;delete c.agedLeafTone;
 if(c.pondCell||roofAt(c.p)>=0)return [0,0];
 if(profile){const q=soilNutrientProfile(c,profile);c.humusC=q.humusC;c.humusN=q.humusN;return [c.humusC,c.humusN];}
 const root=Math.max(...trees.map(([x,z])=>Math.exp(-((c.p[0]-x)**2+(c.p[1]-z)**2)/4)));
 const path=C(Math.abs(c.p[1]-trailZ(c.p[0]))/.65,.20,1),patch=.72+.28*Math.sin(c.p[0]*1.09+c.p[1]*1.61)**2;
 c.humusC=(.125+.19*root+.055*c.moisture)*path*patch;c.humusN=c.humusC/14;
 return [c.humusC,c.humusN];
}
export function newLitter(trees){return {pending:trees.map(()=>({c:0,n:0})),air:[],next:1,fallen:0,decayed:0};}
export function litterAir(s,key){return s.pending.reduce((a,p)=>a+p[key],0)+s.air.reduce((a,p)=>a+p[key],0);}
export function validLitter(s,n){return s&&Array.isArray(s.pending)&&s.pending.length===n&&Array.isArray(s.air)&&s.air.length<=100&&Number.isSafeInteger(s.next)&&s.next>0&&[s.fallen,s.decayed].every(x=>Number.isFinite(x)&&x>=0)&&[...s.pending,...s.air].every(p=>[p.c,p.n].every(x=>Number.isFinite(x)&&x>=0)&&(p.tone===undefined||validLeafTone(p.tone)))&&s.air.every(p=>Number.isSafeInteger(p.id)&&p.tree>=0&&p.tree<n&&[p.x,p.z,p.y,p.age,p.phase,p.vx,p.vz].every(Number.isFinite));}
export function shedLeaf(s,index,c,n,tone){const p=s.pending[index];if(c>0&&validLeafTone(tone))p.tone=mixLeafTone(p.tone??legacyLeafTone(index),p.c,tone,c);p.c+=c;p.n+=n;}
export function advanceLitter(s,dt,{trees,random,localEnv,height,onIsland,pondFactor,roofAt,hydro,carbon}){
 for(let i=0;i<trees.length;i++){
  const p=s.pending[i];if(p.c<.00055||s.air.length>=100)continue;
  const [x,z,size]=trees[i],a=random()*Math.PI*2,r=Math.sqrt(random())*size*.38,q=Math.min(p.c,.0020),n=p.n*(q/p.c); // divide first: an exhausted donor transfers its nitrogen exactly
  const tone=p.tone?.slice();p.c-=q;p.n-=n;if(p.c<=0)delete p.tone;s.air.push({...(tone?{tone}:{}),id:s.next++,tree:i,c:q,n,x:x+Math.cos(a)*r,z:z+Math.sin(a)*r,y:height([x,z])+size*(.65+random()*.78),age:0,phase:random()*6.28,vx:0,vz:0});
 }
 for(let i=s.air.length-1;i>=0;i--){
  const p=s.air[i],cell=localEnv([p.x,p.z]);p.age+=dt;
  p.vx+=(.22*(cell.windX||0)-p.vx)*Math.min(1,dt*3);p.vz+=(.22*(cell.windZ||0)-p.vz)*Math.min(1,dt*3);
  p.x+=dt*(p.vx+.16*Math.sin(p.age*5+p.phase));p.z+=dt*(p.vz+.12*Math.cos(p.age*4+p.phase));
  p.y-=dt*(p.tree===0?.76:.51)*(1+.22*Math.sin(p.age*6+p.phase));
  const pos=[p.x,p.z];if(!onIsland(pos)){carbon.output(p.c);hydro.exportLitterN(p.n);s.air.splice(i,1);continue;}
  if(p.y>height(pos)+.025&&p.age<12)continue;
  if(pondFactor(pos)<1.04)hydro.depositOrganic(pos,p.c,p.n);
  else{let dest=localEnv(pos);if(roofAt(dest.p)>=0||dest.pondCell)dest=dest.neighbors.find(q=>!q.pondCell&&roofAt(q.p)<0)||dest;dest.freshLeafTone=mixLeafTone(groundLeafTone(dest,false),dest.freshLeafC,airLeafTone(p),p.c);dest.freshLeafC+=p.c;dest.freshLeafN+=p.n;}
  s.fallen+=p.c;s.air.splice(i,1);
 }
}
export function advanceNutrient(c,dt,activity,hydro,carbon,s){
 if(c.pondCell)return;
 const temp=C((c.soilTemp+4)/24,0,1.5),wet=C((c.moisture-.08)/.40)*C(1.15-c.moisture*.6),oxygen=C(c.rootOxygen,.05,1),rate=temp*wet*oxygen*C(activity,.05,2.4);
 const move=(from,to,q)=>{if(q>0){c[to+"Tone"]=mixLeafTone(groundLeafTone(c,to==="agedLeaf"),c[to+"C"],groundLeafTone(c,from==="agedLeaf"),q);}const n=c[from+"C"]>0?c[from+"N"]*q/c[from+"C"]:0;c[from+"C"]-=q;c[from+"N"]-=n;c[to+"C"]+=q;c[to+"N"]+=n;if(c[from+"C"]<=0)delete c[from+"Tone"];};
 move("freshLeaf","agedLeaf",Math.min(c.freshLeafC,dt*c.freshLeafC*.013*rate));
 const decay=Math.min(c.agedLeafC,dt*c.agedLeafC*.009*rate);
 if(decay>0){const n=c.agedLeafN*decay/c.agedLeafC;c.agedLeafC-=decay;c.agedLeafN-=n;if(c.agedLeafC<=0)delete c.agedLeafTone;c.humusC+=decay*.62;c.humusN+=n*.62;carbon.deposit(c,decay*.38);hydro.depositN(c.p,n*.38);s.decayed+=decay;}
 // Stable humus is long-lived. Representative 2.5% annual turnover at
 // favorable activity (not 0.8% per simulated month irrespective of conditions).
 const mineral=c.humusC*(-Math.expm1(-dt*HUMUS_TURNOVER_PER_YEAR*rate/(365.2425*WORLD.activeSecondsPerDay)));
 if(mineral>0){const n=c.humusN*mineral/c.humusC;c.humusC-=mineral;c.humusN-=n;carbon.deposit(c,mineral);
 // This N was already in nonliving organic matter; it must not draw
 // phosphorus from the shared living biomass. Organic P has its own flux.
 hydro.depositN(c.p,n,true);}
}
export function driftLitter(cells,dt,roofAt,hydro){
 const credits=[];
 for(const c of cells){if(c.pondCell||c.freshLeafC<=0)continue;
 const flow=c.flowTo&&c.flowRate>.0001,wind=c.wind>.35;if(!flow&&!wind)continue;
 const dst=flow?c.neighbors.find(n=>n.p[0]===c.flowTo[0]&&n.p[1]===c.flowTo[1]):c.neighbors.reduce((best,n)=>{const score=(n.p[0]-c.p[0])*(c.windX||0)+(n.p[1]-c.p[1])*(c.windZ||0);return score>(best?.score||0)?{n,score}:best;},null)?.n;
 if(!dst||roofAt(dst.p)>=0)continue;
 const f=C(dt*(flow?.12:.035)*(flow?C(c.flowRate/.001):c.wind)*(1-.7*c.moisture)*(1-.9*c.snow),0,.2),q=c.freshLeafC*f,n=c.freshLeafN*f;const tone=groundLeafTone(c,false);c.freshLeafC-=q;c.freshLeafN-=n;if(c.freshLeafC<=0)delete c.freshLeafTone;credits.push([dst,q,n,tone]);
 }
 for(const [dst,q,n,tone] of credits){if(dst.pondCell)hydro.depositOrganic(dst.p,q,n);else{if(q>0)dst.freshLeafTone=mixLeafTone(groundLeafTone(dst,false),dst.freshLeafC,tone,q);dst.freshLeafC+=q;dst.freshLeafN+=n;}}
}
export function nutrientStats(cells,s){const o={humusC:0,humusN:0,fresh:0,aged:0,litterN:0,air:litterAir(s,"c"),fallen:s.fallen,decayed:s.decayed};for(const c of cells){o.humusC+=c.humusC;o.humusN+=c.humusN;o.fresh+=c.freshLeafC;o.aged+=c.agedLeafC;o.litterN+=c.freshLeafN+c.agedLeafN;}return o;}
