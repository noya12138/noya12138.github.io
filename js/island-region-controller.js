// Separate opt-in region controller. Legacy layouts use their original module.
import {createRegionRenderer} from "./island-region-render.js?v=region-1";
const el=id=>document.getElementById(id),toggle=el("view-switch"),cover=document.querySelector(".cover"),island=el("island-view"),canvas=el("island-canvas"),dashboard=el("world-page"),open=el("world-open"),back=el("world-back"),reset=el("orbit-reset"),loader=el("view-load-status"),loadText=el("view-load-label"),saveStatus=el("save-status"),reduced=matchMedia("(prefers-reduced-motion: reduce)");
const settingsFields={season:el("season-select"),weather:el("weather-select"),intensity:el("intensity-select"),time:el("time-select")};
const habitatNames=["Meadow","Woodland","Dry grass","Riparian","Wetland","Open water","Rock","Settlement","Path"],landformNames=["Plain","Hill","Ridge","Slope","Gully","Channel","Lake","Wetland","Floodplain","Shore"];
const n=(v,d=1)=>Number.isFinite(v)?new Intl.NumberFormat("en",{maximumFractionDigits:d}).format(v):"—";
const exp=v=>Number.isFinite(v)?v.toExponential(2):"—";
let worker=null,scene=null,terrain=null,snap=null,busy=false,active=false,loading=false,paused=reduced.matches,ready=false,fault=false,queue=[],serial=0,raf=0,timer=0,drag=null,selected=null,force="observe",pendingForce="observe",lastSaveRequested=-1;
function records(node,rows){if(!node)return;node.replaceChildren(...rows.map(([a,b])=>{const row=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=a;dd.textContent=b;row.append(dt,dd);return row;}));}
function send(msg){if(!worker)return;busy=true;canvas.dataset.simulationRunning=msg.kind==="step"?"computing":paused?"paused":"ready";worker.postMessage({...msg,id:++serial});updateStatus();}
function enqueue(msg){
 if(msg.kind==="configure"){const last=queue.findIndex(q=>q.kind==="configure");if(last>=0){queue[last].settings={...queue[last].settings,...msg.settings};return;}}
 if(msg.kind==="save"&&queue.some(q=>q.kind==="save"))return;
 if(queue.length>=12){el("influence-status").textContent="Wait for the current interval.";return;}queue.push(msg);pump();
}
function pump(){clearTimeout(timer);if(!worker||!ready||busy||fault)return;if(queue.length){send(queue.shift());return;}if(active&&!paused&&!document.hidden){timer=setTimeout(()=>{if(active&&!paused&&!document.hidden&&!busy&&!fault)send({kind:"step",dt:60});},250);}else canvas.dataset.simulationRunning="paused";}
function loaderState(show,text="Loading 3D…"){loader.hidden=!show;loader.dataset.state=show?"loading":"idle";loadText.textContent=text;toggle.setAttribute("aria-busy",String(show));}
function showSave(r){saveStatus.textContent=r.message;saveStatus.parentElement.dataset.state=r.ok===false?"warning":"saved";}
function start(){if(worker)return;loading=true;loaderState(true,"Preparing 109,991 physical cells…");worker=new Worker(new URL("./island-region-worker.js?v=region-1",import.meta.url),{type:"module"});canvas.dataset.simulationThread="worker";
 worker.onmessage=({data})=>{
  if(data.kind==="ready"){terrain=data.terrain;snap=data.snapshot;ready=true;loading=false;loaderState(false);canvas.dataset.regionReady="true";showSave({message:data.saveStatus});if(active){mount();showWorld(true);}sync();}
  else if(data.kind==="snapshot"){snap=data.snapshot;scene?.update(snap);sync();}
  else if(data.kind==="save"){showSave(data);}
  else if(data.kind==="error"){fault=true;paused=true;loaderState(false);el("region-run-status").textContent="Solver stopped: "+data.message;canvas.dataset.regionError=data.message;console.error("Regional solver:",data.message);}
  else if(data.kind==="idle"){busy=false;updateStatus();pump();}
 };
 worker.onerror=e=>{fault=true;paused=true;loading=false;loaderState(false);el("region-run-status").textContent="Worker stopped: "+e.message;canvas.dataset.regionError=e.message;console.error(e);};
 send({kind:"init"});
}
function mount(){if(scene||!terrain)return;try{scene=createRegionRenderer(canvas,terrain,{reducedMotion:()=>reduced.matches});scene.update(snap);scene.resize();scene.render();}catch(e){fault=true;loaderState(false);canvas.dataset.regionError=e.message;el("region-run-status").textContent="WebGL unavailable: "+e.message;console.error(e);}}
function frame(now){if(!active||!scene)return;scene.render(now);if(!reduced.matches)raf=requestAnimationFrame(frame);}
function showWorld(value){active=value;toggle.setAttribute("aria-pressed",String(value));toggle.setAttribute("aria-label",value?"Switch to 2D view":"Switch to 3D view");cover.hidden=value;island.hidden=!value;document.body.classList.toggle("world-mode",value);if(value){if(!worker)start();if(ready)mount();if(scene){scene.resize();cancelAnimationFrame(raf);raf=requestAnimationFrame(frame);}pump();}else{closePanel();cancelAnimationFrame(raf);clearTimeout(timer);if(ready&&snap&&lastSaveRequested!==snap.time){lastSaveRequested=snap.time;enqueue({kind:"save"});}}}
toggle.addEventListener("click",()=>showWorld(!active));
function panel(value){dashboard.hidden=!value;document.body.classList.toggle("world-page-open",value);open.setAttribute("aria-expanded",String(value));scene?.resize();if(reduced.matches)scene?.render();}
function closePanel(){panel(false);}
open.addEventListener("click",()=>panel(dashboard.hidden));back.addEventListener("click",closePanel);
for(const tab of document.querySelectorAll("[data-station-tab]"))tab.addEventListener("click",()=>{const name=tab.dataset.stationTab;for(const t of document.querySelectorAll("[data-station-tab]")){const a=t===tab;t.setAttribute("aria-selected",String(a));t.tabIndex=a?0:-1;}for(const t of document.querySelectorAll("[data-station-panel]"))t.hidden=t.dataset.stationPanel!==name;});
for(const tab of document.querySelectorAll("[data-eco-tab]"))tab.addEventListener("click",()=>{const name=tab.dataset.ecoTab;for(const t of document.querySelectorAll("[data-eco-tab]")){const a=t===tab;t.setAttribute("aria-selected",String(a));t.tabIndex=a?0:-1;}for(const t of document.querySelectorAll("[data-eco-page]"))t.hidden=t.dataset.ecoPage!==name;});
function makeRecords(parent,id,title){const section=document.createElement("section");section.className="world-card";const h=document.createElement("h2");h.textContent=title;const dl=document.createElement("dl");dl.id=id;dl.className="station-records";section.append(h,dl);parent.append(section);}
const observe=el("panel-observe");observe.replaceChildren();makeRecords(observe,"region-overview","Regional landscape");
const runCard=document.createElement("section");runCard.className="world-card";runCard.innerHTML='<h2>Physical clock</h2><p id="region-run-status" class="world-card-note">Preparing regional world</p><div class="region-buttons"><button class="world-apply" id="region-pause" type="button">Pause</button><button class="world-apply" id="region-step" type="button">Step 60 s</button><button class="world-apply" id="region-save" type="button">Save</button></div>';observe.append(runCard);makeRecords(observe,"region-inspect","Inspection · select a cell");
for(const [id,title] of [["eco-water","Water and drainage"],["eco-soil","Soil and terrain"],["eco-life","Living stocks"],["eco-built","Settlement"],["eco-ledger","Conserved accounts"]])makeRecords(el(id),"region-"+id,title);
const regionLink=document.querySelector(".island-caption .regional-link");if(regionLink){regionLink.href="?layout=mosaic";regionLink.textContent="Previous island";}el("world-page-title").textContent="Regional station";document.querySelector("#panel-climate .world-card-note").textContent="Physical seconds · no skipped solver intervals";el("climate-detail").textContent="Regional atmospheric boundary";
function updateStatus(){const node=el("region-run-status");if(!node||fault)return;const p=snap?.performance?.totalMs,speed=p&&snap?.time?60/(p/1000):null;node.textContent=busy?"Computing a complete physical interval…":paused?"Paused at a verified interval":speed?"Running · last interval "+n(speed,1)+"× real time":"Ready · deterministic physical time";el("region-pause").textContent=paused?"Resume":"Pause";el("region-step").disabled=busy||!ready;el("region-save").disabled=!ready;}
function sync(){
 if(!snap||!terrain)return;const s=snap,v=s.weather,m=s.metrics,c=v.calendar;
 el("overview-date").textContent=c.date;el("overview-clock").textContent=c.clock;el("overview-season").textContent=c.season+" · "+v.name;el("station-temp").textContent=n(m.temperature,1)+" °C";el("climate-detail").textContent=v.name+" · measured column mean";document.body.dataset.stationTone=v.solar.cosZenith<.08?"night":"day";
 for(const [k,node] of Object.entries(settingsFields))if(node.value!==v.setting[k])node.value=v.setting[k];
 records(el("region-overview"),[["Area",n(terrain.areaM2/10000,3)+" ha"],["Resolution","1 × 1 m"],["Active cells",n(terrain.count,0)],["Relief",n(terrain.stats.minElevation)+"–"+n(terrain.stats.maxElevation)+" m"],["Lake basin",n(terrain.stats.lakeArea,0)+" m²"],["Physical time",n(s.time,0)+" s"]]);
 records(el("region-eco-water"),[["Surface water",n(m.surfaceWaterKg/1000,1)+" m³"],["Flooded cells",n(m.flooded,0)],["Latest rain",n(m.rainKg,2)+" kg"],["Latest snow",n(m.snowKg,2)+" kg"],["Infiltration",n(s.flow?.infiltrationKg)+" kg"],["Runoff",n(s.flow?.surface?.runoffKg)+" kg"],["Resolved / proposal",Number.isFinite(s.flow?.surface?.limitedFraction)?n(s.flow.surface.limitedFraction*100,1)+"%":"—"]]);
 records(el("region-eco-soil"),[["Root-zone water",n(m.soilWaterKg/1000)+" m³"],["Gullies",n(terrain.stats.landformCounts[4],0)+" m²"],["Wetlands",n(terrain.stats.landformCounts[7],0)+" m²"],["Hydraulic grid","1 m shared faces"]]);
 records(el("region-eco-life"),[["Plant carbon",n(m.plantC)+" kg C"],["Litter carbon",n(m.litterC)+" kg C"],["Physical tree beams",n(terrain.trees.length,0)],["Canopy deflection",n(s.mechanics?.maxDeflection??0,4)+" m"]]);
 records(el("region-eco-built"),[["Buildings",n(terrain.buildings.length,0)],["Walkable route",n(terrain.stats.roadLength,0)+" m"],["Building footprint","6 × 7 m"]]);
 records(el("region-eco-ledger"),[["Audit",s.audit.ok?"Passed":"Outside tolerance"],...Object.entries(s.audit.conserved).map(([k,a])=>[k,exp(a.residual)+(k==="energy"?" J":k.startsWith("momentum")?" kg m/s":" kg")]),["Geometry energy",exp(s.audit.physical.gravityError)+" J"],["Kinetic energy",exp(s.audit.physical.kineticError)+" J"]]);
 records(el("climate-records"),[["Wind",n(v.windSpeed)+" m/s"],["Regional humidity",n(v.regionalRH*100)+"%"],["Cloud water + ice",n(m.cloudKg)+" kg"],["Solar altitude",n(v.solar.altitudeDeg)+"°"],["Cloud base display","Vertically compressed"]]);
 if(selected!==null)inspect(selected);updateStatus();if(reduced.matches)scene?.render();
}
function inspect(i){selected=i;if(!snap||!terrain)return;const p=terrain.cellGrid[i],x=p%terrain.width+.5-terrain.width/2,z=Math.floor(p/terrain.width)+.5-terrain.height/2;
 records(el("region-inspect"),[["Cell",String(i)],["Position",n(x,1)+", "+n(z,1)+" m"],["Habitat",habitatNames[terrain.habitat[i]]],["Landform",landformNames[terrain.landform[i]]],["Elevation",n(terrain.elevation[i],2)+" m"],["Water",n(snap.water[i]*1000,2)+" mm"],["Ice",n(snap.ice[i]*1000,2)+" mm"],["Root water",n(snap.rootWater[i],2)+" kg"],["Plant carbon",n(snap.plant[i],3)+" kg C"],["Air temperature",n(snap.temp[i],2)+" °C"]]);
}
for(const [k,node] of Object.entries(settingsFields))node.addEventListener("change",()=>enqueue({kind:"configure",settings:{[k]:node.value}}));
el("region-pause").onclick=()=>{paused=!paused;updateStatus();pump();};
el("region-step").onclick=()=>{paused=true;enqueue({kind:"step",dt:60});};
el("region-save").onclick=()=>enqueue({kind:"save"});
function setForce(name){force=name;pendingForce=name;el("world-entry-label").textContent=name==="observe"?"World":name;el("world-cancel").hidden=name==="observe";el("world-entry").dataset.armed=String(name!=="observe");for(const b of document.querySelectorAll("[data-force]"))b.setAttribute("aria-pressed",String(b.dataset.force===name));el("strength-row").hidden=name==="observe";el("world-apply").hidden=true;el("influence-status").textContent=name==="observe"?"Select a point to inspect.":"Select a point on the island to apply "+name+".";canvas.style.cursor=name==="observe"?"grab":"crosshair";}
for(const b of document.querySelectorAll("[data-force]")){if(b.dataset.force==="stone"){b.disabled=true;b.title="Regional solid-body module not yet present";}else b.onclick=()=>setForce(b.dataset.force);}
el("world-cancel").onclick=()=>setForce("observe");
reset.onclick=()=>{scene?.reset();reset.textContent="+32°";scene?.render();};
canvas.addEventListener("wheel",e=>{if(!scene||e.ctrlKey||e.metaKey)return;e.preventDefault();const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1);scene.setZoom(scene.zoom*Math.exp(-clamp(pixels,-500,500)*.0018));if(reduced.matches)scene.render();},{passive:false});
function clamp(x,a,b){return Math.min(b,Math.max(a,x));}
canvas.addEventListener("pointerdown",e=>{if(!scene)return;drag={x:e.clientX,y:e.clientY,a:scene.angle,moved:false,pan:e.button===2||e.shiftKey};canvas.setPointerCapture(e.pointerId);});
canvas.addEventListener("pointermove",e=>{if(!drag||!scene)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>4)drag.moved=true;if(!drag.moved)return;if(drag.pan){scene.pan(dx,dy);drag.x=e.clientX;drag.y=e.clientY;}else{const a=scene.orbit(drag.a+dx*.32);reset.textContent=(a>0?"+":"")+Math.round(a)+"°";}if(reduced.matches)scene.render();});
canvas.addEventListener("pointerup",e=>{if(!drag)return;const moved=drag.moved;drag=null;if(moved||e.button===2)return;const id=scene?.pick(e.clientX,e.clientY);if(id!==null&&id!==undefined){inspect(id);if(force!=="observe"){enqueue({kind:"influence",force,cell:id,strength:Number(el("influence-strength").value)});setForce("observe");}}});
canvas.addEventListener("pointercancel",()=>drag=null);canvas.addEventListener("contextmenu",e=>e.preventDefault());
canvas.addEventListener("keydown",e=>{if(!scene)return;if(["+","=","-","Home","ArrowLeft","ArrowRight"].includes(e.key)){e.preventDefault();if(e.key==="Home")reset.click();else if(e.key==="+"||e.key==="=")scene.setZoom(scene.zoom*1.15);else if(e.key==="-")scene.setZoom(scene.zoom/1.15);else{const a=scene.orbit(scene.angle+(e.key==="ArrowLeft"?-5:5));reset.textContent=(a>0?"+":"")+Math.round(a)+"°";}scene.render();}});
window.addEventListener("resize",()=>{scene?.resize();if(reduced.matches)scene?.render();});document.addEventListener("visibilitychange",()=>{if(document.hidden){clearTimeout(timer);if(ready)enqueue({kind:"save"});}else pump();});window.addEventListener("pagehide",()=>{if(ready&&!busy)send({kind:"save"});});
reduced.addEventListener("change",()=>{paused=reduced.matches;if(!paused&&active){cancelAnimationFrame(raf);raf=requestAnimationFrame(frame);}pump();});
if(new URLSearchParams(location.search).get("view")==="3d")showWorld(true);
