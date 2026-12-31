// Detailed living canopy and turf renderer for the unique 1 m regional island.
// Geometry is SI-sized, deterministic, and visual only. Physics owns all
// foliage C, growth, mortality and litter stocks. No synthetic stock resets.
import * as THREE from "../vendor/three/three.module.js";
import {seededRandom,leafShape,microSurface,textureRepeat,fbm} from "./island-region-detail.js?v=0.0.3.0";
const TAU=2*Math.PI,PHI=2.399963229728653,clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const V=(x,y,z)=>new THREE.Vector3(x,y,z),Y=V(0,1,0);
const finite=(v,fallback)=>Number.isFinite(v)?v:fallback;
const sameField=(a,b)=>{if(a===b)return true;if(!a||!b||a.length!==b.length)return false;for(let i=0;i<a.length;i++)if(!Object.is(a[i],b[i]))return false;return true;};
export function flexRadius(base,bendX,bendZ,scale=0,needle=false){return base+Math.hypot(bendX,bendZ)+.12*Math.hypot(1,.37)*scale*(needle?.45:1)+1e-4;}
// Representative projected specific leaf area (m²/kg C). These are provisional
// functional-group values, not a field measurement of a named tree species.
const GROUP={
 broadleaf:{sla:26,width:.72,density:610,leafFraction:.025,leafMin:.055,leafMax:.24,c:0x609044},
 riparian:{sla:30,width:.42,density:420,leafFraction:.032,leafMin:.055,leafMax:.22,c:0x719c50},
 conifer:{sla:11,width:1,density:470,leafFraction:.028,leafMin:.22,leafMax:.48,c:0x3b7047}
};
function species(tree){return GROUP[tree.kind]??GROUP.broadleaf}
function leafCapacity(tree){const q=species(tree);return Math.max(0,(Number.isFinite(tree.leafCapacity)&&tree.leafCapacity>0)?tree.leafCapacity:(.25*q.density*Math.PI*tree.radius**2*tree.height*q.leafFraction));}
function addSegment(out,a,b,r0,r1,order=0){if(a.distanceToSquared(b)>1e-10)out.push({a:a.toArray(),b:b.toArray(),r0,r1,order});}
function fromAz(a,r,y){return V(Math.cos(a)*r,y,Math.sin(a)*r)}
/** Full deterministic dendritic crown. Every foliage site belongs to a woody
 * twig; there are no opaque spherical proxy crowns. Size is defined in metres.
 *  Old mature trees had 1380 broad leaves or 1170 needle sprays. New mature
 *  trees retain at least those counts at full stock, increasing with potential
 *  LAI. Count/size of young plants follows their actual size. */
