import {createSoftWind,localWind} from "./island-soft-wind.js?v=0.1.4.3";
import {RESIDENT_STEP_HEIGHT} from "./island-residents.js?v=0.1.4.3";
import * as THREE from "../vendor/three/three.module.js";
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=v=>{v=C(v);return v*v*(3-2*v);};
// Sagittal two-link leg IK. During the 58% stance, the foot's coordinate
// relative to the pelvis decreases linearly by exactly the body's travelled
// distance. Swing uses smooth interpolation and actual lift. The ankle
// counter-rotates to preserve a level planted sole instead of skating.
// The existing visual dimensions are retained: upper .20, lower .184,
// hip .435, shoe center .051 (all fractions of adult model height).
export function residentGaitPose(stepPhase,stepRatio=RESIDENT_STEP_HEIGHT){
 const phase=stepPhase/2,stance=.58,A=.20,B=.184,hipBase=.435,floor=.051,reach=A+B-.002;
 const feet=[0,.5].map(offset=>{const u=((phase+offset)%1+1)%1,planted=u<stance;let z,lift;if(planted){z=stepRatio*(stance-2*u);lift=0;}
  else{const f=(u-stance)/(1-stance);z=stepRatio*stance*(2*smooth(f)-1);lift=.075*Math.sin(Math.PI*f)**2;}return {z,y:floor+lift,planted};});
 const hipY=Math.min(hipBase,...feet.map(f=>f.y+Math.sqrt(Math.max(1e-8,reach**2-f.z**2))));
 const legs=feet.map(f=>{const down=hipY-f.y,d=Math.hypot(down,f.z),knee=Math.acos(C((d*d-A*A-B*B)/(2*A*B),-1,1)),hip=Math.atan2(-f.z,down)-Math.atan2(B*Math.sin(knee),A+B*Math.cos(knee));return {...f,hip,knee,ankle:-hip-knee};});
 return {bodyY:hipY-hipBase,legs,cycle:stepPhase*Math.PI};
}
export function createPeople(scene,layout){
 const cube=new THREE.BoxGeometry(1,1,1),sphere=new THREE.SphereGeometry(1,12,8),cyl=new THREE.CylinderGeometry(1,1,1,9),capGeo=new THREE.SphereGeometry(1,16,8,0,Math.PI*2,0,Math.PI/2);
 const material=(c,opts={})=>new THREE.MeshStandardMaterial({color:c,roughness:.84,...opts});
 const shoes=material(0x3c413b),metal=material(0x666a62),lampMat=material(0xf9d799,{emissive:0xffcc77,emissiveIntensity:1.2}),bag=material(0x685446);
 function mesh(g,m,p,x,y,z,sx,sy,sz,shadow=true){const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.castShadow=shadow;o.receiveShadow=true;p.add(o);return o;}
 const box=(p,m,x,y,z,sx,sy,sz,shadow=true)=>mesh(cube,m,p,x,y,z,sx,sy,sz,shadow);
 const ball=(p,m,x,y,z,sx,sy,sz,shadow=true)=>mesh(sphere,m,p,x,y,z,sx,sy,sz,shadow);
 const group=(p,x=0,y=0,z=0)=>{const g=new THREE.Group();g.position.set(x,y,z);p.add(g);return g;};

 const colors=[0xb9624f,0x546e87,0x93904f,0x796a85,0x578177],skins=[0xd9ae88,0xe4c4a8,0xc68d65,0xd6aa84,0xbc8a70];
 const models=layout.plans.map(p=>{
  const id=p.id,root=group(scene),body=group(root),skin=material(skins[id%5]),shirt=material(colors[id%5]),pants=material([0x4b524e,0x565763,0x5c5143][id%3]),hair=material([0x514135,0x3c342d,0x77614a][id%3]),coat=material(colors[id%5]),scarfMat=material([0xc3a66b,0xab7564,0xbdc2ab][id%3]),umbrellaMat=material([0x536e7b,0x9c674c,0x48665a][id%3]);
  root.scale.setScalar(p.height);
  const hips=ball(body,pants,0,.465,0,.125,.09,.087);
  const torso=ball(body,shirt,0,.638,0,.145,.195,.098),jacket=ball(body,coat,0,.624,0,.163,.216,.114);jacket.visible=false;
  mesh(cyl,skin,body,0,.785,0,.046,.07,.046,false);
  const head=group(body,0,.885,0);ball(head,skin,0,0,0,.095,.117,.092);
  const hairCap=mesh(capGeo,hair,head,0,.027,-.006,.098,.097,.097,false);
  const eyes=material(0x3d392f);for(const side of [-1,1])ball(head,eyes,side*.035,.016,.082,.010,.011,.006,false);
  const hat=group(head,0,.069,0);mesh(cyl,coat,hat,0,.040,0,.113,.080,.113,false);mesh(cyl,coat,hat,0,.005,0,.138,.025,.138,false);hat.visible=false;
  const scarf=group(body,0,.776,0);mesh(cyl,scarfMat,scarf,0,0,0,.078,.048,.078,false);const scarfSegments=[];let cloth=group(scarf,.052,0,.087);for(let j=0;j<3;j++){const segment=cloth;box(segment,scarfMat,0,-.029,0,.052-j*.002,.061,.022,false);scarfSegments.push(segment);cloth=group(segment,0,-.053,0);}scarf.visible=false;
  const legs=[-1,1].map(side=>{const hip=group(body,side*.069,.435,0),knee=group(hip,0,-.20,0),ankle=group(knee,0,-.184,0);mesh(cyl,pants,hip,0,-.095,0,.050,.20,.055);mesh(cyl,pants,knee,0,-.087,0,.042,.19,.045);box(ankle,shoes,0,0,.035,.086,.074,.142);return {hip,knee,ankle};});
  const arms=[-1,1].map(side=>{const a=group(body,side*.158,.738,0),elbow=group(a,0,-.148,0);a.rotation.z=side*.10;mesh(cyl,shirt,a,0,-.07,0,.045,.15,.047);const sleeve=mesh(cyl,coat,elbow,0,-.061,0,.035,.12,.037);const forearm=mesh(cyl,skin,elbow,0,-.065,0,.030,.13,.031,false);ball(elbow,skin,0,-.145,0,.034,.042,.032,false);return {a,elbow,sleeve,forearm};});
  const satchel=group(body,0,.59,-.125);box(satchel,bag,0,0,0,.205,.242,.090);box(satchel,metal,0,.015,-.05,.028,.026,.012,false);
  const umbrella=group(body,.19,.84,.11);mesh(cyl,metal,umbrella,0,.15,0,.009,.44,.009,false);const umbrellaCap=mesh(capGeo,umbrellaMat,umbrella,0,.37,0,.38,.115,.38);umbrella.visible=false;
  const lantern=group(body,-.18,.43,.11);box(lantern,metal,0,-.029,0,.071,.12,.071,false);ball(lantern,lampMat,0,-.029,.037,.038,.043,.016,false);lantern.visible=false;
  const unique=new Map(),fading=[];root.traverse(o=>{if(!o.isMesh)return;const original=o.material;if(!unique.has(original))unique.set(original,original.clone());o.material=unique.get(original);fading.push({mesh:o,shadow:o.castShadow});});
  root.visible=false;return {root,body,fading,materials:[...unique.values()],hips,torso,jacket,head,hat,hairCap,scarf,scarfSegments,scarfMotion:createSoftWind({limit:1.0,pressureScale:13,omega:7,damping:.65}),legs,arms,satchel,umbrella,umbrellaCap,umbrellaMotion:createSoftWind({limit:.24,pressureScale:25,omega:4.5,damping:.82}),lantern,shirt:unique.get(shirt),coat:unique.get(coat),umbrellaMat:unique.get(umbrellaMat),base:colors[id%5]};
 });
 const rot=new THREE.Vector3(),wetColor=new THREE.Color(0x434b48);
 function update(v,terrainHeight,buildings,reduced,windAt=null){
  let actual=0;
  for(let i=0;i<models.length;i++){const m=models[i],p=v.residents?.[i];m.root.visible=!!p?.visible;if(!p?.visible)continue;actual++;
   const alpha=p.arrival??1,fade=alpha<.999;for(const mat of m.materials){if(mat.transparent!==fade){mat.transparent=fade;mat.depthWrite=!fade;mat.needsUpdate=true;}mat.opacity=alpha;}for(const o of m.fading)o.mesh.castShadow=o.shadow&&alpha>.5;
   const [x,z]=p.p;let y=terrainHeight([x,z]);
   if(p.distance<.75){const b=buildings[p.building],home=layout.plans[i].home;rot.set(home[0],.09,home[1]).applyQuaternion(b.group.quaternion).add(b.group.position);y=rot.y*(1-smooth(p.distance/.75))+y*smooth(p.distance/.75);}
   m.root.position.set(x,y+.008,z);m.root.rotation.y=p.yaw;
   const walk=p.walking&&!reduced,phase=p.stepPhase??p.gait/.19,ratio=(p.stepLength??p.height*RESIDENT_STEP_HEIGHT)/p.height,pose=walk?residentGaitPose(phase,ratio):null,cycle=phase*Math.PI,stride=walk?Math.sin(cycle):0,wet=p.wet,lean=walk?.06+.02*wet+.07*(p.needs?.fatigue||0):0;
   m.body.position.y=pose?.bodyY??0;m.body.rotation.set(0,0,0);m.torso.rotation.x=lean;m.jacket.rotation.x=lean;
   m.torso.visible=!p.coat;m.jacket.visible=p.coat;m.hat.visible=p.hat;m.scarf.visible=p.scarf;m.umbrella.visible=p.umbrella;m.lantern.visible=p.lantern;
   m.shirt.color.set(m.base).lerp(wetColor,wet*.25);m.coat.color.copy(m.shirt.color).multiplyScalar(p.coat?.86:1);
   for(let j=0;j<2;j++){const s=j===0?1:-1,leg=m.legs[j],arm=m.arms[j];leg.hip.rotation.x=pose?.legs[j].hip??0;leg.knee.rotation.x=pose?.legs[j].knee??0;leg.ankle.rotation.x=pose?.legs[j].ankle??0;arm.a.rotation.x=(j===1&&p.umbrella)?-.82:(j===0&&p.lantern)?-.25:-s*stride*.42;arm.elbow.rotation.x=(j===1&&p.umbrella)?-.7:-.13;arm.sleeve.visible=!p.shortSleeves;arm.forearm.visible=p.shortSleeves;}
   const airflow=windAt?windAt(p.p):[v.atmosphere?.windX??0,v.atmosphere?.windZ??0],[wx,wz]=localWind(airflow[0],airflow[1],p.yaw),u=m.umbrellaMotion.sample(v.seconds,wx,wz,reduced),f=m.scarfMotion.sample(v.seconds,wx,wz,reduced);m.umbrella.rotation.set(u.z,0,-u.x);m.umbrellaCap.rotation.set(u.z*.20,0,-u.x*.20);m.umbrellaCap.scale.y=.115*(1-.35*Math.hypot(u.x,u.z));m.scarfSegments.forEach((g,j)=>{const k=[.6,.33,.22][j];g.rotation.set(-f.z*k,0,f.x*k);});m.head.rotation.y=p.mode==="yielding"&&!reduced?.15:walk?.03*Math.sin(cycle*.5):0;
  }
  return actual;
 }
 return {models,update};
}
