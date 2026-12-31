
import * as THREE from "../vendor/three/three.module.js";
import {WORLD} from "./island-core.js?v=0.1.11.1";
import {encodeBedHeight,WATER_IOR} from "./island-optics.js?v=0.1.11.1";
import {SOLAR_CLOUD_OPTICAL_DEPTH} from "./island-environment.js?v=0.1.11.1";
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export function fieldOpticalTexture(){
 const w=WORLD.fieldColumns,h=WORLD.fieldRows,bytes=new Uint8Array(w*h*4),windBytes=new Float32Array(w*h*4),tex=new THREE.DataTexture(bytes,w,h),windTex=new THREE.DataTexture(windBytes,w,h,THREE.RGBAFormat,THREE.FloatType);
 for(const t of [tex,windTex]){t.minFilter=t.magFilter=THREE.LinearFilter;t.generateMipmaps=false;t.needsUpdate=true;}
 windTex.minFilter=windTex.magFilter=THREE.NearestFilter;
 function update(cells){for(let i=0;i<bytes.length;i+=4){bytes[i]=102;bytes[i+1]=bytes[i+2]=bytes[i+3]=0;windBytes[i]=windBytes[i+1]=0;windBytes[i+2]=windBytes[i+3]=0;}
  for(const c of cells){const i=(c.j*w+c.i)*4;bytes[i]=Math.round(C(c.moisture)*255);bytes[i+1]=Math.round(C(c.water)*255);bytes[i+2]=Math.round(C(c.snow)*255);bytes[i+3]=Math.round(C(c.airCloud)*255);const wx=c.windX||0,wz=c.windZ||0,speed=Math.hypot(wx,wz),target=Number.isFinite(c.wind)?Math.max(c.wind*5.8,speed*(1-.65*C(c.shelter||0))*(speed>5.8?1:0)):speed*(1-.65*C(c.shelter||0));windBytes[i]=speed>1e-10?wx*target/speed:target;windBytes[i+1]=speed>1e-10?wz*target/speed:0;windBytes[i+2]=c.rain||0;windBytes[i+3]=c.wind||0;}
  tex.needsUpdate=windTex.needsUpdate=true;
 }
 return {texture:tex,windTexture:windTex,update,dispose:()=>{tex.dispose();windTex.dispose();}};
}
export function augmentSoilShader(material,field,globalCloud){
 const prior=material.onBeforeCompile.bind(material);
 material.onBeforeCompile=shader=>{prior(shader);
  shader.uniforms.islandOpticalField={value:field.texture};shader.uniforms.islandGlobalCloud=globalCloud;
  shader.fragmentShader=shader.fragmentShader.replace("#include <common>",`#include <common>
    uniform sampler2D islandOpticalField;uniform float islandGlobalCloud;
    float islandGrain(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}`);
  shader.fragmentShader=shader.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
    vec2 fieldUV=(islandSoilPoint.xz-vec2(${WORLD.fieldOrigin[0]},${WORLD.fieldOrigin[1]}))/${WORLD.fieldSpacing};
    vec4 opticalField=texture2D(islandOpticalField,clamp((fieldUV+0.5)/vec2(${WORLD.fieldColumns}.0,${WORLD.fieldRows}.0),0.0,1.0));
    float localWet=clamp((opticalField.r-0.26)/0.6,0.0,1.0)*0.65+opticalField.g*0.35;
    float localSnow=opticalField.b;
    float microGrain=islandGrain(floor(islandSoilPoint.xz*95.0));
    float ao=1.0;
    for(int k=0;k<4;k++){vec2 p=islandSoilPoint.xz-islandFoundationCenter[k];vec4 inv=islandFoundationInv[k];vec2 q=vec2(dot(inv.xy,p),dot(inv.zw,p));float near=1.0-smoothstep(1.0,1.25,max(abs(q.x),abs(q.y)));ao*=1.0-0.15*near;}
    diffuseColor.rgb*=ao*mix(0.955,1.045,microGrain*(1.0-localWet*0.55));`);
  shader.fragmentShader=shader.fragmentShader.replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
    roughnessFactor=clamp(roughnessFactor*(1.0-0.28*localWet*(1.0-localSnow))+0.12*localSnow,0.28,1.0);`);
  shader.fragmentShader=shader.fragmentShader.replace("#include <lights_physical_fragment>",`#include <lights_physical_fragment>
    #ifdef USE_CLEARCOAT
    material.clearcoat=localWet*(1.0-localSnow)*0.35;
    material.clearcoatRoughness=0.22+0.15*(1.0-localWet);
    #endif`);
  shader.fragmentShader=shader.fragmentShader.replace("#include <lights_fragment_end>",`#include <lights_fragment_end>
    float localCloudShade=exp(-${SOLAR_CLOUD_OPTICAL_DEPTH.toFixed(2)}*(opticalField.a*opticalField.a-islandGlobalCloud*islandGlobalCloud));
    reflectedLight.directDiffuse*=localCloudShade;reflectedLight.directSpecular*=localCloudShade;`);
 };
 material.customProgramCacheKey=()=>"island-optical-soil-v3";
}
export function installGrassOptics(material,field){
 const time={value:0},wind={value:0};
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{islandGrassField:{value:field.texture},islandGrassWindField:{value:field.windTexture},islandGrassTime:time,islandGrassEnable:wind});
  shader.vertexShader=shader.vertexShader.replace("#include <common>",[
   "#include <common>",
   "uniform sampler2D islandGrassWindField;uniform float islandGrassTime,islandGrassEnable;varying vec2 islandGrassUV;",
   "vec4 islandGrassFlow(vec2 uv){",
   " vec2 dims=vec2("+WORLD.fieldColumns+".0,"+WORLD.fieldRows+".0),f=clamp(uv*dims-0.5,vec2(0.),dims-1.),i=floor(f),t=fract(f),j=min(i+1.,dims-1.);",
   " vec4 a=texture2D(islandGrassWindField,(i+0.5)/dims),b=texture2D(islandGrassWindField,(vec2(j.x,i.y)+0.5)/dims),c=texture2D(islandGrassWindField,(vec2(i.x,j.y)+0.5)/dims),d=texture2D(islandGrassWindField,(j+0.5)/dims);return mix(mix(a,b,t.x),mix(c,d,t.x),t.y);",
   "}"
  ].join("\n"));
  shader.vertexShader=shader.vertexShader.replace("#include <begin_vertex>",[
    "#include <begin_vertex>",
    "#ifdef USE_INSTANCING",
    " vec3 anchor=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;",
    " islandGrassUV=clamp(((anchor.xz-vec2("+WORLD.fieldOrigin[0]+","+WORLD.fieldOrigin[1]+"))/"+WORLD.fieldSpacing+"+0.5)/vec2("+WORLD.fieldColumns+".0,"+WORLD.fieldRows+".0),0.0,1.0);",
    " vec4 localWind=islandGrassFlow(islandGrassUV);vec2 flow=localWind.rg;float speed=length(flow);float phase=dot(anchor.xz,vec2(1.8,1.2));",
    " vec2 dir=speed>0.00001?flow/speed:vec2(0.);float pressure=pow(speed/5.8,2.);float gust=.88+.10*sin(islandGrassTime*1.62-phase)+.06*sin(islandGrassTime*.6318-phase*.39+.8);",
    " float flex=transformed.y*transformed.y*2.7*pressure/(1.+.50*pressure)*gust*step(0.0001,islandGrassEnable);",
    " vec3 direction=vec3(dir.x,0.,dir.y);",
    " transformed.x+=dot(direction,normalize(instanceMatrix[0].xyz))*flex;transformed.z+=dot(direction,normalize(instanceMatrix[2].xyz))*flex;",
    "#else",
    " islandGrassUV=vec2(0.5);",
    "#endif"
  ].join("\n"));
  shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nuniform sampler2D islandGrassField;varying vec2 islandGrassUV;");
  shader.fragmentShader=shader.fragmentShader.replace("#include <roughnessmap_fragment>","#include <roughnessmap_fragment>\n vec4 vegetationMoisture=texture2D(islandGrassField,islandGrassUV);roughnessFactor=clamp(roughnessFactor-0.28*vegetationMoisture.g+0.12*vegetationMoisture.b,0.38,1.0);");
 };
 material.customProgramCacheKey=()=>"island-grass-pressure-wind-v3";return {time,wind};
}

