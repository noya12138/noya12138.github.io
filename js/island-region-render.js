// Rendering only: physically sized terrain/objects in metres with immutable
// worker snapshots. A shared-corner mesh preserves all 1 m land cells. LOD is
// visual (instancing and texture); never reduces the simulation resolution.
import * as THREE from "../vendor/three/three.module.js";
import {microSurface,textureRepeat,rockShape,grassTuft,leafShape,needleSprig,organicVolume,webbedFoot,brickFinish,windFlex,seededRandom,wildlifeGeometry} from "./island-region-detail.js?v=0.0.3.0";
import {createRegionalOptics} from "./island-region-optics.js?v=0.0.3.0";
import {createDetailedRegionalVegetation} from "./island-region-vegetation-visual.js?v=0.0.3.0";
import {createRegionalResidentVisual} from "./island-region-people-detail.js?v=0.0.3.0";
import {createMotionPlayback,pathPose} from "./island-region-playback.js?v=0.0.3.0";
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),random=(i,s=1)=>{let n=Math.imul(i+17,2654435761)^s;n=Math.imul(n^(n>>>15),1597334677);return ((n^(n>>>16))>>>0)/4294967296;};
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
export function smoothWaterNormals(positions){
 // Same reconstructed hydraulic heads share normals across triangle/cell
 // edges. This is shading continuity, not a modification of water volume.
 const n=new Float32Array(positions.length),groups=new Map(),keys=new Array(positions.length/3);
 const key=i=>[positions[i],positions[i+1],positions[i+2]].map(v=>Math.round(v*1e5)).join(":");
 for(let i=0;i<positions.length;i+=9){
  const ax=positions[i+3]-positions[i],ay=positions[i+4]-positions[i+1],az=positions[i+5]-positions[i+2],bx=positions[i+6]-positions[i],by=positions[i+7]-positions[i+1],bz=positions[i+8]-positions[i+2];
  const normal=[ay*bz-az*by,az*bx-ax*bz,ax*by-ay*bx];if(normal[1]<0)for(let j=0;j<3;j++)normal[j]=-normal[j];
  for(let j=i;j<i+9;j+=3){const k=key(j);keys[j/3]=k;const q=groups.get(k)??[0,0,0];for(let a=0;a<3;a++)q[a]+=normal[a];groups.set(k,q);}
 }
 for(let i=0;i<n.length;i+=3){const q=groups.get(keys[i/3]),d=Math.hypot(...q);n.set(d?q.map(v=>v/d):[0,1,0],i);}
 return n;
}
// Group exactly identical rigid boxes, never simplify dimensions, vertices,
// UVs, normals, materials or shadows. Translation-only instance matrices
// preserve each original model geometry and allow per-pass frustum culling.
export function batchRepeatedBoxes(parent,objects){
 const groups=new Map(),matrix=new THREE.Matrix4(),result=[];
 for(const o of objects){
  if(!o.isMesh||o.isInstancedMesh||o.geometry?.type!=="BoxGeometry"||Array.isArray(o.material)||!o.visible){result.push(o);continue;}
  const p=o.geometry.parameters,key=[o.material.uuid,p.width,p.height,p.depth,p.widthSegments,p.heightSegments,p.depthSegments,o.castShadow,o.receiveShadow].join(":");
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(o);
 }
 for(const members of groups.values()){
  if(members.length===1){result.push(members[0]);continue;}
  const first=members[0],batch=new THREE.InstancedMesh(first.geometry,first.material,members.length);batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow;
  for(let i=0;i<members.length;i++){const o=members[i];o.updateMatrix();matrix.copy(o.matrix);batch.setMatrixAt(i,matrix);parent.remove(o);if(o.geometry!==first.geometry)o.geometry.dispose();}
  batch.instanceMatrix.needsUpdate=true;batch.computeBoundingSphere();parent.add(batch);result.push(batch);
 }
 return result;
}
// Numeric field equality compares the actual renderer inputs, not a rounded
// threshold. A no-op configure/save snapshot cannot trigger redundant work.
export function exactFieldEqual(a,b){if(a===b)return true;if(!a||!b||a.length!==b.length)return false;for(let i=0;i<a.length;i++)if(!Object.is(a[i],b[i]))return false;return true;}
// Surface probes at the centre and +/- 0.4 m stay inside one 1 m
// terrain cell. Invalidate a cached turf slope iff one of its four exact
// reconstructed corner elevations changed.
export function changedCornerCells(t,before,after){
 const result=new Uint8Array(t.count),w=t.width+1;
 for(let i=0;i<t.count;i++){const cell=t.cellGrid[i],r=Math.floor(cell/t.width),c=cell%t.width,a=(r*w+c)*3+1,b=a+3,d=a+w*3,e=d+3;
  if(!Object.is(before[a],after[a])||!Object.is(before[b],after[b])||!Object.is(before[d],after[d])||!Object.is(before[e],after[e]))result[i]=1;
 }return result;
}
function meshGeometry(p,idx,uv){const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.BufferAttribute(p,3));if(uv)g.setAttribute("uv",new THREE.BufferAttribute(uv,2));g.setIndex(new THREE.BufferAttribute(idx,1));g.computeVertexNormals();return g;}
export function createRegionRenderer(canvas,t,{reducedMotion=()=>false}={}){
 const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:"high-performance"});renderer.setPixelRatio(Math.min(1.6,devicePixelRatio||1));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.13;
 const gl=renderer.getContext(),debug=gl.getExtension("WEBGL_debug_renderer_info"),device=debug?String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)):"";canvas.dataset.gpuAcceleration=device?(/swiftshader|llvmpipe|software|warp|basic render/i.test(device)?"software":"hardware"):"unknown";canvas.dataset.islandLayout="regional";canvas.dataset.environmentCells=String(t.count);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
 const scene=new THREE.Scene(),bg=new THREE.Color("#e7ece2"),nightBg=new THREE.Color("#273845");scene.background=bg.clone();const camera=new THREE.OrthographicCamera(-300,300,200,-200,.1,2800),center=new THREE.Vector3(0,8,0),cameraOffset=new THREE.Vector3();
 const hemi=new THREE.HemisphereLight(0xe9f2e6,0x726550,2.5),sun=new THREE.DirectionalLight(0xffedcb,3.0);sun.position.set(200,400,150);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-300,right:300,top:300,bottom:-300,near:1,far:1000});sun.shadow.bias=-.0003;scene.add(hemi,sun,sun.target);
 // A full-region shadow map is expensive at 1 m scale; terrain normals
 // and physically positioned sun provide continuous directional shading.
 const data=new Uint8Array(t.width*t.height*4),texture=new THREE.DataTexture(data,t.width,t.height,THREE.RGBAFormat);texture.colorSpace=THREE.SRGBColorSpace;texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearFilter;texture.needsUpdate=true;
 let m=buildRegionMesh(t);const groundDetail=textureRepeat(microSurface("soil"),t.width/2,t.height/2),ground=new THREE.Mesh(meshGeometry(m.positions,m.indices,m.uv),new THREE.MeshStandardMaterial({map:texture,normalMap:groundDetail.normalMap,roughnessMap:groundDetail.roughnessMap,roughness:.96,normalScale:new THREE.Vector2(.28,.28)}));ground.material.onBeforeCompile=shader=>{shader.uniforms.regionDetail={value:groundDetail.map};shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nvarying vec2 regionDetailUv;").replace("#include <begin_vertex>","#include <begin_vertex>\nregionDetailUv=position.xz*.8;");shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nvarying vec2 regionDetailUv;uniform sampler2D regionDetail;").replace("#include <map_fragment>","#include <map_fragment>\ndiffuseColor.rgb*=mix(vec3(.86),vec3(1.08),texture2D(regionDetail,regionDetailUv).rgb);");};ground.material.customProgramCacheKey=()=>"regional-layered-ground";ground.receiveShadow=true;scene.add(ground);const skirt=new THREE.Mesh(meshGeometry(m.skirts,m.skirtIndices),new THREE.MeshStandardMaterial({color:0x887856,roughness:1,side:THREE.DoubleSide}));scene.add(skirt);
 const identityQuat=new THREE.Quaternion(),dummy=new THREE.Object3D(),quat=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0),axis=new THREE.Vector3(),col=new THREE.Color();
 const makeInst=(geo,mat,n)=>{const mesh=new THREE.InstancedMesh(geo,mat,Math.max(1,n));mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.count=0;mesh.frustumCulled=false;scene.add(mesh);return mesh;};
 const waterDetail=textureRepeat(microSurface("water"),1,1),water=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshPhysicalMaterial({color:0xffffff,vertexColors:true,roughness:.23,metalness:.08,clearcoat:.65,clearcoatRoughness:.19,normalMap:waterDetail.normalMap,normalScale:new THREE.Vector2(.28,.28),side:THREE.DoubleSide}));scene.add(water);
 const rocks=[];for(let i=0;i<t.count;i++)if([2,6].includes(t.habitat[i])&&random(i,27)<.052)rocks.push(i);const rockMat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,normalMap:microSurface("rock").normalMap,normalScale:new THREE.Vector2(.33,.33)}),stones=makeInst(rockShape(15,1),rockMat,rocks.length);
 const wallDetail=microSurface("plaster"),houseViews=[],makeWall=()=>brickFinish(new THREE.MeshStandardMaterial({color:0xc1b297,roughness:.95,normalMap:wallDetail.normalMap,normalScale:new THREE.Vector2(.12,.12)}),17),roofMaterial=new THREE.MeshStandardMaterial({color:0x68786a,roughness:.82,normalMap:microSurface("rock").normalMap,normalScale:new THREE.Vector2(.15,.15)}),windowMaterial=new THREE.MeshStandardMaterial({color:0x4b626a,roughness:.3}),edgeMaterial=new THREE.MeshStandardMaterial({color:0xe9dcc5,roughness:.9});
 function box(parent,w,h,d,x,y,z,material){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
 for(const [index,b] of t.buildings.entries()){
  const house=new THREE.Group(),houseMaterial=makeWall(),roofMat=roofMaterial.clone(),windowMat=windowMaterial.clone();house.position.set(b.x,t.elevation[b.cell],b.z);scene.add(house);box(house,b.width,b.height,b.depth,0,b.height/2,0,houseMaterial);box(house,b.width+.35,.30,b.depth+.35,0,b.height+.15,0,roofMat);
  // All dimensional details remain attached to the same physical building
  // and tilted roof plane used by the contact solver.
  for(let x=-b.width/2+.16;x<b.width/2;x+=.22)box(house,.040,.035,b.depth+.30,x,b.height+.314,0,roofMat);
  for(let y=1.4;y<b.height-.5;y+=2.3)for(let x=-2;x<=2;x+=2){for(const side of [-1,1]){box(house,.85,1,.055,x,y,side*(b.depth/2+.034),edgeMaterial);box(house,.68,.8,.065,x,y,side*(b.depth/2+.075),windowMat);box(house,.04,.80,.082,x,y,side*(b.depth/2+.084),edgeMaterial);box(house,.68,.04,.082,x,y,side*(b.depth/2+.084),edgeMaterial);box(house,.96,.10,.18,x,y-.54,side*(b.depth/2+.088),edgeMaterial);}}
  box(house,1,2.1,.10,0,1.05,b.depth/2+.12,roofMat);box(house,.86,.13,.22,0,2.2,b.depth/2+.11,edgeMaterial);box(house,.08,.08,.045,.35,1.05,b.depth/2+.19,edgeMaterial);
  for(const side of [-1,1]){box(house,b.width+.35,.14,.12,0,b.height+.02,side*(b.depth/2+.19),roofMat);box(house,.10,b.height,.12,side*(b.width/2-.13),b.height/2,b.depth/2+.18,roofMat);for(let y=1.4;y<b.height-.5;y+=2.3)for(let z=-2;z<=2;z+=2){box(house,.06,1,.84,side*(b.width/2+.04),y,z,edgeMaterial);box(house,.08,.80,.65,side*(b.width/2+.08),y,z,windowMat);box(house,.08,.8,.04,side*(b.width/2+.086),y,z,edgeMaterial);box(house,.08,.04,.65,side*(b.width/2+.086),y,z,edgeMaterial);}}
  batchRepeatedBoxes(house,house.children.slice());
  const cracks=[],fractureMaterial=new THREE.LineBasicMaterial({color:0x665a4d,transparent:true,opacity:.8});for(let j=0;j<12;j++){
   const side=j%2?1:-1,x=(random(index*23+j,13)-.5)*(b.width-.3),z=side*(b.depth/2+.009),y=b.height*(.2+.65*random(index*23+j,17)),vertices=[];let ax=x,ay=y;
   for(let k=0;k<8;k++){const bx=clamp(ax+(random(index*149+j*8+k,24)-.5)*.23,-b.width/2+.02,b.width/2-.02),by=clamp(ay-.16-random(index*149+j*8+k,73)*.13,.05,b.height-.02);vertices.push(ax,ay,z,bx,by,z);ax=bx;ay=by;}
   const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));const crack=new THREE.LineSegments(geo,fractureMaterial);crack.visible=false;house.add(crack);cracks.push(crack);
  }
  const snow=box(house,b.width+.29,1,b.depth+.29,0,b.height+.35,0,new THREE.MeshStandardMaterial({color:0xe8f3f3,roughness:.94}));snow.visible=false;
  houseViews.push({house,wall:houseMaterial,roof:roofMat,window:windowMat,cracks,snow,panels:[],base:b});
 }
 function updateBuildings(s){for(const [j,v] of houseViews.entries()){const q=s.buildingStates?.[j];if(!q)continue;const {house,wall,roof,window,cracks,snow,base}=v;
  if(!v.panels.length&&q.panelOffsets?.length){const panelMaterial=new THREE.MeshStandardMaterial({color:0x283d56,metalness:.58,roughness:.25});for(const [x,z] of q.panelOffsets)v.panels.push(box(house,.9,.016,.9,x,base.height+.308,z,panelMaterial));v.panels=batchRepeatedBoxes(house,v.panels);}
  window.emissive.set(0xf4c06b);window.emissiveIntensity=(q.lightingLevel??0)*1.6;
  house.position.y=q.baseElevation;house.rotation.set(q.tiltX??0,0,q.tiltZ??0,"XYZ");const wet=clamp(q.wallSaturation??0),rust=clamp(q.corrosion??0);
  wall.color.set(0xc1b297).lerp(new THREE.Color(0x786b54),wet*.60);wall.roughness=.95-wet*.30;roof.color.set(0x68786a).lerp(new THREE.Color(0x93674e),rust*.65);
  for(let k=0;k<cracks.length;k++){cracks[k].visible=(q.crack??0)>(k+.20)/cracks.length;cracks[k].geometry.setDrawRange(0,Math.max(2,Math.floor(clamp((q.crack??0)*cracks.length-k)*8)*2));}
  const d=(q.roofSnow??0)/Math.max(1,(base.width+.3)*(base.depth+.3)*210);snow.visible=d>.002;snow.scale.y=Math.max(.002,d);snow.position.y=base.height+.30+d*.5;
 }}
 // Architectural relief letterwork, not a flat billboard. It remains
 // mounted to the mechanically supported current settlement, at true scale.
 if(t.buildings.length){
  const b=t.buildings[0],house=houseViews[0].house;box(house,3.6,1.10,.09,0,b.height-1,b.depth/2+.08,edgeMaterial);
  const ink=new THREE.MeshStandardMaterial({color:0x354d3f,roughness:.82}),outline=points=>{const shape=new THREE.Shape();shape.moveTo(...points[0]);for(const v of points.slice(1))shape.lineTo(...v);shape.closePath();return shape;},ring=()=>{const shape=new THREE.Shape();shape.absellipse(.40,.47,.39,.45,0,Math.PI*2,false,0);const hole=new THREE.Path();hole.absellipse(.40,.47,.21,.28,0,Math.PI*2,true,0);shape.holes.push(hole);return shape;},letters=[
   [outline([[0,0],[0,.92],[.18,.92],[.18,.76],[.39,.92],[.62,.89],[.76,.69],[.76,0],[.56,0],[.56,.65],[.42,.75],[.18,.62],[.18,0]])],
   [ring()],
   [outline([[.01,.92],[.23,.92],[.43,.40],[.64,.92],[.84,.92],[.39,-.24],[.17,-.24],[.32,.15]])],
   [ring(),outline([[.62,0],[.62,.92],[.80,.92],[.80,0]])]];
  for(let j=0;j<letters.length;j++)for(const shape of letters[j]){const o=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:.05,bevelEnabled:false,curveSegments:24}),ink);o.scale.setScalar(.82);o.position.set(-1.49+j*.78,b.height-1-.30,b.depth/2+.135);o.castShadow=true;o.receiveShadow=true;house.add(o);}
 }
 // Anatomical dimensions are in metres; at the overview scale animals
 // are intentionally tiny. Zoom/pan reveals the original duck and residents.
 const playback=createMotionPlayback({reduced:reducedMotion}),agentVisuals=new Map(),agentMaterial=(c)=>new THREE.MeshStandardMaterial({color:c,roughness:.88});
 const yellow=agentMaterial(0xe9b648),beak=agentMaterial(0xd88835),dark=agentMaterial(0x202a24),skin=agentMaterial(0xbd8d67),trouser=agentMaterial(0x394d58);
 const sphereGeo=new THREE.SphereGeometry(1,16,12),duckGeos={body:organicVolume("duck-body").rotateY(-Math.PI/2),head:organicVolume("duck-head").rotateY(-Math.PI/2),bill:organicVolume("bill").rotateY(-Math.PI/2),feather:organicVolume("feather").rotateY(-Math.PI/2)},footGeo=webbedFoot().rotateY(-Math.PI/2);
 function ell(parent,sx,sy,sz,x,y,z,mat,g=sphereGeo){const o=new THREE.Mesh(g,mat);o.position.set(x,y,z);o.scale.set(sx,sy,sz);parent.add(o);return o;}
 function buildAgent(a){
   if(a.kind==="resident")return createRegionalResidentVisual(scene,a,t);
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
   for(const [id,v] of agentVisuals){const a=next.get(id),b=prior.get(id);if(!a&&!b){v.group.visible=false;continue;}const pose=pathPose(b,a,sample.f,sample.seconds);if(v.pose){v.pose(pose,a??b,latest,reducedMotion());continue;}v.group.position.set(pose.x,pose.y,pose.z);v.group.rotation.y=pose.yaw;v.group.visible=pose.alive;const swing=pose.walking&&!reducedMotion()?Math.sin(pose.distance*(a?.kind==="duck"?13:6))*.34:0;
    for(let j=0;j<v.limbs.length;j++)v.limbs[j].rotation.x=(j%2?1:-1)*swing;
   }
 }
 // Instanced representations of actual sparse cohorts, with scale in metres.
 // Tiny invertebrates remain observable via the station, not giant props.
 // Spatial tiles retain every original cohort transform/material/geometry.
 // Three's conservative per-object sphere test is applied independently by
 // the main, shadow and reflection cameras; unlike a distance/LOD rule it
 // never removes geometry that projects into a render pass.
 const wildlifeMeshes=new Map(),wildlifeAssets=new Map(),wildlifeTile=64;
 function syncWildlife(s){const taxa=new Map();for(const q of s.wildlife??[]){const season=s.weather.calendar.season,flower=q.taxon==="forb"&&(season==="spring"||season==="summer")&&s.temp[q.cell]>5&&(q.shootC??0)>.20*q.C,taxon=q.taxon==="forb"?(flower?"forbFlower":"forbFoliage"):q.taxon,cell=t.cellGrid[q.cell],tileX=Math.floor((cell%t.width)/wildlifeTile),tileZ=Math.floor(Math.floor(cell/t.width)/wildlifeTile),key=taxon+":"+tileX+":"+tileZ;
  if(!taxa.has(key))taxa.set(key,{taxon,cohorts:[]});taxa.get(key).cohorts.push(q);}
  for(const mesh of wildlifeMeshes.values()){mesh.count=0;mesh.visible=false;}
  let instances=0;
  for(const [key,{taxon,cohorts}] of taxa){let mesh=wildlifeMeshes.get(key);if(!mesh||mesh.instanceMatrix.count<cohorts.length){if(mesh){scene.remove(mesh);mesh.dispose();}let assets=wildlifeAssets.get(taxon);if(!assets){const geo=wildlifeGeometry(taxon,cohorts[0].role);assets={geo,mat:new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:!!geo.attributes.color,roughness:.88,side:THREE.DoubleSide})};wildlifeAssets.set(taxon,assets);}
   mesh=makeInst(assets.geo,assets.mat,Math.max(16,Math.ceil(cohorts.length*1.25)));mesh.frustumCulled=true;wildlifeMeshes.set(key,mesh);}
   mesh.visible=true;for(const q of cohorts){const plant=q.role==="plant";const j=mesh.count,[x,z]=coord(q.cell),a=x+(random(q.id,956)-.5)*.55,b=z+(random(q.id,239)-.5)*.55,y=surfaceAt(a,b),size=plant?clamp(q.height*Math.sqrt(q.count)*Math.sqrt(clamp((q.shootC??q.C??1)/Math.max(1e-9,q.C??1),.02,1)),.025,.75):clamp(q.height*.85,.001,.14);transform(mesh,j,a,y+(plant?0:q.aquatic?Math.min(s.water[q.cell]*.5,.10):size),b,size,size,size);mesh.setColorAt(j,new THREE.Color(plant&&mesh.geometry.attributes.color?0xffffff:q.color));mesh.count++;}
   mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();mesh.boundingSphere.radius+=.0001;instances+=mesh.count;
  }
  canvas.dataset.wildlifeInstances=String(instances);canvas.dataset.wildlifeTiles=String(taxa.size);
 }
 const itemVisuals=new Map();function poseItems(sample){if(!sample)return;const from=new Map(sample.from.items.map(o=>[o.id,o])),to=new Map(sample.to.items.map(o=>[o.id,o])),present=new Set([...from.keys(),...to.keys()]);for(const id of present){const a=from.get(id),b=to.get(id),o=b??a;if(!b&&sample.f>=1)continue;let obj=itemVisuals.get(id);if(!obj){obj=new THREE.Mesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshStandardMaterial({color:o.kind==="stone"?0x77716a:o.kind==="seed"?0x867647:0x8c753c,roughness:.9}));scene.add(obj);itemVisuals.set(id,obj);}obj.visible=true;let p=[o.x,o.y,o.z];
  if(b?.held){const duck=agentVisuals.get("duck-1")?.group;if(duck)p=[duck.position.x,duck.position.y+.38,duck.position.z];}
  else if(a&&b&&sample.seconds>0){const trace=b.trace??[],t=sample.f*sample.seconds;if(trace.length>1){let j=1;while(j<trace.length-1&&trace[j][0]<t)j++;const u=trace[j-1],v=trace[j],f=clamp((t-u[0])/Math.max(.00001,v[0]-u[0]),0,1);p=[u[1]+(v[1]-u[1])*f,u[2]+(v[2]-u[2])*f,u[3]+(v[3]-u[3])*f];}else p=[a.x+(b.x-a.x)*sample.f,a.y+(b.y-a.y)*sample.f,a.z+(b.z-a.z)*sample.f];}
  obj.position.set(...p);if(o.axes?.length===3)obj.scale.set(...o.axes);else obj.scale.set(o.radius,o.radius,o.radius);
  const moist=clamp(o.moisture??0),frozen=clamp((o.iceKg??0)/Math.max(1e-9,(o.waterKg??0)+(o.iceKg??0)));obj.material.roughness=clamp(o.roughness??.9,.12,1);obj.material.color.set(o.kind==="stone"?0x77716a:o.kind==="seed"?0x867647:o.kind==="fruit"?0x9d5d3c:o.kind==="flower"?0xcfa849:0x8c753c).multiplyScalar(1-.30*moist).lerp(iceColor,.45*frozen);
 }for(const [id,obj] of itemVisuals)if(!present.has(id)){scene.remove(obj);obj.geometry.dispose();obj.material.dispose();itemVisuals.delete(id);}else if(!to.has(id)&&sample.f>=1)obj.visible=false;}
 let latest=null,zoom=1,angle=32,w=1,h=1,frames=0,wetCount=0;
 function coord(i){const cell=t.cellGrid[i];return [cell%t.width+.5-t.width/2,Math.floor(cell/t.width)+.5-t.height/2];}
 function surfaceAt(x,z){const w=t.width+1,c=Math.floor(x+t.width/2),r=Math.floor(z+t.height/2);if(c<0||r<0||c>=t.width||r>=t.height)return 0;const u=x+t.width/2-c,v=z+t.height/2-r,a=(r*w+c)*3+1,b=a+3,d=a+w*3,e=d+3;return u+v<=1?m.positions[a]+(m.positions[b]-m.positions[a])*u+(m.positions[d]-m.positions[a])*v:m.positions[e]+(m.positions[d]-m.positions[e])*(1-u)+(m.positions[b]-m.positions[e])*(1-v);}
 function transform(mesh,i,x,y,z,sx,sy,sz,rotation=null){dummy.position.set(x,y,z);dummy.scale.set(sx,sy,sz);dummy.quaternion.copy(rotation??identityQuat);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);}
 
 function cameraUpdate(){
   center.y=8+(surfaceAt(center.x,center.z)-8)*clamp((zoom-2)/5,0,1);const a=angle*Math.PI/180;// Bring the observer nearer at close zoom without changing the orthographic scale or angle.
   const approach=Math.min(1,Math.max(.018,1/zoom));cameraOffset.set(Math.sin(a)*750*approach,590*approach,Math.cos(a)*750*approach);camera.position.copy(center).add(cameraOffset);camera.lookAt(center);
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
 function updateRocks(){for(let j=0;j<rocks.length;j++){const i=rocks[j],[x,z]=coord(i),r=.10+.42*random(i,91);transform(stones,j,x,surfaceAt(x,z)+r*.35,z,r,r*.65,r*.86);col.setHSL(.12,.15,.30+random(i,72)*.18);stones.setColorAt(j,col);}stones.count=rocks.length;stones.instanceMatrix.needsUpdate=true;if(stones.instanceColor)stones.instanceColor.needsUpdate=true;}
 updateRocks();
 const vegetation=createDetailedRegionalVegetation({scene,terrain:t,surfaceAt});
 const optics=createRegionalOptics({renderer,scene,camera,terrain:t,ground,water,hemi,sun,center,surfaceAt});
 let geometryRevision=t.geometryRevision??0,lastTreeFrame=-1,lastAtmosphereFrame=-1,lastWaterSnapshot=null,lastShadowInputs=null,lastTreePose=null,treePoseRevision=0;
 function updateTerrain(s){if(!s.elevation||s.geometryRevision===geometryRevision)return false;geometryRevision=s.geometryRevision;t.geometryRevision=geometryRevision;
  if(exactFieldEqual(t.elevation,s.elevation))return false;
  const prior=m.positions;t.elevation.set(s.elevation);m=buildRegionMesh(t);const terrainCells=changedCornerCells(t,prior,m.positions);
  // Terrain topology is constant; only the actual vertices and exact
  // originally computed normals need refreshing. No geometry/index/UV churn.
  for(const [obj,positions] of [[ground,m.positions],[skirt,m.skirts]]){const a=obj.geometry.attributes.position;a.array.set(positions);a.needsUpdate=true;obj.geometry.computeVertexNormals();if(obj.geometry.boundingSphere)obj.geometry.computeBoundingSphere();if(obj.geometry.boundingBox)obj.geometry.computeBoundingBox();}
  updateRocks();return terrainCells;
 }
 function update(s){
  latest=s;playback.ingest(s);const terrainChanged=updateTerrain(s);updateBuildings(s);syncAgents(s);syncWildlife(s);let textureChanged=false;for(let i=0;i<t.count;i++){
    const cell=t.cellGrid[i],j=cell*4,hab=t.habitat[i],depth=s.water[i]+s.ice[i],p=s.plant[i];col.copy(palette[hab]??palette[0]);if(t.garden[i])col.lerp(brown,.24);if(hab<5){const stress=clamp(1-p/Math.max(.12,hab===1?1.2:.3),0,1);col.lerp(brown,stress*.45);}const tint=.88+.22*random(i,21);col.multiplyScalar(tint);if(s.ice[i]>.005)col.lerp(iceColor,.35);col.convertLinearToSRGB();const r=Math.round(clamp(col.r,0,1)*255),g=Math.round(clamp(col.g,0,1)*255),b=Math.round(clamp(col.b,0,1)*255);if(data[j]!==r||data[j+1]!==g||data[j+2]!==b||data[j+3]!==255){data[j]=r;data[j+1]=g;data[j+2]=b;data[j+3]=255;textureChanged=true;}
  }if(textureChanged)texture.needsUpdate=true;
  if(terrainChanged||!lastWaterSnapshot||!["water","ice","turbidity"].every(k=>exactFieldEqual(lastWaterSnapshot[k],s[k]))){
   const wm=buildWaterMesh(t,m,s),normal=smoothWaterNormals(wm.pos);wetCount=wm.wetCount;
   const sets={position:[wm.pos,3],uv:[wm.uv,2],color:[wm.colors,3],normal:[normal,3]};
   if(water.geometry.attributes.position?.array.length!==wm.pos.length){water.geometry.dispose();water.geometry=new THREE.BufferGeometry();}
   // Reuse buffers when topology size remains identical; compare actual
   // Float32 values to avoid uploads on unchanged geometry/colours.
   for(const [name,[values,size]] of Object.entries(sets)){const a=water.geometry.attributes[name];if(!a)water.geometry.setAttribute(name,new THREE.BufferAttribute(values,size).setUsage(THREE.DynamicDrawUsage));else if(!exactFieldEqual(a.array,values)){a.array.set(values);a.needsUpdate=true;}}
   water.geometry.computeBoundingSphere();water.frustumCulled=true;
  }lastWaterSnapshot=s;
  vegetation.update(s,{terrainChanged:!!terrainChanged,terrainCells:terrainChanged||null});vegetation.poseTrees(s.bendX,s.bendZ,s);lastTreePose=null;treePoseRevision++;
  const stats=vegetation.stats();for(const [k,v] of Object.entries(stats))canvas.dataset["vegetation"+k[0].toUpperCase()+k.slice(1)]=String(v);
  optics.update(s);
  canvas.dataset.regionWaterCells=String(wetCount);canvas.dataset.regionTreeCount=String(s.audit.physical.trees.liveTrees);canvas.dataset.regionCells=String(t.count);canvas.dataset.regionCloudTiles=String(optics.stats().cloudTiles);canvas.dataset.auditPassed=String(s.audit.ok);canvas.dataset.regionTime=String(s.time);canvas.dataset.regionAgents=String((s.agents??[]).filter(a=>a.alive).length);canvas.dataset.regionItems=String(s.items?.length??0);canvas.dataset.regionRichness=String(s.diversity?.richness??0);canvas.dataset.regionCohorts=String(s.audit.physical.diversity?.cohorts??0);
 }
 function render(now=performance.now()){const p=playback.sample(now);const displayTime=p?.time??latest?.time??0;poseAgents(p);poseItems(p);if(p&&latest&&now-lastTreeFrame>33){const key=[p.from.bendX,p.from.bendZ,p.to.bendX,p.to.bendZ,p.f];if(!lastTreePose||key.some((v,i)=>v!==lastTreePose[i])){vegetation.poseTrees(p.to.bendX,p.to.bendZ,latest,p.from.bendX,p.from.bendZ,p.f);lastTreePose=key;treePoseRevision++;}lastTreeFrame=now;}if(latest){const wx=latest.weather.windX||0,wz=latest.weather.windZ||0;vegetation.setWind(displayTime,wx,wz);}if(p){canvas.dataset.presentationTime=String(p.time);canvas.dataset.motionPlaying=String(p.playing);canvas.dataset.motionPending=String(playback.pending);}optics.frame(p,displayTime,latest,now);
  // Identical observer states have identical shadow casters, deformation
  // and light/camera projection. Reuse only then. Every changed physical
  // time sample, bend, snapshot, camera or light rebuilds the same map.
  const shadowInputs=[latest,p?.from,p?.to,p?.f,displayTime,treePoseRevision,angle,zoom,center.x,center.y,center.z,sun.position.x,sun.position.y,sun.position.z,sun.target.position.x,sun.target.position.y,sun.target.position.z,camera.left,camera.right,camera.top,camera.bottom];
  if(!lastShadowInputs||shadowInputs.some((v,i)=>v!==lastShadowInputs[i])){renderer.shadowMap.needsUpdate=true;lastShadowInputs=shadowInputs;}
  renderer.render(scene,camera);frames++;canvas.dataset.renderedFrames=String(frames);canvas.dataset.drawCalls=String(renderer.info.render.calls);canvas.dataset.triangles=String(renderer.info.render.triangles);}
 function pick(clientX,clientY){const rect=canvas.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((clientX-rect.left)/rect.width*2-1,-(clientY-rect.top)/rect.height*2+1),camera);const hit=ray.intersectObject(ground)[0];if(!hit)return null;const c=Math.floor(hit.point.x+t.width/2),r=Math.floor(hit.point.z+t.height/2),id=t.ids[r*t.width+c];return id>=0?id:null;}
 function dispose(){for(const v of agentVisuals.values())v.dispose?.();vegetation.dispose?.();optics.dispose();scene.traverse(o=>{o.geometry?.dispose();if(o.material){o.material.map?.dispose();o.material.dispose();}});texture.dispose();renderer.dispose();}
 resize();return {resize,orbit,setZoom,pan,reset,focusCell,update,render,pick,dispose,setPaused:value=>playback.setPaused(value),get angle(){return angle;},get zoom(){return zoom;},get renderer(){return renderer;}};
}
