// Procedural SI mesh/material detail for the single regional renderer.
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
export function brickFinish(material,seed=0){
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nvarying vec3 islandBrickPos; varying vec3 islandBrickNormal;");
    shader.vertexShader=shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvec4 detailP=vec4(position,1.0);\n#ifdef USE_INSTANCING\n detailP=instanceMatrix*detailP;\n#endif\n islandBrickPos=(modelMatrix*detailP).xyz;islandBrickNormal=normal;");
    shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nvarying vec3 islandBrickPos; varying vec3 islandBrickNormal;");
    shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",`#include <map_fragment>
      if(abs(islandBrickNormal.y)<0.5){
       vec2 m=vec2(abs(islandBrickNormal.x)>abs(islandBrickNormal.z)?islandBrickPos.z:islandBrickPos.x,islandBrickPos.y);
       float row=floor(m.y/0.092);
       vec2 grid=vec2(m.x/0.225+mod(row,2.0)*0.5,m.y/0.092);
       vec2 f=fract(grid);vec2 edge=min(f,1.0-f);
       float mortar=1.0-smoothstep(0.012,0.040,min(edge.x,edge.y));
       float variation=fract(sin(dot(floor(grid),vec2(12.9898,78.233))+float(${seed})) * 43758.5453);
       diffuseColor.rgb*=mix(0.91+variation*0.12,0.77,mortar*0.75);
      }`);
  };
  material.customProgramCacheKey=()=> "island-brick-v1-"+seed;return material;
}
// Observer-only subgrid leaf/grass flex. Actual tree-beam motion is separate.
export function windFlex(material,scale=1){
 const clock={value:0},wind={value:new THREE.Vector2()};
 material.onBeforeCompile=shader=>{
  shader.uniforms.regionTime=clock;shader.uniforms.regionWind=wind;
  shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nuniform float regionTime; uniform vec2 regionWind;");
  shader.vertexShader=shader.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
   vec2 anchor=vec2(0.0);
   #ifdef USE_INSTANCING
   anchor=instanceMatrix[3].xz;
   #endif
   float t=regionTime*.37+dot(anchor,vec2(.043,.081));
   float gust=sin(t)+.43*sin(t*1.618+anchor.x*.091)+.21*sin(t*2.414+anchor.y*.17);
   float tip=pow(clamp(uv.y,0.0,1.0),2.0);
   float speed=length(regionWind);
   transformed.xz+=normalize(regionWind+vec2(.00001))*min(.12,speed*speed*.0009)*float(${scale.toFixed(3)})*tip*(.7+.22*gust);
  `);
 };
 material.customProgramCacheKey=()=>"regional-tip-flex-"+scale;return {clock,wind};
}

