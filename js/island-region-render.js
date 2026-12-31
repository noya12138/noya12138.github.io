// Rendering only: physically sized terrain/objects in metres with immutable
// worker snapshots. A shared-corner mesh preserves all 1 m land cells. LOD is
// visual (instancing and texture); never reduces the simulation resolution.
import * as THREE from "../vendor/three/three.module.js";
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
function meshGeometry(p,idx,uv){const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.BufferAttribute(p,3));if(uv)g.setAttribute("uv",new THREE.BufferAttribute(uv,2));g.setIndex(new THREE.BufferAttribute(idx,1));g.computeVertexNormals();return g;}
export function createRegionRenderer(canvas,t,{reducedMotion=()=>false}={}){
 const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:"high-performance"});renderer.setPixelRatio(Math.min(1.6,devicePixelRatio||1));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.13;
 const gl=renderer.getContext(),debug=gl.getExtension("WEBGL_debug_renderer_info"),device=debug?String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)):"";canvas.dataset.gpuAcceleration=device?(/swiftshader|llvmpipe|software|warp|basic render/i.test(device)?"software":"hardware"):"unknown";canvas.dataset.islandLayout="regional";canvas.dataset.environmentCells=String(t.count);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
 const scene=new THREE.Scene(),bg=new THREE.Color("#e7ece2"),nightBg=new THREE.Color("#273845");scene.background=bg.clone();const camera=new THREE.OrthographicCamera(-300,300,200,-200,.1,2800),center=new THREE.Vector3(0,8,0),cameraOffset=new THREE.Vector3();
 const hemi=new THREE.HemisphereLight(0xe9f2e6,0x726550,2.5),sun=new THREE.DirectionalLight(0xffedcb,3.0);sun.position.set(200,400,150);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-300,right:300,top:300,bottom:-300,near:1,far:1000});sun.shadow.bias=-.0003;scene.add(hemi,sun);
 // A full-region shadow map is expensive at 1 m scale; terrain normals
 // and physically positioned sun provide continuous directional shading.
 const data=new Uint8Array(t.width*t.height*4),texture=new THREE.DataTexture(data,t.width,t.height,THREE.RGBAFormat);texture.colorSpace=THREE.SRGBColorSpace;texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearFilter;texture.needsUpdate=true;
 const m=buildRegionMesh(t),ground=new THREE.Mesh(meshGeometry(m.positions,m.indices,m.uv),new THREE.MeshStandardMaterial({map:texture,roughness:.94}));ground.receiveShadow=true;scene.add(ground);const skirt=new THREE.Mesh(meshGeometry(m.skirts,m.skirtIndices),new THREE.MeshStandardMaterial({color:0x887856,roughness:1,side:THREE.DoubleSide}));scene.add(skirt);
 const identityQuat=new THREE.Quaternion(),dummy=new THREE.Object3D(),quat=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0),axis=new THREE.Vector3(),col=new THREE.Color();
 const makeInst=(geo,mat,n)=>{const mesh=new THREE.InstancedMesh(geo,mat,Math.max(1,n));mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.count=0;mesh.frustumCulled=false;scene.add(mesh);return mesh;};
 const trunks=makeInst(new THREE.CylinderGeometry(.65,1,1,7),new THREE.MeshStandardMaterial({color:0x81674b,roughness:.97}),t.trees.length),crowns=makeInst(new THREE.IcosahedronGeometry(1,1),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.9}),t.trees.length*3);
 trunks.castShadow=true;crowns.castShadow=true;
 const water=makeInst(new THREE.PlaneGeometry(1.005,1.005).rotateX(-Math.PI/2),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.3,metalness:.11,side:THREE.DoubleSide}),t.count);
 const grassCells=[];for(let i=0;i<t.count;i++)if([0,1,2,3,4].includes(t.habitat[i])&&random(i,13)<.16)grassCells.push(i);
 const grass=makeInst(new THREE.ConeGeometry(.32,1,4),new THREE.MeshStandardMaterial({color:0xffffff,roughness:1}),grassCells.length);
 const houseMaterial=new THREE.MeshStandardMaterial({color:0xc1b297,roughness:.95}),roofMaterial=new THREE.MeshStandardMaterial({color:0x68786a,roughness:.82}),windowMaterial=new THREE.MeshStandardMaterial({color:0x4b626a,roughness:.3}),edgeMaterial=new THREE.MeshStandardMaterial({color:0xe9dcc5,roughness:.9});
 function box(parent,w,h,d,x,y,z,material){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
 for(const b of t.buildings){const house=new THREE.Group();house.position.set(b.x,t.elevation[b.cell],b.z);scene.add(house);box(house,b.width,b.height,b.depth,0,b.height/2,0,houseMaterial);box(house,b.width+.35,.3,b.depth+.35,0,b.height+.15,0,roofMaterial);
  for(let y=1.4;y<b.height-.5;y+=2.3)for(let x=-2;x<=2;x+=2){box(house,.85,1.0,.06,x,y,b.depth/2+.035,edgeMaterial);box(house,.68,.8,.08,x,y,b.depth/2+.075,windowMaterial);box(house,.85,1,.06,x,y,-b.depth/2-.035,edgeMaterial);box(house,.68,.8,.08,x,y,-b.depth/2-.075,windowMaterial);}
  box(house,1.0,2.1,.10,0,1.05,b.depth/2+.12,roofMaterial);
 }
 // World label is a small settlement sign, not stretched building geometry.
 if(t.buildings.length&&typeof document!=="undefined"){const b=t.buildings[0],c=document.createElement("canvas");c.width=512;c.height=160;const ctx=c.getContext("2d");ctx.fillStyle="#e4dbc1";ctx.fillRect(0,0,512,160);ctx.fillStyle="#354d3f";ctx.font="90px Georgia";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText("noya",256,78);const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;const sign=new THREE.Mesh(new THREE.PlaneGeometry(3.4,1.06),new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide}));sign.position.set(b.x,t.elevation[b.cell]+b.height-1,b.z+b.depth/2+.17);scene.add(sign);}
 const cloud=makeInst(new THREE.SphereGeometry(1,12,8),new THREE.MeshStandardMaterial({color:0xffffff,transparent:true,opacity:.68,depthWrite:false,roughness:1}),480);
 const rainGeo=new THREE.BufferGeometry(),rainArray=new Float32Array(2400*6);rainGeo.setAttribute("position",new THREE.BufferAttribute(rainArray,3).setUsage(THREE.DynamicDrawUsage));rainGeo.setDrawRange(0,0);const rain=new THREE.LineSegments(rainGeo,new THREE.LineBasicMaterial({color:0x7b9ca5,transparent:true,opacity:.55}));rain.frustumCulled=false;scene.add(rain);
 // Anatomical dimensions are in metres; at the overview scale animals
 // are intentionally tiny. Zoom/pan reveals the original duck and residents.
 const agentVisuals=new Map(),agentMaterial=(c)=>new THREE.MeshStandardMaterial({color:c,roughness:.88});
 const yellow=agentMaterial(0xe9b648),beak=agentMaterial(0xd88835),dark=agentMaterial(0x202a24),skin=agentMaterial(0xbd8d67),trouser=agentMaterial(0x394d58);
 function ell(parent,sx,sy,sz,x,y,z,mat){const o=new THREE.Mesh(new THREE.SphereGeometry(1,10,8),mat);o.position.set(x,y,z);o.scale.set(sx,sy,sz);parent.add(o);return o;}
 function buildAgent(a){
   const group=new THREE.Group(),limbs=[];scene.add(group);group.userData.kind=a.kind;
   if(a.kind==="duck"){
     ell(group,.14,.16,.25,0,.24,0,yellow);ell(group,.105,.12,.105,0,.43,.14,yellow);ell(group,.073,.034,.10,0,.415,.24,beak);
     ell(group,.018,.019,.018,-.078,.45,.175,dark);ell(group,.018,.019,.018,.078,.45,.175,dark);
     ell(group,.057,.09,.16,-.12,.25,-.025,yellow);ell(group,.057,.09,.16,.12,.25,-.025,yellow);ell(group,.06,.07,.10,0,.27,-.22,yellow);
     for(const x of [-.07,.07]){const limb=new THREE.Group();limb.position.set(x,.12,0);ell(limb,.035,.035,.075,0,-.08,.018,beak);group.add(limb);limbs.push(limb);}
   }else{
     const seed=Number(a.id.split("-").at(-1))||1,shirt=agentMaterial(new THREE.Color().setHSL(.13+random(seed,71)*.48,.36,.32));ell(group,.23,.36,.14,0,1.13,0,shirt);ell(group,.13,.16,.125,0,1.61,0,skin);
     for(const x of [-.105,.105]){const leg=new THREE.Group();leg.position.set(x,.79,0);ell(leg,.087,.36,.085,0,-.34,0,trouser);ell(leg,.10,.065,.145,0,-.72,.035,dark);group.add(leg);limbs.push(leg);}
     for(const x of [-.26,.26]){const arm=new THREE.Group();arm.position.set(x,1.35,0);ell(arm,.07,.26,.07,0,-.21,0,shirt);ell(arm,.065,.08,.055,0,-.46,0,skin);group.add(arm);limbs.push(arm);}
   }
   return {group,limbs,from:null,state:null,at:0,trail:[],duration:0};
 }
 function syncAgents(s){const now=performance.now();for(const a of s.agents??[]){let v=agentVisuals.get(a.id);if(!v){v=buildAgent(a);agentVisuals.set(a.id,v);v.group.position.set(a.x,a.y,a.z);}const prev=v.state;v.state=a;v.trail=a.trail?.length?a.trail:[[a.x,a.y,a.z]];v.at=now;v.duration=prev&&v.trail.length>1&&!reducedMotion()?Math.min(2800,Math.max(400,v.trail.length*90)):0;v.group.visible=a.alive&&(!a.away||v.duration>0);}}
 function poseAgents(now){
   for(const v of agentVisuals.values()){const a=v.state;if(!a)continue;const progress=v.duration>0?clamp((now-v.at)/v.duration,0,1):1;let p=[a.x,a.y,a.z],yaw=a.yaw;
     if(v.trail.length>1&&progress<1){const u=progress*(v.trail.length-1),i=Math.min(v.trail.length-2,Math.floor(u)),t=u-i,p0=v.trail[i],p1=v.trail[i+1];p=p0.map((x,k)=>x+(p1[k]-x)*t);yaw=Math.atan2(p1[0]-p0[0],p1[2]-p0[2]);}
     v.group.position.set(p[0],p[1],p[2]);v.group.rotation.y=yaw;v.group.visible=a.alive&&(!a.away||progress<1);const walking=progress<1&&!reducedMotion(),swing=walking?Math.sin(now*.008)*.34:0;for(let j=0;j<v.limbs.length;j++)v.limbs[j].rotation.x=(j%2?1:-1)*swing;
   }
 }
 // Instanced representations of actual sparse cohorts, with scale in metres.
 // Tiny invertebrates remain observable via the station, not giant props.
 const wildPlant=makeInst(new THREE.ConeGeometry(.12,1,5),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.92}),1600);
 const wildAnimal=makeInst(new THREE.SphereGeometry(1,6,4),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.87}),900);
 function syncWildlife(s){let pi=0,ai=0;for(const q of s.wildlife??[]){
  const i=q.cell,[x,z]=coord(i),y=t.elevation[i],j=q.role==="plant"?pi:ai,mesh=q.role==="plant"?wildPlant:wildAnimal;
  if(j>=mesh.instanceMatrix.count||q.role==="plant"&&q.id%3!==0)continue;
  if(q.role!=="plant"&&q.height<.035)continue;
  const sz=q.role==="plant"?clamp(q.height*Math.sqrt(q.count),.04,.65):clamp(q.height*.9,.025,.14);
  if(q.role==="plant"){transform(mesh,j,x,y+sz*.5,z,1,sz,1);pi++;}
  else{transform(mesh,j,x,y+(q.aquatic?Math.min(s.water[i]*.5,.10):sz),z,sz*.85,sz*.52,sz*1.5);ai++;}
  mesh.setColorAt(j,new THREE.Color(q.color));
 }wildPlant.count=pi;wildAnimal.count=ai;for(const m of [wildPlant,wildAnimal]){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}
 }
 const itemVisuals=new Map();function syncItems(s){const present=new Set();for(const o of s.items??[]){present.add(o.id);let obj=itemVisuals.get(o.id);if(!obj){obj=new THREE.Mesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshStandardMaterial({color:o.kind==="stone"?0x77716a:o.kind==="seed"?0x867647:0x8c753c,roughness:.9}));scene.add(obj);itemVisuals.set(o.id,obj);}obj.position.set(o.x,o.y,o.z);obj.scale.setScalar(o.radius);if(o.kind==="leaf")obj.scale.y*=.24;}for(const [id,obj] of itemVisuals)if(!present.has(id)){scene.remove(obj);obj.geometry.dispose();obj.material.dispose();itemVisuals.delete(id);}}
 let latest=null,zoom=1,angle=32,w=1,h=1,frames=0,wetCount=0,cloudTiles=[];
 function coord(i){const cell=t.cellGrid[i];return [cell%t.width+.5-t.width/2,Math.floor(cell/t.width)+.5-t.height/2];}
 function transform(mesh,i,x,y,z,sx,sy,sz,rotation=null){dummy.position.set(x,y,z);dummy.scale.set(sx,sy,sz);dummy.quaternion.copy(rotation??identityQuat);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);}
 
 function cameraUpdate(){
   const a=angle*Math.PI/180;cameraOffset.set(Math.sin(a)*750,590,Math.cos(a)*750);camera.position.copy(center).add(cameraOffset);camera.lookAt(center);
   // Constant angle-independent fit, so rotation does not alter object scale.
   const aspect=w/h,radius=Math.hypot(t.width,t.height)*.5,half=Math.max(radius*.63,radius*.94/aspect)*1.02/zoom;camera.left=-half*aspect;camera.right=half*aspect;camera.top=half;camera.bottom=-half;camera.updateProjectionMatrix();
   canvas.dataset.cameraAngle=String(angle);canvas.dataset.cameraZoom=String(zoom);
 }
 function resize(){const rect=canvas.getBoundingClientRect();if(rect.width<1||rect.height<1)return;w=Math.max(1,Math.round(rect.width));h=Math.max(1,Math.round(rect.height));renderer.setSize(w,h,false);cameraUpdate();}
 function orbit(v){angle=clamp(v,-80,80);cameraUpdate();return angle;}
 function setZoom(v){zoom=clamp(v,.65,14);cameraUpdate();return zoom;}
 function pan(dx,dz){const a=angle*Math.PI/180,scale=(camera.right-camera.left)/Math.max(1,w),right=new THREE.Vector3(Math.cos(a),0,-Math.sin(a)),front=new THREE.Vector3(Math.sin(a),0,Math.cos(a));center.addScaledVector(right,-dx*scale).addScaledVector(front,-dz*scale);center.x=clamp(center.x,-t.width*.5,t.width*.5);center.z=clamp(center.z,-t.height*.5,t.height*.5);cameraUpdate();}
 function reset(){center.set(0,8,0);angle=32;zoom=1;cameraUpdate();}
 function update(s){
  latest=s;syncAgents(s);syncItems(s);syncWildlife(s);wetCount=0;for(let i=0;i<t.count;i++){
    const cell=t.cellGrid[i],j=cell*4,hab=t.habitat[i],depth=s.water[i]+s.ice[i],p=s.plant[i];col.copy(palette[hab]??palette[0]);if(hab<5){const stress=clamp(1-p/Math.max(.12,hab===1?1.2:.3),0,1);col.lerp(brown,stress*.45);}const tint=.88+.22*random(i,21);col.multiplyScalar(tint);if(s.ice[i]>.005)col.lerp(iceColor,.35);col.convertLinearToSRGB();data[j]=Math.round(clamp(col.r,0,1)*255);data[j+1]=Math.round(clamp(col.g,0,1)*255);data[j+2]=Math.round(clamp(col.b,0,1)*255);data[j+3]=255;
    if(depth>.008){const [x,z]=coord(i);transform(water,wetCount,x,t.elevation[i]+depth+.015,z,1,1,1);col.copy(waterColor).lerp(iceColor,clamp(s.ice[i]/Math.max(.001,depth),0,1));water.setColorAt(wetCount++,col);}
  }texture.needsUpdate=true;water.count=wetCount;water.instanceMatrix.needsUpdate=true;if(water.instanceColor)water.instanceColor.needsUpdate=true;
  for(let j=0;j<t.trees.length;j++){const p=t.trees[j],dx=s.bendX[j]||0,dz=s.bendZ[j]||0,home=t.elevation[p.cell],v=axis.set(dx,p.height,dz),length=v.length();quat.setFromUnitVectors(up,v.normalize());transform(trunks,j,p.x+dx*.5,home+p.height*.5,p.z+dz*.5,p.radius,length,p.radius,quat);
   const live=clamp(s.plant[p.cell]/Math.max(.01,p.plantBaseline??s.plant[p.cell]),0,1.15),r=p.height*.26;
   for(let l=0;l<3;l++){const theta=l*2.094+random(j,8),scale=clamp(live,.0,1.15),a=p.x+dx+Math.cos(theta)*r*.46,b=p.z+dz+Math.sin(theta)*r*.46;transform(crowns,j*3+l,a,home+p.height*.82+(l===2?r*.48:0),b,r*scale,r*.85*scale,r*scale);col.setHSL(.285+random(j*3+l,9)*.055,.39+.12*random(j*3+l,4),.13+.09*random(j*3+l,5));crowns.setColorAt(j*3+l,col);}
  }trunks.count=t.trees.length;crowns.count=t.trees.length*3;trunks.instanceMatrix.needsUpdate=true;crowns.instanceMatrix.needsUpdate=true;if(crowns.instanceColor)crowns.instanceColor.needsUpdate=true;
  let gi=0;for(const i of grassCells){if(s.water[i]>.045||s.plant[i]<.025)continue;const [x,z]=coord(i),height=clamp(Math.sqrt(s.plant[i])*.4,.05,.52);transform(grass,gi,x,t.elevation[i]+height*.3,z,.7,height,.7);col.setHSL(.24+random(i,10)*.05,.4,.36+random(i,11)*.13);grass.setColorAt(gi++,col);}grass.count=gi;grass.instanceMatrix.needsUpdate=true;if(grass.instanceColor)grass.instanceColor.needsUpdate=true;
  const tileSize=15,tiles=new Map();for(let i=0;i<t.count;i++)if(s.cloud[i]>.005||s.precipLiquid[i]+s.precipIce[i]>.00001){const c=t.cellGrid[i],r=Math.floor(c/t.width),x=c%t.width,key=Math.floor(x/tileSize)+Math.floor(r/tileSize)*1000,q=tiles.get(key)??{x:0,z:0,cloud:0,rain:0,snow:0,n:0};q.x+=x+.5-t.width/2;q.z+=r+.5-t.height/2;q.cloud+=s.cloud[i];q.rain+=s.precipLiquid[i];q.snow+=s.precipIce[i];q.n++;tiles.set(key,q);}
  cloudTiles=[...tiles.values()].map(q=>({...q,x:q.x/q.n,z:q.z/q.n}));let ci=0;for(const q of cloudTiles){if(ci>=cloud.instanceMatrix.count)break;const density=clamp(q.cloud/q.n,0,1);if(density<.005)continue;const width=5+5*Math.sqrt(density);transform(cloud,ci,q.x,50+5*random(ci,30),q.z,width,2+2*density,width*.7);col.setRGB(.75-.25*density,.79-.25*density,.81-.23*density);cloud.setColorAt(ci++,col);}cloud.count=ci;cloud.instanceMatrix.needsUpdate=true;if(cloud.instanceColor)cloud.instanceColor.needsUpdate=true;
  const daylight=clamp((s.weather.solar.cosZenith??0)*2.8,0,1);scene.background.copy(nightBg).lerp(bg,daylight);hemi.intensity=.4+2.0*daylight;sun.intensity=.07+2.7*daylight;const v=s.weather.solar.vector;if(Array.isArray(v))sun.position.set(v[0]*350,Math.max(.1,v[1])*350,v[2]*350);
  canvas.dataset.regionWaterCells=String(wetCount);canvas.dataset.regionTreeCount=String(t.trees.length);canvas.dataset.regionCells=String(t.count);canvas.dataset.regionCloudTiles=String(cloud.count);canvas.dataset.auditPassed=String(s.audit.ok);canvas.dataset.regionTime=String(s.time);canvas.dataset.regionAgents=String((s.agents??[]).filter(a=>a.alive&&!a.away).length);canvas.dataset.regionItems=String(s.items?.length??0);canvas.dataset.regionRichness=String(s.diversity?.richness??0);canvas.dataset.regionCohorts=String(s.audit.physical.diversity?.cohorts??0);
 }
 function rainFrame(now){if(!latest||reducedMotion()){rainGeo.setDrawRange(0,0);return;}let n=0;for(let j=0;j<cloudTiles.length&&n<2400;j++){const q=cloudTiles[j],amount=q.rain+q.snow;if(amount<=.000001)continue;const count=Math.min(15,Math.max(1,Math.round(amount*15))),snow=q.snow>q.rain;for(let k=0;k<count&&n<2400;k++){const seed=j*31+k,t=(now*(snow?.012:.045)+random(seed,78))%1,x=q.x+(random(seed,28)-.5)*12,z=q.z+(random(seed,32)-.5)*12,y=53*(1-t);if(y<0)continue;rainArray.set([x,y,z,x+(latest.weather.windX||0)*.04,y+(snow?.12:1.3),z+(latest.weather.windZ||0)*.04],n*6);n++;}}rainGeo.setDrawRange(0,n*2);rainGeo.attributes.position.needsUpdate=true;}
 function render(now=performance.now()){rainFrame(now/1000);poseAgents(now);renderer.render(scene,camera);frames++;canvas.dataset.renderedFrames=String(frames);canvas.dataset.drawCalls=String(renderer.info.render.calls);canvas.dataset.triangles=String(renderer.info.render.triangles);}
 function pick(clientX,clientY){const rect=canvas.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((clientX-rect.left)/rect.width*2-1,-(clientY-rect.top)/rect.height*2+1),camera);const hit=ray.intersectObject(ground)[0];if(!hit)return null;const c=Math.floor(hit.point.x+t.width/2),r=Math.floor(hit.point.z+t.height/2),id=t.ids[r*t.width+c];return id>=0?id:null;}
 function dispose(){scene.traverse(o=>{o.geometry?.dispose();if(o.material){o.material.map?.dispose();o.material.dispose();}});texture.dispose();renderer.dispose();}
 resize();return {resize,orbit,setZoom,pan,reset,update,render,pick,dispose,get angle(){return angle;},get zoom(){return zoom;},get renderer(){return renderer;}};
}
