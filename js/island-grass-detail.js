// Multi-blade grass crowns: deterministic visual morphology, not new biomass.
// A leaf is a curved, folded ribbon with a single tapered tip. Grass blades
// grow from a cluster of basal tillers and remain individual under wind.
import * as THREE from "../vendor/three/three.module.js";
import {seededRandom} from "./island-detail.js?v=0.1.11.2";

const TAU=2*Math.PI;
// User-selected half density: retain the first 128 seeded leaves with full geometry.
export const GRASS_BLADES_PER_TUFT=2**7;
const BASE_TUFT_BLADES=24;
const FORMS=[
 {length:[.055,.19],width:[.0020,.0048],lean:[.025,.085],fold:.40}, // fine upright blades
 {length:[.058,.22],width:[.0030,.0060],lean:[.04,.115],fold:.26}, // meadow
 {length:[.045,.17],width:[.0024,.0054],lean:[.06,.12],fold:.34},  // spreading leaves
];
const between=(r,[a,b])=>a+(b-a)*r();

export function grassTuftDetailed(seed=27,form=0,n=GRASS_BLADES_PER_TUFT){
 if(!Number.isSafeInteger(n)||n<1)throw new RangeError('Invalid grass blade count');
 const r=seededRandom(seed),p=[],uv=[],rgb=[],idx=[],bladeRanges=[],rows=7;
 const f=FORMS[((form%3)+3)%3];
 for(let b=0;b<n;b++){
  // Preserve the original ratio of basal inner and spreading outer leaves.
  // Continue the seeded sequence rather than duplicating any leaf geometry.
  const inner=b%BASE_TUFT_BLADES<7,angle=b*2.399963229728653+r()*.48,radial=Math.sqrt(r())*(inner?.024:.043);
  const ox=Math.cos(angle)*radial,oz=Math.sin(angle)*radial;
  const h=between(r,f.length)*(inner?1.12:1),w0=between(r,f.width)*(inner?.83:1);
  const lean=between(r,f.lean)*(inner?.60:1),twist=(r()-.5)*.95,sweep=(r()-.5)*.52;
  const tone=.78+r()*.22,base=p.length/3,phase=r()*TAU;
  // Rows share vertices for a continuous normal field; each has a central
  // keel and separate edges, with increasing torsion and decreasing width.
  for(let j=0;j<rows;j++){
   const t=j/rows,az=angle+sweep*t,dx=Math.cos(az),dz=Math.sin(az);
   const travel=lean*t*t,drop=(lean>h*.6?.24:.10)*h*t*t*t;
   const cx=ox+dx*travel,cy=h*t-drop,cz=oz+dz*travel;
   const width=w0*Math.pow(1-t,.85)*(.68+.32*Math.sin(Math.PI*t));
   const roll=twist*t+.15*Math.sin(phase+3*t)*t;
   const sideX=-dz*Math.cos(roll),sideZ=dx*Math.cos(roll),sideY=Math.sin(roll);
   const basal=.76+.24*Math.min(1,t/.42);
   for(let k=-1;k<=1;k++){
    const keel=k===0?width*f.fold:0;
    p.push(cx+k*width*sideX+dx*keel,cy+k*width*sideY,cz+k*width*sideZ+dz*keel);
    uv.push((k+1)*.5,t);
    const shade=tone*basal*(k===0?1:.93);
    rgb.push(shade,Math.min(1,shade*(1.015-.025*t)),shade*(.92+.08*t));
   }
  }
  const tip=p.length/3,az=angle+sweep,dx=Math.cos(az),dz=Math.sin(az);
  p.push(ox+dx*lean,h-(lean>h*.6?.24:.10)*h,oz+dz*lean);
  uv.push(.5,1);rgb.push(tone*.92,tone*.92,tone*.91);
  for(let j=0;j<rows-1;j++)for(let k=0;k<2;k++){
   const a=base+j*3+k,b=a+1,c=a+3,d=c+1;
   idx.push(a,c,b,b,c,d);
  }
  const a=base+(rows-1)*3;idx.push(a,tip,a+1,a+1,tip,a+2);
  bladeRanges.push({start:base,count:tip-base+1});
 }
 const g=new THREE.BufferGeometry();
 g.setAttribute("position",new THREE.Float32BufferAttribute(p,3));
 g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
 g.setAttribute("color",new THREE.Float32BufferAttribute(rgb,3));
 g.setIndex(idx);g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
 g.userData.bladeRanges=bladeRanges;
 return g;
}