export function buildTreePlan(tree,seed=tree.cell??0){
 const q=species(tree),H=Math.max(.05,tree.height),R=Math.max(.002,tree.radius),rng=seededRandom((seed+1)*7019),conifer=tree.kind==="conifer",willow=tree.kind==="riparian",juvenile=H<2.5,leafArea=leafCapacity(tree)*q.sla;
 const segments=[],twigs=[],fullMin=conifer?1170:1380,young=clamp(H/3.8,.035,1),fullCount=Math.max(Math.round(fullMin*young**1.75),Math.ceil(leafArea/(conifer?.012:.018))),maxCount=conifer?3500:8500;
 // Each detailed geometry sample represents a leaf or a whole needle-bearing
 // shoot. Dense unresolved interior shoots are represented by projected area,
 // never by scaling a single needle to the size of a broadleaf.
 const count=Math.max(12,Math.min(fullCount,maxCount)),leafLength=conifer?clamp(.24+.16*Math.sqrt(leafArea/Math.max(1,count)/.012),q.leafMin,q.leafMax):clamp(Math.sqrt(leafArea/Math.max(1,count*.63*q.width)),q.leafMin*Math.min(1,H/3),q.leafMax);
 let path=[V(0,0,0)];for(let i=1;i<=6;i++){const f=i/6, sway=R*.42*f;path.push(V((rng()-.5)*sway,H*f,(rng()-.5)*sway));}
 for(let i=0;i<6;i++)addSegment(segments,path[i],path[i+1],R*(1-i*.15),R*Math.max(.035,1-(i+1)*.15),0);
 const at=f=>{let u=clamp(f)*6,i=Math.min(5,Math.floor(u));return path[i].clone().lerp(path[i+1],u-i);};
 // Fluted root buttresses follow architectural species and diameter rather than
 // a circular ring of identical decorations. Ends sit immediately at ground.
 for(let k=0;k<(juvenile?4:8);k++){const a=k*PHI+rng()*.31,l=R*(2.4+2*rng()),tip=fromAz(a,l,.008),mid=fromAz(a+.12,l*.42,R*.32);addSegment(segments,V(0,R*.72,0),mid,R*.34,R*.22,1);addSegment(segments,mid,tip,R*.22,R*.025,2)}
 function twig(a,b,r){addSegment(segments,a,b,r,Math.max(.0004,r*.22),3);twigs.push({a:a.clone(),b:b.clone(),rank:rng()});}
 if(conifer){
  const levels=juvenile?6:10,branches=juvenile?4:7;
  for(let tier=0;tier<levels;tier++){
   const f=.29+.66*tier/levels,reach=H*(.23-.165*tier/levels),base=at(f);
   for(let j=0;j<branches;j++){const a=j*TAU/branches+tier*PHI*.35+rng()*.36,l=reach*(.76+.30*rng()),
    stem=base.clone().add(fromAz(a,l*.45,H*.024)),tip=base.clone().add(fromAz(a,l,H*(.025+.025*rng())));
    const r=R*(.27-.16*tier/levels);addSegment(segments,base,stem,r,r*.57,1);addSegment(segments,stem,tip,r*.57,r*.15,2);
    for(let m=0;m<5;m++){const p=stem.clone().lerp(tip,(m+.25)/5),theta=a+(m%2?1:-1)*(.62+rng()*.23),end=p.clone().add(fromAz(theta,l*(.22+.15*rng()),H*.015));twig(p,end,r*.19);}
    twigs.push({a:stem,b:tip,rank:rng()});
   }
  }
 }else{
  const branches=juvenile?10:15;
  for(let j=0;j<branches;j++){const a=j*PHI+(rng()-.5)*.35,f=.32+.42*j/branches,base=at(f),reach=H*(willow?.31:.25)*(.64+.36*Math.sin(Math.PI*(.15+.8*j/branches)))*(.76+.37*rng()),
    rise=H*(.10+.12*rng()),joint=base.clone().add(fromAz(a,reach*.43,rise*.64)),end=base.clone().add(fromAz(a,reach,rise));
   const r=R*(.34-.14*j/branches);addSegment(segments,base,joint,r,r*.57,1);addSegment(segments,joint,end,r*.57,r*.22,1);
   for(let b=0;b<4;b++){const u=.30+.22*b,p=joint.clone().lerp(end,u),theta=a+(b-1.5)*.73+(rng()-.5)*.45,
    l=reach*(.26+.26*rng()),tip=p.clone().add(fromAz(theta,l,H*(willow?.035+.05*rng():.06+.085*rng())));
    addSegment(segments,p,tip,r*.34,r*.09,2);
    for(let m=0;m<4;m++){const s=p.clone().lerp(tip,.20+.2*m),angle=theta+(m%2?1:-1)*(.55+.45*rng()),reach2=l*(.32+.30*rng()),
      e=s.clone().add(fromAz(angle,reach2,H*(willow?-.045-.045*rng():.02+.04*rng())));
      twig(s,e,r*.10);
    }
    twigs.push({a:p,b:tip,rank:rng()});
   }
  }
 }
 // Ordered leaves/sprays lie on terminal shoots, with independently oriented
 // petioles. Scramble rank globally, so autumn is distributed throughout crown.
 const leaves=[],max=Math.ceil(count*1.15);
 for(let i=0;i<max;i++){
  const tw=twigs[i%twigs.length],f=.10+.90*rng(),direction=tw.b.clone().sub(tw.a).normalize(),anchor=tw.a.clone().lerp(tw.b,f),a=Math.atan2(direction.z,direction.x)+rng()*.8+(i%2?1:-1)*(.65+.45*rng()),l=leafLength*(.75+.48*rng());
  const rot=[conifer?(rng()-.5)*1.25:((rng()-.5)*1.8+Math.PI*.45),-a,(rng()-.5)*1.60],p=anchor.clone();if(!conifer)p.add(V(0,l*.5,0).applyEuler(new THREE.Euler(...rot)));
  leaves.push({p:p.toArray(),rot,s:conifer?[l,l,l]:[l*q.width,l,l],tone:.77+.33*rng(),rank:rng()});
 }
 leaves.sort((a,b)=>a.rank-b.rank);
 return {height:H,radius:R,leafArea,leafLength,fullCount:count,segments,leafSites:leaves,needle:conifer};
}
function woodGeometry(segments){
 const pos=[],uv=[],idx=[];
 for(const e of segments){const a=V(...e.a),b=V(...e.b),dir=b.clone().sub(a).normalize(),u=(Math.abs(dir.y)>.97?V(1,0,0):Y.clone()).cross(dir).normalize(),v=dir.clone().cross(u),n=e.order===0?12:e.order===1?9:e.order===2?7:5,j0=pos.length/3,len=a.distanceTo(b);
  for(let row=0;row<2;row++){const p=row?b:a,R=row?e.r1:e.r0;for(let i=0;i<=n;i++){const angle=i/n*TAU,d=u.clone().multiplyScalar(Math.cos(angle)*R).addScaledVector(v,Math.sin(angle)*R);const q=p.clone().add(d);pos.push(q.x,q.y,q.z);uv.push(i/n,row*len/.5);}}
  for(let i=0;i<n;i++){const p=j0+i,q=p+n+1;idx.push(p,p+1,q,p+1,q+1,q);}
 }
 const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return g;
}
/** Needle-bearing twig, at real pine-like narrow needle proportions. The base
 * geometry is normalised; after instance scaling needle lengths are 4–12 cm.
 * 60 independent needles, compared with the former 15 per sprig. */
