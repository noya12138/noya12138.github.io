// Procedural visual assets for the island. Pure geometry/material generation;
// no ecosystem state, commands, or Rapier bodies are modified.
import * as THREE from "../vendor/three/three.module.js";
export function seededRandom(seed){let x=seed>>>0;return ()=>{x=(x+0x6D2B79F5)>>>0;let t=x;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),fract=x=>x-Math.floor(x);
function hash(x,y,seed=0){return fract(Math.sin(x*127.1+y*311.7+seed*74.7)*43758.5453);}
function noise(x,y,seed=0){const ix=Math.floor(x),iy=Math.floor(y),a=x-ix,b=y-iy,u=a*a*(3-2*a),v=b*b*(3-2*b);return (hash(ix,iy,seed)*(1-u)+hash(ix+1,iy,seed)*u)*(1-v)+(hash(ix,iy+1,seed)*(1-u)+hash(ix+1,iy+1,seed)*u)*v;}
export function fbm(x,y,seed=0){return noise(x,y,seed)*.58+noise(x*2.07,y*2.07,seed+7)*.27+noise(x*4.19,y*4.19,seed+13)*.10+noise(x*8.11,y*8.11,seed+19)*.05;}
function tex(bytes,w,h,srgb){const t=new THREE.DataTexture(bytes,w,h);if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;t.anisotropy=4;return t;}
// Material relief and subtle albedo variation generated from height fields.
// Repeated textures remain lightweight, with no remote textures or models.
export function microSurface(kind,size=128){
  const n=size*size,h=new Float32Array(n),rgb=new Uint8Array(n*4),normal=new Uint8Array(n*4),rough=new Uint8Array(n*4);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const u=i/size,v=j/size,k=j*size+i,f=fbm(u*12,v*12,41),fine=hash(i,j,91);
    let height=.45+.4*f,light=230+25*(f-.5)+12*(fine-.5),r=210;
    if(kind==="rock"){const strata=.5+.5*Math.sin(v*49+fbm(u*6,v*3,12)*5);height=.35+f*.41+strata*.18;light=212+35*f-22*strata+9*fine;r=228;}
    else if(kind==="bark"){let ridge=Math.abs(Math.sin(u*44+fbm(u*7,v*4,21)*4.4));height=.15+ridge*.6+f*.16;light=190+42*ridge+14*f;r=238;}
    else if(kind==="plaster"){height=.55+.18*f+.08*fine;light=237+16*(f-.5)+6*(fine-.5);r=215;}
    else if(kind==="feather"){const shaft=Math.sin((u+.14*Math.sin(v*6.28))*90),lines=.5+.5*Math.cos(v*60+Math.abs(shaft)*5);height=.46+.16*lines+.12*f;light=239+13*lines+9*(f-.5);r=190;}
    else if(kind==="soil"){height=.24+.46*f+.17*fine;light=215+30*f;r=232;}
    else if(kind==="water"){height=.5+.16*Math.sin(u*6.283*3+v*6.283*2)+.10*Math.sin(v*6.283*5-u*6.283)+.065*Math.sin(u*6.283*8+v*6.283*3);light=255;r=65;}
    h[k]=height;
    for(let c=0;c<3;c++){rgb[k*4+c]=clamp(light,0,255);rough[k*4+c]=r;}rgb[k*4+3]=rough[k*4+3]=255;
  }
  const at=(x,y)=>h[((y+size)%size)*size+(x+size)%size],strength=kind==="water"?2.4:kind==="bark"?2.2:kind==="rock"?1.65:kind==="feather"?.45:.8;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){const a=(at(x-1,y)-at(x+1,y))*strength,b=(at(x,y-1)-at(x,y+1))*strength,l=Math.hypot(a,b,1),k=(y*size+x)*4;normal[k]=(a/l*.5+.5)*255;normal[k+1]=(b/l*.5+.5)*255;normal[k+2]=(1/l*.5+.5)*255;normal[k+3]=255;}
  return {map:tex(rgb,size,size,true),normalMap:tex(normal,size,size,false),roughnessMap:tex(rough,size,size,false)};
}
export function textureRepeat(surface,x,y){for(const t of Object.values(surface))t.repeat.set(x,y);return surface;}
export function rockShape(seed,detail=1){
  const g=new THREE.IcosahedronGeometry(1,detail),p=g.attributes.position;const r=seededRandom(seed),a=r()*12,b=r()*12,c=r()*12;
  for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),k=1+.13*Math.sin(x*4.2+z*3.1+a)+.08*Math.cos(z*7.4-y*3.2+b)+.06*Math.sin(y*10+x*6+c);p.setXYZ(i,x*k+Math.sin(y*3+a)*.055,y*k*.91,z*k);}
  g.computeVertexNormals();return g;
}
// Curved, tapered individual foliage geometry. A raised centre vein prevents
// the leaves from reading as flat rectangles.
export function leafShape(){
  const g=new THREE.BufferGeometry(),pos=[],uv=[],idx=[],rows=7;
  for(let i=0;i<rows;i++){const t=i/(rows-1),width=Math.max(.014,Math.pow(Math.sin(Math.PI*t),.76)*.49)*(i%2?.91:1);for(let j=-1;j<=1;j++){pos.push(j*width,(t-.5),.13*Math.sin(t*Math.PI)*(1-Math.abs(j)*.66)+.19*t*t);uv.push((j+1)/2,t);}}
  for(let i=0;i<rows-1;i++)for(let j=0;j<2;j++){let a=i*3+j,b=a+1,c=a+3,d=c+1;idx.push(a,b,c,b,d,c);}
  g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return g;
}
export function grassTuft(seed=27){
  const r=seededRandom(seed),pos=[],idx=[],uv=[],n=6;
  for(let b=0;b<n;b++){const a=b*2.399+r()*.4,h=.08+r()*.16,lean=.035+r()*.085,base=.009+r()*.012,ox=(r()-.5)*.065,oz=(r()-.5)*.065,dx=Math.cos(a),dz=Math.sin(a),start=pos.length/3;
    for(let j=0;j<4;j++){const t=j/3,w=base*(1-Math.pow(t,.8));for(let side of [-1,1]){pos.push(ox+dx*lean*t*t+side*dz*w,h*t,oz+dz*lean*t*t-side*dx*w);uv.push((side+1)/2,t);}}
    for(let j=0;j<3;j++){let a=start+j*2,b=a+1,c=a+2,d=a+3;idx.push(a,b,c,b,d,c);}
  }
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return g;
}
export function needleSprig(seed=31){
  const r=seededRandom(seed),p=[],uv=[];
  for(let i=0;i<15;i++){const t=i/15,angle=i*2.399,rad=.08+.09*r(),x=Math.cos(angle)*rad,z=Math.sin(angle)*rad,y=t*.35,dx=Math.cos(angle+Math.PI/2)*.016,dz=Math.sin(angle+Math.PI/2)*.016;p.push(dx,y,-dz,-dx,y,dz,x,y+.07,z);uv.push(0,0,1,0,.5,1);}
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(p,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));g.computeVertexNormals();return g;
}
// Smooth sculpted volume: the parameterized shape preserves continuous normals.
export function organicVolume(kind){
  const segments=kind==="feather"?16:kind==="bill"?24:36,rings=kind==="feather"?10:kind==="bill"?14:24;const g=new THREE.SphereGeometry(1,segments,rings),p=g.attributes.position,cols=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);let X=x,Y=y,Z=z;
    if(kind==="duck-body"){const taper=.90+.17*x-.10*x*x;Y=y*(.94+.08*x)+.12*Math.max(0,x)-.08*Math.max(0,-x);Z=z*taper;X=x+.055*Math.sin(y*2.1); }
    else if(kind==="duck-head"){X=x+.055*Math.max(0,x)*y;Y=y*(.95-.09*x);Z=z*(1-.08*Math.max(0,x));}
    else if(kind==="feather"){const taper=.78+.18*x-.17*x*x;Y=y*taper;Z=z*taper;Y+=.14*x*x;X=x;}
    else if(kind==="bill"){Y=y*(.8+.17*Math.max(0,-x));Z=z*(.90-.21*Math.max(0,x));X=x;}
    const ripple=1+.005*Math.sin(x*31+z*17)*Math.cos(y*26+z*19);p.setXYZ(i,X*ripple,Y*ripple,Z*ripple);
    const t=kind==="duck-body"?clamp((y+1)*.5,0,1):.5,l=.89+t*.11;cols.push(l,l,l);
  }
  g.setAttribute("color",new THREE.Float32BufferAttribute(cols,3));g.computeVertexNormals();return g;
}
export function webbedFoot(){
  const g=new THREE.BufferGeometry(),p=[-.06,.02,-.047,-.06,.02,.047,.07,.017,-.10,.20,.01,-.125,.16,.015,-.061,.23,.01,0,.16,.015,.061,.20,.01,.125,.07,.017,.10,.075,.046,0],idx=[0,2,9,2,3,9,3,4,9,4,5,9,5,6,9,6,7,9,7,8,9,8,1,9,1,0,9];g.setAttribute("position",new THREE.Float32BufferAttribute(p,3));g.setIndex(idx);g.computeVertexNormals();return g;
}
export function instanceSet(parent,geometry,material,entries,{shadow=false,receive=true}={}){
  const m=new THREE.InstancedMesh(geometry,material,entries.length),o=new THREE.Object3D(),col=new THREE.Color();
  for(let i=0;i<entries.length;i++){const a=entries[i];o.position.set(...a.p);o.rotation.set(...(a.r||[0,0,0]));o.scale.set(...(a.s||[1,1,1]));o.updateMatrix();m.setMatrixAt(i,o.matrix);if(a.c!==undefined){col.set(a.c);m.setColorAt(i,col);}}
  m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;m.castShadow=shadow;m.receiveShadow=receive;parent.add(m);return m;
}
// Merge individually tapered wooden branches by material. Their geometry and
// UVs survive; draw calls do not grow with branch count.
export function mergeStatic(parent,filter=()=>true){
  const groups=new Map();for(const m of [...parent.children])if(m.isMesh&&!m.isInstancedMesh&&!Array.isArray(m.material)&&filter(m)){let a=groups.get(m.material);if(!a){a=[];groups.set(m.material,a);}a.push(m);}
  for(const [mat,meshes] of groups){if(meshes.length<2)continue;const p=[],n=[],uv=[],normal=new THREE.Matrix3(),v=new THREE.Vector3();
    for(const m of meshes){m.updateMatrix();normal.getNormalMatrix(m.matrix);const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry,p0=g.attributes.position,n0=g.attributes.normal,u0=g.attributes.uv;for(let i=0;i<p0.count;i++){v.fromBufferAttribute(p0,i).applyMatrix4(m.matrix);p.push(v.x,v.y,v.z);if(n0){v.fromBufferAttribute(n0,i).applyMatrix3(normal).normalize();n.push(v.x,v.y,v.z);}else n.push(0,1,0);uv.push(u0?u0.getX(i):0,u0?u0.getY(i):0);}if(g!==m.geometry)g.dispose();parent.remove(m);}
    const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(p,3));g.setAttribute("normal",new THREE.Float32BufferAttribute(n,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));const merged=new THREE.Mesh(g,mat);merged.castShadow=true;merged.receiveShadow=true;parent.add(merged);
  }
}
// World-aligned brick courses: block widths no longer stretch the mortar grid.
export function brickFinish(material,seed=0){
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nvarying vec3 islandBrickPos; varying vec3 islandBrickNormal;");
    shader.vertexShader=shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvec4 detailP=vec4(position,1.0);\n#ifdef USE_INSTANCING\n detailP=instanceMatrix*detailP;\n#endif\n islandBrickPos=detailP.xyz;islandBrickNormal=normal;");
    shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nvarying vec3 islandBrickPos; varying vec3 islandBrickNormal;");
    shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",`#include <map_fragment>
      if(abs(islandBrickNormal.y)<0.5){
       vec2 m=vec2(abs(islandBrickNormal.x)>abs(islandBrickNormal.z)?islandBrickPos.z:islandBrickPos.x,islandBrickPos.y);
       float row=floor(m.y/0.092);
       vec2 grid=vec2(m.x/0.225+mod(row,2.0)*0.5,m.y/0.092);
       vec2 f=fract(grid);vec2 edge=min(f,1.0-f);
       float mortar=1.0-smoothstep(0.015,0.041,min(edge.x,edge.y));
       float variation=fract(sin(dot(floor(grid),vec2(12.9898,78.233))+float(${seed})) * 43758.5453);
       float stain=0.5+0.5*sin(m.x*19.0+sin(m.y*6.0)*1.8)*sin(m.y*13.0+m.x*3.0);
       float weather=0.91+variation*0.15-0.045*stain;
       float lower=0.90+0.10*smoothstep(0.08,0.52,m.y);
       diffuseColor.rgb*=mix(weather*lower,0.74,mortar*0.80);
      }`);
  };
  material.customProgramCacheKey=()=> "island-brick-v2-"+seed;return material;
}
export function grassWind(material){
  const time={value:0},wind={value:0};material.onBeforeCompile=shader=>{
    shader.uniforms.islandTime=time;shader.uniforms.islandWind=wind;
    shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nuniform float islandTime; uniform float islandWind;");
    shader.vertexShader=shader.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
       float phase=0.;
       #ifdef USE_INSTANCING
         phase=instanceMatrix[3].x*1.8+instanceMatrix[3].z*1.2;
       #endif
       transformed.x+=sin(islandTime*2.8+phase)*islandWind*transformed.y*transformed.y*2.6;`);
  };material.customProgramCacheKey=()=> "island-grass-wind-v1";return {time,wind};
}

