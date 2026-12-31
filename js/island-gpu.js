import {createTerrainFrameBuilder,waterRenderEligible as waterEligible,TERRAIN_TEXTURE_WIDTH,TERRAIN_TEXTURE_HEIGHT} from "./island-terrain-render.js?v=worker-1";
import {clampViewZoom,viewProjection} from "./island-camera.js?v=zoom-1";
import {lowPlantState,treeBoleGeometry,BOLE_TOP,TREE_TOP} from "./island-allometry.js?v=worker-1";
import {ACTIVE_LAYOUT} from "./island-layout.js?v=worker-1";
import {WORLD} from "./island-core.js?v=worker-1";
import {waterOptics,moonGeometry,lightingOptics,cloudOptics,windowDew} from "./island-optics.js?v=worker-1";
import {fieldOpticalTexture,augmentSoilShader,createPondOptics,installGrassOptics} from "./island-optical-render.js?v=worker-1";
import {fieldFractionX,fieldFractionZ} from "./island-core.js?v=worker-1";
import {surfaceWaterSample} from "./island-surface-water.js?v=worker-1";
import {createPeople} from "./island-people-render.js?v=worker-1";
import {turfAppearance,crownAppearance} from "./island-vegetation.js?v=worker-1";
import {createCloudMotion,cloudPlacement,foundationProjection,smoothLeafWind} from "./island-visual-motion.js?v=worker-1";
import {createRoofDrips} from "./island-drips.js?v=roof-drips-1";
import {createCanopyMotion,canopyHinge} from "./island-motion.js?v=growth-1";
import {buildFieldGrid,gridAt} from "./island-performance.js?v=worker-1";
import {materialResponse,buildingTransform} from "./island-materials.js?v=behavior-1";
import {reliefSampler,PLANTS} from "./island-systems.js?v=worker-1";
import {seededRandom,fbm,microSurface,textureRepeat,rockShape,leafShape,grassTuft,needleSprig,organicVolume,webbedFoot,instanceSet,mergeStatic,brickFinish,grassWind,leafFlutter} from "./island-detail.js?v=growth-1";
// Three.js WebGL 2 renderer. All inputs are read-only world snapshots.
// The renderer cannot set animal routes or mutate ecological state.
import * as THREE from "../vendor/three/three.module.js";
import {REFUGE,REFUGE_PARTS,DUCK_SCALE,yTransferBeams,clamp,outline,mixHex,smooth,random01,trailZ,letters,bw,bh,gap,startX,treeSpecs,treeKinds,treeNeedle,buildingZones,dist,itemTypes,puddles,pond,pondFactor,onIsland,influenceAtPoint,terrainHeight as baseTerrainHeight,terrainMesh,islandResidents} from "./island-world.js?v=worker-1";