export function needleSpray(){
 const p=[],uv=[],idx=[];
 for(let i=0;i<60;i++){const seed=seededRandom(311+i*131),t=.06+.86*(i/60),a=i*PHI,w=.004+.002*seed(),l=.18+.13*seed(),x=Math.cos(a),z=Math.sin(a),ox=x*.013,oz=z*.013,start=p.length/3;
   for(let j=0;j<3;j++){const s=j/2,span=w*(1-s*.93),reach=l*s*(1-.12*s);for(const sign of [-1,1]){p.push(ox+x*reach+sign*z*span,t*.76+l*s*.37,oz+z*reach-sign*x*span);uv.push((sign+1)/2,s);}}
   for(let j=0;j<2;j++){const a=start+2*j;idx.push(a,a+1,a+2,a+1,a+3,a+2);}
 }
 const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(p,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return g;
}
function leafTexture(size=128){
 const a=new Uint8Array(size*size*4);for(let j=0;j<size;j++)for(let i=0;i<size;i++){const x=Math.abs(i/(size-1)-.5),y=j/(size-1),vein=Math.exp(-x*85),side=Math.exp(-Math.abs(Math.sin((y-x*.92)*TAU*8))*11)*.22,m=fbm(i*.06,j*.06,67),tone=clamp(.80+.17*m+.08*vein+side,0,1),k=(j*size+i)*4;a[k]=tone*255;a[k+1]=tone*255;a[k+2]=(tone-.035)*255;a[k+3]=255;}
 const t=new THREE.DataTexture(a,size,size);t.colorSpace=THREE.SRGBColorSpace;t.generateMipmaps=true;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.needsUpdate=true;return t;
}
function flex(material,state,isLeaf=false,needle=false){
 material.onBeforeCompile=shader=>{
  shader.uniforms.treeBend=state.bend;shader.uniforms.treeHeight=state.height;shader.uniforms.treeVisualTime=state.time;shader.uniforms.treeWind=state.wind;
  shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nuniform vec2 treeBend; uniform float treeHeight; uniform float treeVisualTime; uniform vec2 treeWind;");
  shader.vertexShader=shader.vertexShader.replace("#include <beginnormal_vertex>",`#include <beginnormal_vertex>
    vec3 bendN=objectNormal;
    vec3 normalP=position;
    #ifdef USE_INSTANCING
       normalP=(instanceMatrix*vec4(normalP,1.)).xyz;
       bendN=transpose(inverse(mat3(instanceMatrix)))*bendN;
    #endif
    float normalY=clamp(normalP.y/max(.001,treeHeight),0.,1.);
    float bendGradient=(3.*normalY-1.5*normalY*normalY)/max(.001,treeHeight);
    bendN.y-=dot(treeBend,bendN.xz)*bendGradient;
    #ifdef USE_INSTANCING
       objectNormal=transpose(mat3(instanceMatrix))*bendN;
    #else
       objectNormal=bendN;
    #endif
  `);
  shader.vertexShader=shader.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
    ${isLeaf?`#ifdef USE_INSTANCING
      float leafPhase=dot(instanceMatrix[3].xyz,vec3(13.7,8.1,11.3));
      float tip=pow(clamp(uv.y,0.,1.),2.);
      float flutter=min(.12,length(treeWind)*length(treeWind)*.0014)*tip*${needle?".45":"1.0"};
      transformed.z+=flutter*(.67*sin(treeVisualTime*3.1+leafPhase)+.33*sin(treeVisualTime*5.7+leafPhase*.73));
      transformed.x+=flutter*.37*sin(treeVisualTime*4.3+leafPhase*.61);
     #endif`:""}
    vec3 treeP=transformed;
    #ifdef USE_INSTANCING
       treeP=(instanceMatrix*vec4(treeP,1.)).xyz;
    #endif
    // Cantilever-like elastic deflection, zero displacement/slope at root,
    // exactly the measured physical displacement at the nominal top.
    float treeY=clamp(treeP.y/max(.001,treeHeight),0.,1.);
    vec2 flexD=treeBend*(.5*treeY*treeY*(3.-treeY));
    vec3 treeD=vec3(flexD.x,0.,flexD.y);
    #ifdef USE_INSTANCING
       transformed+=inverse(mat3(instanceMatrix))*treeD;
    #else
       transformed+=treeD;
    #endif
  `);
 };
 material.customProgramCacheKey=()=> "region-physical-tree-bend-v2-"+Number(isLeaf)+"-"+Number(needle);
 return material;
}
function treeModel(scene,spec,seed,assets,time,wind,{dead=false}={}){
 const plan=buildTreePlan(spec,seed),group=new THREE.Group(),state={height:{value:plan.height},bend:{value:new THREE.Vector2()},time,wind:{value:wind.value.clone()}},woodMat=flex(new THREE.MeshStandardMaterial({color:dead?0x887768:spec.kind==="conifer"?0x786047:spec.kind==="riparian"?0x806c50:0x6d523e,map:assets.bark.map,normalMap:assets.bark.normalMap,roughnessMap:assets.bark.roughnessMap,normalScale:new THREE.Vector2(.55,.55),roughness:.94,side:THREE.DoubleSide}),state),
  bark=new THREE.Mesh(woodGeometry(plan.segments),woodMat);
 group.add(bark);bark.castShadow=true;bark.receiveShadow=true;bark.geometry.computeBoundingSphere();const barkRadius=bark.geometry.boundingSphere.radius;
 bark.customDepthMaterial=flex(new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide}),state);
 let leaf=null,leafRadius=0,maxLeafScale=0;
 if(!dead){
  const needle=plan.needle,mat=flex(new THREE.MeshPhysicalMaterial({color:species(spec).c,map:needle?null:assets.leafMap,side:THREE.DoubleSide,roughness:.81,clearcoat:.08,clearcoatRoughness:.65}),state,true,needle);
  leaf=new THREE.InstancedMesh(needle?assets.needles:assets.leaves,mat,plan.leafSites.length);const dummy=new THREE.Object3D(),c=new THREE.Color();
  for(let j=0;j<plan.leafSites.length;j++){const e=plan.leafSites[j];dummy.position.set(...e.p);dummy.rotation.set(...e.rot);dummy.scale.set(...e.s);dummy.updateMatrix();leaf.setMatrixAt(j,dummy.matrix);c.setScalar(e.tone);leaf.setColorAt(j,c);maxLeafScale=Math.max(maxLeafScale,...e.s);}
  leaf.instanceMatrix.needsUpdate=true;leaf.instanceColor.needsUpdate=true;leaf.computeBoundingSphere();leafRadius=leaf.boundingSphere.radius;leaf.count=0;leaf.castShadow=true;leaf.receiveShadow=true;
  leaf.customDepthMaterial=flex(new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide}),state,true,needle);
  group.add(leaf);
 }
 scene.add(group);plan.branchCount=plan.segments.length;plan.sampleCount=plan.leafSites.length;plan.leafSites=null;plan.segments=null;
 function dispose(){scene.remove(group);bark.geometry.dispose();bark.material.dispose();bark.customDepthMaterial.dispose();if(leaf){leaf.dispose();leaf.material.dispose();leaf.customDepthMaterial.dispose();}}
 function updateBounds(){const b=state.bend.value;bark.geometry.boundingSphere.radius=flexRadius(barkRadius,b.x,b.y);if(leaf)leaf.boundingSphere.radius=flexRadius(leafRadius,b.x,b.y,maxLeafScale,plan.needle);}
 updateBounds();return {plan,group,bark,leaf,state,dispose,updateBounds};
}
/** Multiple deterministic grass blade tufts scattered throughout a real 1 m²
 * cell. Each blade has a persistent rank/anchor, so declining biomass thins
 * individual blades throughout the square rather than shrinking one clump. */
export function grassCellPatch(seed=1){
 const rng=seededRandom(seed),pos=[],uv=[],idx=[],rank=[],anchor=[],colors=[],blades=60;
 for(let b=0;b<blades;b++){
  const cluster=Math.floor(b/5),a=(b%5)*PHI+TAU*rng()*.25,h=.10+.17*rng(),lean=.035+.07*rng(),w=.006+.010*rng(),cx=((cluster%4)+.5)/4-.5+(rng()-.5)*.10,cz=(Math.floor(cluster/4)+.5)/3-.5+(rng()-.5)*.12,dx=Math.cos(a),dz=Math.sin(a),p=pos.length/3,bladeRank=rng(),tone=.72+.28*rng();
  for(let j=0;j<4;j++){const t=j/3,ww=w*(1-t**.8);for(const side of [-1,1]){pos.push(cx+dx*lean*t*t+side*dz*ww,h*t,cz+dz*lean*t*t-side*dx*ww);uv.push((side+1)/2,t);rank.push(bladeRank);anchor.push(cx,0,cz);const c=tone*(.78+.22*t);colors.push(c,c,c);}}
  for(let j=0;j<3;j++){const a=p+2*j;idx.push(a,a+1,a+2,a+1,a+3,a+2);}
 }
 const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));g.setAttribute("grassRank",new THREE.Float32BufferAttribute(rank,1));g.setAttribute("grassAnchor",new THREE.Float32BufferAttribute(anchor,3));g.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));g.setIndex(idx);g.computeVertexNormals();g.userData.blades=blades;return g;
}
function turfShader(material,time,wind){
 material.onBeforeCompile=shader=>{
  shader.uniforms.grassTime=time;shader.uniforms.grassWind=wind;
  shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nattribute float grassRank; attribute vec3 grassAnchor; attribute float turfFill; attribute vec2 turfSlope; attribute vec2 turfWind; uniform float grassTime; uniform vec2 grassWind;");
  shader.vertexShader=shader.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
    float live=smoothstep(grassRank-.07,grassRank+.02,turfFill);
    transformed=grassAnchor+(transformed-grassAnchor)*live;
    transformed.y+=dot(grassAnchor.xz,turfSlope);
    float tip=pow(clamp(uv.y,0.,1.),2.)*live;
    #ifdef USE_INSTANCING
    vec2 anchorXZ=instanceMatrix[3].xz;
    float phase=grassTime*.47+dot(anchorXZ,vec2(.19,.12));
    float gust=.78+.14*sin(phase)+.07*sin(phase*1.7);
    float windSpeed=length(turfWind);
    vec2 direction=turfWind/max(.001,windSpeed);
    vec2 offset=direction*min(.15,windSpeed*windSpeed*.0018)*tip*gust;
    transformed+=inverse(mat3(instanceMatrix))*vec3(offset.x,0.,offset.y);
    #endif
  `);
 };
 material.customProgramCacheKey=()=> "regional-60-blade-turf-v2";return material;
}
function createTurf(scene,t,surfaceAt,time,wind){
 const dummy=new THREE.Object3D(),col=new THREE.Color(),variants=4,tile=24,batches=[],tiles=new Map(),random=seededRandom(92358),coord=i=>[(t.cellGrid[i]%t.width)+.5-t.width/2,Math.floor(t.cellGrid[i]/t.width)+.5-t.height/2];
 for(let i=0;i<t.count;i++)if(t.habitat[i]===0||t.habitat[i]===1||t.habitat[i]===2||t.habitat[i]===3||t.habitat[i]===4){const c=t.cellGrid[i],row=Math.floor(c/t.width),v=i%variants,key=Math.floor((c%t.width)/tile)+","+Math.floor(row/tile)+","+v;const q=tiles.get(key)??{v,entries:[]};const rotation=Math.floor(random()*4)*Math.PI/2;q.entries.push({cell:i,rotation,cs:Math.cos(rotation),sn:Math.sin(rotation),tone:random(),x:(c%t.width)+.5-t.width/2,z:row+.5-t.height/2,ground:null});tiles.set(key,q);}
 const material=turfShader(new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,side:THREE.DoubleSide,roughness:.93}),time,wind),geometries=Array.from({length:variants},(_,v)=>grassCellPatch(71+v*139));
 for(const {v,entries} of tiles.values()){const g=geometries[v].clone(),capacity=Math.max(1,entries.length),density=new THREE.InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(THREE.DynamicDrawUsage),slope=new THREE.InstancedBufferAttribute(new Float32Array(capacity*2),2).setUsage(THREE.DynamicDrawUsage);g.setAttribute("turfFill",density);g.setAttribute("turfSlope",slope);const gust=new THREE.InstancedBufferAttribute(new Float32Array(capacity*2),2).setUsage(THREE.DynamicDrawUsage);g.setAttribute("turfWind",gust);
  const mesh=new THREE.InstancedMesh(g,material,capacity);mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.receiveShadow=true;mesh.boundingSphere=new THREE.Sphere();mesh.count=0;scene.add(mesh);const p=g.attributes.position,a=g.attributes.grassAnchor;let px=0,pz=0,py=0,ax=0,az=0;for(let j=0;j<p.count;j++){const x=Math.abs(a.getX(j)),z=Math.abs(a.getZ(j));px=Math.max(px,Math.abs(p.getX(j)),x);pz=Math.max(pz,Math.abs(p.getZ(j)),z);py=Math.max(py,p.getY(j));ax=Math.max(ax,x);az=Math.max(az,z);}batches.push({mesh,density,slope,gust,entries,bounds:{px,pz,py,ax,az}});
 }
 for(const g of geometries)g.dispose();
 let number=0,bladeEstimate=0,last=null;
 function update(s,terrainChanged=true,terrainCells=null){
  const c=s.grassShoot??s.turf??s.plant;
  if(terrainChanged)for(const batch of batches)for(const e of batch.entries)if(!terrainCells||terrainCells[e.cell])e.ground=null;
  if(last&&!terrainChanged&&sameField(c,last.grassShoot??last.turf??last.plant)&&["water","ice","snowDepth","temp","windX","windZ"].every(k=>sameField(s[k],last[k]))&&s.weather?.windX===last.weather?.windX&&s.weather?.windZ===last.weather?.windZ){last=s;return;}
  last=s;
  number=bladeEstimate=0;
  for(const {mesh,density,slope,gust,entries,bounds} of batches){let n=0,minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;for(const entry of entries){const {cell:i,rotation,tone,x,z,cs,sn}=entry,biomass=finite(c?.[i],0),water=finite(s.water?.[i],0),ice=finite(s.ice?.[i],0),snow=finite(s.snowDepth?.[i],0),T=finite(s.temp?.[i],15);
    if(biomass<=.0007||water+ice>.075||snow>.20)continue;
    // Relative living turf coverage; plant mass is not created for rendering.
    const base=t.habitat[i]===2?.14:t.habitat[i]===1?.60:.35,fill=clamp(Math.sqrt(biomass/base)*(1-clamp(snow/.2)),0,1),height=clamp(.24+.84*Math.sqrt(biomass/base),.24,1.8)*(1-.83*clamp(snow/.18)),dry=clamp((8-T)/16,0,1)*.48+(1-fill)*.5;
    const g=entry.ground??(entry.ground=[surfaceAt(x,z),clamp((surfaceAt(x+.4,z)-surfaceAt(x-.4,z))/.8,-3,3),clamp((surfaceAt(x,z+.4)-surfaceAt(x,z-.4))/.8,-3,3)]),[y,gx,gz]=g;
    dummy.position.set(x,y+.012,z);dummy.rotation.set(0,rotation,0);dummy.scale.set(1,height,1);dummy.updateMatrix();
    mesh.setMatrixAt(n,dummy.matrix);density.setX(n,fill);slope.setXY(n,(cs*gx-sn*gz)/height,(sn*gx+cs*gz)/height);gust.setXY(n,finite(s.windX?.[i],finite(s.weather?.windX,0)),finite(s.windZ?.[i],finite(s.weather?.windZ,0)));col.setHSL(.25-.12*dry+tone*.045,.48-.19*dry,.34+.12*tone);mesh.setColorAt(n,col);n++;bladeEstimate+=Math.round(fill*60);
    // Enclose every vertex after live interpolation, rotated slope
    // and the shader's maximum wind bend in all render passes.
    const dx=Math.abs(cs)*bounds.px+Math.abs(sn)*bounds.pz+.151,dz=Math.abs(sn)*bounds.px+Math.abs(cs)*bounds.pz+.151,
      dh=Math.abs(cs*gx-sn*gz)*bounds.ax+Math.abs(sn*gx+cs*gz)*bounds.az+.001;
    minX=Math.min(minX,x-dx);maxX=Math.max(maxX,x+dx);minZ=Math.min(minZ,z-dz);maxZ=Math.max(maxZ,z+dz);minY=Math.min(minY,y+.012-dh);maxY=Math.max(maxY,y+.012+height*bounds.py+dh);
   }
   mesh.count=n;mesh.visible=n>0;number+=n;density.needsUpdate=true;slope.needsUpdate=true;gust.needsUpdate=true;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
   if(n){mesh.boundingSphere.center.set((minX+maxX)*.5,(minY+maxY)*.5,(minZ+maxZ)*.5);mesh.boundingSphere.radius=Math.hypot(maxX-minX,maxY-minY,maxZ-minZ)*.5;}
  }
 }
 function dispose(){scene.remove(...batches.map(b=>b.mesh));for(const b of batches){b.mesh.dispose();b.mesh.geometry.dispose();}material.dispose();}
 return {update,dispose,stats:()=>({turfCells:number,turfBlades:bladeEstimate,turfTiles:batches.length})};
}