export function createPondOptics(renderer,scene,camera,pond,material,hideForReflection=[],{beforeMirror=()=>{},afterMirror=()=>{}}={}){
 const size=96,bytes=new Uint8Array(size*size*4),depthMap=new THREE.DataTexture(bytes,size,size);
 depthMap.magFilter=depthMap.minFilter=THREE.LinearFilter;depthMap.generateMipmaps=false;depthMap.needsUpdate=true;
 const bounds=new THREE.Vector4(pond.x-pond.rx*1.35,pond.z-pond.rz*1.35,pond.rx*2.70,pond.rz*2.70),u={
   islandBathymetry:{value:depthMap},islandDepthBounds:{value:bounds},islandWaterLevel:{value:0},islandExtinction:{value:new THREE.Vector3(.6,.22,.11)},islandScatter:{value:new THREE.Vector3(.045,.15,.17)},islandWaterWind:{value:new THREE.Vector2(1,0)},islandWaveAmp:{value:.02},islandIce:{value:0},islandOpticalTime:{value:0},islandViewCos:{value:.5},
   islandReflection:{value:null},islandReflectionMatrix:{value:new THREE.Matrix4()},islandReflectionValid:{value:0},islandRipples:{value:Array.from({length:12},()=>new THREE.Vector4(0,0,-1,0))}
 };
 const mirror=new THREE.OrthographicCamera(),target=new THREE.WebGLRenderTarget(384,384,{minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:true,stencilBuffer:false,type:THREE.UnsignedByteType});u.islandReflection.value=target.texture;
 const plane=new THREE.Plane(new THREE.Vector3(0,1,0),0),point=new THREE.Vector3(),direction=new THREE.Vector3(),refTarget=new THREE.Vector3();let reflectionAt=-100,reflectionCount=0,disabled=false,previousAngle=Infinity,revision=-1,reflectionTriangles=0;
 function updateBathymetry(height,rev){if(rev===revision)return;revision=rev;for(let j=0;j<size;j++)for(let i=0;i<size;i++){const x=bounds.x+bounds.z*i/(size-1),z=bounds.y+bounds.w*j/(size-1),[hi,lo]=encodeBedHeight(height([x,z]));const k=(j*size+i)*4;bytes[k]=hi;bytes[k+1]=lo;bytes[k+2]=0;bytes[k+3]=255;}depthMap.needsUpdate=true;}
 function update({level,extinction,scatter,windX,windZ,waveAmplitude,ice,ripples=[]}){u.islandWaterLevel.value=level;u.islandExtinction.value.fromArray(extinction);u.islandScatter.value.fromArray(scatter);u.islandWaterWind.value.set(windX,windZ);if(u.islandWaterWind.value.lengthSq()<.001)u.islandWaterWind.value.set(1,0);u.islandWaterWind.value.normalize();u.islandWaveAmp.value=waveAmplitude;u.islandIce.value=ice;u.islandViewCos.value=Math.abs(camera.getWorldDirection(direction).y);const local=ripples.filter(q=>((q.x-pond.x)/pond.rx)**2+((q.z-pond.z)/pond.rz)**2<1.3).slice(-12);for(let i=0;i<12;i++){const q=local[i];u.islandRipples.value[i].set(q?.x||0,q?.z||0,q?.age??-1,q?1:0);}}
 function resize(mobile){const n=mobile?256:384;if(target.width!==n){target.setSize(n,n);reflectionAt=-100;u.islandReflectionValid.value=0;}}
 function reflect(pool,extent,level,angle,now,reduced){
  if(disabled||!pool.visible||extent<.05||u.islandIce.value>.96){u.islandReflectionValid.value=0;return;}
  const moved=Math.abs(angle-previousAngle)>.7,interval=reduced?1.2:.45;
  if(!moved&&now-reflectionAt<interval)return;
  // Mirror the view across the water plane, then crop the orthographic
  // frustum to just the pond and a small wave-distortion margin.
  camera.getWorldDirection(direction);refTarget.copy(camera.position).add(direction.multiplyScalar(30));refTarget.y=2*level-refTarget.y;
  mirror.position.copy(camera.position);mirror.position.y=2*level-mirror.position.y;mirror.up.set(0,-1,0);mirror.lookAt(refTarget);
  mirror.left=camera.left;mirror.right=camera.right;mirror.top=camera.top;mirror.bottom=camera.bottom;mirror.near=camera.near;mirror.far=camera.far;mirror.updateProjectionMatrix();mirror.updateMatrixWorld(true);
  let x0=1,x1=-1,y0=1,y1=-1;const e=extent*1.17;
  for(let i=0;i<16;i++){const a=i*Math.PI/8;point.set(pond.x+pond.rx*e*Math.cos(a),level,pond.z+pond.rz*e*Math.sin(a)).project(mirror);x0=Math.min(x0,point.x);x1=Math.max(x1,point.x);y0=Math.min(y0,point.y);y1=Math.max(y1,point.y);}
  const dx=Math.max(.015,(x1-x0)*.12),dy=Math.max(.015,(y1-y0)*.12);x0-=dx;x1+=dx;y0-=dy;y1+=dy;
  const l=mirror.left,r=mirror.right,b=mirror.bottom,t=mirror.top;mirror.left=l+(r-l)*(x0+1)*.5;mirror.right=l+(r-l)*(x1+1)*.5;mirror.bottom=b+(t-b)*(y0+1)*.5;mirror.top=b+(t-b)*(y1+1)*.5;mirror.updateProjectionMatrix();mirror.updateMatrixWorld(true);
  u.islandReflectionMatrix.value.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
  const oldTarget=renderer.getRenderTarget(),oldPlanes=renderer.clippingPlanes,oldShadow=renderer.shadowMap.needsUpdate,objects=[pool,...hideForReflection],visibility=objects.map(o=>o.visible);
  try{objects.forEach(o=>o.visible=false);plane.constant=-level+.005;renderer.clippingPlanes=[plane];renderer.shadowMap.needsUpdate=false;renderer.setRenderTarget(target);renderer.clear();beforeMirror(mirror);renderer.render(scene,mirror);reflectionTriangles=renderer.info.render.triangles;reflectionAt=now;previousAngle=angle;reflectionCount++;u.islandReflectionValid.value=1;}
  catch(err){disabled=true;u.islandReflectionValid.value=0;console.warn("Pond reflection disabled",err);}
  finally{afterMirror();renderer.setRenderTarget(oldTarget);renderer.clippingPlanes=oldPlanes;renderer.shadowMap.needsUpdate=oldShadow;objects.forEach((o,i)=>o.visible=visibility[i]);}
 }
 material.ior=WATER_IOR;material.metalness=0;material.clearcoat=.25;material.envMapIntensity=.32;
 material.onBeforeCompile=shader=>{Object.assign(shader.uniforms,u);
  shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nvarying vec3 islandWaterPoint;").replace("#include <begin_vertex>","#include <begin_vertex>\nislandWaterPoint=(modelMatrix*vec4(transformed,1.0)).xyz;");
  shader.fragmentShader=shader.fragmentShader.replace("#include <common>",`#include <common>
   varying vec3 islandWaterPoint;uniform sampler2D islandBathymetry;uniform vec4 islandDepthBounds;uniform float islandWaterLevel;
   uniform vec3 islandExtinction,islandScatter;uniform vec2 islandWaterWind;uniform float islandWaveAmp,islandIce,islandOpticalTime,islandViewCos,islandReflectionValid;
   uniform sampler2D islandReflection;uniform mat4 islandReflectionMatrix;uniform vec4 islandRipples[12];
   float waterHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float wNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(waterHash(i),waterHash(i+vec2(1,0)),f.x),mix(waterHash(i+vec2(0,1)),waterHash(i+1.0),f.x),f.y);}`);
  shader.fragmentShader=shader.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
   vec2 bathUV=clamp((islandWaterPoint.xz-islandDepthBounds.xy)/islandDepthBounds.zw,0.0,1.0);vec2 packed=texture2D(islandBathymetry,bathUV).rg;
   float bed=-1.5+2.3*(packed.x*255.0*256.0+packed.y*255.0)/65535.0;
   float depth=(islandWaterLevel-bed)*5.0;if(depth<0.006)discard;
   float iceThreshold=clamp(0.10+0.68*clamp(depth/1.6,0.0,1.0)+0.19*wNoise(islandWaterPoint.xz*9.0),0.08,0.97);
   float iceMask=smoothstep(iceThreshold-0.035,iceThreshold+0.035,islandIce);
   if(islandIce>=0.995)iceMask=1.0;
   vec3 transmittance=exp(-islandExtinction*depth/max(0.18,islandViewCos));
   float extinctionMean=dot(transmittance,vec3(0.333333));
   vec2 cell=islandWaterPoint.xz*24.0;float frost=wNoise(cell);
   vec3 iceColor=mix(vec3(0.35,0.50,0.55),vec3(0.79,0.84,0.85),0.45+0.35*frost);
   // Scattered color grows with optical path. Bed and fish transmit via alpha.
   diffuseColor.rgb=mix(islandScatter*(0.75+0.25*(1.0-extinctionMean)),iceColor,iceMask);
   diffuseColor.a=mix(clamp(1.0-extinctionMean+0.10,0.14,0.91),0.89+0.10*frost,iceMask);`);
  shader.fragmentShader=shader.fragmentShader.replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
    roughnessFactor=mix(max(0.045,roughnessFactor),0.38+0.2*frost,iceMask);`);
  shader.fragmentShader=shader.fragmentShader.replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
    vec2 perpendicular=vec2(-islandWaterWind.y,islandWaterWind.x),p=islandWaterPoint.xz;
    float phase=dot(p,islandWaterWind)*24.0-islandOpticalTime*4.5,phase2=dot(p,normalize(islandWaterWind+perpendicular*0.65))*37.0-islandOpticalTime*6.3;
    vec2 slope=islandWaveAmp*(cos(phase)*islandWaterWind+0.58*cos(phase2)*normalize(islandWaterWind+perpendicular*0.65))*(1.0-iceMask);
    for(int k=0;k<12;k++){vec4 event=islandRipples[k];if(event.w>0.5&&event.z>=0.0&&event.z<1.05){vec2 delta=p-event.xy;float distance=length(delta),front=distance-(0.045+0.5*event.z);float normalizedFront=front/0.055;float ring=exp(-normalizedFront*normalizedFront)*cos(front*67.0)*(1.0-event.z/1.05);slope+=0.078*ring*delta/max(distance,0.017)*(1.0-iceMask);}}
    vec3 worldNormal=normalize(vec3(-slope.x,1.0,-slope.y));normal=normalize(mat3(viewMatrix)*worldNormal);`);
  shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`float fresnel=0.02037+0.97963*pow(1.0-clamp(dot(normal,vec3(0.0,0.0,1.0)),0.0,1.0),5.0);
   vec4 refClip=islandReflectionMatrix*vec4(islandWaterPoint,1.0);vec2 refUV=refClip.xy/max(0.0001,refClip.w)*0.5+0.5;
   refUV+=slope*0.06;float valid=islandReflectionValid*step(0.0,refUV.x)*step(refUV.x,1.0)*step(0.0,refUV.y)*step(refUV.y,1.0);
   vec3 reflection=texture2D(islandReflection,clamp(refUV,0.0,1.0)).rgb;
   outgoingLight=mix(outgoingLight,reflection,valid*fresnel*(1.0-0.85*iceMask));
   diffuseColor.a=clamp(diffuseColor.a+fresnel*(1.0-diffuseColor.a)*(1.0-iceMask),0.0,1.0);
   #include <opaque_fragment>`);
 };
 material.customProgramCacheKey=()=>"island-pond-bathymetry-reflection-v1";
 async function compileReflection(pool,extent,level){
  if(!pool.visible||extent<.05||u.islandIce.value>.96)return;
  const oldTarget=renderer.getRenderTarget(),oldPlanes=renderer.clippingPlanes,objects=[pool,...hideForReflection],visibility=objects.map(o=>o.visible);
  let compilation;try{objects.forEach(o=>o.visible=false);plane.constant=-level+.005;renderer.clippingPlanes=[plane];renderer.setRenderTarget(target);compilation=renderer.compileAsync(scene,camera);}
  finally{renderer.setRenderTarget(oldTarget);renderer.clippingPlanes=oldPlanes;objects.forEach((o,i)=>o.visible=visibility[i]);}
  await compilation;
 }
 return {updateBathymetry,update,reflect,compileReflection,resize,time:t=>{u.islandOpticalTime.value=t;},stats:()=>({reflectionCount,disabled,triangles:reflectionTriangles,valid:u.islandReflectionValid.value>0}),dispose:()=>{target.dispose();depthMap.dispose();}};
}