export function createIslandRenderer(canvas,{reducedMotion=()=>false,onLost=()=>{}}={}){
  let terrainHeight=baseTerrainHeight,terrainVersion=-1;
  canvas.dataset.islandLayout=ACTIVE_LAYOUT.id;canvas.dataset.environmentCells=String(ACTIVE_LAYOUT.cellCount);
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:"high-performance"});
  const gl=renderer.getContext(),debug=gl.getExtension("WEBGL_debug_renderer_info"),device=debug?String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)):"";canvas.dataset.gpuAcceleration=device?(/swiftshader|llvmpipe|software|warp|basic render/i.test(device)?"software":"hardware"):"unknown";
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.autoUpdate=false;
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-10,10,6,-6,.1,100);
  const cameraHome=new THREE.Vector3(10,11.77,16),cameraTarget=new THREE.Vector3(0,.02,0),orbitAxis=new THREE.Vector3(0,1,0);
  const homeAngle=Math.atan2(cameraHome.x-cameraTarget.x,cameraHome.z-cameraTarget.z)*180/Math.PI;
  let orbitAngle=homeAngle,viewZoom=1,viewWidth=1,viewHeight=1,orbitEnvelope=null;
  camera.position.copy(cameraHome);camera.lookAt(cameraTarget);camera.updateMatrixWorld(true);
  const hemi=new THREE.HemisphereLight(0xfff5d9,0x657c75,1.5),sun=new THREE.DirectionalLight(0xffedc1,2.0),moon=new THREE.DirectionalLight(0xa7c6ff,.22);
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-10*ACTIVE_LAYOUT.sx,right:10*ACTIVE_LAYOUT.sx,top:9*ACTIVE_LAYOUT.sz,bottom:-9*ACTIVE_LAYOUT.sz,near:.1,far:45});sun.shadow.bias=-.00015;sun.shadow.normalBias=.022;sun.shadow.radius=2;
  scene.add(hemi,sun,sun.target,moon,moon.target);moon.position.set(-6,12,8);
  scene.fog=new THREE.FogExp2(0xe1ebdb,.002);
  // A procedural sky environment supplies real specular image-based lighting.
  const envW=128,envH=64,envBytes=new Uint8Array(envW*envH*4);
  for(let j=0;j<envH;j++)for(let i=0;i<envW;i++){const v=j/(envH-1),h=Math.sin(v*Math.PI),idx=(j*envW+i)*4;const top=[117,171,211],horizon=[230,232,208],ground=[88,105,90];const a=v<.5?top:ground,b=horizon,f=Math.pow(h,4);for(let k=0;k<3;k++)envBytes[idx+k]=Math.round(a[k]*(1-f)+b[k]*f);envBytes[idx+3]=255;}
  const env=new THREE.DataTexture(envBytes,envW,envH);env.colorSpace=THREE.SRGBColorSpace;env.mapping=THREE.EquirectangularReflectionMapping;env.needsUpdate=true;
  const pmrem=new THREE.PMREMGenerator(renderer),environment=pmrem.fromEquirectangular(env);scene.environment=environment.texture;scene.environmentIntensity=.42;env.dispose();pmrem.dispose();
  const ray=new THREE.Raycaster(),ndc=new THREE.Vector2(),pickable=[],tmp=new THREE.Object3D(),color=new THREE.Color(),scratch=new THREE.Color(),up=new THREE.Vector3(0,1,0);ray.layers.enable(1);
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
    const data=terrainMesh(),g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.BufferAttribute(new Float32Array(data.vertices),3));g.setIndex(new THREE.BufferAttribute(data.indices,1));const p=g.attributes.position,uv=[];for(let i=0;i<p.count;i++)uv.push((p.getX(i)-ACTIVE_LAYOUT.textureBounds.x)/ACTIVE_LAYOUT.textureBounds.width,(p.getZ(i)-ACTIVE_LAYOUT.textureBounds.z)/ACTIVE_LAYOUT.textureBounds.depth);g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));g.computeVertexNormals();return g;
  }
  const TX=TERRAIN_TEXTURE_WIDTH,TZ=TERRAIN_TEXTURE_HEIGHT,texData=new Uint8Array(TX*TZ*4),roughData=new Uint8Array(TX*TZ*4),tex=new THREE.DataTexture(texData,TX,TZ),roughTex=new THREE.DataTexture(roughData,TX,TZ);
  tex.colorSpace=THREE.SRGBColorSpace;for(const q of [tex,roughTex]){q.magFilter=THREE.LinearFilter;q.minFilter=THREE.LinearFilter;q.generateMipmaps=false;q.needsUpdate=true;}
  const soilMicro=textureRepeat(microSurface("soil"),22,14),stoneMicro=textureRepeat(microSurface("rock"),2,2),plasterMicro=microSurface("plaster"),barkMicro=textureRepeat(microSurface("bark"),1,3),downMicro=microSurface("feather");
  const opticalField=fieldOpticalTexture(),opticalCloud={value:0};let lastOpticalField=-100;
  const soilMat=new THREE.MeshPhysicalMaterial({color:0xffffff,map:tex,roughnessMap:roughTex,normalMap:soilMicro.normalMap,normalScale:new THREE.Vector2(.40,.40),roughness:1,clearcoat:.15,clearcoatRoughness:.32});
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
  // Subdivided natural cliff side. The upper boundary stays exactly aligned
  // with the shared terrain; lower geological strata vary independently.
  const edgeSamples=[];for(let i=0;i<outline.length;i++){const a=outline[i],b=outline[(i+1)%outline.length],n=Math.ceil(dist(a,b)/.25);for(let j=0;j<n;j++){const f=j/n;edgeSamples.push([a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f]);}}
  const R=edgeSamples.length,layers=[];
  for(let k=0;k<5;k++){const ring=[];for(let i=0;i<R;i++){const [x,z]=edgeSamples[i],noise=.5*Math.sin(i*.71)+.5*Math.sin(i*.23+k*.5),base=[0,-.17,-.39,-.72,-1.08][k],rad=[1,1.014,.985,.925,.72][k],shift=k===0?0:(noise*.009+Math.sin(i*1.7+k)*.008);
      ring.push([x*(rad+shift),base+(k===0?0:noise*[0,.045,.09,.10,.055][k]),z*(rad+shift)]);}
    layers.push(ring);
  }
  const turfSide=material(0xffffff,{vertexColors:true,normalMap:stoneMicro.normalMap,normalScale:new THREE.Vector2(.55,.55),side:THREE.DoubleSide}),
    rock1=material(0xffffff,{vertexColors:true,map:stoneMicro.map,normalMap:stoneMicro.normalMap,roughnessMap:stoneMicro.roughnessMap,side:THREE.DoubleSide}),
    rock2=material(0x495344,{map:stoneMicro.map,normalMap:stoneMicro.normalMap,roughnessMap:stoneMicro.roughnessMap,side:THREE.DoubleSide});
  function geology(k,mat,base){
    const pos=[],uv=[],idx=[],cols=[],c=new THREE.Color(),b=new THREE.Color(base);
    for(let j=0;j<2;j++)for(let i=0;i<R;i++){const p=layers[k+j][i];pos.push(...p);uv.push(i*.14,p[1]*1.7);c.copy(b).multiplyScalar(.75+.30*random01(i*3+k*91)+.10*Math.sin(i*.6+k));cols.push(c.r,c.g,c.b);}
    for(let i=0;i<R;i++){const j=(i+1)%R;idx.push(i,j,R+j,i,R+j,R+i);}
    const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));g.setAttribute("color",new THREE.Float32BufferAttribute(cols,3));g.setIndex(idx);g.computeVertexNormals();return mesh(g,mat);
  }
  geology(0,turfSide,0xffffff);geology(1,rock1,0xa1936b);geology(2,rock1,0x7b816b);geology(3,rock1,0x52665b);
  const bottom=mesh(terrainGeo(false),rock2,scene,0,-1.08,0,.72,1,.72,false);
  const rockShapes=[rockShape(91),rockShape(121),rockShape(161)],gravelShape=rockShape(303,0),gravelMat=material(0xffffff,{map:stoneMicro.map,normalMap:stoneMicro.normalMap,roughnessMap:stoneMicro.roughnessMap});
  for(let shape=0;shape<3;shape++){const specs=[];for(let i=shape;i<R;i+=3){if(random01(i+781)<.28)continue;const [x,y,z]=layers[2+(i%2)][i],rng=seededRandom(i+1872),size=.075+rng()*.13;specs.push({p:[x*.998,y,z*.998],r:[rng()*.9,rng()*6.28,rng()*.6],s:[size*(.7+rng()*1.4),size*(.6+rng()*.7),size*(.8+rng())],c:[0x807769,0x647063,0x938d79][i%3]});}
    instanceSet(scene,rockShapes[shape],gravelMat,specs,{shadow:true});
  }
  // The compact insulated hut, bowl and dry tray share the simulation location.
  const shelterMesh=tag(new THREE.Group(),{kind:"refuge"});scene.add(shelterMesh);const shelterWood=material(0x97836a,{roughness:.87}),shelterRoof=material(0x586b60,{roughness:.72}),shelterBowl=material(0x8b938e,{roughness:.42,metalness:.18}),shelterWaterMat=material(0x7faeb3,{roughness:.12}),shelterGrainMat=material(0xc5a060,{roughness:.93});
  for(const b of REFUGE_PARTS)box(shelterMesh,b.kind==="roof"?shelterRoof:shelterWood,b.x,b.y,b.z,b.w,b.h,b.d);
  for(const x of [-.25,.25])box(shelterMesh,shelterBowl,x,.025,-.20,.25,.050,.19);
  const refugeSnowMesh=box(shelterMesh,material(0xe4ece8,{roughness:.78}),0,.638,0,1.17,.030,.91);
  const refugeWaterMesh=box(shelterMesh,shelterWaterMat,-.25,.059,-.20,.215,.012,.15),refugeGrainMesh=box(shelterMesh,shelterGrainMat,.25,.059,-.20,.215,.012,.15);
  // Independently lit, closed letter buildings. Occupied bitmap cells become real solids.
  const buildings=[];
  for(let index=0;index<letters.length;index++){
    const grid=letters[index],b=buildingZones[index],cx=(b.x1+b.x2)/2,z=(b.z1+b.z2)/2,group=tag(new THREE.Group(),{kind:"building",index});scene.add(group);
    const wall=brickFinish(physical([0xe3d6b1,0xcbd9c0,0xe6c18e,0xd9d5c7][index],{map:plasterMicro.map,normalMap:plasterMicro.normalMap,normalScale:new THREE.Vector2(.34,.34)}),index+1),roof=physical(0xb7b19d,{map:plasterMicro.map,normalMap:plasterMicro.normalMap}),frame=material(0xb7b5a1),glass=physical(0x486c76,{roughness:.16,metalness:0,ior:1.52,clearcoat:.18,emissive:0xffb862,emissiveIntensity:0}),door=material(0x59766d,{normalMap:barkMicro.normalMap,normalScale:new THREE.Vector2(.20,.20)}),plinth=material(0x798779,{map:stoneMicro.map,normalMap:stoneMicro.normalMap}),trim=material(0xebe3cb),metal=material(0x647979,{metalness:.45,roughness:.46}),brass=material(0xcaa75d,{metalness:.55,roughness:.4}),grime=material(0x9a9c8b);
    const doorLeaves=[],interior=material(0x43504a);const hasDoor=(r,c)=>r===grid.length-1&&(c+index)%4===0&&grid[r][c]==="1";const occupied=(r,c)=>r>=0&&r<grid.length&&c>=0&&c<5&&grid[r][c]==="1";
    box(group,plinth,cx,.045,z,2.62,.09,1.23);for(let j=0;j<10;j++)box(group,trim,cx-1.19+j*.265,.086,z+.60,.249,.028,.095);
    for(let r=0;r<grid.length;r++){
      for(let c=0;c<5;){
        if(!occupied(r,c)){c++;continue;}if(hasDoor(r,c)){const x=startX+index*(5*bw+gap)+(c+.5)*bw,y=(grid.length-r-.5)*bh+.09;box(group,wall,x,y,z-.065,bw,bh,.91);box(group,wall,x-bw*.375,y,z+.474,bw*.25,bh,.13);box(group,wall,x+bw*.375,y,z+.474,bw*.25,bh,.13);box(group,wall,x,.572,z+.474,bw*.50,.116,.13);box(group,interior,x,.29,z+.392,.225,.40,.014);c++;continue;}let end=c+1;while(end<5&&occupied(r,end)&&!hasDoor(r,end))end++;
        const x=startX+index*(5*bw+gap)+(c+end)*bw/2,y=(grid.length-r-.5)*bh+.09;
        box(group,wall,x,y,z,(end-c)*bw,bh,1.04);
        c=end;
      }
      for(let c=0;c<5;c++){if(!occupied(r,c))continue;const x=startX+index*(5*bw+gap)+(c+.5)*bw,y=(grid.length-r-.5)*bh+.09;
        if(!occupied(r-1,c)){
          box(group,roof,x,y+bh*.5+.035,z,bw+.032,.07,1.10);
          box(group,trim,x,y+bh*.5-.016,z+.552,bw+.02,.035,.045);
          box(group,metal,x,y+bh*.5+.025,z+.573,bw+.014,.018,.034);
          for(let k=0;k<4;k++)box(group,metal,x-bw*.42+k*bw*.25,y+bh*.5+.073,z,.014,.012,1.06);
          if(!occupied(r,c+1)){box(group,metal,x+bw*.48,y+bh*.5-.28,z+.563,.025,.53,.027);box(group,metal,x+bw*.48,y+bh*.5-.55,z+.585,.03,.04,.06);}
        }
        if(r===grid.length-1&&((c+index)%4===0)){
          for(const side of [-1,1]){box(group,trim,x+side*.144,.31,z+.533,.038,.43,.048);box(group,frame,x+side*.114,.30,z+.560,.018,.39,.026);}box(group,trim,x,.525,z+.533,.32,.038,.048);box(group,frame,x,.490,z+.560,.25,.035,.026);const doorLeaf=new THREE.Group();doorLeaf.position.set(x-.105,.30,z+.581);group.add(doorLeaf);box(doorLeaf,door,.105,0,0,.21,.345,.021);doorLeaves.push({c,leaf:doorLeaf,angle:0,last:null});
          box(group,trim,x,.515,z+.575,.32,.032,.051);box(group,plinth,x,.091,z+.60,.34,.075,.18);box(group,plinth,x,.047,z+.69,.38,.04,.15);
          for(let j=0;j<3;j++)box(doorLeaf,frame,.037+j*.067,0,.013,.008,.315,.008);
          box(doorLeaf,brass,.177,0,.022,.022,.025,.027);
        }else if((r+c)%2===1){
          const ww=.275+random01(index*79+r*7+c)*.035,hh=.20+random01(index*111+r*11+c)*.038;
          box(group,trim,x,y,z+.53,ww+.035,hh+.045,.055);box(group,frame,x,y,z+.561,ww,hh,.026);box(group,glass,x,y,z+.579,ww-.047,hh-.037,.014);
          box(group,frame,x,y,z+.591,.016,hh-.009,.013);box(group,frame,x,y+.015,z+.592,ww-.018,.013,.014);
          box(group,trim,x,y-hh*.54,z+.585,ww+.07,.033,.116);box(group,plinth,x,y+hh*.56,z+.561,ww+.07,.029,.06);
          if(random01(index*29+r*9+c)>.72){box(group,grime,x-ww*.32,y-hh*.77,z+.522,.020,.11,.002);}
        }
        if(c===4&&!occupied(r,c+1)&&r%2===0){box(group,trim,x+bw*.51,y,z,.04,.26,.32);box(group,frame,x+bw*.55,y,z,.024,.22,.28);box(group,glass,x+bw*.58,y,z,.014,.17,.24);box(group,trim,x+bw*.60,y-.115,z,.07,.027,.35);box(group,frame,x+bw*.59,y,z,.017,.18,.017);}
      }
    }
    // Steel transfer girders are recessed from the façade and anchored in the right core.
     if(index===2)for(const beam of yTransferBeams)box(group,metal,beam.x,beam.y,beam.z,beam.w,beam.h,beam.d);
     // Batch the static letter blocks, window frames and roof pieces by material.
    const batches=new Map();for(const part of [...group.children]){if(part.geometry!==cube)continue;let batch=batches.get(part.material);if(!batch){batch=[];batches.set(part.material,batch);}part.updateMatrix();batch.push(part.matrix.clone());group.remove(part);}
    for(const [mat,matrices] of batches){const batch=new THREE.InstancedMesh(cube,mat,matrices.length);matrices.forEach((m,i)=>batch.setMatrixAt(i,m));batch.instanceMatrix.needsUpdate=true;batch.castShadow=true;batch.receiveShadow=true;group.add(batch);}
    // Cracks are procedural line segments on occupied masonry cells; the
    // cumulative damage budget determines the count, not a looping animation.
    const crackPoints=[];for(let r=0;r<grid.length;r++)for(let c=0;c<5;c++){if(!occupied(r,c)||random01(index*217+r*17+c*7)>.58)continue;const x=startX+index*(5*bw+gap)+(c+.5)*bw,y=(grid.length-r-.5)*bh+.09,seed=index*117+r*17+c,xx=x+(random01(seed+111)-.5)*bw*.42,zz=z+.524;const points=[[xx,y+bh*.41,zz],[xx+bw*.13,y+bh*.12,zz],[xx-bw*.12,y-bh*.05,zz],[xx+bw*.05,y-bh*.40,zz]];for(let k=0;k<points.length-1;k++)crackPoints.push(...points[k],...points[k+1]);}
    const crackGeo=new THREE.BufferGeometry();crackGeo.setAttribute("position",new THREE.Float32BufferAttribute(crackPoints,3));crackGeo.setDrawRange(0,0);const cracks=new THREE.LineSegments(crackGeo,new THREE.LineBasicMaterial({color:0x5e5147,transparent:true,opacity:.72,depthWrite:false}));cracks.visible=false;group.add(cracks);
    const eaves=[];for(let c=0;c<5;c++){const r=grid.findIndex(row=>row[c]==="1");if(r>=0)eaves.push({x:startX+index*(5*bw+gap)+(c+.5)*bw,y:(grid.length-r)*bh+.12,z:z+.615});}
    buildings.push({group,cx,z,eaves,doorLeaves,drips:createRoofDrips(),wall,roof,glass,metal,metalBase:metal.color.clone(),crackGeo,cracks,segments:crackPoints.length/6,wallBase:wall.color.clone(),transformKey:null});
  }
  const people=createPeople(scene,islandResidents);people.models.forEach((p,index)=>tag(p.root,{kind:"resident",index}));
  // Multiple branch orders and individually oriented instanced needles/leaves:
  // the two species retain distinct silhouettes even after seasonal transitions.
  const trees=[],leafGeo=leafShape(),sprigGeo=needleSprig(71);
  const litterMat=material(0xffffff,{side:THREE.DoubleSide,roughness:.91}),leafGround=new THREE.InstancedMesh(leafGeo,litterMat,Math.round(2200*ACTIVE_LAYOUT.areaScale)),leafAir=new THREE.InstancedMesh(leafGeo,litterMat,Math.round(100*ACTIVE_LAYOUT.areaScale));for(const m of [leafGround,leafAir]){m.count=0;m.frustumCulled=false;m.receiveShadow=true;scene.add(m);}
  const woodFragments=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,8),material(0x806346,{map:barkMicro.map,roughness:.93}),ACTIVE_LAYOUT.cellCount),fungalStems=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,7),material(0xc5b39b,{roughness:.91}),ACTIVE_LAYOUT.cellCount),fungalCaps=new THREE.InstancedMesh(new THREE.SphereGeometry(1,8,6,0,Math.PI*2,0,Math.PI/2),material(0xad8155,{roughness:.92}),ACTIVE_LAYOUT.cellCount),forestTmp=new THREE.Object3D();for(const mesh of [woodFragments,fungalStems,fungalCaps]){mesh.count=0;mesh.frustumCulled=false;mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);}
  function updateForestGround(v){let wood=0,fungi=0;for(const c of v.fieldCells){if(c.pondCell||buildingZones.some(b=>c.p[0]>b.x1&&c.p[0]<b.x2&&c.p[1]>b.z1&&c.p[1]<b.z2))continue;const [x,z]=c.p,y=terrainHeight(c.p);if(c.woodC>.0005&&wood<woodFragments.instanceMatrix.count){const len=clamp(.17+.34*Math.sqrt(c.woodC/.06),.17,.52),r=clamp(.013+.018*Math.sqrt(c.woodC/.04),.012,.045);forestTmp.position.set(x,y+r,z);forestTmp.rotation.set(0,c.woodAz||0,Math.PI/2,"YXZ");forestTmp.scale.set(r,len,r);forestTmp.updateMatrix();woodFragments.setMatrixAt(wood++,forestTmp.matrix);}if(c.fungalC>.0012&&c.moisture>.40&&c.snow<.15&&c.soilTemp>4&&c.soilTemp<26&&fungi<fungalCaps.instanceMatrix.count){const a=random01(c.i*147+c.j*513),h=clamp(.035+.018*Math.sqrt(c.fungalC/.001),.035,.08),r=h*.55,px=x+(a-.5)*.22,pz=z+(random01(c.i*331+c.j*129)-.5)*.22,gy=terrainHeight([px,pz]);forestTmp.rotation.set(0,0,0,"XYZ");forestTmp.position.set(px,gy+h/2,pz);forestTmp.scale.set(r*.22,h,r*.22);forestTmp.updateMatrix();fungalStems.setMatrixAt(fungi,forestTmp.matrix);forestTmp.position.y=gy+h;forestTmp.scale.set(r,h*.38,r);forestTmp.updateMatrix();fungalCaps.setMatrixAt(fungi++,forestTmp.matrix);}}
    woodFragments.count=wood;fungalStems.count=fungalCaps.count=fungi;for(const mesh of [woodFragments,fungalStems,fungalCaps])mesh.instanceMatrix.needsUpdate=true;canvas.dataset.woodFragments=String(wood);canvas.dataset.fungalFruiting=String(fungi);}
  for(let i=0;i<treeSpecs.length;i++){
    const [x,z,s]=treeSpecs[i],root=tag(new THREE.Group(),{kind:"tree",index:i});root.position.set(x,terrainHeight([x,z]),z);root.scale.setScalar(s);scene.add(root);
    const rng=seededRandom(3857+i*1901),bark=material(i?0x786047:0x6d523d,{map:barkMicro.map,normalMap:barkMicro.normalMap,roughnessMap:barkMicro.roughnessMap,normalScale:new THREE.Vector2(.65,.65)}),leafMat=physical(i?0x729c52:0x3d6c45,{side:THREE.DoubleSide,roughness:.87,ior:1.42,clearcoat:.10}),snowMat=material(0xe5efea),blossomMat=material(0xffd9de,{roughness:.89}),canopy=new THREE.Group();root.add(canopy);
    const nominal=treeBoleGeometry(null,s,treeNeedle(i)),localRadius=nominal.radius/nominal.scale,trunk=[[0,0,0],[0,.32,0],[0,BOLE_TOP,0],[-.018,.98,-.008],[.013,1.38,.008],[.006,TREE_TOP,-.012]];
    // A separate axial lower bole matches the physical DBH proxy. Scale its
    // radius without rebuilding bark geometry, keeping canopy hinge attached.
    const bole=branch(root,trunk[0],trunk[2],localRadius,localRadius,bark);
    for(let j=2;j<trunk.length-1;j++)branch(canopy,trunk[j],trunk[j+1],localRadius*(1-(j-2)*.27),localRadius*(.73-(j-2)*.27),bark);
    for(let k=0;k<7;k++){const a=k*2.4+rng()*.35,r=.075+rng()*.05;branch(root,[0,.055,0],[Math.cos(a)*r,.012,Math.sin(a)*r],localRadius*(.40+rng()*.15),localRadius*.08,bark);}
    const leafSpecs=[],snowcaps=[],flowerSpecs=[];
    if(treeNeedle(i)){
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
    mergeStatic(root,m=>m.material===bark&&m!==bole);mergeStatic(canopy,m=>m.material===bark);
    if(treeNeedle(i))leafSpecs.sort((a,b)=>random01(a.p[0]*97+a.p[1]*53+a.p[2]*13)-random01(b.p[0]*97+b.p[1]*53+b.p[2]*13));
    const foliage=instanceSet(canopy,treeNeedle(i)?sprigGeo:leafGeo,leafMat,leafSpecs,{shadow:true}),depthMat=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide}),flutter=leafFlutter(leafMat,depthMat,treeNeedle(i));foliage.customDepthMaterial=depthMat;flutter.total.value=leafSpecs.length;
    const blossoms=flowerSpecs.length?instanceSet(canopy,smallSphere,blossomMat,flowerSpecs,{shadow:false}):null;
    trees.push({root,canopy,bole,localRadius,pivot:trunk[2],motion:createCanopyMotion(i),bend:{x:0,z:0},flutter,flutterWind:0,flutterTarget:0,leafMat,foliage,leafCount:leafSpecs.length,snowcaps,blossoms,flowerCount:flowerSpecs.length});
  }
  const grassSeed=seededRandom(3546),grassMat=material(0xffffff,{side:THREE.DoubleSide,roughness:.93}),grassSpecs=[],grassWindUniforms=installGrassOptics(grassMat,opticalField),blades=[grassTuft(11),grassTuft(72),grassTuft(198)];
  for(let i=0;i<Math.round(6500*ACTIVE_LAYOUT.areaScale)&&grassSpecs.length<Math.round(1850*ACTIVE_LAYOUT.areaScale);i++){
    const x=(-7.85+15.7*grassSeed())*ACTIVE_LAYOUT.sx,z=(-4.72+9.44*grassSeed())*ACTIVE_LAYOUT.sz;
    if(!onIsland([x,z])||pondFactor([x,z])<1.19||Math.abs(z-trailZ(x))<.47||buildingZones.some(b=>x>b.x1-.12&&x<b.x2+.12&&z>b.z1-.12&&z<b.z2+.12)||treeSpecs.some(([tx,tz])=>dist([tx,tz],[x,z])<.20))continue;
    const patch=fbm(x*.76+10,z*.81+10,91),path=Math.abs(z-trailZ(x));if(grassSeed()> .38+patch*.84)continue;
    grassSpecs.push({x,z,base:baseTerrainHeight([x,z]),rot:grassSeed()*6.283,scale:(.35+grassSeed()*.74)*(path<.64?.52:1),tone:grassSeed(),variant:i%3});
  }
  const grasses=blades.map((blade,i)=>{const entries=grassSpecs.filter(p=>p.variant===i);const m=new THREE.InstancedMesh(blade,grassMat,entries.length);m.receiveShadow=true;scene.add(m);return {mesh:m,entries};});
  // Fine static gravel is deliberately smaller than the simulated loose rocks.
  // It visually marks worn paths and exposed soil, without adding hidden bodies.
  const groundDetails=[];
  for(let i=0;i<Math.round(340*ACTIVE_LAYOUT.sx);i++){
    const x=(-7.65+15.3*random01(i+13141))*ACTIVE_LAYOUT.sx,z=trailZ(x)+(random01(i+5122)-.5)*.90;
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
    mergeStatic(group);reedGroups.push(group);
  }
  // Small floating leaf pads with radial vein marks; their visibility follows
  // the pond and seasons. They are ecological scenery, not loose rigid bodies.
  const padRoot=new THREE.Group();scene.add(padRoot);const padGeo=new THREE.BufferGeometry(),padPos=[0,0,0],padUV=[.5,.5],padIdx=[],padN=21;
  for(let j=0;j<=padN;j++){const a=.22+(6.283-.44)*j/padN,r=.94+.035*Math.sin(a*8);padPos.push(r*Math.cos(a),.025*Math.sin(a*3),r*Math.sin(a));padUV.push(.5+.5*Math.cos(a),.5+.5*Math.sin(a));if(j>0)padIdx.push(0,j+1,j);}
  padGeo.setAttribute("position",new THREE.Float32BufferAttribute(padPos,3));padGeo.setAttribute("uv",new THREE.Float32BufferAttribute(padUV,2));padGeo.setIndex(padIdx);padGeo.computeVertexNormals();const padMat=material(0x6b9854,{side:THREE.DoubleSide,roughness:.44}),pads=[];
  for(let i=0;i<9;i++){const a=i*2.399963,r=.22+.46*random01(i+8203),size=.054+.046*random01(i+927);const o=mesh(padGeo,padMat,padRoot,pond.x+pond.rx*r*Math.cos(a),.052,pond.z+pond.rz*r*Math.sin(a),size,size,size,false);o.rotation.y=a;pads.push(o);}
  const puddleMat=new THREE.MeshPhysicalMaterial({color:0xffffff,vertexColors:true,transparent:true,opacity:1,ior:1.333,roughness:.18,clearcoat:.48,clearcoatRoughness:.18,side:THREE.DoubleSide,depthWrite:false});
  const groundWaterGeo=new THREE.BufferGeometry(),waterBase=terrainMesh(),waterPos=new Float32Array(waterBase.vertices),waterColors=new Float32Array(waterPos.length/3*4);groundWaterGeo.setAttribute("position",new THREE.BufferAttribute(waterPos,3));groundWaterGeo.setAttribute("color",new THREE.BufferAttribute(waterColors,4));const wetIndices=new Uint32Array(waterBase.indices.length),wetIndexAttribute=new THREE.BufferAttribute(wetIndices,1).setUsage(THREE.DynamicDrawUsage);groundWaterGeo.setIndex(wetIndexAttribute);const waterNormals=new Float32Array(waterPos.length);for(let i=1;i<waterNormals.length;i+=3)waterNormals[i]=1;groundWaterGeo.setAttribute("normal",new THREE.BufferAttribute(waterNormals,3));groundWaterGeo.setDrawRange(0,0);const groundWater=new THREE.Mesh(groundWaterGeo,puddleMat);groundWater.frustumCulled=false;groundWater.visible=false;scene.add(groundWater);reflectionHidden.push(groundWater);
  // Sculpted organic duck proportions. Parametric volumes, layered feathers
  // and flexible foot webbing replace the earlier collection of simple balls.
  const duck=tag(new THREE.Group(),{kind:"duck"});scene.add(duck);duck.scale.setScalar(.94*DUCK_SCALE);canvas.dataset.duckLinearScale=String(DUCK_SCALE);
  const plumage=material(0xf4d36a,{map:downMicro.map,normalMap:downMicro.normalMap,normalScale:new THREE.Vector2(.25,.25),roughness:.73,vertexColors:true}),wingMat=material(0xe5b64b,{map:downMicro.map,normalMap:downMicro.normalMap,normalScale:new THREE.Vector2(.25,.25),roughness:.72,vertexColors:true}),wingTips=material(0xf1c35c,{roughness:.78,vertexColors:true}),orange=material(0xe99a45,{roughness:.58,vertexColors:true,side:THREE.DoubleSide}),dark=material(0x20291f,{roughness:.20}),white=material(0xfffae4),rimEye=material(0x9d813c,{roughness:.72});
  const bodyGeo=organicVolume("duck-body"),headGeo=organicVolume("duck-head"),featherGeo=organicVolume("feather"),billGeo=organicVolume("bill"),footWeb=webbedFoot();
  const duckBody=new THREE.Group();duck.add(duckBody);
  ellipsoid(duckBody,plumage,-.025,.385,0,.48,.303,.303,bodyGeo);
  ellipsoid(duckBody,plumage,.245,.47,0,.215,.232,.217,headGeo);
  const tail=new THREE.Group();tail.position.set(-.40,.48,0);duckBody.add(tail);
  for(let j=0;j<5;j++){const side=(j-2)*.048,feather=ellipsoid(tail,wingMat,-.06,.034-Math.abs(side)*.22,side,.15-.016*Math.abs(j-2),.066,.044,featherGeo);feather.rotation.z=-.32;feather.rotation.y=side*1.8;}
  const wings=[-1,1].map(side=>{
    const wing=new THREE.Group();wing.position.set(-.105,.405,side*.245);duckBody.add(wing);
    const main=ellipsoid(wing,wingMat,0,0,side*.028,.295,.165,.104,featherGeo);main.rotation.z=.10;
    for(let row=0;row<3;row++)for(let j=0;j<5-row;j++){
      const x=-.21+j*.072+row*.018,y=-.09+row*.049,z=side*(.067+row*.014),f=ellipsoid(wing,row===0?wingTips:wingMat,x,y,z,.105-row*.012,.027+row*.009,.033,featherGeo);f.rotation.z=.13+row*.12;f.rotation.y=side*.12;
    }return wing;
  });
  const head=new THREE.Group();head.position.set(.23,.635,0);duckBody.add(head);
  ellipsoid(head,plumage,0,.015,0,.196,.215,.185,headGeo);ellipsoid(head,plumage,.021,.115,0,.272,.248,.248,headGeo);
  // The flattened beak is made of separate upper/lower organic volumes.
  ellipsoid(head,orange,.276,.050,0,.208,.067,.146,billGeo);ellipsoid(head,orange,.308,.005,0,.177,.029,.128,billGeo);
  const eyes=[];for(const side of [-1,1]){
    ellipsoid(head,rimEye,.124,.173,.210*side,.054,.064,.025,smallSphere);eyes.push(ellipsoid(head,dark,.128,.175,.227*side,.044,.057,.027,sphere));ellipsoid(head,white,.142,.194,.247*side,.013,.016,.009,smallSphere);
    ellipsoid(head,dark,.288,.102,.064*side,.017,.008,.010,smallSphere);
    for(let j=0;j<3;j++)ellipsoid(head,plumage,-.10+j*.055,.019-j*.019,.17*side,.105,.041,.043,featherGeo);
  }
  const feet=[-1,1].map(side=>{const group=new THREE.Group();group.position.set(-.035,0,side*.165);duck.add(group);ellipsoid(group,orange,0,.11,0,.046,.11,.047,billGeo);mesh(footWeb,orange,group);for(let j=-1;j<=1;j++){const f=ellipsoid(group,orange,.12,.031,j*.053,.098,.018,.018,billGeo);f.rotation.y=j*.34;}return group;});
  const itemMeshes=new Map(),itemsRoot=new THREE.Group();scene.add(itemsRoot);let carry=null;
  function itemModel(o,tagged=true){
    const root=new THREE.Group(),m=material(itemTypes[o.kind].color,{side:THREE.DoubleSide,...(o.kind==="stone"?{map:stoneMicro.map,normalMap:stoneMicro.normalMap}: {})}),stem=material(0x668a4c,{side:THREE.DoubleSide}),center=material(0xe4b85f);
    root.userData.mat=m;root.userData.base=m.color.clone();root.userData.signature=o.kind+":"+o.stage+(o.stage==="planted"?":"+o.species:o.stage==="woody"?":"+o.woodKind:"");
    if(o.stage==="mulch"){
      for(let i=0;i<7;i++){const a=i*2.4,r=.045+.11*random01(i+o.id),f=mesh(leafGeo,m,root,Math.cos(a)*r,.025+i*.001,Math.sin(a)*r,.09,.15,.065,false);f.rotation.x=-Math.PI/2;f.rotation.z=a;}
    }else if(o.stage==="woody"){
      const plant=new THREE.Group();root.add(plant);const woodyBark=material(0x81674e,{roughness:.87}),leaves=material(o.woodKind==="conifer"?0x47724c:o.woodKind==="shrub"?0x70944f:0x6e985c,{side:THREE.DoubleSide,roughness:.85}),shrub=o.woodKind==="shrub",conifer=o.woodKind==="conifer",h=shrub?.31:.51;
      for(let k=0;k<(shrub?4:1);k++){const a=k*2.4,r=shrub?.12:0,b=[Math.cos(a)*r,h*(.75+.25*random01(o.id+k)),Math.sin(a)*r];branch(plant,[0,0,0],b,.018,.008,woodyBark);for(let j=0;j<5;j++){const t=.35+j*.12,ang=a+j*2.40,len=conifer?.12*(1-j*.10):.09,tip=[b[0]*t+Math.cos(ang)*len,b[1]*t+.045,b[2]*t+Math.sin(ang)*len];branch(plant,[b[0]*t,b[1]*t,b[2]*t],tip,.006,.003,woodyBark);for(let l=0;l<3;l++){const p=mesh(conifer?sprigGeo:leafGeo,leaves,plant,tip[0]+Math.cos(ang+l)*.025,tip[1]+l*.014,tip[2]+Math.sin(ang+l)*.025,conifer?.06:.075,conifer?.10:.125,.05,false);p.rotation.y=ang+l*1.8;p.rotation.z=(l-1)*.45;}}}root.userData.woody=plant;root.userData.woodyLeaf=leaves;
    }else if(o.stage==="planted"){
      const plant=new THREE.Group();root.add(plant);const spec=PLANTS[o.species]||PLANTS.meadow,shape=spec.shape,a=(o.id%9-4)*.008,high=shape==="marsh"?.49:shape==="woodland"?.23:shape==="dryland"?.29:shape==="clover"?.25:.34;branch(plant,[0,0,0],[a,high,0],.013,.006,stem);
      const slender=shape==="marsh"||shape==="dryland",leafWidth=shape==="woodland"?.145:slender?.045:.092,leafLength=shape==="marsh"?.27:shape==="woodland"?.20:shape==="dryland"?.13:.17;
      for(let i=0;i<(shape==="clover"?9:6);i++){const side=i%2?1:-1,y=shape==="woodland"?.035+i*.006:.045+i*high*.105,f=mesh(leafGeo,stem,plant,side*(.052+i*.004),y,.025*Math.sin(i*2),leafWidth,leafLength,leafWidth*.8,false);f.rotation.z=side*(slender?-.36:-.83);f.rotation.y=i*1.7;f.rotation.x=shape==="woodland"?-.65:-.37;}
      const bloom=new THREE.Group();bloom.position.set(a,high,0);plant.add(bloom);
      if(shape==="marsh"){for(let i=0;i<7;i++)ellipsoid(bloom,m,.009*Math.sin(i*2.4),i*.013,.009*Math.cos(i*2.4),.027,.025,.021,smallSphere);}else{const petals=shape==="woodland"?5:shape==="clover"?8:6;for(let row=0;row<2;row++)for(let i=0;i<petals;i++){const a=i*6.283/petals+row*.48,r=row?.035:.060;let f=ellipsoid(bloom,m,r*Math.cos(a),.013+row*.022,r*Math.sin(a),shape==="clover"?.035:.063-row*.014,.020,.032,smallSphere);f.rotation.y=-a;}
      for(let j=0;j<8;j++){const t=j*2.4,r=.009+.018*random01(o.id*13+j);ellipsoid(bloom,center,r*Math.cos(t),.052,r*Math.sin(t),.012,.014,.012,smallSphere);}}
      const fruit=new THREE.Group(),berryMat=material((PLANTS[o.species]||PLANTS.meadow).colour,{roughness:.4});plant.add(fruit);for(let k=0;k<4;k++){const a=k*2.4;ellipsoid(fruit,berryMat,.04*Math.cos(a),.22+.035*(k%2),.04*Math.sin(a),.031,.037,.031,smallSphere);}fruit.visible=false;
      m.color.set((PLANTS[o.species]||PLANTS.meadow).colour);root.userData.base=m.color.clone();root.userData.plant=plant;root.userData.bloom=bloom;root.userData.fruit=fruit;
    }else if(o.kind==="stone"){const stone=ellipsoid(root,m,0,.075,0,.145,.075,.113,rockShapes[o.id%3]);stone.rotation.y=o.id*.68;}
    else if(o.kind==="fruit"){ellipsoid(root,m,0,.073,0,.105,.073,.086,smallSphere);branch(root,[0,.14,0],[.018,.18,0],.006,.003,stem);}
    else if(o.kind==="seed"){for(const [x,z] of [[-.06,-.03],[.055,.03],[.02,-.075]]){const f=ellipsoid(root,m,x,.049,z,.061,.041,.034,smallSphere);f.rotation.y=o.id*.36+x*3.1;}}
    else if(o.kind==="leaf"){const f=mesh(leafGeo,m,root,0,.035,0,.13,.29,.095,false);f.rotation.x=-Math.PI/2;f.rotateZ(Math.PI/2);branch(root,[-.15,.038,0],[.11,.04,0],.006,.003,stem);}
    else{branch(root,[-.10,.025,0],[.02,.094,0],.011,.008,stem);for(let j=0;j<7;j++){const a=j*6.283/7,f=ellipsoid(root,m,.065*Math.cos(a),.10,.065*Math.sin(a),.060,.022,.032,smallSphere);f.rotation.y=-a;}ellipsoid(root,center,0,.113,0,.037,.028,.037,smallSphere);}
    if(tagged)tag(root,{kind:"item",id:o.id});return root;
  }
  function disposeItem(o){o.removeFromParent();const i=pickable.indexOf(o);if(i>=0)pickable.splice(i,1);const mats=new Set();o.traverse(n=>{if(n.isMesh){mats.add(n.material);if(![sphere,smallSphere,ico,cube,cylinder,flatCircle,ringGeo,footGeo,leafGeo,...rockShapes].includes(n.geometry))n.geometry.dispose();}});for(const m of mats)m.dispose();}
  function syncItems(v){
    const ids=new Set(v.worldItems.map(o=>o.id));
    for(const [id,obj] of itemMeshes)if(!ids.has(id)){disposeItem(obj);itemMeshes.delete(id);}
    for(const o of v.worldItems){let obj=itemMeshes.get(o.id);if(obj&&obj.userData.signature!==o.kind+":"+o.stage+(o.stage==="planted"?":"+o.species:o.stage==="woody"?":"+o.woodKind:"")){disposeItem(obj);itemMeshes.delete(o.id);obj=null;}if(!obj){obj=itemModel(o);itemsRoot.add(obj);itemMeshes.set(o.id,obj);}if(o.physics){if(!obj.userData.physAnchor){for(const child of obj.children)child.position.y-=o.physics.center;obj.userData.physAnchor=true;}obj.position.set(o.p[0],o.physics.y,o.p[1]);obj.quaternion.fromArray(o.physics.quaternion);}else{obj.position.set(o.p[0],terrainHeight(o.p)+.018,o.p[1]);obj.quaternion.identity();}if(o.stage==="loose")obj.scale.set(...(o.physics?.shapeScale||materialResponse(o).scale));else obj.scale.setScalar(1);obj.userData.mat.color.copy(obj.userData.base).lerp(scratch.set(0x655d45),clamp((1-o.quality)*.55+o.moisture*.18,0,1));if(obj.userData.plant){const shape=lowPlantState(o.biomass,PLANTS[o.species]||PLANTS.meadow);obj.userData.plant.scale.setScalar(shape.scale);if(obj.userData.bloom){obj.userData.bloom.visible=o.phase==="flowering"&&o.quality>.25;obj.userData.bloom.scale.setScalar(.35+.65*clamp((o.growth-.62)/.38,0,1));}obj.userData.mat.color.copy(obj.userData.base).lerp(scratch.set(0xa98b53),o.phase==="senescent"?.65:o.phase==="dormant"?.82:0);if(obj.userData.fruit){obj.userData.fruit.visible=o.phase==="fruiting"&&(o.fruitN||0)>.0002;obj.userData.fruit.scale.setScalar(.45+.55*(o.fruitRipeness||0));}}if(obj.userData.woody){const shape=lowPlantState(o.biomass,{shape:o.woodKind,needle:o.woodKind==="conifer"},true);obj.userData.woody.scale.setScalar(shape.scale);obj.userData.woodyLeaf.color.set(o.woodKind==="conifer"?0x47724c:o.woodKind==="shrub"?0x70944f:0x6e985c).lerp(scratch.set(0x7d694c),o.phase==="dormant"?.65:clamp(1-o.quality,0,1)*.6);}
    if(o.material&&o.stage==="loose"){obj.userData.mat.color.lerp(scratch.set(0x826d57),o.material.damage*.34);obj.userData.mat.roughness=clamp(.65+o.material.damage*.30-(o.material.frozenWater>0?.15:0),.35,1);}if(o.kind==="stone"){obj.userData.mat.roughness=.8+.15*(o.wear||0);obj.userData.mat.color.lerp(scratch.set(0x867f65),(o.wear||0)*.55);}}
    const c=v.carried&&v.seconds<=v.carryUntil?v.carried:null;
    if(c&&(!carry||carry.userData.signature!==c.kind+":"+c.stage)){if(carry)disposeItem(carry);carry=itemModel(c,false);head.add(carry);carry.position.set(.43,-.02,0);carry.scale.setScalar(.75/DUCK_SCALE);}
    if(!c&&carry){disposeItem(carry);carry=null;}
  }
  // Bounded effect pools: meshes are reused instead of accumulated each frame.
  const forceColors={rain:0x78b8ea,wind:0xc5e1d9,heat:0xea9a48,cold:0x9ad7f1,shade:0x718a7c};
  const forceRings=Array.from({length:48},()=>{const m=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.2,depthWrite:false,side:THREE.DoubleSide});const o=flat(m,0,.06,0,1,1,ringGeo);o.visible=false;return o;});
  const ripples=Array.from({length:45},()=>{const o=flat(new THREE.MeshBasicMaterial({color:0xd8f2e9,transparent:true,opacity:.3,depthWrite:false,side:THREE.DoubleSide}),0,.052,0,1,1,ringGeo);o.visible=false;return o;});
  const footprints=new THREE.InstancedMesh(footGeo,material(0xffffff,{transparent:true,opacity:.54,depthWrite:false,side:THREE.DoubleSide}),95);footprints.count=0;scene.add(footprints);
  const rainN=Math.round(750*ACTIVE_LAYOUT.areaScale),rainArr=new Float32Array(rainN*6),rainG=new THREE.BufferGeometry();rainG.setAttribute("position",new THREE.BufferAttribute(rainArr,3));const rain=new THREE.LineSegments(rainG,new THREE.LineBasicMaterial({color:0xadcbd9,transparent:true,opacity:.55}));rain.frustumCulled=false;scene.add(rain);
  const snowN=Math.round(500*ACTIVE_LAYOUT.areaScale),snowArr=new Float32Array(snowN*3),snowG=new THREE.BufferGeometry();snowG.setAttribute("position",new THREE.BufferAttribute(snowArr,3));const snow=new THREE.Points(snowG,new THREE.PointsMaterial({color:0xf6f9f5,size:.055,transparent:true,opacity:.9,sizeAttenuation:true}));snow.frustumCulled=false;scene.add(snow);
  const debrisN=140,debrisArr=new Float32Array(debrisN*3),debrisCol=new Float32Array(debrisN*3),debrisG=new THREE.BufferGeometry();debrisG.setAttribute("position",new THREE.BufferAttribute(debrisArr,3));debrisG.setAttribute("color",new THREE.BufferAttribute(debrisCol,3));const debris=new THREE.Points(debrisG,new THREE.PointsMaterial({vertexColors:true,size:.065,transparent:true,opacity:.8}));debris.frustumCulled=false;scene.add(debris);
  const cloudTextures=Array.from({length:7},(_,v)=>{const bytes=new Uint8Array(128*80*4),puffs=Array.from({length:9},(_,i)=>{const k=v*103+i*17;return {x:(random01(k+68)-.5)*1.24,y:(random01(k+764)-.5)*.65,rx:.28+.37*random01(k+94),ry:.24+.42*random01(k+551),w:.50+.44*random01(k+913)};});for(let y=0;y<80;y++)for(let x=0;x<128;x++){const a=(x-63.5)/63.5,b=(y-39.5)/39.5,k=(y*128+x)*4;let den=0;for(const q of puffs)den+=q.w*Math.exp(-2.7*(((a-q.x)/q.rx)**2+((b-q.y)/q.ry)**2));const edge=smooth(clamp((1-Math.abs(a))/.30,0,1))*smooth(clamp((1-Math.abs(b))/.32,0,1)),rag=.94+.045*Math.sin(x*.24+y*.44+v)+.025*Math.sin(x*.53-y*.31);const alpha=(1-Math.exp(-den*2.6))*edge*rag;const shade=clamp(1-.16*(b+.25)+.045*Math.sin(a*5.2+b*4+v),.79,1);bytes[k]=bytes[k+1]=bytes[k+2]=Math.round(249*shade);bytes[k+3]=Math.round(255*alpha*.93);}const tex=new THREE.DataTexture(bytes,128,80);tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearFilter;tex.needsUpdate=true;return tex;});
 const cloudColumns=Math.round(12*ACTIVE_LAYOUT.sx),cloudRows=Math.round(8*ACTIVE_LAYOUT.sz),clouds=Array.from({length:cloudColumns*cloudRows},(_,i)=>{const mat=new THREE.SpriteMaterial({map:cloudTextures[i%cloudTextures.length],transparent:true,opacity:0,depthWrite:false,rotation:(random01(i+484)-.5)*.48}),o=new THREE.Sprite(mat);scene.add(o);o.scale.set(2.8+random01(i+620)*1.75,1.45+random01(i+744)*.87,1);return o;});
  const hoverRing=flat(new THREE.MeshBasicMaterial({color:0xffd787,transparent:true,opacity:.8,depthWrite:false,side:THREE.DoubleSide}),0,.068,0,.25,.25,ringGeo);hoverRing.visible=false;reflectionHidden.push(hoverRing,...ripples,...forceRings);
  const aimGeo=new THREE.BufferGeometry(),aimCoords=new Float32Array(64*6);aimGeo.setAttribute("position",new THREE.BufferAttribute(aimCoords,3));const aimMat=new THREE.LineBasicMaterial({color:0xe9c78a,transparent:true,opacity:.94,depthWrite:false});const aimGuide=new THREE.LineSegments(aimGeo,aimMat);aimGuide.frustumCulled=false;aimGuide.visible=false;scene.add(aimGuide);
  const flowArray=new Float32Array(ACTIVE_LAYOUT.cellCount*6),flowGeo=new THREE.BufferGeometry();flowGeo.setAttribute("position",new THREE.BufferAttribute(flowArray,3));const flowLines=new THREE.LineSegments(flowGeo,new THREE.LineBasicMaterial({color:0x8dc9d6,transparent:true,opacity:.45,depthWrite:false}));flowLines.frustumCulled=false;scene.add(flowLines);
  let detailScale=1,fieldGrid=[],lastField=-100,lastTex=-100,lastGrass=-100,lastFieldCells=null;
  const cellAt=(x,z)=>gridAt(fieldGrid,Math.round(fieldFractionX(x)),Math.round(fieldFractionZ(z)));
  function staticHeight(p,base){return terrainHeight.offset?base+terrainHeight.offset(p):base;}
  let terrainWorker=null,terrainBuilder=null,terrainBusy=false,terrainNext=null,terrainLatest=null,terrainJobId=0,terrainMinimumId=0,terrainFirst=true,terrainWorkerFrames=0;
  function applyTerrainFrame(result){
    texData.set(result.tex);roughData.set(result.rough);tex.needsUpdate=roughTex.needsUpdate=true;
    const q=result.water;groundWater.visible=q.visible>0;groundWaterGeo.setDrawRange(0,q.count);
    if(q.pos){waterPos.set(q.pos);waterColors.set(q.colors);wetIndices.set(q.indices);groundWaterGeo.attributes.position.needsUpdate=true;groundWaterGeo.attributes.color.needsUpdate=true;wetIndexAttribute.needsUpdate=true;}
    canvas.dataset.dynamicPuddles=q.visible+","+q.depth;
  }
  function computeTerrain(input){terrainBuilder??=createTerrainFrameBuilder(waterBase);return terrainBuilder(input);}
  function terrainFailure(){
    terrainWorker?.terminate();terrainWorker=null;terrainBusy=false;terrainNext=null;canvas.dataset.terrainThread="local";
    if(!disposed&&terrainLatest){applyTerrainFrame(computeTerrain(terrainLatest));if(reducedMotion())draw(false);}
  }
  function sendTerrain(input){terrainBusy=true;try{terrainWorker.postMessage({id:++terrainJobId,input});}catch{terrainFailure();}}
  if(typeof Worker==="function")try{
    terrainWorker=new Worker(new URL("./island-terrain-worker.js?v=worker-1&layout="+ACTIVE_LAYOUT.id,import.meta.url),{type:"module",name:"island-terrain"});
    terrainWorker.onmessage=({data:m})=>{if(disposed)return;if(m.error){terrainFailure();return;}terrainBusy=false;
      if(m.id>=terrainMinimumId&&m.terrainRevision===terrainVersion){applyTerrainFrame(m.result);canvas.dataset.terrainWorkerFrames=String(++terrainWorkerFrames);if(reducedMotion())draw(false);}if(terrainNext){const next=terrainNext;terrainNext=null;sendTerrain(next);}};
    terrainWorker.onerror=terrainFailure;terrainWorker.onmessageerror=terrainFailure;
  }catch{}
  canvas.dataset.terrainThread=terrainWorker?"worker":"local";
  function updateSoil(v){const input={cells:v.fieldCells,palette:v.renderPalette,terrainRevision:v.terrainRevision||0};terrainLatest=input;
    // First frame and deliberately paused point-inspection get immediate exact visuals.
    if(terrainFirst||reducedMotion()||!terrainWorker){terrainFirst=false;terrainNext=null;terrainMinimumId=++terrainJobId;applyTerrainFrame(computeTerrain(input));return;}
    if(terrainBusy)terrainNext=input;else sendTerrain(input);
  }
  function smoothTurf(x,z){const fi=fieldFractionX(x),fj=fieldFractionZ(z),ix=Math.floor(fi),iz=Math.floor(fj),dx=fi-ix,dz=fj-iz;let total=0,grassShoot=0,snow=0,soilTemp=0,moisture=0;for(let a=0;a<2;a++)for(let b=0;b<2;b++){const c=gridAt(fieldGrid,ix+a,iz+b);if(!c)continue;const w=(a?dx:1-dx)*(b?dz:1-dz);total+=w;grassShoot+=w*(c.grassShoot??.0056);snow+=w*c.snow;soilTemp+=w*c.soilTemp;moisture+=w*c.moisture;}return total?{grassShoot:grassShoot/total,snow:snow/total,soilTemp:soilTemp/total,moisture:moisture/total}:cellAt(x,z);}
  function updateLitterGround(v){let count=0;for(const c of v.fieldCells){if(c.pondCell)continue;const fresh=c.freshLeafC||0,old=c.agedLeafC||0,total=fresh+old;if(total<.0002)continue;const n=Math.min(45,Math.ceil(total/.0006));for(let k=0;k<n&&count<leafGround.instanceMatrix.count;k++){const id=c.i*10009+c.j*601+k*13,x=c.p[0]+(random01(id+1)-.5)*.56,z=c.p[1]+(random01(id+2)-.5)*.56;if(!onIsland([x,z])||pondFactor([x,z])<1.04||buildingZones.some(b=>x>b.x1&&x<b.x2&&z>b.z1&&z<b.z2))continue;const aged=random01(id+3)<old/total;if(c.snow>.15&&random01(id+4)<c.snow)continue;const scale=(.065+random01(id+7)*.06)*(aged?.65:1)*Math.min(1,Math.sqrt(total/.0006));tmp.position.set(x,terrainHeight([x,z])+.012+Math.min(.045,total*.28)*random01(id+6),z);tmp.rotation.set(-Math.PI/2+.18*(random01(id+9)-.5),0,random01(id+10)*6.28);tmp.scale.set(scale,scale*(aged?.74:1.1),scale);tmp.updateMatrix();leafGround.setMatrixAt(count,tmp.matrix);color.set(aged?0x70533a:0xc69542).lerp(scratch.set(0x8f613c),random01(id+11)*.65+c.moisture*.18);leafGround.setColorAt(count++,color);}}leafGround.count=count;leafGround.instanceMatrix.needsUpdate=true;if(leafGround.instanceColor)leafGround.instanceColor.needsUpdate=true;canvas.dataset.groundLitter=String(count);}
  function updateAirLitter(v){let count=0;for(const p of v.fallingLeaves||[]){if(count>=100)break;tmp.position.set(p.x,p.y,p.z);tmp.rotation.set(p.age*2.4+p.phase,p.phase+p.age*.9,Math.sin(p.phase+p.age*4)*.8);const s=p.tree===0?.085:.14;tmp.scale.set(s,s*(p.tree===0?1.8:1.1),s);tmp.updateMatrix();leafAir.setMatrixAt(count,tmp.matrix);color.set(p.tree===0?0x856d40:0xc69847);leafAir.setColorAt(count++,color);}leafAir.count=count;leafAir.instanceMatrix.needsUpdate=true;if(leafAir.instanceColor)leafAir.instanceColor.needsUpdate=true;canvas.dataset.fallingLeaves=String(count);}
  function updateGrass(v){
    const leaf=new THREE.Color(v.renderPalette.leaf),grass2=new THREE.Color(v.renderPalette.grass2),dryColor=new THREE.Color(0xb6a06b),snowColor=new THREE.Color(0xe2eae2);
    let visible=0,heightSum=0;
    for(const {mesh:m,entries} of grasses){let count=0;const limit=Math.round(entries.length*detailScale);
      for(let i=0;i<limit;i++){const p=entries[i],c=smoothTurf(p.x,p.z),grown=turfAppearance(c),rank=random01(p.x*81+p.z*119+228),emerge=smooth((grown.density-rank+.08)/.16);
        if(emerge<.012)continue;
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
      const o=clouds[i],p=cloudPlacement(((i%cloudColumns+.5)*19/cloudColumns-9.5)*ACTIVE_LAYOUT.sx+(random01(i+801)-.5)*1.42,((Math.floor(i/cloudColumns)+.5)*12/cloudRows-6)*ACTIVE_LAYOUT.sz+(random01(i+815)-.5)*1.35,motion.x,motion.z,19*ACTIVE_LAYOUT.sx,12*ACTIVE_LAYOUT.sz);
      const fi=fieldFractionX(p.x),fj=fieldFractionZ(p.z),ix=Math.round(fi),iz=Math.round(fj);let c=0,precip=0,base=0,top=0,total=0,condensate=0;
      for(let dx=-2;dx<=2;dx++)for(let dz=-2;dz<=2;dz++){const cell=gridAt(fieldGrid,ix+dx,iz+dz);if(!cell)continue;const wt=Math.max(0,1-Math.hypot(cell.p[0]-p.x,cell.p[1]-p.z)/1.55);if(!wt)continue;c+=cell.airCloud*wt;condensate+=(cell.cloudWater||0)*wt;precip=Math.max(precip,((cell.cloudRain||0)+(cell.cloudSnow||0))*wt);base+=cell.cloudBase*wt;top+=cell.cloudTop*wt;total+=wt;}
      const density=total?clamp(Math.max(c/total,precip*.95),0,1):0,coverage=clamp(total/3.5,0,1),opt=cloudOptics(density,total?condensate/total:0,precip,coverage,night,light.altitude),target=opt.alpha*smooth(density)*(.82+.28*random01(i+955));
      cloudOpacity[i]=motion.dt>0?cloudOpacity[i]+(target-cloudOpacity[i])*(1-Math.exp(-motion.dt/.22)):target;
      const h=total?base/total:6.2,thickness=total?top/total-h:1.0;o.position.set(p.x,h+.42+thickness*.26+(random01(i+837)-.5)*.40,p.z);o.scale.y=1.13+thickness*.55+random01(i+744)*.68;o.material.opacity=cloudOpacity[i]*p.fade;
      o.material.color.set(mixHex(mixHex(mixHex("#f6f7ed","#f4c8a6",opt.low*.65),"#859297",opt.shade),"#63778c",night));o.visible=o.material.opacity>.003;
    }
    if(renderedFrames%15===0){const b=[];for(const o of clouds){if(!o.visible)continue;cloudScreenPoint.copy(o.position).project(camera);const x=(cloudScreenPoint.x+1)*viewWidth/2,y=(1-cloudScreenPoint.y)*viewHeight/2,w=o.scale.x*viewWidth/(camera.right-camera.left),h=o.scale.y*viewHeight/(camera.top-camera.bottom);if(x+w/2>=0&&x-w/2<=viewWidth&&y+h/2>=0&&y-h/2<=viewHeight)b.push([x-w/2,y-h/2,x+w/2,y+h/2].map(Math.round));}canvas.dataset.cloudViewportBounds=JSON.stringify(b);}
    for(const tree of trees){tree.flutterWind=smoothLeafWind(tree.flutterWind,tree.flutterTarget,motion.dt,reduced);tree.flutter.time.value=motion.time;tree.flutter.wind.value=tree.flutterWind;}
    canvas.dataset.cloudDrift=motion.x+","+motion.z;canvas.dataset.cloudMotionTime=String(motion.time);canvas.dataset.leafFlutter=trees.map(tree=>tree.flutterWind).join(",");
  }
  function draw(shadows=true){animateVisuals();const now=performance.now()*.001;if(opticalPond){pondOptics.time(reducedMotion()?0:now);pondOptics.reflect(pool,opticalPond.extent,opticalPond.level,orbitAngle,now,reducedMotion());}renderer.shadowMap.needsUpdate=shadows;renderer.render(scene,camera);canvas.dataset.renderedFrames=String(++renderedFrames);const reflection=pondOptics.stats();canvas.dataset.reflectionPasses=String(reflection.reflectionCount);canvas.dataset.reflectionValid=String(reflection.valid);canvas.dataset.optics="rayleigh-fresnel-beer-lambert";}
  function render(v,hoverId=null,aim=null){
    if((v.terrainRevision||0)!==terrainVersion){terrainVersion=v.terrainRevision||0;terrainHeight=reliefSampler(v.fieldCells,baseTerrainHeight);const pos=surface.geometry.attributes.position;for(let i=0;i<pos.count;i++)pos.setY(i,staticHeight(vertexPoints[i],baseVertexHeights[i]));pos.needsUpdate=true;surface.geometry.computeVertexNormals();surface.geometry.computeBoundingSphere();for(let i=0;i<groundDetails.length;i++){const e=groundDetails[i],x=e.p[0],z=e.p[2];tmp.position.set(x,e.p[1]+staticHeight([x,z],e.base)-e.base,z);tmp.rotation.set(...e.r);tmp.scale.set(...e.s);tmp.updateMatrix();groundGravel.setMatrixAt(i,tmp.matrix);}groundGravel.instanceMatrix.needsUpdate=true;lastGrass=-100;}
    shelterMesh.position.set(REFUGE.p[0],terrainHeight(REFUGE.p),REFUGE.p[1]);const rs=v.ecology.refuge;refugeSnowMesh.visible=(rs?.roofSnow??0)>1e-6;refugeSnowMesh.scale.y=.01+.035*clamp((rs?.roofSnow??0)/REFUGE.roofSnowMax,0,1);refugeWaterMesh.visible=!!rs&&rs.water>1e-7;refugeWaterMesh.scale.y=.012+.023*(rs?.water??0)/REFUGE.waterCapacity;shelterWaterMat.color.set(rs?.ice>rs?.liquid?0xd2e5e3:0x7faeb3);refugeGrainMesh.visible=!!rs&&rs.foodC>1e-7;refugeGrainMesh.scale.y=.012+.022*(rs?.foodC??0)/REFUGE.foodCapacity;canvas.dataset.refuge=rs?[rs.temperature,rs.water,rs.foodC].join(","):"";
    if(v.fieldCells!==lastFieldCells){fieldGrid=buildFieldGrid(v.fieldCells);lastFieldCells=v.fieldCells;}
    const t=v.seconds,p=v.renderPalette,w=v.weatherNow,day=v.daylight,night=v.nightMix,at=v.atmosphere||{cloud:w.cloud,driftX:0,driftZ:0,windX:0,windZ:0};const moonState=moonGeometry(v.calendar,v.solarPhase,v.solar),light=lightingOptics({solar:v.solar,daylight:day,night,twilight:v.twilight,cloud:at.cloud??w.cloud,humidity:at.humidity??v.ecology.humidity,fog:w.fog,moon:moonState});light.altitude=v.solar?.altitudeDeg??45;atmosphereView={at,w,night,light};opticalCloud.value=at.cloud??w.cloud;
    const bg=mixHex(mixHex("#f1f4ed","#e8c9a8",v.twilight*.32),"#142031",night*.97);if(scene.background?.isColor)scene.background.set(bg);else scene.background=new THREE.Color(bg);scene.fog.color.copy(scene.background);scene.fog.density=light.fogDensity;
    const sunrise=.5-v.dayLengthNow/2,progress=clamp((v.solarPhase-sunrise)/v.dayLengthNow,0,1);
    const sv=v.solar?.vector||[-Math.cos(progress*Math.PI),Math.sin(progress*Math.PI),.4];sun.position.set(sv[0]*28,Math.max(.08,sv[1]*28),sv[2]*28);sun.intensity=light.direct;sun.shadow.radius=1.2+3.2*(at.cloud??w.cloud);sun.color.setRGB(...light.sunColor);hemi.intensity=light.diffuse;hemi.color.setRGB(...light.sky).lerp(scratch.set(0x91afe0),night*.70);moon.position.set(moonState.vector[0]*28,Math.max(.08,moonState.vector[1]*28),moonState.vector[2]*28);moon.intensity=light.moonIntensity;renderer.toneMappingExposure=light.exposure;canvas.dataset.sunIntensity=String(light.direct);canvas.dataset.lunarIllumination=String(moonState.illumination);canvas.dataset.lunarElevation=String(moonState.elevation);
    if(v.fieldTick!==lastOpticalField){opticalField.update(v.fieldCells);lastOpticalField=v.fieldTick;}pondOptics.updateBathymetry(terrainHeight,terrainVersion);
    if(lastTex<0||v.fieldTick!==lastField&&t-lastTex>.18||t-lastTex>.65){updateSoil(v);lastField=v.fieldTick;lastTex=t;}
    if(lastGrass<0||t-lastGrass>.45){updateGrass(v);updateLitterGround(v);updateForestGround(v);lastGrass=t;}
    turfSide.color.set(p.rim);
    for(let i=0;i<buildings.length;i++){const b=buildings[i],s=v.buildingState[i],tform=buildingTransform(s,b.cx,b.z);if(tform.key!==b.transformKey){b.group.quaternion.fromArray(tform.q);b.group.position.fromArray(tform.offset);const projection=foundationProjection(tform,b.cx,b.z);foundationInv.value[i].fromArray(projection.inverse);foundationCenter.value[i].fromArray(projection.center);foundationPlane.value[i].fromArray(projection.plane);b.transformKey=tform.key;}const damage=s.structure?.crack||0,corrosion=s.structure?.corrosion||0,n=Math.min(b.segments,Math.floor(damage*b.segments*.85));b.crackGeo.setDrawRange(0,n*2);b.cracks.visible=n>0;b.cracks.material.opacity=.20+.44*damage;b.metal.color.copy(b.metalBase).lerp(scratch.set(0x94603f),corrosion*.85);b.metal.roughness=.46+corrosion*.48;b.wall.color.copy(b.wallBase).lerp(scratch.set(0x63766d),s.wet*.27);b.wall.color.lerp(scratch.set(0x897965),clamp((s.weathering||0)*.35+damage*.30,0,.75));b.wall.roughness=clamp(.86-s.wet*.42+(s.weathering||0)*.13,.30,1);b.wall.clearcoat=.01+.30*clamp(s.wallWater/.028)*(1-clamp(s.wallIce/.028));b.wall.clearcoatRoughness=.25+.20*corrosion;b.roof.color.set(0xbdb6a2).lerp(scratch.set(0x6d7e75),s.wet*.35).lerp(scratch.set(0xf1f8f6),s.snow);b.roof.color.lerp(scratch.set(0x746c5f),(s.weathering||0)*.32);b.roof.roughness=clamp(.85-s.wet*.42+(s.weathering||0)*.12,.30,1);b.roof.clearcoat=.01+.42*clamp(s.roofWater/.026+s.wet*.4)*(1-clamp(s.snow));b.glass.color.set(0x627f84).lerp(scratch.set(0xffcc7e),s.light*.72);const occupants=v.residents?.filter(person=>person.building===i)||[],home=occupants.filter(person=>person.mode==="home"||person.mode==="sheltering").length;
      const dew=windowDew(s.room,s.wallTemp);b.glass.color.lerp(scratch.set(0xbfcac5),dew*.62);b.glass.roughness=clamp(.12+.57*dew,.12,.69);b.glass.emissiveIntensity=s.light*(.35+night*1.6)*(occupants.length?.16+.84*home/occupants.length:1);
      for(const door of b.doorLeaves){const distance=Math.min(10,...occupants.filter(person=>person.door===door.c&&person.visible).map(person=>person.distance)),open=distance<.55?smooth(1-distance/.55):0;const dt=door.last===null?0:clamp(t-door.last,0,.25);door.last=t;door.angle=reducedMotion()?open*1.43:door.angle+(open*1.43-door.angle)*(1-Math.exp(-dt/.09));door.leaf.rotation.y=-door.angle;}}
    for(let i=0;i<trees.length;i++){const tree=trees[i],[x,z]=treeSpecs[i],local=influenceAtPoint(v.disturbances,[x,z]),stress=v.shakeStress[i],vital=v.treeVital[i],grown=crownAppearance(v.treeBiomass?.[i],p,vital,stress,treeNeedle(i),treeSpecs[i][2],v.treeLifecycle?.[i]?.initialC??1.625);
      const airCell=cellAt(x,z),wx=airCell?.windX??at.windX??0,wz=airCell?.windZ??at.windZ??0,strength=clamp(.48*w.wind*(1-(airCell?.shelter??0)*.45)+.52*(airCell?.wind??Math.hypot(wx,wz)/5.8)+.30*local.wind,0,1);
      const geometry=treeBoleGeometry(v.treeBiomass?.[i],treeSpecs[i][2],treeNeedle(i),v.treeLifecycle?.[i]);tree.root.visible=geometry.visible;tree.root.scale.setScalar(geometry.scale);tree.root.position.y=terrainHeight([x,z]);const radial=geometry.visible?geometry.radius/(geometry.scale*tree.localRadius):0;tree.bole.scale.set(radial,1,radial);tree.bole.position.y=geometry.broken?geometry.height/(2*geometry.scale):BOLE_TOP/2;tree.bole.scale.y=geometry.broken?geometry.height/(BOLE_TOP*geometry.scale):1;tree.boleKey=geometry.key;
      const flex=clamp((.76+.24*grown.fill)*grown.width,.70,1.15),scale=[1,1,1];
      tree.flutterTarget=strength*(.75+.25*grown.fill);tree.bend=tree.motion.sample(t,{windX:wx,windZ:wz,strength,shake:v.treeShake[i],flexibility:flex,reduced:reducedMotion()});
      const hinge=canopyHinge(tree.pivot,tree.bend.x,tree.bend.z,scale);tree.canopy.scale.fromArray(scale);tree.canopy.quaternion.fromArray(hinge.q);tree.canopy.position.fromArray(hinge.offset);
      tree.leafMat.color.set(treeNeedle(i)?"#3d7046":p.leaf).lerp(scratch.set(0x9c8253),(1-vital)*.62).lerp(scratch.set(0x355b3d),(airCell?.rain||0)*.14);tree.leafMat.roughness=clamp(.83-.35*(airCell?.rain||0)+.12*(airCell?.snow||0),.36,.98);tree.leafMat.clearcoat=.015+.34*clamp((airCell?.rain||0)+(airCell?.airHumidity||0)*.25)*(1-clamp(airCell?.snow||0));
      tree.canopy.visible=!v.treeLifecycle?.[i]?.snagBroken;const fill=(v.treeLifecycle?.[i]?.phase==="standingDead"?0:grown.fill)*(.7+.3*detailScale);tree.flutter.fill.value=fill;tree.flutter.size.value=grown.leafSize;tree.foliage.count=Math.min(tree.leafCount,Math.ceil(tree.leafCount*fill/.96));
      if(i===1){if(tree.blossoms)tree.blossoms.count=Math.round(tree.flowerCount*clamp(p.flower*(.65+.35*vital)*(1-stress)*grown.fill*1.1,0,1));}
      else tree.snowcaps.forEach(c=>{c.visible=p.snowCover>.22;c.scale.copy(c.userData.baseScale).multiplyScalar(.48+p.snowCover*.55);});
      tree.growth=grown;
    }
    updateAirLitter(v);canvas.dataset.treeGrowth=trees.map(tree=>[tree.growth.width,tree.growth.height,tree.growth.fill].join(",")).join("|");
    canvas.dataset.treeBends=trees.map(tree=>tree.bend.x+","+tree.bend.z).join("|");canvas.dataset.treeMotionTime=String(t);
    grassWindUniforms.time.value=t;grassWindUniforms.wind.value=reducedMotion()?0:w.wind;
    scene.environmentIntensity=light.environment;const eco=v.ecology,level=eco.pondLevel,extent=eco.pondExtent;pool.visible=eco.pondVolume>.002;pool.position.y=level;pool.scale.set(pond.rx*extent,pond.rz*extent,1);const aq=eco.waterQuality||{},opt=waterOptics({turbidity:aq.turbidity,algae:aq.algae,doc:aq.carbon?.doc,volume:eco.pondLiquid,wind:w.wind,ice:v.iceCover});waterMat.roughness=opt.roughness;waterMat.depthWrite=v.iceCover>.58;waterMat.envMapIntensity=.28+.14*day;pondOptics.update({...opt,level,windX:at.windX||0,windZ:at.windZ||0,ripples:v.ripples});opticalPond={level,extent};canvas.dataset.waterExtinction=opt.extinction.map(x=>x.toFixed(3)).join(",");canvas.dataset.waterRoughness=String(opt.roughness);canvas.dataset.waterIceFraction=String(v.iceCover);for(let i=0;i<fishGroups.length;i++){const f=fishGroups[i],a=t*(.65+.025*i)*(aq.oxygen<3?.40:1)+i*2.4,r=(.32+.32*random01(i+411))*extent,x=pond.x+Math.cos(a)*pond.rx*r,z=pond.z+Math.sin(a)*pond.rz*r;f.visible=i<(aq.fishCount||0)&&eco.pondLiquid>.04&&v.iceCover<.65;f.position.set(x,Math.max(terrainHeight([x,z])+.045,level-.09-.025*random01(i+421)),z);f.rotation.y=-Math.atan2(Math.cos(a)*pond.rz,-Math.sin(a)*pond.rx);f.userData.fin.rotation.y=reducedMotion()?0:Math.sin(t*8+i)*.5;}
    for(let pi=0;pi<pads.length;pi++){const pad=pads[pi];pad.visible=pi<Math.max(1,Math.round((aq.plants||0)*9500))&&eco.pondVolume>.015&&v.iceCover<.35&&p.winter<.45&&pondFactor([pad.position.x,pad.position.z])<extent*.90;pad.position.y=level+.015+(reducedMotion()?0:Math.sin(t*2.4+pad.position.x)*.004);}padMat.color.set(mixHex("#729a51","#a58e49",p.autumn*.60));reedGroups.forEach((g,i)=>{g.rotation.z=reducedMotion()?0:Math.sin(t*2+i)*w.wind*.17;g.scale.y=clamp(.55+(aq.plants||0)*650,.55,1.2);});
    const gas=gasEmitter.sample(t,(aq.carbon?.methaneFlux||0)*45,reducedMotion()||v.iceCover>.65);let gasCount=0;for(const d of gas){if(gasCount>=22||eco.pondLiquid<.01)break;const angle=random01(d.id+583)*6.283,r=Math.sqrt(random01(d.id+728))*.64*extent,x=pond.x+Math.cos(angle)*pond.rx*r,z=pond.z+Math.sin(angle)*pond.rz*r,age=clamp(t-d.born,0,1),y=terrainHeight([x,z])+.02+(level-terrainHeight([x,z])-.02)*age;if(y>=level-.005)continue;tmp.position.set(x,y,z);tmp.rotation.set(0,0,0);tmp.scale.setScalar(.012+.012*random01(d.id+886));tmp.updateMatrix();gasBubble.setMatrixAt(gasCount++,tmp.matrix);}gasBubble.count=gasCount;gasBubble.instanceMatrix.needsUpdate=true;canvas.dataset.pondGasBubbles=String(gasCount);
    const bed=terrainHeight(v.duckPos),swim=v.iceCover>.58||eco.pondLiquid<.01||(ACTIVE_LAYOUT.expanded&&pondFactor(v.duckPos)>extent)?0:clamp((level-bed)/(.17*DUCK_SCALE),0,1)*(1-smooth(v.iceCover/.58));const dead=v.duckLifecycle?.phase&&v.duckLifecycle.phase!=="alive",hop=dead?-1:(t-v.hop)/.55,jump=hop>=0&&hop<1?Math.sin(hop*Math.PI)*.48*DUCK_SCALE:0,walk=v.walking&&!reducedMotion(),stride=walk?Math.sin(t*12/Math.sqrt(DUCK_SCALE)):0;
    duck.position.set(v.duckPos[0],bed*(1-swim)+level*swim+jump-swim*.15*DUCK_SCALE,v.duckPos[1]);duck.rotation.y=-v.duckYaw;duck.visible=v.duckLifecycle?.phase!=="decomposed";duck.scale.setScalar(.94*DUCK_SCALE*(dead?Math.max(.20,Math.cbrt(Math.max(0,1-(v.duckLifecycle.returnedC||0)/Math.max(1e-12,v.duckLifecycle.initialC)))):1));duckBody.position.y=Math.abs(stride)*.025;duckBody.rotation.z=walk?stride*.027:0;head.rotation.z=t<v.peckUntil&&!reducedMotion()?-Math.abs(Math.sin(t*10))*.27:0;tail.rotation.y=Math.sin(t*3)*.08;wings.forEach((g,i)=>g.rotation.x=(i?1:-1)*stride*.09);feet.forEach((f,i)=>{f.visible=swim<.45;f.position.x=(i?1:-1)*stride*.12;f.position.y=Math.max(0,(i?1:-1)*stride)*.07;});eyes.forEach(e=>e.scale.y=t%5.9>5.74?.010:.064);plumage.color.set(0xf4d36a).lerp(scratch.set(0xad9057),v.duckWet*.28);wingMat.roughness=.76-v.duckWet*.20;plumage.roughness=.73-v.duckWet*.17;if(dead){duckBody.position.y=0;duckBody.rotation.z=-.18;head.rotation.z=-.42;tail.rotation.y=0;eyes.forEach(e=>e.scale.y=.010);feet.forEach(f=>f.visible=false);plumage.color.set(0xb6a479);}
    const visiblePeople=people.update(v,terrainHeight,buildings,reducedMotion());canvas.dataset.residentsVisible=String(visiblePeople);canvas.dataset.residentBatches=String(people.batches.filter(b=>b.mesh.count>0).length);canvas.dataset.residentInstances=String(people.batches.reduce((n,b)=>n+b.mesh.count,0));canvas.dataset.residentOpacity=people.models.map(m=>m.root.visible?m.materials[0].opacity:0).join(",");canvas.dataset.residentStates=(v.residents||[]).map(r=>r.mode).join(",");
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
    let flowCount=0;for(const c of v.fieldCells){if(!c.flowTo||c.flowRate<.00025||flowCount>=ACTIVE_LAYOUT.cellCount)continue;const [x,z]=c.p,[a,b]=c.flowTo,k=flowCount*6,phase=(t*1.7+c.i*.31+c.j*.13)%1,dx=a-x,dz=b-z;const p1=[x+dx*phase,z+dz*phase],p2=[x+dx*Math.min(1,phase+.38),z+dz*Math.min(1,phase+.38)];flowArray.set([p1[0],terrainHeight(p1)+.035,p1[1],p2[0],terrainHeight(p2)+.035,p2[1]],k);flowCount++;}flowGeo.setDrawRange(0,flowCount*2);flowGeo.attributes.position.needsUpdate=true;flowLines.visible=flowCount>0&&!reducedMotion();weather(v);draw(true);
    canvas.dataset.backend="three-webgl2";canvas.dataset.coreSchema=String(v.core?.schema||0);canvas.dataset.auditPassed=String(v.core?.audit?.ok??false);canvas.dataset.auditSamples=String(v.core?.audit?.samples||0);canvas.dataset.cloudBaseMeters=String(v.atmosphere?.cloudBaseM??"");canvas.dataset.regionWidthMeters=String(v.core?.region?.widthM||0);canvas.dataset.physics=v.physics?.enabled?"rapier-"+v.physics.version:"none";canvas.dataset.physicsBodies=String(v.physics?.bodies||0);canvas.dataset.physicsSteps=String(v.physics?.steps||0);canvas.dataset.physicsContacts=String(v.physics?.contacts||0);canvas.dataset.pondFill=String(eco.pondFill);canvas.dataset.waterBalance=String(eco.waterError);canvas.dataset.heatBalance=String(eco.landHeat?.error??0);canvas.dataset.vaporBalance=String(eco.vaporField?.error??0);canvas.dataset.pondHeatBalance=String(eco.waterQuality?.heatError??0);canvas.dataset.pondOxygenBalance=String(eco.waterQuality?.oxygenError??0);canvas.dataset.groundwaterVolume=String(eco.groundwater?.volume??0);canvas.dataset.carbonBalance=String(eco.carbon?.error??0);canvas.dataset.buildingTransforms=buildings.map(b=>b.transformKey).join("|");canvas.dataset.physicsBuildingTransforms=(v.physics?.buildingKeys||[]).join("|");canvas.dataset.materialDamage=String(eco.materials?.maxDamage??0);canvas.dataset.buildingDamage=String(eco.materials?.buildingDamage??0);canvas.dataset.duckDecision=String(v.brain?.decision??"roam");canvas.dataset.duckLifecycle=String(v.duckLifecycle?.phase??"alive");canvas.dataset.duckVisible=String(duck.visible);canvas.dataset.treeLifecycle=(v.treeLifecycle||[]).map(t=>t.phase).join("|");canvas.dataset.treeBoles=trees.map(t=>t.boleKey).join("|");canvas.dataset.physicsTreeBoles=(v.physics?.treeBoles||[]).join("|");canvas.dataset.nutrientBalance=String(eco.nError);canvas.dataset.sedimentBalance=String(eco.sedimentError??0);canvas.dataset.terrainRevision=String(v.terrainRevision??0);canvas.dataset.fishCount=String(eco.waterQuality?.fishCount??0);canvas.dataset.roofStorage=String(eco.roofStorage??0);canvas.dataset.duckMemory=String(v.duckMemorySize??0);canvas.dataset.plants=String(eco.plants);canvas.dataset.revision=String(THREE.REVISION);canvas.dataset.drawCalls=String(renderer.info.render.calls);canvas.dataset.triangles=String(renderer.info.render.triangles);canvas.dataset.visualDetail="procedural-refined";canvas.dataset.grassTufts=String(grasses.reduce((sum,g)=>sum+g.mesh.count,0));canvas.dataset.foliageElements=String(trees.reduce((sum,tree)=>sum+tree.foliage.count,0));
  }
  // Absolute azimuth: 0° faces the long building frontage from +Z.
  // Fit the full allowed range once, not the current angle. The same orthographic
  // projection is used throughout a drag, so rotation never zooms the world.
  const framePoints=[];
  for(const [x,z] of outline)for(const y of [-1.45,.32])for(const dx of [-.36,.36])for(const dz of [-.36,.36])framePoints.push(new THREE.Vector3(x+dx,y,z+dz));
  scene.updateMatrixWorld(true);
  for(const obj of pickable){if(!["building","tree"].includes(obj.userData.hit?.kind))continue;const b=new THREE.Box3().setFromObject(obj);if(b.isEmpty())continue;for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z])framePoints.push(new THREE.Vector3(x,y,z));}
  const framePoint=new THREE.Vector3();
  function projectedBounds(){const b=[0,0,0];for(const p of framePoints){framePoint.copy(p).applyMatrix4(camera.matrixWorldInverse);b[0]=Math.max(b[0],Math.abs(framePoint.x));b[1]=Math.max(b[1],framePoint.y);b[2]=Math.max(b[2],-framePoint.y);}return b;}
  function orientCamera(angle){camera.position.copy(cameraHome).sub(cameraTarget).applyAxisAngle(orbitAxis,(angle-homeAngle)*Math.PI/180).add(cameraTarget);camera.lookAt(cameraTarget);camera.updateMatrixWorld(true);}
  orbitEnvelope=[0,0,0];
  for(let a=-80;a<=80;a+=.5){orientCamera(a);const b=projectedBounds();for(let k=0;k<3;k++)orbitEnvelope[k]=Math.max(orbitEnvelope[k],b[k]);}
  function updateProjection(){const {scale,left,right,top,bottom}=viewProjection(viewWidth,viewHeight,orbitEnvelope,viewZoom);Object.assign(camera,{left,right,top,bottom});camera.updateProjectionMatrix();canvas.dataset.cameraScale=String(scale);canvas.dataset.cameraZoom=String(viewZoom);canvas.dataset.cameraFrustum=[left,right,top,bottom].join(",");}
  function setZoom(value){const next=clampViewZoom(value);if(next!==viewZoom){viewZoom=next;updateProjection();}return viewZoom;}
  function setOrbit(angle){orbitAngle=clamp(Number.isFinite(angle)?angle:homeAngle,-80,80);orientCamera(orbitAngle);canvas.dataset.orbitAngle=String(orbitAngle);canvas.dataset.cameraPosition=camera.position.toArray().join(",");return orbitAngle;}
  function resize(){const r=canvas.getBoundingClientRect(),w=Math.max(1,r.width),h=Math.max(1,r.height);viewWidth=w;viewHeight=h;detailScale=w<600?.56:1;lastGrass=-100;renderer.setPixelRatio(Math.min(devicePixelRatio||1,w<600?1.4:1.8));renderer.setSize(w,h,false);pondOptics.resize(w<600);updateProjection();scene.updateMatrixWorld(true);}
  setOrbit(homeAngle);
  function pick(e){
    const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return null;
    ndc.set((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);ray.setFromCamera(ndc,camera);
    for(const intersect of ray.intersectObjects(pickable,true)){let o=intersect.object;while(o&&!o.userData.hit)o=o.parent;const hit=o?.userData.hit;if(!hit||hit.kind==="resident"&&!o.visible)continue;if(hit.kind==="ground"){const p=[intersect.point.x,intersect.point.z];if(onIsland(p))return {kind:"ground",p};}else return {...hit};}
    return null;
  }
  const contextLost=e=>{e.preventDefault();onLost();};canvas.addEventListener("webglcontextlost",contextLost);let disposed=false;
  return Object.freeze({render,redraw:()=>draw(false),resize,pick,setOrbit,setZoom,homeAngle,revision:THREE.REVISION,dispose(){if(disposed)return;disposed=true;terrainWorker?.terminate();terrainWorker=null;canvas.removeEventListener("webglcontextlost",contextLost);const geos=new Set(),mats=new Set(),textures=new Set(cloudTextures);scene.traverse(o=>{if(o.geometry)geos.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){mats.add(m);for(const x of Object.values(m))if(x?.isTexture)textures.add(x);}});for(const g of geos)g.dispose();for(const m of mats)m.dispose();for(const t of textures)t.dispose();opticalField.dispose();pondOptics.dispose();environment.dispose();renderer.dispose();renderer.forceContextLoss();}});
}