function buildLitter(scene,t,surfaceAt,leafGeo){
 const material=new THREE.MeshStandardMaterial({color:0xffffff,side:THREE.DoubleSide,roughness:.98}),dummy=new THREE.Object3D(),color=new THREE.Color();
 let mesh=null,capacity=0;
 // Visible top layer only: deep litter remains material stock in the ledger.
 const perCell=C=>Math.min(32,Math.round(C/.0011));
 function coord(i){return [(t.cellGrid[i]%t.width)+.5-t.width/2,Math.floor(t.cellGrid[i]/t.width)+.5-t.height/2]}
 function update(s){
  const stock=s.treeLeafLitter;if(!stock){if(mesh)mesh.count=0;return;}
  let n=0;for(let i=0;i<t.count;i++)if((s.water?.[i]??0)<.06)n+=perCell(stock[i]);
  if(!n){if(mesh)mesh.count=0;return;}
  if(n>capacity){if(mesh){scene.remove(mesh);mesh.dispose();}capacity=Math.min(t.count*32,Math.max(n,Math.ceil(n*1.35)));mesh=new THREE.InstancedMesh(leafGeo,material,capacity);mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.receiveShadow=true;mesh.frustumCulled=false;scene.add(mesh);}
  let count=0;for(let i=0;i<t.count;i++){const c=stock[i];if(c<=0||(s.water?.[i]??0)>=.06)continue;const k=perCell(c);if(!k)continue;const [x,z]=coord(i),rnd=seededRandom(i*731+97);
   for(let j=0;j<k;j++){const a=x+(rnd()-.5)*.94,b=z+(rnd()-.5)*.94,d=.068+.06*rnd(),az=rnd()*TAU;
    dummy.position.set(a,surfaceAt(a,b)+.009+.003*(j%3),b);dummy.rotation.set(-Math.PI/2,(rnd()-.5)*.22,az,"YXZ");dummy.scale.set(d*.73,d,d*.17);dummy.updateMatrix();mesh.setMatrixAt(count,dummy.matrix);const wet=clamp((s.rootWater?.[i]??40)/200),tint=rnd();color.setHSL(.06+.05*tint,.49-.19*wet,.21+.15*tint-.04*wet);mesh.setColorAt(count++,color);}
  }
  mesh.count=count;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
 }
 function dispose(){if(mesh){scene.remove(mesh);mesh.dispose();}material.dispose();}
 return {update,dispose,stats:()=>mesh?.count??0};
}
// Subgrid observer of actual cumulative canopy shedding only. Accepted
// solver intervals are admitted once; approximate trajectories relax toward
// measured wind and terminal speed under gravity. This is a visible sample
// of shedding, not an additional leaf or material transfer in the ledger.
function createSheddingVisuals(scene,t,surfaceAt,slots,geo){
 const material=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.94,side:THREE.DoubleSide}),mat=new THREE.Matrix4(),dummy=new THREE.Object3D(),pos=new THREE.Vector3(),col=new THREE.Color(),events=[];
 const carry=new Float64Array(slots.length);let previous=null,lastTime=null,mesh=null,capacity=0;
 function enqueue(s){
  const total=s.treeLeafFallTotal,now=s.time;if(!total||!Number.isFinite(now))return;
  if(lastTime===null){lastTime=now;previous=Float64Array.from(total);return;}
  if(now<=lastTime)return;
  const interval=now-lastTime;
  for(let j=0;j<slots.length;j++){
   const delta=Math.max(0,finite(total[j],0)-finite(previous[j],0)),r=slots[j],model=r.tree;if(!delta||!model?.leaf)continue;
   const C=model.plan.leafArea/species(r.spec).sla,per=Math.max(.00008,C/Math.max(1,model.plan.fullCount)),budget=carry[j]+delta,whole=Math.floor(budget/per),count=Math.min(64,whole);if(whole<=0){carry[j]=budget;continue;}
   // The event is a representative leaf sample during a sufficiently large
   // carbon pulse, bounded by a real funded event count (not repeated).
   carry[j]=budget-whole*per;
   const p=r.spec,rng=seededRandom((p.cell??j)*931+Math.round(now)*17+913),scale=model.group.scale,before=Math.max(1,model.leaf.count);
   for(let m=0;m<count;m++){
    const rank=Math.min(model.plan.sampleCount-1,Math.floor(rng()*before));model.leaf.getMatrixAt(rank,mat);pos.setFromMatrixPosition(mat);const a=p.x+pos.x*scale.x,b=p.z+pos.z*scale.z,y=surfaceAt(p.x,p.z)+pos.y*scale.y;
    events.push({start:lastTime+(m+.25+.5*rng())/count*interval,x:a,y,z:b,s:Math.min(.19,.055+.08*rng())*(p.kind==="conifer"?.85:1),needle:p.kind==="conifer",terminal:.70+.70*rng(),wx:finite(s.windX?.[p.cell],finite(s.weather?.windX,0)),wz:finite(s.windZ?.[p.cell],finite(s.weather?.windZ,0)),phase:rng()*TAU});
   }
  }
  lastTime=now;previous=Float64Array.from(total);
 }
 function render(time){
  let waiting=0;for(let j=events.length-1;j>=0;j--){const e=events[j],age=time-e.start;if(age<0){waiting++;continue;}if(age>45){events.splice(j,1);continue;}const tau=e.terminal/9.81,drop=e.terminal*(age-tau*(1-Math.exp(-age/tau))),drift=age-.30*(1-Math.exp(-age/.30)),x=e.x+e.wx*drift,z=e.z+e.wz*drift,y=e.y-drop;
   if(y<=surfaceAt(x,z)+.018){events.splice(j,1);continue;}e.current=[x,y,z,age];}
  const visible=events.length-waiting;
  if(visible>capacity){if(mesh){scene.remove(mesh);mesh.dispose();}capacity=Math.ceil(visible*1.4);mesh=new THREE.InstancedMesh(geo,material,capacity);mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.frustumCulled=false;mesh.count=0;scene.add(mesh);}
  if(!mesh)return;
  let j=0;for(const e of events){if(time<e.start||!e.current)continue;const [x,y,z,age]=e.current;dummy.position.set(x,y,z);dummy.rotation.set(e.phase+age*4.0,e.phase*.7+age*2.2,e.phase*.5+age*2.9);dummy.scale.set(e.s*(e.needle?.045:.72),e.s,e.s*.3);dummy.updateMatrix();mesh.setMatrixAt(j,dummy.matrix);col.setHSL(e.needle?.13:.09,.60,.32+.09*Math.sin(e.phase));mesh.setColorAt(j++,col);}
  mesh.count=j;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
 }
 function dispose(){if(mesh){scene.remove(mesh);mesh.dispose();}events.length=0;material.dispose();}
 return {enqueue,render,dispose,stats:()=>({airLeaves:mesh?.count??0,pendingLeafFalls:events.length})};
}