// Small wildlife geometry is a representative of the actual cohort, never a
// giant individual or an extra biological stock. Shape-specific silhouettes.
function combined(parts){
 const p=[],n=[];for(const q of parts){let g=q[0].clone();g.scale(...q[1]);if(q[3])g.rotateZ(q[3]);g.translate(...q[2]);if(g.index)g=g.toNonIndexed();p.push(...g.attributes.position.array);n.push(...g.attributes.normal.array);g.dispose();}
 const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(p,3));g.setAttribute("normal",new THREE.Float32BufferAttribute(n,3));return g;
}
// Detailed, botanically distinct representatives of existing plant cohorts.
// Their geometry is in normalised plant-height units (renderer applies SI
// dimensions). Colours describe tissue, not additional species or mass.
export function detailedWildPlant(id){
 const rng=seededRandom([...id].reduce((s,c)=>s*31+c.charCodeAt(0),167)),parts=[],leaf=leafShape(),stem=new THREE.CylinderGeometry(.72,1,1,6),petal=new THREE.SphereGeometry(1,9,6),seed=new THREE.CylinderGeometry(.8,1,1,8);
 const green=new THREE.Color(id==="moss"?0x718a37:0x4c803e),pale=new THREE.Color(0x8ba65a),brown=new THREE.Color(0x806247),white=new THREE.Color(0xf1db9a),yellow=new THREE.Color(0xd7a62b),obj=new THREE.Object3D(),Y=new THREE.Vector3(0,1,0),V=(x,y,z)=>new THREE.Vector3(x,y,z),TAU=Math.PI*2;
 const norm=(a,b)=>a.clone().sub(b).normalize(),rad=(a,r,y)=>V(Math.cos(a)*r,y,Math.sin(a)*r);
 function piece(g,p,s,dir,c,roll=0){
  obj.position.copy(p);obj.scale.set(...s);if(dir)obj.quaternion.setFromUnitVectors(Y,dir.clone().normalize());else obj.quaternion.identity();if(roll)obj.rotateY(roll);obj.updateMatrix();parts.push({g,m:obj.matrix.clone(),c:c.clone()});
 }
 function tube(a,b,r,c=brown){const d=b.clone().sub(a),len=d.length();if(len>.0001)piece(stem,a.clone().lerp(b,.5),[r,len,r],d,c);}
 function blade(a,b,w,c=green,roll=0){const d=b.clone().sub(a),l=d.length();if(l>.0001)piece(leaf,a.clone().lerp(b,.5),[w,l,w*.75],d,c,roll);}
 if(id==="moss"){
  // Many upright bryophyte shoots with tiny overlapping lanceolate leaves,
  // not the previous low-poly rock standing in for moss.
  for(let j=0;j<48;j++){const a=j*2.399963,r=.62*Math.sqrt(rng()),base=rad(a,r,.01),H=.27+.48*rng(),top=base.clone().add(V((rng()-.5)*.05,H,(rng()-.5)*.05));tube(base,top,.010,pale);
   for(let k=0;k<6;k++){const b=base.clone().lerp(top,(k+.4)/6),phi=k*2.399963+a,d=.095+.055*rng(),e=b.clone().add(rad(phi,d,.12+.05*rng()));blade(b,e,.048,green.clone().lerp(pale,.3*rng()),phi);}
  }
 }else if(id==="fern"){
  for(let j=0;j<8;j++){const a=j*2.399963,r=.54+.20*rng(),h=.67+.28*rng(),p=t=>rad(a,r*t,h*Math.sin(Math.PI*t*.67));let last=p(0);
   for(let k=1;k<=13;k++){const t=k/13,next=p(t);tube(last,next,.016*(1-t*.5),pale);if(k>2&&k<13){for(let side of [-1,1]){const a2=a+side*1.1,length=(.23-.10*t)*Math.sin(Math.PI*t),end=next.clone().add(rad(a2,length,.025));blade(next,end,length*.33,green.clone().lerp(pale,.18*t),a2);}}last=next;}
  }
 }else if(id==="macrophyte"){
  for(let j=0;j<6;j++){const a=j*2.399963,base=rad(a,.12,.02),top=base.clone().add(rad(a,.24,.95));tube(base,top,.016,pale);
   for(let k=1;k<8;k++){const q=base.clone().lerp(top,k/8),theta=a+(k%2?1:-1)*(1.1+.3*rng()),e=q.clone().add(rad(theta,.16+.1*rng(),.08));blade(q,e,.095,green,theta);}
  }
 }else if(id==="shrub"){
  for(let j=0;j<8;j++){const a=j*2.399963,b=rad(a,.16,.08),end=rad(a,.42+.1*rng(),.66+.2*rng());tube(V(0,.03,0),b,.043);tube(b,end,.025);
   for(let k=0;k<5;k++){const q=b.clone().lerp(end,.18+.19*k),theta=a+(rng()-.5)*2.2,e=q.clone().add(rad(theta,.16,.13));tube(q,e,.010);
     for(let m=0;m<5;m++){const x=q.clone().lerp(e,(m+.4)/5),angle=theta+(m%2?1:-1)*.87,b2=x.clone().add(rad(angle,.11+.07*rng(),.035));blade(x,b2,.073,green.clone().lerp(pale,.3*rng()),angle);}
   }
  }
 }else if(["meadowGrass","dryGrass","sedge"].includes(id)){
  const dry=id==="dryGrass",sedge=id==="sedge";
  for(let j=0;j<32;j++){const a=j*2.399963,r=.08+.31*rng(),b=rad(a,r*.45,.025),e=b.clone().add(rad(a,r,.45+.54*rng())),m=b.clone().lerp(e,.58);m.y+=.09;const w=sedge?.040:.026,c=green.clone().lerp(pale,(dry?.7:.28)*rng());blade(b,m,w,c,a);blade(m,e,w*.58,c,a);}
  if(dry||sedge)for(let j=0;j<6;j++){const a=j*2.399963,b=rad(a,.09,.03),tip=rad(a,.20,.88+.08*rng());tube(b,tip,.012,pale);for(let k=0;k<5;k++){const q=tip.clone().add(rad(a+k,.025,k*.025));piece(seed,q,[.025,.09,.024],Y,brown);}}
 }else{
  const reed=id==="reed",flower=id==="forbFlower"||id==="forb";for(let j=0;j<(reed?5:4);j++){const a=j*2.399963,b=rad(a,.16,.02),tip=rad(a,.12,.78+.13*rng());tube(b,tip,reed?.024:.018,green);
   for(let k=0;k<7;k++){const q=b.clone().lerp(tip,(k+.30)/8),theta=a+(k%2?1:-1)*1.1,e=q.clone().add(rad(theta,reed?.29:.18,.12));blade(q,e,reed?.045:.085,green.clone().lerp(pale,.3*rng()),theta);}
   if(reed){piece(seed,tip.clone().add(V(0,.13,0)),[.061,.30,.060],Y,brown);for(let m=0;m<24;m++){const a=m*2.399963,p=tip.clone().add(rad(a,.06,.06+.008*m));piece(petal,p,[.020,.038,.020],Y,brown);}}
   else if(flower){const disk=tip.clone().add(V(0,.018,0));piece(petal,disk,[.065,.025,.065],Y,yellow);for(let m=0;m<9;m++){const az=m*TAU/9+.2,a=disk.clone().add(rad(az,.09,.016)),d=rad(az,1,.22);piece(petal,a,[.037,.074,.023],d,white,az);}}
  }
 }
 const p=[],n=[],colors=[],normalMatrix=new THREE.Matrix3(),P=V(0,0,0),N=V(0,0,0);
 for(const {g,m,c} of parts){normalMatrix.getNormalMatrix(m);const index=g.index?.array,positions=g.attributes.position,normals=g.attributes.normal,count=index?.length??positions.count;
  for(let k=0;k<count;k++){const i=index?index[k]:k;P.fromBufferAttribute(positions,i).applyMatrix4(m);N.fromBufferAttribute(normals,i).applyMatrix3(normalMatrix).normalize();p.push(P.x,P.y,P.z);n.push(N.x,N.y,N.z);colors.push(c.r,c.g,c.b);}
 }
 for(const g of [leaf,stem,petal,seed])g.dispose();const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(p,3));g.setAttribute("normal",new THREE.Float32BufferAttribute(n,3));g.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));g.computeBoundingSphere();return g;
}

