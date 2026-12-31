// Independent per-cell hydraulic proposals. These functions never mutate the
// physical ledger; the owner deposits outgoing and incoming packets in the
// original global cell order and resolves all donor/phase limits at a barrier.
import {HYDRAULIC_PROFILE as P,poreHydraulicState,mualemConductivity,matricHead,boundedHeadFlux,greenAmptAccepted} from "./island-soil-hydraulics.js?v=0.0.3.0";
const RHO=1000,clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
export function hydraulicProposalChunk(kind,f,{area,dt,aqYield,hasErosion}){
 const n=f.rootWater.length,flux=new Float64Array(n);
 function state(p,i,liquid=f[p+"Water"][i],ice=f[p+"Ice"][i]){return poreHydraulicState({liquid:Math.max(0,liquid),ice:Math.max(0,ice),porosity:f.porosity[i],depth:p==="root"?P.rootDepth:P.vadoseDepth,area,conductivity:1});}
 const soilHead=(p,i,m=f[p+"Water"][i])=>f.subsurfaceElevation[i]-(p==="root"?P.rootCenter:P.vadoseCenter)+state(p,i,m).pressureHeadM,
   Ksat=i=>f.hydraulicK[i]*(1+.30*clamp((f.soilEngineers?.[i]??0)/.003)),
   aqStorage=RHO*area*aqYield,aqCapacity=P.aquiferDepth*aqStorage,
   aqHead=(i,m=f.aquiferWater[i])=>f.subsurfaceElevation[i]-P.aquiferBottom+(m+f.aquiferIce[i])/aqStorage;
 if(kind==="hydro-infiltration"){
   // Return front updates, not in-place mutation. The actual accepted water
   // increment is applied afterwards by the owner with ledger donor factors.
   const frontActive=new Uint8Array(f.frontActive),frontTheta=new Float64Array(f.frontTheta),frontWater=new Float64Array(f.frontWater),
     totalDepth=i=>(f.surfaceWater[i]+f.surfaceIce[i]+f.poolWater[i]+f.poolIce[i])/(RHO*area);
   function lakeBedResistance(i){const activeMass=(f.bedFine?.[i]??0)+(f.bedCoarse?.[i]??0),actualBed=hasErosion?activeMass/(1350*area):.18,ratio=clamp((f.surfaceHydraulicK?.[i]??f.hydraulicK[i])/Math.max(1e-12,f.hydraulicK[i]),.025,8),iceFactor=1/(Math.max(.001,1-(f.bedPoreIce?.[i]??0)/Math.max(1,(f.bedPoreWater?.[i]??0)+(f.bedPoreIce?.[i]??0)))**4);return (.12/2e-8+actualBed/(2e-8*ratio))*iceFactor;}
   for(let i=0;i<n;i++){
     const donor=f.poolWater[i]>1e-10?"pool":"surface",a=f[donor+"Water"][i],r=f.rootWater[i],ice=f.rootIce[i],rhoDepth=RHO*area*P.rootDepth,theta=r/rhoDepth,
       st=state("root",i,r,ice),sHead=f.elevation[i]+totalDepth(i),rootHead=soilHead("root",i,r);
     if(frontActive[i]){frontWater[i]=Math.min(frontWater[i],Math.max(0,(theta-frontTheta[i])*P.rootDepth));if(frontWater[i]<1e-10&&a<=1e-10)frontActive[i]=0;}
     if(!(a>1e-10&&st.availableKg>1e-10&&sHead>rootHead+1e-10))continue;
     if(!frontActive[i]){frontActive[i]=1;frontTheta[i]=theta;frontWater[i]=0;}
     const Ks=(f.surfaceHydraulicK?.[i]??f.hydraulicK[i])*(1+.30*clamp((f.soilEngineers?.[i]??0)/.003))*(f.poolCover[i]?.18:1)*st.freezeImpedance,
       deficit=Math.max(0,f.porosity[i]-ice/rhoDepth-frontTheta[i]),suction=-matricHead((1+st.effectiveSaturation)/2),drive=(suction+totalDepth(i))*deficit,
       bedLimit=f.poolCover[i]?RHO*area*dt*Math.min(sHead-rootHead,totalDepth(i)+.30)/lakeBedResistance(i):Infinity,
       green=RHO*area*greenAmptAccepted({frontM:frontWater[i],capillaryDriveM:drive,conductivityMS:Ks,seconds:dt,maxM:Math.min(a,st.availableKg,bedLimit)/(RHO*area)}),
       gap=q=>sHead-q/(RHO*area)-soilHead("root",i,r+q);
     if(!(green>1e-10))continue;
     const h=gap(0),m=boundedHeadFlux({gap,conductivityMS:green*P.rootCenter/(RHO*area*dt*h),distanceM:P.rootCenter,areaM2:area,seconds:dt,minKg:0,maxKg:green});
     if(m>1e-10)flux[i]=m;
   }
   return {flux,frontActive,frontTheta,frontWater};
 }
 if(kind==="hydro-root-vadose"){
   const distance=P.vadoseCenter-P.rootCenter;
   for(let i=0;i<n;i++){
     const a=f.rootWater[i],b=f.vadoseWater[i],r=state("root",i),v=state("vadose",i),gap=q=>soilHead("root",i,a-q)-soilHead("vadose",i,b+q),
       down=Math.min(Math.max(0,a-r.residualKg),v.availableKg),up=Math.min(Math.max(0,b-v.residualKg),r.availableKg),
       K=Ksat(i)*mualemConductivity((r.effectiveSaturation+v.effectiveSaturation)/2)*r.freezeImpedance*v.freezeImpedance,
       q=boundedHeadFlux({gap,conductivityMS:K,distanceM:distance,areaM2:area,seconds:dt,minKg:-up,maxKg:down});
     if(Math.abs(q)>1e-10)flux[i]=q;
   }
   return {flux};
 }
 if(kind==="hydro-vadose-aquifer"){
   for(let i=0;i<n;i++){
     const a=f.vadoseWater[i],b=f.aquiferWater[i],ice=f.aquiferIce[i],v=state("vadose",i),gap=q=>soilHead("vadose",i,a-q)-aqHead(i,b+q),
       down=Math.min(Math.max(0,a-v.residualKg),Math.max(0,aqCapacity-b-ice)),up=Math.min(b,v.availableKg),dist=Math.max(.10,Math.abs(f.subsurfaceElevation[i]-P.vadoseCenter-aqHead(i,b))),
       K=Ksat(i)*mualemConductivity((v.effectiveSaturation+1)/2)*v.freezeImpedance*(1-clamp(ice/Math.max(1,aqCapacity),0,1))**4,
       q=boundedHeadFlux({gap,conductivityMS:K,distanceM:dist,areaM2:area,seconds:dt,minKg:-up,maxKg:down});
     if(Math.abs(q)>1e-10)flux[i]=q;
   }
   return {flux};
 }
 throw Error("Unknown hydraulic proposal "+kind);
}

