import {fieldFractionX,fieldFractionZ} from "./island-core.js?v=environment-1";
// Sample real routed surface storage and hydraulic head on the rendered
// terrain. Dry or inaccessible points do not create decorative puddles.
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const WATER_VISIBLE=.0025;
export function surfaceWaterSample(gridAt,x,z,height,eligible){
 if(!eligible([x,z]))return {depth:0,ice:0,alpha:0};
 const fi=fieldFractionX(x),fj=fieldFractionZ(z),i=Math.floor(fi),j=Math.floor(fj),dx=fi-i,dz=fj-j;
 let w=0,volumeDepth=0,head=0,ice=0;
 for(let a=0;a<2;a++)for(let b=0;b<2;b++){
   const c=gridAt(i+a,j+b);if(!c||c.pondCell||!eligible(c.p))continue;
   const f=(a?dx:1-dx)*(b?dz:1-dz),d=Math.max(0,c.surfaceV/.36),frozen=Math.max(0,c.iceV/.36);
   w+=f;volumeDepth+=f*(d+frozen);head+=f*(c.height+d+frozen);ice+=f*frozen;
 }
 if(w<1e-7||volumeDepth/w<WATER_VISIBLE*.45)return {depth:0,ice:0,alpha:0};
 volumeDepth/=w;head/=w;ice/=w;
 const depth=Math.min(volumeDepth*1.8,Math.max(0,head-height)),alpha=C((depth-WATER_VISIBLE*.45)/.012)*.76;
 return {depth,ice:C(ice/Math.max(.0001,volumeDepth)),alpha};
}
export function wetLandCells(cells,eligible){return cells.filter(c=>!c.pondCell&&eligible(c.p)&&c.surfaceV/.36>WATER_VISIBLE);}
