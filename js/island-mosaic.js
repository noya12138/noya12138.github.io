import {faunaHabitat,faunaResourceFit} from "./island-stress.js?v=layout-33";
import {ACTIVE_LAYOUT,COMPACT_OUTLINE,polygonContains} from "./island-layout.js?v=layout-33";
import {PN} from "./island-chemistry.js?v=layout-33";
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const gauss=(p,x,z,rx,rz)=>Math.exp(-(((p[0]-x)/rx)**2+((p[1]-z)/rz)**2));
export const OLD_EXPANDED=COMPACT_OUTLINE.map(([x,z])=>[x*1.30,z*1.34]);
export const MOSAIC_TREES=Object.freeze([
 [-10.8,-4.4,1.40,"conifer"],[-11.1,-1.3,1.28,"broadleaf"],[10.7,-4.0,1.38,"conifer"],[11.0,-.8,1.30,"broadleaf"],
 [-9.8,5.25,1.35,"riparian"],[8.7,6.05,1.34,"riparian"],[-4.5,-6.8,1.28,"broadleaf"],[5.3,-6.6,1.26,"xeric"]
]);
export const MOSAIC_HERBS=Object.freeze([
 [-10.6,3.9,"sedge","marsh"],[-8.5,5.45,"sedge","marsh"],[10.0,3.9,"sedge","marsh"],[9.7,5.65,"sedge","marsh"],
 [-9.7,-2.9,"shadeforb","woodland"],[-11.0,.25,"shadeforb","woodland"],[10.2,-2.6,"shadeforb","woodland"],[12.0,.3,"shadeforb","woodland"],
 [-3.0,-6.7,"steppe","dryland"],[3.2,-6.7,"steppe","dryland"],[-6.8,-6.5,"steppe","dryland"],[6.9,-5.3,"steppe","dryland"],
 [-5.0,6.2,"forb","meadow"],[-2.3,6.35,"clover","clover"],[2.5,6.4,"forb","meadow"],[5.7,6.1,"forb","meadow"]
]);
export const MOSAIC_SHRUBS=Object.freeze([[-11.6,1.8,"xeric"],[11.5,2.1,"xeric"],[-6.9,5.9,"riparian"],[7.3,5.8,"riparian"],[-1.2,-6.6,"shrub"],[1.2,-6.5,"shrub"]]);
export const MOSAIC_CONTROL=typeof window==="undefined"&&typeof process!=="undefined"&&process.env.ISLAND_MOSAIC_CONTROL==="1";
export function mosaicProfile(p){
 const wet=Math.max(gauss(p,-10.2,4.4,2.0,1.7),gauss(p,10.0,4.8,2.1,1.5)),swale=Math.exp(-(((p[1]-5.75-.30*Math.cos(p[0]*.3))/.60)**2))*C((Math.abs(p[0])-3.2)/3),ridge=Math.max(gauss(p,-4.9,-6.55,3.5,1.4),gauss(p,5.4,-6.45,4.0,1.5)),wood=Math.max(gauss(p,-10.8,-2.50,1.9,2.65),gauss(p,10.7,-2.3,2.0,2.7));
 const hydrology=C(Math.max(wet,swale*.85));return {wet:hydrology,ridge,wood,height:.38*ridge-.26*wet-.135*swale+.06*wood,moistureDelta:.30*hydrology-.15*ridge+.08*wood};
}
export function mosaicExtra(p){return ACTIVE_LAYOUT.mosaic&&!polygonContains(OLD_EXPANDED,p);}
export function mosaicTreeKind(kind){return MOSAIC_CONTROL?(kind==="conifer"?"conifer":"broadleaf"):kind;}
export function mosaicHerbKind(spec,control){return MOSAIC_CONTROL?control:spec;}
export function mosaicWoodKind(spec){return MOSAIC_CONTROL?"shrub":spec;}
// A synchronous, local dispersal step on the same grid. Donor fractions are
// small, finite, and applied once; no seeds, C/N/P, or animals are created.
export function disperseMosaic(cells,eligible,stats){
 const plans=[];for(const c of cells){if(c.pondCell||!eligible(c))continue;const neighbors=c.neighbors.filter(n=>!n.pondCell&&eligible(n));if(!neighbors.length)continue;
 const weights=neighbors.map(n=>.12+Math.max(0,(n.p[0]-c.p[0])*(c.windX||0)+(n.p[1]-c.p[1])*(c.windZ||0))+.45*C((n.plantAvailableWater||0)-(c.plantAvailableWater||0),0,1)),sum=weights.reduce((a,b)=>a+b,0);
 for(const [key,pKey,rate] of [["herbSeedBank","pSeed",.055],["woodSeedBank","pWoodSeed",.023]]){const source=c[key];if(!source)continue;for(let i=0;i<source.length;i++)for(const j of [0,2]){const b=source[i],m=b[j]*rate,n=b[j+1]*rate;if(!(m>0&&n>0))continue;b[j]-=m;b[j+1]-=n;const p=Math.min(c[pKey],n*PN);c[pKey]-=p;for(let k=0;k<neighbors.length;k++){const f=weights[k]/sum;plans.push({dst:neighbors[k],key,pKey,i,j,m:m*f,n:n*f,p:p*f});}stats.seedMovedC+=m;}}
 // Soil animals disperse toward locally suitable moist, aerated land only.
 for(const [ck,nk,pk] of [["detritivoreC","detritivoreN","pDetritivore"],["arthropodC","arthropodN","pArthropod"],["shoreC","shoreN","pShore"]]){const suitability=n=>faunaHabitat(n,ck)*(.25+.75*faunaResourceFit(n,ck)),home=suitability(c),wet=neighbors.map(n=>Math.max(0,suitability(n)-home*.65)),w=wet.reduce((a,b)=>a+b,0),m=c[ck]*(.035+.065*(1-home))*C(w/Math.max(1,neighbors.length));if(!(m>0&&w>0))continue;const f=m/c[ck],n=c[nk]*f,p=c[pk]*f;c[ck]-=m;c[nk]-=n;c[pk]-=p;for(let k=0;k<neighbors.length;k++)plans.push({dst:neighbors[k],ck,nk,pk,m:m*wet[k]/w,n:n*wet[k]/w,p:p*wet[k]/w});stats.faunaMovedC+=m;}
 }for(const t of plans){if(t.key){const b=t.dst[t.key][t.i];b[t.j]+=t.m;b[t.j+1]+=t.n;t.dst[t.pKey]+=t.p;}else{t.dst[t.ck]+=t.m;t.dst[t.nk]+=t.n;t.dst[t.pk]+=t.p;}}
}
export const initMosaicStats=()=>({seedMovedC:0,faunaMovedC:0});
export const validMosaicStats=s=>s&&Object.keys(initMosaicStats()).every(k=>Number.isFinite(s[k])&&s[k]>=0);
