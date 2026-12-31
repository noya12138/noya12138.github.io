// Natural duck ground nest: dry grass, rushes, leaf litter and a thin down
// lining. Soft nest material is not a wall, roof, protected room or food pool.
// The two occasional human supply bowls are a separate object and location.
import {REFUGE} from "./island-refuge.js?v=0.1.10.1";

export function createNestDetail(THREE){
  const group=new THREE.Group(),supplyGroup=new THREE.Group();
  group.name="Natural pond-bank ground nest";supplyGroup.name="Separate open water and grain bowls";
  const random=k=>{const p=Math.sin(k*125.613+19.71)*43758.357;return p-Math.floor(p);};
  const makeMat=(color,roughness=.9)=>new THREE.MeshStandardMaterial({color,roughness});
  const earth=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95,color:0xffffff});
  const strandMat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.94});
  const downMat=new THREE.MeshStandardMaterial({color:0xc2bba2,roughness:.97});
  const leafMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.94,side:THREE.DoubleSide});
  const [ceramic,wood,grainMat]=[makeMat(0x718c80,.65),makeMat(0x8e7050),makeMat(0xcaa46a)];
  const wetMat=new THREE.MeshStandardMaterial({color:0x6ea4ae,roughness:.17,metalness:.03});
  const xyz=(parent,g,m,x,y,z)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;};
  const sphere=(parent,m,x,y,z,sx,sy,sz)=>{const o=xyz(parent,new THREE.SphereGeometry(1,12,8),m,x,y,z);o.scale.set(sx,sy,sz);return o;};
  const shape=(a,r)=>{const uneven=1+.05*Math.sin(a*3+.5)+.04*Math.sin(a*7-1.1)+.016*Math.sin(a*13);return [Math.cos(a)*.275*r*uneven,Math.sin(a)*.220*r*uneven];};
  // The floor is very low, and the surrounding ring is an irregular woven rim.
  // No actual terrain is excavated: the shallow cup is in the nesting material.
  const height=(r,a)=>.007+.046*Math.exp(-(((r-.73)/.19)**2))*(1+.10*Math.sin(5*a))+.007*r;
  const vertices=[],indices=[],colors=[],m=64,n=9;
  for(let k=0;k<=n;k++){const r=k/n;
   for(let i=0;i<=m;i++){const a=i*2*Math.PI/m,[x,z]=shape(a,r),y=height(r,a)+.001*(random(i+k*m)-.5);
    vertices.push(x,y,z);const col=new THREE.Color(r<.45?0xa39973:r<.88?0x8c7346:0x746445).multiplyScalar(.85+.30*random(i+k*m+81));colors.push(col.r,col.g,col.b);
    if(k<n&&i<m){const o=k*(m+1)+i;indices.push(o,o+1,o+m+1,o+1,o+m+2,o+m+1);}
   }
  }
  const baseGeo=new THREE.BufferGeometry();baseGeo.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));baseGeo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));baseGeo.setIndex(indices);baseGeo.computeVertexNormals();
  const base=xyz(group,baseGeo,earth,0,0,0);base.name="Shallow irregular nesting cup";

  // Hundreds of separate, bent interlaced straw/rush fibers, with their ends
  // embedded into the ring. Instancing keeps the geometry precise without
  // requiring a canvas texture, rigid colliders or synthetic growth state.
  const count=188,segments=3,mesh=new THREE.InstancedMesh(new THREE.CylinderGeometry(.0026,.0035,1,5,1),strandMat,count*segments);
  mesh.name="Interwoven dry grass and rushes";mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
  const colorsStrand=[0xbda56c,0xd1bd87,0xa69058,0x967d4a,0xc4ae75,0x877244],dummy=new THREE.Object3D(),Y=new THREE.Vector3(0,1,0),aVec=new THREE.Vector3(),bVec=new THREE.Vector3(),axis=new THREE.Vector3();
  for(let i=0;i<count;i++){
    const a=i*2.39996323,r=.36+.65*random(i+310),span=.19+.55*random(i+91),offset=.11*(random(i+82)-.5),lead=.08*(random(i+451)-.5);
    for(let j=0;j<segments;j++){
      function point(t){const angle=a+(t-.5)*span,rad=Math.max(.09,Math.min(1.11,r+(t-.5)*lead+Math.sin(Math.PI*t)*offset)),[x,z]=shape(angle,rad);return [x,height(rad,angle)+.0025+.009*Math.sin(Math.PI*t)*random(i+512),z];}
      aVec.fromArray(point(j/segments));bVec.fromArray(point((j+1)/segments));axis.copy(bVec).sub(aVec);
      dummy.position.copy(aVec).addScaledVector(axis,.5);dummy.quaternion.setFromUnitVectors(Y,axis.clone().normalize());dummy.scale.set(.7+.55*random(i+22),axis.length(),.7+.55*random(i+61));dummy.updateMatrix();const jx=i*segments+j;mesh.setMatrixAt(jx,dummy.matrix);mesh.setColorAt(jx,new THREE.Color(colorsStrand[i%colorsStrand.length]));
    }
  }
  mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;

  // Broad curled dead leaves and tiny irregular down tufts, gradually fading
  // into the floor. No eggs are rendered unless the biological model has them.
  const leaves=[],leafColors=[],leafIndices=[];
  for(let i=0;i<32;i++){
    const a=random(i+700)*Math.PI*2,r=.70+.40*random(i+722),[x,z]=shape(a,r),y=height(r,a)+.005,l=.032+.045*random(i+743),w=.010+.013*random(i+781),angle=a+Math.PI/2+(random(i+805)-.5)*1.4;
    const color=new THREE.Color([0x97753f,0xb39857,0x806339,0xa88a50,0xc2ad76][i%5]),o=leaves.length/3;
    const points=[[-l*.5,0,0],[-l*.15,.005,w],[l*.22,.006,w*.73],[l*.5,0,0],[l*.20,.003,-w*.74],[-l*.16,.003,-w],[0,.008,0]];
    for(const [dx,dy,dz] of points){leaves.push(x+dx*Math.cos(angle)-dz*Math.sin(angle),y+dy,z+dx*Math.sin(angle)+dz*Math.cos(angle));leafColors.push(color.r,color.g,color.b);}
    for(let j=0;j<6;j++)leafIndices.push(o+6,o+j,o+(j+1)%6);
  }
  const leafGeo=new THREE.BufferGeometry();leafGeo.setAttribute("position",new THREE.Float32BufferAttribute(leaves,3));leafGeo.setAttribute("color",new THREE.Float32BufferAttribute(leafColors,3));leafGeo.setIndex(leafIndices);leafGeo.computeVertexNormals();xyz(group,leafGeo,leafMat,0,0,0).name="Curled fallen leaves";
  const tufts=[];
  for(let i=0;i<34;i++){
    const a=i*2.39996323,r=.20+.42*random(i+921),[x,z]=shape(a,r),len=.017+.016*random(i+942);
    const tuft=sphere(group,downMat,x,height(r,a)+.006,z,len,.003,.008);tuft.rotation.y=a+.8;tuft.rotation.z=.12*(random(i+977)-.5);tufts.push({tuft,angle:tuft.rotation.y,phase:i*.73});
  }

  // Outdoor supply containers. Their visible stock levels are derived solely
  // from the finite reserve values, never from a temperature or nest behavior.
  const profile=[new THREE.Vector2(0,0),new THREE.Vector2(.071,0),new THREE.Vector2(.087,.007),new THREE.Vector2(.118,.048),new THREE.Vector2(.113,.052),new THREE.Vector2(.104,.044),new THREE.Vector2(.077,.014),new THREE.Vector2(0,.014)];
  const dish=(x,m)=>{const o=xyz(supplyGroup,new THREE.LatheGeometry(profile,32),m,x,.003,0);o.scale.z=.79;return o;};
  dish(-.135,ceramic);dish(.135,wood);
  const water=xyz(supplyGroup,new THREE.CircleGeometry(.104,32),wetMat,-.135,.017,0);
  water.rotation.x=-Math.PI/2;water.scale.y=.79;water.name="Stored drinking water";
  const grain=sphere(supplyGroup,grainMat,.135,.029,0,.099,.012,.075);grain.name="Stored grain";
  const kernels=[];
  for(let i=0;i<36;i++){const a=i*2.39996323,r=Math.sqrt(random(i+112))*.087,o=sphere(supplyGroup,grainMat,.135+Math.cos(a)*r,.034,Math.sin(a)*r*.73,.008,.004,.004);o.rotation.y=a;kernels.push(o);}
  const clamp=x=>Math.max(0,Math.min(1,x||0)),damp=new THREE.Color(0x95886d),dry=new THREE.Color(0xffffff),snowColor=new THREE.Color(0xe2e5dc),downDry=new THREE.Color(0xc2bba2);
  function update(rs,env={}){
    const wet=clamp(.35*clamp(env.moisture)+.7*clamp(env.rain)+.6*clamp(env.water)),snow=clamp(env.snow);
    const tone=dry.clone().lerp(damp,wet*.65).lerp(snowColor,snow*.5);
    earth.color.copy(tone);strandMat.color.copy(tone);leafMat.color.copy(tone);
    downMat.color.copy(downDry).lerp(damp,wet*.5).lerp(snowColor,snow*.55);
    for(const {tuft,angle,phase} of tufts)tuft.rotation.y=angle+.065*clamp(env.wind)*Math.sin((env.seconds||0)*2.2+phase);
    const fraction=(value,cap)=>clamp((value??0)/cap),fill=fraction(rs?.water,REFUGE.waterCapacity);
    water.visible=(rs?.water??0)>1e-7;water.position.y=.017+.031*fill;water.scale.x=.74+.25*fill;water.scale.y=.79*water.scale.x;
    const frozen=(rs?.ice??0)>(rs?.liquid??0);wetMat.color.set(frozen?0xc9e2e4:0x6ea4ae);wetMat.roughness=frozen?.35:.17;
    const food=fraction(rs?.foodC,REFUGE.foodCapacity);grain.visible=(rs?.foodC??0)>1e-7;grain.scale.y=.003+.020*food;grain.position.y=.018+.012*food;grain.scale.x=.075+.024*Math.sqrt(food);grain.scale.z=.058+.017*Math.sqrt(food);
    kernels.forEach((o,i)=>{o.visible=grain.visible&&i<Math.ceil(food*kernels.length);o.position.y=.019+.017*food+.004*random(i+611);});
  }
  update(null);
  return {group,supplyGroup,update,water,grain,kernels,base,strands:mesh,tufts};
}
