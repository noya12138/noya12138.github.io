import {createSoftWind,localWind} from "./island-soft-wind.js?v=0.1.11.1";
import {RESIDENT_STEP_HEIGHT} from "./island-residents.js?v=0.1.11.1";
import * as THREE from "../vendor/three/three.module.js";
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=v=>{v=C(v);return v*v*(3-2*v);};
// Sagittal two-link leg IK. During the 58% stance, the foot's coordinate
// relative to the pelvis decreases linearly by exactly the body's travelled
// distance. Shoe soles remain level during stance.
export function residentGaitPose(stepPhase,stepRatio=RESIDENT_STEP_HEIGHT){
 const phase=stepPhase/2,stance=.58,A=.20,B=.184,hipBase=.435,floor=.051,reach=A+B-.002;
 const feet=[0,.5].map(offset=>{const u=((phase+offset)%1+1)%1,planted=u<stance;let z,lift;if(planted){z=stepRatio*(stance-2*u);lift=0;}
  else{const f=(u-stance)/(1-stance);z=stepRatio*stance*(2*smooth(f)-1);lift=.075*Math.sin(Math.PI*f)**2;}return {z,y:floor+lift,planted};});
 const hipY=Math.min(hipBase,...feet.map(f=>f.y+Math.sqrt(Math.max(1e-8,reach**2-f.z**2))));
 const legs=feet.map(f=>{const down=hipY-f.y,d=Math.hypot(down,f.z),knee=Math.acos(C((d*d-A*A-B*B)/(2*A*B),-1,1)),hip=Math.atan2(-f.z,down)-Math.atan2(B*Math.sin(knee),A+B*Math.cos(knee));return {...f,hip,knee,ankle:-hip-knee};});
 return {bodyY:hipY-hipBase,legs,cycle:stepPhase*Math.PI};
}
// Ground-seated pose: hips lower toward the ground while feet plant ahead.
// Both feet solve the same anatomical limb lengths as walking. Floor heights
// may differ on a shallow slope; soles stay horizontal and contact terrain.
export function residentSeatedPose(progress,floor=[.051,.051]){
 const q=smooth(progress),hipBase=.435,A=.20,B=.184,z=.29*q,hipY=.435-(.435-.038)*q;
 const legs=floor.map(y=>{const down=hipY-y,d=Math.min(A+B,Math.hypot(down,z)),knee=Math.acos(C((d*d-A*A-B*B)/(2*A*B),-1,1)),hip=Math.atan2(-z,down)-Math.atan2(B*Math.sin(knee),A+B*Math.cos(knee));return {z,y,planted:true,hip,knee,ankle:-hip-knee};});
 return {bodyY:hipY-hipBase,legs};
}
// Elliptical anatomical sections: y, half width, half depth, anterior offset.
// The end rings have nonzero radii and are capped to avoid open seams.
function sections(rows,n=20){
 const pos=[],idx=[];
 for(const [y,x,z,f=0] of rows)for(let i=0;i<n;i++){
  const a=2*Math.PI*i/n;pos.push(x*Math.cos(a),y,f+z*Math.sin(a));
 }
 for(let j=0;j<rows.length-1;j++)for(let i=0;i<n;i++){
  const a=j*n+i,b=j*n+(i+1)%n,c=a+n,d=b+n;idx.push(a,c,b,b,c,d);
 }
 for(const [j,top] of [[0,false],[rows.length-1,true]]){
  const q=pos.length/3;pos.push(0,rows[j][0],rows[j][3]||0);
  for(let i=0;i<n;i++){const a=j*n+i,b=j*n+(i+1)%n;idx.push(q,...(top?[b,a]:[a,b]));}
 }
 const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;
}
// Combine immutable details on the same rigid parent and material. This
// retains every polygon and normal; only draw calls are coalesced.
function batchRigid(parent,excluded=[]){
 const batches=new Map();
 for(const m of parent.children){
  if(!m.isMesh||excluded.includes(m))continue;
  const key=m.material.id+":"+m.castShadow+":"+m.receiveShadow;
  if(!batches.has(key))batches.set(key,[]);
  batches.get(key).push(m);
 }
 const point=new THREE.Vector3(),normal=new THREE.Vector3(),normalMatrix=new THREE.Matrix3();
 for(const meshes of batches.values()){
  if(meshes.length<2)continue;
  const ps=[],ns=[],indices=[];
  for(const m of meshes){
   m.updateMatrix();normalMatrix.getNormalMatrix(m.matrix);
   const a=m.geometry.attributes.position,n=m.geometry.attributes.normal,idx=m.geometry.index,base=ps.length/3;
   for(let k=0;k<a.count;k++){
    point.fromBufferAttribute(a,k).applyMatrix4(m.matrix);ps.push(point.x,point.y,point.z);
    normal.fromBufferAttribute(n,k).applyNormalMatrix(normalMatrix);ns.push(normal.x,normal.y,normal.z);
   }
   if(idx)for(let k=0;k<idx.count;k++)indices.push(base+idx.getX(k));
   else for(let k=0;k<a.count;k++)indices.push(base+k);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(ps,3));
  geometry.setAttribute("normal",new THREE.Float32BufferAttribute(ns,3));
  geometry.setIndex(indices);geometry.computeBoundingSphere();
  const merged=new THREE.Mesh(geometry,meshes[0].material);merged.castShadow=meshes[0].castShadow;merged.receiveShadow=meshes[0].receiveShadow;
  parent.remove(...meshes);parent.add(merged);
 }
}
export function createPeople(scene,layout){
 const cube=new THREE.BoxGeometry(1,1,1),sphere=new THREE.SphereGeometry(1,18,12),cyl=new THREE.CylinderGeometry(1,1,1,12),capGeo=new THREE.SphereGeometry(1,24,12,0,Math.PI*2,0,Math.PI/2);
 const skull=sections([[-.072,.020,.033,.011],[-.060,.036,.046,.008],[-.036,.052,.056,.006],[-.012,.057,.059,.001],[.020,.056,.057,-.003],[.049,.046,.046,-.005],[.065,.027,.032,-.007],[.071,.004,.004,-.008]]);
 const upper=sections([[0,.084,.060], [.042,.086,.064], [.095,.075,.062], [.163,.104,.071], [.220,.114,.064], [.252,.091,.050], [.267,.044,.034]]);
 const upperLeg=sections([[-.200,.036,.039],[-.153,.039,.043],[-.083,.047,.050],[-.025,.051,.051],[.014,.040,.040]],16);
 const lowerLeg=sections([[-.184,.025,.030],[-.145,.030,.034],[-.085,.039,.039],[-.032,.038,.039],[.009,.033,.033]],16);
 const upperArm=sections([[-.148,.023,.024],[-.090,.031,.032],[-.033,.034,.034],[.010,.027,.026]],16);
 const forearmGeo=sections([[-.132,.017,.019],[-.100,.020,.021],[-.045,.026,.026],[.006,.025,.024]],16);
 const material=(c,opts={})=>new THREE.MeshStandardMaterial({color:c,roughness:.84,...opts});
 const shoes=material(0x3a3834),soles=material(0x554f46),metal=material(0x666a62),lampMat=material(0xf9d799,{emissive:0xffcc77,emissiveIntensity:1.2}),bag=material(0x685446),eyeWhite=material(0xdad5c9),eyes=material(0x392f28);
 function mesh(g,m,p,x,y,z,sx=1,sy=1,sz=1,shadow=true){const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.castShadow=shadow;o.receiveShadow=true;p.add(o);return o;}
 const box=(p,m,x,y,z,sx,sy,sz,shadow=true)=>mesh(cube,m,p,x,y,z,sx,sy,sz,shadow);
 const ball=(p,m,x,y,z,sx,sy,sz,shadow=true)=>mesh(sphere,m,p,x,y,z,sx,sy,sz,shadow);
 const group=(p,x=0,y=0,z=0)=>{const g=new THREE.Group();g.position.set(x,y,z);p.add(g);return g;};
 const colors=[0xb9624f,0x546e87,0x93904f,0x796a85,0x578177,0x8e6a57,0x8a897b,0x4d7778],skins=[0xd9ae88,0xe4c4a8,0xc68d65,0xd6aa84,0xbc8a70,0x986e59],hairColors=[0x514135,0x332c29,0x77614a,0x47382e,0x9a897b];
 const models=layout.plans.map(p=>{
  const id=p.id,root=group(scene),body=group(root),skin=material(skins[id%skins.length]),shirt=material(colors[id%colors.length]),pants=material([0x4b524e,0x565763,0x5c5143,0x424a58][id%4]),hair=material(hairColors[id%hairColors.length]),coat=material(colors[id%colors.length]),scarfMat=material([0xc3a66b,0xab7564,0xbdc2ab][id%3]),umbrellaMat=material([0x536e7b,0x9c674c,0x48665a][id%3]);
  const seam=material(new THREE.Color(colors[id%colors.length]).multiplyScalar(.68)),trouserSeam=material(pants.color.clone().multiplyScalar(.77)),lip=material(skin.color.clone().multiplyScalar(.78)),build=[1,.93,1.06,.97,1.02][id%5];
  root.scale.setScalar(p.height);
  const hips=ball(body,pants,0,.462,0,.095*build,.062,.068);
  const torsoPivot=group(body,0,.503,0),torso=group(torsoPivot),jacket=group(torsoPivot);
  mesh(upper,shirt,torso,0,0,0,build,1,1);mesh(upper,coat,jacket,0,-.022,0,build*1.10,1.11,1.12);jacket.visible=false;
  for(const [g,m,thick] of [[torso,shirt,1],[jacket,coat,1.12]]){
   const collar=mesh(cyl,seam,g,0,.257,0,.045,.026,.046,false);
   const placket=box(g,seam,0,.133,.072*thick,.010,.205,.004,false);placket.rotation.x=.01;
   for(let k=0;k<3;k++)ball(g,metal,0,.07+k*.048,.076*thick,.0045,.0045,.0045,false);
   for(const side of [-1,1]){const pocket=box(g,m,side*.056,.105,.070*thick,.041,.055,.008,false);pocket.rotation.z=side*.08;
    box(g,seam,side*.056,.133,.076*thick,.040,.006,.005,false);}
   box(g,seam,0,.034,.065*thick,.13*build,.008,.003,false);
  }
  mesh(cyl,skin,body,0,.805,0,.030,.100,.030,false);
  const head=group(body,0,.923,0);head.scale.setScalar([1,.96,1.04,.98][id%4]);mesh(skull,skin,head,0,0,0);
  // Hairline and back mass follow the skull rather than a spherical helmet.
  const hairCap=mesh(capGeo,hair,head,0,.017,-.007,.059,.060,.060,false);
  ball(head,hair,0,-.008,-.044,.053,.047,.024,false);
  for(const side of [-1,1]){
   ball(head,skin,side*.054,-.018,-.004,.012,.021,.013,false);
   ball(head,lip,side*.060,-.017,.001,.005,.012,.008,false);
   ball(head,hair,side*.050,.002,-.022,.009,.031,.024,false);
   ball(head,eyeWhite,side*.024,-.004,.052,.012,.007,.005,false);
   ball(head,eyes,side*.024,-.004,.056,.005,.005,.0025,false);
   const brow=ball(head,hair,side*.024,.010,.052,.013,.003,.003,false);brow.rotation.z=side*.09;
  }
  ball(head,skin,0,-.016,.057,.009,.019,.010,false);ball(head,skin,0,-.028,.063,.011,.010,.011,false);
  ball(head,lip,0,-.047,.054,.016,.003,.004,false);
  // Different hairstyle silhouettes, not merely random color changes.
  if(id%4===1)ball(head,hair,0,-.041,-.055,.044,.057,.025,false);
  if(id%4===2)ball(head,hair,.013,.048,.024,.050,.035,.039,false);
  if(id%4===3)ball(head,hair,0,.008,-.066,.029,.029,.027,false);
  const hat=group(head,0,.041,0);mesh(cyl,coat,hat,0,.026,0,.061,.048,.060,false);mesh(cyl,coat,hat,0,.004,0,.080,.011,.079,false);hat.visible=false;
  const scarf=group(body,0,.787,0);mesh(cyl,scarfMat,scarf,0,0,0,.046,.037,.046,false);const scarfSegments=[];let cloth=group(scarf,.029,0,.047);for(let j=0;j<3;j++){const segment=cloth;box(segment,scarfMat,0,-.025,0,.037-j*.002,.054,.013,false);scarfSegments.push(segment);cloth=group(segment,0,-.048,0);}scarf.visible=false;
  const legs=[-1,1].map(side=>{
   const hip=group(body,side*.050,.435,0),knee=group(hip,0,-.20,0),ankle=group(knee,0,-.184,0);
   mesh(upperLeg,pants,hip,0,0,0);mesh(lowerLeg,pants,knee,0,0,0);
   box(hip,trouserSeam,side*.045,-.083,0,.004,.14,.007,false);box(knee,trouserSeam,side*.034,-.083,0,.003,.14,.005,false);
   ball(knee,trouserSeam,0,-.045,.035,.025,.006,.004,false);
   // The ankle center is 0.051 above ground. Actual shoe sole is at -0.051.
   ball(ankle,shoes,0,-.019,.026,.035,.032,.068);box(ankle,soles,0,-.044,.024,.067,.014,.127);
   for(let k=0;k<3;k++)box(ankle,soles,0,.002-k*.003,.016+k*.012,.031,.003,.004,false);
   return {hip,knee,ankle};
  });
  const arms=[-1,1].map(side=>{
   const a=group(body,side*.119*build,.744,0),elbow=group(a,0,-.148,0);a.rotation.z=side*.11;
   mesh(upperArm,shirt,a,0,0,0);const sleeve=mesh(forearmGeo,coat,elbow,0,0,0,1.16,1,1.15);
   const forearm=mesh(forearmGeo,skin,elbow,0,0,0,1,1,1,false);
   const cuff=mesh(cyl,seam,elbow,0,-.116,0,.025,.015,.025,false);
   const hand=group(elbow,0,-.143,0);ball(hand,skin,0,-.010,0,.019,.028,.014,false);
   ball(hand,skin,-side*.016,-.004,.007,.008,.016,.008,false);
   return {a,elbow,sleeve,forearm,cuff,hand};
  });
  const satchel=group(body,0,.635,-.103);box(satchel,bag,0,0,0,.135,.185,.069);box(satchel,metal,0,.015,-.039,.020,.019,.007,false);
  for(const side of [-1,1])box(satchel,bag,side*.066,.035,.174,.014,.125,.009,false);
  const umbrella=group(body,.19,.84,.11);mesh(cyl,metal,umbrella,0,.15,0,.006,.43,.006,false);const umbrellaCap=mesh(capGeo,umbrellaMat,umbrella,0,.37,0,.32,.115,.32);umbrella.visible=false;
  const lantern=group(body,-.18,.43,.11);mesh(cyl,metal,lantern,0,-.023,0,.022,.040,.022,false);box(lantern,metal,0,-.064,0,.060,.086,.060,false);ball(lantern,lampMat,0,-.063,.032,.031,.032,.011,false);lantern.visible=false;
  for(const rigid of [head,torso,jacket,satchel,hat,...legs.map(l=>l.ankle),...arms.map(a=>a.hand)])batchRigid(rigid,[hairCap]);
  const unique=new Map(),fading=[];root.traverse(o=>{if(!o.isMesh)return;const original=o.material;if(!unique.has(original))unique.set(original,original.clone());o.material=unique.get(original);fading.push({mesh:o,shadow:o.castShadow});});
  root.visible=false;return {root,body,fading,materials:[...unique.values()],hips,torsoPivot,torso,jacket,head,hat,hairCap,scarf,scarfSegments,scarfMotion:createSoftWind({limit:1.0,pressureScale:13,omega:7,damping:.65}),legs,arms,satchel,umbrella,umbrellaCap,umbrellaMotion:createSoftWind({limit:.24,pressureScale:25,omega:4.5,damping:.82}),lantern,shirt:unique.get(shirt),coat:unique.get(coat),umbrellaMat:unique.get(umbrellaMat),base:colors[id%colors.length]};
 });
 const rot=new THREE.Vector3(),grip=new THREE.Vector3(),wetColor=new THREE.Color(0x434b48);
 function placeGrip(arm,prop){grip.copy(arm.hand.position).applyEuler(arm.elbow.rotation).add(arm.elbow.position).applyEuler(arm.a.rotation).add(arm.a.position);prop.position.copy(grip);}
 function update(v,terrainHeight,buildings,reduced,windAt=null){
  let actual=0;
  for(let i=0;i<models.length;i++){const m=models[i],p=v.residents?.[i];m.root.visible=!!p?.visible;if(!p?.visible)continue;actual++;
   const alpha=p.arrival??1,fade=alpha<.999;for(const mat of m.materials){if(mat.transparent!==fade){mat.transparent=fade;mat.depthWrite=!fade;mat.needsUpdate=true;}mat.opacity=alpha;}for(const o of m.fading)o.mesh.castShadow=o.shadow&&alpha>.5;
   const [x,z]=p.p;let y=terrainHeight([x,z]);
   if(p.distance<.75&&buildings[p.building]){const b=buildings[p.building],home=layout.plans[i].home;rot.set(home[0],.09,home[1]).applyQuaternion(b.group.quaternion).add(b.group.position);y=rot.y*(1-smooth(p.distance/.75))+y*smooth(p.distance/.75);}
   const seat=C(p.postureProgress??0),seatQ=smooth(seat),rootOffset=.008-.007*seatQ; m.root.position.set(x,y+rootOffset,z);m.root.rotation.y=p.yaw;
   const floor=seat>0?[-1,1].map(side=>{const xx=side*.050*p.height,zz=.29*seatQ*p.height,wx=x+xx*Math.cos(p.yaw)+zz*Math.sin(p.yaw),wz=z-xx*Math.sin(p.yaw)+zz*Math.cos(p.yaw);return .051+(terrainHeight([wx,wz])-y-rootOffset)/p.height;}):null;
   const walk=p.walking&&!reduced,phase=p.stepPhase??p.gait/.19,ratio=(p.stepLength??p.height*RESIDENT_STEP_HEIGHT)/p.height,pose=seat>0?residentSeatedPose(seat,floor):walk?residentGaitPose(phase,ratio):null,cycle=phase*Math.PI,stride=walk?Math.sin(cycle):0,wet=p.wet??0,lean=walk?.06+.02*wet+.07*(p.needs?.fatigue||0):0;
   const t=v.seconds??0,staticPose=!walk&&!reduced,kind=p.interactionKind,progress=C(p.interactionProgress??0),
    greet=staticPose&&kind==="greet"&&progress<.15,observe=staticPose&&(kind==="observeDuck"||kind==="observePond"||kind==="observeNature"),
    chat=staticPose&&kind==="greet"&&p.activity==="socialize"&&!greet,idle=staticPose&&!greet&&!observe&&!chat,
    nature=idle&&p.leisureKind==="nature"&&p.purpose==="leisure",pond=idle&&p.leisureKind==="pond"&&p.purpose==="leisure",relax=idle&&p.activity==="relax",
    gesture=greet?Math.sin(Math.PI*C(progress/.15)):0;
   m.body.position.y=pose?.bodyY??0;m.body.rotation.set(0,0,0);m.torsoPivot.rotation.x=lean+.15*Math.sin(seat*Math.PI)+.035*seat+(observe?.13:pond?.06:nature?-.025:idle?.008*Math.sin(t*2+i):0);m.torsoPivot.rotation.z=relax?.024*Math.sin(t*.55+i):0;
   m.torso.visible=!p.coat;m.jacket.visible=!!p.coat;m.hat.visible=!!p.hat;m.scarf.visible=!!p.scarf;m.umbrella.visible=!!p.umbrella;m.lantern.visible=!!p.lantern;
   m.satchel.visible=p.purpose===undefined?(p.activity===undefined||["commute","work","return"].includes(p.activity)):p.purpose==="work";
   m.shirt.color.set(m.base).lerp(wetColor,wet*.25);m.coat.color.copy(m.shirt.color).multiplyScalar(p.coat?.86:1);
   for(let j=0;j<2;j++){
    const s=j===0?1:-1,leg=m.legs[j],arm=m.arms[j],umbrella=j===1&&p.umbrella,lantern=j===0&&p.lantern,free=!umbrella&&!lantern;
    leg.hip.rotation.x=pose?.legs[j].hip??0;leg.knee.rotation.x=pose?.legs[j].knee??0;leg.ankle.rotation.x=pose?.legs[j].ankle??0;
    arm.a.rotation.x=umbrella?-.70:lantern?-.18:walk?-s*stride*.42:greet&&j===1?-.45*gesture:chat?-.18-.10*Math.sin(t*2.7+i+j):observe?-.09:seat>0?-.38*seat:0;
    arm.a.rotation.z=-s*.11+(free&&greet&&j===1?gesture*.65:0);
    arm.elbow.rotation.x=umbrella?-1.30:lantern?-.20:free&&greet&&j===1?-1.65*gesture:chat?-.42-.18*Math.sin(t*3+i+j):seat>0?-.64*seat:-.13;
    arm.elbow.rotation.z=free&&greet&&j===1?gesture*.25*Math.sin(progress*5*Math.PI):0;
    arm.sleeve.visible=!p.shortSleeves;arm.cuff.visible=!p.shortSleeves;arm.forearm.visible=!!p.shortSleeves;
   }
   if(p.umbrella)placeGrip(m.arms[1],m.umbrella);if(p.lantern)placeGrip(m.arms[0],m.lantern);
   const airflow=windAt?windAt(p.p):[v.atmosphere?.windX??0,v.atmosphere?.windZ??0],[wx,wz]=localWind(airflow[0],airflow[1],p.yaw),u=m.umbrellaMotion.sample(t,wx,wz,reduced),f=m.scarfMotion.sample(t,wx,wz,reduced);m.umbrella.rotation.set(u.z,0,-u.x);m.umbrellaCap.rotation.set(u.z*.20,0,-u.x*.20);m.umbrellaCap.scale.y=.115*(1-.35*Math.hypot(u.x,u.z));m.scarfSegments.forEach((g,j)=>{const k=[.6,.33,.22][j];g.rotation.set(-f.z*k,0,f.x*k);});
   m.head.rotation.set(kind==="observeNature"?-.09:observe?.16:pond?.09:nature?-.12+.06*Math.sin(t*.35+i):chat?.025*Math.sin(t*3+i):0,p.mode==="yielding"&&!reduced?.15:walk?.03*Math.sin(cycle*.5):nature?.27*Math.sin(t*.42+i):idle?.035*Math.sin(t*.8+i):0,chat?.025*Math.sin(t*2+i):0);
  }
  return actual;
 }
 return {models,update};
}
