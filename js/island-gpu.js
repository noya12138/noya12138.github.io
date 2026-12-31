import {displayPixelRatio} from "./island-display-quality.js?v=0.1.10.0";
import {canopyLeafTone,airLeafTone,groundLeafTone,litterDisplayTone,validLeafTone} from "./island-leaf-tone.js?v=0.1.10.0";
import {buildingPalettes,buildFacade,facadeCrack} from "./island-architecture.js?v=0.1.10.0";
import {createDetailedDuck} from "./island-duck-detail.js?v=0.1.10.0";
import {createNestDetail} from "./island-nest-detail.js?v=0.1.10.0";
import {createSoftWind,rootedGroupWind} from "./island-soft-wind.js?v=0.1.10.0";
import {windVector,airDensity} from "./island-wind-physics.js?v=0.1.10.0";
import {WORLD} from "./island-core.js?v=0.1.10.0";
import {createSoilSection,soilSectionPoint} from "./island-soil-profile.js?v=0.1.10.0";
import {grassTuftDetailed} from "./island-grass-detail.js?v=0.1.10.0";
import {waterOptics,moonGeometry,lightingOptics,cloudOptics,windowDew,directionalShadowFit} from "./island-optics.js?v=0.1.10.0";
import {solarPosition,solarShadowOffset} from "./island-environment.js?v=0.1.10.0";
import {fieldOpticalTexture,augmentSoilShader,createPondOptics,installGrassOptics} from "./island-optical-render.js?v=0.1.10.0";
import {fieldFractionX,fieldFractionZ} from "./island-core.js?v=0.1.10.0";
import {surfaceWaterSample} from "./island-surface-water.js?v=0.1.10.0";
import {createPeople} from "./island-people-render.js?v=0.1.10.0";
import {turfAppearance,crownAppearance} from "./island-vegetation.js?v=0.1.10.0";
import {createCloudMotion,cloudPlacement,foundationProjection,smoothLeafWind} from "./island-visual-motion.js?v=0.1.10.0";
import {createRoofDrips} from "./island-drips.js?v=0.1.10.0";
import {createCanopyMotion,canopyHinge} from "./island-motion.js?v=0.1.10.0";
import {buildFieldGrid,gridAt,createSoilRaster} from "./island-performance.js?v=0.1.10.0";
import {materialResponse,buildingTransform} from "./island-materials.js?v=0.1.10.0";
import {reliefSampler,PLANTS} from "./island-systems.js?v=0.1.10.0";
import {seededRandom,fbm,microSurface,textureRepeat,rockShape,leafShape,needleSprig,instanceSet,mergeStatic,brickFinish,leafFlutter} from "./island-detail.js?v=0.1.10.0";
// Three.js WebGL 2 renderer. All inputs are read-only world snapshots.
// The renderer cannot set animal routes or mutate ecological state.
import * as THREE from "../vendor/three/three.module.js";
import {REFUGE,DUCK_SCALE,yTransferBeams,clamp,outline,mixHex,smooth,random01,trailZ,letters,bw,bh,gap,startX,treeSpecs,buildingZones,dist,itemTypes,puddles,pond,pondFactor,onIsland,influenceAtPoint,terrainHeight as baseTerrainHeight,terrainMesh,islandResidents} from "./island-world.js?v=0.1.10.0";

