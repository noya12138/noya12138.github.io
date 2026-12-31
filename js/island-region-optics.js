// Observer optics for the sole SI regional island. All inputs are accepted
// render snapshots; this module never writes into the physical ledgers.
// Visible atmosphere is vertically compressed (0.075 m/m) to keep the island
// and its cloud columns in the same view. No numerical CFD is implied.
import * as THREE from "../vendor/three/three.module.js";
import {pathPose} from "./island-region-playback.js?v=0.0.3.0";
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),mix=(a,b,f)=>a+(b-a)*f,R=Math.PI/180;
const hash=(n,s=0)=>{let x=(Math.imul(n|0,0x9e3779b1)^s)>>>0;x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return ((x^(x>>>16))>>>0)/4294967295;};
export const WATER_IOR=1.333;
export const CLOUD_HEIGHT_COMPRESSION=.075;
export function fresnelSchlick(cosine,ior=WATER_IOR){const f=((ior-1)/(ior+1))**2;return f+(1-f)*(1-clamp(cosine))**5;}
export function beerLambert(extinction,depth,cosine=1){return extinction.map(k=>Math.exp(-Math.max(0,k)*Math.max(0,depth)/Math.max(.12,clamp(cosine))));}
// Liquid water path / effective radius optical-depth estimate. Ice radius is
// larger and causes less extinction per kilogram. This is a visible-band
// approximation, not a Mie scattering or radiative-transfer solver.
export function cloudOpticalDepth(kgM2,iceFraction=0){const m=Math.max(0,kgM2),f=clamp(iceFraction);return 3*m/(2*1000)*(1-f)/12e-6+3*m/(2*917)*f/35e-6;}
export function waterOptics({turbidity=0,algae=0,doc=0,wind=0,ice=0}={}){
 // Turbidity is the upstream optical proxy (0..1), not measured NTU;
 // algae and dissolved organic C are kg C/m³ from the actual water surface.
 const murk=clamp(turbidity),green=clamp(Math.max(0,algae)*32),organic=clamp(Math.max(0,doc)*40),frozen=clamp(ice),speed=Math.max(0,wind);
 return {extinction:[.49+2.1*murk+.45*green+.18*organic,.16+1.8*murk+.14*green+.35*organic,.095+1.65*murk+.58*green+1.25*organic],
 scatter:[.043+.18*murk+.10*organic,.145+.15*green+.135*murk,.17+.075*murk-.066*green-.04*organic],roughness:clamp(.047+speed*.015+.37*frozen,.045,.78),waveSlope:(.012+.009*Math.min(14,speed))*(1-frozen)**2};
}
export function lunarGeometry(cal,phase=cal?.phase??.5,solar,latitude=42){
 const epoch=Date.UTC(2000,0,6,18,14),date=Date.UTC(cal.year,cal.month-1,cal.day)+phase*86400000,age=((date-epoch)/86400000/29.530588853%1+1)%1,elong=age*2*Math.PI;
 const day=(date-Date.UTC(cal.year,0,1))/86400000,lambda=(day-79)*2*Math.PI/365.2422+elong,dec=Math.asin(clamp(Math.sin(23.44*R)*Math.sin(lambda)+.089*Math.sin((date-epoch)/86400000*2*Math.PI/27.212),-1,1)),hour=(phase-.5+(solar?.equationMinutes??0)/1440)*2*Math.PI-elong,lat=latitude*R;
 const y=Math.sin(lat)*Math.sin(dec)+Math.cos(lat)*Math.cos(dec)*Math.cos(hour),x=-Math.cos(dec)*Math.sin(hour),north=Math.cos(lat)*Math.sin(dec)-Math.sin(lat)*Math.cos(dec)*Math.cos(hour);return {age,illumination:(1-Math.cos(elong))/2,vector:[x,y,-north],altitudeDeg:Math.asin(clamp(y,-1,1))/R};
}
export function lightingOptics(weather,{transmission=1,humidity=weather.regionalRH??.5}={}){
 const solar=weather.solar??{},mu=clamp(solar.vector?.[1]??solar.cosZenith??0,-1,1),alt=solar.altitudeDeg??Math.asin(mu)/R,daylight=clamp((alt+7)/26),night=clamp((-alt-2)/13),twilight=clamp(1-Math.abs(alt-1)/12),boundaryCloud=clamp(weather.cloud??0);
 const airMass=1/Math.max(.055,mu+.065),rgb=[.035,.085,.185].map(b=>Math.exp(-(b+humidity*.04)*airMass)),peak=Math.max(.001,...rgb),boundaryTransmission=Math.exp(-2.2*boundaryCloud**2);
 // Boundary cloud affects forcing outside the simulated domain. The local
 // average measured cloud extinction attenuates that incoming light further.
 const direct=mu>0?2.9*Math.sqrt(mu)*(solar.distanceFactor??1)*boundaryTransmission*(.20+.80*clamp(transmission))*peak:0;
 const diffuse=.065+1.95*daylight*(.84+.16*boundaryCloud)*(1-.36*(1-clamp(transmission))),moon=weather.calendar?lunarGeometry(weather.calendar,({dawn:.25,day:.5,dusk:.75,night:0})[weather.setting?.time]??weather.calendar.phase,solar):{illumination:0,vector:[0,-1,0]},moonLight=.28*night*moon.illumination*Math.sqrt(Math.max(0,moon.vector[1]))*boundaryTransmission;
 return {direct,diffuse,moon,moonLight,sunColor:rgb.map(c=>clamp(c/peak,.07,1)),sky:[.78+.14*boundaryCloud+.13*twilight,.91+.045*boundaryCloud-.16*twilight,1-.06*boundaryCloud-.35*twilight],daylight,night,twilight,exposure:.8+.31*daylight,transmission:clamp(transmission),fog:clamp((humidity-.86)*6)*(weather.name==="fog"?1:clamp(1-(weather.windSpeed??3)/12))};
}
export function aggregateAtmosphericTiles(t,s,size=12){
 const map=new Map(),nx=Math.ceil(t.width/size),height=s.cloudBaseM;
 for(let i=0;i<t.count;i++){
  const q=t.cellGrid[i],r=Math.floor(q/t.width),c=q%t.width,key=Math.floor(c/size)+Math.floor(r/size)*nx;
  let a=map.get(key);if(!a){a={key,n:0,cloud:0,cloudIce:0,rain:0,snow:0,cx:0,cz:0,wx:0,wz:0,base:0,top:0,x:0,z:0,rainCells:[],snowCells:[]};map.set(key,a);}
  const x=c+.5-t.width/2,z=r+.5-t.height/2,m=Math.max(0,s.cloud[i]??0),rain=Math.max(0,s.precipLiquid[i]??0),snow=Math.max(0,s.precipIce[i]??0);
  a.n++;a.x+=x;a.z+=z;a.cloud+=m;a.cloudIce+=Math.max(0,s.cloudIce?.[i]??0);a.cx+=m*x;a.cz+=m*z;a.rain+=rain;a.snow+=snow;
  a.wx+=s.windX?.[i]??s.weather.windX??0;a.wz+=s.windZ?.[i]??s.weather.windZ??0;const b=(typeof height==="number"?height:height?.[i])??800; a.base+=b;a.top+=s.cloudTopM?.[i]??b+400;
  if(rain>1e-10)a.rainCells.push({x,z,amount:rain});if(snow>1e-10)a.snowCells.push({x,z,amount:snow});
 }
 for(const a of map.values()){
  a.x/=a.n;a.z/=a.n;a.cx=a.cloud>0?a.cx/a.cloud:a.x;a.cz=a.cloud>0?a.cz/a.cloud:a.z;a.base/=a.n;a.top/=a.n;a.wx/=a.n;a.wz/=a.n;
  a.tau=cloudOpticalDepth(a.cloud/a.n,a.cloud>0?a.cloudIce/a.cloud:0);
 }
 return map;
}
function interpTile(a,b,f){
 const x=b??a;if(!x)return null;
 const weighted=(k)=>mix(a?.[k]??x[k],b?.[k]??x[k],f),flux=k=>mix(a?.[k]??0,b?.[k]??0,f);
 const ca=a?.cloud??0,cb=b?.cloud??0,n=x.n,m=flux("cloud"),w0=ca*(1-f),w1=cb*f,cx=m>1e-12?((a?.cx??x.cx)*w0+(b?.cx??x.cx)*w1)/m:x.x,cz=m>1e-12?((a?.cz??x.cz)*w0+(b?.cz??x.cz)*w1)/m:x.z;
 return {...x,cloud:m,cx,cz,tau:flux("tau"),rain:flux("rain"),snow:flux("snow"),wx:weighted("wx"),wz:weighted("wz"),base:weighted("base"),top:weighted("top"),rainCells:(f>.5?b?.rainCells:a?.rainCells)?.length?(f>.5?b.rainCells:a.rainCells):(b?.rainCells?.length?b.rainCells:a?.rainCells??[]),snowCells:(f>.5?b?.snowCells:a?.snowCells)?.length?(f>.5?b.snowCells:a.snowCells):(b?.snowCells?.length?b.snowCells:a?.snowCells??[])};
}
// Split one measured column's optical opacity among its geometric puffs.
// Reusing the entire tile opacity per puff erroneously multiplies optical
// extinction and makes the view completely opaque during ordinary storms.
export function cloudPuffOpacity(tau,count=8){const total=clamp(-Math.expm1(-Math.max(0,tau))*.55,0,.70);return -Math.expm1(Math.log1p(-total)/Math.max(1,count));}
export function meanCloudTransmission(s){
 if(!s?.cloud?.length)return 1;let v=0;for(let i=0;i<s.cloud.length;i++){const m=s.cloud[i],ice=m>0?(s.cloudIce?.[i]??0)/m:0;v+=Math.exp(-cloudOpticalDepth(m,ice));}return v/s.cloud.length;
}
// Only actual precipitation cells are eligible endpoints; horizontal fall
// drift is schematic because a column model does not resolve droplet paths.
export function precipitationParticle(tile,isSnow,index,time,duration,terrainHeight,{tileSize=12}={}){
 const travel=Math.max(1,tile.base/(isSnow?1.3:7)),seed=tile.key*97+index*11+(isSnow?313:71),phase=time/travel+hash(seed,657),spawn=Math.floor(phase),u=phase-spawn,serial=(Math.imul(seed,31)^Math.imul(spawn,0x9e3779b1))|0;
 const cells=isSnow?tile.snowCells:tile.rainCells;if(!cells?.length)return null;const chosen=cells[Math.floor(hash(serial,25)*cells.length)%cells.length],landingX=chosen.x+(hash(serial,26)-.5)*.80,landingZ=chosen.z+(hash(serial,27)-.5)*.80;
 const visualHeight=Math.max(5,tile.base*CLOUD_HEIGHT_COMPRESSION),driftMax=tileSize*.23,wind=Math.hypot(tile.wx,tile.wz),shift=Math.min(driftMax,wind*travel*CLOUD_HEIGHT_COMPRESSION),dx=wind?tile.wx/wind*shift:0,dz=wind?tile.wz/wind*shift:0,sway=isSnow?Math.sin(u*13+hash(serial,88)*6.283)*Math.sin(Math.PI*u)*.18:0;
 const x=landingX-dx*(1-u)+sway,z=landingZ-dz*(1-u)-sway*.8,gy=terrainHeight(landingX,landingZ);
 return {x,y:gy+visualHeight*(1-u),z,landingX,landingZ,u,dx,dz,visualHeight,sourceKey:tile.key,duration};
}
// Only accepted body paths or a recorded solid trace crossing an actual
// liquid surface may seed contact ripples. Rings are an optical small-wave
// response; their resolved dynamics are not represented by the column ledger.
export function verifiedWaterDisturbances(t,s,sample,time){
 if(!sample||!sample.playing||!sample.seconds||!s?.water)return [];
 const result=[],tau=2,cellAt=(x,z)=>{const c=Math.floor(x+t.width/2),r=Math.floor(z+t.height/2);return c>=0&&c<t.width&&r>=0&&r<t.height?t.ids?.[r*t.width+c]??-1:-1;};
 const waterAt=(x,z)=>{const i=cellAt(x,z);if(i<0||s.water[i]<.008||s.ice[i]>.008&&(s.ice[i]/Math.max(.001,s.water[i]+s.ice[i]))>.9)return null;return (s.elevation??t.elevation)[i]+s.water[i]+s.ice[i];};
 const a0=new Map((sample.from?.agents??[]).map(a=>[a.id,a])),sampleStart=sample.from?.time??time-sample.f*sample.seconds;
 for(const a of sample.to?.agents??[]){
  const b=a0.get(a.id);if(!b||!a.alive||a.kind!=="duck"||(!b.swimming&&!a.swimming))continue;
  for(const age of [.12,.42,.75,1.08,1.42,1.75]){
   const born=time-age;if(born<sampleStart)continue;const f=clamp((born-sampleStart)/sample.seconds),p=pathPose(b,a,f,sample.seconds);
   if(!p?.walking||!p.swimming||waterAt(p.x,p.z)===null)continue;result.push([p.x,p.z,age,.064*Math.max(0,1-age/tau)]);
  }
 }
 for(const o of sample.to?.items??[]){
  if(o.held||!o.trace||o.trace.length<2)continue;
  for(let j=1;j<o.trace.length;j++){
   const u=o.trace[j-1],v=o.trace[j],h=waterAt(v[1],v[3]);if(h===null)continue;
   const y0=u[2]-o.radius,y1=v[2]-o.radius;if(y0<=h||y1>h||y0-y1<1e-6)continue;
   const p=clamp((y0-h)/(y0-y1)),born=sampleStart+mix(u[0],v[0],p),age=time-born;if(age<0||age>tau)continue;
   result.push([mix(u[1],v[1],p),mix(u[3],v[3],p),age,clamp((y0-y1)/Math.max(.001,v[0]-u[0])*.045,.025,.20)]);
  }
 }
 return result.sort((a,b)=>a[2]-b[2]).slice(0,12);
}

