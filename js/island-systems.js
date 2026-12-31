import {ACTIVE_LAYOUT} from "./island-layout.js?v=layout-29";
import {WORLD,VELOCITY_TO_MS} from "./island-core.js?v=layout-29";
import {fieldFractionX,fieldFractionZ} from "./island-core.js?v=layout-29";
import {buildFieldGrid,gridAt} from "./island-performance.js?v=layout-29";
// Reduced-order, deterministic coupled environmental model.
// Units: temperature °C, pressure hPa, wind vector model m/s, water/solid m³.
// This is an accelerated miniature ecosystem, not a meteorological forecast.
export const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const mix=(a,b,t)=>a+(b-a)*C(t);
export const PLANTS=Object.freeze({
  meadow:{depthM:.75,temp:18,moist:.58,roots:.65,light:.68,fruit:"yellow",colour:0xe8bd55,drought:.30,flood:.28,frost:-14,heat:43,quiescence:.72,criticalDays:9,maturity:.54,clonal:false,seedDormancy:"afterripen",seedDecay:.0024,shape:"meadow"},
  clover:{depthM:1.30,temp:17,moist:.65,roots:1,light:.48,fruit:"rose",colour:0xd8a1ba,drought:.28,flood:.22,frost:-12,heat:42,quiescence:.75,criticalDays:8,maturity:.50,clonal:true,seedDormancy:"afterripen",seedDecay:.0012,shape:"clover"},
  marsh:{depthM:.38,temp:20,moist:.85,roots:.50,light:.56,fruit:"green",colour:0xb0bd65,drought:.54,flood:.88,frost:-15,heat:42,quiescence:.55,criticalDays:6,maturity:.53,clonal:true,seedDormancy:"drawdown",seedDecay:.0018,shape:"marsh"},
  dryland:{depthM:1.65,temp:24,moist:.37,roots:1.3,light:.82,fruit:"amber",colour:0xce9c49,drought:.13,flood:.14,frost:-15,heat:49,quiescence:.84,criticalDays:15,maturity:.47,clonal:false,seedDormancy:"afterripen",seedDecay:.0009,shape:"dryland"},
  woodland:{depthM:.68,temp:15,moist:.64,roots:.82,light:.25,fruit:"white",colour:0xe1e0c1,drought:.36,flood:.24,frost:-19,heat:37,quiescence:.78,criticalDays:10,maturity:.46,clonal:true,seedDormancy:"chill",seedDecay:.0015,shape:"woodland"},
  ...(ACTIVE_LAYOUT.mosaic?{
    sedge:{depthM:.48,temp:18,moist:.89,roots:1.0,light:.62,fruit:"green",colour:0x9baf73,drought:.48,flood:.94,frost:-20,heat:40,quiescence:.69,criticalDays:8,maturity:.5,clonal:true,seedDormancy:"drawdown",seedDecay:.0014,shape:"marsh"},
    shadeforb:{depthM:.66,temp:14,moist:.73,roots:.88,light:.17,fruit:"white",colour:0x8bb8a0,drought:.38,flood:.40,frost:-23,heat:35,quiescence:.82,criticalDays:12,maturity:.45,clonal:true,seedDormancy:"chill",seedDecay:.0010,shape:"woodland"},
    steppe:{depthM:1.9,temp:23,moist:.31,roots:1.5,light:.91,fruit:"amber",colour:0xc4a56f,drought:.095,flood:.12,frost:-22,heat:50,quiescence:.90,criticalDays:18,maturity:.50,clonal:false,seedDormancy:"afterripen",seedDecay:.00065,shape:"dryland"},
    forb:{depthM:1.15,temp:18,moist:.52,roots:.95,light:.70,fruit:"purple",colour:0xa78cbe,drought:.21,flood:.31,frost:-21,heat:44,quiescence:.82,criticalDays:12,maturity:.45,clonal:false,seedDormancy:"chill",seedDecay:.0013,shape:"meadow"}
  }:{})
});
export function regionalWeather(t,season,humidity,seed=0){
  const phase=(seed%997)/997*2*Math.PI,front=Math.sin(t*.185+phase),long=Math.sin(t*.052+phase*.63);
  const pressure=1014+11*front+5*long-5*(humidity-.5);
  const angle=.35+1.25*Math.sin(t*.043+phase)+.42*Math.sin(t*.15+phase*.4);
  const wind=C((Math.abs(Math.cos(t*.185+phase))*.28+(1015-pressure)*.021+.20));
  const moisture=C(.38+.27*(1-front)*.5+.34*humidity+(season==="summer"?.09:0));
  let name=pressure<1005&&moisture>.62?(season==="winter"?"snow":pressure<998&&season==="summer"?"storm":"rain"):moisture>.70&&wind<.34?"fog":wind>.62?"wind":pressure<1013||moisture>.62?"cloudy":"clear";
  return {name,strength:C(.30+.58*wind+.27*moisture,.20,1),pressure,moisture,angle,wind};
}
export function initAir(c){Object.assign(c,{pressure:1014,airHumidity:.56,airCloud:.10,airTemp:13,windX:0,windZ:0,rootOxygen:.83});}
export function advanceAtmosphere(cells,dt,{t,weather,regional,temp,humidity,daylight,previous}){
  const old=cells.map(c=>({pressure:c.pressure,humidity:c.airHumidity,cloud:c.airCloud,temp:c.airTemp,vx:c.windX,vz:c.windZ}));
  const index=new Map(cells.map((c,i)=>[c,i]));let sumP=0,sumH=0,sumC=0,sumX=0,sumZ=0;
  for(let i=0;i<cells.length;i++){
    const c=cells[i],a=old[i],x=c.p[0],z=c.p[1],ns=c.neighbors,front=Math.sin(x*.20+z*.17-t*.12),along=x*Math.cos(regional.angle)+z*Math.sin(regional.angle),across=-x*Math.sin(regional.angle)+z*Math.cos(regional.angle),center=4.8*Math.sin(t*.064),trough=Math.exp(-((along-center)**2/16+across**2/48)),ridge=Math.exp(-((along-center-8)**2/28+across**2/64)),synopticLow=C((1017-regional.pressure)/17);
    // Synoptic pressure is a boundary condition, not a several-hPa drop over 80 m.
    const targetP=regional.pressure+.006*front-.018*synopticLow*trough+.012*(1-synopticLow)*ridge+.0012*(13-c.temp)/10-.005*weather.storm;
    let gradX=0,gradZ=0,advH=0,advC=0,weight=0;
    for(const n of ns){const b=old[index.get(n)],dx=n.p[0]-x,dz=n.p[1]-z;gradX+=100*(b.pressure-a.pressure)*dx/(Math.max(1e-6,dx*dx+dz*dz)*WORLD.lengthMeters);gradZ+=100*(b.pressure-a.pressure)*dz/(Math.max(1e-6,dx*dx+dz*dz)*WORLD.lengthMeters);const w=Math.max(0,-(a.vx*dx+a.vz*dz))+.08;advH+=b.humidity*w;advC+=b.cloud*w;weight+=w;}
    c.pressure=mix(a.pressure,targetP,dt*.75);
    const speed=(weather.wind*.75+regional.wind*.25)*5.8,shield=1-(c.shelter||0)*.70;
    c.windX=mix(a.vx,(Math.cos(regional.angle)*speed-C(gradX*.6/VELOCITY_TO_MS,-.65,.65))*shield,dt*.85);
    c.windZ=mix(a.vz,(Math.sin(regional.angle)*speed-C(gradZ*.6/VELOCITY_TO_MS,-.65,.65))*shield,dt*.85);
    const targetH=C(humidity+.12*(c.moisture-.5)+.10*c.water+.14*weather.fog-.08*c.sun);
    c.airHumidity=Number.isFinite(c.airWater)?a.humidity:C(mix(mix(a.humidity,weight?advH/weight:a.humidity,dt*.55),targetH,dt*.65));
    // Condensate transport and cloud fraction are committed by the cloud cycle.
    c.airTemp=mix(a.temp,temp+1.6*daylight*(1-c.airCloud)-1.3*c.water+.5*front,dt*.60);
    sumP+=c.pressure;sumH+=c.airHumidity;sumC+=c.airCloud;sumX+=c.windX;sumZ+=c.windZ;
  }
  const n=Math.max(1,cells.length);return {pressure:sumP/n,humidity:sumH/n,cloud:sumC/n,windX:sumX/n,windZ:sumZ/n,
    direction:(Math.atan2(-sumX,-sumZ)*180/Math.PI+360)%360,speed:Math.hypot(sumX,sumZ)/n,driftX:(previous?.driftX||0)+sumX/n*dt*.24,driftZ:(previous?.driftZ||0)+sumZ/n*dt*.24};
}
// The same committed cell field drives renderer vertices and the Rapier
// triangle mesh. Missing cells have zero displacement at the island boundary.
export function reliefSampler(cells,baseHeight){
  const grid=buildFieldGrid(cells);
  const offset=p=>{const i=fieldFractionX(p[0]),j=fieldFractionZ(p[1]),x=Math.floor(i),z=Math.floor(j),u=i-x,v=j-z;let d=0;
    for(let a=0;a<2;a++)for(let b=0;b<2;b++)d+=(gridAt(grid,x+a,z+b)?.meshRelief||0)*(a?u:1-u)*(b?v:1-v);return d;};
  const sample=p=>baseHeight(p)+offset(p);sample.offset=offset;return sample;
}
export function reliefMesh(base,height){const vertices=new Float32Array(base.vertices);for(let i=0;i<vertices.length;i+=3)vertices[i+1]=height([vertices[i],vertices[i+2]]);return {vertices,indices:base.indices};}
export function initRoof(){return {wet:0,snow:0,light:0,roofWater:0,roofSnow:0,roofFlow:0,wallTemp:14,interiorTemp:18,weathering:0,freezeCycles:0,frozen:false};}
export function thermalBuilding(b,dt,{air,sun,rain,snow,night,cloud}){
  const previous=b.wallTemp,solar=5*sun; // latent evaporation is explicitly debited by hydrology
  b.wallTemp=C(mix(b.wallTemp,air+solar+.18*(b.interiorTemp-air),dt*.12),-35,65);
  const conduct=dt*.055*(1+.55*b.wet);if(!b.room)b.interiorTemp=C(mix(b.interiorTemp,b.wallTemp,conduct)+dt*.055*(b.light+.15),-35,65);else b.interiorTemp=b.room.temp;
  const frozen=b.wallTemp<0&&b.wet>.10;if(b.frozen&&!frozen)b.freezeCycles++;
  b.frozen=frozen;b.weathering=C(b.weathering+dt*(.00007+.00036*b.wet+.00012*Math.abs(b.wallTemp-previous)+.00015*rain)+(b.freezeCycles>0&&previous<0&&b.wallTemp>=0?.002:0));
  b.wet=C(b.wet+dt*(rain*.20*(1-b.wet)+b.roofFlow*4-(.025+Math.max(0,b.wallTemp)*.002+sun*.03)*b.wet));
  b.snow=C(b.roofSnow/.045);
  const lit=(night>.43||cloud>.76)&&(!b.room||b.room.awake>0);b.light=C(b.light+dt*(lit?1:-1)*.90);
}
// Aquatic pools hold nitrogen mass, so growth cannot create matter.
// Oxygen and pH are reduced-order water-quality states, not lab chemistry.
export function initAquatic(available){const total=Math.min(.0026,available*.35);return {algae:total*.36,plants:total*.30,grazers:total*.14,fish:total*.16,eggs:total*.04,oxygen:8.2,pH:7.1,waterTemp:13,turbidity:.12,births:0,deaths:0};}
export const aquaticN=a=>a.algae+a.plants+a.grazers+a.fish+(a.eggs||0);
export function advanceAquatic(a,dt,{liquid,airTemp,light,wind,ice,silt,nutrient,column,take,release}){
  const layers=column?.stats();a.waterTemp=layers?layers.surfaceTemp:Math.max(0,mix(a.waterTemp,airTemp+2.2*light,dt*.075));if(layers)a.oxygen=.65*layers.surfaceOxygen+.35*layers.deepOxygen;
  const volume=Math.max(.0001,liquid),dry=C(volume/.04),warm=C(1-Math.abs(a.waterTemp-19)/24,.05,1),photo=C(light*(1-a.turbidity*.72)*(1-ice*.8))*dry;
  const oxygenFit=C(a.oxygen/5),resource=C(nutrient/(volume+.03)*32),limit=C(1-(a.algae+a.plants)/(.010+volume*.016));
  const uptake=Math.max(0,take(dt*.00014*photo*warm*resource*limit));a.algae+=uptake*.62;a.plants+=uptake*.38;
  const graze=Math.min(a.algae,dt*a.grazers*.36*oxygenFit*warm*dry);a.algae-=graze;a.grazers+=graze*.56;release(graze*.44);
  const eaten=Math.min(a.grazers,dt*a.fish*.29*oxygenFit*warm*dry);a.grazers-=eaten;a.fish+=eaten*.60;release(eaten*.40);
  const mortality=C((1-dry)*.20+Math.max(0,3-a.oxygen)*.023+Math.max(0,Math.abs(a.waterTemp-18)-17)*.002);
  for(const k of ["algae","plants","grazers","fish"]){const loss=Math.min(a[k],dt*a[k]*(.006+mortality*(k==="fish"?1.7:1)));a[k]-=loss;release(loss);if(k==="fish")a.deaths+=loss;}
  const laying=Math.min(a.fish,dt*.008*a.fish*warm*oxygenFit*dry*resource),hatch=Math.min(a.eggs,dt*.025*a.eggs*warm*oxygenFit*dry),eggLoss=Math.min(a.eggs-hatch,dt*a.eggs*(.002+(1-dry)*.07));a.fish+=hatch-laying;a.eggs+=laying-hatch-eggLoss;release(eggLoss);a.births+=hatch;
  const saturation=C(13.9-.24*Math.max(0,a.waterTemp),5,14),aeration=(.026+wind*.09)*(1-ice*.86),production=38*(a.algae+a.plants)*photo,respiration=16*(a.algae+a.plants+a.grazers+a.fish)*(1+.65*(1-photo))+.9*mortality;
  a.oxygen=column?column.oxygenStep(dt,{light,wind,ice,production,respiration,aeration,saturation}):C(a.oxygen+dt*((saturation-a.oxygen)*aeration+(production-respiration)/Math.max(.16,volume)),0,14);
  a.turbidity=C(mix(a.turbidity,C(.06+35*silt/Math.max(.08,volume)+a.algae*65),dt*.23));
  a.pH=C(mix(a.pH,7.05+.48*photo-.73*C((5-a.oxygen)/5)+a.algae*9,dt*.09),5.6,9);
}
