// Lumped, accelerated material and small-strain building response.
// This is not a calibrated constitutive law, deformable-body solver or FEA.
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),Q=(v,step)=>Math.round(v/step)*step;
export const MATERIALS=Object.freeze({
 seed:{mass:.026,absorb:.18,rate:2.4,thermal:.65,toughness:.10,swelling:.09,organic:true},
 leaf:{mass:.006,absorb:.65,rate:3.5,thermal:1.4,toughness:.025,swelling:.22,organic:true},
 flower:{mass:.018,absorb:.40,rate:2.8,thermal:1,toughness:.06,swelling:.14,organic:true},
 fruit:{mass:.043,absorb:.24,rate:1.7,thermal:.55,toughness:.16,swelling:.11,organic:true},
 stone:{mass:.24,absorb:.018,rate:.65,thermal:.40,toughness:2.8,swelling:.012,organic:false}
});
export function makeMaterial(kind,temp=13,carbon=0){return {kind,temp,refCarbon:Math.max(0,carbon),frozenWater:0,wasFrozen:false,freezeCycles:0,damage:0,plastic:0,fatigue:0,impactCount:0,impactEnergy:0,abraded:0};}
export function checkMaterial(m,kind,bound){
 return m&&m.kind===kind&&MATERIALS[kind]&&["temp","refCarbon","frozenWater","freezeCycles","damage","plastic","fatigue","impactCount","impactEnergy","abraded"].every(k=>Number.isFinite(m[k]))&&m.refCarbon>=0&&m.frozenWater>=0&&m.frozenWater<=bound+1e-10&&m.damage>=0&&m.damage<=1&&m.plastic>=0&&m.plastic<=.4&&m.freezeCycles>=0&&m.fatigue>=0&&m.impactCount>=0&&m.impactEnergy>=0&&m.abraded>=0&&typeof m.wasFrozen==="boolean";
}
export function materialCapacity(kind,state){const p=MATERIALS[kind];return p?p.mass*p.absorb*(1+.65*(state?.damage||0))/1000:0;}
export function advanceMaterial(m,dt,{air,ground,waterTemp,submerged,boundWater,grounded,speed,moisture,wind}){
 const p=MATERIALS[m.kind],target=submerged>.1?waterTemp:grounded?.65*ground+.35*air:air;
 m.temp+=(target-m.temp)*(1-Math.exp(-dt*p.thermal*(1+.70*submerged+.35*wind)));
 m.frozenWater=C(m.frozenWater,0,boundWater);
 const heatCapacity=Math.max(10,p.mass*1500+1000*boundWater*4186),freeze=Math.min(boundWater-m.frozenWater,dt*boundWater*.17*Math.max(0,-m.temp),Math.max(0,-m.temp)*heatCapacity/334e6),thaw=Math.min(m.frozenWater,dt*boundWater*.20*Math.max(0,m.temp),Math.max(0,m.temp)*heatCapacity/334e6);
 m.frozenWater+=freeze-thaw;
 // Latent heat buffers the small object's temperature, rather than silently
 // treating absorbed ice as extra water. The surroundings are a heat reservoir.
 m.temp=C(m.temp+(freeze-thaw)*334e6/heatCapacity,-45,65);
 const wet=C(boundWater/Math.max(1e-12,materialCapacity(m.kind,m))),ice=boundWater>1e-12?m.frozenWater/boundWater:0;
 if(ice>.45)m.wasFrozen=true;
 if(m.wasFrozen&&ice<.06){m.wasFrozen=false;m.freezeCycles++;m.damage=C(m.damage+(p.organic?.010:.007)*wet);}
 const abrasion=grounded?dt*Math.min(2,speed)*(.001+.003*moisture):0;m.abraded+=abrasion;
 m.fatigue+=dt*(.00006+wet*.00050+ice*wet*.00085)+abrasion*.40;
 m.damage=C(m.damage+dt*(p.organic?.00045:.00012)*wet*(.35+moisture)+abrasion*(p.organic?.055:.025));
}
export function impactMaterial(m,energy,impulse=0){
 if(!m||!(energy>0))return 0;const p=MATERIALS[m.kind],ratio=energy/p.toughness,increment=C(Math.max(0,ratio-.008)*.085,0,.18);
 m.impactCount++;m.impactEnergy+=energy;m.damage=C(m.damage+increment);m.fatigue+=increment*.30;
 m.plastic=C(m.plastic+increment*(p.organic?.65:.09),0,.4);return increment;
}
export function materialResponse(o){
 const m=o.material,p=MATERIALS[o.kind],wet=C(o.moisture||0),wear=C(o.wear||0),water=Math.max(0,o.boundWater||0);
 if(!m||!p)return {scale:[1,1,1],dryFraction:o.kind==="stone"?1-.55*wear:1,frictionFactor:1,restitutionFactor:1,ice:0};
 const ice=water>1e-12?C(m.frozenWater/water):0,actualWet=C(water/Math.max(1e-12,materialCapacity(o.kind,m)));
 const massFraction=p.organic?C(.20+.80*(m.refCarbon>1e-12?Math.max(0,o.carbon??m.refCarbon)/m.refCarbon:1),.2,1):1-.55*wear;
 const base=Math.cbrt(massFraction),swell=1+p.swelling*actualWet+.025*ice,plastic=m.plastic;
 const axis=[base*swell*(1+.12*plastic),base*swell*(1-plastic*.60),base*swell*(1+.10*plastic)].map(v=>C(Q(v,.02),.50,1.36));
 return {scale:axis,dryFraction:massFraction,frictionFactor:C((1+.35*m.damage)*(1-.55*ice),.32,1.35),restitutionFactor:C(1-.65*m.damage-.40*actualWet-.35*plastic+.08*ice,.10,1.08),ice};
}
export const WALL_CAP=.028;
export function initBuildingMaterial(){return {wallWater:0,wallIce:0,structure:{corners:[0,0,0,0],settlement:0,tiltX:0,tiltZ:0,strain:0,crack:0,corrosion:0,cycles:0,wasFrozen:false,peakIce:0,mortarLoss:0,impactEnergy:0,impactCount:0}};}
export function checkBuilding(b){const s=b?.structure;return !!s&&Number.isFinite(b.wallWater)&&b.wallWater>=0&&b.wallWater<=WALL_CAP+1e-8&&Number.isFinite(b.wallIce)&&b.wallIce>=0&&b.wallIce<=b.wallWater+1e-8&&Array.isArray(s.corners)&&s.corners.length===4&&s.corners.every(x=>Number.isFinite(x)&&x>=0&&x<=.09)&&["settlement","tiltX","tiltZ","strain","crack","corrosion","cycles","peakIce","mortarLoss","impactEnergy","impactCount"].every(k=>Number.isFinite(s[k]))&&s.crack>=0&&s.crack<=1&&s.corrosion>=0&&s.corrosion<=1&&typeof s.wasFrozen==="boolean";}
export function buildingImpact(b,energy){const s=b?.structure;if(!s||!(energy>0))return;s.impactCount++;s.impactEnergy+=energy;s.crack=C(s.crack+C(energy*.002,0,.025));}
export function advanceStructure(b,dt,{corners,width,depth,wind,roofSnow,occupants=0,windExposure=null}){
 const s=b.structure,sat=C(b.wallWater/WALL_CAP),ice=C(b.wallIce/WALL_CAP);
 if(ice>.025){s.wasFrozen=true;s.peakIce=Math.max(s.peakIce,ice);}
 if(s.wasFrozen&&ice<.004){s.wasFrozen=false;s.cycles++;s.crack=C(s.crack+.045*s.peakIce);s.peakIce=0;}
 for(let i=0;i<4;i++){const c=corners[i],wet=C((c.moisture-.58)/.42),soft=wet*(1-.55*c.compaction),load=.00025+.0020*soft+.0005*Math.min(1,roofSnow/.06)+.000018*occupants;s.corners[i]=C(s.corners[i]+dt*load*(1-s.corners[i]/.09),0,.09);}
 const [a,c,d,e]=s.corners,left=(a+d)/2,right=(c+e)/2,back=(a+c)/2,front=(d+e)/2;
 s.settlement=(a+c+d+e)/4;s.tiltZ=C((left-right)/width,-.045,.045);s.tiltX=C((front-back)/depth,-.045,.045);
 const differential=Math.max(...s.corners)-Math.min(...s.corners),thermal=Math.abs(b.wallTemp-b.interiorTemp)*.00022,moistureStrain=sat*.0018,load=roofSnow*.008+(windExposure?windExposure.pressure*1e-7:wind*wind*.0003)+.000012*occupants;
 s.strain=differential/Math.max(.75,width)*.45+thermal+moistureStrain+load;
 s.crack=C(s.crack+dt*(.0018*Math.max(0,s.strain-.002)*35+.00035*sat+.00040*ice));
 s.corrosion=C(s.corrosion+dt*(.00055*sat+.00016*b.wet)*C((b.wallTemp+8)/26,.05,1.5)*(1-ice*.75));
 const before=s.mortarLoss,rate=dt*(.000002*sat+.000020*s.crack*sat+.000003*wind*s.crack+.0000008*(windExposure?.abrasion||0)*(1+2*s.crack));s.mortarLoss=C(before+rate,0,.012);
 return s.mortarLoss-before;
}
// Shared quantized transform about the foundation center, used by both
// WebGL and fixed Rapier colliders. Small tilts are deliberately bounded.
export function buildingTransform(b,cx,cz){
 const s=b?.structure,settle=Q(s?.settlement||0,.001),x=Q(s?.tiltX||0,.0005),z=Q(s?.tiltZ||0,.0005),sx=Math.sin(x/2),cxr=Math.cos(x/2),sz=Math.sin(z/2),czr=Math.cos(z/2),q=[sx*czr,sx*sz,cxr*sz,cxr*czr];
 const p=rotatePoint([cx,0,cz],q),offset=[cx-p[0],-settle-p[1],cz-p[2]];
 return {q,offset,key:[settle,x,z].map(v=>v.toFixed(4)).join(",")};
}
export function rotatePoint([x,y,z],[a,b,c,d]){const tx=2*(b*z-c*y),ty=2*(c*x-a*z),tz=2*(a*y-b*x);return [x+d*tx+b*tz-c*ty,y+d*ty+c*tx-a*tz,z+d*tz+a*ty-b*tx];}
export function transformPoint(p,t){return rotatePoint(p,t.q).map((v,i)=>v+t.offset[i]);}