// Roof runoff is shown only at actual reported outlet transfers. A compact
// representative droplet schedule carries fractional visual sampling credit
// between accepted intervals; tiny positive flow cannot create a permanent
// hanging streak and no water is introduced to the world.
export function roofDrainSchedules(t,s,previousCredits=new Map()){
 const schedules=[],credits=new Map(),duration=Math.max(0,s.intervalSeconds??0),end=s.time??0,start=end-duration;
 if(duration<=0)return {schedules,credits};
 for(const q of s.buildingStates??[]){
  const b=t.buildings?.[q.id]??t.buildings?.find(b=>b.cell===q.cell);if(!b)continue;
  for(const flow of q.drainFlows??[]){
   const kg=Number(flow.kg);if(!(kg>1e-9)||flow.cell<0||flow.cell>=t.count)continue;
   const cell=t.cellGrid[flow.cell],lx=cell%t.width+.5-t.width/2,lz=Math.floor(cell/t.width)+.5-t.height/2;
   const dx=lx-b.x,dz=lz-b.z,hx=b.width*.5,hz=b.depth*.5,sideX=Math.abs(dx)/Math.max(.01,hx)>Math.abs(dz)/Math.max(.01,hz);
   // Rotated eave/gutter corresponding to the actual outside drainage cell.
   const ex=sideX?Math.sign(dx)*(hx+.10):clamp(dx,-hx+.04,hx-.04),ez=sideX?clamp(dz,-hz+.04,hz-.04):Math.sign(dz)*(hz+.18),p=new THREE.Vector3(ex,b.height+.08,ez).applyEuler(new THREE.Euler(q.tiltX??0,0,q.tiltZ??0,"XYZ"));
   const sy=(q.baseElevation??(s.elevation??t.elevation)[b.cell])+p.y,sx=b.x+p.x,sz=b.z+p.z,key=q.id+":"+flow.cell;
   const rate=Math.min(24,kg*750/duration),credit=previousCredits.get(key)??0,total=credit+rate*duration;
   credits.set(key,total-Math.floor(total+1e-10));if(rate<=0)continue;
   const waterY=(s.elevation??t.elevation)[flow.cell]+(s.water?.[flow.cell]??0)+(s.ice?.[flow.cell]??0),fall=Math.sqrt(2*Math.max(.001,sy-waterY)/9.81);
   schedules.push({key,start,end,credit,rate,sx,sy,sz,lx,lz,waterY,fall,kg});
  }
 }
 return {schedules,credits};
}
export function roofDrainParticles(schedule,time){
 const a=schedule;if(!a||time<a.start||time-a.end>a.fall)return [];
 const t=Math.min(time,a.end),credit=a.credit,lo=Math.max(1,Math.ceil(Math.max(0,time-a.fall-a.start)*a.rate+credit)),hi=Math.floor((t-a.start)*a.rate+credit+1e-10),drops=[];
 for(let n=lo;n<=hi&&drops.length<32;n++){
  const born=a.start+(n-credit)/a.rate,age=time-born;if(age<0||age>a.fall)continue;const f=clamp(age/a.fall),x=mix(a.sx,a.lx,f),z=mix(a.sz,a.lz,f),y=Math.max(a.waterY,a.sy-.5*9.81*age*age);
  drops.push({x,y,z,age,length:.035+.075*f});
 }
 return drops;
}

