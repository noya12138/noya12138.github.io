// Conservative finite-cell water and dissolved-nutrient bookkeeping.
// Model time is accelerated; water volumes are m³, nutrient masses kg.
export function createHydrology(cells,{terrain,pondFactor,localEnv}){
  const C=(v,a,b)=>Math.max(a,Math.min(b,v)),area=.36,soilCap=area*.15,surfaceCap=area*.050,snowCap=area*.085,Ncap=.035;
  const airCap=5.0,duckCap=.00075;
  let vapor=2.8,pondLiquid=terrain.capacity*.76,pondIce=0,pondN=.008,duckWater=duckCap*.82,externalIn=0,externalOut=0,rainTotal=0,evapTotal=0,runoffTotal=0,infiltrationTotal=0,nExport=0,lastRain=0,lastRunoff=0,lastEvap=0;
  for(const c of cells){c.height=terrain.height(c.p);c.pondCell=pondFactor(c.p)<1.04;c.soilV=soilCap*c.moisture;c.surfaceV=surfaceCap*c.water;c.snowV=snowCap*c.snow;c.iceV=surfaceCap*c.ice;c.nMass=Ncap*c.nutrient;c.erosion=0;c.runoff=0;}
  const waterTotal=()=>vapor+pondLiquid+pondIce+duckWater+cells.reduce((sum,c)=>sum+c.soilV+c.surfaceV+c.snowV+c.iceV,0);
  const initial=waterTotal();
  const nTotal=()=>pondN+cells.reduce((sum,c)=>sum+c.nMass,0);
  const initialN=nTotal();
  function airAdd(q){vapor+=Math.max(0,q);if(vapor>airCap){externalOut+=vapor-airCap;vapor=airCap;}}
  function precip(q){q=Math.max(0,q);if(q>vapor){externalIn+=q-vapor;vapor=q;}vapor-=q;rainTotal+=q;lastRain+=q;return q;}
  function evap(q){if(!q)return;airAdd(q);evapTotal+=q;lastEvap+=q;}
  function exportWater(q){externalOut+=q;runoffTotal+=q;lastRunoff+=q;}
  function overflow(){const total=pondLiquid+pondIce;if(total>terrain.capacity){const q=Math.min(pondLiquid,total-terrain.capacity);if(q>0){const n=Math.min(pondN,pondN*q/Math.max(pondLiquid,1e-12)*.65);pondN-=n;nExport+=n;pondLiquid-=q;exportWater(q);}const frozen=Math.max(0,pondLiquid+pondIce-terrain.capacity);if(frozen){pondIce-=frozen;exportWater(frozen);}}}
  function normalize(c){c.moisture=C(c.soilV/soilCap,0,1);c.water=C(c.surfaceV/surfaceCap,0,1);c.snow=C(c.snowV/snowCap,0,1);c.ice=C(c.iceV/surfaceCap,0,1);c.nutrient=C(c.nMass/Ncap,0,1);c.surfaceDepth=c.surfaceV/area;}
  function transferSurface(src,dst,vol){
    const q=Math.min(src.surfaceV,Math.max(0,vol));if(q<1e-12)return;
    const n=Math.min(src.nMass,src.nMass*q/Math.max(soilCap*.2,src.soilV+src.surfaceV)*.18);
    src.surfaceV-=q;src.nMass-=n;if(q>(src.flowRate||0)){src.flowRate=q;src.flowTo=dst?dst.p.slice():null;}src.runoff+=q;src.erosion=C(src.erosion+q*1.8*(.3+src.compaction),0,1);
    if(!dst){nExport+=n;exportWater(q);}else if(dst.pondCell){pondLiquid+=q;pondN+=n;}else{dst.surfaceV+=q;dst.nMass+=n;}
  }
  function view(){
    const total=pondLiquid+pondIce,level=terrain.pondLevel(total);
    return {pondVolume:total,pondLiquid,pondIce,pondLevel:level,pondExtent:terrain.pondExtent(level),pondFill:C(total/terrain.capacity,0,1),iceCover:total>.001?C(pondIce/total,0,1):0,humidity:C(vapor/airCap,0,1),hydration:C(duckWater/duckCap,0,1),pondN,pondCapacity:terrain.capacity};
  }
  function step(dt,{airTemperature,daylight,weather,mulchAt}){
    lastRain=lastRunoff=lastEvap=0;
    const humidity=C(vapor/airCap,0,1);
    for(const c of cells){
      c.runoff=0;c.flowRate=0;c.flowTo=null;const warm=Math.max(0,c.temp),cold=Math.max(0,-c.temp),mulch=mulchAt(c.p);
      const rain=precip(dt*area*c.rain*.0027),snow=precip(dt*area*c.snowRate*.0018);
      if(c.pondCell){pondLiquid+=rain;if(c.temp<0)pondIce+=snow;else pondLiquid+=snow;}
      else{c.surfaceV+=rain;c.snowV+=snow;}
      const melt=Math.min(c.snowV,dt*area*(warm*.00019+c.sun*.00042+c.rain*.00035));c.snowV-=melt;c.surfaceV+=melt;
      const freeze=Math.min(c.surfaceV,dt*area*cold*.00022),thaw=Math.min(c.iceV,dt*area*(warm*.00032+c.sun*.0003));c.surfaceV+=thaw-freeze;c.iceV+=freeze-thaw;
      const infiltration=Math.min(c.surfaceV,soilCap-c.soilV,dt*area*(.00065+.0028*(1-c.moisture))*(1-c.compaction*.65)*(mulch?1.18:1));if(infiltration>0){c.surfaceV-=infiltration;c.soilV+=infiltration;infiltrationTotal+=infiltration;}
      const e=dt*area*(.00008+warm*.000014+c.sun*.00032)*(.55+c.wind*.95)*(1-humidity*.55)*(1-c.rain*.70);
      const a=Math.min(c.surfaceV,e);c.surfaceV-=a;const b=Math.min(c.soilV,e*(.25+.55*c.moisture)*(mulch?.42:1)*(c.surfaceV>.002?.25:1));c.soilV-=b;evap(a+b);
      c.compaction=C(c.compaction-dt*(.006+c.moisture*.012+thaw*.8),0,1);c.erosion=C(c.erosion-dt*.0006,0,1);
    }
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
      const sorted=c.neighbors.map(n=>({n,slope:head-(n.pondCell?Math.max(n.height,terrain.pondLevel(pondLiquid+pondIce)):n.height+n.surfaceV/area)})).filter(q=>q.slope>.005).sort((a,b)=>b.slope-a.slope);
      let available=c.surfaceV;
      for(const {n,slope} of sorted){const volume=Math.min(available,c.surfaceV,dt*area*slope*(.024+.04*c.water));transferSurface(c,n,volume);available-=volume;if(available<=0)break;}
      if(c.neighbors.length<4&&terrain.edgeDistance(c.p)<.82&&c.surfaceV>.001){const q=Math.min(c.surfaceV,dt*area*(.0015+.10*c.surfaceV/area));transferSurface(c,null,q);}
      if(c.surfaceV>surfaceCap*2&&sorted.length)transferSurface(c,sorted[0].n,(c.surfaceV-surfaceCap*2)*.5);
    }
    // Pond liquid/ice and vapor use the same volume ledger.
    const total=pondLiquid+pondIce,level=terrain.pondLevel(total),pondArea=terrain.pondArea(level);
    const cold=Math.max(0,-airTemperature),warm=Math.max(0,airTemperature);
    const freeze=Math.min(pondLiquid,dt*pondArea*cold*.0022),thaw=Math.min(pondIce,dt*pondArea*(warm*.0022+daylight*.0012));pondLiquid+=thaw-freeze;pondIce+=freeze-thaw;
    const pondEvap=Math.min(pondLiquid,dt*pondArea*(.00008+warm*.000042+daylight*.00043)*(.6+weather.wind)*(1-humidity*.54));pondLiquid-=pondEvap;evap(pondEvap);
    // Exchange with the surrounding atmosphere replenishes vapor during storms and exports excess in dry weather.
    const target=airCap*C(.40+.48*(weather.rain||0)+.30*(weather.snow||0)+.23*(weather.fog||0)+.12*(weather.cloud||0),.25,.97),exchange=dt*(.12+.14*(weather.wind||0))*(target-vapor);if(exchange>0){vapor+=exchange;externalIn+=exchange;}else{const q=Math.min(vapor,-exchange);vapor-=q;externalOut+=q;}overflow();for(const c of cells)normalize(c);
  }
  function depositN(p,q){q=Math.max(0,q);if(pondFactor(p)<1.04)pondN+=q;else{const c=localEnv(p);c.nMass+=q;normalize(c);}return q;}
  function takeN(p,q){const c=localEnv(p),n=Math.max(0,Math.min(c.nMass,q));c.nMass-=n;normalize(c);return n;}
  function transpire(p,q){const c=localEnv(p),n=Math.max(0,Math.min(c.soilV,q));c.soilV-=n;evap(n);normalize(c);return n;}
  function drink(q){if(pondIce/(pondLiquid+pondIce||1)>.58)return 0;const n= Math.max(0,Math.min(pondLiquid,duckCap-duckWater,q));pondLiquid-=n;duckWater+=n;return n;}
  function metabolize(q){const n=Math.max(0,Math.min(duckWater,q));duckWater-=n;evap(n);return n;}
  function subsurfaceStats(){const total=waterTotal();return {...view(),soil:cells.reduce((s,c)=>s+c.soilV,0),surface:cells.reduce((s,c)=>s+c.surfaceV,0),snow:cells.reduce((s,c)=>s+c.snowV,0),ice:cells.reduce((s,c)=>s+c.iceV,0),vapor,duckWater,initialWater:initial,waterIn:externalIn,waterOut:externalOut,waterTotal:total,waterError:total-initial-externalIn+externalOut,precipitation:rainTotal,evaporation:evapTotal,runoff:runoffTotal,infiltration:infiltrationTotal,lastRain,lastRunoff,lastEvap,initialN,nTotal:nTotal(),nExport};}
  function saveState(){return {vapor,pondLiquid,pondIce,pondN,duckWater,externalIn,externalOut,rainTotal,evapTotal,runoffTotal,infiltrationTotal,nExport,lastRain,lastRunoff,lastEvap};}
  function restoreState(s){if(!s||Object.keys(saveState()).some(k=>!Number.isFinite(s[k])||s[k]<0))throw new Error("Invalid water ledger");vapor=s.vapor;pondLiquid=s.pondLiquid;pondIce=s.pondIce;pondN=s.pondN;duckWater=s.duckWater;externalIn=s.externalIn;externalOut=s.externalOut;rainTotal=s.rainTotal;evapTotal=s.evapTotal;runoffTotal=s.runoffTotal;infiltrationTotal=s.infiltrationTotal;nExport=s.nExport;lastRain=s.lastRain;lastRunoff=s.lastRunoff;lastEvap=s.lastEvap;}
  return Object.freeze({step,view,stats:subsurfaceStats,depositN,takeN,transpire,drink,metabolize,normalize,saveState,restoreState});
}
