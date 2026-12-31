// Representative woody components, crown projection and foliage area.
// Stored masses are reference-equivalent carbon; no measured specimen fit.
// USDA Jenkins component fractions and MOD17 specific leaf area inform ranges.
import {WORLD} from "./island-core.js?v=layout-36";
import {OPTICS} from "./island-canopy.js?v=layout-36";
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
// Shared representative rigid bole geometry in scene units. The radius is
// the equivalent DBH/2, not the old decorative trunk diameter. Quantization
// prevents microscopic changes in wood stock from rebuilding native shapes.
// The broken snag retains only the straight lower bole. Branches, flared
// roots and bend remain visual approximations, not collision meshes.
export const BOLE_TOP=.65,TREE_TOP=1.66;
export function treeBoleGeometry(b,size,needle,life={}){
 const initial=life.initialC??BASE_C,stock=b??matureTreeBiomass(initial,size,needle),shape=treeCrownState(stock,size,needle,initial),round=v=>Math.round(v*1000)/1000;
 const visible=stock.stem>0&&shape.dbhM/(2*WORLD.lengthMeters)>=.0005,fullHeight=round(shape.heightM/WORLD.lengthMeters),radius=visible?Math.max(.001,round(shape.dbhM/(2*WORLD.lengthMeters))):0,broken=life.snagBroken===true,height=visible?round(fullHeight*(broken?BOLE_TOP/TREE_TOP:1)):0;
 return {radius,height,fullHeight,scale:fullHeight/TREE_TOP,visible,broken,key:[radius,height].join(',')};
}
export function treeFineRootFraction(needle){return profileFor(needle).fineRootFraction;}

// Reference tissue C:N (not a species-specific tissue measurement).
export const treeNitrogenRequirement=b=>Math.max(0,b.leaf)/25+Math.max(0,b.root)/50+Math.max(0,b.stem)/200;

// Low vegetation denotes a localized patch/individual, not an entire 9 m2 cell.
// Representative projected radii follow the existing species-form geometry.
const LOW=Object.freeze({meadow:[.16,3],clover:[.18,3],marsh:[.13,4],dryland:[.12,1.8],woodland:[.19,2.5],shrub:[.19,3],needle:[.16,4],broadleaf:[.16,3.5]});
function lowProfile(spec,woody){
 const key=woody?(spec?.needle?"needle":spec?.shape==="shrub"?"shrub":"broadleaf"):(spec?.shape||"meadow"),r=LOW[key]||LOW.meadow,kind=woody?(spec?.needle?"needle":key==="shrub"?"shrub":"tree"):"herb";
 const nominalArea=Math.PI*(WORLD.lengthMeters*r[0])**2,leafFraction=woody?.22:.35,rootFraction=woody?.28:.35,reserveFraction=woody?.10:.10,stemFraction=1-leafFraction-rootFraction-reserveFraction,refTotal=woody?.012:nominalArea*r[1]/(OPTICS[kind].sla*WORLD.massKg*leafFraction);
 return {radius:r[0],lai:r[1],kind,nominalArea,leafFraction,rootFraction,reserveFraction,stemFraction,refTotal};
}
export function lowPlantState(b,spec,woody=false){
 const p=lowProfile(spec,woody),struct=Math.max(0,(b.stem||0)+(b.root||0)),scale=C((struct/Math.max(1e-12,p.refTotal*(p.rootFraction+p.stemFraction)))**(woody?1/3:1/2),.08,1.35),radius=p.radius*scale,area=Math.PI*(radius*WORLD.lengthMeters)**2,leafArea=Math.max(0,b.leaf||0)*WORLD.massKg*OPTICS[p.kind].sla,target=area*p.lai/(WORLD.massKg*OPTICS[p.kind].sla);
 return {...p,scale,radius,area,leafArea,actualLAI:leafArea/Math.max(1e-12,area),target,maturity:C(struct/Math.max(1e-12,p.refTotal*(p.rootFraction+p.stemFraction)))};
}
export function lowPlantBiomass(total,spec,woody=false,fruit=0){
 const p=lowProfile(spec,woody),rest=Math.max(0,total-fruit),root=rest*p.rootFraction,reserve=rest*p.reserveFraction,stem=rest*p.stemFraction,leaf=rest*p.leafFraction,base={root,reserve,stem,leaf,fruit};
 const accepted=Math.min(leaf,lowPlantState(base,spec,woody).target);return {...base,leaf:accepted,stem:stem+leaf-accepted};
}
export const lowPlantReference=(spec,woody=false)=>lowProfile(spec,woody).refTotal;
export const herbVegetativeN=b=>Math.max(0,b.leaf)/25+Math.max(0,b.root)/40+Math.max(0,b.stem)/50;
