import {vaporCapacityRatio,darcyVolume,surfaceDeposition} from "./island-environment.js?v=layout-36";
import {WORLD,CALENDAR_RATE,VELOCITY_TO_MS,SOIL_PROFILE,aquiferWaterVolume} from "./island-core.js?v=layout-36";
import {WATER_CP,soilLiquid,groundLiquid,vadoseLiquid,unfrozenFraction,changeLandWater} from "./island-transport.js?v=layout-36";
import {landWater,addLandWater} from "./island-aquatic-carbon.js?v=layout-36";
// Accelerated, reduced-order coupled water cycle. Volumes m³, dissolved
// nitrogen kg, liquid sensible heat J (0°C reference), dissolved oxygen g.
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const sum=(xs,key)=>xs.reduce((s,x)=>s+x[key],0);
function pairs(cells){const map=new Map(cells.map((c,i)=>[c,i])),out=[];for(let i=0;i<cells.length;i++)for(const n of cells[i].neighbors){const j=map.get(n);if(j!==undefined&&j>i)out.push([i,j]);}return out;}
// Representative fine sediment layer at the pond bed, not the conductivity
// of the whole aquifer. Conductances in series; for a disconnected aquifer
// cap leakage at the bottom of the low-permeability bed (MODFLOW RIV approach).
// Rates represent synthetic clayey-loam sediment, not a measured site.
export const POND_BED=Object.freeze({thicknessM:.30,conductivityMS:2e-8,aquiferPathM:1.50});
export function pondBedExchange({stageM,bedM,groundHeadM,areaM2,seconds,conductivityMS=POND_BED.conductivityMS,thicknessM=POND_BED.thicknessM,aquiferPathM=POND_BED.aquiferPathM,aquiferConductivityMS=SOIL_PROFILE.groundConductivityMS}){
 if(![stageM,bedM,groundHeadM,areaM2,seconds,conductivityMS,thicknessM,aquiferPathM,aquiferConductivityMS].every(Number.isFinite)||areaM2<0||seconds<0||conductivityMS<=0||thicknessM<=0||aquiferPathM<0||aquiferConductivityMS<=0)throw Error("Invalid pond bed hydraulics");
 const stage=Math.max(bedM,stageM),resistance=thicknessM/conductivityMS+aquiferPathM/aquiferConductivityMS;
 if(groundHeadM>stage)return areaM2*seconds*(groundHeadM-stage)/resistance;
 if(stage<=bedM)return 0;
 return -areaM2*seconds*(stage-Math.max(groundHeadM,bedM-thicknessM))/resistance;
}
// Representative loam shape and saturated conductivity (Carsel-Parrish
// tabulation, USDA ARS P1754). Retain the world's measured-by-design porosity
// and residual fraction; this is not a site-fitted retention curve.
export const ROOT_HYDRAULICS=Object.freeze({alphaPerM:3.6,n:1.56,conductivityMS:24.96/100/86400,tortuosity:.5});
export function rootHydraulicState(theta,{porosity=SOIL_PROFILE.rootPorosity,residual=SOIL_PROFILE.residualWater}={}){
 const {alphaPerM,n,conductivityMS,tortuosity}=ROOT_HYDRAULICS,m=1-1/n;
 const se=porosity>residual?C((theta-residual)/(porosity-residual)):0,positive=Math.max(1e-8,se),power=positive**(1/m);
 return {pressureHeadM:-((1/power-1)**(1/n))/alphaPerM,conductivityMS:se===0?0:conductivityMS*se**tortuosity*(1-(1-power)**m)**2,effectiveSaturation:se};
}
// A conservative two-reservoir reduction of the Darcy-Buckingham equation.
// q>0 means downward recharge; q<0 upward capillary flow. Root midpoint is
// the representative unsaturated head, water table is the saturated head.
// The unsaturated path shares the root-zone effective K; no unmodeled
// vadose water source or instant field-capacity drain.
export function rootAquiferExchange({rootWater,rootIce=0,rootCapacity,groundWater,groundIce=0,groundCapacity,areaM2,seconds,compaction=0,conductivityScale=1}){
 if(areaM2<=0||seconds<=0||rootCapacity<=0||groundCapacity<=0)return 0;
 const {rootDepthM,aquiferDepthM,rootPorosity,residualWater}=SOIL_PROFILE,soilLiquid=Math.max(0,rootWater-rootIce),groundLiquid=Math.max(0,groundWater-groundIce),porosity=rootPorosity*Math.max(0,1-rootIce/rootCapacity);
 const soilState=q=>rootHydraulicState(rootPorosity*(soilLiquid-q)/rootCapacity,{porosity,residual:residualWater});
 const distance=q=>rootDepthM/2+aquiferDepthM*(1-C((groundWater+q)/groundCapacity));
 const state=soilState(0),d=distance(0),head=d+state.pressureHeadM;
 const freeze=(rootWater>0?soilLiquid/rootWater:1)**3*(groundWater>0?groundLiquid/groundWater:1)**3;
 const rate=state.conductivityMS*conductivityScale*(1-.65*C(compaction))*freeze*head/d;
 if(!Number.isFinite(rate)||rate===0)return 0;
 const down=rate>0,limit=down?Math.min(Math.max(0,soilLiquid-rootCapacity*residualWater/rootPorosity),Math.max(0,groundCapacity-groundWater)):Math.min(groundLiquid,Math.max(0,rootCapacity-rootWater));
 let q=Math.min(Math.abs(rate)*areaM2*seconds,limit)*(down?1:-1);
 // Bound a large explicit step by the equilibrium of the two finite stores.
 // Head difference decreases monotonically as positive q drains root water.
 const gap=q=>distance(q)+soilState(q).pressureHeadM;
 if(q!==0&&gap(q)*head<0){let lo=0,hi=q;for(let k=0;k<28;k++){const mid=(lo+hi)/2;if(gap(mid)*head>0)lo=mid;else hi=mid;}q=lo;}
 return q;
}
// Two finite Darcy-Buckingham interfaces in the existing below-root profile.
// Vadose water is the drainable (above residual) fraction of unsaturated
// pore space. Its capacity contracts as the water table rises; no new soil
// volume or free water is introduced. Shared local thermal node remains an
// explicit reduced-order approximation. Interface K uses midpoint effective
// saturation; dry-end suction is regularized to a finite 50 m pressure head.
const headState=se=>{const s=rootHydraulicState(SOIL_PROFILE.residualWater+(SOIL_PROFILE.rootPorosity-SOIL_PROFILE.residualWater)*C(se));return {...s,pressureHeadM:Math.max(-50,s.pressureHeadM)};};
function boundedDarcy(gap,k,d,area,seconds,lo,hi){
 const h=gap(0);if(!Number.isFinite(h)||!Number.isFinite(k)||d<=0||k<=0||area<=0||seconds<=0||h===0)return 0;
 let q=Math.max(lo,Math.min(hi,k*area*seconds*h/d));
 if(q!==0&&gap(q)*h<0){let a=0,b=q;for(let i=0;i<24;i++){const m=(a+b)/2;if(gap(m)*h>0)a=m;else b=m;}q=a;}
 return q;
}
export function vadoseFluxes({rootWater,rootIce=0,rootCapacity,vadoseWater,vadoseIce=0,groundWater,groundIce=0,groundCapacity,areaM2,seconds,compaction=0,conductivityScale=1}){
 const {rootPorosity,residualWater,rootDepthM,aquiferDepthM}=SOIL_PROFILE,room=Math.max(0,groundCapacity-groundWater),vLiquid=Math.max(0,vadoseWater-vadoseIce),rLiquid=Math.max(0,rootWater-rootIce),gLiquid=Math.max(0,groundWater-groundIce);
 if(!(rootCapacity>0&&groundCapacity>0&&room>1e-10))return {root:0,table:0};
 const unsat=aquiferDepthM*room/groundCapacity,rootSE=q=>C((rootPorosity*(rLiquid-q)/rootCapacity-residualWater)/(rootPorosity-residualWater)),vadoseSE=q=>C((vLiquid+q)/room),r0=rootSE(0),v0=vadoseSE(0),freeze=(rootWater>0?rLiquid/rootWater:1)**3*(vadoseWater>0?vLiquid/vadoseWater:1)**3,dist=rootDepthM/2+unsat/2;
 const root=boundedDarcy(q=>dist+headState(rootSE(q)).pressureHeadM-headState(vadoseSE(q)).pressureHeadM,headState((r0+v0)/2).conductivityMS*conductivityScale*(1-.65*C(compaction))*freeze,dist,areaM2,seconds,-Math.min(vLiquid,Math.max(0,rootCapacity-rootWater)),Math.min(Math.max(0,rLiquid-rootCapacity*residualWater/rootPorosity),Math.max(0,room-vadoseWater)));
 // Shared capacity means the next vadose-to-table transfer cannot overfill
 // either store. Recompute cap and pressure head as the table moves.
 const wet=vLiquid+root,total=vadoseWater+root,tableSE=q=>C((wet-q)/Math.max(room-q,1e-12)),tableDistance=q=>Math.max(.001,aquiferDepthM*(room-q)/groundCapacity/2),d=tableDistance(0),se=tableSE(0),iceFactor=(total>0?wet/total:1)**3*(groundWater>0?gLiquid/groundWater:1)**3;
 const table=boundedDarcy(q=>tableDistance(q)+headState(tableSE(q)).pressureHeadM,headState((se+1)/2).conductivityMS*conductivityScale*iceFactor,d,areaM2,seconds,-gLiquid,Math.min(wet,room));
 return {root,table};
}
export function createGroundwater(cells,{area,soilCap,edgeDistance,pondBedArea=null,pondFloor=null}){
  const depth=SOIL_PROFILE.aquiferDepthM/WORLD.lengthMeters,bottom=depth+SOIL_PROFILE.rootDepthM/WORLD.lengthMeters,capacity=aquiferWaterVolume(area),land=cells.filter(c=>!c.pondCell),edges=pairs(land);
  const contacts=land.map(c=>c.neighbors.filter(n=>n.pondCell).length),contactTotal=contacts.reduce((a,b)=>a+b,0),pondCells=cells.filter(c=>c.pondCell),bottomLevel=pondFloor??Math.min(...pondCells.map(c=>c.height));
  const wetArea=pondBedArea??(()=>area*pondCells.length);
  const fields=["recharge","capillary","baseflow","leakage","discharge","leachedN","overflow","migrationIn","rootUptake"];
  let totals=Object.fromEntries(fields.map(k=>[k,0])),budget={initial:0,baseIn:0,baseOut:0},deferredBudget=false;const vadoseKeys=["rootIn","rootReturn","tableIn","tableOut","rootUptake"];let vadoseBudget={initial:0,surfaceSeepage:0,...Object.fromEntries(vadoseKeys.map(k=>[k,0]))};
  const grossIn=()=>totals.recharge+totals.leakage+totals.migrationIn,grossOut=()=>totals.capillary+totals.baseflow+totals.discharge+totals.overflow+totals.rootUptake;
  const rebaseBudget=()=>{budget={initial:sum(cells,"groundV"),baseIn:grossIn(),baseOut:grossOut()};deferredBudget=false;};
  function budgetStats(){const stock=sum(cells,"groundV"),input=grossIn()-budget.baseIn,output=grossOut()-budget.baseOut;return {initial:budget.initial,stock,input,output,error:stock-budget.initial-input+output};}
  const head=c=>c.height-bottom+c.groundV/(area*SOIL_PROFILE.specificYield);
  const updateHeads=()=>{for(const c of cells)c.waterTable=head(c);};
  const thickness=c=>Math.min(depth,groundLiquid(c)/(area*SOIL_PROFILE.specificYield))*WORLD.lengthMeters;
  function reset(){for(const c of cells){c.groundV=0;c.groundIceV=0;c.groundN=0;c.vadoseV=0;c.vadoseIceV=0;c.vadoseN=0;c.waterTable=c.height-bottom;}vadoseBudget={initial:0,surfaceSeepage:0,...Object.fromEntries(vadoseKeys.map(k=>[k,0]))};rebaseBudget();}
  reset();
  function step(dt,{pondLevel,pondIn,pondOut,exportOut}){
    for(const c of land){
      const V=WORLD.volumeM3,room=Math.max(0,capacity-c.groundV),args={rootWater:c.soilV*V,rootIce:(c.soilIceV||0)*V,rootCapacity:soilCap*V,vadoseWater:c.vadoseV*V,vadoseIce:c.vadoseIceV*V,groundWater:c.groundV*V,groundIce:(c.groundIceV||0)*V,groundCapacity:capacity*V,areaM2:area*WORLD.lengthMeters**2,seconds:dt*CALENDAR_RATE,compaction:c.compaction||0,conductivityScale:c.hydraulicScale??1};
      function move(from,to,q){if(q<=0)return 0;const mobile=from==="soil"?soilLiquid(c):from==="vadose"?vadoseLiquid(c):groundLiquid(c),nk=from==="soil"?"nMass":from+"N",target=to==="soil"?"nMass":to+"N";q=Math.min(q,mobile);if(q<=0)return 0;const n=from==="soil"?Math.min(c[nk],c[nk]*q/Math.max(mobile,1e-12)*.18,q*.008):c[nk]*q/Math.max(mobile,1e-12),load=landWater(c,from,q,mobile);addLandWater(c,to,load);c[from+"V"]-=q;c[to+"V"]+=q;c[nk]-=n;c[target]+=n;if(from==="soil")totals.leachedN+=n;return q;}
      if(room<=1e-12&&c.vadoseV===0){const q=rootAquiferExchange(args)/V;if(q>0)totals.recharge+=move("soil","ground",Math.min(q,room));else totals.capillary+=move("ground","soil",Math.min(-q,Math.max(0,soilCap-c.soilV)));continue;}
      const flux=vadoseFluxes(args),root=flux.root/V,table=flux.table/V;
      if(root>0)vadoseBudget.rootIn+=move("soil","vadose",Math.min(root,Math.max(0,room-c.vadoseV)));else vadoseBudget.rootReturn+=move("vadose","soil",Math.min(-root,Math.max(0,soilCap-c.soilV)));
      if(table>0){const q=move("vadose","ground",Math.min(table,Math.max(0,capacity-c.groundV)));totals.recharge+=q;vadoseBudget.tableOut+=q;}else{const q=move("ground","vadose",-table);totals.capillary+=q;vadoseBudget.tableIn+=q;}
    }
    const flows=[],out=new Float64Array(land.length);
    for(const [i,j] of edges){const a=land[i],b=land[j],d=head(a)-head(b);if(Math.abs(d)<1e-8)continue;const from=d>0?i:j,to=d>0?j:i,q=darcyVolume({conductivity:SOIL_PROFILE.groundConductivityMS,faceM2:WORLD.fieldSpacing*WORLD.lengthMeters*thickness(land[from]),gradient:Math.abs(d)/WORLD.fieldSpacing,dt});if(q>0){out[from]+=q;flows.push([from,to,q]);}}
    const dn=new Float64Array(land.length),available=land.map(groundLiquid),temps=land.map(c=>c.soilTemp),n0=land.map(c=>c.groundN),remaining=available.slice(),credits=[];
    for(const [i,j,q] of flows){const c=land[i],v=q*Math.min(1,available[i]/Math.max(out[i],1e-12));if(v<=0)continue;const n=n0[i]*v/Math.max(available[i],1e-12);dn[i]-=n;dn[j]+=n;const load=landWater(c,"ground",v,remaining[i]);remaining[i]-=v;changeLandWater(c,"groundV",-v);credits.push([j,v,temps[i],load]);}
    for(const [j,v,t,load] of credits){changeLandWater(land[j],"groundV",v,t);addLandWater(land[j],"ground",load);}
    for(let i=0;i<land.length;i++){const c=land[i];c.groundN=Math.max(0,c.groundN+dn[i]);
      if(c.groundV+c.vadoseV>capacity){
        // Saturation excess first wets available root pore space; only the
        // remaining liquid emerges as surface seepage and enters terrain routing.
        let excess=Math.min(groundLiquid(c),c.groundV+c.vadoseV-capacity);for(const to of ["soil","surface"]){const q=Math.min(excess,to==="soil"?Math.max(0,soilCap-c.soilV):excess);if(q<=0)continue;const liquid=groundLiquid(c),n=c.groundN*q/liquid,load=landWater(c,"ground",q,liquid),t=c.soilTemp;addLandWater(c,to,load);if(to==="soil"){c.groundV-=q;c.soilV+=q;}else{changeLandWater(c,"groundV",-q);changeLandWater(c,"surfaceV",q,t);vadoseBudget.surfaceSeepage+=q;}c.groundN-=n;c.nMass+=n;totals.overflow+=q;excess-=q;}
      }
      if(contacts[i]>0){
        const L=WORLD.lengthMeters,areaM2=Math.max(0,head(c)>pondLevel?wetArea(Math.max(pondLevel,bottomLevel+1e-7)):wetArea(pondLevel))*L*L*contacts[i]/contactTotal;
        const signed=pondBedExchange({stageM:pondLevel*L,bedM:bottomLevel*L,groundHeadM:head(c)*L,areaM2,seconds:dt*CALENDAR_RATE})/WORLD.volumeM3;
        if(signed>0&&groundLiquid(c)>1e-12){const q=Math.min(groundLiquid(c),signed),n=c.groundN*q/groundLiquid(c),load=landWater(c,"ground",q,groundLiquid(c)),t=c.soilTemp;changeLandWater(c,"groundV",-q);c.groundN-=n;pondIn(q,n,t,load);totals.baseflow+=q;}
        else if(signed<0&&c.groundV+c.vadoseV<capacity){const req=Math.min(Math.max(0,capacity-c.groundV-c.vadoseV),-signed);const {q,n,load,temp}=pondOut(req);if(load)addLandWater(c,"ground",load);changeLandWater(c,"groundV",q,temp??c.soilTemp);c.groundN+=n;totals.leakage+=q;}
      }
      if(c.neighbors.length<4&&edgeDistance(c.p)<.82&&groundLiquid(c)>1e-12){const q=Math.min(groundLiquid(c),darcyVolume({conductivity:SOIL_PROFILE.groundConductivityMS,faceM2:WORLD.fieldSpacing*WORLD.lengthMeters*thickness(c),gradient:thickness(c)/(WORLD.fieldSpacing*WORLD.lengthMeters),dt})),n=c.groundN*q/groundLiquid(c),load=landWater(c,"ground",q,groundLiquid(c));changeLandWater(c,"groundV",-q);c.groundN-=n;exportOut(q,n,load);totals.discharge+=q;}
      c.waterTable=head(c);
    }
  }
  function stats(){const vadose=sum(cells,"vadoseV"),input=vadoseBudget.rootIn+vadoseBudget.tableIn,output=vadoseBudget.rootReturn+vadoseBudget.tableOut+vadoseBudget.rootUptake;return {vadose:{volume:vadose,ice:sum(cells,"vadoseIceV"),nitrogen:sum(cells,"vadoseN"),capacity:Math.max(0,capacity*land.length-sum(cells,"groundV")),...vadoseBudget,budget:{initial:vadoseBudget.initial,stock:vadose,input,output,error:vadose-vadoseBudget.initial-input+output}},volume:sum(cells,"groundV"),nitrogen:sum(cells,"groundN"),capacity:capacity*land.length,meanDepth:land.reduce((s,c)=>s+c.height-c.waterTable,0)/Math.max(1,land.length),...totals,budget:budgetStats()};}
  function restore(s){const vb=s?.vadoseBudget;if(vb&&(!Number.isFinite(vb.rootUptake??0)||(vb.rootUptake??0)<0||!Number.isFinite(vb.surfaceSeepage??0)||(vb.surfaceSeepage??0)<0||!["initial",...vadoseKeys.filter(k=>k!=="rootUptake")].every(k=>Number.isFinite(vb[k])&&vb[k]>=0)))throw Error("Invalid vadose water ledger");vadoseBudget=vb?{...vb,rootUptake:vb.rootUptake??0,surfaceSeepage:vb.surfaceSeepage??0}:{initial:0,surfaceSeepage:0,...Object.fromEntries(vadoseKeys.map(k=>[k,0]))};if(!s){totals=Object.fromEntries(fields.map(k=>[k,0]));rebaseBudget();return;}if(fields.some(k=>!Number.isFinite(s[k]??(["overflow","migrationIn","rootUptake"].includes(k)?0:NaN))||(s[k]??0)<0))throw Error("Invalid groundwater ledger");totals=Object.fromEntries(fields.map(k=>[k,s[k]??0]));if(!s.budget)deferredBudget=true;else{deferredBudget=false;if(!["initial","baseIn","baseOut"].every(k=>Number.isFinite(s.budget[k])&&s.budget[k]>=0)||s.budget.baseIn>grossIn()+1e-9||s.budget.baseOut>grossOut()+1e-9)throw Error("Invalid groundwater budget");budget={...s.budget};}}
  function validate(){for(const c of cells)if(!Number.isFinite(c.groundV)||c.groundV<0||c.groundV+c.vadoseV>capacity+1e-9||![c.vadoseV,c.vadoseIceV,c.vadoseN].every(x=>Number.isFinite(x)&&x>=0)||c.vadoseIceV>c.vadoseV+1e-12||!Number.isFinite(c.groundN)||c.groundN<0||!Number.isFinite(c.waterTable))throw Error("Invalid groundwater field");}
  return {takeRootWater:(c,request,access)=>{const a=Math.min(Math.max(0,request),access.deepAvailable,vadoseLiquid(c));if(a){changeLandWater(c,"vadoseV",-a);vadoseBudget.rootUptake+=a;}const b=Math.min(Math.max(0,request-a),access.groundAvailable,groundLiquid(c));if(b){changeLandWater(c,"groundV",-b);totals.rootUptake+=b;}c.waterTable=head(c);return a+b;},step,stats,save:()=>({...totals,budget:{...budget},vadoseBudget:{...vadoseBudget}}),restore,reset,validate,updateHeads,finalizeRestore:()=>{if(deferredBudget)rebaseBudget();},recordMigration:q=>{totals.migrationIn+=q;}};
}
export function createVaporField(cells,airCap,initial){
  const edges=pairs(cells),base=airCap/cells.length;
  let dew=0,frost=0,transported=0;
  function reset(v){for(const c of cells){c.airWater=v/cells.length;c.airCapacity=base;c.airHumidity=C(c.airWater/base);}}
  reset(initial);
  function add(q,c){if(!q)return;if(c){c.airWater+=q;}else{const each=q/cells.length;for(const x of cells)x.airWater+=each;}}
  function take(q,total,c){let left=Math.min(total,q);if(c){const a=Math.min(c.airWater,left);c.airWater-=a;left-=a;total-=a;}
    if(left>0&&total>0){const f=Math.min(1,left/total);for(const x of cells)x.airWater*=1-f;}}
  function step(dt,condense,skin=c=>({temperature:c.surfaceTemp??c.airTemp,capacity:Infinity})){
    const flows=[],out=new Float64Array(cells.length);for(const [i,j] of edges){
      const a=cells[i],b=cells[j],dx=b.p[0]-a.p[0],dz=b.p[1]-a.p[1],wind=((a.windX+b.windX)*dx+(a.windZ+b.windZ)*dz)/(WORLD.fieldSpacing*2);
      const q=dt*(.14*(a.airWater-b.airWater)+.065*wind*(wind>=0?a.airWater:b.airWater));if(Math.abs(q)<1e-12)continue;const src=q>0?i:j,dst=q>0?j:i,v=Math.abs(q);flows.push([src,dst,v]);out[src]+=v;
    }
    const delta=new Float64Array(cells.length);for(const [i,j,q] of flows){const v=q*Math.min(1,cells[i].airWater/Math.max(out[i],1e-12));delta[i]-=v;delta[j]+=v;transported+=v;}
    for(let i=0;i<cells.length;i++){const c=cells[i];c.airWater=Math.max(0,c.airWater+delta[i]);c.airCapacity=base*vaporCapacityRatio(c.airTemp);
      // Dew/frost is controlled by the actual exchange surface, aerodynamic
      // mass transfer and available vapor, not upper-air supersaturation.
      const target=skin(c),rh=C(c.airWater/c.airCapacity),deposits=target.deposits?target.deposits(rh):[surfaceDeposition({airTemp:c.airTemp,surfaceTemp:target.temperature,humidity:rh,wind:Math.hypot(c.windX||0,c.windZ||0)*VELOCITY_TO_MS,capacity:target.capacity},WORLD.fieldArea,dt)];
      for(const deposit of deposits){const q=Math.min(c.airWater,deposit.volume);if(q>0){c.airWater-=q;dew+=q;if(deposit.frozen)frost+=q;condense(c,q,deposit.frozen);}}
      c.airHumidity=C(c.airWater/c.airCapacity);
    }
  }
  function stats(v){return {volume:sum(cells,"airWater"),error:sum(cells,"airWater")-v,dew,frost,transported,relativeHumidity:sum(cells,"airHumidity")/cells.length};}
  function restore(s){if(!s){dew=frost=transported=0;return;}if(!Number.isFinite(s.dew)||!Number.isFinite(s.transported)||s.dew<0||s.transported<0||!Number.isFinite(s.frost??0)||(s.frost??0)<0||(s.frost??0)>s.dew+1e-12)throw Error("Invalid vapor ledger");({dew,transported}=s);frost=s.frost??0;}
  function validate(v){if(cells.some(c=>!Number.isFinite(c.airWater)||c.airWater<0||!Number.isFinite(c.airCapacity)||c.airCapacity<=0||!Number.isFinite(c.airHumidity)||c.airHumidity<0||c.airHumidity>1)||Math.abs(sum(cells,"airWater")-v)>1e-8)throw Error("Invalid vapor field");}
  return {add,take,step,stats,save:()=>({dew,frost,transported}),restore,reset,validate};
}
const CP=WATER_CP,F=.45;
export function createPondColumn(volume,temp=13,oxygen=8.2){
  // A fixed-fraction surface/deep box model with conservative entrainment,
  // advected sensible heat and O₂; not a 3-D fluid solver.
  let v=0,h1=0,h2=0,o1=0,o2=0,initialHeat=0,initialOxygen=0,heatNet=0,oxygenNet=0,mixed=0;
  const t1=()=>v>1e-12?h1/(CP*v*F):0,t2=()=>v>1e-12?h2/(CP*v*(1-F)):0,d1=()=>v>1e-12?o1/(v*F):0,d2=()=>v>1e-12?o2/(v*(1-F)):0;
  function reset(vol,t,o){v=vol;h1=CP*v*F*t;h2=CP*v*(1-F)*t;o1=v*F*o;o2=v*(1-F)*o;initialHeat=h1+h2;initialOxygen=o1+o2;heatNet=oxygenNet=mixed=0;}
  reset(volume,temp,oxygen);
  function add(q,t,o=8,layer="top"){if(!q)return;const h=CP*q*Math.max(0,t),g=q*C(o,0,14);if(layer==="deep"){h2+=h;o2+=g;const part=q*F/(v*(1-F)+q),hd=h2*part,od=o2*part;h2-=hd;o2-=od;h1+=hd;o1+=od;}else{h1+=h;o1+=g;const part=q*(1-F)/(v*F+q),hd=h1*part,od=o1*part;h1-=hd;o1-=od;h2+=hd;o2+=od;}v+=q;heatNet+=h;oxygenNet+=g;}
  function remove(q,layer="top"){q=Math.min(v,q);if(!q)return 0;const upper=layer==="deep"?Math.max(0,q-v*(1-F)):Math.min(v*F,q),lower=q-upper,hu=h1*upper/Math.max(v*F,1e-12),ou=o1*upper/Math.max(v*F,1e-12),hd=h2*lower/Math.max(v*(1-F),1e-12),od=o2*lower/Math.max(v*(1-F),1e-12);
    h1-=hu;h2-=hd;o1-=ou;o2-=od;const next=v-q,u=v*F-upper,l=v*(1-F)-lower,diff=next*F-u;
    if(diff>0){const f=diff/Math.max(l,1e-12),th=h2*f,to=o2*f;h1+=th;h2-=th;o1+=to;o2-=to;}else if(diff<0){const f=-diff/Math.max(u,1e-12),th=h1*f,to=o1*f;h1-=th;h2+=th;o1-=to;o2+=to;}v=next;heatNet-=hu+hd;oxygenNet-=ou+od;
    let removed=hu+hd;if(v<1e-12){removed+=h1+h2;heatNet-=h1+h2;oxygenNet-=o1+o2;h1=h2=o1=o2=0;}return removed;
  }
  function availableSurfaceHeat(){return Math.max(0,h1);}
  function warmSurface(j){const used=Math.min(Math.max(0,j),Math.max(0,CP*v*F*45-h1));h1+=used;heatNet+=used;return j-used;}
  function coolSurface(j){const used=Math.min(Math.max(0,h1),Math.max(0,j));h1-=used;heatNet-=used;return j-used;}
  function mixLayers(dt,wind,ice){const density=t=>1-7e-6*(t-4)**2,overturn=density(t1())>density(t2())+.00002,rate=.018+.16*wind*(1-ice*.90)+(overturn?.16:0);return Math.min(v*F,v*(1-F))*(1-Math.exp(-dt*rate));}
  function heat(dt,{airTemp,light,wind,ice,bedTemp,surfaceHandled=false}){if(v<1e-12)return;
    const q1=surfaceHandled?0:(C(airTemp+2.2*light,0,45)-t1())*CP*v*F*(1-Math.exp(-dt*(.07+.025*wind)*(1-ice*.78)));
    const q2=(C(bedTemp,0,35)-t2())*CP*v*(1-F)*(1-Math.exp(-dt*.009));h1+=q1;h2+=q2;heatNet+=q1+q2;
    const q=mixLayers(dt,wind,ice),j=CP*q*(t1()-t2());h1-=j;h2+=j;mixed+=q;
  }
  function oxygenStep(dt,{light,wind,ice,production,respiration,aeration,saturation}){if(v<1e-12)return 0;
    const before=o1+o2,top=v*F,deep=v*(1-F);const gas=(saturation-d1())*aeration*top*dt;
    o1=C(o1+gas+dt*(production-respiration*.58),0,14*top);o2=C(o2-dt*(respiration*.42+.014*(1-light)*deep),0,14*deep);
    oxygenNet+=o1+o2-before;
    const q=mixLayers(dt,wind,ice),g=q*(d1()-d2());o1-=g;o2+=g;
    return .65*d1()+.35*d2();
  }
  function oxygenCarbonStep(dt,{wind,ice,aeration,saturation,prod,used}){if(v<1e-12)return 0;const before=o1+o2,top=v*F,deep=v*(1-F),gas=(saturation-d1())*aeration*top*dt;o1=C(o1+prod[0]-used[0]+gas,0,14*top);o2=C(o2+prod[1]-used[1],0,14*deep);oxygenNet+=o1+o2-before;const q=mixLayers(dt,wind,ice),g=q*(d1()-d2());o1-=g;o2+=g;return .65*d1()+.35*d2();}
  function stats(){return {volume:v,surfaceTemp:t1(),deepTemp:t2(),surfaceOxygen:d1(),deepOxygen:d2(),heat:h1+h2,heatError:h1+h2-initialHeat-heatNet,oxygenMass:o1+o2,oxygenError:o1+o2-initialOxygen-oxygenNet,mixed,heatNet,oxygenNet};}
  function save(){return {v,h1,h2,o1,o2,initialHeat,initialOxygen,heatNet,oxygenNet,mixed};}
  function restore(s,expected){if(!s||["v","h1","h2","o1","o2","initialHeat","initialOxygen","heatNet","oxygenNet","mixed"].some(k=>!Number.isFinite(s[k]))||Math.abs(s.v-expected)>1e-8||["v","h1","h2","o1","o2","initialHeat","initialOxygen","mixed"].some(k=>s[k]<-1e-8))throw Error("Invalid pond column");if(s.v>1e-12&&(s.h1/(CP*s.v*F)>60||s.h2/(CP*s.v*(1-F))>60||s.o1/(s.v*F)>14.00001||s.o2/(s.v*(1-F))>14.00001))throw Error("Invalid pond layer concentration");({v,h1,h2,o1,o2,initialHeat,initialOxygen,heatNet,oxygenNet,mixed}=s);}
  return {add,remove,coolSurface,surfaceVolume:()=>v*F,availableSurfaceHeat,warmSurface,heat,oxygenStep,oxygenCarbonStep,exchangeVolume:mixLayers,stats,save,restore,reset};
}
