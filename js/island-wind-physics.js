// Shared local wind and reduced-order aeolian abrasion. WindX/Z are model
// velocities (converted to m/s for atmospheric shear); wind is the existing
// sheltered 0..1 intensity. Mineral particles are an open atmospheric
// forcing, not silently created or removed from soil. The material removed
// by abrasion must use the existing stone/mortar -> sediment transfers.
import {VELOCITY_TO_MS} from "./island-core.js?v=0.1.11.1";
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export function windVector(cell={},seconds=0,p=[0,0],fallbackWind=0){
 const has=Number.isFinite(cell.windX)&&Number.isFinite(cell.windZ),raw=has?Math.hypot(cell.windX,cell.windZ):0;
 const intensity=clamp(Number.isFinite(cell.wind)?cell.wind:fallbackWind);
 const shelter=clamp(cell.shelter||0),target=Number.isFinite(cell.wind)?Math.max(intensity*5.8,raw*(1-.65*shelter)*(raw>5.8?1:0)):raw*(1-.65*shelter);
 const direction=raw>1e-8?[cell.windX/raw,cell.windZ/raw]:[1,0];
 const speed=has?target:intensity*5.8;
 // A continuous coherent gust, not an independent random force per object.
 const phase=seconds*1.62-(direction[0]*p[0]+direction[1]*p[1])*.72;
 const gust=1+.13*Math.sin(phase)+.07*Math.sin(phase*.39+.8);
 return [direction[0]*speed*gust,direction[1]*speed*gust];
}
export function airDensity(temp=15,pressure=1013.25){
 return clamp(pressure*100/(287.05*(273.15+clamp(temp,-60,65))),.75,1.55);
}
export function windAbrasion(cell={},speedMS){
 const wet=clamp(cell.moisture||0),rain=clamp(cell.rain||0),snow=clamp(cell.snow||0),ice=clamp(cell.ice||0);
 const cover=clamp((cell.grassShoot||0)/.020),compaction=clamp(cell.compaction||0);
 const exposure=(1-cover*.90)*(1-compaction*.30)*(1-rain*.91)*(1-snow)*(1-ice);
 // A representative roughness/shear conversion and moisture-dependent
 // entrainment threshold. Cubic excess shear follows saltation scaling.
 const shear=.06*Math.max(0,speedMS),threshold=.27+.55*wet*wet;
 return clamp(exposure*Math.max(0,shear*(shear*shear-threshold*threshold))/.25,0,3);
}
export function windStoneWear(cell,material){
 const speed=Math.hypot(...windVector(cell))*VELOCITY_TO_MS;
 // Effective long-term wear rate, not a calibrated mineral-specific law.
 return .00004*windAbrasion(cell,speed)*(1+.8*clamp(material?.damage||0));
}
export function windWallExposure(cell,corners,width,depth){
 const [x,z]=windVector(cell),speed=Math.hypot(x,z);
 if(speed<1e-8)return {pressure:0,abrasion:0};
 const dx=x/speed,dz=z/speed;
 // Each side uses its upstream corners; x1/z1 and x2/z2 ordering is
 // shared with the foundation. Motion across a face scales normal loading.
 const faces=[{i:dx>=0?[0,2]:[1,3],normal:Math.abs(dx),area:depth},{i:dz>=0?[0,1]:[2,3],normal:Math.abs(dz),area:width}];
 let pressure=0,abrasion=0,area=0;
 for(const f of faces){
  const up=f.i.map(i=>corners[i]||cell);
  const windMS=up.reduce((sum,c)=>sum+Math.hypot(...windVector(c))*VELOCITY_TO_MS,0)/2;
  const rho=up.reduce((sum,c)=>sum+airDensity(c.airTemp??c.temp,c.pressure),0)/2;
  const impact=up.reduce((sum,c)=>sum+windAbrasion(c,windMS),0)/2;
  pressure+=.5*rho*windMS*windMS*f.normal*f.normal*f.area;
  abrasion+=impact*f.normal*f.area;area+=f.area;
 }
 return {pressure:pressure/Math.max(.01,area),abrasion:abrasion/Math.max(.01,area)};
}
