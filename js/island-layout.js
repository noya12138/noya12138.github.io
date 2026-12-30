// One physical layout contract for navigation, field, render, physics and saves.
// Expanded is an opt-in independent new world, not an implicit migration.
const freezePoints=xs=>Object.freeze(xs.map(p=>Object.freeze(p)));
export const COMPACT_OUTLINE=freezePoints([[-6.65,-3.3],[-6.05,-4.03],[-2.6,-4.38],[2.9,-4.29],[6.0,-4.03],[6.75,-3.22],[6.85,.4],[6.35,2.8],[5.15,3.85],[1.9,4.1],[-2.1,4.0],[-5.45,3.65],[-6.55,2.55],[-6.85,-.55]].map(([x,z])=>[x*1.16,z*1.15]));
export function polygonContains(outline,p){let inside=false;for(let i=0,j=outline.length-1;i<outline.length;j=i++){const a=outline[i],b=outline[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;}return inside;}
export function createIslandLayout(id="compact"){
 if(!["compact","expanded","mosaic"].includes(id))throw Error("Unknown island layout");
 const mosaic=id==="mosaic",expanded=id!=="compact",sx=mosaic?1.72:expanded?1.30:1,sz=mosaic?1.79:expanded?1.34:1,areaScale=sx*sz,outline=expanded?freezePoints(COMPACT_OUTLINE.map(([x,z])=>[x*sx,z*sz])):COMPACT_OUTLINE;
 // The enlarged lattice extends by whole cells, retaining the same 3 m
 // centers and world scale rather than stretching the original geometry.
 const offset=mosaic?[10,7]:expanded?[4,3]:[0,0],fieldOrigin=mosaic?[-14.1,-9.3]:expanded?[-10.5,-6.9]:[-8.1,-5.1],fieldColumns=mosaic?48:expanded?36:28,fieldRows=mosaic?32:expanded?24:18;
 const fieldPoint=(i,j)=>[-8.1+(i-offset[0])*.60,-5.1+(j-offset[1])*.60];
 const textureBounds=Object.freeze({x:-8.5*sx,z:-5.1*sz,width:17*sx,depth:10.2*sz}),terrainBounds=Object.freeze({minX:-8.2*sx,maxX:8.2*sx,minZ:-5.1*sz,maxZ:5.1*sz});
 const navOrigin=Object.freeze([-8.5*sx,-5*sz]),navWidth=17*sx,navDepth=10*sz;
 let cellCount=0;for(let i=0;i<fieldColumns;i++)for(let j=0;j<fieldRows;j++)if(polygonContains(outline,fieldPoint(i,j)))cellCount++;
 return Object.freeze({id,expanded,mosaic,sx,sz,areaScale,outline,fieldOrigin:Object.freeze(fieldOrigin),fieldColumns,fieldRows,fieldPoint,offset:Object.freeze(offset),cellCount,textureBounds,terrainBounds,navOrigin,navWidth,navDepth});
}
const requested=typeof window!=="undefined"?new URLSearchParams(window.location.search).get("layout"):typeof process!=="undefined"?process.env.ISLAND_LAYOUT:null;
export const ACTIVE_LAYOUT=createIslandLayout(requested==="mosaic"?"mosaic":requested==="expanded"?"expanded":"compact");
