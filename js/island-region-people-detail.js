// Articulated 1.7 m regional occupants. Clothing comes from their actual
// apparel state; the fallback is only for unfinished/current view fixtures.
import * as THREE from "../vendor/three/three.module.js";
import {stepResidentApparel} from "./island-regional-apparel.js?v=0.0.3.0";
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const colors=[0xb9624f,0x546e87,0x93904f,0x796a85,0x578177,0x75583d,0x46645c];
const skins=[0xd9ae88,0xe4c4a8,0xc68d65,0xd6aa84,0xbc8a70,0xa87959,0xe3bfa0];
const cube=new THREE.BoxGeometry(1,1,1),sphere=new THREE.SphereGeometry(1,20,14),cyl=new THREE.CylinderGeometry(1,.93,1,14),cap=new THREE.SphereGeometry(1,24,12,0,Math.PI*2,0,Math.PI/2);
export function createRegionalResidentVisual(scene,agent,terrain){
 const id=Number(agent.id.split("-").at(-1))||1,group=new THREE.Group(),body=new THREE.Group();scene.add(group);group.add(body);
 group.userData.kind="resident";group.scale.setScalar(1.70+(id%7-3)*.018);
 const mats=[],mat=(c,opts={})=>{const m=new THREE.MeshStandardMaterial({color:c,roughness:.87,...opts});mats.push(m);return m;};
 const skin=mat(skins[id%skins.length]),base=colors[id%colors.length],shirt=mat(base),coat=mat(base),pants=mat([0x4b524e,0x565763,0x5c5143][id%3]),hair=mat([0x514135,0x3c342d,0x77614a][id%3]),shoe=mat(0x453e32),sole=mat(0x292a20),button=mat(0x40382e),scarfMat=mat([0xc3a66b,0xab7564,0xbdc2ab][id%3]),umbrellaMat=mat([0x536e7b,0x9c674c,0x48665a][id%3]),bag=mat(0x685446),metal=mat(0x74796e),lamp=mat(0xf9d799,{emissive:0xe5a44b,emissiveIntensity:1.6}),collar=mat(0xd5d0c1),eyes=mat(0x322b27);
 const mesh=(g,m,p,x,y,z,sx,sy,sz,shadow=true)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.castShadow=shadow;o.receiveShadow=true;p.add(o);return o;};
 const box=(p,m,...a)=>mesh(cube,m,p,...a),ball=(p,m,...a)=>mesh(sphere,m,p,...a),cylinder=(p,m,...a)=>mesh(cyl,m,p,...a);
 const pivot=(p,x=0,y=0,z=0)=>{const g=new THREE.Group();p.add(g);g.position.set(x,y,z);return g;};
 ball(body,pants,0,.465,0,.125,.085,.087);const torso=pivot(body),jacket=pivot(body);
 ball(torso,shirt,0,.638,0,.145,.195,.098);ball(jacket,coat,0,.624,0,.165,.216,.114);
 box(torso,collar,0,.756,.094,.090,.042,.012,false);box(jacket,button,0,.63,.114,.009,.30,.008,false);
 for(let j=0;j<4;j++)ball(jacket,button,.013,.535+j*.047,.116,.01,.010,.006,false);
 box(jacket,coat,.099,.56,.093,.077,.075,.037,false);box(jacket,coat,-.099,.56,.093,.077,.075,.037,false);
 cylinder(body,skin,0,.785,0,.045,.070,.046,false);
 const head=pivot(body,0,.885,0);ball(head,skin,0,0,0,.095,.117,.092);
 const hairCap=mesh(cap,hair,head,0,.027,-.006,.101,.10,.099,false);ball(head,hair,0,.016,-.052,.093,.081,.055,false);
 for(const side of [-1,1]){ball(head,skin,side*.093,-.012,0,.016,.027,.019,false);ball(head,eyes,side*.035,.016,.082,.010,.011,.006,false);}
 ball(head,skin,0,-.008,.09,.018,.021,.022,false);box(head,collar,0,-.038,.085,.031,.006,.004,false);
 const hat=pivot(head,0,.069,0);cylinder(hat,coat,0,.044,0,.108,.082,.108,false);cylinder(hat,coat,0,.005,0,.14,.024,.14,false);box(hat,button,0,.022,.11,.19,.015,.012,false);
 const scarf=pivot(body,0,.776,0);cylinder(scarf,scarfMat,0,0,0,.078,.05,.078,false);box(scarf,scarfMat,.052,-.085,.087,.052,.16,.026,false);for(let i=0;i<5;i++)box(scarf,scarfMat,.031+i*.010,-.168,.087,.005,.024,.022,false);
 const legs=[-1,1].map(side=>{const hip=pivot(body,side*.071,.435),knee=pivot(hip,0,-.20);cylinder(hip,pants,0,-.095,0,.051,.20,.055);cylinder(knee,pants,0,-.087,0,.043,.19,.046);ball(knee,shoe,0,-.176,.037,.052,.048,.085);box(knee,sole,0,-.213,.036,.100,.021,.163);return {hip,knee};});
 const arms=[-1,1].map(side=>{const a=pivot(body,side*.158,.738),elbow=pivot(a,0,-.148);a.rotation.z=side*.12;cylinder(a,shirt,0,-.07,0,.046,.151,.047);const winterUpper=cylinder(a,coat,0,-.07,0,.053,.153,.054);const sleeve=cylinder(elbow,shirt,0,-.061,0,.036,.122,.038),coatSleeve=cylinder(elbow,coat,0,-.061,0,.046,.125,.048),forearm=cylinder(elbow,skin,0,-.064,0,.031,.13,.031,false);ball(elbow,skin,0,-.145,0,.034,.042,.032,false);return {a,elbow,winterUpper,sleeve,coatSleeve,forearm};});
 const satchel=pivot(body,0,.59,-.125);box(satchel,bag,0,0,0,.203,.24,.09);box(satchel,bag,0,.053,-.052,.213,.135,.017);box(satchel,metal,0,.015,-.059,.03,.026,.012,false);
 for(const side of [-1,1]){const strap=box(body,bag,side*.107,.641,-.005,.025,.243,.033,false);strap.rotation.x=.18;}
 const umbrella=pivot(arms[1].elbow,0,-.12,.015);const pole=cylinder(umbrella,metal,0,.33,0,.006,.65,.006,false);const umbrellaTop=pivot(umbrella,0,.64,0);mesh(cap,umbrellaMat,umbrellaTop,0,0,0,.38,.115,.38);for(let j=0;j<8;j++){const angle=j*Math.PI/4,rib=box(umbrellaTop,metal,Math.cos(angle)*.185,-.003,Math.sin(angle)*.185,.36,.006,.005,false);rib.rotation.y=-angle;}ball(umbrellaTop,metal,0,.118,0,.013,.016,.013,false);
 const lantern=pivot(arms[0].elbow,0,-.165,.017);cylinder(lantern,metal,0,.013,0,.033,.024,.033,false);cylinder(lantern,lamp,0,-.027,0,.025,.061,.025,false);cylinder(lantern,metal,0,-.066,0,.035,.018,.035,false);for(const x of [-.028,.028])for(const z of [-.027,.027])box(lantern,metal,x,-.028,z,.008,.075,.008,false);
 const wetColor=new THREE.Color(0x414e4a),home=terrain?.buildings?.find(b=>b.cell===agent.home);let fallback=null,disposed=false;
 const inside=(p,a)=>home?Math.abs(p.x-home.x)<home.width*.5-.04&&Math.abs(p.z-home.z)<home.depth*.5-.04:!p.walking&&a.cell===a.home;
 function pose(p,a,s,reduced=false){
  if(!p||!a||disposed){group.visible=false;return;}
  group.position.set(p.x,p.y,p.z);group.rotation.y=p.yaw;group.visible=!!p.alive&&!inside(p,a);
  const i=a.cell,weather=s?.weather??{},dt=Math.max(1,s?.intervalSeconds??60),temp=s?.temp?.[i]??weather.regionalTemp??15,rain=(s?.precipLiquid?.[i]??0)*3600/dt,snow=(s?.precipIce?.[i]??0)*3600/dt;
  // Fully integrated residents always carry their own physical decision.
  const pstate=a.apparel??(fallback=stepResidentApparel(null,0,{airTemp:temp,rainMMH:rain,snowMMH:snow,windSpeed:weather.windSpeed??0,solarAltitude:weather.solar?.altitudeDeg??30,exposed:group.visible}));
  const cycle=(p.distance??0)*2*Math.PI/.73,walk=p.walking&&!reduced,strength=(.65+.35*(a.energy??1))*(1-.2*(pstate.wetness??0)),stride=walk?Math.sin(cycle)*strength:0;
  body.position.y=walk?.011*Math.abs(Math.sin(cycle)):0;body.rotation.z=walk?.022*Math.sin(cycle):0;body.rotation.x=walk?.035+.045*(1-(a.energy??1)):0;
  torso.visible=!pstate.coat;jacket.visible=!!pstate.coat;hat.visible=!!pstate.hat;hairCap.visible=!pstate.hat;scarf.visible=!!pstate.scarf;umbrella.visible=!!pstate.umbrella&&group.visible;lantern.visible=!!pstate.lantern&&group.visible;lamp.emissiveIntensity=1.6*clamp((a.lanternPowerW??0)/2);satchel.visible=true;
  shirt.color.set(base).lerp(wetColor,clamp(pstate.wetness)*.35);coat.color.copy(shirt.color).multiplyScalar(.85);
  for(let j=0;j<2;j++){const sign=j===0?1:-1,leg=legs[j],arm=arms[j];leg.hip.rotation.x=sign*stride*.56;leg.knee.rotation.x=walk?Math.max(0,-sign*stride)*.61:0;arm.a.rotation.x=j===1&&pstate.umbrella?-.72:j===0&&pstate.lantern?-.17:-sign*stride*.40;arm.elbow.rotation.x=j===1&&pstate.umbrella?-1.0:-.13;arm.winterUpper.visible=arm.coatSleeve.visible=!!pstate.coat;arm.sleeve.visible=!pstate.coat&&!pstate.shortSleeves;arm.forearm.visible=!!pstate.shortSleeves;}
  // Equipment remains vertical despite arm articulation.
  umbrella.rotation.x=-arms[1].a.rotation.x-arms[1].elbow.rotation.x-body.rotation.x;umbrella.rotation.z=-arms[1].a.rotation.z+clamp((weather.windSpeed??0)/100,0,.10);lantern.rotation.x=-arms[0].a.rotation.x-arms[0].elbow.rotation.x;
  head.rotation.y=walk?.035*Math.sin(cycle*.5):0;
 }
 function dispose(){if(disposed)return;disposed=true;scene.remove(group);for(const m of mats)m.dispose();}
 return {group,pose,dispose};
}