// Fallen wood is distinct from standing snag C. The subgrid logs below are
// dimensional representatives of ONLY the actual ground pool. Equivalent dry
// wood volume = 2 kg dry mass / kg C divided by group-specific density. Their
// deterministic orientation is maintained across snapshots (unless supplied
// by a persisted fall azimuth); no extra wood or fixed log mass is invented.
const LOG_TAPER=.70,LOG_FACTOR=Math.PI*(1+LOG_TAPER+LOG_TAPER**2)/3;
function endGrainTexture(size=96){
 const data=new Uint8Array(size*size*4);
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
  const x=(i+.5)/size-.53,z=(j+.5)/size-.48,rad=Math.hypot(x*1.03,z),a=Math.atan2(z,x),rip=.008*Math.sin(a*7)+.004*Math.sin(a*15+3),ring=Math.sin((rad+rip)*TAU*19),noise=fbm(i*.11,j*.11,31),shade=.64+.11*ring+.10*noise,k=(j*size+i)*4;data[k]=shade*255;data[k+1]=shade*226;data[k+2]=shade*170;data[k+3]=255;
 }
 const t=new THREE.DataTexture(data,size,size);t.colorSpace=THREE.SRGBColorSpace;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;
}
function createDownwood(scene,t,surfaceAt,bark){
 const cap=endGrainTexture(),geometry=new THREE.CylinderGeometry(LOG_TAPER,1,1,14,3,false),materials=[new THREE.MeshStandardMaterial({color:0x88715a,map:bark.map,normalMap:bark.normalMap,roughnessMap:bark.roughnessMap,normalScale:new THREE.Vector2(.34,.34),roughness:.98}),new THREE.MeshStandardMaterial({color:0xc5aa80,map:cap,roughness:.95}),new THREE.MeshStandardMaterial({color:0xc5aa80,map:cap,roughness:.95})],dummy=new THREE.Object3D(),color=new THREE.Color();
 let mesh=null,capacity=0,logs=0,carbon=0,volume=0;
 function onIsland(x,z){const ids=t.ids??t.graph?.ids;if(!ids)return true;const c=Math.floor(x+t.width*.5),r=Math.floor(z+t.height*.5);return c>=0&&r>=0&&c<t.width&&r<t.height&&ids[r*t.width+c]>=0;}
 function update(s){
  logs=carbon=volume=0;const stock=s.treeDownwood,poses=[];
  if(stock)for(let j=0;j<t.trees.length;j++){
   const C=finite(stock[j],0);if(!(C>1e-7))continue;
   const p=t.trees[j],density=species(p).density,V=2*C/density,H=Math.max(.18,finite(s.treeDownHeight?.[j],p.height)),R=Math.max(.008,finite(s.treeDownRadius?.[j],p.radius)),maxLength=Math.max(.16,H*.84),maxVolume=LOG_FACTOR*R*R*maxLength,n=Math.max(1,Math.min(12,Math.ceil(V/Math.max(maxVolume,1e-8)))),pieceV=V/n,
   scale=Math.cbrt(pieceV/Math.max(maxVolume,1e-8)),nominalL=maxLength*scale,baseR=R*scale,random=seededRandom((p.cell??j)*191+113),az=finite(s.treeDownAzimuth?.[j],random()*TAU);
   carbon+=C;volume+=V;
   for(let k=0;k<n;k++){
    let angle=az+(k?((k%2?1:-1)*.35*Math.ceil(k/2)):0),x=p.x+(k?Math.cos(angle+Math.PI/2)*baseR*2.2*k:0),z=p.z+(k?Math.sin(angle+Math.PI/2)*baseR*2.2*k:0);
    // Representative stems lie close to their root cell; try other directions
    // only if the intended subgrid placement would extend past the island.
    for(let a=0;a<8;a++){if(onIsland(x,z)&&onIsland(x+Math.cos(angle)*nominalL,z+Math.sin(angle)*nominalL))break;angle+=Math.PI/4;}
    if(!onIsland(x,z)){x=p.x;z=p.z;}
    let horizontal=nominalL,endX=x+Math.cos(angle)*horizontal,endZ=z+Math.sin(angle)*horizontal;
    for(let a=0;a<4;a++){const dy=surfaceAt(endX,endZ)-surfaceAt(x,z),next=Math.sqrt(Math.max(nominalL**2*.04,nominalL**2-dy**2));horizontal=next;endX=x+Math.cos(angle)*horizontal;endZ=z+Math.sin(angle)*horizontal;}
    if(!onIsland(endX,endZ)){endX=x;endZ=z;/* subgrid slope correction below spreads inside valid habitat */}
    if(endX===x&&endZ===z){endX=x+Math.cos(angle)*Math.min(nominalL,.30);endZ=z+Math.sin(angle)*Math.min(nominalL,.30);}
    const y=surfaceAt(x,z),endY=surfaceAt(endX,endZ),groundLength=Math.max(.012,Math.hypot(endX-x,endY-y,endZ-z)),radius=Math.sqrt(pieceV/(LOG_FACTOR*groundLength));
    let yA=y+radius,yB=endY+radius*LOG_TAPER,lift=0;
    for(let q=0;q<=6;q++){const f=q/6,g=surfaceAt(x+(endX-x)*f,z+(endZ-z)*f),r=radius*(1+(LOG_TAPER-1)*f);lift=Math.max(lift,g+r-(yA+(yB-yA)*f));}
    yA+=lift;yB+=lift;
    const A=V3(x,yA,z),B=V3(endX,yB,endZ),D=B.clone().sub(A),L=Math.max(.012,D.length()),finalR=Math.sqrt(pieceV/(LOG_FACTOR*L));
    poses.push({a:A,b:B,r:finalR,tone:.58+.24*random()});
   }
  }
  logs=poses.length;
  if(!logs){if(mesh){mesh.count=0;mesh.visible=false;}return;}
  if(logs>capacity){if(mesh){scene.remove(mesh);mesh.dispose();}capacity=Math.max(logs,Math.ceil(logs*1.3));mesh=new THREE.InstancedMesh(geometry,materials,capacity);mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);}
  for(let j=0;j<logs;j++){const p=poses[j],d=p.b.clone().sub(p.a),L=d.length();dummy.position.copy(p.a).lerp(p.b,.5);dummy.quaternion.setFromUnitVectors(Y,d.normalize());dummy.scale.set(p.r,L,p.r);dummy.updateMatrix();mesh.setMatrixAt(j,dummy.matrix);color.setScalar(p.tone);mesh.setColorAt(j,color);}
  mesh.count=logs;mesh.visible=true;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();
 }
 function V3(x,y,z){return new THREE.Vector3(x,y,z);}
 function dispose(){if(mesh){scene.remove(mesh);mesh.dispose();}geometry.dispose();for(const m of materials)m.dispose();cap.dispose();}
 return {update,dispose,stats:()=>({downwoodLogs:logs,downwoodCarbonKg:carbon,downwoodVolumeM3:volume})};
}

