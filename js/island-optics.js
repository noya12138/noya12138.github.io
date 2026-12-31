import {utcDate} from "./island-date.js?v=0.1.11.2";
// Reduced-order rendering optics, read-only with respect to the world.
// Coefficients are visual equivalents, not a spectral radiative-transfer solver.
import {ENV,saturationDensity,solarIrradiance} from "./island-environment.js?v=0.1.11.2";
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),R=Math.PI/180;
export const WATER_IOR=1.333;
export function fresnelSchlick(cosine,ior=WATER_IOR){const f=((ior-1)/(ior+1))**2;return f+(1-f)*(1-C(cosine))**5;}
export function waterOptics({turbidity=0,algae=0,doc=0,volume=.5,wind=0,ice=0}={}){
 const murk=C(turbidity),green=C(algae*65),organic=C(Math.max(0,doc)/Math.max(.01,volume)*32),frozen=C(ice);
 // Visible RGB effective extinction (m^-1): dissolved color preferentially
 // absorbs short wavelengths; algae absorbs blue/red, mineral silt scatters all.
 const extinction=[.60+2.1*murk+.45*green+.18*organic,.22+1.8*murk+.14*green+.35*organic,.11+1.65*murk+.58*green+1.25*organic];
 const scatter=[.045+.20*murk+.11*organic,.15+.18*green+.14*murk,.17+.10*murk-.075*green-.045*organic];
 return {extinction,scatter,roughness:C(.05+.26*wind+.42*frozen,.045,.64),waveAmplitude:(.012+.07*C(wind))*(1-frozen)**2,ice:frozen,murk,green,organic};
}
export function beerLambert(extinction,depth,cosine=1){return extinction.map(k=>Math.exp(-Math.max(0,k)*Math.max(0,depth)/Math.max(.15,C(cosine))));}
export function encodeBedHeight(h,min=-1.5,max=.8){const q=Math.round(C((h-min)/(max-min))*65535);return [q>>>8,q&255];}
export function decodeBedHeight(r,g,min=-1.5,max=.8){return min+(max-min)*(r*256+g)/65535;}
export function moonGeometry(calendar,phase,solar,latitude=42){
 const epoch=utcDate(2000,0,6,18,14),date=utcDate(calendar.year,calendar.month-1,calendar.day)+phase*86400000,age=((date-epoch)/86400000/29.530588853%1+1)%1,elong=age*2*Math.PI;
 const day=(date-utcDate(calendar.year,0,1))/86400000,lambda=(day-79)*2*Math.PI/365.2422+elong;
 const dec=Math.asin(C(Math.sin(23.44*R)*Math.sin(lambda)+.089*Math.sin((date-epoch)/86400000*2*Math.PI/27.212),-1,1));
 const hour=(phase-.5+(solar?.equationMinutes||0)/1440)*2*Math.PI-elong,lat=latitude*R;
 const y=Math.sin(lat)*Math.sin(dec)+Math.cos(lat)*Math.cos(dec)*Math.cos(hour),x=-Math.cos(dec)*Math.sin(hour),north=Math.cos(lat)*Math.sin(dec)-Math.sin(lat)*Math.cos(dec)*Math.cos(hour);
 return {age,illumination:(1-Math.cos(elong))/2,vector:[x,y,-north],elevation:Math.asin(C(y,-1,1))/R};
}
// A single exposure calibration maps physical irradiances to display units.
// Three.js applies surface incidence/visibility itself; feeding horizontal
// irradiance to DirectionalLight would incorrectly apply cos(zenith) twice.
const DISPLAY_IRRADIANCE=2.70/ENV.solarConstant;
export function lightingOptics({solar,daylight=1,night=0,twilight=0,cloud=0,humidity=.5,fog=0,moon}){
 const cos=C(solar?.vector?.[1]??solar?.cosZenith??0,-1,1),altitude=Math.asin(cos)/R,cover=C(cloud),beam=solarIrradiance(solar,{cloud:cover});
 const path=Number.isFinite(beam.airmass)?beam.airmass:38,ray=[.035,.085,.185],rgb=ray.map(k=>Math.exp(-k*path)),luminance=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
 const sunColor=rgb.map(x=>x/Math.max(1e-9,luminance)),direct=DISPLAY_IRRADIANCE*beam.directNormal;
 // A bounded twilight/airglow display term is not ledger solar radiation.
 // It lights the scene gently without ever generating a directional solar
 // beam below the geometric horizon. Diffuse sky is split with IBL instead
 // of adding a second full-strength daytime fill.
 const glow=.028+.09*Math.exp(-Math.abs(altitude)/5.5),skyEnergy=DISPLAY_IRRADIANCE*beam.diffuseHorizontal,
  diffuse=.78*skyEnergy+glow,moonHeight=Math.max(0,moon?.vector?.[1]||0),moonIntensity=.31*C(night)*(moon?.illumination||0)*Math.sqrt(moonHeight)*(1-.8*cover),
  sky=[.82+.12*cover+.10*twilight,.93+.03*cover-.08*twilight,1-.06*cover-.22*twilight];
 return {direct,sunColor,diffuse,sky,moonIntensity,environment:.045+.30*skyEnergy+.06*moonIntensity,exposure:1.08,
  fogDensity:.0018+C(fog)*.023+C(humidity)*.0015,cloudTransmission:beam.cloudTransmission,airmass:beam.airmass,directNormalWm2:beam.directNormal,diffuseHorizontalWm2:beam.diffuseHorizontal,horizontalWm2:beam.horizontal};
}
// Fit a directional orthographic shadow camera in its own light coordinates,
// to real island/caster points (with deformation padding). A fixed arbitrary
// camera box could crop long low-elevation shadows as the sun turns. All
// bounds are independent of observer camera/zoom and keep the map resolution.
export function directionalShadowFit(vector,points,{padding=.75,mapSize=2048,distance=28}={}){
 const len=Math.hypot(...vector);if(!(len>0)||!Array.isArray(points)||!points.length)throw Error("Invalid directional shadow geometry");
 const d=vector.map(v=>v/len),[sx,sy,sz]=d,h=Math.hypot(sx,sz),
  right=h>1e-9?[sz/h,0,-sx/h]:[1,0,0],up=[sy*right[2]-sz*right[1],sz*right[0]-sx*right[2],sx*right[1]-sy*right[0]],
  p=points.map(v=>Array.isArray(v)?v:[v.x,v.y,v.z]),mins=[Infinity,Infinity,Infinity],maxs=[-Infinity,-Infinity,-Infinity];
 for(const v of p)for(let j=0;j<3;j++){mins[j]=Math.min(mins[j],v[j]);maxs[j]=Math.max(maxs[j],v[j]);}
 const target=mins.map((v,j)=>(v+maxs[j])*.5),dot=(a,b)=>a.reduce((sum,v,j)=>sum+v*b[j],0),xs=[],ys=[],depths=[];
 for(const v of p){const q=v.map((n,j)=>n-target[j]);xs.push(dot(q,right));ys.push(dot(q,up));depths.push(dot(q,d));}
 const farAlong=Math.max(...depths),nearAlong=Math.min(...depths),lightDistance=Math.max(distance,farAlong+padding+1),
  left=Math.min(...xs)-padding,rightEdge=Math.max(...xs)+padding,bottom=Math.min(...ys)-padding,top=Math.max(...ys)+padding,
  near=Math.max(.05,lightDistance-farAlong-padding),far=lightDistance-nearAlong+padding,
  texel=Math.max(rightEdge-left,top-bottom)/mapSize;
 return {direction:d,target,position:target.map((v,j)=>v+d[j]*lightDistance),rightAxis:right,upAxis:up,left,right:rightEdge,bottom,top,near,far,texel};
}
export function cloudOptics(cover,water,precip,coverage=1,night=0,solarElevation=45){
 const tau=.12+2.6*C(cover)+Math.min(3,Math.max(0,water)*130)+1.4*C(precip);
 const alpha=C(coverage)*(-Math.expm1(-tau))*.59,shade=C(.11*tau+.22*C(precip)),low=C((12-solarElevation)/20)*(.5+.5*(1-shade));
 return {tau,alpha,shade,low,night:C(night)};
}
export function wetSurface(moisture,water,snow){const wet=C((moisture-.26)/.6)*.65+C(water)*.35,ice=C(snow);return {wet,roughness:C(.93-.55*wet+.22*ice,.28,1),coat:C(wet*(1-ice)*.35)};}
export function windowDew(room,wall){if(!room)return 0;const humidity=C(room.humidity),dewRatio=saturationDensity(room.temp)*humidity/Math.max(.000001,saturationDensity(Math.min(room.temp,wall)));return C((dewRatio-1)*1.4);}
