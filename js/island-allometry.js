// Representative woody components, crown projection and foliage area.
// Stored masses are reference-equivalent carbon; no measured specimen fit.
// USDA Jenkins component fractions and MOD17 specific leaf area inform ranges.
import {WORLD} from "./island-core.js?v=layout-31";
import {OPTICS} from "./island-canopy.js?v=layout-31";
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const BASE_C=1.625;
export const TREE_ALLOMETRY=Object.freeze({broadleaf:{lai:3.5,rootFraction:.20,reserveFraction:.06,leafWoodRatio:.10,fineRootFraction:.15,dryWoodDensity:550},needle:{lai:5,rootFraction:.23,reserveFraction:.06,leafWoodRatio:.18,fineRootFraction:.15,dryWoodDensity:420}});
const profileFor=needle=>needle?TREE_ALLOMETRY.needle:TREE_ALLOMETRY.broadleaf;
const sla=needle=>OPTICS[needle?"needle":"tree"].sla;
const areaFor=(size,width)=>Math.PI*(.44*size*width*WORLD.lengthMeters)**2;
function nominalLeaf(total,size,needle){
 const q=profileFor(needle),available=total*(1-q.rootFraction-q.reserveFraction);
 return Math.min(areaFor(size,1)*q.lai/(sla(needle)*WORLD.massKg),available*q.leafWoodRatio/(1+q.leafWoodRatio));
}
export function matureTreeBiomass(total,size,needle){
 const q=profileFor(needle),root=total*q.rootFraction,reserve=total*q.reserveFraction,leaf=nominalLeaf(total,size,needle);
 return {leaf,root,stem:Math.max(0,total-root-reserve-leaf),reserve,fruit:0};
}
export function treeCrownState(b,size,needle,initialC=BASE_C){
 const q=profileFor(needle),base=matureTreeBiomass(initialC,size,needle),woodRatio=Math.max(0,b.stem)/Math.max(1e-12,base.stem);
 // Isometric first approximation around a representative adult: volume ~ L^3.
 const width=C(Math.cbrt(woodRatio),.50,1.40),height=width,area=areaFor(size,width),leafC=Math.max(0,b.leaf),leafArea=leafC*WORLD.massKg*sla(needle),lai=leafArea/area;
 const target=Math.min(area*q.lai/(sla(needle)*WORLD.massKg),Math.max(0,b.stem)*q.leafWoodRatio);
 // Infer an equivalent bole diameter from the wood pool and representative
 // form factor, not the stylised mesh radius. 75% bole, 25% branches/bark.
 const heightM=1.66*size*WORLD.lengthMeters*height,volume=Math.max(0,b.stem)*WORLD.massKg/.47/q.dryWoodDensity*.75,dbhM=Math.sqrt(4*volume/(Math.PI*Math.max(.01,heightM)*.45));
 return {width,height,area,leafArea,lai,target,dbhM,heightM,foliageFraction:leafC/Math.max(1e-12,(b.leaf||0)+(b.root||0)+(b.stem||0)+(b.reserve||0)+(b.fruit||0))};
}
export function treeFineRootFraction(needle){return profileFor(needle).fineRootFraction;}

// Reference tissue C:N (not a species-specific tissue measurement).
export const treeNitrogenRequirement=b=>Math.max(0,b.leaf)/25+Math.max(0,b.root)/50+Math.max(0,b.stem)/200;
