// Dimensioned regional masonry envelopes, indoor wet air and foundations.
// All mobile water, solids and sensible/latent/mechanical energy remain in the
// SI ledger. Constitutive rates are reduced order and not calibrated FEA.
import {createFluxBatch} from "./island-control-volume.js?v=0.0.2.0";
import {GRAVITY} from "./island-terrain-energy.js?v=0.0.2.0";
export const BUILD_FIELDS=Object.freeze([
 ...[
 ["buildingMass","solidMass"],["buildingH","energy",1],["buildingG","energy",1],
 ["roofWater","water"],["roofIce","water"],["roofH","energy",1],
 ["wallWater","water"],["wallIce","water"],["wallG","energy",1],
 ["buildingInteriorMass","solidMass"],["buildingInteriorH","energy",1],
 ["roomDryAir","dryAir"],["roomO2","oxygen"],["roomCO2C","carbon"],["roomCO2O","oxygen"],["roomVapor","water"],["roomG","energy",1],
 ["buildingFractureEnergy","energy"],["buildingDebrisMass","solidMass"],["buildingDebrisH","energy",1],["buildingDebrisG","energy",1],
 ["buildingRepairMass","solidMass"],["buildingRepairH","energy",1],["buildingRepairG","energy",1],["buildingElectric","energy"]
 ].map(([name,group,signed])=>Object.freeze({name,group,...(signed?{nonnegative:false}:{})}))
]);
const CP=4186,CI=2100,CA=1005,LF=333700,LV=2450000,CV=1850,solidCp=880,DAY=86400,BATTERY_CAPACITY=2*3.6e6,PV_ACTIVE_FRACTION=.81;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),satDensity=T=>{const x=clamp(T,-70,75),p=x<0?611.15*Math.exp(22.452*x/(272.55+x)):610.94*Math.exp(17.625*x/(243.04+x));return p/(461.5*(x+273.15));};
const GAS=[["dryAir","roomDryAir"],["o2","roomO2"],["co2C","roomCO2C"],["co2O","roomCO2O"],["vapor","roomVapor"]];
function phase(m,H,capacity=0){if(H>=0)return {ice:0,liquid:m,T:(m*CP+capacity)>0?H/(m*CP+capacity):0};if(m>0&&H>=-LF*m)return {ice:-H/LF,liquid:m+H/LF,T:0};return {ice:m,liquid:0,T:(m*CI+capacity)>0?(H+LF*m)/(m*CI+capacity):0};}
export function buildingGeometry(terrain,initialTemp=15){
 const n=terrain.count,cover=new Uint8Array(n),roofHeight=new Float64Array(n),owner=new Int32Array(n).fill(-1),facade=new Float64Array(n),wallCapacity=new Float64Array(n),drainTo=new Int32Array(n).fill(-1),initial=Object.fromEntries(BUILD_FIELDS.map(x=>[x.name,new Float64Array(n)])),houses=[];
 const position=i=>{const g=terrain.cellGrid[i],r=Math.floor(g/terrain.width),c=g%terrain.width;return [terrain.x?.[i]??c+.5-terrain.width/2,terrain.z?.[i]??r+.5-terrain.height/2];};
 let area=0;
 for(let b=0;b<terrain.buildings.length;b++){const p=terrain.buildings[b],center=terrain.cellGrid[p.cell],row=Math.floor(center/terrain.width),col=center%terrain.width,[cx,cz]=position(p.cell),z0=terrain.elevation[p.cell],ids=[],cornerCells=[],offsets=[];
  const minX=-Math.floor(p.width/2),maxX=Math.ceil(p.width/2)-1,minZ=-Math.floor(p.depth/2),maxZ=Math.floor(p.depth/2);
  for(let dz=minZ;dz<=maxZ;dz++)for(let dx=minX;dx<=maxX;dx++){
   const c=terrain.graph.ids[(row+dz)*terrain.width+col+dx];if(c<0||c===undefined||owner[c]>=0)throw Error("Building footprint overlap or off-island");
   const exterior=(dx===minX?1:0)+(dx===maxX?1:0)+(dz===minZ?1:0)+(dz===maxZ?1:0);
   owner[c]=b;cover[c]=1;roofHeight[c]=z0+p.height+.3-terrain.elevation[c];if(roofHeight[c]<=0)throw Error("Building roof below terrain");
   // Effective wettable outer 25 mm of masonry (22% connected porosity).
   facade[c]=exterior*p.height;wallCapacity[c]=facade[c]*.025*.22*1000;
   initial.buildingMass[c]=450;initial.buildingH[c]=450*solidCp*initialTemp;initial.buildingG[c]=GRAVITY*450*(z0+p.height*.5);area++;ids.push(c);offsets.push([dx,dz]);
  }
  for(const [dx,dz] of [[minX,minZ],[maxX,minZ],[minX,maxZ],[maxX,maxZ]])cornerCells.push(terrain.graph.ids[(row+dz)*terrain.width+col+dx]);
  const volume=ids.length*p.height*.78,home=p.cell,dryMass=1.2*volume,co2=dryMass*.00042*(44/28.97),vapor=satDensity(initialTemp)*volume*.55;
  initial.buildingInteriorMass[home]=150*ids.length;initial.roomO2[home]=dryMass*.2314;initial.roomCO2C[home]=co2*12/44;initial.roomCO2O[home]=co2*32/44;initial.roomDryAir[home]=dryMass-initial.roomO2[home]-co2;initial.roomVapor[home]=vapor;
  initial.buildingInteriorH[home]=(initial.buildingInteriorMass[home]*solidCp+CA*dryMass+CV*vapor)*initialTemp+LV*vapor;
  initial.buildingG[home]+=GRAVITY*initial.buildingInteriorMass[home]*(z0+.45);initial.roomG[home]=GRAVITY*(dryMass+vapor)*(z0+p.height*.5);
  initial.buildingRepairMass[home]=30;initial.buildingRepairH[home]=30*solidCp*initialTemp;initial.buildingRepairG[home]=30*GRAVITY*(z0+.20);
  // Existing roof/inventory mass includes representative appliance/panel
  // material (no additional virtual mass). A finite initial charge is an
  // explicit 0.3 kWh energy stock, not a replenishing source.
  initial.buildingElectric[home]=.30*3.6e6;
  const panelOffsets=offsets.map((v,j)=>({dx:v[0],dz:v[1],cell:ids[j]})).filter(o=>[-1,0].includes(o.dx)&&[-1,0].includes(o.dz));
  houses.push({home,cx,cz,width:p.width,depth:p.depth,height:p.height,area:ids.length,volume,z0,ids,offsets,panelOffsets,cornerCells,cornerElevation:cornerCells.map(i=>terrain.elevation[i])});
 }
 for(const h of houses){
  const center=terrain.cellGrid[h.home],row=Math.floor(center/terrain.width),col=center%terrain.width,minX=-Math.floor(h.width/2),maxX=Math.ceil(h.width/2)-1,minZ=-Math.floor(h.depth/2),maxZ=Math.floor(h.depth/2),candidates=[];
  for(const [dx,dz] of [[minX,minZ-1],[maxX,minZ-1],[minX,maxZ+1],[maxX,maxZ+1],[minX-1,minZ],[maxX+1,minZ],[minX-1,maxZ],[maxX+1,maxZ]]){
   if(col+dx<0||col+dx>=terrain.width||row+dz<0||row+dz>=terrain.height)continue;const i=terrain.graph.ids[(row+dz)*terrain.width+col+dx];if(i>=0&&owner[i]<0)candidates.push({i,dx,dz});
  }
  h.drainCells=candidates.map(q=>q.i);for(const [j,i] of h.ids.entries()){const [x,z]=h.offsets[j];drainTo[i]=candidates.slice().sort((a,b)=>(a.dx-x)**2+(a.dz-z)**2-(b.dx-x)**2-(b.dz-z)**2)[0]?.i??i;}
 }
 return {cover,roofHeight,owner,facade,wallCapacity,drainTo,houses,homes:houses.map(p=>p.home),elevation:terrain.elevation,porosity:terrain.porosity,terrain,initial,area,count:houses.length};
}
const initState=h=>({corners:[0,0,0,0],baseElevation:h.z0,settlement:0,tiltX:0,tiltZ:0,strain:0,crack:0,corrosion:0,cycles:0,wasFrozen:false,peakIce:0,mortarLossKg:0,impactEnergy:0,impactCount:0,windowOpen:false,ach:.35,occupants:0,condensateKg:0,repairedCrack:0,repairKg:0,repairWorkJ:0,pvStoredJ:0,solarRoofJ:0,lightingJ:0,lightingW:0,lightingLevel:0,batteryDischargeJ:0,drainKg:0,cisternKg:0,wallDrainKg:0,drainFlows:[],lastIntervalSeconds:0});
function rotation(s){
 const sx=Math.sin(s.tiltX),cx=Math.cos(s.tiltX),sz=Math.sin(s.tiltZ),cz=Math.cos(s.tiltZ);
 // Three.js Euler XYZ, same rigid roof-plane rotation for render and contact.
 return {x:[cz,cx*sz,sx*sz],y:[-sz,cx*cz,sx*cz],z:[0,-sx,cx]};
}
function planeY(h,s,x,z,level){const n=rotation(s).y;return s.baseElevation+(level-n[0]*(x-h.cx)-n[2]*(z-h.cz))/n[1];}
export function createRegionalBuildings({columns,schema,geometry}){
 const f=columns.ledger.fields,k=Object.fromEntries(schema.map((v,i)=>[v.name,i])),cells=geometry.houses.flatMap(h=>h.ids),states=geometry.houses.map(initState);
 const batch=createFluxBatch(schema.length,Math.max(64,cells.length*4),Math.max(128,cells.length*20));
 const commit=()=>{if(batch.view().size)columns.ledger.stepBatch(batch);batch.reset();};
 const packet=(a,b,stock)=>{const entries=Object.entries(stock).filter(([,v])=>v!==0);if(entries.length)batch.add(a,b,entries.map(([n])=>k[n]),entries.map(([,v])=>v));};
 const reaction=(i,a,b,q)=>{if(q)packet(i,i,{[a]:-q,[b]:q});};
 const transfer=(i,a,b,h1,h2,m,h)=>{if(m)packet(i,i,{[a]:-m,[b]:m,[h1]:-h,[h2]:h});};
 const wall=i=>phase(f.wallWater[i]+f.wallIce[i],f.buildingH[i],solidCp*f.buildingMass[i]);
 const wallCap=i=>geometry.wallCapacity[i]*(1+.30*states[geometry.owner[i]].crack);
 function temperature(i){return f.buildingMass[i]>0?wall(i).T:columns.local("surface",i).T;}
 function roofTemperature(i){const m=f.roofWater[i]+f.roofIce[i];return m>0?phase(m,f.roofH[i]).T:temperature(i);}
 function roomDry(i){return f.roomDryAir[i]+f.roomO2[i]+f.roomCO2C[i]+f.roomCO2O[i];}
 function roomCapacity(i){return solidCp*f.buildingInteriorMass[i]+CA*roomDry(i)+CV*f.roomVapor[i];}
 function indoorTemperature(i){const b=geometry.owner[i];if(b<0)return columns.airTemp(i);const home=geometry.homes[b];return (f.buildingInteriorH[home]-LV*f.roomVapor[home])/Math.max(1,roomCapacity(home));}
 function equilibrateWalls(){for(const i of cells)reaction(i,"wallWater","wallIce",wall(i).ice-f.wallIce[i]);commit();}
 const surfaceHeight=(h,s,index,level)=>planeY(h,s,h.cx+h.offsets[index][0],h.cz+h.offsets[index][1],level);
 // Conservative transfer of gravitational potential as actual geometry/mass
 // changes. Downward settlement dissipates work; material lifting is explicit.
 function syncGeometry({roof=true}={}){
  for(const [b,h] of geometry.houses.entries())foundationPose(h,states[b]);
  for(const [b,h] of geometry.houses.entries()){const s=states[b];for(const [j,i] of h.ids.entries()){const center=surfaceHeight(h,s,j,h.height*.5),roofY=surfaceHeight(h,s,j,h.height+.3),d=GRAVITY*(f.buildingMass[i]*center+(i===h.home?f.buildingInteriorMass[i]*planeY(h,s,h.cx,h.cz,.45):0))-f.buildingG[i],wg=GRAVITY*(f.wallWater[i]+f.wallIce[i])*center-f.wallG[i],debris=GRAVITY*f.buildingDebrisMass[i]*geometry.elevation[i]-f.buildingDebrisG[i];
   if(roof)geometry.roofHeight[i]=roofY-geometry.elevation[i];packet(i,i,{buildingG:d,wallG:wg,buildingDebrisG:debris,surfaceH:-(d+wg+debris)});
   if(i===h.home){const rg=GRAVITY*(roomDry(i)+f.roomVapor[i])*planeY(h,s,h.cx,h.cz,h.height*.5)-f.roomG[i];reaction(i,"buildingInteriorH","roomG",rg);const mg=GRAVITY*f.buildingRepairMass[i]*planeY(h,s,h.cx,h.cz,.20)-f.buildingRepairG[i];reaction(i,"buildingInteriorH","buildingRepairG",mg);}
  }}commit();if(roof)columns.gravity?.reconcile({heat:"surfaceH",only:["roof"],cells});
 }
 function settleSupport(){syncGeometry();equilibrateWalls();}
 function heatQ(a,b,A,B,U,dt,limit=.32){if(!(A>0&&B>0&&U>0))return 0;const inv=1/A+1/B;return (a-b)/inv*Math.min(limit,-Math.expm1(-U*inv*dt));}
 function foundationPose(h,s){
  const disp=h.cornerCells.map((i,j)=>geometry.elevation[i]-h.cornerElevation[j]-s.corners[j]),
  left=(disp[0]+disp[2])*.5,right=(disp[1]+disp[3])*.5,front=(disp[2]+disp[3])*.5,back=(disp[0]+disp[1])*.5,mean=disp.reduce((a,c)=>a+c,0)*.25;
  s.baseElevation=h.z0+mean;s.settlement=-mean;s.tiltZ=clamp(Math.atan2(right-left,h.width),-.12,.12);s.tiltX=clamp(Math.atan2(back-front,h.depth),-.12,.12);return disp;
 }
 function structure(dt,forcing={},occupants=[]){
  const wind=Number.isFinite(forcing.windSpeed)?Math.max(0,forcing.windSpeed):Math.hypot(forcing.windX??0,forcing.windZ??0);let loss=0;
  for(const [b,h] of geometry.houses.entries()){const s=states[b],home=h.home;
   let mass=0,wet=0,ice=0,capacity=0,snow=0,wallT=0;
   for(const i of h.ids){mass+=f.buildingMass[i];capacity+=wallCap(i);wet+=f.wallWater[i]+f.wallIce[i];ice+=f.wallIce[i];snow+=f.roofIce[i];wallT+=temperature(i);}
   mass+=f.buildingInteriorMass[home];wallT/=h.area;const sat=wet/Math.max(1,capacity),frozen=ice/Math.max(1,capacity),people=occupants.filter(a=>a.alive&&a.kind==="resident"&&a.home===home&&a.cell===home).length;s.occupants=people;
   if(frozen>.025){s.wasFrozen=true;s.peakIce=Math.max(s.peakIce,frozen);}
   if(s.wasFrozen&&frozen<.004){s.wasFrozen=false;s.cycles++;s.crack=clamp(s.crack+.035*s.peakIce);s.peakIce=0;}
   // One-dimensional consolidation settlement, driven by actual footing
   // pressure and local pore saturation; finite target, days/months time.
   const pressure=GRAVITY*(mass+snow+people*70)/h.area,disp=[];
   for(const [j,i] of h.cornerCells.entries()){
    const porosity=geometry.porosity?.[i]??.45,m=f.rootWater[i]+f.rootIce[i],waterSat=clamp(m/(600*porosity)),soilE=12e6*(1-.83*waterSat**2),target=clamp(pressure*1.5/soilE,0,.12);
    s.corners[j]=Math.max(s.corners[j],s.corners[j]+(target-s.corners[j])*(-Math.expm1(-dt/(DAY*(35+100*(1-waterSat))))));
    disp.push(geometry.elevation[i]-h.cornerElevation[j]-s.corners[j]);
   }
   foundationPose(h,s);
   const differential=Math.max(...disp)-Math.min(...disp),thermal=Math.abs(wallT-indoorTemperature(home))*1e-5,moist=.0018*sat,windPressure=.5*1.2*wind*wind,snowPressure=GRAVITY*snow/h.area;
   // Effective reduced masonry stiffness; strains from independent loads
   // accumulate damage only above tensile threshold, not animation time.
   s.strain=differential/Math.max(h.width,h.depth)*.45+thermal+moist+(windPressure+snowPressure)/2e8;
   const wetFrost=.3*sat+frozen,stress=Math.max(0,s.strain-.0002);
   s.crack=clamp(s.crack+dt/DAY*(stress*.012+wetFrost*.000004));
   s.corrosion=clamp(s.corrosion+dt/(365.25*DAY)*.025*sat*clamp((wallT+8)/26,.04,1.5)*(1-clamp(frozen)*.85));
   // Actual masonry surface loss leaves the building mass and deposits a
   // separate inert mineral stock with its sensible and potential energy.
   for(const [j,i] of h.ids.entries()){
    const m=Math.min(Math.max(0,f.buildingMass[i]-250),geometry.facade[i]*dt/DAY*(.00008*sat+.004*s.crack*sat+.001*s.corrosion)),T=temperature(i);
    if(m<=0)continue;const H=m*solidCp*T,g=GRAVITY*m*surfaceHeight(h,s,j,h.height*.5),ground=GRAVITY*m*geometry.elevation[i];
    packet(i,i,{buildingMass:-m,buildingDebrisMass:m,buildingH:-H,buildingDebrisH:H,buildingG:-g,buildingDebrisG:ground,surfaceH:g-ground});s.mortarLossKg+=m;loss+=m;
   }
  }commit();syncGeometry();return loss;
 }
 function powerStep(dt,forcing,occupants){
  let pvStoredJ=0,lightingJ=0,batteryDischargeJ=0;
  for(const [b,h] of geometry.houses.entries()){const s=states[b],home=h.home;s.pvStoredJ=0;s.solarRoofJ=0;s.lightingJ=0;s.lightingW=0;s.lightingLevel=0;s.batteryDischargeJ=0;
   const measuredDaylight=h.ids.reduce((a,c)=>a+(columns.roofShortwave?.[c]??0),0)/Math.max(1,h.area*columns.area*dt);let room=Math.max(0,BATTERY_CAPACITY-f.buildingElectric[home]);for(const panel of h.panelOffsets){const i=panel.cell,actual=Math.max(0,columns.roofShortwave?.[i]??0);if(columns.roofShortwave)columns.roofShortwave[i]=0;s.solarRoofJ+=actual*PV_ACTIVE_FRACTION;
    // Actual shortwave has already been admitted to buildingH by the column
    // solver. Transfer only useful accepted electrical energy, leave all
    // conversion/charging loss and snow-reflected approximation as heat.
    const eta=clamp(.20*(1-.004*Math.max(0,temperature(i)-25)),.10,.22)*Math.exp(-f.roofIce[i]/(4*columns.area)),q=Math.min(room,actual*PV_ACTIVE_FRACTION*eta*.94);
    if(q<=0)continue;if(i!==home)packet(i,home,{buildingH:q});reaction(home,"buildingH","buildingElectric",q);room-=q;s.pvStoredJ+=q;pvStoredJ+=q;
   }
   commit();const phase=forcing?.calendar?.phase,awake=Number.isFinite(phase)&&phase>.23&&phase<.91,dim=measuredDaylight<25||(Number.isFinite(forcing?.solar?.cosZenith)&&forcing.solar.cosZenith<.03),
    people=occupants.filter(a=>a.alive&&a.kind==="resident"&&a.home===home&&a.cell===home).length,power=awake&&dim?9*people:0,discharge=Math.min(f.buildingElectric[home],power*dt/.93);
   if(discharge>0){reaction(home,"buildingElectric","buildingInteriorH",discharge);s.batteryDischargeJ=discharge;s.lightingJ=.93*discharge;s.lightingW=s.lightingJ/dt;s.lightingLevel=clamp(s.lightingW/Math.max(1,power));batteryDischargeJ+=discharge;lightingJ+=s.lightingJ;}
  }
  commit();return {pvStoredJ,lightingJ,batteryDischargeJ};
 }
 function advance(dt,forcing={},occupants=[]){
   if(!Number.isFinite(dt)||dt<=0)throw Error("Invalid building interval");if(!Array.isArray(occupants))throw Error("Invalid building occupants");
   const wind=Number.isFinite(forcing.windSpeed)?Math.max(0,forcing.windSpeed):Math.hypot(forcing.windX??0,forcing.windZ??0);
   let sensible=0,evaporationKg=0,drainKg=0,cisternKg=0,wallAbsorptionKg=0,wallEvaporationKg=0,wallDrainKg=0,capillaryKg=0,condensateKg=0;
   for(const s of states){s.drainKg=0;s.cisternKg=0;s.wallDrainKg=0;s.drainFlows=[];s.lastIntervalSeconds=dt;}
   syncGeometry();equilibrateWalls();const power=powerStep(dt,forcing,occupants);equilibrateWalls();
   for(const i of cells){const h=geometry.houses[geometry.owner[i]],s=states[geometry.owner[i]],w=wall(i),a=w.T,b=columns.airTemp(i),soil=columns.local("surface",i),cap=solidCp*f.buildingMass[i]+CP*w.liquid+CI*w.ice,airCap=CA*columns.dryMass(i)+CV*f.vapor[i],soilCap=(columns.matrixCapacity?.("surface",i)??columns.mat.surface)+CP*soil.liquid+CI*soil.ice;
    const U=(1+geometry.facade[i])*(3+2.1*Math.sqrt(wind)),q1=heatQ(a,b,cap,airCap,U,dt,.35),q2=heatQ(a,soil.T,cap,soilCap,.7*(1+s.crack),dt),wet=Math.max(0,Math.min(1,(w.liquid+w.ice)/Math.max(1,wallCap(i)))),q3=heatQ(a,indoorTemperature(h.home),cap,roomCapacity(h.home),(.45+.7*s.crack+.35*wet)*(1+geometry.facade[i]),dt,.35/h.area);
    reaction(i,"buildingH","airH",q1);reaction(i,"buildingH","surfaceH",q2);sensible+=q1;
    if(i!==h.home)packet(i,h.home,{buildingH:q3});reaction(h.home,"buildingH","buildingInteriorH",q3);
    const roofCap=CP*f.roofWater[i]+CI*f.roofIce[i];if(roofCap>0)reaction(i,"buildingH","roofH",heatQ(a,roofTemperature(i),cap,roofCap,8,dt,.20));
    if(f.buildingDebrisMass[i]>0)reaction(i,"buildingDebrisH","surfaceH",heatQ(f.buildingDebrisH[i]/(f.buildingDebrisMass[i]*solidCp),soil.T,f.buildingDebrisMass[i]*solidCp,soilCap,2,dt,.18));
   }commit();columns.equilibrate(cells);equilibrateWalls();columns.airMechanics?.snapshot(cells);
   // Porous-wall absorption: roof water driven down the wettable outer wall,
   // capillary rise from damp ground, and dew deposition into wall pores.
   for(const i of cells){if(geometry.facade[i]<=0)continue;const b=geometry.owner[i],s=states[b],w=wall(i),max=wallCap(i),room=Math.max(0,max-w.liquid-w.ice),iceFraction=clamp(w.ice/Math.max(1,max)),T=columns.airTemp(i);
    if(room<=0)continue;const q=Math.min(room,f.roofWater[i]*.18,dt*geometry.facade[i]*.0009*(1+s.crack)*(1-iceFraction));transfer(i,"roofWater","wallWater","roofH","buildingH",q,q*CP*roofTemperature(i));wallAbsorptionKg+=q;
    const deficit=room-q,wet=clamp(f.rootWater[i]/(600*(geometry.porosity?.[i]??.45))),capillaryRate=(.000035+.00018*s.crack)*geometry.facade[i]*(1-iceFraction);
    const from=f.surfaceWater[i]>1?"surface":"root",avail=from==="root"?Math.max(0,f.rootWater[i]-150*(geometry.porosity?.[i]??.45)):f.surfaceWater[i],m=Math.min(deficit,avail,dt*capillaryRate*(from==="root"?wet**3:1));transfer(i,from+"Water","wallWater",from+"H","buildingH",m,m*CP*columns.local(from,i).T);capillaryKg+=m;
    const dew=Math.min(deficit-m,f.vapor[i],Math.max(0,f.vapor[i]-satDensity(w.T)*columns.airVolume)*(-Math.expm1(-dt*geometry.facade[i]/1800)));if(dew>0){transfer(i,"vapor","wallWater","airH","buildingH",dew,dew*(LV+CV*T));condensateKg+=dew;}
   }commit();equilibrateWalls();columns.equilibrate(cells);
   // Actual outdoor/indoor air exchange: conservative gas species,
   // water vapor and temperature-dependent sensible/latent enthalpy.
   for(const [b,h] of geometry.houses.entries()){const i=h.home,s=states[b],T=indoorTemperature(i),outside=columns.airTemp(i),RH=f.roomVapor[i]/Math.max(1e-12,satDensity(T)*h.volume),dry=roomDry(i),ppm=f.roomCO2C[i]*(44/12)/(Math.max(1e-12,dry)*(44/28.97))*1e6;
    const people=occupants.filter(a=>a.alive&&a.kind==="resident"&&a.home===i&&a.cell===i).length;s.occupants=people;
    // Windows open only while occupied and weather/temperature allow.
    s.windowOpen=people>0&&outside>3&&wind<10&&!["rain","snow","storm"].includes(forcing.name)&&(ppm>(s.windowOpen?850:1200)||RH>.78||T>26&&outside<T-1);
    s.ach=.30+.85*s.crack+.22*s.corrosion*wind+(s.windowOpen?2.6+.22*wind:0);const volume=Math.min(columns.airVolume*.32,h.volume*.32,s.ach*h.volume*dt/3600),changes={},getMass=(key,v)=>f[key][i]*volume/v;
    const reserve=f.buildingRepairMass[i];if(reserve>0)reaction(i,"buildingInteriorH","buildingRepairH",heatQ(T,f.buildingRepairH[i]/(reserve*solidCp),roomCapacity(i),reserve*solidCp,1.5,dt));
    let qHeat=0;for(const [outer,roomKey] of GAS){const incoming=getMass(outer,columns.airVolume),outgoing=getMass(roomKey,h.volume);changes[outer]=outgoing-incoming;changes[roomKey]=incoming-outgoing;
      qHeat+=outer==="vapor"?incoming*(LV+CV*outside)-outgoing*(LV+CV*T):CA*(incoming*outside-outgoing*T);}
    changes.airH=-qHeat;changes.buildingInteriorH=qHeat;packet(i,i,changes);
   }commit();
   // Interior vapor condenses on the coldest exterior wall. The home's
   // thermal sink receives no arbitrary moisture or heat from occupants.
   for(const [b,h] of geometry.houses.entries()){const i=h.home,s=states[b],cold=h.ids.reduce((a,c)=>geometry.facade[c]>0&&temperature(c)<temperature(a)?c:a,h.ids.find(c=>geometry.facade[c]>0)??i),T=indoorTemperature(i),dew=Math.min(f.roomVapor[i],Math.max(0,f.roomVapor[i]-satDensity(Math.min(T,temperature(cold)))*h.volume)*(-Math.expm1(-dt/1800)));
    if(dew<=0)continue;const hV=dew*(LV+CV*T),free=Math.max(0,wallCap(cold)-f.wallWater[cold]-f.wallIce[cold]),m=Math.min(free,dew);
    // Convert in home volume then transport the actual liquid and heat.
    transfer(i,"roomVapor","wallWater","buildingInteriorH","buildingH",dew,hV);commit();
    if(cold!==i){packet(i,cold,{wallWater:dew,buildingH:hV});commit();}
    if(dew>m)transfer(cold,"wallWater","surfaceWater","buildingH","surfaceH",dew-m,(dew-m)*(LV+CV*T));
    s.condensateKg+=dew;condensateKg+=dew;
   }commit();equilibrateWalls();columns.equilibrate(cells);
   // Bound the latent heat by available sensible heat and vapor deficit.
   for(const i of cells){const r=roofTemperature(i),a=columns.airTemp(i),w=wall(i),deficit=Math.max(0,satDensity(a)*columns.airVolume-f.vapor[i]),m=f.roofWater[i];
    if(m>0&&r>0){const kg=Math.min(m,deficit,m*CP*r/(LV+CV*r),dt*.00008*Math.max(0,r-a+3));if(kg>0){transfer(i,"roofWater","vapor","roofH","airH",kg,kg*(LV+CV*r));evaporationKg+=kg;}}
    const left=Math.max(0,deficit-(m>0&&r>0?Math.min(m,deficit,m*CP*r/(LV+CV*r),dt*.00008*Math.max(0,r-a+3)):0));
    if(w.liquid>0&&w.T>0){const p=Math.min(w.liquid,left,(solidCp*f.buildingMass[i]+CP*w.liquid)*w.T/(LV+CV*w.T),dt*.0012*geometry.facade[i]*Math.max(0,satDensity(w.T)-f.vapor[i]/columns.airVolume));if(p>0){transfer(i,"wallWater","vapor","buildingH","airH",p,p*(LV+CV*w.T));wallEvaporationKg+=p;}}
   }commit();columns.airMechanics?.massExchange({cells});syncGeometry({roof:false});columns.gravity?.reconcile({heat:"airH",only:["roof","air","root","surface","aquatic"],cells});columns.equilibrate(cells);equilibrateWalls();
   // Excess wall water drains slowly as liquid; frozen wall water is retained.
   for(const i of cells){const w=wall(i),m=Math.min(w.liquid,Math.max(0,w.liquid+w.ice-wallCap(i)*.62)*(-Math.expm1(-dt/7200)));transfer(i,"wallWater","surfaceWater","buildingH","surfaceH",m,m*CP*w.T);wallDrainKg+=m;states[geometry.owner[i]].wallDrainKg+=m;}
   commit();syncGeometry({roof:false});columns.gravity?.reconcile({heat:"surfaceH",only:["surface","aquatic"],cells});equilibrateWalls();
   const collected=[],drained=[],drainMass=new Map(),room=geometry.homes.map(i=>Math.max(0,300-f.pantryWater[i]));
   for(const i of cells){const m=Math.max(0,f.roofWater[i]-.2)*(-Math.expm1(-dt/80)),T=roofTemperature(i),owner=geometry.owner[i],home=geometry.homes[owner],q=Math.min(m*.65,room[owner]),g=GRAVITY*q*(geometry.elevation[home]+1),h=q*CP*T;
    if(q>0){packet(i,i,{roofWater:-q,roofH:-h,pantryWater:q,pantryH:h,pantryG:g,surfaceH:-g});room[owner]-=q;cisternKg+=q;states[owner].cisternKg+=q;if(i!==home)collected.push({i,home,q,h,g});}
    const runoff=m-q,drain=geometry.drainTo[i],hRun=runoff*CP*T;
    if(runoff>0&&drain!==i){
      // Downspout discharges end at actual exterior ground. Convey exactly
      // the destination hydrostatic potential increment across the roof edge.
      const existing=f.surfaceWater[drain]+f.surfaceIce[drain]+(f.poolWater?.[drain]??0)+(f.poolIce?.[drain]??0)+(drainMass.get(drain)??0),G=GRAVITY*runoff*(geometry.elevation[drain]+(existing+runoff*.5)/(1000*columns.area));
      packet(i,i,{roofWater:-runoff,roofH:-hRun,roofG:-G,surfaceWater:runoff,surfaceH:hRun,surfaceG:G});drained.push({i,drain,runoff,hRun,G});drainMass.set(drain,(drainMass.get(drain)??0)+runoff);
    }else transfer(i,"roofWater","surfaceWater","roofH","surfaceH",runoff,hRun);
    drainKg+=runoff;states[owner].drainKg+=runoff;if(runoff>0){const flows=states[owner].drainFlows;let flow=flows.find(q=>q.cell===drain);if(!flow){flow={cell:drain,kg:0,rateKgS:0};flows.push(flow);}flow.kg+=runoff;flow.rateKgS=flow.kg/dt;}
   }
   commit();for(const o of collected)packet(o.i,o.home,{pantryWater:o.q,pantryH:o.h,pantryG:o.g});for(const o of drained)packet(o.i,o.drain,{surfaceWater:o.runoff,surfaceH:o.hRun,surfaceG:o.G});commit();
   const wetCells=[...new Set([...cells,...drainMass.keys()])];columns.gravity?.reconcile({heat:"surfaceH",only:["roof","surface"],passive:true,cells:wetCells});columns.gravity?.reconcile({heat:"surfaceH",only:["aquatic"],cells:wetCells});columns.equilibrate(wetCells);
   const mortarLossKg=structure(dt,forcing,occupants);equilibrateWalls();columns.equilibrate(cells);
   return {count:geometry.count,roofArea:geometry.area,...power,sensibleJ:sensible,evaporationKg,drainKg,cisternKg,wallAbsorptionKg,wallEvaporationKg,wallDrainKg,capillaryKg,condensateKg,mortarLossKg};
 }
 // Same roof plane as the tilted render group. Contact may land on a roof,
 // not the terrain underneath. Only dimensional transformed extents support.
 function roofAt(x,z){for(const [b,h] of geometry.houses.entries()){const s=states[b];if(Math.abs(x-h.cx)>h.width*.5+2||Math.abs(z-h.cz)>h.depth*.5+2)continue;const rot=rotation(s),y=planeY(h,s,x,z,h.height+.3),p=[x-h.cx,y-s.baseElevation,z-h.cz],dot=v=>v.reduce((a,c,i)=>a+c*p[i],0),lx=dot(rot.x),lz=dot(rot.z);if(Math.abs(lx)>h.width*.5+.175||Math.abs(lz)>h.depth*.5+.175)continue;
   const j=h.offsets.reduce((best,o,j)=>((o[0]-lx)**2+(o[1]-lz)**2<(h.offsets[best][0]-lx)**2+(h.offsets[best][1]-lz)**2?j:best),0);
   return {height:y,normal:rot.y,slope:Math.hypot(rot.y[0],rot.y[2])/rot.y[1],cell:h.ids[j],building:b};
  }return null;}
 // Actual dissipated contact work has already entered surfaceH of source;
 // route it to roof and a bounded fracture-energy stock instead. No extra
 // heat, impact damage or solid mass is created without an actual collision.
 function impact(cell,energy,{sourceCell=cell}={}){
  const b=geometry.owner[cell];if(b<0||!(energy>0)||!Number.isFinite(energy))return false;const s=states[b],fracture=energy*.08*(1-s.crack);
  if(sourceCell!==cell){packet(sourceCell,cell,{surfaceH:energy});commit();}
  packet(cell,cell,{surfaceH:-energy,buildingH:energy-fracture,buildingFractureEnergy:fracture});commit();s.impactEnergy+=energy;s.impactCount++;s.crack=clamp(s.crack+fracture/450);equilibrateWalls();return true;
 }
 function repair(dt,forcing,agents){
  if(!(dt>0)||!Number.isFinite(dt))throw Error("Invalid repair interval");
  if(!agents?.performBuildingWork||["rain","snow","storm"].includes(forcing?.name))return {kg:0,workJ:0,repairedCrack:0};
  const day=Number.isFinite(forcing?.solar?.cosZenith)?forcing.solar.cosZenith>.20:forcing?.calendar?(forcing.calendar.phase>.28&&forcing.calendar.phase<.72):false;
  if(!day)return {kg:0,workJ:0,repairedCrack:0};
  let kg=0,workJ=0,repairedCrack=0;
  for(const [b,h] of geometry.houses.entries()){const s=states[b],i=h.home;if(s.crack<.012||Math.abs(s.settlement)>.08||Math.abs(s.tiltX)+Math.abs(s.tiltZ)>.055||f.buildingRepairMass[i]<=0||h.ids.some(c=>f.wallIce[c]>.01||(f.wallWater[c]+f.wallIce[c])>wallCap(c)*.8))continue;
   for(const a of agents.views().filter(a=>a.alive&&a.kind==="resident"&&a.home===i&&a.cell===i)){
    const efficiency=1-s.corrosion*.65,m=Math.min(f.buildingRepairMass[i],(s.crack-.008)*90/efficiency,dt*.0005);
    if(!(m>1e-8))continue;const work=m*90000;if(!agents.performBuildingWork(a.id,work))continue;
    // Finite mortar reserve moves from floor storage to the driest modestly
    // damaged accessible façade. Human work is paid first; its credited heat
    // supplies the smaller elevation work once. No repair of tilt/corrosion.
    const j=h.ids.reduce((best,target,j)=>geometry.facade[target]>0&&((f.wallWater[target]+f.wallIce[target])/Math.max(1,wallCap(target))<(f.wallWater[h.ids[best]]+f.wallIce[h.ids[best]])/Math.max(1,wallCap(h.ids[best])))?j:best,h.ids.findIndex(c=>geometry.facade[c]>0)),target=h.ids[Math.max(0,j)],H=f.buildingRepairH[i]*m/f.buildingRepairMass[i],sourceG=GRAVITY*m*planeY(h,s,h.cx,h.cz,.20),targetG=GRAVITY*m*surfaceHeight(h,s,Math.max(0,j),h.height*.5);
    packet(i,i,{buildingRepairMass:-m,buildingMass:m,buildingRepairH:-H,buildingH:H,buildingRepairG:-sourceG,buildingG:targetG,buildingInteriorH:sourceG-targetG});commit();
    if(target!==i){packet(i,target,{buildingMass:m,buildingH:H,buildingG:targetG});commit();}
    const change=m*efficiency/90;s.crack=Math.max(.008,s.crack-change);s.repairKg+=m;s.repairedCrack+=change;s.repairWorkJ+=work;kg+=m;workJ+=work;repairedCrack+=change;
   }
  }if(kg>0){syncGeometry();equilibrateWalls();columns.equilibrate(cells);}return {kg,workJ,repairedCrack};
 }
 function views(){return geometry.houses.map((h,b)=>{const s=states[b],i=h.home,T=indoorTemperature(i),dry=roomDry(i),sum=k=>h.ids.reduce((a,c)=>a+f[k][c],0),humidity=f.roomVapor[i]/Math.max(1e-12,satDensity(T)*h.volume),ppm=f.roomCO2C[i]*(44/12)/(Math.max(1e-12,dry)*44/28.97)*1e6;
  return {id:b,cell:i,...structuredClone(s),drainCells:h.drainCells.slice(),panelOffsets:h.panelOffsets.map(({dx,dz})=>[dx,dz]),panelAreaM2:h.panelOffsets.length*PV_ACTIVE_FRACTION*columns.area,batteryJ:f.buildingElectric[i],batteryCapacityJ:BATTERY_CAPACITY,drainRateKgS:s.drainKg/Math.max(1,s.lastIntervalSeconds),cisternRateKgS:s.cisternKg/Math.max(1,s.lastIntervalSeconds),wallDrainRateKgS:s.wallDrainKg/Math.max(1,s.lastIntervalSeconds),wallWater:sum("wallWater"),wallIce:sum("wallIce"),wallSaturation:(sum("wallWater")+sum("wallIce"))/Math.max(1,h.ids.reduce((a,c)=>a+wallCap(c),0)),wallTemp:h.ids.reduce((a,c)=>a+temperature(c),0)/h.area,interiorTemp:T,humidity:clamp(humidity),ppm,comfort:clamp(1-Math.abs(T-21)*.045-Math.max(0,humidity-.72)*.9-Math.max(0,ppm-1100)/5000),roofSnow:sum("roofIce"),roofWater:sum("roofWater"),debrisMass:sum("buildingDebrisMass"),mortarReserveKg:f.buildingRepairMass[i],fractureJ:sum("buildingFractureEnergy")};});}
 function audit(){let gravityError=0,phaseError=0,maxSaturation=0;
  for(const [b,h] of geometry.houses.entries()){const s=states[b];for(const [j,i] of h.ids.entries()){const center=surfaceHeight(h,s,j,h.height*.5),g=GRAVITY*(f.buildingMass[i]*center+(i===h.home?f.buildingInteriorMass[i]*planeY(h,s,h.cx,h.cz,.45):0));
   gravityError=Math.max(gravityError,Math.abs(f.buildingG[i]-g),Math.abs(f.wallG[i]-GRAVITY*(f.wallWater[i]+f.wallIce[i])*center),Math.abs(f.buildingDebrisG[i]-GRAVITY*f.buildingDebrisMass[i]*geometry.elevation[i]));
   phaseError=Math.max(phaseError,Math.abs(f.wallIce[i]-wall(i).ice));maxSaturation=Math.max(maxSaturation,(f.wallWater[i]+f.wallIce[i])/Math.max(1,wallCap(i)));
  }const i=h.home;gravityError=Math.max(gravityError,Math.abs(f.roomG[i]-GRAVITY*(roomDry(i)+f.roomVapor[i])*planeY(h,s,h.cx,h.cz,h.height*.5)),Math.abs(f.buildingRepairG[i]-GRAVITY*f.buildingRepairMass[i]*planeY(h,s,h.cx,h.cz,.20)));}
  return {gravityError,phaseError,maxSaturation};
 }
 function save(){return {version:1,states:structuredClone(states)};}
 function restore(s){if(s?.version!==1||!Array.isArray(s.states)||s.states.length!==states.length)throw Error("Building checkpoint mismatch");const keys=Object.keys(initState(geometry.houses[0]??{z0:0})).filter(k=>!["corners","wasFrozen","windowOpen","drainFlows"].includes(k));
  for(const v of s.states)if(!v||!Array.isArray(v.corners)||v.corners.length!==4||v.corners.some(x=>!Number.isFinite(x)||x<0||x>.12)||keys.some(k=>!Number.isFinite(v[k]))||v.crack<0||v.crack>1||v.corrosion<0||v.corrosion>1||v.peakIce<0||typeof v.wasFrozen!=="boolean"||typeof v.windowOpen!=="boolean"||!Array.isArray(v.drainFlows)||v.drainFlows.some(q=>!Number.isSafeInteger(q.cell)||q.cell<0||q.cell>=geometry.cover.length||!Number.isFinite(q.kg)||q.kg<0||!Number.isFinite(q.rateKgS)||q.rateKgS<0))throw Error("Invalid building material checkpoint");
  states.splice(0,states.length,...structuredClone(s.states));for(const [b,h] of geometry.houses.entries())for(const [j,i] of h.ids.entries())geometry.roofHeight[i]=surfaceHeight(h,states[b],j,h.height+.3)-geometry.elevation[i];const a=audit();if(a.gravityError>1e-5||a.phaseError>1e-7)throw Error("Building checkpoint state does not match ledger");
 }
 return {geometry,cells,temperature,indoorTemperature,roofTemperature,advance,syncGeometry,settleSupport,roofAt,impact,repair,views,audit,save,restore};
}
