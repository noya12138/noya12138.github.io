// SI material response for loose objects. Water associated with living/dry
// tissue (itemWE) is distinct from absorbed liquid and pore ice. The latter
// share the item's finite enthalpy and alter real mass, shape and contact.
const CP=4186,CI=2100,LF=333700,clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const ITEM_MATERIALS=Object.freeze({
 stone:Object.freeze({density:2700,absorb:.018,toughness:2.8,swelling:.012,restitution:.22,friction:.56,ratio:[1.05,.98,.97],thermal:800}),
 seed:Object.freeze({density:700,absorb:.18,toughness:.10,swelling:.09,restitution:.10,friction:.48,ratio:[1.15,.80,1.08],thermal:1500}),
 leaf:Object.freeze({density:350,absorb:.65,toughness:.025,swelling:.22,restitution:.10,friction:.48,ratio:[1.55,.16,1.10],thermal:1500}),
 flower:Object.freeze({density:500,absorb:.4,toughness:.06,swelling:.14,restitution:.12,friction:.48,ratio:[1.35,.55,1.15],thermal:1500}),
 fruit:Object.freeze({density:930,absorb:.24,toughness:.16,swelling:.11,restitution:.14,friction:.45,ratio:[1.03,1.05,.92],thermal:1500})
});
export const dryMaterialMass=s=>s.itemMass+s.itemC+s.itemWE+s.itemN+s.itemP;
export const itemMass=s=>dryMaterialMass(s)+s.itemLiquid+s.itemIce;
export function itemMatrixCapacity(o){const s=o.stores,p=ITEM_MATERIALS[o.kind];return Math.max(1e-9,s.itemMass*800+(s.itemC+s.itemN+s.itemP)*p.thermal+s.itemWE*CP);}
export function itemPhase(o){const s=o.stores,m=s.itemLiquid+s.itemIce,H=s.itemH,A=itemMatrixCapacity(o);if(H>=0)return {liquid:m,ice:0,T:H/(A+CP*m)};if(m>0&&H>=-LF*m)return {liquid:m+H/LF,ice:-H/LF,T:0};return {liquid:0,ice:m,T:(H+LF*m)/(A+CI*m)};}
export function materialCapacity(o){return dryMaterialMass(o.stores)*ITEM_MATERIALS[o.kind].absorb*(1+.65*o.material.damage);}
export function newMaterial(kind,T){
 const p=ITEM_MATERIALS[kind],carbon={stone:0,seed:.0018,leaf:.0028,flower:.0060,fruit:.011}[kind],s={itemMass:kind==="stone"?.028:0,itemC:carbon,itemWE:carbon*1.5,itemN:carbon/25,itemP:carbon/200,itemChemical:carbon*39e6,itemH:0,itemG:0,itemK:0,itemPx:0,itemPz:0,itemLiquid:0,itemIce:0,itemFracture:0},o={kind,stores:s,material:{damage:0,plastic:0,fatigue:0,impactCount:0,impactEnergy:0,abrasionKg:0,abrasionWork:0,freezeCycles:0,peakIce:0,wasFrozen:false}};
 s.itemH=itemMatrixCapacity(o)*T;updateMaterialShape(o);return o;
}
export function updateMaterialShape(o){const p=ITEM_MATERIALS[o.kind],s=o.stores,state=o.material,wet=clamp((s.itemLiquid+s.itemIce)/Math.max(1e-12,materialCapacity(o))),ice=(s.itemIce+s.itemLiquid)>0?s.itemIce/(s.itemIce+s.itemLiquid):0,
 volume=Math.max(1e-12,dryMaterialMass(s)/p.density)*(1+p.swelling*wet+.09*wet*ice+.04*state.damage),r=(volume*3/(4*Math.PI))**(1/3),a=[p.ratio[0]*(1+.28*state.plastic),p.ratio[1]*(1-.58*state.plastic),p.ratio[2]*(1+.18*state.plastic)],norm=Math.cbrt(a[0]*a[1]*a[2]);
 o.axes=a.map(v=>r*v/norm);o.radius=o.axes[1];o.density=itemMass(s)/volume;o.roughness=clamp(.90-.40*wet-.10*ice+.10*state.damage,.25,1);
 o.restitution=clamp(p.restitution*(1-.50*state.damage-.35*wet-.20*state.plastic+.06*ice),.035,.4);o.friction=clamp(p.friction*(1+.30*state.damage)*(1-.50*ice)*(1-.14*wet),.20,.95);return o;
}
export function phaseFatigue(o,dt){const s=o.stores,p=ITEM_MATERIALS[o.kind],m=o.material,wet=clamp((s.itemLiquid+s.itemIce)/Math.max(1e-12,materialCapacity(o))),ice=clamp(s.itemIce/Math.max(1e-12,materialCapacity(o)));
 if(ice>.20){m.wasFrozen=true;m.peakIce=Math.max(ice,m.peakIce);}if(m.wasFrozen&&ice<.025){m.wasFrozen=false;m.freezeCycles++;m.damage=clamp(m.damage+(o.kind==="stone"?.012:.032)*m.peakIce);m.peakIce=0;}
 m.fatigue+=dt/86400*(.0003+.006*wet+.009*ice);m.damage=clamp(m.damage+dt/86400*(o.kind==="stone"?.00002:.0018)*wet*(1+ice));updateMaterialShape(o);
}
export function impactResponse(o,energy,contacts,frictionWork){const p=ITEM_MATERIALS[o.kind],m=o.material,fracture=Math.min(energy*.10*(1-.5*m.damage),p.toughness*.14);if(energy>0&&contacts>0){m.impactCount+=contacts;m.impactEnergy+=energy;m.damage=clamp(m.damage+fracture/p.toughness*.12);m.plastic=clamp(m.plastic+fracture/p.toughness*(o.kind==="stone"?.06:.32),0,.4);}m.abrasionWork+=frictionWork;return fracture;}
export function wearFraction(o,work){if(!(work>0))return 0;const p=ITEM_MATERIALS[o.kind],m=o.material,wet=clamp((o.stores.itemLiquid+o.stores.itemIce)/Math.max(1e-12,materialCapacity(o)));return Math.min(.012,work*(1+m.damage+wet)/(o.kind==="stone"?p.toughness*4000:p.toughness*90));}
// Actual vertical separation to a plane supporting an axis-aligned ellipsoid.
export function contactOffset(o,n){const a=o.axes;return Math.hypot(a[0]*n[0],a[1]*n[1],a[2]*n[2])/Math.max(.001,n[1]);}
// Exact submerged volume fraction of a horizontal ellipsoid section.
export function buoyantDraft(o){const r=o.axes[1],fraction=clamp(o.density/1000);let l=0,h=2*r;for(let i=0;i<32;i++){const d=(l+h)*.5,v=d*d*(3*r-d)/(4*r*r*r);if(v<fraction)l=d;else h=d;}return (l+h)*.5;}