// New 3-D details use one living model per stable tree slot + optional deadwood.
// All large instance matrices are created only at construction or generation /
// growth stage changes. Each displayed frame uploads only local bend uniforms.
export function createDetailedRegionalVegetation({scene,terrain:t,surfaceAt=(x,z)=>0}){
 const time={value:0},wind={value:new THREE.Vector2()},assets={leaves:leafShape(),needles:needleSpray(),bark:textureRepeat(microSurface("bark",256),2,5),leafMap:leafTexture()},slots=t.trees.map((tree,j)=>({spec:tree,tree:null,dead:null,generation:-1,stage:-1})),turf=createTurf(scene,t,surfaceAt,time,wind),litter=buildLitter(scene,t,surfaceAt,assets.leaves),fall=createSheddingVisuals(scene,t,surfaceAt,slots,assets.leaves),downwood=createDownwood(scene,t,surfaceAt,assets.bark);
 let current=null;
 const stage=h=>h<.35?0:h<1.2?1:h<2.5?2:3,bin=(a,reference)=>Math.round(Math.log(a/reference)/Math.log(1.15));
 function syncTrees(s){
  const autumn=s.weather?.calendar?.season==="autumn";
  for(let j=0;j<slots.length;j++){
   const r=slots[j],p=r.spec,alive=(s.treeAlive?.[j]??(p.potential?0:1))>0,generation=s.treeGeneration?.[j]??0,H=Math.max(.02,finite(s.treeVisualHeight?.[j],p.height)),R=Math.max(.001,finite(s.treeVisualRadius?.[j],p.radius)),heightStage=stage(H),baseHeight=p.height>0?p.height:.12,baseRadius=p.radius>0?p.radius:.004,bh=bin(H,baseHeight),br=bin(R,baseRadius),geometryKey=heightStage+":"+bh+":"+br;
   let leaf=clamp(finite(s.treeFoliage?.[j],p.kind==="conifer"?.92:.65),0,1.15);if(!alive)leaf=0;
   if(alive&&(!r.tree||r.generation!==generation||r.geometryKey!==geometryKey)){
    r.tree?.dispose();const h=baseHeight*1.15**bh,rad=baseRadius*1.15**br,partial={...p,height:h,radius:rad,leafCapacity:p.leafCapacity>0&&p.height>0&&p.radius>0?p.leafCapacity*(h/p.height)*(rad/p.radius)**2:undefined};
    r.tree=treeModel(scene,partial,(p.cell??j)+generation*997,assets,time,wind);r.generation=generation;r.stage=heightStage;r.geometryKey=geometryKey;
   }
   if(r.tree){r.tree.group.visible=alive;r.tree.leaf.count=alive?Math.min(r.tree.plan.sampleCount,Math.round(r.tree.plan.fullCount*leaf)):0;
    const col=r.tree.leaf.material.color;col.set(species(p).c);if(autumn&&p.kind!=="conifer")col.lerp(new THREE.Color(p.kind==="riparian"?0xb9a348:0xb48a3e),clamp(1-leaf*.67,.25,.93));const sat=finite(s.rootSaturation?.[p.cell],.5),T=finite(s.temp?.[p.cell],15);col.lerp(new THREE.Color(0xa49655),.35*clamp((.22-sat)/.22)+.15*clamp((T-34)/12));r.tree.state.wind.value.set(finite(s.windX?.[p.cell],finite(s.weather?.windX,0)),finite(s.windZ?.[p.cell],finite(s.weather?.windZ,0)));
    const sy=H/r.tree.plan.height,sx=R/r.tree.plan.radius;r.tree.group.scale.set(sx,sy,sx);r.tree.group.position.set(p.x,surfaceAt(p.x,p.z),p.z);}
   const woody=s.treeDeadwood?.[j]??(alive?0:finite(s.treeWood?.[j],0));
   if(woody>1e-5&&(!r.dead||r.deadGeneration!==generation)){r.dead?.dispose();const dh=Math.max(.10,finite(s.treeDeadHeight?.[j],p.height)),dr=Math.max(.003,finite(s.treeDeadRadius?.[j],p.radius));r.dead=treeModel(scene,{...p,height:dh,radius:dr},(p.cell??j)+Math.max(0,generation-1)*997,assets,time,wind,{dead:true});r.deadGeneration=generation;}
   if(r.dead){r.dead.group.visible=woody>1e-5;r.dead.group.position.set(p.x+(alive?Math.min(R+.12,.38):0),surfaceAt(p.x,p.z),p.z);if(!woody){r.dead.dispose();r.dead=null;}}
  }
 }
 function poseTrees(bx,bz,view,ax=null,az=null,f=1){
  for(let j=0;j<slots.length;j++){const r=slots[j],tree=r.tree;if(!tree?.group.visible)continue;const x=finite(ax?.[j],finite(bx?.[j],0)),z=finite(az?.[j],finite(bz?.[j],0)),sx=Math.max(tree.group.scale.x,1e-4);const nx=(x+(finite(bx?.[j],0)-x)*f)/sx,nz=(z+(finite(bz?.[j],0)-z)*f)/sx,b=tree.state.bend.value;if(b.x!==nx||b.y!==nz){b.set(nx,nz);tree.updateBounds();}}
 }
 function update(s,{terrainChanged=true,terrainCells=null}={}){fall.enqueue(s);current=s;syncTrees(s);turf.update(s,terrainChanged,terrainCells);litter.update(s);downwood.update(s);poseTrees(s.bendX,s.bendZ,s);}
 function setWind(t,wx,wz){time.value=finite(t,0);wind.value.set(finite(wx,0),finite(wz,0));fall.render(time.value);}
 function stats(){let trees=0,snag=0,leaves=0,needleSprays=0,branches=0,projectedArea=0;for(let j=0;j<slots.length;j++){const r=slots[j],q=r.tree;if(q?.group.visible){trees++;branches+=q.plan.branchCount;projectedArea+=q.plan.leafArea*finite(current?.treeFoliage?.[j],1);if(q.plan.needle)needleSprays+=q.leaf.count;else leaves+=q.leaf.count;}if(r.dead?.group.visible)snag++;}return {trees,snag,leaves,needleSprays,needles:needleSprays*60,branches,projectedLeafAreaM2:projectedArea,...turf.stats(),groundLeaves:litter.stats(),...fall.stats(),...downwood.stats()};}
 function dispose(){for(const r of slots){r.tree?.dispose();r.dead?.dispose();}turf.dispose();litter.dispose();fall.dispose();downwood.dispose();assets.leaves.dispose();assets.needles.dispose();assets.leafMap.dispose();for(const t of Object.values(assets.bark))t.dispose();}
 return {update,poseTrees,setWind,stats,dispose};
}
