import * as THREE from "../vendor/three/three.module.js";
import {EXIT_LENGTH,EXIT_INSET} from "./island-residents.js?v=residents-1";
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=v=>{v=C(v);return v*v*(3-2*v);};
export function createPeople(scene,layout){
 const cube=new THREE.BoxGeometry(1,1,1),sphere=new THREE.SphereGeometry(1,12,8),cyl=new THREE.CylinderGeometry(1,1,1,9),capGeo=new THREE.SphereGeometry(1,16,8,0,Math.PI*2,0,Math.PI/2);
 const material=(c,opts={})=>new THREE.MeshStandardMaterial({color:c,roughness:.84,...opts});
 const shoes=material(0x3c413b),metal=material(0x666a62),wood=material(0x8a785f),rail=material(0x6e6451),roof=material(0x84918a),lampMat=material(0xf9d799,{emissive:0xffcc77,emissiveIntensity:1.2}),bag=material(0x685446);
 function mesh(g,m,p,x,y,z,sx,sy,sz,shadow=true){const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.castShadow=shadow;o.receiveShadow=true;p.add(o);return o;}
 const box=(p,m,x,y,z,sx,sy,sz,shadow=true)=>mesh(cube,m,p,x,y,z,sx,sy,sz,shadow);
 const ball=(p,m,x,y,z,sx,sy,sz,shadow=true)=>mesh(sphere,m,p,x,y,z,sx,sy,sz,shadow);
 const group=(p,x=0,y=0,z=0)=>{const g=new THREE.Group();g.position.set(x,y,z);p.add(g);return g;};
 const bridges=layout.exits.map(e=>{
  const g=group(scene,e.x,.055,e.z);g.rotation.y=e.dir===1?0:Math.PI;
  // Short, low timber gangway to the covered boundary crossing. Nothing
  // pretends that an off-island worker is physically falling into the void.
  const length=EXIT_LENGTH+EXIT_INSET,center=(EXIT_LENGTH-EXIT_INSET)/2;
  box(g,wood,center,-.024,0,length,.048,.43);
  for(let i=0;i<10;i++)box(g,wood,-EXIT_INSET+(i+.5)*length/10,.005,0,length/10-.007,.017,.43,false);
  for(const side of [-1,1]){
   for(let i=0;i<4;i++)box(g,rail,-EXIT_INSET+.07+i*.35,.12,side*.23,.033,.25,.033);
   box(g,rail,center,.21,side*.23,length,.025,.025);
   box(g,rail,EXIT_LENGTH-.055,.245,side*.23,.038,.49,.039);
  }
  box(g,roof,EXIT_LENGTH-.075,.50,0,.26,.045,.56);
  return {g,e,deck:.055};
 });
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
  const scarf=group(body,0,.776,0);mesh(cyl,scarfMat,scarf,0,0,0,.078,.048,.078,false);box(scarf,scarfMat,.052,-.085,.087,.055,.16,.026,false);scarf.visible=false;
  const legs=[-1,1].map(side=>{const hip=group(body,side*.069,.435,0),knee=group(hip,0,-.20,0);mesh(cyl,pants,hip,0,-.095,0,.050,.20,.055);mesh(cyl,pants,knee,0,-.087,0,.042,.19,.045);box(knee,shoes,0,-.184,.035,.086,.074,.142);return {hip,knee};});
  const arms=[-1,1].map(side=>{const a=group(body,side*.158,.738,0),elbow=group(a,0,-.148,0);a.rotation.z=side*.10;mesh(cyl,shirt,a,0,-.07,0,.045,.15,.047);const sleeve=mesh(cyl,coat,elbow,0,-.061,0,.035,.12,.037);const forearm=mesh(cyl,skin,elbow,0,-.065,0,.030,.13,.031,false);ball(elbow,skin,0,-.145,0,.034,.042,.032,false);return {a,elbow,sleeve,forearm};});
  const satchel=group(body,0,.59,-.125);box(satchel,bag,0,0,0,.205,.242,.090);box(satchel,metal,0,.015,-.05,.028,.026,.012,false);
  const umbrella=group(body,.19,.84,.11);mesh(cyl,metal,umbrella,0,.15,0,.009,.44,.009,false);mesh(capGeo,umbrellaMat,umbrella,0,.37,0,.38,.115,.38);umbrella.visible=false;
  const lantern=group(body,-.18,.43,.11);box(lantern,metal,0,-.029,0,.071,.12,.071,false);ball(lantern,lampMat,0,-.029,.037,.038,.043,.016,false);lantern.visible=false;
  root.visible=false;return {root,body,hips,torso,jacket,head,hat,hairCap,scarf,legs,arms,satchel,umbrella,lantern,shirt,coat,umbrellaMat,base:colors[id%5]};
 });
 const rot=new THREE.Vector3(),wetColor=new THREE.Color(0x434b48);
 function update(v,terrainHeight,buildings,reduced){
  let actual=0;
  for(let i=0;i<models.length;i++){const m=models[i],p=v.residents?.[i];m.root.visible=!!p?.visible;if(!p?.visible)continue;actual++;
   const [x,z]=p.p,e=bridges[p.exit===-1?0:1].e,deck=bridges[p.exit===-1?0:1].deck,along=(x-e.x)*e.dir,edge=along>=-EXIT_INSET&&Math.abs(z-e.z)<.24;
   let y=edge?Math.max(terrainHeight([x,z]),deck):terrainHeight([x,z]);
   if(p.distance<.75){const b=buildings[p.building],home=layout.plans[i].home;rot.set(home[0],.09,home[1]).applyQuaternion(b.group.quaternion).add(b.group.position);y=rot.y*(1-smooth(p.distance/.75))+y*smooth(p.distance/.75);}
   m.root.position.set(x,y+.008,z);m.root.rotation.y=p.yaw;
   const walk=p.walking&&!reduced,cycle=p.gait/.38*2*Math.PI,stride=walk?Math.sin(cycle):0,wet=p.wet;
   m.body.position.y=walk?.014*Math.abs(Math.sin(cycle)):0;m.body.rotation.z=walk?.032*Math.sin(cycle):0;m.body.rotation.x=walk?.08+.02*wet:0;
   m.torso.visible=!p.coat;m.jacket.visible=p.coat;m.hat.visible=p.hat;m.scarf.visible=p.scarf;m.umbrella.visible=p.umbrella;m.lantern.visible=p.lantern;
   m.shirt.color.set(m.base).lerp(wetColor,wet*.25);m.coat.color.copy(m.shirt.color).multiplyScalar(p.coat?.86:1);
   for(let j=0;j<2;j++){const s=j===0?1:-1,leg=m.legs[j],arm=m.arms[j];leg.hip.rotation.x=s*stride*.58;leg.knee.rotation.x=walk?Math.max(0,-s*stride)*.62:0;arm.a.rotation.x=(j===1&&p.umbrella)?-.82:(j===0&&p.lantern)?-.25:-s*stride*.42;arm.elbow.rotation.x=(j===1&&p.umbrella)?-.7:-.13;arm.sleeve.visible=!p.shortSleeves;arm.forearm.visible=p.shortSleeves;}
   m.umbrella.rotation.z=(v.weatherNow.wind||0)*.10;m.head.rotation.y=walk?.03*Math.sin(cycle*.5):0;
  }
  return actual;
 }
 return {models,bridges,update};
}