export function createIslandRenderer(canvas,{reducedMotion=()=>false,onLost=()=>{}}={}){
  let terrainHeight=baseTerrainHeight,terrainVersion=-1;
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:"high-performance"});
  const gl=renderer.getContext(),debug=gl.getExtension("WEBGL_debug_renderer_info"),device=debug?String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)):"";canvas.dataset.gpuAcceleration=device?(/swiftshader|llvmpipe|software|warp|basic render/i.test(device)?"software":"hardware"):"unknown";
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.autoUpdate=false;
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-10,10,6,-6,.1,100);
  const cameraHome=new THREE.Vector3(10,11.77,16),cameraTarget=new THREE.Vector3(0,.02,0),orbitAxis=new THREE.Vector3(0,1,0);
  const homeAngle=Math.atan2(cameraHome.x-cameraTarget.x,cameraHome.z-cameraTarget.z)*180/Math.PI;
  let orbitAngle=homeAngle,viewWidth=1,viewHeight=1,orbitEnvelope=null,zoom=1,zoomX=0,zoomY=0;
  camera.position.copy(cameraHome);camera.lookAt(cameraTarget);camera.updateMatrixWorld(true);
  const hemi=new THREE.HemisphereLight(0xfff5d9,0x657c75,1.5),sun=new THREE.DirectionalLight(0xffedc1,2.0),moon=new THREE.DirectionalLight(0xa7c6ff,.22);
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-10,right:10,top:9,bottom:-9,near:.1,far:45});sun.shadow.bias=-.00012;sun.shadow.normalBias=.007;sun.shadow.radius=1.6;
  scene.add(hemi,sun,sun.target,moon,moon.target);moon.position.set(-6,12,8);
  scene.fog=new THREE.FogExp2(0xe1ebdb,.002);
  // A procedural sky environment supplies real specular image-based lighting.
  const envW=128,envH=64,envBytes=new Uint8Array(envW*envH*4);
  for(let j=0;j<envH;j++)for(let i=0;i<envW;i++){const v=j/(envH-1),h=Math.sin(v*Math.PI),idx=(j*envW+i)*4;const top=[117,171,211],horizon=[230,232,208],ground=[88,105,90];const a=v<.5?top:ground,b=horizon,f=Math.pow(h,4);for(let k=0;k<3;k++)envBytes[idx+k]=Math.round(a[k]*(1-f)+b[k]*f);envBytes[idx+3]=255;}
  const env=new THREE.DataTexture(envBytes,envW,envH);env.colorSpace=THREE.SRGBColorSpace;env.mapping=THREE.EquirectangularReflectionMapping;env.needsUpdate=true;
  const pmrem=new THREE.PMREMGenerator(renderer),environment=pmrem.fromEquirectangular(env);scene.environment=environment.texture;scene.environmentIntensity=.42;env.dispose();pmrem.dispose();
  const ray=new THREE.Raycaster(),ndc=new THREE.Vector2(),pickable=[],tmp=new THREE.Object3D(),color=new THREE.Color(),scratch=new THREE.Color(),up=new THREE.Vector3(0,1,0);
  const material=(c,opts={})=>new THREE.MeshStandardMaterial({color:c,roughness:.82,metalness:0,...opts}),physical=(c,opts={})=>new THREE.MeshPhysicalMaterial({color:c,roughness:.82,metalness:0,ior:1.46,clearcoat:.08,clearcoatRoughness:.27,...opts});
  const sphere=new THREE.SphereGeometry(1,24,16),smallSphere=new THREE.SphereGeometry(1,10,8),ico=new THREE.IcosahedronGeometry(1,1),cube=new THREE.BoxGeometry(1,1,1),cylinder=new THREE.CylinderGeometry(1,1,1,12),flatCircle=new THREE.CircleGeometry(1,40),ringGeo=new THREE.RingGeometry(.94,1,48),footGeo=new THREE.CircleGeometry(1,8);
  function mesh(g,m,parent=scene,x=0,y=0,z=0,sx=1,sy=1,sz=1,shadow=true){
    const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.castShadow=shadow;o.receiveShadow=true;parent.add(o);return o;
  }
  function ellipsoid(parent,m,x,y,z,sx,sy,sz,g=sphere){return mesh(g,m,parent,x,y,z,sx,sy,sz);}
  function box(parent,m,x,y,z,sx,sy,sz){return mesh(cube,m,parent,x,y,z,sx,sy,sz);}
  function branch(parent,a,b,r1,r2,m){
    const p=new THREE.Vector3(...a),q=new THREE.Vector3(...b),dir=q.clone().sub(p),g=new THREE.CylinderGeometry(r2,r1,dir.length(),8),o=mesh(g,m,parent);
    o.position.copy(p.clone().add(q).multiplyScalar(.5));o.quaternion.setFromUnitVectors(up,dir.normalize());return o;
  }
  function flat(m,x,y,z,rx,rz,geo=flatCircle,parent=scene){
    const o=mesh(geo,m,parent,x,y,z,rx,rz,1,false);o.rotation.x=-Math.PI/2;return o;
  }
  function tag(o,hit){o.userData.hit=hit;pickable.push(o);return o;}
  // A continuous surface and real rock strata, not projected screen polygons.
  function shapeOf(points){const sh=new THREE.Shape();points.forEach(([x,z],i)=>i?sh.lineTo(x,-z):sh.moveTo(x,-z));sh.closePath();return sh;}
  function terrainGeo(withPond=true){
    if(!withPond){const g=new THREE.ShapeGeometry(shapeOf(outline));g.rotateX(-Math.PI/2);return g;}
    const data=terrainMesh(),g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.BufferAttribute(new Float32Array(data.vertices),3));g.setIndex(new THREE.BufferAttribute(data.indices,1));const p=g.attributes.position,uv=[];for(let i=0;i<p.count;i++)uv.push((p.getX(i)+8.5)/17,(p.getZ(i)+5.1)/10.2);g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));g.computeVertexNormals();return g;
  }
  const TX=240,TZ=144,texData=new Uint8Array(TX*TZ*4),roughData=new Uint8Array(TX*TZ*4),tex=new THREE.DataTexture(texData,TX,TZ),roughTex=new THREE.DataTexture(roughData,TX,TZ);
  tex.colorSpace=THREE.SRGBColorSpace;for(const q of [tex,roughTex]){q.magFilter=THREE.LinearFilter;q.minFilter=THREE.LinearFilter;q.generateMipmaps=false;q.needsUpdate=true;}
  const soilMicro=textureRepeat(microSurface("soil"),22,14),stoneMicro=textureRepeat(microSurface("rock"),2,2),plasterMicro=microSurface("plaster"),barkMicro=textureRepeat(microSurface("bark"),1,3),downMicro=microSurface("feather");
  const opticalField=fieldOpticalTexture(),opticalCloud={value:0};let lastOpticalField=-100;
  const soilMat=new THREE.MeshPhysicalMaterial({color:0xffffff,map:tex,roughnessMap:roughTex,normalMap:soilMicro.normalMap,normalScale:new THREE.Vector2(.40,.40),roughness:1,clearcoat:.15,clearcoatRoughness:.32});
  const soilNoise=new Float32Array(TX*TZ);for(let j=0;j<TZ;j++)for(let i=0;i<TX;i++)soilNoise[j*TX+i]=fbm(i*.22,j*.22,123)*.65+random01(i+j*TX+31784)*.35;
  // The soil mesh is physically unchanged. Only the portion that would
  // intersect a settled slab's exposed top is clipped from the colour pass.
  const foundationInv={value:buildingZones.map(()=>new THREE.Vector4())},foundationCenter={value:buildingZones.map(()=>new THREE.Vector2())},foundationPlane={value:buildingZones.map(()=>new THREE.Vector3())};
  soilMat.onBeforeCompile=shader=>{
    shader.uniforms.islandFoundationInv=foundationInv;shader.uniforms.islandFoundationCenter=foundationCenter;shader.uniforms.islandFoundationPlane=foundationPlane;
    shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nvarying vec3 islandSoilPoint;");
    shader.vertexShader=shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nislandSoilPoint=(modelMatrix*vec4(transformed,1.0)).xyz;");
    shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nvarying vec3 islandSoilPoint; uniform vec4 islandFoundationInv[4]; uniform vec2 islandFoundationCenter[4]; uniform vec3 islandFoundationPlane[4];");
    shader.fragmentShader=shader.fragmentShader.replace("#include <clipping_planes_fragment>",`#include <clipping_planes_fragment>
      for(int k=0;k<4;k++){vec2 p=islandSoilPoint.xz-islandFoundationCenter[k];vec4 inv=islandFoundationInv[k];vec2 q=vec2(dot(inv.xy,p),dot(inv.zw,p));vec3 plane=islandFoundationPlane[k];
        if(max(abs(q.x),abs(q.y))<=1.0 && islandSoilPoint.y>=plane.x+dot(plane.yz,q)-0.012)discard;}`);
  };soilMat.customProgramCacheKey=()=>"island-foundation-clip-v1";augmentSoilShader(soilMat,opticalField,opticalCloud);
  const surface=tag(mesh(terrainGeo(),soilMat,scene,0,0,0,1,1,1,false),{kind:"ground"});
  const surfacePos=surface.geometry.attributes.position,baseVertexHeights=new Float64Array(surfacePos.count),vertexPoints=Array.from({length:surfacePos.count},(_,i)=>[surfacePos.getX(i),surfacePos.getZ(i)]);for(let i=0;i<vertexPoints.length;i++)baseVertexHeights[i]=baseTerrainHeight(vertexPoints[i]);
  const soilRaster=createSoilRaster(TX,TZ,soilNoise,trailZ,random01,{extendTrail:true});
  // True shared top-mesh boundary and representative SI soil horizons.
  // O/A/E/B/C/R vary independently with stable landform/drainage/parent material;
  // gley is a conditional Bg/Cg redox texture, never another simulated stock.
  const soilSection=createSoilSection(terrainMesh(),{height:baseTerrainHeight,pondFactor,trailZ,treeSpecs,puddles,buildingZones});
  const sideSoil=microSurface("soil",256),sideOrganic=microSurface("bark",128),sideLithic=microSurface("rock",256);
  const sideMat=(source,normal,roughness)=>material(0xffffff,{vertexColors:true,map:source.map,normalMap:source.normalMap,roughnessMap:source.roughnessMap,normalScale:new THREE.Vector2(normal,normal),roughness,side:THREE.DoubleSide});
  const strataMaterials={D:sideMat(sideSoil,.31,.94),O:sideMat(sideOrganic,.19,.98),A:sideMat(sideSoil,.40,.94),E:sideMat(sideSoil,.19,.90),B:sideMat(sideSoil,.35,.91),C:sideMat(sideLithic,.67,.94),R:sideMat(sideLithic,.85,.95)};
  function strataGeometry(data){const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.BufferAttribute(data.positions,3).setUsage(THREE.DynamicDrawUsage));g.setAttribute("uv",new THREE.BufferAttribute(data.uv,2).setUsage(THREE.DynamicDrawUsage));g.setAttribute("color",new THREE.BufferAttribute(data.colors,3).setUsage(THREE.DynamicDrawUsage));g.setIndex(new THREE.BufferAttribute(data.indices,1));g.computeVertexNormals();g.computeBoundingSphere();return g;}
  const strataMeshes=soilSection.layers.map(layer=>{const o=mesh(strataGeometry(layer),strataMaterials[layer.code]);o.userData.soilHorizon=layer.code;return o;}),bottom=mesh(strataGeometry(soilSection.bottom),strataMaterials.R,scene,0,0,0,1,1,1,false);
  const rockShapes=[rockShape(91),rockShape(121),rockShape(161)],gravelShape=rockShape(303,0),gravelMat=material(0xffffff,{map:stoneMicro.map,normalMap:stoneMicro.normalMap,roughnessMap:stoneMicro.roughnessMap});
  // Embedded mineral clasts remain in parent material/bedrock, not suspended
  // boulders or a second ground geometry. The top and all colliders are intact.
  const profileRocks=[];
  for(let shape=0;shape<3;shape++){const specs=[],sites=[];for(let i=shape;i<soilSection.profiles.length;i+=3){if(random01(i+781)<.28)continue;const q=soilSection.profiles[i],rng=seededRandom(i+1872),layer=q.horizons[i%3===0?5:4],depth=layer.topM+(.18+.70*rng())*layer.thicknessM,p=soilSectionPoint(q,depth,0),size=.035+rng()*.075;
    const entry={p:[p[0]*.998,p[1],p[2]*.998],r:[rng()*.9,rng()*6.28,rng()*.6],s:[size*(.7+rng()*1.2),size*(.55+rng()*.7),size*(.8+rng())],c:(i%3===0?[0x77786d,0x85877a,0x646964]:[0x9a8c72,0xa79880,0x847867])[i%3]};specs.push(entry);sites.push({index:i,depth,entry});}
    profileRocks.push({mesh:instanceSet(scene,rockShapes[shape],gravelMat,specs,{shadow:true}),sites});
  }
  function soilProfileDiagnostics(){
   const s=soilSection.stats;canvas.dataset.soilProfileDepthM=JSON.stringify([s.depthMinM,s.depthMaxM]);canvas.dataset.soilHorizons=JSON.stringify(s.horizons);canvas.dataset.soilGleyColumns=String(s.gleyColumns);canvas.dataset.soilBoundaryVertices=String(s.boundaryVertices);canvas.dataset.soilTopSeamError=String(s.topSeamError);canvas.dataset.soilHydrologyDepthM=JSON.stringify([s.rootDepthM,s.aquiferBottomM]);canvas.dataset.soilProfileScope=s.scope;
  }
  soilProfileDiagnostics();
  let lastProfileRevision=-1,lastProfileWetTick=-100;
  function refreshSoilProfile(v,cellAt){
   const revision=v.terrainRevision||0,geometryChanged=revision!==lastProfileRevision,wetChanged=v.fieldTick<lastProfileWetTick||v.fieldTick-lastProfileWetTick>=4;
   if(!geometryChanged&&!wetChanged)return;
   const cAt=(x,z)=>{let c=cellAt(x,z);if(!c){let distance=Infinity;for(const q of v.fieldCells){const d=(q.p[0]-x)**2+(q.p[1]-z)**2;if(d<distance){distance=d;c=q;}}}
    return c&&c.groundV>1e-10&&Number.isFinite(c.waterTable)?Math.max(0,(terrainHeight([x,z])-c.waterTable)*WORLD.lengthMeters):null;};
   soilSection.update(surface.geometry.attributes.position.array,cAt,{geometry:geometryChanged});
   for(const [i,o] of strataMeshes.entries()){const g=o.geometry;g.attributes.color.needsUpdate=true;if(geometryChanged){g.attributes.position.needsUpdate=g.attributes.uv.needsUpdate=true;g.computeVertexNormals();g.computeBoundingSphere();}
    o.visible=soilSection.stats.horizons[i].maxM>.0001;
   }
   if(geometryChanged){bottom.geometry.attributes.position.needsUpdate=bottom.geometry.attributes.uv.needsUpdate=bottom.geometry.attributes.color.needsUpdate=true;bottom.geometry.computeVertexNormals();bottom.geometry.computeBoundingSphere();
    for(const group of profileRocks){for(const [j,site] of group.sites.entries()){const p=soilSectionPoint(soilSection.profiles[site.index],site.depth,soilSection.visible[site.index].topDepthM);tmp.position.set(p[0]*.998,p[1],p[2]*.998);tmp.rotation.set(...site.entry.r);tmp.scale.set(...site.entry.s);tmp.updateMatrix();group.mesh.setMatrixAt(j,tmp.matrix);}group.mesh.instanceMatrix.needsUpdate=true;group.mesh.computeBoundingSphere();}
   }
   lastProfileRevision=revision;lastProfileWetTick=v.fieldTick;soilProfileDiagnostics();
  }
  // The compact insulated hut, bowl and dry tray share the simulation location.
  const nestDetail=createNestDetail(THREE),shelterMesh=tag(nestDetail.group,{kind:"refuge"});scene.add(shelterMesh);const supplyMesh=tag(nestDetail.supplyGroup,{kind:"refuge",supply:true});scene.add(supplyMesh);canvas.dataset.supplyPosition=REFUGE.supplyP.join(",");canvas.dataset.refugePosition=REFUGE.p.join(",");
  // Independently lit, closed letter buildings. Occupied bitmap cells become real solids.
  const buildings=[];
  for(let index=0;index<letters.length;index++){
    const grid=letters[index],b=buildingZones[index],cx=(b.x1+b.x2)/2,z=(b.z1+b.z2)/2,group=tag(new THREE.Group(),{kind:"building",index});scene.add(group);
    const palette=buildingPalettes[index];
    const wall=brickFinish(physical(palette.wall,{map:plasterMicro.map,normalMap:plasterMicro.normalMap,normalScale:new THREE.Vector2(.45,.45)}),index+1),roof=physical(palette.roof,{map:plasterMicro.map,normalMap:plasterMicro.normalMap,normalScale:new THREE.Vector2(.30,.30)}),frame=material(palette.joinery),glass=physical(0x486c76,{roughness:.16,metalness:0,ior:1.52,clearcoat:.18,emissive:0xffb862,emissiveIntensity:0}),door=material(palette.joinery,{normalMap:barkMicro.normalMap,normalScale:new THREE.Vector2(.25,.25)}),plinth=material(0x797e73,{map:stoneMicro.map,normalMap:stoneMicro.normalMap}),trim=material(palette.trim),metal=material(0x647979,{metalness:.45,roughness:.46}),brass=material(0xcaa75d,{metalness:.55,roughness:.4}),interior=material(0x43504a);
    const occupied=(r,c)=>r>=0&&r<grid.length&&c>=0&&c<5&&grid[r][c]==="1";
    box(group,plinth,cx,.045,z,2.62,.09,1.23);
    for(let j=0;j<10;j++){const o=box(group,trim,cx-1.19+j*.265,.086,z+.60,.249,.028,.095);o.userData.tint=.89+.10*random01(index*53+j);}
    const detail=buildFacade(THREE,{group,box,materials:{wall,roof,frame,glass,door,plinth,trim,metal,brass,interior},grid,index,bw,bh,x0:startX+index*(5*bw+gap),z});
    const {doorLeaves,eaves}=detail;
    // Steel transfer girders are recessed from the façade and anchored in the right core.
     if(index===2)for(const beam of yTransferBeams)box(group,metal,beam.x,beam.y,beam.z,beam.w,beam.h,beam.d);
     // Batch the static letter blocks, window frames and roof pieces by material.
    const batches=new Map();for(const part of [...group.children]){if(part.geometry!==cube)continue;let batch=batches.get(part.material);if(!batch){batch=[];batches.set(part.material,batch);}part.updateMatrix();batch.push({matrix:part.matrix.clone(),tint:part.userData.tint??1});group.remove(part);}
    for(const [mat,matrices] of batches){const batch=new THREE.InstancedMesh(cube,mat,matrices.length);const tinted=matrices.some(q=>q.tint!==1);matrices.forEach((m,i)=>{batch.setMatrixAt(i,m.matrix);if(tinted)batch.setColorAt(i,new THREE.Color(m.tint,m.tint,m.tint));});batch.instanceMatrix.needsUpdate=true;batch.castShadow=true;batch.receiveShadow=true;group.add(batch);}
    // Cracks are procedural line segments on occupied masonry cells; the
    // cumulative damage budget determines the count, not a looping animation.
    const crackPoints=[];for(let r=0;r<grid.length;r++)for(let c=0;c<5;c++){if(!occupied(r,c)||random01(index*217+r*17+c*7)>.58)continue;const x=startX+index*(5*bw+gap)+(c+.5)*bw,y=(grid.length-r-.5)*bh+.09,seed=index*117+r*17+c,points=facadeCrack({x,y,z,bw,bh,seed});for(let k=0;k<points.length-1;k++)crackPoints.push(...points[k],...points[k+1]);}
    const crackGeo=new THREE.BufferGeometry();crackGeo.setAttribute("position",new THREE.Float32BufferAttribute(crackPoints,3));crackGeo.setDrawRange(0,0);const cracks=new THREE.LineSegments(crackGeo,new THREE.LineBasicMaterial({color:0x5e5147,transparent:true,opacity:.72,depthWrite:false}));cracks.visible=false;group.add(cracks);
    buildings.push({group,cx,z,eaves,doorLeaves,detail:detail.stats,roofBase:roof.color.clone(),drips:createRoofDrips(),wall,roof,glass,metal,metalBase:metal.color.clone(),crackGeo,cracks,segments:crackPoints.length/6,wallBase:wall.color.clone(),transformKey:null});
  }
  const people=createPeople(scene,islandResidents);people.models.forEach((p,index)=>tag(p.root,{kind:"resident",index}));
  // Multiple branch orders and individually oriented instanced needles/leaves:
  // the two species retain distinct silhouettes even after seasonal transitions.
  const trees=[],leafGeo=leafShape(),sprigGeo=needleSprig(71);
  const litterMat=material(0xffffff,{side:THREE.DoubleSide,roughness:.91}),leafGround=new THREE.InstancedMesh(leafGeo,litterMat,2200),leafAir=new THREE.InstancedMesh(leafGeo,litterMat,100);for(const m of [leafGround,leafAir]){m.count=0;m.frustumCulled=false;m.receiveShadow=true;scene.add(m);}
  for(let i=0;i<treeSpecs.length;i++){
    const [x,z,s]=treeSpecs[i],root=tag(new THREE.Group(),{kind:"tree",index:i});root.position.set(x,terrainHeight([x,z]),z);root.scale.setScalar(s);scene.add(root);
    const rng=seededRandom(3857+i*1901),bark=material(i?0x786047:0x6d523d,{map:barkMicro.map,normalMap:barkMicro.normalMap,roughnessMap:barkMicro.roughnessMap,normalScale:new THREE.Vector2(.65,.65)}),leafMat=physical(i?0x729c52:0x3d6c45,{side:THREE.DoubleSide,roughness:.87,ior:1.42,clearcoat:.10}),snowMat=material(0xe5efea),blossomMat=material(0xffd9de,{roughness:.89}),canopy=new THREE.Group();root.add(canopy);
    const trunk=[[0,0,0],[-.034,.32,.018],[.018,.65,-.027],[-.041,.98,-.016],[.025,1.38,.015],[.01,1.66,-.025]];
    for(let j=0;j<trunk.length-1;j++)branch(j<2?root:canopy,trunk[j],trunk[j+1],.106-j*.018,.088-j*.017,bark);
    for(let k=0;k<7;k++){const a=k*2.4+rng()*.35,r=.19+rng()*.11;branch(root,[0,.075,0],[Math.cos(a)*r,.012,Math.sin(a)*r],.035+rng()*.012,.006,bark);}
    const leafSpecs=[],snowcaps=[],flowerSpecs=[];
    if(i===0){
      // Asymmetric conifer whorls with individual needle-bearing shoots.
      for(let tier=0;tier<10;tier++){
        const y=.43+tier*.125,radius=(.53-tier*.043)*(.92+rng()*.18),branches=6+(tier%2);
        for(let k=0;k<branches;k++){
          const a=k*6.283/branches+tier*.89+rng()*.3,dx=Math.cos(a),dz=Math.sin(a),length=radius*(.75+rng()*.35),tip=[dx*length,y+.05+rng()*.10,dz*length],joint=[dx*length*.38,y+.03,dz*length*.38];
          branch(canopy,[0,y,0],joint,.031*(1-tier*.055),.016,bark);branch(canopy,joint,tip,.016,.005,bark);
          for(let b=0;b<3;b++){const t=.40+b*.21,theta=a+(b%2?1:-1)*(.58+rng()*.33),stem=[dx*length*t,y+.055*t,dz*length*t],end=[stem[0]+Math.cos(theta)*length*.34,stem[1]+.09,stem[2]+Math.sin(theta)*length*.34];branch(canopy,stem,end,.009,.003,bark);}
          for(let j=0;j<18;j++){const t=.32+rng()*.73,spread=(1-t)*.18+.05,side=(rng()-.5)*spread,px=dx*length*t-dz*side,pz=dz*length*t+dx*side,py=y+.05*t+(rng()-.45)*.16,sc=.39+rng()*.45;
            leafSpecs.push({p:[px,py,pz],r:[(rng()-.5)*1.55,a+rng()*.95,(rng()-.5)*1.1],s:[sc,sc*(.7+rng()*.4),sc],c:new THREE.Color().setScalar(.66+rng()*.45)});
          }
          if(k%2===0&&tier<8){const o=ellipsoid(canopy,snowMat,tip[0]*.67,tip[1]+.09,tip[2]*.67,length*.30,.045,length*.17,rockShapes[(tier+k)%3]);o.rotation.y=a;o.userData.baseScale=o.scale.clone();o.visible=false;snowcaps.push(o);}
        }
      }
    }else{
      // A genuinely branching deciduous crown. The leaf ordering is shuffled,
      // so autumn foliage recedes across the whole crown instead of one side.
      for(let k=0;k<15;k++){
        const a=k*2.399963+rng()*.35,r=.21+.25*rng(),y=.92+.62*rng(),stem=[.018,.52+k*.036,-.025],tip=[Math.cos(a)*r,y,Math.sin(a)*r];
        branch(canopy,stem,tip,.044*(1-k*.028),.012,bark);
        for(let b=0;b<4;b++){
          const th=a+(b-1.5)*.62+rng()*.35,rad=.14+rng()*.20,joint=[tip[0]*.78,tip[1]-.15,tip[2]*.78],end=[tip[0]+Math.cos(th)*rad,tip[1]+.06+rng()*.21,tip[2]+Math.sin(th)*rad];
          branch(canopy,joint,end,.014,.004,bark);
          for(let j=0;j<23;j++){const theta=rng()*6.283,phi=Math.acos(2*rng()-1),rr=.07+.17*rng(),size=.095+.085*rng(),px=end[0]+Math.sin(phi)*Math.cos(theta)*rr,py=end[1]+Math.cos(phi)*rr,pz=end[2]+Math.sin(phi)*Math.sin(theta)*rr;
            leafSpecs.push({p:[px,py,pz],r:[rng()*6.283,rng()*6.283,rng()*6.283],s:[size*.62,size,size*.8],c:new THREE.Color().setScalar(.74+rng()*.36),order:rng()});
          }
          if(b%2===0)flowerSpecs.push({p:[end[0],end[1]+.035,end[2]],r:[rng()*6.28,rng()*6.28,0],s:[.035,.029,.035],c:new THREE.Color().setScalar(.86+rng()*.16)});
        }
      }
      leafSpecs.sort((a,b)=>a.order-b.order);
    }
    // Collapse hundreds of individual branch solids into two bark batches.
    mergeStatic(root,m=>m.material===bark);mergeStatic(canopy,m=>m.material===bark);
    if(i===0)leafSpecs.sort((a,b)=>random01(a.p[0]*97+a.p[1]*53+a.p[2]*13)-random01(b.p[0]*97+b.p[1]*53+b.p[2]*13));
    const foliage=instanceSet(canopy,i===0?sprigGeo:leafGeo,leafMat,leafSpecs,{shadow:true}),depthMat=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide}),flutter=leafFlutter(leafMat,depthMat,i===0);foliage.customDepthMaterial=depthMat;flutter.total.value=leafSpecs.length;foliage.computeBoundingSphere();foliage.boundingSphere.radius+=.32;
    const blossoms=flowerSpecs.length?instanceSet(canopy,smallSphere,blossomMat,flowerSpecs,{shadow:false}):null;
    trees.push({root,canopy,pivot:trunk[2],motion:createCanopyMotion(i),bend:{x:0,z:0},flutter,flutterWind:0,flutterTarget:0,flutterDirection:new THREE.Vector3(),leafMat,foliage,leafCount:leafSpecs.length,snowcaps,blossoms,flowerCount:flowerSpecs.length});
  }
  const grassSeed=seededRandom(3546),grassMat=material(0xffffff,{side:THREE.DoubleSide,roughness:.93,vertexColors:true}),grassSpecs=[],grassWindUniforms=installGrassOptics(grassMat,opticalField),blades=Array.from({length:9},(_,i)=>grassTuftDetailed([11,72,198][i%3],Math.floor(i/3)));
  // A stable jittered lattice supplies potential tiller locations everywhere
  // soil can support them. Density comes ONLY from the local living biomass,
  // not a second random sparse mask that cannot be colonized.
  const grassSpacing=.080,grassCols=Math.ceil(15.7/grassSpacing),grassRows=Math.ceil(9.44/grassSpacing);
  for(let j=0;j<grassRows;j++)for(let i=0;i<grassCols;i++){
    const x=-7.85+(i+.5+(grassSeed()-.5)*.72)*grassSpacing,z=-4.72+(j+.5+(grassSeed()-.5)*.72)*grassSpacing;
    if(!onIsland([x,z])||pondFactor([x,z])<1.19||buildingZones.some(b=>x>b.x1-.12&&x<b.x2+.12&&z>b.z1-.12&&z<b.z2+.12)||treeSpecs.some(([tx,tz])=>dist([tx,tz],[x,z])<.20)||dist([x,z],REFUGE.p)<.27)continue;
    const path=Math.abs(z-trailZ(x)),margin=.25+.75*clamp((path-.14)/.45,0,1);
    grassSpecs.push({x,z,base:baseTerrainHeight([x,z]),rot:grassSeed()*6.283,scale:(.60+grassSeed()*.54)*(.54+.46*margin),tone:grassSeed(),rank:grassSeed(),margin,variant:(i+j*7)%9});
  }
  canvas.dataset.grassSlots=String(grassSpecs.length);
  const grasses=blades.map((blade,i)=>{const entries=grassSpecs.filter(p=>p.variant===i);const m=new THREE.InstancedMesh(blade,grassMat,entries.length);m.receiveShadow=true;m.frustumCulled=false;scene.add(m);return {mesh:m,entries};});
  // Fine static gravel is deliberately smaller than the simulated loose rocks.
  // It visually marks worn paths and exposed soil, without adding hidden bodies.
  const groundDetails=[];
  for(let i=0;i<340;i++){
    const x=-7.65+15.3*random01(i+13141),z=trailZ(x)+(random01(i+5122)-.5)*.90;
    if(!onIsland([x,z])||pondFactor([x,z])<1.15)continue;
    const r=.014+random01(i+807)*.033;
    groundDetails.push({base:baseTerrainHeight([x,z]),p:[x,terrainHeight([x,z])+r*.15,z],r:[random01(i+936)*1.3,random01(i+739)*6.283,random01(i+202)*.7],s:[r,r*.36,r*(.65+random01(i+555)*.6)],c:[0xa39a83,0x8d9480,0xc9c1a4,0x6c7665][i%4]});
  }
  const groundGravel=instanceSet(scene,gravelShape,gravelMat,groundDetails,{shadow:false});
  // Water is a 3-D surface with specular highlights, procedural normals and ice transition.
  const waterMat=new THREE.MeshPhysicalMaterial({color:0xffffff,roughness:.13,metalness:0,ior:1.333,clearcoat:.25,clearcoatRoughness:.10,side:THREE.DoubleSide,transparent:true,opacity:1,depthWrite:false});
  // Irregular moist pond margin follows the physical bowl without changing its
  // contact geometry; exposed stone, silt and reeds avoid a perfect ellipse appearance.
  const bankMaterial=material(0xffffff,{map:stoneMicro.map,normalMap:stoneMicro.normalMap,vertexColors:true}),bankVerts=[],bankColors=[],bankUV=[],bankIndex=[],bankN=100,bc=new THREE.Color();
  for(let j=0;j<2;j++)for(let i=0;i<bankN;i++){
    const a=i*6.283/bankN,rag=.04*Math.sin(a*5+.8)+.027*Math.cos(a*13),r=j?1.19+rag:1.032+rag*.28,x=pond.x+pond.rx*r*Math.cos(a),z=pond.z+pond.rz*r*Math.sin(a);
    bankVerts.push(x,terrainHeight([x,z])+.014,z);bankUV.push(i/14,j);bc.set(j?0x9d9e71:0x6c775f).multiplyScalar(.80+random01(i+742)*.3);bankColors.push(bc.r,bc.g,bc.b);
  }
  for(let i=0;i<bankN;i++){const j=(i+1)%bankN;bankIndex.push(i,j,bankN+i,j,bankN+j,bankN+i);}
  const bankGeo=new THREE.BufferGeometry();bankGeo.setAttribute("position",new THREE.Float32BufferAttribute(bankVerts,3));bankGeo.setAttribute("uv",new THREE.Float32BufferAttribute(bankUV,2));bankGeo.setAttribute("color",new THREE.Float32BufferAttribute(bankColors,3));bankGeo.setIndex(bankIndex);bankGeo.computeVertexNormals();mesh(bankGeo,bankMaterial,scene,0,0,0,1,1,1,false);
  const pool=tag(flat(waterMat,pond.x,.04,pond.z,pond.rx*1.03,pond.rz*1.03),{kind:"ground"}),reflectionHidden=[],pondOptics=createPondOptics(renderer,scene,camera,pond,waterMat,reflectionHidden);let opticalPond=null;
  const gasBubble=new THREE.InstancedMesh(smallSphere,new THREE.MeshStandardMaterial({color:0xcde7df,transparent:true,opacity:.65,roughness:.14,depthWrite:false}),22),gasEmitter=createRoofDrips();gasBubble.count=0;gasBubble.frustumCulled=false;scene.add(gasBubble);
  const fishBody=material(0x91a5a4,{roughness:.28,metalness:.15}),fishFin=material(0xb5a87b,{roughness:.72,transparent:true,opacity:.8}),fishGroups=Array.from({length:12},(_,i)=>{const o=new THREE.Group();scene.add(o);ellipsoid(o,fishBody,0,0,0,.105,.033,.041,smallSphere);const fin=ellipsoid(o,fishFin,-.105,0,0,.052,.055,.012,smallSphere);o.userData.fin=fin;o.visible=false;return o;});
  const reeds=material(0x70834a,{side:THREE.DoubleSide,roughness:.91}),reedHeads=material(0x97714a,{roughness:.97}),reedGroups=[],shoreRocks=[];
  const shoreRng=seededRandom(4166);
  for(let i=0;i<85;i++){
    const a=i*2.399963,rad=.66+shoreRng()*.57,rx=pond.rx*rad,rz=pond.rz*rad,x=pond.x+rx*Math.cos(a),z=pond.z+rz*Math.sin(a),r=.020+shoreRng()*.067;
    shoreRocks.push({p:[x,terrainHeight([x,z])+r*.32,z],r:[shoreRng()*1.8,shoreRng()*6.28,shoreRng()],s:[r,r*(.36+shoreRng()*.45),r*(.8+shoreRng()*.38)],c:[0x909184,0xb5aa91,0x6a7d70,0x9b806a][i%4]});
  }
  instanceSet(scene,gravelShape,gravelMat,shoreRocks,{shadow:true});
  for(const [k,a] of [.19,.62,2.74,3.06,4.01,5.15].entries()){
    const group=new THREE.Group(),x=pond.x+pond.rx*(1.08+shoreRng()*.11)*Math.cos(a),z=pond.z+pond.rz*(1.08+shoreRng()*.11)*Math.sin(a);group.position.set(x,terrainHeight([x,z]),z);scene.add(group);
    for(let j=0;j<7;j++){const dx=(j-3)*.037,h=.19+shoreRng()*.28,lean=(shoreRng()-.5)*.15,dz=(shoreRng()-.5)*.064;branch(group,[dx,0,dz],[dx+lean,h,dz+.025],.009,.005,reeds);
      const blade=mesh(leafGeo,reeds,group,dx+lean*.55,h*.57,dz+.035,.032,h*.64,.018,false);blade.rotation.z=-(.15+shoreRng()*.49)*(j%2?1:-1);
      if(j%3===0)ellipsoid(group,reedHeads,dx+lean,h+.024,dz+.025,.020,.058,.020,smallSphere);}
    mergeStatic(group);group.userData.flex=rootedGroupWind(group,{height:.48,limit:.18,pressureScale:19,omega:5.5,damping:.74});reedGroups.push(group);
  }
  // Small floating leaf pads with radial vein marks; their visibility follows
  // the pond and seasons. They are ecological scenery, not loose rigid bodies.
  const padRoot=new THREE.Group();scene.add(padRoot);const padGeo=new THREE.BufferGeometry(),padPos=[0,0,0],padUV=[.5,.5],padIdx=[],padN=21;
  for(let j=0;j<=padN;j++){const a=.22+(6.283-.44)*j/padN,r=.94+.035*Math.sin(a*8);padPos.push(r*Math.cos(a),.025*Math.sin(a*3),r*Math.sin(a));padUV.push(.5+.5*Math.cos(a),.5+.5*Math.sin(a));if(j>0)padIdx.push(0,j+1,j);}
  padGeo.setAttribute("position",new THREE.Float32BufferAttribute(padPos,3));padGeo.setAttribute("uv",new THREE.Float32BufferAttribute(padUV,2));padGeo.setIndex(padIdx);padGeo.computeVertexNormals();const padMat=material(0x6b9854,{side:THREE.DoubleSide,roughness:.44}),pads=[];
  for(let i=0;i<9;i++){const a=i*2.399963,r=.22+.46*random01(i+8203),size=.054+.046*random01(i+927);const o=mesh(padGeo,padMat,padRoot,pond.x+pond.rx*r*Math.cos(a),.052,pond.z+pond.rz*r*Math.sin(a),size,size,size,false);o.rotation.y=a;pads.push(o);}
  const puddleMat=new THREE.MeshPhysicalMaterial({color:0xffffff,vertexColors:true,transparent:true,opacity:1,ior:1.333,roughness:.18,clearcoat:.48,clearcoatRoughness:.18,side:THREE.DoubleSide,depthWrite:false});
  const groundWaterGeo=new THREE.BufferGeometry(),waterBase=terrainMesh(),waterPos=new Float32Array(waterBase.vertices),waterColors=new Float32Array(waterPos.length/3*4);groundWaterGeo.setAttribute("position",new THREE.BufferAttribute(waterPos,3));groundWaterGeo.setAttribute("color",new THREE.BufferAttribute(waterColors,4));const wetIndices=new Uint32Array(waterBase.indices.length),wetIndexAttribute=new THREE.BufferAttribute(wetIndices,1).setUsage(THREE.DynamicDrawUsage);groundWaterGeo.setIndex(wetIndexAttribute);const waterNormals=new Float32Array(waterPos.length);for(let i=1;i<waterNormals.length;i+=3)waterNormals[i]=1;groundWaterGeo.setAttribute("normal",new THREE.BufferAttribute(waterNormals,3));groundWaterGeo.setDrawRange(0,0);const groundWater=new THREE.Mesh(groundWaterGeo,puddleMat);groundWater.frustumCulled=false;groundWater.visible=false;scene.add(groundWater);reflectionHidden.push(groundWater);
  const waterEligible=p=>onIsland(p)&&pondFactor(p)>1.06&&!buildingZones.some(b=>p[0]>=b.x1-.04&&p[0]<=b.x2+.04&&p[1]>=b.z1-.04&&p[1]<=b.z2+.04);
  // Sculpted organic duck proportions. Parametric volumes, layered feathers
  // and flexible foot webbing replace the earlier collection of simple balls.
  const duck=tag(new THREE.Group(),{kind:"duck"});scene.add(duck);duck.scale.setScalar(.94*DUCK_SCALE);canvas.dataset.duckLinearScale=String(DUCK_SCALE);
  const {duckBody,head,tail,wings,feet,eyes,plumage,wingMat,poseDetail}=createDetailedDuck({duck,material,ellipsoid,downMicro});let duckFeatherInstances=0;duck.traverse(o=>{if(o.isInstancedMesh)duckFeatherInstances+=o.count;});canvas.dataset.duckFeatherInstances=String(duckFeatherInstances);
  const itemMeshes=new Map(),itemsRoot=new THREE.Group();scene.add(itemsRoot);let carry=null;
  function itemModel(o,tagged=true){
    const root=new THREE.Group(),m=material(itemTypes[o.kind].color,{side:THREE.DoubleSide,...(o.kind==="stone"?{map:stoneMicro.map,normalMap:stoneMicro.normalMap}: {})}),stem=material(0x668a4c,{side:THREE.DoubleSide}),center=material(0xe4b85f);
    if(o.kind==="leaf"&&validLeafTone(o.leafTone))m.color.setRGB(...o.leafTone.slice(0,3));root.userData.mat=m;root.userData.base=m.color.clone();root.userData.signature=o.kind+":"+o.stage;
    if(o.stage==="mulch"){
      for(let i=0;i<7;i++){const a=i*2.4,r=.045+.11*random01(i+o.id),f=mesh(leafGeo,m,root,Math.cos(a)*r,.025+i*.001,Math.sin(a)*r,.09,.15,.065,false);f.rotation.x=-Math.PI/2;f.rotation.z=a;}
    }else if(o.stage==="planted"){
      const plant=new THREE.Group();root.add(plant);plant.userData.windMotion=createSoftWind({limit:.24,pressureScale:15,omega:8,damping:.68});const a=(o.id%9-4)*.008;branch(plant,[0,0,0],[a,.34,0],.013,.006,stem);
      for(let i=0;i<6;i++){const side=i%2?1:-1,y=.06+i*.038,f=mesh(leafGeo,stem,plant,side*(.052+i*.004),y,.025*Math.sin(i*2),.092,.17,.08,false);f.rotation.z=side*-.83;f.rotation.y=i*1.7;f.rotation.x=-.37;}
      const bloom=new THREE.Group();bloom.position.set(a,.34,0);plant.add(bloom);
      for(let row=0;row<2;row++)for(let i=0;i<6;i++){const a=i*6.283/6+row*.48,r=row?.044:.070;let f=ellipsoid(bloom,m,r*Math.cos(a),.013+row*.022,r*Math.sin(a),.063-row*.014,.020,.032,smallSphere);f.rotation.y=-a;}
      for(let j=0;j<8;j++){const t=j*2.4,r=.009+.018*random01(o.id*13+j);ellipsoid(bloom,center,r*Math.cos(t),.052,r*Math.sin(t),.012,.014,.012,smallSphere);}
      const fruit=new THREE.Group(),berryMat=material((PLANTS[o.species]||PLANTS.meadow).colour,{roughness:.4});plant.add(fruit);for(let k=0;k<4;k++){const a=k*2.4;ellipsoid(fruit,berryMat,.04*Math.cos(a),.22+.035*(k%2),.04*Math.sin(a),.031,.037,.031,smallSphere);}fruit.visible=false;
      m.color.set((PLANTS[o.species]||PLANTS.meadow).colour);root.userData.base=m.color.clone();root.userData.plant=plant;root.userData.bloom=bloom;root.userData.fruit=fruit;
    }else if(o.kind==="stone"){const stone=ellipsoid(root,m,0,.075,0,.145,.075,.113,rockShapes[o.id%3]);stone.rotation.y=o.id*.68;}
    else if(o.kind==="fruit"){ellipsoid(root,m,0,.073,0,.105,.073,.086,smallSphere);branch(root,[0,.14,0],[.018,.18,0],.006,.003,stem);}
    else if(o.kind==="seed"){for(const [x,z] of [[-.06,-.03],[.055,.03],[.02,-.075]]){const f=ellipsoid(root,m,x,.049,z,.061,.041,.034,smallSphere);f.rotation.y=o.id*.36+x*3.1;}}
    else if(o.kind==="leaf"){const needle=o.leafTone?.[3]>.5,f=mesh(leafGeo,m,root,0,.035,0,needle?.027:.13,needle?.19:.29,needle?.023:.095,false);f.rotation.x=-Math.PI/2;f.rotateZ(Math.PI/2);branch(root,[-.15,.038,0],[.11,.04,0],.006,.003,stem);}
    else{branch(root,[-.10,.025,0],[.02,.094,0],.011,.008,stem);for(let j=0;j<7;j++){const a=j*6.283/7,f=ellipsoid(root,m,.065*Math.cos(a),.10,.065*Math.sin(a),.060,.022,.032,smallSphere);f.rotation.y=-a;}ellipsoid(root,center,0,.113,0,.037,.028,.037,smallSphere);}
    if(tagged)tag(root,{kind:"item",id:o.id});return root;
  }
  function disposeItem(o){o.removeFromParent();const i=pickable.indexOf(o);if(i>=0)pickable.splice(i,1);const mats=new Set();o.traverse(n=>{if(n.isMesh){mats.add(n.material);if(![sphere,smallSphere,ico,cube,cylinder,flatCircle,ringGeo,footGeo,leafGeo,...rockShapes].includes(n.geometry))n.geometry.dispose();}});for(const m of mats)m.dispose();}
  function syncItems(v){
    const ids=new Set(v.worldItems.map(o=>o.id));
    for(const [id,obj] of itemMeshes)if(!ids.has(id)){disposeItem(obj);itemMeshes.delete(id);}
    for(const o of v.worldItems){let obj=itemMeshes.get(o.id);if(obj&&obj.userData.signature!==o.kind+":"+o.stage){disposeItem(obj);itemMeshes.delete(o.id);obj=null;}if(!obj){obj=itemModel(o);itemsRoot.add(obj);itemMeshes.set(o.id,obj);}if(o.physics){if(!obj.userData.physAnchor){for(const child of obj.children)child.position.y-=o.physics.center;obj.userData.physAnchor=true;}obj.position.set(o.p[0],o.physics.y,o.p[1]);obj.quaternion.fromArray(o.physics.quaternion);}else{obj.position.set(o.p[0],terrainHeight(o.p)+.018,o.p[1]);obj.quaternion.identity();}if(o.stage==="loose")obj.scale.set(...(o.physics?.shapeScale||materialResponse(o).scale));else obj.scale.setScalar(1);obj.userData.mat.color.copy(obj.userData.base).lerp(scratch.set(0x655d45),clamp((1-o.quality)*.55+o.moisture*.18,0,1));if(obj.userData.plant){const biomass=(o.biomass?.leaf||0)+(o.biomass?.stem||0),massFit=clamp(Math.sqrt(biomass/.085),.15,1.35);obj.userData.plant.scale.setScalar(clamp((.18+.82*o.growth)*massFit,.07,1.35));const pc=cellAt(o.p[0],o.p[1]),[pwx,pwz]=windVector(pc??v.atmosphere??{},v.seconds,o.p,v.weatherNow.wind),bend=obj.userData.plant.userData.windMotion.sample(v.seconds,pwx,pwz,reducedMotion(),airDensity(pc?.airTemp??pc?.temp,pc?.pressure));obj.userData.plant.rotation.set(bend.z,0,-bend.x);if(obj.userData.bloom){obj.userData.bloom.visible=o.growth>.62&&o.phase!=="fruiting"&&o.phase!=="dormant";obj.userData.bloom.scale.setScalar(.35+.65*clamp((o.growth-.62)/.38,0,1));}obj.userData.mat.color.copy(obj.userData.base).lerp(scratch.set(0xa98b53),o.phase==="senescent"?.65:o.phase==="dormant"?.82:0);if(obj.userData.fruit){obj.userData.fruit.visible=o.phase==="fruiting"&&(o.fruitN||0)>.0002;obj.userData.fruit.scale.setScalar(.45+.55*(o.fruitRipeness||0));}}if(o.material&&o.stage==="loose"){obj.userData.mat.color.lerp(scratch.set(0x826d57),o.material.damage*.34);obj.userData.mat.roughness=clamp(.65+o.material.damage*.30-(o.material.frozenWater>0?.15:0),.35,1);}if(o.kind==="stone"){obj.userData.mat.roughness=.8+.15*(o.wear||0);obj.userData.mat.color.lerp(scratch.set(0x867f65),(o.wear||0)*.55);}}
    const c=v.carried&&v.seconds<=v.carryUntil?v.carried:null;
    if(c&&(!carry||carry.userData.signature!==c.kind+":"+c.stage)){if(carry)disposeItem(carry);carry=itemModel(c,false);head.add(carry);carry.position.set(.43,-.02,0);carry.scale.setScalar(.75/DUCK_SCALE);}
    if(!c&&carry){disposeItem(carry);carry=null;}
  }
  // Bounded effect pools: meshes are reused instead of accumulated each frame.
  const forceColors={rain:0x78b8ea,wind:0xc5e1d9,heat:0xea9a48,cold:0x9ad7f1,shade:0x718a7c};
  const forceRings=Array.from({length:48},()=>{const m=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.2,depthWrite:false,side:THREE.DoubleSide});const o=flat(m,0,.06,0,1,1,ringGeo);o.visible=false;return o;});
  const ripples=Array.from({length:45},()=>{const o=flat(new THREE.MeshBasicMaterial({color:0xd8f2e9,transparent:true,opacity:.3,depthWrite:false,side:THREE.DoubleSide}),0,.052,0,1,1,ringGeo);o.visible=false;return o;});
  const footprints=new THREE.InstancedMesh(footGeo,material(0xffffff,{transparent:true,opacity:.54,depthWrite:false,side:THREE.DoubleSide}),95);footprints.count=0;scene.add(footprints);
  const rainN=750,rainArr=new Float32Array(rainN*6),rainG=new THREE.BufferGeometry();rainG.setAttribute("position",new THREE.BufferAttribute(rainArr,3));const rain=new THREE.LineSegments(rainG,new THREE.LineBasicMaterial({color:0xadcbd9,transparent:true,opacity:.55}));rain.frustumCulled=false;scene.add(rain);
  const snowN=500,snowArr=new Float32Array(snowN*3),snowG=new THREE.BufferGeometry();snowG.setAttribute("position",new THREE.BufferAttribute(snowArr,3));const snow=new THREE.Points(snowG,new THREE.PointsMaterial({color:0xf6f9f5,size:.055,transparent:true,opacity:.9,sizeAttenuation:true}));snow.frustumCulled=false;scene.add(snow);
  const debrisN=140,debrisArr=new Float32Array(debrisN*3),debrisCol=new Float32Array(debrisN*3),debrisG=new THREE.BufferGeometry();debrisG.setAttribute("position",new THREE.BufferAttribute(debrisArr,3));debrisG.setAttribute("color",new THREE.BufferAttribute(debrisCol,3));const debris=new THREE.Points(debrisG,new THREE.PointsMaterial({vertexColors:true,size:.065,transparent:true,opacity:.8}));debris.frustumCulled=false;scene.add(debris);
  const cloudTextures=Array.from({length:7},(_,v)=>{const bytes=new Uint8Array(128*80*4),puffs=Array.from({length:9},(_,i)=>{const k=v*103+i*17;return {x:(random01(k+68)-.5)*1.24,y:(random01(k+764)-.5)*.65,rx:.28+.37*random01(k+94),ry:.24+.42*random01(k+551),w:.50+.44*random01(k+913)};});for(let y=0;y<80;y++)for(let x=0;x<128;x++){const a=(x-63.5)/63.5,b=(y-39.5)/39.5,k=(y*128+x)*4;let den=0;for(const q of puffs)den+=q.w*Math.exp(-2.7*(((a-q.x)/q.rx)**2+((b-q.y)/q.ry)**2));const edge=smooth(clamp((1-Math.abs(a))/.30,0,1))*smooth(clamp((1-Math.abs(b))/.32,0,1)),rag=.94+.045*Math.sin(x*.24+y*.44+v)+.025*Math.sin(x*.53-y*.31);const alpha=(1-Math.exp(-den*2.6))*edge*rag;const shade=clamp(1-.16*(b+.25)+.045*Math.sin(a*5.2+b*4+v),.79,1);bytes[k]=bytes[k+1]=bytes[k+2]=Math.round(249*shade);bytes[k+3]=Math.round(255*alpha*.93);}const tex=new THREE.DataTexture(bytes,128,80);tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearFilter;tex.needsUpdate=true;return tex;});
 const clouds=Array.from({length:96},(_,i)=>{const mat=new THREE.SpriteMaterial({map:cloudTextures[i%cloudTextures.length],transparent:true,opacity:0,depthWrite:false,rotation:(random01(i+484)-.5)*.48}),o=new THREE.Sprite(mat);scene.add(o);o.scale.set(2.8+random01(i+620)*1.75,1.45+random01(i+744)*.87,1);return o;});
  const hoverRing=flat(new THREE.MeshBasicMaterial({color:0xffd787,transparent:true,opacity:.8,depthWrite:false,side:THREE.DoubleSide}),0,.068,0,.25,.25,ringGeo);hoverRing.visible=false;reflectionHidden.push(hoverRing,...ripples,...forceRings);
  const aimGeo=new THREE.BufferGeometry(),aimCoords=new Float32Array(64*6);aimGeo.setAttribute("position",new THREE.BufferAttribute(aimCoords,3));const aimMat=new THREE.LineBasicMaterial({color:0xe9c78a,transparent:true,opacity:.94,depthWrite:false});const aimGuide=new THREE.LineSegments(aimGeo,aimMat);aimGuide.frustumCulled=false;aimGuide.visible=false;scene.add(aimGuide);
  const flowArray=new Float32Array(395*6),flowGeo=new THREE.BufferGeometry();flowGeo.setAttribute("position",new THREE.BufferAttribute(flowArray,3));const flowLines=new THREE.LineSegments(flowGeo,new THREE.LineBasicMaterial({color:0x8dc9d6,transparent:true,opacity:.45,depthWrite:false}));flowLines.frustumCulled=false;scene.add(flowLines);
  let fieldGrid=[],lastField=-100,lastTex=-100,lastGrass=-100,lastFieldCells=null;
  const cellAt=(x,z)=>gridAt(fieldGrid,Math.round(fieldFractionX(x)),Math.round(fieldFractionZ(z)));
  function staticHeight(p,base){return terrainHeight.offset?base+terrainHeight.offset(p):base;}
  function updateGroundWater(){if(!fieldGrid.some(c=>c&&!c.pondCell&&(c.surfaceV+c.iceV)/.36>.001125&&waterEligible(c.p))){groundWater.visible=false;groundWaterGeo.setDrawRange(0,0);canvas.dataset.dynamicPuddles="0,0";return;}let visible=0,depth=0;const liquid=new THREE.Color(0x729ca3),frozen=new THREE.Color(0xd7e9e7);for(let i=0;i<waterPos.length/3;i++){const x=waterBase.vertices[3*i],z=waterBase.vertices[3*i+2],y=staticHeight([x,z],waterBase.vertices[3*i+1]),q=surfaceWaterSample((a,b)=>gridAt(fieldGrid,a,b),x,z,y,waterEligible);waterPos[3*i+1]=y+q.depth+.004;const c=color.copy(liquid).lerp(frozen,q.ice);waterColors[4*i]=c.r;waterColors[4*i+1]=c.g;waterColors[4*i+2]=c.b;waterColors[4*i+3]=q.alpha;if(q.alpha>.03){visible++;depth=Math.max(depth,q.depth);}}groundWater.visible=visible>0;groundWaterGeo.attributes.position.needsUpdate=true;groundWaterGeo.attributes.color.needsUpdate=true;let count=0;const idx=waterBase.indices;for(let i=0;i<idx.length;i+=3){const a=idx[i],b=idx[i+1],c=idx[i+2];if(Math.max(waterColors[4*a+3],waterColors[4*b+3],waterColors[4*c+3])>0){wetIndices[count++]=a;wetIndices[count++]=b;wetIndices[count++]=c;}}groundWaterGeo.setDrawRange(0,count);wetIndexAttribute.needsUpdate=true;canvas.dataset.dynamicPuddles=visible+","+depth;}
  function updateSoil(v){soilRaster.paint(fieldGrid,v.renderPalette,texData,roughData,{vegetation:true});tex.needsUpdate=roughTex.needsUpdate=true;updateGroundWater();}
  function smoothTurf(x,z){const fi=fieldFractionX(x),fj=fieldFractionZ(z),ix=Math.floor(fi),iz=Math.floor(fj),dx=fi-ix,dz=fj-iz;let total=0,grassShoot=0,snow=0,soilTemp=0,moisture=0;for(let a=0;a<2;a++)for(let b=0;b<2;b++){const c=gridAt(fieldGrid,ix+a,iz+b);if(!c)continue;const w=(a?dx:1-dx)*(b?dz:1-dz);total+=w;grassShoot+=w*(c.grassShoot??0);snow+=w*c.snow;soilTemp+=w*c.soilTemp;moisture+=w*c.moisture;}return total?{grassShoot:grassShoot/total,snow:snow/total,soilTemp:soilTemp/total,moisture:moisture/total}:cellAt(x,z);}
  function updateLitterGround(v){let count=0;for(const c of v.fieldCells){if(c.pondCell)continue;const fresh=c.freshLeafC||0,old=c.agedLeafC||0,total=fresh+old;if(total<.0002)continue;const n=Math.min(45,Math.ceil(total/.0006));for(let k=0;k<n&&count<2200;k++){const id=c.i*10009+c.j*601+k*13,x=c.p[0]+(random01(id+1)-.5)*.56,z=c.p[1]+(random01(id+2)-.5)*.56;if(!onIsland([x,z])||pondFactor([x,z])<1.04||buildingZones.some(b=>x>b.x1&&x<b.x2&&z>b.z1&&z<b.z2))continue;const aged=random01(id+3)<old/total;if(c.snow>.15&&random01(id+4)<c.snow)continue;const scale=(.065+random01(id+7)*.06)*(aged?.65:1)*Math.min(1,Math.sqrt(total/.0006));tmp.position.set(x,terrainHeight([x,z])+.012+Math.min(.045,total*.28)*random01(id+6),z);tmp.rotation.set(-Math.PI/2+.18*(random01(id+9)-.5),0,random01(id+10)*6.28);const tone=groundLeafTone(c,aged),needle=random01(id+13)<tone[3];tmp.scale.set(scale*(needle?.13:.82),scale*(needle?1.12:aged?.74:1.1),scale*(needle?.18:1));tmp.updateMatrix();leafGround.setMatrixAt(count,tmp.matrix);color.setRGB(...litterDisplayTone(tone,random01(id+11),c.moisture,aged));leafGround.setColorAt(count++,color);}}leafGround.count=count;leafGround.instanceMatrix.needsUpdate=true;if(leafGround.instanceColor)leafGround.instanceColor.needsUpdate=true;canvas.dataset.groundLitter=String(count);}
  function updateAirLitter(v){let count=0;for(const p of v.fallingLeaves||[]){if(count>=100)break;tmp.position.set(p.x,p.y,p.z);tmp.rotation.set(p.age*2.4+p.phase,p.phase+p.age*.9,Math.sin(p.phase+p.age*4)*.8);const needle=p.tree===0,s=needle?.085:.14;tmp.scale.set(s*(needle?.13:.82),s*(needle?1.12:1.1),s*(needle?.18:1));tmp.updateMatrix();leafAir.setMatrixAt(count,tmp.matrix);color.setRGB(...litterDisplayTone(airLeafTone(p),random01(p.id*19+7)));leafAir.setColorAt(count++,color);}leafAir.count=count;leafAir.instanceMatrix.needsUpdate=true;if(leafAir.instanceColor)leafAir.instanceColor.needsUpdate=true;canvas.dataset.fallingLeaves=String(count);canvas.dataset.fallingLeafColors=JSON.stringify((v.fallingLeaves||[]).slice(0,count).map(p=>({tree:p.tree,colour:airLeafTone(p).slice(0,3)})));}
  function updateGrass(v){
    const leaf=new THREE.Color(v.renderPalette.grass3),grass2=new THREE.Color(v.renderPalette.grass2),dryColor=new THREE.Color(0xb6a06b),snowColor=new THREE.Color(0xe2eae2);
    let visible=0,heightSum=0;
    for(const {mesh:m,entries} of grasses){let count=0;const limit=entries.length;
      for(let i=0;i<limit;i++){const p=entries[i];if(dist([p.x,p.z],REFUGE.p)<.27)continue;const c=smoothTurf(p.x,p.z),grown=turfAppearance(c),rank=p.rank,density=clamp(grown.density*p.margin,0,1),emerge=smooth((density-rank)/.12);
        if(emerge<.012||grown.height<=0)continue;
        tmp.position.set(p.x,staticHeight([p.x,p.z],p.base)+.008,p.z);tmp.rotation.set(0,p.rot,.07);tmp.scale.set(p.scale*Math.sqrt(emerge),grown.height*p.scale*emerge,p.scale*Math.sqrt(emerge));tmp.updateMatrix();m.setMatrixAt(count,tmp.matrix);
        color.copy(leaf).lerp(grass2,p.tone*.57).lerp(dryColor,grown.dry*.8).lerp(snowColor,grown.snow*.8);m.setColorAt(count,color);count++;heightSum+=grown.height*emerge;}
      m.count=count;visible+=count;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;
    }canvas.dataset.grassGrowth=visible+","+heightSum;
  }
  function weather(v){
    const t=v.seconds,w=v.weatherNow;let count=0,sn=0,natural=0,sources=0;const cells=v.fieldCells,weight=580/Math.max(1,cells.length);
    for(const c of cells){const rainRate=c.cloudRain||0,snowRate=c.cloudSnow||0,cloudBase=c.cloudBase||6.2,id=c.i*1009+c.j*53;if(rainRate+snowRate>.01)sources++;const nr=Math.floor(weight*rainRate+random01(id+810)),ns=Math.floor(snowN/cells.length*snowRate+random01(id+910));
      for(let i=0;i<nr&&count<rainN;i++){const k=id+i*151,phase=((t*(2.9+rainRate*.95)/cloudBase+random01(k+250))%1+1)%1,y=cloudBase*(1-phase),x=c.p[0]+(random01(k+810)-.5)*.57+c.cloudWindX*.022*phase,z=c.p[1]+(random01(k+910)-.5)*.57+c.cloudWindZ*.022*phase;if(y<terrainHeight([x,z])+.08)continue;const j=count++*6;rainArr.set([x,y,z,x+c.cloudWindX*.022,y+.22,z+c.cloudWindZ*.022],j);natural++;}
      for(let i=0;i<ns&&sn<snowN;i++){const k=id+i*103,phase=((t*.60/cloudBase+random01(k+379))%1+1)%1,x=c.p[0]+(random01(k+266)-.5)*.57+Math.sin(t*.9+k)*.09+c.cloudWindX*.035*phase,z=c.p[1]+(random01(k+439)-.5)*.57+c.cloudWindZ*.035*phase,y=cloudBase*(1-phase);if(y<terrainHeight([x,z])+.06)continue;const j=sn++*3;snowArr.set([x,y,z],j);}
    }canvas.dataset.cloudRainDrops=String(natural);canvas.dataset.cloudSnowflakes=String(sn);canvas.dataset.precipitationColumns=String(sources);
    const roofStart=count;
    for(let k=0;k<v.buildingState.length;k++){
      const b=buildings[k],q=v.buildingState[k],active=b.drips.sample(t,q.roofFlow||0,reducedMotion());
      for(const d of active){
        if(count>=rainN)break;
        const seed=d.id+k*917,e=b.eaves[Math.min(b.eaves.length-1,Math.floor(random01(seed+448)*b.eaves.length))];
        const origin=new THREE.Vector3(e.x+(random01(seed+928)-.5)*bw*.84,e.y,e.z).applyQuaternion(b.group.quaternion).add(b.group.position);
        const age=Math.max(0,t-d.born),fall=4.9*age*age+.4*age,x=origin.x,z=origin.z,y=origin.y-fall,ground=terrainHeight([x,z])+.025;
        if(y<=ground)continue;
        const j=count*6;rainArr[j]=x;rainArr[j+1]=y;rainArr[j+2]=z;rainArr[j+3]=x;rainArr[j+4]=Math.min(origin.y,y+.11);rainArr[j+5]=z;count++;
      }
    }
    canvas.dataset.roofDrips=String(count-roofStart);canvas.dataset.roofFlow=v.buildingState.map(b=>b.roofFlow||0).join(",");
    rainG.setDrawRange(0,count*2);rainG.attributes.position.needsUpdate=true;rain.visible=count>0&&!reducedMotion();
    snowG.setDrawRange(0,sn);snowG.attributes.position.needsUpdate=true;snow.visible=sn>0&&!reducedMotion();
    const dn=Math.min(debrisN,v.bursts.length);for(let i=0;i<dn;i++){const q=v.bursts[i],j=i*3;debrisArr[j]=q.x;debrisArr[j+1]=q.y;debrisArr[j+2]=q.z;color.set(q.type==="snow"?0xf4f8f5:q.type==="water"?0xb6dde2:q.type==="flower"?0xf0b4c7:0xb88a4c);debrisCol[j]=color.r;debrisCol[j+1]=color.g;debrisCol[j+2]=color.b;}
    debrisG.setDrawRange(0,dn);debrisG.attributes.position.needsUpdate=debrisG.attributes.color.needsUpdate=true;debris.visible=dn>0&&!reducedMotion();
  }
  const cloudMotion=createCloudMotion(),cloudOpacity=clouds.map(()=>0);let atmosphereView=null,renderedFrames=0;const cloudScreenPoint=new THREE.Vector3();
  function animateVisuals(){
    if(!atmosphereView)return;
    const {at,w,night,light}=atmosphereView,reduced=reducedMotion(),motion=cloudMotion.sample(performance.now()*.001,{...at,windX:at.cloudWindX??at.windX,windZ:at.cloudWindZ??at.windZ,driftX:at.cloudDriftX??at.driftX,driftZ:at.cloudDriftZ??at.driftZ},reduced);
    for(let i=0;i<clouds.length;i++){
      const o=clouds[i],p=cloudPlacement((i%12+.5)*19/12-9.5+(random01(i+801)-.5)*1.42,(Math.floor(i/12)+.5)*12/8-6+(random01(i+815)-.5)*1.35,motion.x,motion.z);
      const fi=fieldFractionX(p.x),fj=fieldFractionZ(p.z),ix=Math.round(fi),iz=Math.round(fj);let c=0,precip=0,base=0,top=0,total=0,condensate=0;
      for(let dx=-2;dx<=2;dx++)for(let dz=-2;dz<=2;dz++){const cell=gridAt(fieldGrid,ix+dx,iz+dz);if(!cell)continue;const wt=Math.max(0,1-Math.hypot(cell.p[0]-p.x,cell.p[1]-p.z)/1.55);if(!wt)continue;c+=cell.airCloud*wt;condensate+=(cell.cloudWater||0)*wt;precip=Math.max(precip,((cell.cloudRain||0)+(cell.cloudSnow||0))*wt);base+=cell.cloudBase*wt;top+=cell.cloudTop*wt;total+=wt;}
      const density=total?clamp(Math.max(c/total,precip*.95),0,1):0,coverage=clamp(total/3.5,0,1),opt=cloudOptics(density,total?condensate/total:0,precip,coverage,night,light.altitude),target=opt.alpha*smooth(density)*(.82+.28*random01(i+955));
      cloudOpacity[i]=motion.dt>0?cloudOpacity[i]+(target-cloudOpacity[i])*(1-Math.exp(-motion.dt/.22)):target;
      const h=total?base/total:6.2,thickness=total?top/total-h:1.0;o.position.set(p.x,h+.42+thickness*.26+(random01(i+837)-.5)*.40,p.z);o.scale.y=1.13+thickness*.55+random01(i+744)*.68;o.material.opacity=cloudOpacity[i]*p.fade;
      o.material.color.set(mixHex(mixHex(mixHex("#f6f7ed","#f4c8a6",opt.low*.65),"#859297",opt.shade),"#63778c",night));o.visible=o.material.opacity>.003;
    }
    if(renderedFrames%15===0){const b=[];for(const o of clouds){if(!o.visible)continue;cloudScreenPoint.copy(o.position).project(camera);const x=(cloudScreenPoint.x+1)*viewWidth/2,y=(1-cloudScreenPoint.y)*viewHeight/2,w=o.scale.x*viewWidth/(camera.right-camera.left),h=o.scale.y*viewHeight/(camera.top-camera.bottom);if(x+w/2>=0&&x-w/2<=viewWidth&&y+h/2>=0&&y-h/2<=viewHeight)b.push([x-w/2,y-h/2,x+w/2,y+h/2].map(Math.round));}canvas.dataset.cloudViewportBounds=JSON.stringify(b);}
    for(const tree of trees){tree.flutterWind=smoothLeafWind(tree.flutterWind,tree.flutterTarget,motion.dt,reduced);tree.flutter.time.value=motion.time;tree.flutter.wind.value=tree.flutterWind;const a=motion.dt>0?1-Math.exp(-motion.dt/.23):0;if(reduced)tree.flutter.direction.value.set(0,0,0);else tree.flutter.direction.value.lerp(tree.flutterDirection,a);}
    canvas.dataset.cloudDrift=motion.x+","+motion.z;canvas.dataset.cloudMotionTime=String(motion.time);canvas.dataset.leafFlutter=trees.map(tree=>tree.flutterWind).join(",");
  }
  function draw(shadows=true){animateVisuals();const now=performance.now()*.001;if(opticalPond){pondOptics.time(reducedMotion()?0:now);pondOptics.reflect(pool,opticalPond.extent,opticalPond.level,orbitAngle,now,reducedMotion());}renderer.shadowMap.needsUpdate=shadows&&sun.castShadow;renderer.render(scene,camera);canvas.dataset.renderedFrames=String(++renderedFrames);const reflection=pondOptics.stats();canvas.dataset.reflectionPasses=String(reflection.reflectionCount);canvas.dataset.reflectionValid=String(reflection.valid);canvas.dataset.optics="rayleigh-fresnel-beer-lambert";}
  function render(v,hoverId=null,aim=null){
    if((v.terrainRevision||0)!==terrainVersion){terrainVersion=v.terrainRevision||0;terrainHeight=reliefSampler(v.fieldCells,baseTerrainHeight);const pos=surface.geometry.attributes.position;for(let i=0;i<pos.count;i++)pos.setY(i,staticHeight(vertexPoints[i],baseVertexHeights[i]));pos.needsUpdate=true;surface.geometry.computeVertexNormals();surface.geometry.computeBoundingSphere();for(let i=0;i<groundDetails.length;i++){const e=groundDetails[i],x=e.p[0],z=e.p[2];tmp.position.set(x,e.p[1]+staticHeight([x,z],e.base)-e.base,z);tmp.rotation.set(...e.r);tmp.scale.set(...e.s);tmp.updateMatrix();groundGravel.setMatrixAt(i,tmp.matrix);}groundGravel.instanceMatrix.needsUpdate=true;lastGrass=-100;}
    shelterMesh.position.set(REFUGE.p[0],terrainHeight(REFUGE.p),REFUGE.p[1]);supplyMesh.position.set(REFUGE.supplyP[0],terrainHeight(REFUGE.supplyP),REFUGE.supplyP[1]);const rs=v.ecology.refuge;canvas.dataset.refuge=rs?[rs.temperature,rs.water,rs.foodC].join(","):"";
    if(v.fieldCells!==lastFieldCells){fieldGrid=buildFieldGrid(v.fieldCells);lastFieldCells=v.fieldCells;}refreshSoilProfile(v,cellAt);const nestCell=cellAt(...REFUGE.p)||{};nestDetail.update(rs,{moisture:nestCell.moisture,snow:nestCell.snow,wind:nestCell.wind,rain:nestCell.rain,water:nestCell.water,seconds:v.seconds});
    const t=v.seconds,p=v.renderPalette,w=v.weatherNow,day=v.daylight,night=v.nightMix,at=v.atmosphere||{cloud:w.cloud,driftX:0,driftZ:0,windX:0,windZ:0};const solar=v.solar??solarPosition(v.calendar,v.solarPhase),moonState=moonGeometry(v.calendar,v.solarPhase,solar),light=lightingOptics({solar,daylight:day,night,twilight:v.twilight,cloud:at.cloud??w.cloud,humidity:at.humidity??v.ecology.humidity,fog:w.fog,moon:moonState});light.altitude=solar.altitudeDeg;atmosphereView={at,w,night,light};opticalCloud.value=at.cloud??w.cloud;
    const bg=mixHex(mixHex("#f1f4ed","#e8c9a8",v.twilight*.32),"#142031",night*.97);if(scene.background?.isColor)scene.background.set(bg);else scene.background=new THREE.Color(bg);scene.fog.color.copy(scene.background);scene.fog.density=light.fogDensity;
    // Exact three-dimensional sun direction derived from the current
    // calendar. The light-space projection encloses the island/canopy
    // independently of camera orbit, zoom, season or solar elevation.
    const fit=directionalShadowFit(solar.vector,framePoints,{padding:.95,mapSize:sun.shadow.mapSize.x});
    sun.target.position.fromArray(fit.target);sun.position.fromArray(fit.position);
    sun.intensity=light.direct;sun.castShadow=solar.vector[1]>0&&light.direct>0;
    Object.assign(sun.shadow.camera,{left:fit.left,right:fit.right,top:fit.top,bottom:fit.bottom,near:fit.near,far:fit.far});sun.shadow.camera.updateProjectionMatrix();
    // Approximate the solar disc's 0.266° angular radius at a representative
    // 3.5-world-unit caster separation. Diffuse clouds primarily change the
    // direct/diffuse ratio, not the actual geometric shadow direction.
    sun.shadow.radius=clamp(3.5*Math.tan(.2666*Math.PI/180)/fit.texel,1,4)*(1+.25*(at.cloud??w.cloud));sun.shadow.normalBias=Math.max(.003,.65*fit.texel);
    sun.color.setRGB(...light.sunColor);hemi.intensity=light.diffuse;hemi.color.setRGB(...light.sky).lerp(scratch.set(0x91afe0),night*.70);
    moon.target.position.copy(sun.target.position);moon.position.copy(moon.target.position).addScaledVector(new THREE.Vector3(...moonState.vector),28);moon.intensity=light.moonIntensity;
    renderer.toneMappingExposure=light.exposure;canvas.dataset.sunIntensity=String(light.direct);
    canvas.dataset.solarAzimuth=String(solar.azimuthDeg);canvas.dataset.solarElevation=String(solar.altitudeDeg);canvas.dataset.solarDirection=JSON.stringify(fit.direction);
    canvas.dataset.solarDirectWm2=String(light.directNormalWm2);canvas.dataset.solarDiffuseWm2=String(light.diffuseHorizontalWm2);canvas.dataset.solarHorizontalWm2=String(light.horizontalWm2);
    canvas.dataset.solarShadowOffset=JSON.stringify(solarShadowOffset(solar,1));canvas.dataset.solarShadowFrustum=JSON.stringify([fit.left,fit.right,fit.bottom,fit.top,fit.near,fit.far]);canvas.dataset.solarShadowTexel=String(fit.texel);canvas.dataset.solarShadowActive=String(sun.castShadow);
    canvas.dataset.lunarIllumination=String(moonState.illumination);canvas.dataset.lunarElevation=String(moonState.elevation);
    if(v.fieldTick!==lastOpticalField){opticalField.update(v.fieldCells);lastOpticalField=v.fieldTick;}pondOptics.updateBathymetry(terrainHeight,terrainVersion);
    if(lastTex<0||v.fieldTick!==lastField&&t-lastTex>.18||t-lastTex>.65){updateSoil(v);lastField=v.fieldTick;lastTex=t;}
    if(lastGrass<0||t-lastGrass>.45){updateGrass(v);updateLitterGround(v);lastGrass=t;}

    for(let i=0;i<buildings.length;i++){const b=buildings[i],s=v.buildingState[i],tform=buildingTransform(s,b.cx,b.z);if(tform.key!==b.transformKey){b.group.quaternion.fromArray(tform.q);b.group.position.fromArray(tform.offset);const projection=foundationProjection(tform,b.cx,b.z);foundationInv.value[i].fromArray(projection.inverse);foundationCenter.value[i].fromArray(projection.center);foundationPlane.value[i].fromArray(projection.plane);b.transformKey=tform.key;}const damage=s.structure?.crack||0,corrosion=s.structure?.corrosion||0,n=Math.min(b.segments,Math.floor(damage*b.segments*.85));b.crackGeo.setDrawRange(0,n*2);b.cracks.visible=n>0;b.cracks.material.opacity=.20+.44*damage;b.metal.color.copy(b.metalBase).lerp(scratch.set(0x94603f),corrosion*.85);b.metal.roughness=.46+corrosion*.48;b.wall.color.copy(b.wallBase).lerp(scratch.set(0x63766d),s.wet*.27);b.wall.color.lerp(scratch.set(0x897965),clamp((s.weathering||0)*.35+damage*.30,0,.75));b.wall.roughness=clamp(.86-s.wet*.42+(s.weathering||0)*.13,.30,1);b.wall.clearcoat=.01+.30*clamp(s.wallWater/.028)*(1-clamp(s.wallIce/.028));b.wall.clearcoatRoughness=.25+.20*corrosion;b.roof.color.copy(b.roofBase).lerp(scratch.set(0x6d7e75),s.wet*.35).lerp(scratch.set(0xf1f8f6),s.snow);b.roof.color.lerp(scratch.set(0x746c5f),(s.weathering||0)*.32);b.roof.roughness=clamp(.85-s.wet*.42+(s.weathering||0)*.12,.30,1);b.roof.clearcoat=.01+.42*clamp(s.roofWater/.026+s.wet*.4)*(1-clamp(s.snow));b.glass.color.set(0x627f84).lerp(scratch.set(0xffcc7e),s.light*.72);const occupants=v.residents?.filter(person=>person.building===i)||[],home=occupants.filter(person=>person.mode==="home"||person.mode==="sheltering").length;
      const dew=windowDew(s.room,s.wallTemp);b.glass.color.lerp(scratch.set(0xbfcac5),dew*.62);b.glass.roughness=clamp(.12+.57*dew,.12,.69);b.glass.emissiveIntensity=s.light*(.35+night*1.6)*(occupants.length?.16+.84*home/occupants.length:1);
      for(const door of b.doorLeaves){const distance=Math.min(10,...occupants.filter(person=>person.door===door.c&&person.visible).map(person=>person.distance)),open=distance<.55?smooth(1-distance/.55):0;const dt=door.last===null?0:clamp(t-door.last,0,.25);door.last=t;door.angle=reducedMotion()?open*1.43:door.angle+(open*1.43-door.angle)*(1-Math.exp(-dt/.09));door.leaf.rotation.y=-door.angle;}}
    for(let i=0;i<trees.length;i++){const tree=trees[i],[x,z]=treeSpecs[i],local=influenceAtPoint(v.disturbances,[x,z]),stress=v.shakeStress[i],vital=v.treeVital[i],grown=crownAppearance(v.treeBiomass?.[i],p,vital,stress,i===0);
      const airCell=cellAt(x,z),[wx,wz]=windVector(airCell??at,t,[x,z],w.wind),speed=Math.hypot(wx,wz),strength=clamp(speed/5.8,0,1);
      const flex=clamp((.76+.24*grown.fill)*grown.width,.70,1.15),scale=[grown.width,grown.height,grown.width];
      tree.flutterTarget=strength*(.75+.25*grown.fill);tree.bend=tree.motion.sample(t,{windX:wx,windZ:wz,strength,shake:v.treeShake[i],flexibility:flex,reduced:reducedMotion()});
      const hinge=canopyHinge(tree.pivot,tree.bend.x,tree.bend.z,scale);tree.canopy.scale.fromArray(scale);tree.canopy.quaternion.fromArray(hinge.q);tree.canopy.position.fromArray(hinge.offset);tree.flutterDirection.set(speed>1e-10?wx/speed:0,0,speed>1e-10?wz/speed:0).applyQuaternion(tree.canopy.quaternion.clone().invert());
      tree.leafMat.color.setRGB(...canopyLeafTone(i,p,vital,airCell?.rain||0).slice(0,3));tree.leafMat.roughness=clamp(.83-.35*(airCell?.rain||0)+.12*(airCell?.snow||0),.36,.98);tree.leafMat.clearcoat=.015+.34*clamp((airCell?.rain||0)+(airCell?.airHumidity||0)*.25)*(1-clamp(airCell?.snow||0));
      const fill=v.treeLifecycle?.[i]?.phase==="standingDead"?0:grown.fill;tree.flutter.fill.value=fill;tree.flutter.size.value=grown.leafSize;tree.foliage.count=Math.min(tree.leafCount,Math.ceil(tree.leafCount*fill/.96));
      if(i===1){if(tree.blossoms)tree.blossoms.count=Math.round(tree.flowerCount*clamp(p.flower*(.65+.35*vital)*(1-stress)*grown.fill*1.1,0,1));}
      else tree.snowcaps.forEach(c=>{c.visible=p.snowCover>.22;c.scale.copy(c.userData.baseScale).multiplyScalar(.48+p.snowCover*.55);});
      tree.growth=grown;
    }
    updateAirLitter(v);canvas.dataset.treeGrowth=trees.map(tree=>[tree.growth.width,tree.growth.height,tree.growth.fill].join(",")).join("|");
    canvas.dataset.treeBends=trees.map(tree=>tree.bend.x+","+tree.bend.z).join("|");canvas.dataset.treeMotionTime=String(t);
    grassWindUniforms.time.value=t;grassWindUniforms.wind.value=reducedMotion()?0:1;
    scene.environmentIntensity=light.environment;const eco=v.ecology,level=eco.pondLevel,extent=eco.pondExtent;pool.visible=eco.pondVolume>.002;pool.position.y=level;pool.scale.set(pond.rx*extent,pond.rz*extent,1);const aq=eco.waterQuality||{},opt=waterOptics({turbidity:aq.turbidity,algae:aq.algae,doc:aq.carbon?.doc,volume:eco.pondLiquid,wind:w.wind,ice:v.iceCover});waterMat.roughness=opt.roughness;waterMat.depthWrite=v.iceCover>.58;waterMat.envMapIntensity=.28+.14*day;pondOptics.update({...opt,level,windX:at.windX||0,windZ:at.windZ||0,ripples:v.ripples});opticalPond={level,extent};canvas.dataset.waterExtinction=opt.extinction.map(x=>x.toFixed(3)).join(",");canvas.dataset.waterRoughness=String(opt.roughness);canvas.dataset.waterIceFraction=String(v.iceCover);for(let i=0;i<fishGroups.length;i++){const f=fishGroups[i],a=t*(.65+.025*i)*(aq.oxygen<3?.40:1)+i*2.4,r=(.32+.32*random01(i+411))*extent,x=pond.x+Math.cos(a)*pond.rx*r,z=pond.z+Math.sin(a)*pond.rz*r;f.visible=i<(aq.fishCount||0)&&eco.pondLiquid>.04&&v.iceCover<.65;f.position.set(x,Math.max(terrainHeight([x,z])+.045,level-.09-.025*random01(i+421)),z);f.rotation.y=-Math.atan2(Math.cos(a)*pond.rz,-Math.sin(a)*pond.rx);f.userData.fin.rotation.y=reducedMotion()?0:Math.sin(t*8+i)*.5;}
    for(let pi=0;pi<pads.length;pi++){const pad=pads[pi];pad.visible=pi<Math.max(1,Math.round((aq.plants||0)*9500))&&eco.pondVolume>.015&&v.iceCover<.35&&p.winter<.45&&pondFactor([pad.position.x,pad.position.z])<extent*.90;pad.position.y=level+.015+(reducedMotion()?0:Math.sin(t*2.4+pad.position.x)*.004);}padMat.color.set(mixHex("#729a51","#a58e49",p.autumn*.60));let reedTipMax=0;reedGroups.forEach(g=>{const cell=cellAt(g.position.x,g.position.z),[wx,wz]=windVector(cell??at,t,[g.position.x,g.position.z],w.wind),d=g.userData.flex.sample(t,wx,wz,reducedMotion(),airDensity(cell?.airTemp??cell?.temp,cell?.pressure));g.rotation.set(0,0,0);g.scale.y=clamp(.55+(aq.plants||0)*650,.55,1.2);reedTipMax=Math.max(reedTipMax,Math.hypot(d.x,d.z));});canvas.dataset.reedWindTip=String(reedTipMax);
    const gas=gasEmitter.sample(t,(aq.carbon?.methaneFlux||0)*45,reducedMotion()||v.iceCover>.65);let gasCount=0;for(const d of gas){if(gasCount>=22||eco.pondLiquid<.01)break;const angle=random01(d.id+583)*6.283,r=Math.sqrt(random01(d.id+728))*.64*extent,x=pond.x+Math.cos(angle)*pond.rx*r,z=pond.z+Math.sin(angle)*pond.rz*r,age=clamp(t-d.born,0,1),y=terrainHeight([x,z])+.02+(level-terrainHeight([x,z])-.02)*age;if(y>=level-.005)continue;tmp.position.set(x,y,z);tmp.rotation.set(0,0,0);tmp.scale.setScalar(.012+.012*random01(d.id+886));tmp.updateMatrix();gasBubble.setMatrixAt(gasCount++,tmp.matrix);}gasBubble.count=gasCount;gasBubble.instanceMatrix.needsUpdate=true;canvas.dataset.pondGasBubbles=String(gasCount);
    const bed=terrainHeight(v.duckPos),swim=v.iceCover>.58||eco.pondLiquid<.01?0:clamp((level-bed)/(.17*DUCK_SCALE),0,1)*(1-smooth(v.iceCover/.58));const dead=v.duckLifecycle?.phase&&v.duckLifecycle.phase!=="alive",hop=dead?-1:(t-v.hop)/.55,jump=hop>=0&&hop<1?Math.sin(hop*Math.PI)*.48*DUCK_SCALE:0,walk=v.walking&&!reducedMotion(),stride=walk?Math.sin(t*12/Math.sqrt(DUCK_SCALE)):0;
    duck.position.set(v.duckPos[0],bed*(1-swim)+level*swim+jump-swim*.15*DUCK_SCALE,v.duckPos[1]);duck.rotation.y=-v.duckYaw;duck.visible=v.duckLifecycle?.phase!=="decomposed";duck.scale.setScalar(.94*DUCK_SCALE*(dead?Math.max(.20,Math.cbrt(Math.max(0,1-(v.duckLifecycle.returnedC||0)/Math.max(1e-12,v.duckLifecycle.initialC)))):1));duckBody.position.y=Math.abs(stride)*.025;duckBody.rotation.z=walk?stride*.027:0;head.rotation.z=t<v.peckUntil&&!reducedMotion()?-Math.abs(Math.sin(t*10))*.27:0;tail.rotation.y=Math.sin(t*3)*.08;wings.forEach((g,i)=>g.rotation.x=(i?1:-1)*stride*.09);feet.forEach((f,i)=>{f.visible=swim<.45;f.position.x=(i?1:-1)*stride*.12;f.position.y=Math.max(0,(i?1:-1)*stride)*.07;});eyes.forEach(e=>e.scale.y=t%5.9>5.74?.010:.064);plumage.color.set(0xf4d36a).lerp(scratch.set(0xad9057),v.duckWet*.28);wingMat.roughness=.76-v.duckWet*.20;plumage.roughness=.73-v.duckWet*.17;if(dead){duckBody.position.y=0;duckBody.rotation.z=-.18;head.rotation.z=-.42;tail.rotation.y=0;eyes.forEach(e=>e.scale.y=.010);feet.forEach(f=>f.visible=false);plumage.color.set(0xb6a479);}
    const duckAir=cellAt(v.duckPos[0],v.duckPos[1]),duckWind=windVector(duckAir??at,t,v.duckPos,w.wind);poseDetail({time:t,windX:duckWind[0],windZ:duckWind[1],yaw:v.duckYaw,wet:v.duckWet,dead,reduced:reducedMotion()});
    const visiblePeople=people.update(v,terrainHeight,buildings,reducedMotion(),p=>windVector(cellAt(p[0],p[1])??at,t,p,w.wind));canvas.dataset.residentsVisible=String(visiblePeople);canvas.dataset.residentOpacity=people.models.map(m=>m.root.visible?m.materials[0].opacity:0).join(",");canvas.dataset.residentStates=(v.residents||[]).map(r=>r.mode).join(",");canvas.dataset.residentSpeedMS=(v.residents||[]).map(r=>r.speedMS??0).join(",");canvas.dataset.residentStepPhase=(v.residents||[]).map(r=>r.stepPhase??0).join(",");canvas.dataset.calendarDate=v.calendar.date;canvas.dataset.calendarElapsedSeconds=String(v.core.clock.calendarElapsedSeconds);canvas.dataset.timeMode=v.core.clock.timeMode;canvas.dataset.calendarDayType=v.calendar.dayType;canvas.dataset.calendarHoliday=v.calendar.holiday??"";canvas.dataset.residentActivities=(v.residents||[]).map(r=>r.activity??"home").join(",");canvas.dataset.residentInteractions=(v.residents||[]).map(r=>r.interactionKind??"").join(",");canvas.dataset.residentOutings=String((v.residents||[]).reduce((n,r)=>n+(r.leisureOutings||0),0));canvas.dataset.residentGreetings=String((v.residents||[]).reduce((n,r)=>n+(r.greetings||0),0)/2);canvas.dataset.residentScreen=JSON.stringify((v.residents||[]).filter(r=>r.visible).map(r=>{const point=new THREE.Vector3(r.p[0],terrainHeight(r.p)+r.height*.52,r.p[1]).project(camera);return {id:r.id,x:(point.x+1)*viewWidth/2,y:(1-point.y)*viewHeight/2};}));
    syncItems(v);const inspected=v.worldItems.find(o=>o.id===hoverId);hoverRing.visible=!!inspected;if(inspected)hoverRing.position.set(inspected.p[0],terrainHeight(inspected.p)+.068,inspected.p[1]);
    aimGuide.visible=!!aim;
    if(aim){const {p,kind,strength}=aim,r=["rain","wind","heat","cold","shade"].includes(kind)?1.65+.65*strength:kind==="nutrient"?.55:Math.max(.22,(Math.round(1+strength*3)-1)*.19);
      let n=0;for(let i=0;i<64;i++){if(i%4===3)continue;const a=i*Math.PI/32,b=(i+1)*Math.PI/32,q=[p[0]+r*Math.cos(a),p[1]+r*Math.sin(a)],s=[p[0]+r*Math.cos(b),p[1]+r*Math.sin(b)];if(!onIsland(q)||!onIsland(s))continue;aimCoords.set([q[0],terrainHeight(q)+.09,q[1],s[0],terrainHeight(s)+.09,s[1]],n);n+=6;}
      aimGeo.setDrawRange(0,n/3);aimGeo.attributes.position.needsUpdate=true;
      aimMat.color.set(v.nightMix>.55?0xf9d997:0x926b25);
    }
    canvas.dataset.influencePreview=aim?aim.kind:"none";
    for(let i=0;i<forceRings.length;i++){const f=v.disturbances[i],m=forceRings[i];m.visible=!!f;if(f){m.position.set(f.p[0],terrainHeight(f.p)+.063,f.p[1]);m.scale.set(f.radius,f.radius,1);m.material.color.set(forceColors[f.kind]||0xffffff);m.material.opacity=.36*Math.exp(-f.age/f.decay);}}
    for(let i=0;i<ripples.length;i++){const q=v.ripples[i],m=ripples[i];m.visible=false;if(q){const r=.045+q.age*.5,bed=terrainHeight([q.x,q.z]),inPond=pondFactor([q.x,q.z])<extent,water=surfaceWaterSample((a,b)=>gridAt(fieldGrid,a,b),q.x,q.z,bed,waterEligible);m.visible=!inPond&&water.alpha>.05&&water.ice<.5;m.position.set(q.x,inPond?level+.013:bed+water.depth+.009,q.z);m.scale.set(r,r,1);m.material.opacity=.48*(1-q.age/1.05);}}
    for(let i=0;i<4;i++){const m=ripples[41+i],phase=(t*.23+i*.27)%1,r=.08+phase*.23;m.visible=v.iceCover<.4&&eco.pondVolume>.01;m.position.set(pond.x+.40*Math.sin(i*2.4)*extent,level+.012,pond.z+.23*Math.cos(i*2.4)*extent);m.scale.set(r,r*.66,1);m.material.opacity=.14*(1-phase);}
    footprints.count=Math.min(95,v.footprints.length);for(let i=0;i<footprints.count;i++){const f=v.footprints[i];tmp.position.set(f.p[0],terrainHeight(f.p)+.026,f.p[1]);tmp.rotation.set(-Math.PI/2,0,-f.yaw);const s=.075*DUCK_SCALE*(.6+.4*f.strength);tmp.scale.set(s,s*.65,1);tmp.updateMatrix();footprints.setMatrixAt(i,tmp.matrix);color.set(f.snow?0x829a99:0x526b44);footprints.setColorAt(i,color);}footprints.instanceMatrix.needsUpdate=true;if(footprints.instanceColor)footprints.instanceColor.needsUpdate=true;
    let flowCount=0;for(const c of v.fieldCells){if(!c.flowTo||c.flowRate<.00025||flowCount>=395)continue;const [x,z]=c.p,[a,b]=c.flowTo,k=flowCount*6,phase=(t*1.7+c.i*.31+c.j*.13)%1,dx=a-x,dz=b-z;const p1=[x+dx*phase,z+dz*phase],p2=[x+dx*Math.min(1,phase+.38),z+dz*Math.min(1,phase+.38)];flowArray.set([p1[0],terrainHeight(p1)+.035,p1[1],p2[0],terrainHeight(p2)+.035,p2[1]],k);flowCount++;}flowGeo.setDrawRange(0,flowCount*2);flowGeo.attributes.position.needsUpdate=true;flowLines.visible=flowCount>0&&!reducedMotion();weather(v);draw(true);
    canvas.dataset.backend="three-webgl2";canvas.dataset.coreSchema=String(v.core?.schema||0);canvas.dataset.auditPassed=String(v.core?.audit?.ok??false);canvas.dataset.auditSamples=String(v.core?.audit?.samples||0);canvas.dataset.cloudBaseMeters=String(v.atmosphere?.cloudBaseM??"");canvas.dataset.regionWidthMeters=String(v.core?.region?.widthM||0);canvas.dataset.physics=v.physics?.enabled?"rapier-"+v.physics.version:"none";canvas.dataset.physicsBodies=String(v.physics?.bodies||0);canvas.dataset.physicsSteps=String(v.physics?.steps||0);canvas.dataset.physicsContacts=String(v.physics?.contacts||0);canvas.dataset.pondFill=String(eco.pondFill);canvas.dataset.waterBalance=String(eco.waterError);canvas.dataset.heatBalance=String(eco.landHeat?.error??0);canvas.dataset.vaporBalance=String(eco.vaporField?.error??0);canvas.dataset.pondHeatBalance=String(eco.waterQuality?.heatError??0);canvas.dataset.pondOxygenBalance=String(eco.waterQuality?.oxygenError??0);canvas.dataset.groundwaterVolume=String(eco.groundwater?.volume??0);canvas.dataset.carbonBalance=String(eco.carbon?.error??0);canvas.dataset.buildingTransforms=buildings.map(b=>b.transformKey).join("|");canvas.dataset.physicsBuildingTransforms=(v.physics?.buildingKeys||[]).join("|");canvas.dataset.materialDamage=String(eco.materials?.maxDamage??0);canvas.dataset.buildingDamage=String(eco.materials?.buildingDamage??0);canvas.dataset.duckDecision=String(v.brain?.decision??"roam");canvas.dataset.duckLifecycle=String(v.duckLifecycle?.phase??"alive");canvas.dataset.duckVisible=String(duck.visible);const duckScreen=duck.position.clone().add(new THREE.Vector3(0,.30*DUCK_SCALE,0)).project(camera);canvas.dataset.duckScreen=[(duckScreen.x+1)*viewWidth/2,(1-duckScreen.y)*viewHeight/2].join(",");const ns=shelterMesh.position.clone().project(camera);canvas.dataset.nestScreen=[(ns.x+1)*viewWidth/2,(1-ns.y)*viewHeight/2].join(",");canvas.dataset.treeLifecycle=(v.treeLifecycle||[]).map(t=>t.phase).join("|");canvas.dataset.nutrientBalance=String(eco.nError);canvas.dataset.sedimentBalance=String(eco.sedimentError??0);canvas.dataset.terrainRevision=String(v.terrainRevision??0);canvas.dataset.fishCount=String(eco.waterQuality?.fishCount??0);canvas.dataset.roofStorage=String(eco.roofStorage??0);canvas.dataset.duckMemory=String(v.duckMemorySize??0);canvas.dataset.plants=String(eco.plants);canvas.dataset.revision=String(THREE.REVISION);canvas.dataset.drawCalls=String(renderer.info.render.calls);canvas.dataset.triangles=String(renderer.info.render.triangles);canvas.dataset.visualDetail="compact-detail-0.1.10.0";canvas.dataset.architectureDetails=JSON.stringify(buildings.map(b=>b.detail));canvas.dataset.grassTufts=String(grasses.reduce((sum,g)=>sum+g.mesh.count,0));canvas.dataset.grassBlades=String(grasses.reduce((sum,g)=>sum+g.mesh.count*g.mesh.geometry.userData.bladeRanges.length,0));canvas.dataset.grassBladesPerTuft=String(grasses[0]?.mesh.geometry.userData.bladeRanges.length??0);canvas.dataset.foliageElements=String(trees.reduce((sum,tree)=>sum+tree.foliage.count,0));
  }
  // Absolute azimuth: 0° faces the long building frontage from +Z.
  // Fit the full allowed range once, not the current angle. The same orthographic
  // projection is used throughout a drag, so rotation never zooms the world.
  const framePoints=[];
  for(const [x,z] of outline)for(const y of [soilSection.stats.lowestY,.32])for(const dx of [-.36,.36])for(const dz of [-.36,.36])framePoints.push(new THREE.Vector3(x+dx,y,z+dz));
  scene.updateMatrixWorld(true);
  for(const obj of pickable){if(!["building","tree"].includes(obj.userData.hit?.kind))continue;const b=new THREE.Box3().setFromObject(obj);if(b.isEmpty())continue;for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z])framePoints.push(new THREE.Vector3(x,y,z));}
  const framePoint=new THREE.Vector3();
  function projectedBounds(){const b=[0,0,0];for(const p of framePoints){framePoint.copy(p).applyMatrix4(camera.matrixWorldInverse);b[0]=Math.max(b[0],Math.abs(framePoint.x));b[1]=Math.max(b[1],framePoint.y);b[2]=Math.max(b[2],-framePoint.y);}return b;}
  function orientCamera(angle){camera.position.copy(cameraHome).sub(cameraTarget).applyAxisAngle(orbitAxis,(angle-homeAngle)*Math.PI/180).add(cameraTarget);camera.lookAt(cameraTarget);camera.updateMatrixWorld(true);}
  orbitEnvelope=[0,0,0];
  for(let a=-80;a<=80;a+=.5){orientCamera(a);const b=projectedBounds();for(let k=0;k<3;k++)orbitEnvelope[k]=Math.max(orbitEnvelope[k],b[k]);}
  function updateProjection(){const w=viewWidth,h=viewHeight,oy=h*(w<600?.43:.51),margin=.20,scale=Math.min(w/18.25,h/10.25,w/2/(orbitEnvelope[0]+margin),oy/(orbitEnvelope[1]+margin),(h-oy)/(orbitEnvelope[2]+margin));const effective=scale*zoom,vw=w/effective;camera.left=-vw/2+zoomX;camera.right=vw/2+zoomX;camera.top=oy/effective+zoomY;camera.bottom=-(h-oy)/effective+zoomY;camera.updateProjectionMatrix();canvas.dataset.cameraScale=String(effective);canvas.dataset.zoom=String(zoom);canvas.dataset.cameraFrustum=[camera.left,camera.right,camera.top,camera.bottom].join(",");}
  // Pointer-anchored orthographic zoom: the point under the wheel stays
  // fixed, projection (and picking) changes, the physical world does not.
  function setZoomAt(multiplier,clientX,clientY){
    const r=canvas.getBoundingClientRect(),u=clamp((clientX-r.left)/r.width,0,1),v=clamp((clientY-r.top)/r.height,0,1);
    const x=camera.left+(camera.right-camera.left)*u,y=camera.top+(camera.bottom-camera.top)*v,next=clamp(zoom*multiplier,1,6);
    if(next===zoom)return zoom;
    zoom=next;if(zoom===1){zoomX=zoomY=0;updateProjection();return zoom;}
    updateProjection();zoomX+=x-(camera.left+(camera.right-camera.left)*u);zoomY+=y-(camera.top+(camera.bottom-camera.top)*v);updateProjection();return zoom;
  }
  function resetZoom(){zoom=1;zoomX=zoomY=0;updateProjection();}
  function setOrbit(angle){orbitAngle=clamp(Number.isFinite(angle)?angle:homeAngle,-80,80);orientCamera(orbitAngle);canvas.dataset.orbitAngle=String(orbitAngle);canvas.dataset.cameraPosition=camera.position.toArray().join(",");return orbitAngle;}
  function resize(){const r=canvas.getBoundingClientRect(),w=Math.max(1,r.width),h=Math.max(1,r.height);viewWidth=w;viewHeight=h;lastGrass=-100;const viewport=gl.getParameter(gl.MAX_VIEWPORT_DIMS),maxBuffer=gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),samples=gl.getParameter(gl.SAMPLES),ratio=displayPixelRatio(w,h,devicePixelRatio||1,samples,[Math.min(viewport[0],maxBuffer),Math.min(viewport[1],maxBuffer)]);renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);canvas.dataset.renderPixelRatio=String(ratio);canvas.dataset.renderSamples=String(samples);canvas.dataset.renderBuffer=[gl.drawingBufferWidth,gl.drawingBufferHeight].join(",");pondOptics.resize(w<600);updateProjection();scene.updateMatrixWorld(true);}
  setOrbit(homeAngle);
  function pick(e){
    const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return null;
    ndc.set((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);ray.setFromCamera(ndc,camera);
    for(const intersect of ray.intersectObjects(pickable,true)){let o=intersect.object;while(o&&!o.userData.hit)o=o.parent;const hit=o?.userData.hit;if(!hit||hit.kind==="resident"&&!o.visible)continue;if(hit.kind==="ground"){const p=[intersect.point.x,intersect.point.z];if(onIsland(p))return {kind:"ground",p};}else return {...hit};}
    return null;
  }
  const contextLost=e=>{e.preventDefault();onLost();};canvas.addEventListener("webglcontextlost",contextLost);let disposed=false;
  return Object.freeze({render,redraw:()=>draw(false),resize,pick,setOrbit,setZoomAt,resetZoom,homeAngle,revision:THREE.REVISION,dispose(){if(disposed)return;disposed=true;canvas.removeEventListener("webglcontextlost",contextLost);const geos=new Set(),mats=new Set(),textures=new Set(cloudTextures);scene.traverse(o=>{if(o.geometry)geos.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){mats.add(m);for(const x of Object.values(m))if(x?.isTexture)textures.add(x);}});for(const g of geos)g.dispose();for(const m of mats)m.dispose();for(const t of textures)t.dispose();opticalField.dispose();pondOptics.dispose();environment.dispose();renderer.dispose();renderer.forceContextLoss();}});
}
