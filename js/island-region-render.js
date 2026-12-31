// Rendering only: physically sized terrain/objects in metres with immutable
// worker snapshots. A shared-corner mesh preserves all 1 m land cells. LOD is
// visual (instancing and texture); never reduces the simulation resolution.
import * as THREE from "../vendor/three/three.module.js";
import {microSurface,textureRepeat,rockShape,grassTuft,leafShape,needleSprig,organicVolume,webbedFoot,brickFinish,windFlex,seededRandom,wildlifeGeometry} from "./island-region-detail.js?v=0.0.1.0";
import {createMotionPlayback,pathPose} from "./island-region-playback.js?v=0.0.1.0";
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),random=(i,s=1)=>{let n=Math.imul(i+17,2654435761)^s;n=Math.imul(n^(n>>>15),1597334677);return ((n^(n>>>16))>>>0)/4294967296;};
const palette=[0x6d9654,0x436f45,0xaba370,0x54896a,0x83a075,0x497683,0x969486,0xa7ac88,0xc8b68b].map(c=>new THREE.Color(c));
const waterColor=new THREE.Color(0x4b8592),iceColor=new THREE.Color(0xd7e7e6),brown=new THREE.Color(0x927b51);
export function buildRegionMesh(t){
 const w=t.width,h=t.height,width=w+1,height=h+1,corner=new Float32Array(width*height),counts=new Uint8Array(width*height),positions=new Float32Array(width*height*3),uv=new Float32Array(width*height*2),ids=new Uint32Array(t.count*6),skirts=[],skirtIndices=[];
 for(let i=0;i<t.count;i++){const cell=t.cellGrid[i],r=Math.floor(cell/w),c=cell%w,a=r*width+c,b=a+1,d=a+width,e=d+1;for(const j of [a,b,d,e]){corner[j]+=t.elevation[i];counts[j]++;}ids.set([a,d,b,b,d,e],i*6);}
 for(let r=0;r<height;r++)for(let c=0;c<width;c++){const i=r*width+c;corner[i]=counts[i]?corner[i]/counts[i]:0;positions.set([c-w/2,corner[i],r-h/2],i*3);uv.set([c/w,r/h],i*2);}
 const bottom=-5;
 function skirt(a,b){const k=skirts.length/3;skirts.push(positions[a*3],corner[a],positions[a*3+2],positions[b*3],corner[b],positions[b*3+2],positions[a*3],bottom,positions[a*3+2],positions[b*3],bottom,positions[b*3+2]);skirtIndices.push(k,k+1,k+2,k+1,k+3,k+2);}
 for(let i=0;i<t.count;i++){const cell=t.cellGrid[i],r=Math.floor(cell/w),c=cell%w,a=r*width+c,b=a+1,d=a+width,e=d+1;if(c===0||t.ids[cell-1]<0)skirt(d,a);if(c===w-1||t.ids[cell+1]<0)skirt(b,e);if(r===0||t.ids[cell-w]<0)skirt(a,b);if(r===h-1||t.ids[cell+w]<0)skirt(e,d);}
 return {positions,uv,indices:ids,skirts:Float32Array.from(skirts),skirtIndices:Uint32Array.from(skirtIndices)};
}
// Reconstruct a continuous visual water surface from actual neighbouring
// wet-cell hydraulic heads; clip partially inundated triangles at the terrain.
// This never alters depth, flux or any physical volume in the ledger.
export function buildWaterMesh(t,terrainMesh,s){
 const w=t.width,h=t.height,stride=w+1,head=new Float64Array((w+1)*(h+1)),count=new Uint8Array(head.length),pos=[],uv=[],colors=[],wet=[];
 for(let i=0;i<t.count;i++){const depth=s.water[i]+s.ice[i];if(depth<=.008)continue;wet.push(i);const p=t.cellGrid[i],r=Math.floor(p/w),c=p%w,a=r*stride+c,H=t.elevation[i]+depth;for(const j of [a,a+1,a+stride,a+stride+1]){head[j]+=H;count[j]++;}}
 const cutoff=.003;
 function emit(a,b,c,color){for(const v of [a,b,c]){pos.push(v.x,v.g+Math.max(cutoff,v.d)+.006,v.z);uv.push(v.x*1.5,v.z*1.5);colors.push(color.r,color.g,color.b);}}
 function clip(tri,color){const polygon=[];for(let k=0;k<tri.length;k++){const a=tri[k],b=tri[(k+1)%tri.length],ins=a.d>cutoff,jn=b.d>cutoff;if(ins)polygon.push(a);if(ins!==jn){const f=(cutoff-a.d)/(b.d-a.d);polygon.push({x:a.x+(b.x-a.x)*f,z:a.z+(b.z-a.z)*f,g:a.g+(b.g-a.g)*f,d:cutoff});}}for(let j=1;j<polygon.length-1;j++)emit(polygon[0],polygon[j],polygon[j+1],color);}
 const color=new THREE.Color(),algae=new THREE.Color(0x59754a);
 for(const i of wet){const p=t.cellGrid[i],r=Math.floor(p/w),c=p%w,a=r*stride+c,b=a+1,d=a+stride,e=d+1,depth=s.water[i]+s.ice[i],cx=c+.5-w/2,cz=r+.5-h/2;
  const vert=j=>{const g=terrainMesh.positions[j*3+1],H=count[j]?head[j]/count[j]:g;return {x:terrainMesh.positions[j*3],z:terrainMesh.positions[j*3+2],g,d:H-g};};
  const A=vert(a),B=vert(b),D=vert(d),E=vert(e),center={x:cx,z:cz,g:(B.g+D.g)*.5,d:t.elevation[i]+depth-(B.g+D.g)*.5};
  color.copy(waterColor).lerp(algae,Math.min(.5,(s.turbidity?.[i]??0)*.45)).multiplyScalar(.92+.08*Math.exp(-depth*.8)).lerp(iceColor,clamp(s.ice[i]/Math.max(.001,depth),0,1));
  for(const tri of [[A,D,center],[D,E,center],[E,B,center],[B,A,center]])clip(tri,color);
 }
 return {pos:Float32Array.from(pos),uv:Float32Array.from(uv),colors:Float32Array.from(colors),wetCount:wet.length};
}
function meshGeometry(p,idx,uv){const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.BufferAttribute(p,3));if(uv)g.setAttribute("uv",new THREE.BufferAttribute(uv,2));g.setIndex(new THREE.BufferAttribute(idx,1));g.computeVertexNormals();return g;}
export function createRegionRenderer(canvas,t,{reducedMotion=()=>false}={}){
 const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:"high-performance"});renderer.setPixelRatio(Math.min(1.6,devicePixelRatio||1));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.13;
 const gl=renderer.getContext(),debug=gl.getExtension("WEBGL_debug_renderer_info"),device=debug?String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)):"";canvas.dataset.gpuAcceleration=device?(/swiftshader|llvmpipe|software|warp|basic render/i.test(device)?"software":"hardware"):"unknown";canvas.dataset.islandLayout="regional";canvas.dataset.environmentCells=String(t.count);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
 const scene=new THREE.Scene(),bg=new THREE.Color("#e7ece2"),nightBg=new THREE.Color("#273845");scene.background=bg.clone();const camera=new THREE.OrthographicCamera(-300,300,200,-200,.1,2800),center=new THREE.Vector3(0,8,0),cameraOffset=new THREE.Vector3();
 const hemi=new THREE.HemisphereLight(0xe9f2e6,0x726550,2.5),sun=new THREE.DirectionalLight(0xffedcb,3.0);sun.position.set(200,400,150);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-300,right:300,top:300,bottom:-300,near:1,far:1000});sun.shadow.bias=-.0003;scene.add(hemi,sun,sun.target);
 // A full-region shadow map is expensive at 1 m scale; terrain normals
 // and physically positioned sun provide continuous directional shading.
 const data=new Uint8Array(t.width*t.height*4),texture=new THREE.DataTexture(data,t.width,t.height,THREE.RGBAFormat);texture.colorSpace=THREE.SRGBColorSpace;texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearFilter;texture.needsUpdate=true;
 const m=buildRegionMesh(t),groundDetail=textureRepeat(microSurface("soil"),t.width/2,t.height/2),ground=new THREE.Mesh(meshGeometry(m.positions,m.indices,m.uv),new THREE.MeshStandardMaterial({map:texture,normalMap:groundDetail.normalMap,roughnessMap:groundDetail.roughnessMap,roughness:.96,normalScale:new THREE.Vector2(.28,.28)}));ground.material.onBeforeCompile=shader=>{shader.uniforms.regionDetail={value:groundDetail.map};shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nvarying vec2 regionDetailUv;").replace("#include <begin_vertex>","#include <begin_vertex>\nregionDetailUv=position.xz*.8;");shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nvarying vec2 regionDetailUv;uniform sampler2D regionDetail;").replace("#include <map_fragment>","#include <map_fragment>\ndiffuseColor.rgb*=mix(vec3(.86),vec3(1.08),texture2D(regionDetail,regionDetailUv).rgb);");};ground.material.customProgramCacheKey=()=>"regional-layered-ground";ground.receiveShadow=true;scene.add(ground);const skirt=new THREE.Mesh(meshGeometry(m.skirts,m.skirtIndices),new THREE.MeshStandardMaterial({color:0x887856,roughness:1,side:THREE.DoubleSide}));scene.add(skirt);
 const identityQuat=new THREE.Quaternion(),dummy=new THREE.Object3D(),quat=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0),axis=new THREE.Vector3(),col=new THREE.Color();
 const makeInst=(geo,mat,n)=>{const mesh=new THREE.InstancedMesh(geo,mat,Math.max(1,n));mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.count=0;mesh.frustumCulled=false;scene.add(mesh);return mesh;};
 const bark=textureRepeat(microSurface("bark"),2,5),woodMat=new THREE.MeshStandardMaterial({color:0x81674b,roughness:.97,map:bark.map,normalMap:bark.normalMap,normalScale:new THREE.Vector2(.32,.32)}),trunks=makeInst(new THREE.CylinderGeometry(.55,1,1,9),woodMat,t.trees.length),branches=makeInst(new THREE.CylinderGeometry(.28,1,1,6),woodMat,t.trees.length*5),crowns=makeInst(new THREE.SphereGeometry(1,14,10),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.9}),t.trees.length*6);
 const foliageMaterial=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,side:THREE.DoubleSide}),leaves=makeInst(leafShape(),foliageMaterial,t.trees.length*36), needles=makeInst(needleSprig(),foliageMaterial,t.trees.length*24),leafWind=windFlex(foliageMaterial,.65);
 trunks.castShadow=true;branches.castShadow=true;crowns.castShadow=true;
 const waterDetail=textureRepeat(microSurface("water"),1,1),water=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshPhysicalMaterial({color:0xffffff,vertexColors:true,roughness:.23,metalness:.08,clearcoat:.65,clearcoatRoughness:.19,normalMap:waterDetail.normalMap,normalScale:new THREE.Vector2(.28,.28),side:THREE.DoubleSide}));scene.add(water);
 const grassCells=[];for(let i=0;i<t.count;i++)if([0,1,2,3,4].includes(t.habitat[i])&&random(i,13)<.23)grassCells.push(i);
 const grassMaterial=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,side:THREE.DoubleSide}),grass=makeInst(grassTuft(37),grassMaterial,grassCells.length),grassFlex=windFlex(grassMaterial,1);
 const rocks=[];for(let i=0;i<t.count;i++)if([2,6].includes(t.habitat[i])&&random(i,27)<.052)rocks.push(i);const rockMat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,normalMap:microSurface("rock").normalMap,normalScale:new THREE.Vector2(.33,.33)}),stones=makeInst(rockShape(15,1),rockMat,rocks.length);
 const wallDetail=microSurface("plaster"),houseMaterial=brickFinish(new THREE.MeshStandardMaterial({color:0xc1b297,roughness:.95,normalMap:wallDetail.normalMap,normalScale:new THREE.Vector2(.12,.12)}),17),roofMaterial=new THREE.MeshStandardMaterial({color:0x68786a,roughness:.82,normalMap:microSurface("rock").normalMap,normalScale:new THREE.Vector2(.15,.15)}),windowMaterial=new THREE.MeshStandardMaterial({color:0x4b626a,roughness:.3}),edgeMaterial=new THREE.MeshStandardMaterial({color:0xe9dcc5,roughness:.9});
 function box(parent,w,h,d,x,y,z,material){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
 for(const b of t.buildings){const house=new THREE.Group();house.position.set(b.x,t.elevation[b.cell],b.z);scene.add(house);box(house,b.width,b.height,b.depth,0,b.height/2,0,houseMaterial);box(house,b.width+.35,.3,b.depth+.35,0,b.height+.15,0,roofMaterial);
  for(let y=1.4;y<b.height-.5;y+=2.3)for(let x=-2;x<=2;x+=2){box(house,.85,1.0,.06,x,y,b.depth/2+.035,edgeMaterial);box(house,.68,.8,.08,x,y,b.depth/2+.075,windowMaterial);box(house,.85,1,.06,x,y,-b.depth/2-.035,edgeMaterial);box(house,.68,.8,.08,x,y,-b.depth/2-.075,windowMaterial);}
  box(house,1.0,2.1,.10,0,1.05,b.depth/2+.12,roofMaterial);box(house,.86,.13,.22,0,2.2,b.depth/2+.11,edgeMaterial);for(const side of [-1,1]){box(house,b.width+.35,.14,.12,0,b.height+.02,side*(b.depth/2+.19),roofMaterial);box(house,.10,b.height,.12,side*(b.width/2-.13),b.height/2,b.depth/2+.18,roofMaterial);for(let y=1.4;y<b.height-.5;y+=2.3)for(let z=-2;z<=2;z+=2){box(house,.06,1.0,.84,side*(b.width/2+.04),y,z,edgeMaterial);box(house,.08,.80,.65,side*(b.width/2+.08),y,z,windowMaterial);}}
 }
 // World label is a small settlement sign, not stretched building geometry.
 if(t.buildings.length&&typeof document!=="undefined"){const b=t.buildings[0],c=document.createElement("canvas");c.width=512;c.height=160;const ctx=c.getContext("2d");ctx.fillStyle="#e4dbc1";ctx.fillRect(0,0,512,160);ctx.fillStyle="#354d3f";ctx.font="90px Georgia";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText("noya",256,78);const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;const sign=new THREE.Mesh(new THREE.PlaneGeometry(3.4,1.06),new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide}));sign.position.set(b.x,t.elevation[b.cell]+b.height-1,b.z+b.depth/2+.17);scene.add(sign);}
 const cloud=makeInst(new THREE.SphereGeometry(1,12,8),new THREE.MeshStandardMaterial({color:0xffffff,transparent:true,opacity:.68,depthWrite:false,roughness:1}),480);
 const snowGeo=new THREE.BufferGeometry(),snowArray=new Float32Array(2400*3);snowGeo.setAttribute("position",new THREE.BufferAttribute(snowArray,3).setUsage(THREE.DynamicDrawUsage));snowGeo.setDrawRange(0,0);const snowParticles=new THREE.Points(snowGeo,new THREE.PointsMaterial({color:0xf3f8fb,size:.075,transparent:true,opacity:.82,sizeAttenuation:true}));snowParticles.frustumCulled=false;scene.add(snowParticles);
 const rainGeo=new THREE.BufferGeometry(),rainArray=new Float32Array(2400*6);rainGeo.setAttribute("position",new THREE.BufferAttribute(rainArray,3).setUsage(THREE.DynamicDrawUsage));rainGeo.setDrawRange(0,0);const rain=new THREE.LineSegments(rainGeo,new THREE.LineBasicMaterial({color:0x7b9ca5,transparent:true,opacity:.55}));rain.frustumCulled=false;scene.add(rain);
 // Anatomical dimensions are in metres; at the overview scale animals
 // are intentionally tiny. Zoom/pan reveals the original duck and residents.
 const playback=createMotionPlayback({reduced:reducedMotion}),agentVisuals=new Map(),agentMaterial=(c)=>new THREE.MeshStandardMaterial({color:c,roughness:.88});
 const yellow=agentMaterial(0xe9b648),beak=agentMaterial(0xd88835),dark=agentMaterial(0x202a24),skin=agentMaterial(0xbd8d67),trouser=agentMaterial(0x394d58);
 const sphereGeo=new THREE.SphereGeometry(1,16,12),duckGeos={body:organicVolume("duck-body").rotateY(-Math.PI/2),head:organicVolume("duck-head").rotateY(-Math.PI/2),bill:organicVolume("bill").rotateY(-Math.PI/2),feather:organicVolume("feather").rotateY(-Math.PI/2)},footGeo=webbedFoot().rotateY(-Math.PI/2);
 function ell(parent,sx,sy,sz,x,y,z,mat,g=sphereGeo){const o=new THREE.Mesh(g,mat);o.position.set(x,y,z);o.scale.set(sx,sy,sz);parent.add(o);return o;}
 function buildAgent(a){
   const group=new THREE.Group(),limbs=[];scene.add(group);group.userData.kind=a.kind;
   if(a.kind==="duck"){
     ell(group,.14,.16,.25,0,.24,0,yellow,duckGeos.body);ell(group,.105,.12,.105,0,.43,.14,yellow,duckGeos.head);ell(group,.073,.026,.10,0,.415,.24,beak,duckGeos.bill);
     ell(group,.018,.019,.018,-.078,.45,.175,dark);ell(group,.018,.019,.018,.078,.45,.175,dark);
     ell(group,.057,.09,.16,-.12,.25,-.025,yellow,duckGeos.feather);ell(group,.057,.09,.16,.12,.25,-.025,yellow,duckGeos.feather);for(const x of [-.045,0,.045])ell(group,.035,.045,.105,x,.27,-.22,yellow,duckGeos.feather);
     for(const x of [-.07,.07]){const limb=new THREE.Group();limb.position.set(x,.12,0);ell(limb,.46,.5,.46,0,-.10,.018,beak,footGeo);group.add(limb);limbs.push(limb);}
   }else{
     const seed=Number(a.id.split("-").at(-1))||1,shirt=agentMaterial(new THREE.Color().setHSL(.13+random(seed,71)*.48,.36,.32));ell(group,.23,.36,.14,0,1.13,0,shirt);ell(group,.13,.16,.125,0,1.61,0,skin);ell(group,.132,.105,.128,0,1.69,-.015,dark);for(const x of [-.048,.048])ell(group,.014,.015,.009,x,1.64,.113,dark);ell(group,.024,.021,.035,0,1.60,.114,skin);
     for(const x of [-.105,.105]){const leg=new THREE.Group();leg.position.set(x,.79,0);ell(leg,.087,.36,.085,0,-.34,0,trouser);ell(leg,.10,.065,.145,0,-.72,.035,dark);group.add(leg);limbs.push(leg);}
     for(const x of [-.26,.26]){const arm=new THREE.Group();arm.position.set(x,1.35,0);ell(arm,.07,.26,.07,0,-.21,0,shirt);ell(arm,.065,.08,.055,0,-.46,0,skin);group.add(arm);limbs.push(arm);}
   }
   return {group,limbs,from:null,state:null,at:0,trail:[],duration:0};
 }
 function syncAgents(s){for(const a of s.agents??[]){let v=agentVisuals.get(a.id);if(!v){v=buildAgent(a);agentVisuals.set(a.id,v);v.group.position.set(a.x,a.y,a.z);v.state=a;}}}
 function poseAgents(sample){
   if(!sample)return;const prior=new Map(sample.from.agents.map(a=>[a.id,a])),next=new Map(sample.to.agents.map(a=>[a.id,a]));
   for(const [id,v] of agentVisuals){const a=next.get(id),b=prior.get(id);if(!a&&!b){v.group.visible=false;continue;}const pose=pathPose(b,a,sample.f,sample.seconds);v.group.position.set(pose.x,pose.y,pose.z);v.group.rotation.y=pose.yaw;v.group.visible=pose.alive;const swing=pose.walking&&!reducedMotion()?Math.sin(pose.distance*(a?.kind==="duck"?13:6))*.34:0;
    for(let j=0;j<v.limbs.length;j++)v.limbs[j].rotation.x=(j%2?1:-1)*swing;
   }
 }
 // Instanced representations of actual sparse cohorts, with scale in metres.
 // Tiny invertebrates remain observable via the station, not giant props.
 const wildlifeMeshes=new Map();
 function syncWildlife(s){for(const m of wildlifeMeshes.values())m.count=0;for(const q of s.wildlife??[]){
  const plant=q.role==="plant";if(plant&&q.id%2!==0||!plant&&q.height<.025)continue;
  let mesh=wildlifeMeshes.get(q.taxon);if(!mesh){mesh=makeInst(wildlifeGeometry(q.taxon,q.role),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.88,side:THREE.DoubleSide}),plant?1200:500);wildlifeMeshes.set(q.taxon,mesh);}
  const j=mesh.count;if(j>=mesh.instanceMatrix.count)continue;const [x,z]=coord(q.cell),a=x+(random(q.id,956)-.5)*.55,b=z+(random(q.id,239)-.5)*.55,y=surfaceAt(a,b),size=plant?clamp(q.height*Math.sqrt(q.count),.025,.75):clamp(q.height*.85,.01,.14);
  transform(mesh,j,a,y+(plant?0:q.aquatic?Math.min(s.water[q.cell]*.5,.10):size),b,size,size,size);mesh.setColorAt(j,new THREE.Color(q.color));mesh.count++;
 }
 for(const mesh of wildlifeMeshes.values()){mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;}
 }
 const itemVisuals=new Map();function poseItems(sample){if(!sample)return;const from=new Map(sample.from.items.map(o=>[o.id,o])),to=new Map(sample.to.items.map(o=>[o.id,o])),present=new Set([...from.keys(),...to.keys()]);for(const id of present){const a=from.get(id),b=to.get(id),o=b??a;if(!b&&sample.f>=1)continue;let obj=itemVisuals.get(id);if(!obj){obj=new THREE.Mesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshStandardMaterial({color:o.kind==="stone"?0x77716a:o.kind==="seed"?0x867647:0x8c753c,roughness:.9}));scene.add(obj);itemVisuals.set(id,obj);}obj.visible=true;let p=[o.x,o.y,o.z];
  if(b?.held){const duck=agentVisuals.get("duck-1")?.group;if(duck)p=[duck.position.x,duck.position.y+.38,duck.position.z];}
  else if(a&&b&&sample.seconds>0){const trace=b.trace??[],t=sample.f*sample.seconds;if(trace.length>1){let j=1;while(j<trace.length-1&&trace[j][0]<t)j++;const u=trace[j-1],v=trace[j],f=clamp((t-u[0])/Math.max(.00001,v[0]-u[0]),0,1);p=[u[1]+(v[1]-u[1])*f,u[2]+(v[2]-u[2])*f,u[3]+(v[3]-u[3])*f];}else p=[a.x+(b.x-a.x)*sample.f,a.y+(b.y-a.y)*sample.f,a.z+(b.z-a.z)*sample.f];}
  obj.position.set(...p);obj.scale.setScalar(o.radius);if(o.kind==="leaf")obj.scale.y*=.24;
 }for(const [id,obj] of itemVisuals)if(!present.has(id)){scene.remove(obj);obj.geometry.dispose();obj.material.dispose();itemVisuals.delete(id);}else if(!to.has(id)&&sample.f>=1)obj.visible=false;}
 let latest=null,zoom=1,angle=32,w=1,h=1,frames=0,wetCount=0,cloudTiles=[],cloudBefore=new Map(),cloudAfter=new Map(),lastCloudTime=-1;
 function coord(i){const cell=t.cellGrid[i];return [cell%t.width+.5-t.width/2,Math.floor(cell/t.width)+.5-t.height/2];}
 function surfaceAt(x,z){const w=t.width+1,c=Math.floor(x+t.width/2),r=Math.floor(z+t.height/2);if(c<0||r<0||c>=t.width||r>=t.height)return 0;const u=x+t.width/2-c,v=z+t.height/2-r,a=(r*w+c)*3+1,b=a+3,d=a+w*3,e=d+3;return u+v<=1?m.positions[a]+(m.positions[b]-m.positions[a])*u+(m.positions[d]-m.positions[a])*v:m.positions[e]+(m.positions[d]-m.positions[e])*(1-u)+(m.positions[b]-m.positions[e])*(1-v);}
 function transform(mesh,i,x,y,z,sx,sy,sz,rotation=null){dummy.position.set(x,y,z);dummy.scale.set(sx,sy,sz);dummy.quaternion.copy(rotation??identityQuat);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);}
 
 function cameraUpdate(){
   center.y=8+(surfaceAt(center.x,center.z)-8)*clamp((zoom-2)/5,0,1);const a=angle*Math.PI/180;cameraOffset.set(Math.sin(a)*750,590,Math.cos(a)*750);camera.position.copy(center).add(cameraOffset);camera.lookAt(center);
   // Constant angle-independent fit, so rotation does not alter object scale.
   const aspect=w/h,radius=Math.hypot(t.width,t.height)*.5,half=Math.max(radius*.63,radius*.94/aspect)*1.02/zoom;camera.left=-half*aspect;camera.right=half*aspect;camera.top=half;camera.bottom=-half;camera.updateProjectionMatrix();
   if(latest){const v=latest.weather.solar.vector;if(Array.isArray(v)){sun.target.position.copy(center);sun.position.set(center.x+v[0]*350,center.y+Math.max(.1,v[1])*350,center.z+v[2]*350);const span=Math.max(20,300/Math.max(1,zoom*.6));Object.assign(sun.shadow.camera,{left:-span,right:span,top:span,bottom:-span});sun.shadow.camera.updateProjectionMatrix();}}
   canvas.dataset.cameraAngle=String(angle);canvas.dataset.cameraZoom=String(zoom);
 }
 function resize(){const rect=canvas.getBoundingClientRect();if(rect.width<1||rect.height<1)return;w=Math.max(1,Math.round(rect.width));h=Math.max(1,Math.round(rect.height));renderer.setSize(w,h,false);cameraUpdate();}
 function orbit(v){angle=clamp(v,-80,80);cameraUpdate();return angle;}
 function setZoom(v){zoom=clamp(v,.65,64);cameraUpdate();return zoom;}
 function pan(dx,dz){const a=angle*Math.PI/180,scale=(camera.right-camera.left)/Math.max(1,w),right=new THREE.Vector3(Math.cos(a),0,-Math.sin(a)),front=new THREE.Vector3(Math.sin(a),0,Math.cos(a));center.addScaledVector(right,-dx*scale).addScaledVector(front,-dz*scale);center.x=clamp(center.x,-t.width*.5,t.width*.5);center.z=clamp(center.z,-t.height*.5,t.height*.5);cameraUpdate();}
 function reset(){center.set(0,8,0);angle=32;zoom=1;cameraUpdate();}
 function focusCell(i,v=32){if(!Number.isSafeInteger(i)||i<0||i>=t.count)return;const [x,z]=coord(i);center.set(x,t.elevation[i],z);zoom=clamp(v,.65,64);cameraUpdate();}
 for(let j=0;j<rocks.length;j++){const i=rocks[j],[x,z]=coord(i),r=.10+.42*random(i,91);transform(stones,j,x,surfaceAt(x,z)+r*.35,z,r,r*.65,r*.86);col.setHSL(.12,.15,.30+random(i,72)*.18);stones.setColorAt(j,col);}stones.count=rocks.length;stones.instanceMatrix.needsUpdate=true;if(stones.instanceColor)stones.instanceColor.needsUpdate=true;
 let lastTreeFrame=-1,lastAtmosphereFrame=-1;const branchAxis=new THREE.Vector3(),branchQuat=new THREE.Quaternion();
 function poseTrees(bx,bz,view,colors=false,ax=null,az=null,f=1){
  let li=0,ni=0;
  for(let j=0;j<t.trees.length;j++){const p=t.trees[j],dx=ax?(ax[j]??0)+((bx[j]??0)-(ax[j]??0))*f:bx[j]??0,dz=az?(az[j]??0)+((bz[j]??0)-(az[j]??0))*f:bz[j]??0,home=t.elevation[p.cell],v=axis.set(dx,p.height,dz),length=v.length();
   const conifer=p.kind==="conifer",live=clamp(view.treeFoliage?.[j]??view.plant[p.cell]/Math.max(.01,p.plantBaseline??view.plant[p.cell]),0,1.15),r=p.height*(conifer?.20:.26);
   quat.setFromUnitVectors(up,v.normalize());transform(trunks,j,p.x+dx*.5,home+p.height*.5,p.z+dz*.5,p.radius,length,p.radius,quat);
   for(let k=0;k<5;k++){const a=k*2.399+random(j,5),base=.42+k*.08,spread=r*(conifer?1-k*.10:.60+.09*k),top=.15+base,xx=Math.cos(a)*spread,zz=Math.sin(a)*spread;
    branchAxis.set(xx, p.height*(top-base),zz);const bl=branchAxis.length();branchQuat.setFromUnitVectors(up,branchAxis.normalize());transform(branches,j*5+k,p.x+dx*base+xx*.5,home+p.height*(base+top)*.5,p.z+dz*base+zz*.5,p.radius*.35,bl,p.radius*.35,branchQuat);}
   for(let k=0;k<6;k++){const theta=k*2.399+random(j,8),level=.59+k*.07,spread=r*(conifer?1-k*.12:.60+.08*random(j*6+k,24)),px=p.x+dx*level+Math.cos(theta)*spread*.68,pz=p.z+dz*level+Math.sin(theta)*spread*.68,py=home+p.height*level;
    transform(crowns,j*6+k,px,py,pz,spread*live,spread*(conifer?1.05:.72)*live,spread*live);
    if(colors){const autumn=view.weather.calendar.season==="autumn"&&!conifer,green=conifer?.30:autumn?.09:.27;col.setHSL(green+random(j*6+k,9)*.08,.36+.18*random(j*6+k,4),.16+.12*random(j*6+k,5));crowns.setColorAt(j*6+k,col);}
    for(let m=0;m<(conifer?4:6);m++){const rank=(k*(conifer?4:6)+m)/(conifer?24:36);if(rank>live)continue;const q=k*8+m,angle=q*2.399+random(j,19),spread2=spread*(.52+.24*random(j*31+q,7)),a=px+Math.cos(angle)*spread2,b=py+(.12+.33*random(q+j,5))*spread,c=pz+Math.sin(angle)*spread2;
     branchQuat.setFromAxisAngle(up,angle);const mesh=conifer?needles:leaves,index=conifer?ni++:li++,size=conifer?.36:.20+.11*random(j+q,7);transform(mesh,index,a,b,c,size,size,size,branchQuat);if(colors){col.setHSL(conifer?.31:view.weather.calendar.season==="autumn"?.10:.26,.48,.27+.12*random(j+q,53));mesh.setColorAt(index,col);}}
   }
  }
  trunks.count=t.trees.length;branches.count=t.trees.length*5;crowns.count=t.trees.length*6;leaves.count=li;needles.count=ni;
  for(const mesh of [trunks,branches,crowns,leaves,needles]){mesh.instanceMatrix.needsUpdate=true;if(colors&&mesh.instanceColor)mesh.instanceColor.needsUpdate=true;}
 }
 function update(s){
  latest=s;playback.ingest(s);syncAgents(s);syncWildlife(s);wetCount=0;for(let i=0;i<t.count;i++){
    const cell=t.cellGrid[i],j=cell*4,hab=t.habitat[i],depth=s.water[i]+s.ice[i],p=s.plant[i];col.copy(palette[hab]??palette[0]);if(t.garden[i])col.lerp(brown,.24);if(hab<5){const stress=clamp(1-p/Math.max(.12,hab===1?1.2:.3),0,1);col.lerp(brown,stress*.45);}const tint=.88+.22*random(i,21);col.multiplyScalar(tint);if(s.ice[i]>.005)col.lerp(iceColor,.35);col.convertLinearToSRGB();data[j]=Math.round(clamp(col.r,0,1)*255);data[j+1]=Math.round(clamp(col.g,0,1)*255);data[j+2]=Math.round(clamp(col.b,0,1)*255);data[j+3]=255;
  }texture.needsUpdate=true;const wm=buildWaterMesh(t,m,s);wetCount=wm.wetCount;water.geometry.dispose();water.geometry=new THREE.BufferGeometry();water.geometry.setAttribute("position",new THREE.BufferAttribute(wm.pos,3));water.geometry.setAttribute("uv",new THREE.BufferAttribute(wm.uv,2));water.geometry.setAttribute("color",new THREE.BufferAttribute(wm.colors,3));water.geometry.computeVertexNormals();water.frustumCulled=false;
  poseTrees(s.bendX,s.bendZ,s, true);
  let gi=0;for(const i of grassCells){if(s.water[i]>.045||s.plant[i]<.025)continue;const [x,z]=coord(i),height=clamp(Math.sqrt(s.plant[i])*.4,.05,.52);transform(grass,gi,x,surfaceAt(x,z),z,2.3,height/.24,2.3);col.setHSL(.24+random(i,10)*.05,.4,.36+random(i,11)*.13);grass.setColorAt(gi++,col);}grass.count=gi;grass.instanceMatrix.needsUpdate=true;if(grass.instanceColor)grass.instanceColor.needsUpdate=true;
  const tileSize=15,tiles=new Map();for(let i=0;i<t.count;i++)if(s.cloud[i]>.005||s.precipLiquid[i]+s.precipIce[i]>.00001){const c=t.cellGrid[i],r=Math.floor(c/t.width),x=c%t.width,key=Math.floor(x/tileSize)+Math.floor(r/tileSize)*1000,q=tiles.get(key)??{x:0,z:0,cloud:0,rain:0,snow:0,n:0};q.x+=x+.5-t.width/2;q.z+=r+.5-t.height/2;q.cloud+=s.cloud[i];q.rain+=s.precipLiquid[i];q.snow+=s.precipIce[i];q.n++;tiles.set(key,q);}
  if(s.time!==lastCloudTime){cloudBefore=lastCloudTime<0?tiles:cloudAfter;cloudAfter=tiles;lastCloudTime=s.time;}
  const daylight=clamp((s.weather.solar.cosZenith??0)*2.8,0,1);scene.background.copy(nightBg).lerp(bg,daylight);hemi.intensity=.4+2.0*daylight;sun.intensity=.07+2.7*daylight;const v=s.weather.solar.vector;if(Array.isArray(v)){sun.target.position.copy(center);sun.position.set(center.x+v[0]*350,center.y+Math.max(.1,v[1])*350,center.z+v[2]*350);}
  canvas.dataset.regionWaterCells=String(wetCount);canvas.dataset.regionTreeCount=String(t.trees.length);canvas.dataset.regionCells=String(t.count);canvas.dataset.regionCloudTiles=String(cloud.count);canvas.dataset.auditPassed=String(s.audit.ok);canvas.dataset.regionTime=String(s.time);canvas.dataset.regionAgents=String((s.agents??[]).filter(a=>a.alive).length);canvas.dataset.regionItems=String(s.items?.length??0);canvas.dataset.regionRichness=String(s.diversity?.richness??0);canvas.dataset.regionCohorts=String(s.audit.physical.diversity?.cohorts??0);
 }
 function atmosphereFrame(sample){
  if(!latest)return;
  const f=sample?.intervalF??1,time=sample?.time??latest.time,keys=new Set([...cloudBefore.keys(),...cloudAfter.keys()]);let ci=0,nr=0,ns=0;cloudTiles=[];
  for(const key of keys){
   const a=cloudBefore.get(key),b=cloudAfter.get(key),v=b??a,lerp=(k)=>(a?.[k]??0)*(1-f)+(b?.[k]??0)*f,x=v.x/v.n,z=v.z/v.n,density=clamp(lerp("cloud")/v.n,0,1),rainfall=lerp("rain"),snowfall=lerp("snow");
   if(density>.001&&ci<cloud.instanceMatrix.count){const width=4+7*Math.sqrt(density),thickness=(1.5+3*density)*clamp(density*12,0,1);
    transform(cloud,ci,x,50+5*random(key,30),z,width,thickness,width*.78);col.setRGB(.76-.30*density,.80-.27*density,.85-.22*density);cloud.setColorAt(ci++,col);}
   if(rainfall+snowfall<1e-6)continue;cloudTiles.push({x,z,rainfall,snowfall});
   for(const [amount,isSnow] of [[rainfall,false],[snowfall,true]]){if(amount<=1e-6)continue;
    const count=Math.min(14,Math.max(1,Math.round(amount*15))),speed=isSnow?1.3:7,travel=50/speed;
    for(let k=0;k<count;k++){const seed=key*47+k,phase=time/travel+random(seed,78),spawn=Math.floor(phase),fraction=phase-spawn,spawnSeed=(Math.imul(seed,31)^Math.imul(spawn,0x9e3779b1))|0;
     const drift=travel*fraction*.32,px=x+(random(spawnSeed,28)-.5)*12+(latest.weather.windX||0)*drift,pz=z+(random(spawnSeed,32)-.5)*12+(latest.weather.windZ||0)*drift;
     const groundY=surfaceAt(px,pz),y=50+5*random(key,30)-50*fraction;if(y<groundY+.02)continue;
     if(isSnow&&ns<2400){snowArray.set([px,y,pz],ns*3);ns++;}
     else if(!isSnow&&nr<2400){rainArray.set([px,y,pz,px-(latest.weather.windX||0)*.08,y+.65,pz-(latest.weather.windZ||0)*.08],nr*6);nr++;}
    }
   }
  }
  cloud.count=ci;cloud.instanceMatrix.needsUpdate=true;if(cloud.instanceColor)cloud.instanceColor.needsUpdate=true;
  rainGeo.setDrawRange(0,nr*2);rainGeo.attributes.position.needsUpdate=true;snowGeo.setDrawRange(0,ns);snowGeo.attributes.position.needsUpdate=true;
  canvas.dataset.regionCloudTiles=String(ci);
 }
 function render(now=performance.now()){const p=playback.sample(now);const displayTime=p?.time??latest?.time??0;if(now-lastAtmosphereFrame>25||lastAtmosphereFrame<0||reducedMotion()){atmosphereFrame(p);lastAtmosphereFrame=now;}poseAgents(p);poseItems(p);if(p&&latest&&now-lastTreeFrame>33){poseTrees(p.to.bendX,p.to.bendZ,latest,false,p.from.bendX,p.from.bendZ,p.f);lastTreeFrame=now;}if(latest){const wx=latest.weather.windX||0,wz=latest.weather.windZ||0;for(const v of [leafWind,grassFlex]){v.clock.value=displayTime;v.wind.value.set(wx,wz);}waterDetail.normalMap.offset.set(displayTime*wx*.025,displayTime*wz*.025);}if(p){canvas.dataset.presentationTime=String(p.time);canvas.dataset.motionPlaying=String(p.playing);canvas.dataset.motionPending=String(playback.pending);}renderer.render(scene,camera);frames++;canvas.dataset.renderedFrames=String(frames);canvas.dataset.drawCalls=String(renderer.info.render.calls);canvas.dataset.triangles=String(renderer.info.render.triangles);}
 function pick(clientX,clientY){const rect=canvas.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((clientX-rect.left)/rect.width*2-1,-(clientY-rect.top)/rect.height*2+1),camera);const hit=ray.intersectObject(ground)[0];if(!hit)return null;const c=Math.floor(hit.point.x+t.width/2),r=Math.floor(hit.point.z+t.height/2),id=t.ids[r*t.width+c];return id>=0?id:null;}
 function dispose(){scene.traverse(o=>{o.geometry?.dispose();if(o.material){o.material.map?.dispose();o.material.dispose();}});texture.dispose();renderer.dispose();}
 resize();return {resize,orbit,setZoom,pan,reset,focusCell,update,render,pick,dispose,setPaused:value=>playback.setPaused(value),get angle(){return angle;},get zoom(){return zoom;},get renderer(){return renderer;}};
}
