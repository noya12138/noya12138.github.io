// Extensive horizontal momentum and kinetic energy. Parcel merging converts
// unresolved velocity variance to sensible heat, not loss of total energy.
// The resolved mean advection uses a conservative uniform-translation remap;
// it is not a pressure-resolving atmospheric CFD model.
import {createFluxBatch,BOUNDARY} from "./island-control-volume.js?v=control-1";
import {beamAirStep,mechanicalEnergy} from "./island-mechanics.js?v=control-1";
export const AIR_MECHANICAL_FIELDS=Object.freeze([
 {name:"airPx",group:"momentumX",nonnegative:false},{name:"airPz",group:"momentumZ",nonnegative:false},{name:"airK",group:"energy"},
 {name:"groundPx",group:"momentumX",nonnegative:false},{name:"groundPz",group:"momentumZ",nonnegative:false},
 {name:"beamPx",group:"momentumX",nonnegative:false},{name:"beamPz",group:"momentumZ",nonnegative:false},{name:"beamK",group:"energy"},{name:"beamElastic",group:"energy"}
]);
const species=["dryAir","co2C","co2O","o2","vapor","cloud","cloudIce"];
const sq=(x,z)=>x*x+z*z;
export function createAirMechanics({ledger,schema,count,airVolume,saturationKg,gravity}){
 const f=ledger.fields,k=Object.fromEntries(schema.map((s,i)=>[s.name,i])),batch=createFluxBatch(schema.length,Math.max(64,count*2),Math.max(128,count*12));
 const past=species.map(()=>new Float64Array(count)),stocks=species.map(k=>f[k]),keys=[],q=[];
 function mass(i){let m=0;for(let j=0;j<stocks.length;j++)m+=stocks[j][i];return m;}
 function velocity(i){const m=mass(i);return m>0?[f.airPx[i]/m,f.airPz[i]/m]:[0,0];}
 function snapshot(cells=null){for(let j=0;j<species.length;j++){if(cells){for(const i of cells)past[j][i]=stocks[j][i];}else past[j].set(stocks[j]);}}
 function add(a,b,terms,tag){keys.length=q.length=0;for(const [name,v] of Object.entries(terms))if(v!==0){keys.push(k[name]);q.push(v);}if(keys.length)batch.add(a,b,keys,q,tag);}
 function commit(){if(batch.view().size)ledger.stepBatch(batch);batch.reset();}
 function windAt(w,i){return typeof w==="number"?w:w?.[i]??0;}
 function reconcileMixing(cells=null){
  let maxResidual=0;
  for(let ii=0;ii<(cells?.length??count);ii++){const i=cells?cells[ii]:ii;const m=mass(i),expected=m>0?sq(f.airPx[i],f.airPz[i])/(2*m):0,loss=f.airK[i]-expected,tol=1e-10*Math.max(1,f.airK[i],expected);
    if(loss< -tol)throw Error("Parcel mixing would create kinetic energy");
    if(loss>0)add(i,i,{airK:-loss,airH:loss});
    else maxResidual=Math.max(maxResidual,-loss);
  }commit();return maxResidual;
 }
 // Call immediately after a real thermochemical mass exchange. All outgoing
 // gas carries its original local velocity. Incoming matter from the fixed
 // ground (evaporation, respiration etc.) has zero horizontal momentum.
 // External incoming parcels carry specified regional velocity.
 function massExchange({boundary=false,windX=0,windZ=0,cells=null}={}){
  for(let ii=0;ii<(cells?.length??count);ii++){const i=cells?cells[ii]:ii;
   let old=0,input=0,output=0;for(let j=0;j<species.length;j++){const m=past[j][i],dm=stocks[j][i]-m;old+=m;if(dm>0)input+=dm;else output-=dm;}
   if(!input&&!output)continue;if(output>old+1e-10)throw Error("Invalid gas exchange");
   const fraction=old>0?Math.min(1,output/old):0,px=f.airPx[i]*fraction,pz=f.airPz[i]*fraction,K=f.airK[i]*fraction,ux=windAt(windX,i),uz=windAt(windZ,i);
   if(boundary){add(i,BOUNDARY,{airPx:px,airPz:pz,airK:K},"advective-wind-out");add(BOUNDARY,i,{airPx:input*ux,airPz:input*uz,airK:.5*input*sq(ux,uz)},"advective-wind-in");}
   else add(i,i,{airPx:-px,airPz:-pz,airK:-K,groundPx:px,groundPz:pz,airH:K});
  }commit();return reconcileMixing(cells);
 }
 function regionalWind(dt,{windX=0,windZ=0,renewalSeconds=120,cells=null,port="regional-wind-work"}={}){
  if(!Number.isFinite(dt)||dt<0||!Number.isFinite(renewalSeconds)||renewalSeconds<=0)throw Error("Invalid wind renewal");
  const r=-Math.expm1(-dt/renewalSeconds);
  for(let j=0;j<(cells?.length??count);j++){const i=cells?cells[j]:j;if(!Number.isSafeInteger(i)||i<0||i>=count)throw Error("Invalid wind cell");
   const m=mass(i);if(m<=0)continue;const px=f.airPx[i],pz=f.airPz[i],nx=px+(m*windAt(windX,i)-px)*r,nz=pz+(m*windAt(windZ,i)-pz)*r,dk=sq(nx,nz)/(2*m)-f.airK[i],dx=nx-px,dz=nz-pz;
   // Prescribed regional pressure/wind does boundary work; negative work is
   // exported, not hidden in a thermal correction.
   if(dk<0)add(i,BOUNDARY,{airPx:-dx,airPz:-dz,airK:-dk},port);
   else add(BOUNDARY,i,{airPx:dx,airPz:dz,airK:dk},port);
  }commit();
 }
 // Uniform mean-flow conservative semi-Lagrangian remap. A translated unit
 // square overlaps at most four cells, including arbitrarily large shifts.
 // Destination holes are supplied only from the explicitly open boundary.
 function advectUniform(grid,{dt,windX,windZ,regionalTemp=15,regionalRH=.6,regionalCO2ppm=420,regionalCloudKg=0,regionalCloudIceFraction=0,cellSize=1}){
  if(![dt,windX,windZ,regionalTemp,regionalRH,regionalCO2ppm,regionalCloudKg,regionalCloudIceFraction,cellSize].every(Number.isFinite)||dt<0||cellSize<=0||grid.count!==count)throw Error("Invalid mean-flow transport");
  if(dt===0||windX===0&&windZ===0)return 0;
  const dx=windX*dt/cellSize,dz=windZ*dt/cellSize,ix=Math.floor(dx),iz=Math.floor(dz),fx=dx-ix,fz=dz-iz,w=grid.width,h=grid.height,ids=grid.ids,coverage=new Float64Array(count),channels=[...species,"airH","cloudH","airPx","airPz","airK",...(gravity?["airG","cloudG"]:[])],indices=channels.map(v=>k[v]),amount=new Float64Array(channels.length),weights=[(1-fx)*(1-fz),fx*(1-fz),(1-fx)*fz,fx*fz];
  for(let row=0;row<h;row++)for(let col=0;col<w;col++){
    const i=ids[row*w+col];if(i<0)continue;
    for(let n=0;n<4;n++){const u=weights[n];if(u<=0)continue;const x=col+ix+(n&1),z=row+iz+(n>>1),j=x>=0&&x<w&&z>=0&&z<h?ids[z*w+x]:-1;
      if(j>=0)coverage[j]+=u;if(j===i)continue;
      for(let c=0;c<channels.length;c++)amount[c]=f[channels[c]][i]*u;batch.add(i,j,indices,amount,j<0?"mean-flow-out":null);
    }
  }
  const dry=1.2*airVolume,co2=dry*regionalCO2ppm*1e-6*44/28.97,o=dry*.2314,v=saturationKg(regionalTemp,airVolume)*Math.min(1,Math.max(0,regionalRH)),cloud=Math.max(0,regionalCloudKg),ice=cloud*Math.min(1,Math.max(0,regionalCloudIceFraction)),liquid=cloud-ice,cloudH=(4186*liquid+2100*ice)*Math.min(regionalTemp,0)-333700*ice,m=dry+v+cloud,H=(1005*dry+1850*v)*regionalTemp+2450000*v;
  const incoming=[dry-co2-o,co2*12/44,co2*32/44,o,v,liquid,ice,H,cloudH,m*windX,m*windZ,.5*m*sq(windX,windZ)];
  for(let i=0;i<count;i++){const fill=Math.max(0,1-coverage[i]);if(fill<=1e-15)continue;for(let c=0;c<channels.length;c++)amount[c]=incoming[c]*fill;if(gravity){amount[12]=9.81*(dry+v)*(gravity.geometry.elevation[i]+gravity.geometry.airDepth/2)*fill;amount[13]=9.81*cloud*(gravity.geometry.elevation[i]+gravity.geometry.cloudHeight)*fill;}batch.add(BOUNDARY,i,indices,amount,"mean-flow-in");}
  commit();const error=reconcileMixing();gravity?.reconcile({heat:"airH",only:["air","cloud"]});return error;
 }
 // One resolved elastic mode per registered tree/control volume. The
 // prescribed surrounding column mass is finite and the tree momentum is
 // exchanged with it; the ground reaction is separately conserved.
 let beams=[],displacementX=new Float64Array(0),displacementZ=new Float64Array(0);
 function registerBeams(specs){
   if(beams.length)throw Error("Cannot replace active beams without conserving their stores");
   const occupied=new Set();for(const p of specs){if(!Number.isSafeInteger(p.cell)||p.cell<0||p.cell>=count||occupied.has(p.cell)||!p.properties||!(p.properties.mass>0)||!(p.properties.stiffness>0))throw Error("Invalid beam registration");occupied.add(p.cell);}
   beams=specs.map(p=>({cell:p.cell,properties:{...p.properties}}));displacementX=new Float64Array(beams.length);displacementZ=new Float64Array(beams.length);
 }
 function stepBeams(dt){
   if(!Number.isFinite(dt)||dt<=0)throw Error("Invalid mechanical interval");
   let maxStress=0,maxDeflection=0,invalid=0,maxWorkResidual=0;
   const nextX=new Float64Array(displacementX),nextZ=new Float64Array(displacementZ);
   for(let b=0;b<beams.length;b++){
     const {cell:i,properties:p}=beams[b],m=mass(i),wind=velocity(i);if(m<=0)continue;
     let state={x:[displacementX[b],displacementZ[b]],v:[f.beamPx[i]/p.mass,f.beamPz[i]/p.mass],wind},prior=mechanicalEnergy(state,p,m),heat=0,gx=0,gz=0;
     const steps=Math.ceil(dt/Math.min(.10,1/(12*p.frequencyHz))),sub=dt/steps;if(steps>30000)throw Error("Mechanical interval exceeds resolved substep budget");
     for(let j=0;j<steps;j++){
       const x=beamAirStep(state,p,{airMass:m,airDensity:m/airVolume,dt:sub});state=x;heat+=x.heat;gx+=x.groundImpulse[0];gz+=x.groundImpulse[1];maxStress=Math.max(maxStress,x.rootStressPa);if(!x.smallDeflection)invalid++;
     }
     const air=m*sq(...state.wind)/2,beam=p.mass*sq(...state.v)/2,elastic=p.stiffness*sq(...state.x)/2,dAir=air-f.airK[i],dBeam=beam-f.beamK[i],dElastic=elastic-f.beamElastic[i],book=f.airK[i]+f.beamK[i]+f.beamElastic[i],loss=-(dAir+dBeam+dElastic),err=Math.abs(loss-heat);if(Math.abs(book-prior)>1e-8*Math.max(1,prior))throw Error("Stored beam energy differs from independent physical state");maxWorkResidual=Math.max(maxWorkResidual,err);
     if(loss< -1e-9*Math.max(1,prior)||err>1e-8*Math.max(1,prior))throw Error("Elastic solver work / dissipation mismatch");
     // Discrete dissipative work, independently crosschecked against the
     // integrated positive drag and damping powers above. No arbitrary thermal
     // correction or numerical energy creation to hide a broken trajectory.
     const dp=m*state.wind[0]-f.airPx[i],dz=m*state.wind[1]-f.airPz[i],bp=p.mass*state.v[0]-f.beamPx[i],bz=p.mass*state.v[1]-f.beamPz[i];
     const rx=-dp-bp,rz=-dz-bz;if(Math.abs(rx-gx)>1e-8*Math.max(1,Math.abs(gx))||Math.abs(rz-gz)>1e-8*Math.max(1,Math.abs(gz)))throw Error("Support impulse mismatch");
     add(i,i,{airPx:dp,airPz:dz,beamPx:bp,beamPz:bz,groundPx:rx,groundPz:rz,airK:dAir,beamK:dBeam,beamElastic:dElastic,airH:loss});
     nextX[b]=state.x[0];nextZ[b]=state.x[1];maxDeflection=Math.max(maxDeflection,Math.hypot(...state.x));
   }
   commit();displacementX=nextX;displacementZ=nextZ;
   return {maxStress,maxDeflection,invalidSmallDeflectionSteps:invalid,maxWorkResidual};
 }
 function beamState(){return {x:Array.from(displacementX),z:Array.from(displacementZ)};}
 function restoreBeams(saved){
   if(!saved||saved.x.length!==beams.length||saved.z.length!==beams.length||![...saved.x,...saved.z].every(Number.isFinite))throw Error("Invalid beam checkpoint");
   for(let j=0;j<beams.length;j++){const {cell:i,properties:p}=beams[j],e=p.stiffness*sq(saved.x[j],saved.z[j])/2;if(Math.abs(e-f.beamElastic[i])>1e-8*Math.max(1,e))throw Error("Beam energy checkpoint inconsistent");}
   displacementX=Float64Array.from(saved.x);displacementZ=Float64Array.from(saved.z);
 }
 function maxKineticError(){let e=0;for(let i=0;i<count;i++){const m=mass(i),v=m>0?sq(f.airPx[i],f.airPz[i])/(2*m):0;e=Math.max(e,Math.abs(v-f.airK[i]));}return e;}
 return {mass,velocity,snapshot,massExchange,regionalWind,advectUniform,maxKineticError,registerBeams,stepBeams,beamState,restoreBeams};
}
