import * as THREE from "../vendor/three/three.module.js";
import {organicVolume} from "./island-detail.js?v=0.1.10.2";

// Render-only morphology. Neither mesh deformation nor wind animation changes
// the animal's size, collision geometry, route or biological state.
const X=new THREE.Vector3(1,0,0);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const fract=x=>x-Math.floor(x);
const hash=x=>fract(Math.sin(x*91.713+11.17)*43758.5453);

function featherGeometry(){
  const g=new THREE.SphereGeometry(1,18,12),p=g.attributes.position,colors=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const taper=.77+.19*x-.13*x*x;
    p.setXYZ(i,x,y*taper+.10*x*x,z*taper);
    const c=.94+.055*(y+1)*.5-.035*Math.max(0,-x);
    colors.push(c,c,c);
  }
  g.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  return g;
}
// The body is a single sculpted fusiform mass: full chest, narrowed rump,
// gently rounded belly. The crown has broad cheeks and a short forehead.
// Regional colors are continuous across each hull, not separate round patches.
function duckHull(kind){
  const g=new THREE.SphereGeometry(1,64,40),p=g.attributes.position,c=[];g.name="Duckling "+kind+" hull";
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    let px=x,py=y,pz=z,red=1,green=1,blue=1;
    if(kind==="body"){
      px=x+.035*y;py=y*(.94+.10*x)+.18*Math.max(0,x)-.10*Math.max(0,-x);
      pz=z*(.84+.22*x-.04*x*x);
      const mantle=clamp((y+.10)*1.35,0,1),rump=clamp(-x,0,1);
      red=1-.09*mantle;green=1-.23*mantle-.055*rump;blue=1-.40*mantle-.10*rump;
    }else{
      px=x+.045*Math.max(0,x)*y;py=y*(.98-.08*x);
      pz=z*(.94-.10*x-.15*Math.max(0,y));
      const crown=clamp((y+.04)*1.5,0,1),back=clamp(-x,0,1);
      red=1-.06*crown;green=1-.17*crown-.07*back;blue=1-.30*crown-.07*back;
    }
    const noise=1+.007*Math.sin(x*57+y*17+z*31)*Math.cos(y*41-z*23);
    p.setXYZ(i,px*noise,py*noise,pz*noise);c.push(red,green,blue);
  }
  g.setAttribute("color",new THREE.Float32BufferAttribute(c,3));g.computeVertexNormals();return g;
}
// Flattened spatulate bill. Profile sections have a softly rounded broad tip,
// distinct arched upper mandible, curved seam and flatter lower mandible.
function mandibleGeometry(upper){
  const sections=[
    [.145,.039,.074],[.192,.068,.105],[.251,.105,.131],
    [.320,.121,.136],[.391,.126,.112],[.445,.105,.072],[.483,.052,.026],[.491,.002,.004]
  ];
  const count=32,pos=[],col=[],idx=[];
  for(let k=0;k<sections.length;k++){
    const [x,width,height]=sections[k],seam=.009-.019*Math.sin(k/(sections.length-1)*Math.PI);
    for(let j=0;j<=count;j++){
      const a=j/count*Math.PI,top=Math.sin(a),z=Math.cos(a)*width;
      const y=seam+(upper?height*.58:-height*.25)*Math.pow(Math.max(0,top),.88);
      pos.push(x,y,z);
      const t=top*(upper?1:.45),end=k/(sections.length-1);
      col.push(.94+.05*t, .78+.18*t+.035*end, .68+.15*t+.08*end);
    }
  }
  for(let k=0;k<sections.length-1;k++)for(let j=0;j<count;j++){
    const a=k*(count+1)+j,b=a+count+1;
    if(upper)idx.push(a,b,a+1,b,b+1,a+1);else idx.push(a,a+1,b,b,a+1,b+1);
  }
  const g=new THREE.BufferGeometry();g.name=upper?"Upper mandible":"Lower mandible";g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setAttribute("color",new THREE.Float32BufferAttribute(col,3));g.setIndex(idx);g.computeVertexNormals();return g;
}
function addModelMesh(parent,geometry,mat){
  const mesh=new THREE.Mesh(geometry,mat);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
function billSeam(parent,mat){
  const sections=[[.180,.057],[.251,.105],[.320,.121],[.391,.126],[.445,.105],[.483,.052],[.491,.002]];
  for(const side of [-1,1]){
    const curves=sections.map(([x,z],i)=>new THREE.Vector3(x,.009-.019*Math.sin((i+1)/7*Math.PI),z*side));
    const curve=new THREE.CatmullRomCurve3(curves);
    addModelMesh(parent,new THREE.TubeGeometry(curve,28,.0026,6,false),mat);
  }
}
// A real webbed membrane bridges the three digits, with rounded indents
// and shallow dorsal volume instead of disconnected cylindrical toes.
function footMembrane(){
  const shape=new THREE.Shape();
  shape.moveTo(-.047,-.036);shape.bezierCurveTo(-.025,-.065,.035,-.084,.090,-.102);
  shape.quadraticCurveTo(.178,-.132,.200,-.107);
  shape.quadraticCurveTo(.184,-.079,.172,-.061);
  shape.quadraticCurveTo(.223,-.029,.236,0);
  shape.quadraticCurveTo(.223,.029,.172,.061);
  shape.quadraticCurveTo(.184,.079,.200,.107);
  shape.quadraticCurveTo(.178,.132,.090,.102);
  shape.bezierCurveTo(.035,.084,-.025,.065,-.047,.036);shape.closePath();
  const g=new THREE.ExtrudeGeometry(shape,{depth:.011,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.004,bevelThickness:.003,curveSegments:12});
  g.name="Webbed foot membrane";g.rotateX(Math.PI/2);g.translate(0,.025,0);g.computeVertexNormals();return g;
}function lineBetween(parent,mat,a,b,r,segments=8){
  const d=new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
  const m=new THREE.Mesh(new THREE.CylinderGeometry(r*.75,r,d.length(),segments),mat);
  m.position.copy(new THREE.Vector3(...a).addScaledVector(d,.5));m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());
  parent.add(m);return m;
}
// A dense fine down layer follows the real sculpted surface normal. Down is
// short and swept backwards, not a second layer of overlapping round balls.
function addDown(parent,host,mat,geometry,count,seed,filter){
  const position=host.geometry.attributes.position,normal=host.geometry.attributes.normal;
  const candidates=[];
  for(let i=0;i<position.count;i++){
    const p=new THREE.Vector3().fromBufferAttribute(position,i),n=new THREE.Vector3().fromBufferAttribute(normal,i);
    if(i%2===0&&Math.abs(p.y)<.98&&filter(p))candidates.push([p,n]);
  }
  if(!candidates.length)return null;
  const samples=Math.min(count,candidates.length);
  const layer=new THREE.InstancedMesh(geometry,mat,samples),o=new THREE.Object3D(),c=new THREE.Color(),r=new THREE.Vector3(),d=new THREE.Vector3();
  for(let i=0;i<samples;i++){
    const [p,n]=candidates[Math.floor((i+.31)*candidates.length/samples)];
    const h=hash(seed+i),w=hash(seed+i*3.13);
    const nn=n.clone().divide(host.scale).applyQuaternion(host.quaternion).normalize();
    r.copy(X).negate().addScaledVector(nn,nn.x);if(r.lengthSq()<.03)r.set(0,-1,0).addScaledVector(nn,nn.y);
    d.copy(r.normalize()).addScaledVector(nn,.36+.21*h).normalize();
    o.position.copy(p).multiply(host.scale).applyQuaternion(host.quaternion).add(host.position).addScaledVector(nn,-.0025);
    o.quaternion.setFromUnitVectors(X,d);
    o.scale.set(.022+.016*h,.006+.005*w,.009+.005*h);
    o.updateMatrix();layer.setMatrixAt(i,o.matrix);
    c.setRGB(.91+.09*w,.90+.10*w,.85+.15*w);layer.setColorAt(i,c);
  }
  layer.instanceMatrix.needsUpdate=true;layer.instanceColor.needsUpdate=true;
  layer.receiveShadow=true;layer.castShadow=false;parent.add(layer);return layer;
}

