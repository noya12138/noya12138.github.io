// Native geometry for the pond-bank refuge. Structural bounds come from the
// same immutable components used by navigation, drainage and Rapier. Bedding
// and tableware are furnishings, not new renewable food or water inventories.
import {REFUGE,REFUGE_PARTS} from "./island-refuge.js?v=0.1.4.0";

export function createNestDetail(THREE){
  const group=new THREE.Group();
  group.name="Pond-bank timber refuge";
  const materials=(colors,roughness=.85)=>colors.map(color=>new THREE.MeshStandardMaterial({color,roughness}));
  const timber=materials([0x8f6f4e,0xa7865d,0xb08d65,0x997958,0xc09c71,0x80674b]);
  const slate=materials([0x5c675e,0x6d776a,0x7d8272,0x626d64,0x586358],.78);
  const straw=materials([0xc4ad73,0x9e824c,0xd5bc82,0xb49a60,0xe0c791]);
  const [joinery,nail,ceramic,grainMat]=materials([0x76593f,0x4b4a43,0x738d85,0xcaa46a],.8);
  const wetMat=new THREE.MeshStandardMaterial({color:0x6ea4ae,roughness:.17,metalness:.03});
  const snowMat=new THREE.MeshStandardMaterial({color:0xe1eae4,roughness:.84});
  const xyz=(g,m,x,y,z)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;group.add(o);return o;};
  const box=(m,x,y,z,w,h,d)=>xyz(new THREE.BoxGeometry(w,h,d),m,x,y,z);
  const sphere=(m,x,y,z,sx,sy,sz)=>{const o=xyz(new THREE.SphereGeometry(1,10,6),m,x,y,z);o.scale.set(sx,sy,sz);return o;};
  const random=(k)=>{const p=Math.sin(k*125.613+19.71)*43758.357;return p-Math.floor(p);};

  // Build horizontal tongue-and-groove timber boards inside the shared wall
  // envelopes. Narrow recesses and different tones describe the construction.
  for(const [i,b] of REFUGE_PARTS.entries()){
    if(b.kind==="roof")continue;
    const backing=box(joinery,b.x,b.y,b.z,b.w,b.h,b.d);backing.name="Collider wall "+i;
    const n=9,interval=b.h/n,back=i===0;
    for(let j=0;j<n;j++){
      const y=b.y-b.h/2+(j+.5)*interval;
      const board=box(timber[Math.floor(random(i*70+j)*timber.length)],b.x,y,b.z,back?b.w-.006:b.w,interval-.003,back?b.d:b.d-.006);
      // Backing is inset from each outer face, so seams remain visible.
      if(back){backing.scale.z=.86;board.scale.z=1;}
      else{backing.scale.x=.86;board.scale.x=1;}
      // Board-end nail heads remain on the planar face, not protruding into
      // the occupied space by more than the thickness of paint.
      for(const side of [-1,1]){
        const end=(back?b.w:b.d)*.40*side;
        const o=xyz(new THREE.CircleGeometry(.004,7),nail,back?b.x+end:b.x+Math.sign(b.x)*(b.w/2+.0002),y,back?b.z+b.d/2+.0002:b.z+end);
        if(!back)o.rotation.y=Math.sign(b.x)*Math.PI/2;
      }
    }
  }

  // Tight fascia and overlapping cedar/slate courses keep the exact roof
  // envelope. The low-profile waterproof cap has rearward drainage in the
  // physical model; no fake pitched roof intersects a different collider.
  const roof=REFUGE_PARTS.find(b=>b.kind==="roof"),top=roof.y+roof.h/2;
  const roofBase=box(joinery,roof.x,roof.y-.009,roof.z,roof.w,roof.h-.018,roof.d);
  roofBase.name="Collider roof body";
  const rows=7,cols=8,dx=roof.w/cols,dz=roof.d/rows;
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const x=(-roof.w/2)+(i+.5)*dx,z=(-roof.d/2)+(j+.5)*dz;
    box(slate[Math.floor(random(77+j*cols+i)*slate.length)],x,top-.010,z,dx-.003,.020,dz-.003);
  }
  // Snow accumulation is actual refuge stock, not an independent weather flag.
  const snow=box(snowMat,0,top,0,roof.w-.02,1,roof.d-.025);
  snow.name="Roof snow";snow.visible=false;

  // The rear third is sheltered by the wall; leave the center/front empty
  // for the duck's resting target and physical approach. A woven nest of
  // permanent structural bedding, subtly varied in tone and orientation.
  const nest=sphere(straw[1],0,.016,.245,.185,.024,.122);
  nest.name="Woven straw bedding";
  const fiberGeo=new THREE.CylinderGeometry(.0028,.004,1,5,1);
  const fiberUp=new THREE.Vector3(0,1,0);
  for(let i=0;i<80;i++){
    const a=(i*2.3999632297),r=.72+.28*random(i+212),x=Math.cos(a)*.172*r,z=.245+Math.sin(a)*.103*r;
    const ang=a+Math.PI/2+(.5-random(i+361))*.85;
    const len=.034+random(i+80)*.045,dy=.08*(random(i+456)-.5);
    const p=xyz(fiberGeo,straw[i%straw.length],x,.024+.018*r,z);
    p.scale.y=len;p.quaternion.setFromUnitVectors(fiberUp,new THREE.Vector3(Math.cos(ang),dy,Math.sin(ang)).normalize());
  }

  // Elliptical glazed stoneware with physically distinct bottom, rim and
  // interior. The water surface follows the finite bowl balance.
  const profile=[new THREE.Vector2(0,0),new THREE.Vector2(.071,0),new THREE.Vector2(.087,.007),new THREE.Vector2(.118,.048),new THREE.Vector2(.113,.052),new THREE.Vector2(.104,.044),new THREE.Vector2(.077,.014),new THREE.Vector2(0,.014)];
  const dish=(x,z,m)=>{const o=xyz(new THREE.LatheGeometry(profile,28),m,x,.003,z);o.scale.z=.79;return o;};
  dish(-.29,.17,ceramic);dish(.29,.17,joinery);
  const water=xyz(new THREE.CircleGeometry(.104,32),wetMat,-.29,.017,.17);
  water.rotation.x=-Math.PI/2;water.scale.y=.79;water.name="Stored drinking water";
  const grain=sphere(grainMat,.29,.029,.17,.099,.012,.075);
  grain.name="Stored grain";
  const kernels=[];
  for(let i=0;i<36;i++){
    const a=i*2.39996323,r=Math.sqrt(random(i+112))*0.087;
    const o=sphere(straw[i%4],.29+Math.cos(a)*r,.034,.17+Math.sin(a)*r*.73,.008,.004,.004);
    o.rotation.y=a;kernels.push(o);
  }

  function update(rs){
    const fraction=(value,cap)=>Math.max(0,Math.min(1,(value??0)/cap));
    const snowFraction=fraction(rs?.roofSnow,REFUGE.roofSnowMax),snowHeight=.002+.058*snowFraction;
    snow.visible=(rs?.roofSnow??0)>1e-6;snow.scale.y=snowHeight;snow.position.y=top+snowHeight*.5;
    const fill=fraction(rs?.water,REFUGE.waterCapacity);
    water.visible=(rs?.water??0)>1e-7;
    water.position.y=.017+.031*fill;
    water.scale.x=.74+.25*fill;water.scale.y=.79*water.scale.x;
    wetMat.color.set((rs?.ice??0)>(rs?.liquid??0)?0xc9e2e4:0x6ea4ae);
    wetMat.roughness=(rs?.ice??0)>(rs?.liquid??0)?.35:.17;
    const food=fraction(rs?.foodC,REFUGE.foodCapacity);
    grain.visible=(rs?.foodC??0)>1e-7;grain.scale.y=.003+.020*food;
    grain.position.y=.018+.012*food;grain.scale.x=.075+.024*Math.sqrt(food);grain.scale.z=.058+.017*Math.sqrt(food);
    kernels.forEach((o,i)=>{o.visible=grain.visible&&i<Math.ceil(food*kernels.length);o.position.y=.019+.017*food+.004*random(i+611);});
  }
  update(null);
  return {group,update,roofSnow:snow,water,grain,kernels};
}
