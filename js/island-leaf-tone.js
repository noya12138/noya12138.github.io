/* Linear RGB from the very same palette used by the canopy. The fourth
 * coordinate is the conifer needle fraction; this is appearance metadata,
 * not an additional carbon/nitrogen reserve. */
const C=x=>Math.max(0,Math.min(1,x));
const lin=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
const rgb=h=>{const n=typeof h==="number"?h:parseInt(h.replace("#",""),16);return [lin((n>>16&255)/255),lin((n>>8&255)/255),lin((n&255)/255)];};
const blend=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*C(t));
export const validLeafTone=t=>Array.isArray(t)&&t.length===4&&t.every(x=>Number.isFinite(x)&&x>=0&&x<=1);
export function canopyLeafTone(tree,p,vital=1,rain=0){
 let color=rgb(tree===0?0x3d7046:p.leaf);
 // Remaining winter deciduous leaves are marcescent/dry, not evergreen.
 if(tree!==0)color=blend(color,rgb(0x91623c),p.winter||0);
 color=blend(color,rgb(0x9c8253),(1-vital)*.62);
 color=blend(color,rgb(0x355b3d),rain*.14);
 return [...color,tree===0?1:0];
}
export function legacyLeafTone(tree){return [...rgb(tree===0?0x856d40:0xc69847),tree===0?1:0];}
export function mixLeafTone(a,ma,b,mb){
 if(!(ma>0))return b.slice();if(!(mb>0))return a.slice();
 return a.map((v,i)=>C((v*ma+b[i]*mb)/(ma+mb)));
}
export function airLeafTone(p){return validLeafTone(p.tone)?p.tone:legacyLeafTone(p.tree);}
export function groundLeafTone(c,aged){
 if(aged)return [...rgb(0x70533a),validLeafTone(c.agedLeafTone)?c.agedLeafTone[3]:0];
 return validLeafTone(c.freshLeafTone)?c.freshLeafTone:legacyLeafTone(1);
}
export function litterDisplayTone(tone,variation,wet=0,aged=false){
 const f=(.83+.22*C(variation))*(1-.19*C(wet));
 const c=aged?blend(tone.slice(0,3),rgb(0x604a35),.30+C(variation)*.25):tone.slice(0,3);
 return c.map(v=>C(v*f));
}