// Independent tip flexing, fixed spatial phases, and a stationary petiole.
// Shared injection for the visible and shadow passes keeps their geometry aligned.
export function leafFlutter(material,depthMaterial,needle=false){
 const time={value:0},wind={value:0},direction={value:new THREE.Vector3()},fill={value:1},size={value:1},total={value:1};
 function install(mat){
  mat.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,{islandLeafTime:time,islandLeafWind:wind,islandLeafDirection:direction,islandLeafFill:fill,islandLeafSize:size,islandLeafTotal:total});
   const common=[
    "#include <common>",
    "uniform float islandLeafTime; uniform float islandLeafWind; uniform vec3 islandLeafDirection; uniform float islandLeafFill; uniform float islandLeafSize; uniform float islandLeafTotal;",
    "vec2 islandLeafFlex(){",
    "  float phase=0.;vec3 localFlow=islandLeafDirection;",
    "  #ifdef USE_INSTANCING",
    "   phase=dot(instanceMatrix[3].xyz,vec3(13.7,8.1,11.3));",
    "   localFlow=vec3(dot(islandLeafDirection,normalize(instanceMatrix[0].xyz)),dot(islandLeafDirection,normalize(instanceMatrix[1].xyz)),dot(islandLeafDirection,normalize(instanceMatrix[2].xyz)));",
    "  #endif",
    "  vec2 flow=localFlow.xz; float load=islandLeafWind*islandLeafWind;",
    "  float flutter=0.20*sin(islandLeafTime*5.1+phase)+0.09*sin(islandLeafTime*9.3+phase*1.7);",
    "  return "+(needle?"0.105":"0.30")+"*load*(flow*(0.72+flutter)+vec2(-flow.y,flow.x)*0.16*sin(islandLeafTime*6.7+phase*1.3));",
    "}"
   ].join("\n");
   shader.vertexShader=shader.vertexShader.replace("#include <common>",common);
   if(!needle)shader.vertexShader=shader.vertexShader.replace("#include <beginnormal_vertex>","#include <beginnormal_vertex>\nvec2 leafD=2.*clamp(uv.y,0.,1.)*islandLeafFlex();objectNormal.y-=dot(leafD,objectNormal.xz);objectNormal=normalize(objectNormal);");
   const begin=[
    "#include <begin_vertex>",
    "float rank=0.;",
    "#ifdef USE_INSTANCING",
    " rank=(float(gl_InstanceID)+0.5)/islandLeafTotal*0.96;",
    "#endif",
    "float petiole=pow(clamp(uv.y,0.,1.),2.);",
    "float grow=smoothstep(rank,rank+0.04,islandLeafFill)*islandLeafSize;",
    "vec3 anchor=vec3(0.,"+(needle?"0.0":"-0.5")+",0.);",
    "transformed.xz+=petiole*islandLeafFlex();",
    "transformed=anchor+(transformed-anchor)*grow;"
   ].join("\n");
   shader.vertexShader=shader.vertexShader.replace("#include <begin_vertex>",begin);
  };mat.customProgramCacheKey=()=> "island-leaf-directional-wind-v3-"+Number(needle);
 }
 install(material);if(depthMaterial)install(depthMaterial);
 return {time,wind,direction,fill,size,total};
}
