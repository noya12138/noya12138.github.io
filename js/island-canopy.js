// Reference canopy optics: Beer-Lambert light extinction, MOD17 functional-type
// SLA and gross light-use efficiency. A column allocates photons once, from
// tall foliage to low vegetation. This is not a 3-D radiation transfer solver.
import {WORLD,CALENDAR_RATE} from "./island-core.js?v=layout-34";
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const CELL_M2=WORLD.fieldArea*WORLD.lengthMeters**2;
export const OPTICS=Object.freeze({needle:{sla:14.1,k:.50,lue:.000962},tree:{sla:21.8,k:.55,lue:.001165},shrub:{sla:9,k:.55,lue:.001281},herb:{sla:37.5,k:.55,lue:.000860},turf:{sla:37.5,k:.55,lue:.000860},moss:{sla:25,k:.60,lue:.000860}});
export function opticalDepth(carbon,kind,area=CELL_M2){const s=OPTICS[kind];return Math.max(0,carbon)*WORLD.massKg*s.sla*s.k/Math.max(1e-12,area);}
export function interceptLayer(incident,entries){
 const depth=entries.reduce((n,e)=>n+Math.max(0,e.depth),0),absorbed=Math.max(0,incident)*(-Math.expm1(-depth));
 return {remaining:Math.max(0,incident-absorbed),absorbed,shares:entries.map(e=>depth?absorbed*Math.max(0,e.depth)/depth:0)};
}
// Crown footprint fraction, sampled at subcell centres; small crowns retain
// their geometric area rather than disappearing between coarse grid points.
export function crownCoverage(p,center,r){
 const d=WORLD.fieldSpacing/2;if(r<=0||Math.abs(p[0]-center[0])>r+d||Math.abs(p[1]-center[1])>r+d)return 0;
 let n=0;for(let i=0;i<4;i++)for(let j=0;j<4;j++){const x=p[0]+d*((i+.5)/2-1),z=p[1]+d*((j+.5)/2-1);if((x-center[0])**2+(z-center[1])**2<=r*r)n++;}
 return n/16;
}
export function carbonCapacity(irradiance,kind){return Math.max(0,irradiance)*CELL_M2*.45*CALENDAR_RATE/1e6*OPTICS[kind].lue/WORLD.massKg;}
// Conductance-weighted finite quotas for the interval. Ground cover cannot
// consume all shared water before taller plants receive their turn.
export function partitionRootBudget(total,shallow,weights){
 const sum=weights.reduce((n,w)=>n+Math.max(0,w),0),s=Math.min(Math.max(0,shallow),Math.max(0,total));
 return {total:weights.map(w=>sum?Math.max(0,total)*Math.max(0,w)/sum:0),shallow:weights.map(w=>sum?s*Math.max(0,w)/sum:0)};
}
