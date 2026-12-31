// Reduced-order SI Richards/Darcy root-zone and vadose closure. The same
// regularized van Genuchten pressure-head function drives Darcy flux and
// its integrated matric free-energy stock, relative to liquid saturation.
// Adsorption/surface energy is represented as an effective mechanical
// potential; full pore-scale hysteresis and freezing-point depression are
// not claimed. The thermal phase datum remains 0 C and latent heat 333.7 kJ/kg.
import {createFluxBatch} from "./island-control-volume.js?v=0.0.3.0";
export const HYDRAULIC_PROFILE=Object.freeze({rootDepth:.6,vadoseDepth:.8,rootCenter:.3,vadoseCenter:1,aquiferDepth:1.6,aquiferBottom:3,alpha:3.6,n:1.56,residual:.078,tortuosity:.5,dryLimitM:50});
export const MATRIC_FIELDS=Object.freeze([{name:"rootMatric",group:"energy"},{name:"vadoseMatric",group:"energy"}]);
const P=HYDRAULIC_PROFILE,RHO=1000,G=9.81,LF=333700,HN=P.n,HM=1-1/HN,N=4096;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const table=new Float64Array(N+1),integral=new Float64Array(N+1);
for(let j=0;j<=N;j++){const se=j/N,p=se===0?-Infinity:-(Math.max(0,se**(-1/HM)-1)**(1/HN))/P.alpha;table[j]=Math.max(-P.dryLimitM,p);}
for(let j=N-1;j>=0;j--)integral[j]=integral[j+1]-(table[j]+table[j+1])/(2*N);
// Pressure is exactly the derivative of this piecewise-integrated potential.
// No unrelated empirical energy correction: the regularized tabulation has
// the same analytic linear head function in both the flux and energy paths.
export function matricHead(se){const s=clamp(se)*N,i=Math.min(N-1,Math.floor(s)),r=s-i;return table[i]+(table[i+1]-table[i])*r;}
function matricIntegral(se){if(se>=1)return 0;if(se<=0)return integral[0]-se*P.dryLimitM;const s=se*N,i=Math.min(N-1,Math.floor(s)),r=s-i;return integral[i]-(table[i]*r+.5*(table[i+1]-table[i])*r*r)*(-1/N);}
// The energy-only path has exactly the same arithmetic for shared terms,
// and avoids calculating unrelated conductivity and pressure for every thermal
// phase iteration. It is not an approximation or a lookup with less precision.
export function poreMatricEnergy({liquid,ice=0,porosity,depth,area=1}){
 if(![liquid,ice,porosity,depth,area].every(Number.isFinite)||liquid<0||ice<0||!(porosity>0&&porosity<=1)||depth<=0||area<=0)throw Error("Invalid soil hydraulic state");
 const capacity=RHO*area*depth*porosity,residual=RHO*area*depth*Math.min(P.residual,porosity*.4),connected=Math.max(0,capacity-ice),retained=Math.min(connected,residual),active=Math.max(0,connected-retained),
 se=active>1e-12?(liquid-retained)/active:liquid>1e-10?1:0;
 return Math.max(0,active>1e-12?G*active*matricIntegral(se):G*P.dryLimitM*Math.max(0,connected-liquid));
}
export function poreHydraulicState({liquid,ice=0,porosity,depth,area=1,conductivity=1}){
 if(![liquid,ice,porosity,depth,area,conductivity].every(Number.isFinite)||liquid<0||ice<0||!(porosity>0&&porosity<=1)||depth<=0||area<=0||conductivity<0)throw Error("Invalid soil hydraulic state");
 const capacity=RHO*area*depth*porosity,residual=RHO*area*depth*Math.min(P.residual,porosity*.4),connected=Math.max(0,capacity-ice),retained=Math.min(connected,residual),active=Math.max(0,connected-retained),
 se=active>1e-12?(liquid-retained)/active:liquid>1e-10?1:0,effectiveSaturation=active>1e-12?clamp(se):clamp(liquid/Math.max(1e-12,connected)),head=active>1e-12?matricHead(se):liquid<connected?-P.dryLimitM:0,freeze=clamp(1-ice/Math.max(1e-12,capacity))**4*Math.exp(-8*clamp(ice/Math.max(1e-12,capacity))),
 relativeK=mualemConductivity(effectiveSaturation)*freeze;
 // kg × g × metres = J. Below residual, continue the clipped derivative.
 const energy=active>1e-12?G*active*matricIntegral(se):G*P.dryLimitM*Math.max(0,connected-liquid);
 return {capacityKg:capacity,availableKg:Math.max(0,capacity-liquid-ice),residualKg:retained,connectedKg:connected,effectiveSaturation,pressureHeadM:head,conductivityMS:conductivity*relativeK,freezeImpedance:freeze,matricEnergyJ:Math.max(0,energy)};
}
export function mualemConductivity(se){const s=clamp(se);if(s<=0)return 0;if(s>=1)return 1;return s**P.tortuosity*(1-(1-s**(1/HM))**HM)**2;}
const at=(p,i)=>typeof p==="number"?p:p[i],layers=[["root",P.rootDepth],["vadose",P.vadoseDepth]];
export function initialMatric(count,area,porosity,initial){
 const out={rootMatric:new Float64Array(count),vadoseMatric:new Float64Array(count)};
 for(const [p,depth] of layers)for(let i=0;i<count;i++)out[p+"Matric"][i]=poreMatricEnergy({liquid:initial[p+"Water"][i],ice:initial[p+"Ice"][i],porosity:at(porosity,i),depth,area});
 return out;
}
// Finite water-table and soil capillary interface: limit the explicit Darcy
// packet to the first head equilibrium, not to an arbitrary field capacity.
export function boundedHeadFlux({gap,conductivityMS,distanceM,areaM2,seconds,minKg,maxKg}){
 if(![conductivityMS,distanceM,areaM2,seconds,minKg,maxKg].every(Number.isFinite)||conductivityMS<0||distanceM<=0||areaM2<=0||seconds<0||minKg>0||maxKg<0)throw Error("Invalid Darcy interface");
 const h=gap(0);if(!Number.isFinite(h)||!h||conductivityMS===0||seconds===0)return 0;
 let q=clamp(RHO*conductivityMS*areaM2*seconds*h/distanceM,minKg,maxKg);
 if(q&&gap(q)*h<0){let a=0,b=q;for(let j=0;j<42;j++){const m=(a+b)/2;if(gap(m)*h>0)a=m;else b=m;}q=a;}
 return q;
}
// Integrated ponded Green-Ampt relation dF/dt=Ksat(1+A/F); A is the
// capillary-front suction plus pond depth times available volumetric deficit.
// The singular initial rate is never evaluated as an infinite water packet.
export function greenAmptAccepted({frontM,capillaryDriveM,conductivityMS,seconds,maxM}){
 if(![frontM,capillaryDriveM,conductivityMS,seconds,maxM].every(Number.isFinite)||frontM<0||capillaryDriveM<0||conductivityMS<0||seconds<0||maxM<0)throw Error("Invalid wetting-front state");
 const budget=conductivityMS*seconds;if(!budget||!maxM)return 0;if(capillaryDriveM<1e-12)return Math.min(maxM,budget);
 const A=capillaryDriveM,spent=d=>d-A*Math.log1p(d/(frontM+A));
 if(spent(maxM)<=budget)return maxM;
 let lo=0,hi=maxM;for(let i=0;i<44;i++){const x=(lo+hi)/2;if(spent(x)<=budget)lo=x;else hi=x;}return lo;
}
export function createMatricEnergy({ledger,schema,area,porosity}){
 const f=ledger.fields,n=f.rootWater.length,k=Object.fromEntries(schema.map((x,i)=>[x.name,i])),batch=createFluxBatch(schema.length,Math.max(64,n),Math.max(256,n*6));
 function state(p,i,liquid=f[p+"Water"][i],ice=f[p+"Ice"][i],conductivity=1){return poreHydraulicState({liquid:Math.max(0,liquid),ice:Math.max(0,ice),porosity:at(porosity,i),depth:p==="root"?P.rootDepth:P.vadoseDepth,area,conductivity});}
 const cached=Object.fromEntries(layers.map(([p])=>[p,{water:new Float64Array(n).fill(NaN),ice:new Float64Array(n),porosity:new Float64Array(n),energy:new Float64Array(n)}]));
 // This memo stores no physical state. A cache hit requires exact unchanged
 // liquid, ice and porosity; explicit trial states bypass the cache.
 function energy(p,i,liquid=f[p+"Water"][i],ice=f[p+"Ice"][i]){
  const w=Math.max(0,liquid),iceKg=Math.max(0,ice),phi=at(porosity,i),c=cached[p],same=liquid===f[p+"Water"][i]&&ice===f[p+"Ice"][i];
  if(same&&c.water[i]===w&&c.ice[i]===iceKg&&c.porosity[i]===phi)return c.energy[i];
  const F=poreMatricEnergy({liquid:w,ice:iceKg,porosity:phi,depth:p==="root"?P.rootDepth:P.vadoseDepth,area});
  if(same){c.water[i]=w;c.ice[i]=iceKg;c.porosity[i]=phi;c.energy[i]=F;}return F;
 }
 // Reconcile changes of pore volume/phase to the actual capillary potential.
 // The combined enthalpy H + F is conserved in this local equilibrium step.
 // For coexistence at 0 C, solve E = F(m_liq,m_ice) - L_f*m_ice jointly;
 // this avoids iterative energy/ice inconsistencies or arbitrary resets.
 function reconcile(cells=null){
   let netWorkJ=0,maxResidualJ=0;const count=cells?.length??n;
   for(const [p] of layers)for(let j=0;j<count;j++){const i=cells?cells[j]:j,w=f[p+"Water"][i],ice=f[p+"Ice"][i],m=w+ice,oldF=f[p+"Matric"][i],H=f[p+"H"][i],currentF=energy(p,i,w,ice),E=H+oldF;
    if(Math.abs(currentF-oldF)<1e-10&&(ice===0&&H>=0||w===0&&H<=-LF*m||w>0&&ice>0&&Math.abs(H+LF*ice)<1e-6))continue;
    let nextIce=ice,nextF=currentF,nextH=H+oldF-currentF;
    if(m>0){
      const a=energy(p,i,m,0),b=energy(p,i,0,m);
      if(E>=a){nextIce=0;nextF=a;nextH=E-a;}
      else if(E<=b-LF*m){nextIce=m;nextF=b;nextH=E-b;}
      else{
       let lo=0,hi=m;for(let q=0;q<50;q++){const x=(lo+hi)/2,X=energy(p,i,m-x,x)-LF*x;if(X>E)lo=x;else hi=x;}
       nextIce=(lo+hi)/2;nextF=energy(p,i,m-nextIce,nextIce);nextH=E-nextF;
      }
    }
    const dI=nextIce-ice,dF=nextF-oldF,dH=-dF;maxResidualJ=Math.max(maxResidualJ,Math.abs(nextH-H-dH));
    if(dI||dF)batch.add(i,i,[k[p+"Water"],k[p+"Ice"],k[p+"Matric"],k[p+"H"]],[-dI,dI,dF,dH]);netWorkJ+=dF;
   }
   if(batch.view().size)ledger.stepBatch(batch);batch.reset();return {netWorkJ,maxResidualJ};
 }
 function audit(){let maxError=0,totalEnergyJ=0;for(const [p] of layers)for(let i=0;i<n;i++){const x=energy(p,i);maxError=Math.max(maxError,Math.abs(x-f[p+"Matric"][i]));totalEnergyJ+=f[p+"Matric"][i];}return {maxError,totalEnergyJ};}
 return {state,energy,reconcile,audit};
}
