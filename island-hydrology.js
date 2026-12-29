// Conservative finite-cell water and dissolved-nutrient bookkeeping.
// Model time is accelerated; water volumes are m³, nutrient masses kg.
import {initAquatic,aquaticN,advanceAquatic} from "./island-systems.js?v=ecosystem-v2";
export function createHydrology(cells,{terrain,pondFactor,localEnv,buildings=[],roofAt=()=>-1,roofDrain=()=>null,erodibility=()=>1,itemWater=()=>0}){
  const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),area=.36,soilCap=area*.15,surfaceCap=area*.050,snowCap=area*.085,Ncap=.035;
  const airCap=5.0,duckCap=.00075;
  let vapor=2.8,pondLiquid=terrain.capacity*.76,pondIce=0,pondN=.008,duckWater=duckCap*.82,externalIn=0,externalOut=0,rainTotal=0,evapTotal=0,runoffTotal=0,infiltrationTotal=0,nExport=0,lastRain=0,lastRunoff=0,lastEvap=0,pondSilt=0,pondSuspended=0,sedimentExport=0,sedimentIn=0;
  let aquatic=initAquatic(pondN);pondN-=aquaticN(aquatic);
  const pondCapacity=()=>Math.max(terrain.capacity*.70,terrain.capacity-pondSilt),pondSurface=()=>terrain.pondLevel(pondLiquid+pondIce+pondSilt);
  for(const c of cells){c.baseHeight=c.height=terrain.height(c.p);c.relief=0;c.meshRelief=0;c.sediment=0;c.erodible=erodibility(c.p);c.pondCell=pondFactor(c.p)<1.04;c.soilV=soilCap*c.moisture;c.surfaceV=surfaceCap*c.water;c.snowV=snowCap*c.snow;c.iceV=surfaceCap*c.ice;c.nMass=Ncap*c.nutrient;c.erosion=0;c.runoff=0;}
  const waterTotal=()=>vapor+pondLiquid+pondIce+duckWater+itemWater()+buildings.reduce((sum,b)=>sum+b.roofWater+b.roofSnow,0)+cells.reduce((sum,c)=>sum+c.soilV+c.surfaceV+c.snowV+c.iceV,0);
  const initial=waterTotal();
  const nTotal=()=>pondN+aquaticN(aquatic)+cells.reduce((sum,c)=>sum+c.nMass,0);
  const initialN=nTotal();
  function airAdd(q){vapor+=Math.max(0,q);if(vapor>airCap){externalOut+=vapor-airCap;vapor=airCap;}}
  function precip(q){q=Math.max(0,q);if(q>vapor){externalIn+=q-vapor;vapor=q;}vapor-=q;rainTotal+=q;lastRain+=q;return q;}
  function evap(q){if(!q)return;airAdd(q);evapTotal+=q;lastEvap+=q;}
  function exportWater(q){externalOut+=q;runoffTotal+=q;lastRunoff+=q;}
  function overflow(){const total=pondLiquid+pondIce;if(total>pondCapacity()){const q=Math.min(pondLiquid,total-pondCapacity());if(q>0){const n=Math.min(pondN,pondN*q/Math.max(pondLiquid,1e-12)*.65);pondN-=n;nExport+=n;const sediment=Math.min(pondSuspended,pondSuspended*q/Math.max(pondLiquid,1e-12));pondSuspended-=sediment;sedimentExport+=sediment;pondLiquid-=q;exportWater(q);}const frozen=Math.max(0,pondLiquid+pondIce-pondCapacity());if(frozen){pondIce-=frozen;exportWater(frozen);}}}
  function normalize(c){c.moisture=C(c.soilV/soilCap,0,1);c.water=C(c.surfaceV/surfaceCap,0,1);c.snow=C(c.snowV/snowCap,0,1);c.ice=C(c.iceV/surfaceCap,0,1);c.nutrient=C(c.nMass/Ncap,0,1);c.surfaceDepth=c.surfaceV/area;}
  function transferSurface(src,dst,vol){
    const q=Math.min(src.surfaceV,Math.max(0,vol));if(q<1e-12)return;
    const n=Math.min(src.nMass,src.nMass*q/Math.max(soilCap*.2,src.soilV+src.surfaceV)*.18);
    src.surfaceV-=q;src.nMass-=n;if(q>(src.flowRate||0)){src.flowRate=q;src.flowTo=dst?dst.p.slice():null;}src.runoff+=q;src.erosion=C(src.erosion+q*1.8*(.3+src.compaction),0,1);
    const eroded=Math.min(q*.075*(.38+src.compaction)*src.erodible,Math.max(0,(src.relief+.12)*area));src.relief-=eroded/area;src.height=src.baseHeight+src.relief;src.sediment+=eroded;const moving=Math.min(src.sediment,eroded+src.sediment*q/Math.max(q,src.surfaceV+q));src.sediment-=moving;
    if(!dst){nExport+=n;sedimentExport+=moving;exportWater(q);}else if(dst.pondCell){pondLiquid+=q;pondN+=n;pondSuspended+=moving;}else{dst.surfaceV+=q;dst.nMass+=n;dst.sediment+=moving;}
  }
  function view(){
    const total=pondLiquid+pondIce,level=pondSurface();
    return {pondVolume:total,pondLiquid,pondIce,pondLevel:level,pondExtent:terrain.pondExtent(level),pondFill:C(total/pondCapacity(),0,1),iceCover:total>.001?C(pondIce/total,0,1):0,humidity:C(vapor/airCap,0,1),hydration:C(duckWater/duckCap,0,1),pondN,pondCapacity:pondCapacity(),waterQuality:{...aquatic,fishBiomassN:aquatic.fish,fishCount:Math.min(12,Math.max(0,aquatic.fish>.00002?Math.max(1,Math.round(aquatic.fish/.00008)):0)),sediment:pondSilt,turbidity:aquatic.turbidity}};
  }
  function step(dt,{airTemperature,daylight,weather,mulchAt}){
    lastRain=lastRunoff=lastEvap=0;
    const humidity=C(vapor/airCap,0,1);
    for(const c of cells){
      c.runoff=0;c.flowRate=0;c.flowTo=null;const warm=Math.max(0,c.temp),cold=Math.max(0,-c.temp),mulch=mulchAt(c.p);
      const rain=precip(dt*area*c.rain*.0027),snow=precip(dt*area*c.snowRate*.0018);
      const roof=roofAt(c.p);if(roof>=0&&buildings[roof]){const b=buildings[roof];b.roofWater+=rain;b.roofSnow+=snow;}
      else if(c.pondCell){pondLiquid+=rain;if(c.temp<0)pondIce+=snow;else pondLiquid+=snow;}
      else{c.surfaceV+=rain;c.snowV+=snow;}
      const melt=Math.min(c.snowV,dt*area*(warm*.00019+c.sun*.00042+c.rain*.00035));c.snowV-=melt;c.surfaceV+=melt;
      const freeze=Math.min(c.surfaceV,dt*area*cold*.00022),thaw=Math.min(c.iceV,dt*area*(warm*.00032+c.sun*.0003));c.surfaceV+=thaw-freeze;c.iceV+=freeze-thaw;
      const infiltration=Math.min(c.surfaceV,soilCap-c.soilV,dt*area*(.00065+.0028*(1-c.moisture))*(1-c.compaction*.65)*(mulch?1.18:1));if(infiltration>0){c.surfaceV-=infiltration;c.soilV+=infiltration;infiltrationTotal+=infiltration;}
      const e=dt*area*(.00008+warm*.000014+c.sun*.00032)*(.55+c.wind*.95)*(1-(c.airHumidity??humidity)*.55)*(1-c.rain*.70);
      const a=Math.min(c.surfaceV,e);c.surfaceV-=a;const b=Math.min(c.soilV,e*(.25+.55*c.moisture)*(mulch?.42:1)*(c.surfaceV>.002?.25:1));c.soilV-=b;evap(a+b);
      c.compaction=C(c.compaction-dt*(.006+c.moisture*.012+thaw*.8),0,1);c.erosion=C(c.erosion-dt*.0006,0,1);c.rootOxygen=C(c.rootOxygen+dt*.45*(C(1-.67*c.water-.35*c.moisture-.30*c.compaction)-c.rootOxygen),.01,1);
      if(!c.pondCell&&c.erodible>0){const settled=Math.min(c.sediment,Math.max(0,(.12-c.relief)*area),c.sediment*dt*(.24+.9*(1-c.water))*c.erodible);c.sediment-=settled;c.relief+=settled/area;c.height=c.baseHeight+c.relief;}
    }
    // Roof reservoirs intercept precipitation exactly once. Melt, runoff and
    // evaporation return to the same water ledger, instead of duplicating rain.
    for(let i=0;i<buildings.length;i++){const b=buildings[i],melt=Math.min(b.roofSnow,dt*(Math.max(0,b.wallTemp)*.00036+daylight*.0006));b.roofSnow-=melt;b.roofWater+=melt;const q=Math.min(b.roofWater,dt*(.018*b.roofWater+Math.max(0,b.roofWater-.006)*1.8));b.roofWater-=q;b.roofFlow=q/Math.max(dt,1e-9);const outlet=roofDrain(i);if(outlet){if(outlet.pondCell)pondLiquid+=q;else outlet.surfaceV+=q;}else exportWater(q);const e=Math.min(b.roofWater,dt*(.00012+Math.max(0,b.wallTemp)*.000015+daylight*.00026)*(1-humidity*.50));b.roofWater-=e;evap(e);}
    // Pairwise flux: each transfer is debited exactly once and credited exactly once.
    for(const c of cells)for(const n of c.neighbors){
      if(n.i<c.i||n.i===c.i&&n.j<c.j)continue;
      const delta=c.soilV-n.soilV;if(Math.abs(delta)<1e-10)continue;
      const a=delta>0?c:n,b=delta>0?n:c,q=Math.min(Math.abs(delta)*dt*.052,a.soilV,soilCap-b.soilV);if(q>0){a.soilV-=q;b.soilV+=q;}
    }
    // Surface water flows according to hydraulic head, not a screen-space mask.
    // Use conservative transfers; boundary and overflow are accounted exports.
    for(const c of cells){
      if(c.pondCell){if(c.surfaceV>0)transferSurface(c,c,c.surfaceV);continue;}
      if(c.surfaceV<1e-8)continue;
      const head=c.height+c.surfaceV/area;
      const sorted=c.neighbors.map(n=>({n,slope:head-(n.pondCell?Math.max(n.height,pondSurface()):n.height+n.surfaceV/area)})).filter(q=>q.slope>.005).sort((a,b)=>b.slope-a.slope);
      let available=c.surfaceV;
      for(const {n,slope} of sorted){const volume=Math.min(available,c.surfaceV,dt*area*slope*(.024+.04*c.water));transferSurface(c,n,volume);available-=volume;if(available<=0)break;}
      if(c.neighbors.length<4&&terrain.edgeDistance(c.p)<.82&&c.surfaceV>.001){const q=Math.min(c.surfaceV,dt*area*(.0015+.10*c.surfaceV/area));transferSurface(c,null,q);}
      if(c.surfaceV>surfaceCap*2&&sorted.length)transferSurface(c,sorted[0].n,(c.surfaceV-surfaceCap*2)*.5);
    }
    // Pond liquid/ice and vapor use the same volume ledger.
    const total=pondLiquid+pondIce,level=pondSurface(),pondArea=terrain.pondArea(level);
    const cold=Math.max(0,-airTemperature),warm=Math.max(0,airTemperature);
    const freeze=Math.min(pondLiquid,dt*pondArea*cold*.0022),thaw=Math.min(pondIce,dt*pondArea*(warm*.0022+daylight*.0012));pondLiquid+=thaw-freeze;pondIce+=freeze-thaw;
    const pondEvap=Math.min(pondLiquid,dt*pondArea*(.00008+warm*.000042+daylight*.00043)*(.6+weather.wind)*(1-humidity*.54));pondLiquid-=pondEvap;evap(pondEvap);
    // Exchange with the surrounding atmosphere replenishes vapor during storms and exports excess in dry weather.
    const target=airCap*C(.40+.48*(weather.rain||0)+.30*(weather.snow||0)+.23*(weather.fog||0)+.12*(weather.cloud||0),.25,.97),exchange=dt*(.12+.14*(weather.wind||0))*(target-vapor);if(exchange>0){vapor+=exchange;externalIn+=exchange;}else{const q=Math.min(vapor,-exchange);vapor-=q;externalOut+=q;}const settled=Math.min(pondSuspended,pondSuspended*dt*.22);pondSuspended-=settled;pondSilt+=settled;if(pondSilt>terrain.capacity*.30){sedimentExport+=pondSilt-terrain.capacity*.30;pondSilt=terrain.capacity*.30;}
    overflow();advanceAquatic(aquatic,dt,{liquid:pondLiquid,airTemp:airTemperature,light:daylight*(1-weather.cloud*.6),wind:weather.wind,ice:pondIce/Math.max(1e-9,pondLiquid+pondIce),silt:pondSuspended,nutrient:pondN,take:q=>{const u=Math.min(pondN,q);pondN-=u;return u;},release:q=>{pondN+=q;}});for(const c of cells)normalize(c);
  }
  function depositN(p,q){q=Math.max(0,q);if(pondFactor(p)<1.04)pondN+=q;else{const c=localEnv(p);c.nMass+=q;normalize(c);}return q;}
  function absorbItem(p,q){q=Math.max(0,q);const c=localEnv(p);let n=0;if(c?.pondCell){n=Math.min(pondLiquid,q);pondLiquid-=n;}else if(c){const a=Math.min(c.surfaceV,q);c.surfaceV-=a;const b=Math.min(c.soilV,q-a);c.soilV-=b;n=a+b;normalize(c);}if(n<q){const a=Math.min(vapor,q-n);vapor-=a;n+=a;}return n;}
  function releaseItemWater(q,exported=false){q=Math.max(0,q);if(exported)exportWater(q);else evap(q);}
  function depositSediment(p,q){q=Math.max(0,q);const c=localEnv(p);if(!c||!Number.isFinite(q))return;sedimentIn+=q;if(c.pondCell)pondSuspended+=q;else c.sediment+=q;}
  function takeN(p,q){const c=localEnv(p),n=Math.max(0,Math.min(c.nMass,q));c.nMass-=n;normalize(c);return n;}
  function transpire(p,q){const c=localEnv(p),n=Math.max(0,Math.min(c.soilV,q));c.soilV-=n;evap(n);normalize(c);return n;}
  function drink(q){if(pondIce/(pondLiquid+pondIce||1)>.58)return 0;const n= Math.max(0,Math.min(pondLiquid,duckCap-duckWater,q));pondLiquid-=n;duckWater+=n;return n;}
  function metabolize(q){const n=Math.max(0,Math.min(duckWater,q));duckWater-=n;evap(n);return n;}
  function subsurfaceStats(){const total=waterTotal();return {...view(),soil:cells.reduce((s,c)=>s+c.soilV,0),surface:cells.reduce((s,c)=>s+c.surfaceV,0),snow:cells.reduce((s,c)=>s+c.snowV,0),ice:cells.reduce((s,c)=>s+c.iceV,0),vapor,duckWater,initialWater:initial,itemWater:itemWater(),waterIn:externalIn,waterOut:externalOut,waterTotal:total,waterError:total-initial-externalIn+externalOut,precipitation:rainTotal,evaporation:evapTotal,runoff:runoffTotal,infiltration:infiltrationTotal,lastRain,lastRunoff,lastEvap,initialN,nTotal:nTotal(),nExport,roofStorage:buildings.reduce((s,b)=>s+b.roofWater+b.roofSnow,0),sedimentIn,sedimentExport,pondSilt,pondSuspended,sedimentError:cells.reduce((s,c)=>s+c.relief*area+c.sediment,0)+pondSilt+pondSuspended+sedimentExport-sedimentIn};}
  function saveState(){return {vapor,pondLiquid,pondIce,pondN,duckWater,externalIn,externalOut,rainTotal,evapTotal,runoffTotal,infiltrationTotal,nExport,lastRain,lastRunoff,lastEvap,pondSilt,pondSuspended,sedimentExport,sedimentIn,aquatic:{...aquatic}};}
  function restoreState(s){const keys=["vapor","pondLiquid","pondIce","pondN","duckWater","externalIn","externalOut","rainTotal","evapTotal","runoffTotal","infiltrationTotal","nExport","lastRain","lastRunoff","lastEvap"];if(!s||keys.some(k=>!Number.isFinite(s[k])||s[k]<0))throw new Error("Invalid water ledger");({vapor,pondLiquid,pondIce,pondN,duckWater,externalIn,externalOut,rainTotal,evapTotal,runoffTotal,infiltrationTotal,nExport,lastRain,lastRunoff,lastEvap}=s);
    if(s.aquatic){if(Object.keys(aquatic).some(k=>!Number.isFinite(s.aquatic[k])||s.aquatic[k]<0))throw new Error("Invalid aquatic state");aquatic={...s.aquatic};}
    else{aquatic=initAquatic(pondN);pondN-=aquaticN(aquatic);}
    for(const k of ["pondSilt","pondSuspended","sedimentExport","sedimentIn"])if(s[k]!==undefined&&(!Number.isFinite(s[k])||s[k]<0))throw new Error("Invalid sediment state");
    pondSilt=s.pondSilt??0;pondSuspended=s.pondSuspended??0;sedimentExport=s.sedimentExport??0;sedimentIn=s.sedimentIn??0;
  }
  return Object.freeze({step,view,stats:subsurfaceStats,depositN,depositSediment,absorbItem,releaseItemWater,takeN,transpire,drink,metabolize,normalize,saveState,restoreState});
}