export function wildlifeGeometry(id,role){
 const ball=new THREE.SphereGeometry(1,9,6),cone=new THREE.ConeGeometry(1,1,5),stem=new THREE.CylinderGeometry(1,1,1,5),parts=[];
 const b=(size,pos,angle=0)=>parts.push([ball,size,pos,angle]),c=(size,pos,angle=0)=>parts.push([cone,size,pos,angle]);
 if(role==="plant"){ball.dispose();cone.dispose();stem.dispose();return detailedWildPlant(id);}
 if(id==="minnow"||id==="tadpole"){b([.46,.23,.78],[0,0,0]);c([.30,.65,.30],[0,0,-.85],Math.PI/2);return combined(parts);}
 if(id==="frog"){b([.52,.4,.66],[0,0,0]);for(const x of [-.29,.29]){b([.16,.17,.16],[x,.28,.37]);b([.23,.19,.38],[x,-.1,-.20]);}return combined(parts);}
 if(["vole","mouse","shrew"].includes(id)){b([.4,.42,.72],[0,0,0]);b([.29,.30,.37],[0,.09,.56]);for(const x of [-.21,.21])b([.14,.17,.08],[x,.34,.59]);b([.04,.04,.47],[0,-.12,-.82]);return combined(parts);}
 if(id==="songbird"){b([.37,.51,.62],[0,0,0]);b([.28,.32,.28],[0,.43,.25]);for(const x of [-.34,.34])b([.14,.24,.57],[x,.02,-.05]);c([.14,.4,.14],[0,.40,.61],Math.PI/2);return combined(parts);}
 if(id==="snail"){b([.48,.55,.52],[0,.13,0]);b([.31,.12,.65],[0,-.30,.15]);return combined(parts);}
 b([.33,.31,.68],[0,0,0]);for(const x of [-.30,.30])b([.42,.05,.39],[x,.10,0]);for(let j=0;j<3;j++)for(const side of [-1,1])b([.24,.055,.068],[side*.42,-.15,(j-1)*.23]);return combined(parts);
}