export function createDetailedDuck({duck,material,ellipsoid,downMicro}){
  const sphere=new THREE.SphereGeometry(1,32,20),feather=featherGeometry(),bodyGeo=duckHull("body"),headGeo=duckHull("head"),billGeo=organicVolume("bill");
  const micro={map:downMicro?.map??null,normalMap:downMicro?.normalMap??null,normalScale:new THREE.Vector2(.28,.28),vertexColors:true};
  const plumage=material(0xf4d36a,{...micro,roughness:.76}),wingMat=material(0xdda43a,{...micro,roughness:.75}),wingTips=material(0xf4c451,{...micro,roughness:.78});
  const amber=material(0xe99a45,{roughness:.70,vertexColors:true,side:THREE.DoubleSide}),billskin=material(0xf3a950,{roughness:.69,vertexColors:true,side:THREE.DoubleSide}),billEdge=material(0xa96838,{roughness:.63}),toeMat=material(0xe7a253,{roughness:.68}),dark=material(0x22241d,{roughness:.22}),rimEye=material(0xc49b47,{roughness:.68}),glint=material(0xfffae5,{roughness:.28});
  const duckBody=new THREE.Group();duck.add(duckBody);
  const body=ellipsoid(duckBody,plumage,-.035,.370,0,.466,.302,.300,bodyGeo);
  ellipsoid(duckBody,plumage,.231,.490,0,.198,.251,.218,headGeo);
  addDown(duckBody,body,plumage,feather,540,47,p=>p.y>-.60);

  const tail=new THREE.Group();tail.position.set(-.40,.48,0);duckBody.add(tail);
  const tailSoft=new THREE.Group();tail.add(tailSoft);
  for(let j=0;j<7;j++){
    const z=(j-3)*.031,len=.144-.012*Math.abs(j-3),f=ellipsoid(tailSoft,j%2?wingMat:wingTips,-.052,.074-Math.abs(z)*.21,z,len,.044,.033,feather);
    f.rotation.z=-.48;f.rotation.y=z*2;
  }
  // Coverts are layered over longer flight feathers; the folded wing meets
  // the body continuously and flight feather ends aim toward the tail.
  const softWings=[];
  const wings=[-1,1].map(side=>{
    const w=new THREE.Group();w.position.set(-.105,.405,side*.245);duckBody.add(w);
    const base=ellipsoid(w,wingMat,-.016,.012,side*.028,.279,.152,.098,feather);base.rotation.z=.13;
    const soft=new THREE.Group();w.add(soft);softWings.push(soft);
    for(let row=0;row<3;row++)for(let j=0;j<7-row;j++){
      const x=-.213+j*.055+row*.016,y=-.094+row*.050,z=side*(.085+row*.015),f=ellipsoid(row===0?soft:w,row===0?wingTips:row===1?wingMat:plumage,x,y,z,.105-row*.017,.029+row*.008,.030+row*.003,feather);
      f.rotation.z=.13+row*.12+.02*Math.sin(j);f.rotation.y=side*.10;
    }
    addDown(w,base,wingMat,feather,65,88+side,p=>p.z*side>.35&&p.y>.18);
    return w;
  });
  const head=new THREE.Group();head.position.set(.23,.635,0);duckBody.add(head);
  ellipsoid(head,plumage,-.024,.015,0,.204,.220,.185,headGeo);
  const skull=ellipsoid(head,plumage,.032,.127,0,.256,.239,.234,headGeo);
  addDown(head,skull,plumage,feather,300,133,p=>p.x<.58&&p.y>-.35);
  // A broad, spatulate duckling bill, with overlapping lower mandible,
  // rounded tip, dark seam and bilateral nostrils rather than a sharp cone.
  addModelMesh(head,mandibleGeometry(true),billskin);addModelMesh(head,mandibleGeometry(false),amber);billSeam(head,billEdge);
  const eyes=[];
  for(const side of [-1,1]){
    ellipsoid(head,rimEye,.116,.167,.207*side,.055,.061,.026,sphere);
    const eye=ellipsoid(head,dark,.120,.169,.222*side,.050,.064,.027,sphere);eyes.push(eye);
    ellipsoid(eye,glint,.285,.315,.79*side,.22,.20,.19,sphere);
    const nostril=ellipsoid(head,billEdge,.271,.057,.067*side,.022,.009,.012,sphere);nostril.rotation.x=side*.30;
    ellipsoid(head,dark,.271,.061,.067*side,.014,.006,.006,sphere);
  }
  const feet=[-1,1].map(side=>{
    const g=new THREE.Group();g.position.set(-.035,0,side*.165);duck.add(g);
    ellipsoid(g,amber,0,.11,0,.040,.106,.045,billGeo);
    const web=new THREE.Mesh(footMembrane(),toeMat);web.castShadow=true;web.receiveShadow=true;g.add(web);
    for(let j=-1;j<=1;j++){
      const z=j*.073,a=[.025,.033,j*.025],mid=[.108,.032,z*.69],b=[.203-(Math.abs(j)*.025),.023,z];
      lineBetween(g,toeMat,a,mid,.015);lineBetween(g,toeMat,mid,b,.012);
      ellipsoid(g,amber,b[0],b[1],b[2],.018,.013,.015,sphere);
      for(let k=0;k<3;k++){
        const f=(k+1)/4;ellipsoid(g,toeMat,a[0]+(mid[0]-a[0])*f,.044,a[2]+(mid[2]-a[2])*f,.014,.004,.016,sphere);
      }
    }
    return g;
  });
  const downMats=[plumage,wingMat,wingTips];const wingBase=new THREE.Color(0xdda43a),tipBase=new THREE.Color(0xf4c451),wetColor=new THREE.Color(0xad9057);
  function poseDetail({time=0,windX=0,windZ=0,yaw=0,wet=0,dead=false,reduced=false}={}){
    // Inertia-like low amplitude feather response to local wind. It is
    // intentionally bounded: feathers flex, the duck's skeleton does not tilt.
    const strength=clamp(Math.hypot(windX,windZ)/5.8,0,1);
    const front=windX*Math.cos(yaw)+windZ*Math.sin(yaw),cross=-windX*Math.sin(yaw)+windZ*Math.cos(yaw);
    const amp=(dead||reduced)?0:strength*(1-.58*clamp(wet,0,1));
    const gust=.72+.18*Math.sin(time*2.1)+.10*Math.sin(time*4.3+.6);
    tailSoft.rotation.z=amp*gust*.045*Math.tanh(front/3);
    tailSoft.rotation.y=amp*gust*.075*Math.tanh(cross/3);
    softWings.forEach((w,i)=>{const side=i?1:-1;w.rotation.x=amp*gust*(.021*side+.038*Math.tanh(cross/3));});
    const wetAmount=clamp(wet,0,1);
    for(const m of downMats)m.roughness=.76-.18*wetAmount;
    wingMat.color.copy(wingBase).lerp(wetColor,dead?.56:.22*wetAmount);
    wingTips.color.copy(tipBase).lerp(wetColor,dead?.61:.24*wetAmount);

  }
  return {duckBody,head,tail,wings,feet,eyes,plumage,wingMat,poseDetail,tailSoft,softWings};
}