function texture(t,data){const tex=new THREE.DataTexture(data,t.width,t.height,THREE.RGBAFormat,THREE.FloatType);tex.magFilter=tex.minFilter=THREE.NearestFilter;tex.generateMipmaps=false;tex.needsUpdate=true;return tex;}
function cloudGeometry(){
 const g=new THREE.SphereGeometry(1,20,13),p=g.attributes.position;
 for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),d=1+.085*Math.sin(7*x+4*y-2*z)*Math.sin(5*z-3*x)+.043*Math.sin(11*y+7*z)*Math.cos(10*x+z);p.setXYZ(i,x*d,y*d,z*d);}g.computeVertexNormals();return g;
}
export function createRegionalOptics({renderer,scene,camera,terrain:t,ground,water,hemi,sun,center,surfaceAt}){
 const n=t.width*t.height,aqueousData=new Float32Array(n*4),auxData=new Float32Array(n*4),windData=new Float32Array(n*4),aqueous=texture(t,aqueousData),aux=texture(t,auxData),wind=texture(t,windData);
 const trans={value:1},U={regionalAqueous:{value:aqueous},regionalAux:{value:aux},regionalWind:{value:wind},regionalExtent:{value:new THREE.Vector2(t.width,t.height)},regionalDisplayTime:{value:0},regionalReflectValid:{value:0},regionalReflection:{value:null},regionalReflectMatrix:{value:new THREE.Matrix4()},regionalReflectLevel:{value:0},regionalMeanTransmission:trans,regionalImpacts:{value:Array.from({length:12},()=>new THREE.Vector4(0,0,-1,0))}};
 const moonLight=new THREE.DirectionalLight(0xb1c7ec,0);scene.add(moonLight,moonLight.target);const warmBg=new THREE.Color(0xe8e8dd),blueBg=new THREE.Color(0x263746),duskBg=new THREE.Color(0xc2a28b);
 if(!scene.fog)scene.fog=new THREE.Fog(warmBg,3000,4500);
 const tiles=Math.ceil(t.width/12)*Math.ceil(t.height/12),maxCloud=tiles*8,maxParticles=tiles*26,cloudG=cloudGeometry(),alphaAttr=new THREE.InstancedBufferAttribute(new Float32Array(maxCloud),1).setUsage(THREE.DynamicDrawUsage);cloudG.setAttribute("regionCloudAlpha",alphaAttr);
 const cloudM=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,transparent:true,depthWrite:false,metalness:0});cloudM.onBeforeCompile=shader=>{shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nattribute float regionCloudAlpha;varying float regionCloudOpacity;").replace("#include <begin_vertex>","#include <begin_vertex>\nregionCloudOpacity=regionCloudAlpha;");shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nvarying float regionCloudOpacity;").replace("#include <color_fragment>","#include <color_fragment>\ndiffuseColor.a*=regionCloudOpacity;");};cloudM.customProgramCacheKey=()=>"regional-lwp-cloud-1";
 const cloud=new THREE.InstancedMesh(cloudG,cloudM,maxCloud);cloud.instanceMatrix.setUsage(THREE.DynamicDrawUsage);cloud.frustumCulled=false;cloud.count=0;cloud.renderOrder=5;scene.add(cloud);
 const rainGeo=new THREE.BufferGeometry(),rainArr=new Float32Array(maxParticles*6);rainGeo.setAttribute("position",new THREE.BufferAttribute(rainArr,3).setUsage(THREE.DynamicDrawUsage));rainGeo.setDrawRange(0,0);const rain=new THREE.LineSegments(rainGeo,new THREE.LineBasicMaterial({color:0x9aafb8,transparent:true,opacity:.49,depthWrite:false}));rain.frustumCulled=false;rain.renderOrder=6;scene.add(rain);
 const snowGeo=new THREE.BufferGeometry(),snowArr=new Float32Array(maxParticles*3);snowGeo.setAttribute("position",new THREE.BufferAttribute(snowArr,3).setUsage(THREE.DynamicDrawUsage));snowGeo.setDrawRange(0,0);const snow=new THREE.Points(snowGeo,new THREE.PointsMaterial({color:0xf3f8fb,size:1.7,sizeAttenuation:false,transparent:true,opacity:.92,depthWrite:false}));snow.frustumCulled=false;snow.renderOrder=6;scene.add(snow);
 const roofGeo=new THREE.BufferGeometry(),roofCapacity=Math.max(1,(t.buildings?.length??0)*8*32),roofArr=new Float32Array(roofCapacity*6);roofGeo.setAttribute("position",new THREE.BufferAttribute(roofArr,3).setUsage(THREE.DynamicDrawUsage));roofGeo.setDrawRange(0,0);const roofDrops=new THREE.LineSegments(roofGeo,new THREE.LineBasicMaterial({color:0xa2bfca,transparent:true,opacity:.79,depthWrite:false}));roofDrops.frustumCulled=false;roofDrops.renderOrder=6;scene.add(roofDrops);
 const dummy=new THREE.Object3D(),col=new THREE.Color(),mirror=new THREE.OrthographicCamera(),rt=new THREE.WebGLRenderTarget(512,512,{minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:true,stencilBuffer:false});U.regionalReflection.value=rt.texture;
 const plane=new THREE.Plane(new THREE.Vector3(0,1,0),0),dir=new THREE.Vector3(),refTarget=new THREE.Vector3(),camPos=new THREE.Vector3(),camQ=new THREE.Quaternion(),viewFrustum=new THREE.Frustum(),viewProjection=new THREE.Matrix4();
 const history=new Map();let drainCredits=new Map(),currentDrains=[],previousDrains=[],lastDrainTime=null,latest=null,currentTiles=null,previousTiles=null,reflectLevel=null,reflectionAt=-Infinity,reflectionRevision=-1,lastFrameAt=-Infinity,lastAtmosphere=null,meanRH=.5,stats={cloudTiles:0,cloudPuffs:0,rainStreaks:0,snowflakes:0,cloudTau:0,roofDrops:0,reflection:false};
 // Ground's previous detailed shader is preserved; local wetness, ice and
 // actual cloud extinction modulate its optical response independently.
 const gmat=ground.material,gPrior=gmat.onBeforeCompile.bind(gmat),gKey=gmat.customProgramCacheKey?.bind(gmat);
 gmat.onBeforeCompile=shader=>{gPrior(shader);Object.assign(shader.uniforms,U);
  shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nvarying vec2 regionalFieldPoint;").replace("#include <begin_vertex>","#include <begin_vertex>\nregionalFieldPoint=(modelMatrix*vec4(transformed,1.0)).xz;");
  shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nvarying vec2 regionalFieldPoint;uniform sampler2D regionalAqueous,regionalAux;uniform vec2 regionalExtent;uniform float regionalMeanTransmission;\nvec4 regionalBilinear(sampler2D tex,vec2 uv){vec2 q=uv*regionalExtent-vec2(.5),i=floor(q),f=fract(q),a=(i+vec2(.5))/regionalExtent,b=(i+vec2(1.5))/regionalExtent;return mix(mix(texture2D(tex,a),texture2D(tex,vec2(b.x,a.y)),f.x),mix(texture2D(tex,vec2(a.x,b.y)),texture2D(tex,b),f.x),f.y);}").replace("#include <color_fragment>",`#include <color_fragment>
   vec2 regionalFieldUV=clamp(regionalFieldPoint/regionalExtent+vec2(.5),vec2(.0),vec2(.999999));
   vec4 regionalGroundWater=regionalBilinear(regionalAqueous,regionalFieldUV),regionalGroundOptical=regionalBilinear(regionalAux,regionalFieldUV);
   float regionalWet=clamp(regionalGroundOptical.z*.65+regionalGroundWater.r*22.,0.,1.);
   float regionalFrozen=clamp(regionalGroundWater.g*regionalGroundWater.r*22.,0.,1.);
   diffuseColor.rgb*=mix(1.,.68,regionalWet*(1.-regionalFrozen));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.71,.80,.83),regionalFrozen*.48);`).replace("#include <roughnessmap_fragment>","#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor-.42*regionalWet*(1.-regionalFrozen)+.09*regionalFrozen,.32,1.);").replace("#include <lights_fragment_end>","#include <lights_fragment_end>\nfloat regionalCloudShade=clamp(regionalGroundOptical.w/max(.24,regionalMeanTransmission),.19,1.24);reflectedLight.directDiffuse*=regionalCloudShade;reflectedLight.directSpecular*=regionalCloudShade;");
 };gmat.customProgramCacheKey=()=>((gKey?.()??"")+"|regional-soil-optics-1");gmat.needsUpdate=true;
 // Optical depth, ice attenuation, directional wave normals and local rain
 // impact rings use per-cell fields, not a single fixed pond tint.
 const wmat=water.material;wmat.ior=WATER_IOR;wmat.metalness=0;wmat.clearcoat=.18;wmat.clearcoatRoughness=.14;wmat.transparent=true;wmat.depthWrite=false;wmat.roughness=.14;water.renderOrder=3;
 wmat.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,U);
  shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nvarying vec3 regionalWaterPoint;").replace("#include <begin_vertex>","#include <begin_vertex>\nregionalWaterPoint=(modelMatrix*vec4(transformed,1.)).xyz;");
  shader.fragmentShader=shader.fragmentShader.replace("#include <common>",`#include <common>
   varying vec3 regionalWaterPoint;uniform sampler2D regionalAqueous,regionalAux,regionalWind,regionalReflection;
   uniform vec2 regionalExtent;uniform float regionalDisplayTime,regionalReflectValid,regionalReflectLevel;uniform mat4 regionalReflectMatrix;uniform vec4 regionalImpacts[12];
   vec4 regionalBilinear(sampler2D tex,vec2 uv){vec2 q=uv*regionalExtent-vec2(.5),i=floor(q),f=fract(q),a=(i+vec2(.5))/regionalExtent,b=(i+vec2(1.5))/regionalExtent;return mix(mix(texture2D(tex,a),texture2D(tex,vec2(b.x,a.y)),f.x),mix(texture2D(tex,vec2(a.x,b.y)),texture2D(tex,b),f.x),f.y);}
   float regionalHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float regionalNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(regionalHash(i),regionalHash(i+vec2(1,0)),f.x),mix(regionalHash(i+vec2(0,1)),regionalHash(i+1.),f.x),f.y);}`);
  shader.fragmentShader=shader.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
   vec2 regionalUV=clamp(regionalWaterPoint.xz/regionalExtent+vec2(.5),vec2(.0),vec2(.999999));
   vec4 aq=regionalBilinear(regionalAqueous,regionalUV),auxOpt=regionalBilinear(regionalAux,regionalUV),windOpt=texture2D(regionalWind,regionalUV);
   float dep=max(.003,aq.r),frozen=clamp(aq.g,0.,1.),murk=clamp(aq.b,0.,1.),doc=clamp(aq.a*40.,0.,1.),algae=clamp(auxOpt.r*32.,0.,1.);
   float frost=regionalNoise(regionalWaterPoint.xz*23.),ice=smoothstep(.15,.85,frozen)+(.5-frost)*frozen*(1.-frozen)*.25;ice=clamp(ice,0.,1.);
   float viewCos=clamp(abs(dot(normalize(mat3(viewMatrix)*vec3(0.,1.,0.)),vec3(0.,0.,1.))),.12,1.);
   vec3 ext=vec3(.49,.16,.095)+murk*vec3(2.1,1.8,1.65)+algae*vec3(.45,.14,.58)+doc*vec3(.18,.35,1.25);
   vec3 scatter=vec3(.043,.145,.17)+murk*vec3(.18,.135,.075)+algae*vec3(0.,.15,-.066)+doc*vec3(.10,0.,-.04);
   vec3 transmittance=exp(-ext*dep/viewCos);
   float transmission=dot(transmittance,vec3(.333333));float speed=length(windOpt.xy);
   vec3 frostColor=mix(vec3(.35,.50,.55),vec3(.76,.83,.86),.45+.35*frost);
   diffuseColor.rgb=mix(scatter*(.68+.32*(1.-transmission)),frostColor,ice);
   diffuseColor.a=mix(clamp(1.-transmission+.045,.045,.97),.76+.22*frost,ice);`);
  shader.fragmentShader=shader.fragmentShader.replace("#include <roughnessmap_fragment>","#include <roughnessmap_fragment>\nroughnessFactor=clamp(.047+speed*.015+.37*ice,.045,.78);");
  shader.fragmentShader=shader.fragmentShader.replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
   vec2 wdir=speed>.01?windOpt.xy/speed:vec2(1.,0.),orth=vec2(-wdir.y,wdir.x),oblique=normalize(wdir+orth*.57),point=regionalWaterPoint.xz;
   float waveK=6.2831853/max(.14,.24+speed*.12),k2=waveK*1.72,t=regionalDisplayTime;
   float waveAmplitude=(.012+.009*min(14.,speed))*(1.-ice)*(1.-ice);
   vec2 slope=waveAmplitude*(cos(dot(point,wdir)*waveK-t*sqrt(9.81*waveK))*wdir+.53*cos(dot(point,oblique)*k2-t*sqrt(9.81*k2))*oblique);
   // A rain-impact ring is eligible only in this measured wet cell. Random
   // offsets encode unresolved drop microstructure rather than a rain forecast.
   if(auxOpt.g>.003&&ice<.99){
    vec2 p=point*3.33333,cell=floor(p);float freq=clamp(auxOpt.g*.12,.025,5.);
    for(int ix=-1;ix<=1;ix++){for(int iz=-1;iz<=1;iz++){
     vec2 ci=cell+vec2(float(ix),float(iz));float phase=t*freq+regionalHash(ci+vec2(71.,19.)),serial=floor(phase),age=fract(phase)/freq;
     vec2 hit=(ci+vec2(regionalHash(ci+serial*vec2(1.3,2.7)),regionalHash(ci+serial*vec2(-3.3,1.4))))/3.33333;
     vec2 delta=point-hit;float d=length(delta),front=d-(.012+.24*age),g=front/.018;
     float a=exp(-g*g)*cos(front*140.)*max(0.,1.-age/.85)*.095; slope+=a*delta/max(.012,d)*(1.-ice);
    }}
   }
   for(int j=0;j<12;j++){vec4 event=regionalImpacts[j];if(event.w>0.&&event.z>=0.&&event.z<2.){
    vec2 delta=point-event.xy;float d=length(delta),front=d-(.025+.37*event.z),width=.025+.015*event.z,g=front/width;
    slope+=exp(-g*g)*cos(front*65.)*event.w*max(0.,1.-event.z/2.)*delta/max(.014,d)*(1.-ice);
   }}
   normal=normalize(mat3(viewMatrix)*normalize(vec3(-slope.x,1.,-slope.y)));`);
  shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`
   float fresnel=.020373+(.979627)*pow(1.-clamp(dot(normal,vec3(0.,0.,1.)),0.,1.),5.);
   vec4 refClip=regionalReflectMatrix*vec4(regionalWaterPoint,1.);vec2 refUV=refClip.xy/max(.00001,refClip.w)*.5+.5+slope*.014;
   float valid=regionalReflectValid*windOpt.z*step(abs(regionalWaterPoint.y-regionalReflectLevel),.135)*step(0.,refUV.x)*step(refUV.x,1.)*step(0.,refUV.y)*step(refUV.y,1.);
   vec3 refl=texture2D(regionalReflection,clamp(refUV,0.,1.)).rgb;
   outgoingLight=mix(outgoingLight,refl,valid*fresnel*(1.-.86*ice));diffuseColor.a=clamp(diffuseColor.a+fresnel*(1.-diffuseColor.a)*(1.-ice),0.,1.);
   #include <opaque_fragment>`);
 };wmat.customProgramCacheKey=()=>"regional-water-beer-fresnel-reflect-1";wmat.needsUpdate=true;
 function update(s){
  if(!s)return;latest=s;const field=t.cellGrid,dt=Math.max(1,s.intervalSeconds??60),head=s.elevation??t.elevation;let sumTau=0,sumRH=0,wetLake=0,bins=new Map();aqueousData.fill(0);auxData.fill(0);windData.fill(0);
  for(let i=0;i<t.count;i++){
   const p=field[i]*4,waterDepth=Math.max(0,s.water[i]??0),iceDepth=Math.max(0,s.ice[i]??0),depth=waterDepth+iceDepth,cloudKg=s.cloud[i]??0,cloudIce=s.cloudIce?.[i]??0,localT=Math.exp(-cloudOpticalDepth(cloudKg,cloudKg>0?cloudIce/cloudKg:0));
   aqueousData[p]=depth;aqueousData[p+1]=clamp(s.waterIceFraction?.[i]??(depth>0?iceDepth/depth:0));aqueousData[p+2]=clamp(s.turbidity?.[i]??0);aqueousData[p+3]=Math.max(0,s.waterDOC?.[i]??0);
   auxData[p]=Math.max(0,s.waterAlgae?.[i]??0);auxData[p+1]=Math.max(0,(s.precipLiquid[i]??0)*3600/dt);auxData[p+2]=clamp(s.rootSaturation?.[i]??((s.rootWater?.[i]??0)/270));auxData[p+3]=localT;sumTau+=localT;sumRH+=clamp(s.relativeHumidity?.[i]??s.weather.regionalRH??.5);
   windData[p]=s.windX?.[i]??s.weather.windX??0;windData[p+1]=s.windZ?.[i]??s.weather.windZ??0;
   // Reflect standing water of equal hydraulic head only. Do not reflect a
   // sloping stream at a fake flat, global pond height.
   if(t.poolCover?.[i]&&depth>.04){const elevation=head[i]+depth,key=Math.round(elevation/.10),b=bins.get(key)??{count:0,head:0};b.count++;b.head+=elevation;bins.set(key,b);wetLake++;}
  }
  const dominant=[...bins.values()].sort((a,b)=>b.count-a.count)[0];reflectLevel=dominant?.count>=6?dominant.head/dominant.count:null;
  if(reflectLevel!==null)for(let i=0;i<t.count;i++)if(t.poolCover?.[i]&&aqueousData[field[i]*4]>.04&&Math.abs(head[i]+aqueousData[field[i]*4]-reflectLevel)<.105)windData[field[i]*4+2]=1;
  trans.value=sumTau/Math.max(1,t.count);meanRH=sumRH/Math.max(1,t.count);aqueous.needsUpdate=aux.needsUpdate=wind.needsUpdate=true;
  const fresh=aggregateAtmosphericTiles(t,s);if(!currentTiles){previousTiles=fresh;currentTiles=fresh;}else if(!history.has(s.revision)){previousTiles=currentTiles;currentTiles=fresh;}else currentTiles=fresh;
  if(lastDrainTime===null){lastDrainTime=s.time;}else if(s.time>lastDrainTime){const q=roofDrainSchedules(t,s,drainCredits);drainCredits=q.credits;previousDrains=currentDrains;currentDrains=q.schedules;lastDrainTime=s.time;}history.set(s.revision,{previous:previousTiles,current:currentTiles,weather:s.weather,interval:dt,drains:[...previousDrains,...currentDrains]});if(history.size>6)history.delete(history.keys().next().value);
  if(reflectLevel===null){U.regionalReflectValid.value=0;stats.reflection=false;}
 }
 function light(s){
  if(!s)return;const L=lightingOptics(s.weather,{transmission:trans.value,humidity:meanRH}),sv=s.weather.solar.vector;
  scene.background.copy(blueBg).lerp(warmBg,L.daylight).lerp(duskBg,L.twilight*.28);hemi.color.setRGB(...L.sky);hemi.intensity=L.diffuse;sun.intensity=L.direct;sun.color.setRGB(...L.sunColor);renderer.toneMappingExposure=L.exposure;
  if(sv){sun.target.position.copy(center);sun.position.copy(center).addScaledVector(new THREE.Vector3(...sv),420);}
  moonLight.intensity=L.moonLight;moonLight.target.position.copy(center);moonLight.position.copy(center).addScaledVector(new THREE.Vector3(...L.moon.vector),420);
  // Camera is far from the miniature landscape. Adjust camera-range fog from
  // observed near-saturation and fog forcing, never obscure every zoom level.
  scene.fog.color.copy(scene.background);const visibility=3000-2920*L.fog**3;scene.fog.near=visibility*.28;scene.fog.far=visibility;
 }
 function atmosphere(sample,time,s){
  const h=history.get(sample?.revision)??history.get(s.revision);if(!h)return;const f=sample?.intervalF??1,keys=new Set([...h.previous.keys(),...h.current.keys()]);let nc=0,nr=0,ns=0,tau=0,nt=0;
  const L=lightingOptics(h.weather,{transmission:trans.value,humidity:meanRH}),dt=h.interval;
  for(const key of keys){const a=h.previous.get(key),b=h.current.get(key),q=interpTile(a,b,f);if(!q)continue;tau+=q.tau;
   if(q.cloud>1e-7&&q.tau>.004){nt++;const cloudY=surfaceAt(q.cx,q.cz)+Math.max(5,q.base*CLOUD_HEIGHT_COMPRESSION),opacity=cloudPuffOpacity(q.tau,8),coverage=clamp(Math.sqrt(q.cloud/Math.max(1,q.n)/.035),.13,1),puffs=8;
    for(let k=0;k<puffs&&nc<maxCloud;k++){
     const theta=k*2.399963+hash(key,37),r=coverage*(1.8+3.7*hash(key*8+k,19)),a0=2+3*coverage*(.5+.5*hash(key*8+k,89)),a1=Math.max(.8,Math.min(20,(q.top-q.base)*CLOUD_HEIGHT_COMPRESSION*.38))*(.65+.35*hash(key*8+k,91))*coverage,a2=a0*(.66+.25*hash(key*8+k,47));
     dummy.position.set(q.cx+r*Math.cos(theta),cloudY+a1*.36+hash(key*8+k,99)*a1,q.cz+r*Math.sin(theta));dummy.scale.set(a0,a1,a2);dummy.rotation.set(.09*(hash(key*8+k,44)-.5),theta,.08*(hash(key*8+k,55)-.5));dummy.updateMatrix();cloud.setMatrixAt(nc,dummy.matrix);alphaAttr.setX(nc,opacity*(.68+.27*hash(key*8+k,43)));
     const shade=clamp(1-.18*Math.log1p(q.tau),.36,.97),day=L.daylight;col.setRGB(shade*(.72+.27*day),shade*(.79+.20*day),shade*(.89+.10*day));cloud.setColorAt(nc,col);nc++;
    }
   }
   for(const snowPhase of [false,true]){const kg=snowPhase?q.snow:q.rain;if(kg<=1e-8)continue;const intensity=kg*3600/(Math.max(1,q.n)*dt),count=Math.min(26,Math.max(1,Math.round(3.8*Math.sqrt(intensity))));for(let k=0;k<count;k++){
    const p=precipitationParticle(q,snowPhase,k,time,dt,surfaceAt);if(!p)continue;
    if(snowPhase){if(ns>=maxParticles)break;snowArr.set([p.x,p.y,p.z],ns++*3);}
    else {if(nr>=maxParticles)break;const length=.36+hash(key*31+k,43)*.26;rainArr.set([p.x,p.y,p.z,p.x-p.dx/p.visualHeight*length,p.y+length,p.z-p.dz/p.visualHeight*length],nr++*6);}
   }}
  }
  cloud.count=nc;cloud.instanceMatrix.needsUpdate=true;if(cloud.instanceColor)cloud.instanceColor.needsUpdate=true;alphaAttr.needsUpdate=true;
  rainGeo.setDrawRange(0,2*nr);rainGeo.attributes.position.needsUpdate=true;snowGeo.setDrawRange(0,ns);snowGeo.attributes.position.needsUpdate=true;
  let drops=0;for(const schedule of h.drains??[])for(const d of roofDrainParticles(schedule,time)){if(drops>=roofCapacity)break;roofArr.set([d.x,d.y,d.z,d.x,d.y+d.length,d.z],drops++*6);}roofGeo.setDrawRange(0,drops*2);roofGeo.attributes.position.needsUpdate=true;
  stats={...stats,cloudTiles:nt,cloudPuffs:nc,rainStreaks:nr,snowflakes:ns,roofDrops:drops,cloudTau:tau/Math.max(1,keys.size)};
 }
 function reflect(now){
  if(reflectLevel===null||!water.visible){U.regionalReflectValid.value=0;return;}
  // Reflection is sampled only by the water mesh. If its conservative
  // complete bounding sphere lies outside the current view, the extra
  // render pass cannot affect any visible pixel. Rebuild on reentry.
  camera.updateMatrixWorld(true);water.updateMatrixWorld(true);viewFrustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  if(!viewFrustum.intersectsObject(water)){U.regionalReflectValid.value=0;stats.reflection=false;reflectionAt=-Infinity;return;}
  const moved=camera.position.distanceTo(camPos)>.5||camera.quaternion.angleTo(camQ)>.006||reflectionRevision!==latest?.revision,interval=moved?350:850;if(now-reflectionAt<interval)return;
  camera.updateMatrixWorld(true);camera.getWorldDirection(dir);refTarget.copy(camera.position).addScaledVector(dir,100);refTarget.y=2*reflectLevel-refTarget.y;mirror.position.copy(camera.position);mirror.position.y=2*reflectLevel-mirror.position.y;mirror.up.set(0,-1,0);mirror.lookAt(refTarget);
  for(const k of ["left","right","top","bottom","near","far","zoom"])mirror[k]=camera[k];mirror.updateProjectionMatrix();mirror.updateMatrixWorld(true);
  U.regionalReflectMatrix.value.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);U.regionalReflectLevel.value=reflectLevel;
  const oldTarget=renderer.getRenderTarget(),oldPlanes=renderer.clippingPlanes,oldAuto=renderer.shadowMap.autoUpdate,oldNeeds=renderer.shadowMap.needsUpdate,visible=[water,rain,snow,roofDrops].map(o=>o.visible);
  try {water.visible=rain.visible=snow.visible=roofDrops.visible=false;plane.constant=-reflectLevel+.005;renderer.clippingPlanes=[plane];renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=false;renderer.setRenderTarget(rt);renderer.clear();renderer.render(scene,mirror);U.regionalReflectValid.value=1;reflectionAt=now;reflectionRevision=latest.revision;camPos.copy(camera.position);camQ.copy(camera.quaternion);stats.reflection=true;}
  finally {renderer.setRenderTarget(oldTarget);renderer.clippingPlanes=oldPlanes;renderer.shadowMap.autoUpdate=oldAuto;renderer.shadowMap.needsUpdate=oldNeeds;[water,rain,snow,roofDrops].forEach((o,i)=>o.visible=visible[i]);}
 }
 function frame(sample,time,s=latest,now=performance.now()){
  if(!s)return;U.regionalDisplayTime.value=time;const events=verifiedWaterDisturbances(t,s,sample,time);for(let i=0;i<12;i++){const q=events[i];U.regionalImpacts.value[i].set(q?.[0]??0,q?.[1]??0,q?.[2]??-1,q?.[3]??0);}light(s);
  const state=[history.get(sample?.revision)??history.get(s.revision),time,sample?.intervalF??1];
  if((now-lastFrameAt>=24||lastFrameAt<0||!sample?.playing)&&(!lastAtmosphere||state.some((v,i)=>v!==lastAtmosphere[i]))){atmosphere(sample,time,s);lastFrameAt=now;lastAtmosphere=state;}
  reflect(now);
  const d=renderer.domElement?.dataset;if(d){d.regionCloudTiles=String(stats.cloudTiles);d.regionCloudPuffs=String(stats.cloudPuffs);d.regionRainStreaks=String(stats.rainStreaks);d.regionSnowflakes=String(stats.snowflakes);d.regionWaterReflection=String(stats.reflection);d.regionRoofDrops=String(stats.roofDrops);}
 }
 function dispose(){for(const o of [cloud,rain,snow,roofDrops,moonLight,moonLight.target])scene.remove(o);for(const g of [cloudG,rainGeo,snowGeo,roofGeo])g.dispose();for(const m of [cloudM,rain.material,snow.material,roofDrops.material])m.dispose();for(const tex of [aqueous,aux,wind])tex.dispose();rt.dispose();history.clear();}
 return {update,frame,dispose,stats:()=>({...stats,reflectionLevel:reflectLevel})};
}
