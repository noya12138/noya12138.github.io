import {ISLAND_VERSION} from "./island-version.js?v=0.1.11.1";
const versionLabel=document.getElementById("island-version");if(versionLabel)versionLabel.textContent=ISLAND_VERSION;
import {toPhysicalVelocity,fieldFractionX,fieldFractionZ,TIME_RATES,toMeters} from "./island-core.js?v=0.1.11.1";
import {ecologyPages,localRecords,soilProfileRecords,duckRecords,subjectRecords,residentActivitySummary,residentHouseholdRecords,number,percent,record} from "./island-station.js?v=0.1.11.1";
import {buildFieldGrid,gridAt} from "./island-performance.js?v=0.1.11.1";
// World view controller: DOM input and read-only simulation snapshots.
// Three.js is loaded only when the 3D view is requested. No legacy Canvas2D renderer.
import {REFUGE,forceLabels,clamp,allowedWeather,seasonLabel,weatherLabel,mixHex,treeSpecs,buildingZones,dist,itemTypes,trailZ,pondFactor,puddles,terrainHeight} from "./island-world.js?v=0.1.11.1";
import {soilProfileAt} from "./island-soil-profile.js?v=0.1.11.1";
import {createIslandSave} from "./island-save.js?v=0.1.11.1";
import {createSolverClient} from "./island-solver-client.js?v=0.1.11.1";
{
      const toggle = document.getElementById("view-switch");
      const cover = document.querySelector(".cover");
      const island = document.getElementById("island-view");
      const canvas = document.getElementById("island-canvas");
      const dashboard=document.getElementById("world-page"),worldEntry=document.getElementById("world-entry"),worldOpen=document.getElementById("world-open"),worldBack=document.getElementById("world-back"),worldApply=document.getElementById("world-apply"),worldCancel=document.getElementById("world-cancel"),entryLabel=document.getElementById("world-entry-label");
      // A cached pre-sidebar document may still contain a native dialog.
      // Treat its open state separately from the current hidden aside.
      const legacyDialog=dashboard.tagName==="DIALOG",dashboardIsOpen=()=>legacyDialog?dashboard.open:!dashboard.hidden;
      const seasonSelect=document.getElementById("season-select"),weatherSelect=document.getElementById("weather-select"),intensitySelect=document.getElementById("intensity-select"),timeSelect=document.getElementById("time-select"),climateDetail=document.getElementById("climate-detail");

const reduced=matchMedia("(prefers-reduced-motion: reduce)");
let active=false,loading=false,gpu=null,raf=0,influenceMode="observe",pendingForce="observe",inspectionHit=null,inspectPoint=null,hoverItem=null,lifeUiAt=-100,worldStyleKey="",aimPoint=null;
let orbitAngle=null,orbitHome=0,orbitDrag=null,suppressPointerClick=false;
const orbitReset=document.getElementById("orbit-reset"),timeRateButton=document.getElementById("time-rate");
function setViewAngle(value){
  orbitAngle=clamp(Number.isFinite(Number(value))?Number(value):orbitHome,-80,80);
  if(orbitReset){const rounded=Math.round(orbitAngle);orbitReset.textContent=(rounded>0?"+":rounded<0?"−":"")+Math.abs(rounded)+"°";orbitReset.setAttribute("aria-label","View angle "+rounded+" degrees. Reset to initial view.");}
  hoverItem=null;aimPoint=null;inspectPoint=pointForHit(inspectionHit)||null;
  if(gpu){gpu.setOrbit(orbitAngle);paint();}
}
orbitReset?.addEventListener("click",()=>{gpu?.resetZoom();setViewAngle(orbitHome);});
const initialSeed=(Math.random()*4294967296)>>>0;let simulation=null;
let storage=null;try{storage=window.localStorage;}catch{}
const saves=createIslandSave(storage),saveStatus=document.getElementById("save-status");
let saveAt=0,savePending=false,queuedSave=false,solverFault=false,workerReady=false;
let requestedTimeMode=null,climatePending=0;
function saveWorld(force=false){
 if(!workerReady||solverFault)return;
 if(savePending){queuedSave=queuedSave||force;return;}
 savePending=true;saveAt=performance.now();
 simulation.saveEncoded().then(({encoded,revision})=>{
  const result=saves.commitEncoded(encoded,revision,{force});
  if(result.message){saveStatus.textContent=result.message;saveStatus.parentElement.dataset.state=result.ok?"saved":"warning";}
 }).catch(err=>{saveStatus.textContent="Autosave failed · previous save retained";saveStatus.parentElement.dataset.state="warning";console.warn("Island save failed",err);}).finally(()=>{
  savePending=false;if(queuedSave){queuedSave=false;saveWorld(true);}
 });
}
function reportSolverState(){
 if(!workerReady)return;
 const d=simulation.diagnostics();canvas.dataset.simulationThread="worker";canvas.dataset.solverRunning=String(d.running);canvas.dataset.solverStepMs=String(d.stepMs);canvas.dataset.solverLagMs=String(d.lagMs);canvas.dataset.solverSnapshots=String(d.snapshots);canvas.dataset.solverViewPending=String(d.viewPending);canvas.dataset.solverTick=String(view?.core?.clock?.tick??view?.stepCount??0);
}
function solverError(err){
 if(solverFault)return;solverFault=true;canvas.dataset.solverError=String(err?.message||err);saveStatus.textContent="Solver stopped · previous save retained";saveStatus.parentElement.dataset.state="warning";
 gpu?.dispose();gpu=null;failure(err);
}
let view=null,{seconds,solarPhase,daylight,nightMix,twilight,airTemperature,seasonName,weatherName,weatherNow,duckPos,duckEnergy,duckFull,duckWet,duckFeels,duckAlarm,held,worldItems,fieldCells}={seconds:0,worldItems:[],fieldCells:[],duckPos:[0,0]};
let fieldLookup=buildFieldGrid(fieldCells);
function syncView(){const next=simulation?.snapshot();if(!next||next===view)return;const priorField=fieldCells;view=next;({seconds,solarPhase,daylight,nightMix,twilight,airTemperature,seasonName,weatherName,weatherNow,duckPos,duckEnergy,duckFull,duckWet,duckFeels,duckAlarm,held,worldItems,fieldCells}=view);if(fieldCells!==priorField)fieldLookup=buildFieldGrid(fieldCells);}
function localEnv(p){
  const i=Math.round(fieldFractionX(p[0])),j=Math.round(fieldFractionZ(p[1])),direct=gridAt(fieldLookup,i,j);if(direct)return direct;
  let best=fieldCells[0],d=Infinity;for(let di=-2;di<=2;di++)for(let dj=-2;dj<=2;dj++){const c=gridAt(fieldLookup,i+di,j+dj);if(c){const q=dist(p,c.p);if(q<d){best=c;d=q;}}}return best;
}

const findGroundItem=id=>worldItems.find(o=>o.id===id);
      const actionLabel=document.getElementById("island-action"),influenceStatus=document.getElementById("influence-status"),influenceStrength=document.getElementById("influence-strength");
      const forceButtons=Array.from(document.querySelectorAll("[data-force]"));
      const meters=Object.fromEntries(["duck-energy","duck-full","duck-water"].map(k=>[k,{meter:document.getElementById(k+"-meter"),value:document.getElementById(k+"-value")} ]));
      function setMeter(key,ratio){const value=Math.round(clamp(ratio,0,1)*100),m=meters[key];if(m.meter.value!==value)m.meter.value=value;if(m.value.textContent!==value+"%")m.value.textContent=value+"%";}

const stationTabs=Array.from(document.querySelectorAll("[data-station-tab]")),stationPanels=Array.from(document.querySelectorAll("[data-station-panel]"));
let stationTab="observe";
function selectStationTab(name,{focus=false}={}){
  if(!stationTabs.length||!stationTabs.some(t=>t.dataset.stationTab===name))return;
  if(name!=="influence"&&influenceMode!=="observe")cancelInfluence();
  stationTab=name;
  for(const t of stationTabs){const on=t.dataset.stationTab===name;t.setAttribute("aria-selected",String(on));t.tabIndex=on?0:-1;if(on&&focus)t.focus({preventScroll:true});}
  for(const panel of stationPanels)panel.hidden=panel.dataset.stationPanel!==name;
  stationPanels.find(p=>p.dataset.stationPanel===name).scrollTop=0;if(name==="ecology")document.getElementById("eco-content").scrollTop=0;updateClimateUI();updateLifeUI(true);paint();
}
for(const t of stationTabs){t.addEventListener("click",()=>selectStationTab(t.dataset.stationTab));t.addEventListener("keydown",e=>{const i=stationTabs.indexOf(t);let n=e.key==="ArrowRight"?(i+1)%stationTabs.length:e.key==="ArrowLeft"?(i+stationTabs.length-1)%stationTabs.length:e.key==="Home"?0:e.key==="End"?stationTabs.length-1:-1;if(n>=0){e.preventDefault();selectStationTab(stationTabs[n].dataset.stationTab,{focus:true});}});}
const stationTemp=document.getElementById("station-temp"),stationWeatherSymbol=document.getElementById("station-weather-symbol");
const stationWeatherGlyphs={"clear":"<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2\"/>","cloudy":"<path d=\"M6 17a4.5 4.5 0 0 1-.5-9A5.5 5.5 0 0 1 16 7a5 5 0 0 1 1 10Z\"/>","rain":"<path d=\"M6 13a4 4 0 0 1 .8-7.9A5 5 0 0 1 16.3 6a3.5 3.5 0 0 1 .7 7H6m2 3-1 3m5-3-1 4m5-4-1 3\"/>","snow":"<path d=\"M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9 5l3 3 3-3m-6 14 3-3 3 3M5 11l4-1-1-4m11 7-4 1 1 4M5 13l4 1-1 4m11-7-4-1 1-4\"/>","fog":"<path d=\"M6 17a4.5 4.5 0 0 1-.5-9A5.5 5.5 0 0 1 16 7a5 5 0 0 1 1 10Z\"/>","wind":"<path d=\"M3 8h12a2.5 2.5 0 1 0-2.5-2.5M3 12h16a2 2 0 1 1-2 2M3 16h8a2 2 0 1 1-2 2\"/>","storm":"<path d=\"M6 13a4 4 0 0 1 .8-7.9A5 5 0 0 1 16.3 6a3.5 3.5 0 0 1 .7 7H6m2 3-1 3m5-3-1 4m5-4-1 3\"/>","night":"<path d=\"M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z\"/>"};
let stationGlyph="";
const stationReadout=(el,value)=>{if(el&&el.textContent!==value)el.textContent=value;};

// Metric nodes are stable: live simulation values update text without
// rebuilding the panel, losing focus or reopening collapsed records.
const recordCache=new WeakMap();
function textNode(tag,cls,value=""){const el=document.createElement(tag);if(cls)el.className=cls;el.textContent=value;return el;}
function renderRecords(list,rows){
  if(!list)return;
  const key=rows.map(r=>r.id).join("|");let cache=recordCache.get(list);
  if(!cache||cache.key!==key){list.replaceChildren();const nodes=new Map();
    for(const r of rows){const line=document.createElement("div"),dt=textNode("dt","",r.label),dd=document.createElement("dd"),value=textNode("span","station-number"),unit=textNode("span","station-unit");line.dataset.metric=r.id;dd.append(value,unit);line.append(dt,dd);list.append(line);nodes.set(r.id,{value,unit});}
    cache={key,nodes};recordCache.set(list,cache);
  }
  for(const r of rows){const n=cache.nodes.get(r.id);stationReadout(n.value,r.value);const unit=r.value==="—"?"":r.unit;stationReadout(n.unit,unit?" "+unit:"");n.unit.hidden=!unit;}
}
const ecoTabs=Array.from(document.querySelectorAll("[data-eco-tab]")),ecoPanels=Array.from(document.querySelectorAll("[data-eco-page]"));let ecoTab="water";
const ecoGroupCache=new WeakMap();
function renderEcology(){if(!view)return;
  const panel=ecoPanels.find(p=>p.dataset.ecoPage===ecoTab);if(!panel)return;
  const groups=ecologyPages(view)[ecoTab]||[];let lists=ecoGroupCache.get(panel);
  if(!lists){lists=groups.map(g=>{const parent=document.createElement(g.advanced?"details":"section");parent.className=g.advanced?"station-details":"station-section";if(g.advanced)parent.name="eco-"+ecoTab+"-records";const label=textNode(g.advanced?"summary":"h3","",g.title),list=document.createElement("dl");list.className="station-records";parent.append(label,list);panel.append(parent);return list;});ecoGroupCache.set(panel,lists);}
  groups.forEach((g,i)=>renderRecords(lists[i],g.rows));
}
function selectEcoTab(name,{focus=false}={}){
 if(!ecoTabs.some(t=>t.dataset.ecoTab===name))return;
 ecoTab=name;for(const t of ecoTabs){const on=t.dataset.ecoTab===name;t.setAttribute("aria-selected",String(on));t.tabIndex=on?0:-1;if(on&&focus)t.focus({preventScroll:true});}
 for(const p of ecoPanels)p.hidden=p.dataset.ecoPage!==name;
 document.getElementById("eco-content").scrollTop=0;renderEcology();
}
for(const t of ecoTabs){t.addEventListener("click",()=>selectEcoTab(t.dataset.ecoTab));t.addEventListener("keydown",e=>{const i=ecoTabs.indexOf(t),n=e.key==="ArrowRight"?(i+1)%ecoTabs.length:e.key==="ArrowLeft"?(i+ecoTabs.length-1)%ecoTabs.length:e.key==="Home"?0:e.key==="End"?ecoTabs.length-1:-1;if(n>=0){e.preventDefault();selectEcoTab(ecoTabs[n].dataset.ecoTab,{focus:true});}});}
const timeModes=Object.keys(TIME_RATES),nextTimeMode=mode=>timeModes[(timeModes.indexOf(mode)+1)%timeModes.length];
const timeNames={normal:"Real time",eightfold:"8 times real time",sixtyfold:"60 times real time",halfHourFast:"1800 times: 48 seconds per day",accelerated:"3600 times: 24 seconds per day"};
function updateTimeRate(){const mode=view.core.clock.timeMode,next=nextTimeMode(mode);timeRateButton.textContent=TIME_RATES[mode]+"×";const label=timeNames[mode]+". Switch to "+timeNames[next];timeRateButton.setAttribute("aria-label",label);timeRateButton.title=label;}
timeRateButton.addEventListener("click",()=>{
 if(!workerReady||solverFault)return;
 const mode=nextTimeMode(requestedTimeMode??view.core.clock.timeMode);requestedTimeMode=mode;
 simulation.setTimeMode(mode).then(()=>{if(requestedTimeMode===mode)requestedTimeMode=null;paint();saveWorld(true);}).catch(solverError);
});
function updateClimateUI(){if(!view)return;
  updateTimeRate();
  for(const [key,select] of Object.entries({season:seasonSelect,weather:weatherSelect,intensity:intensitySelect,time:timeSelect}))if(!climatePending&&select.value!==view.config[key])select.value=view.config[key];
  for(const opt of weatherSelect.options)opt.disabled=!allowedWeather(seasonName,opt.value);
  const calendar=view.calendar,weekday=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][calendar.weekday];
  stationReadout(document.getElementById("overview-day-type"),calendar.holiday?calendar.holiday+" · Holiday":calendar.isWeekend?"Weekend · Rest day":"Workday");
  stationReadout(document.getElementById("overview-date"),calendar.date+" · "+weekday);stationReadout(document.getElementById("overview-clock"),calendar.clock+(view.core.clock.calendarRate<=60?":"+String(calendar.second).padStart(2,"0"):""));stationReadout(document.getElementById("overview-season"),seasonLabel[seasonName]+" · "+weatherLabel[weatherName]);
  if(!dashboardIsOpen()||stationTab!=="climate")return;
  const parts=[];
  if(weatherNow.rain>.025)parts.push((weatherNow.rain<.30?"Light":weatherNow.rain<.62?"Steady":"Heavy")+" rain");
  if(weatherNow.snow>.025)parts.push(weatherNow.snow<.30?"Flurries":weatherNow.snow<.61?"Snowfall":"Heavy snow");
  if(weatherNow.fog>.14&&weatherName!=="fog")parts.push(weatherNow.fog>.57?"Dense fog":"Mist");
  if(weatherNow.wind>.20&&weatherName!=="wind")parts.push(weatherNow.wind>.67?"Strong gusts":weatherNow.wind>.43?"Windy":"Breezy");
  if(weatherNow.storm>.47&&weatherName!=="storm")parts.push("Thunder");
  stationReadout(climateDetail,parts.join(" · "));stationReadout(stationTemp,number(airTemperature)+"°C");
  const a=view.atmosphere,wind=a?toPhysicalVelocity(a.speed)*3.6:weatherNow.wind*49,direction=wind<.5?"Calm":a?["N","NE","E","SE","S","SW","W","NW"][Math.round((a.direction+360)%360/45)%8]:"—";
  renderRecords(document.getElementById("climate-records"),[
   record("climate-cloud","Cloud cover",percent(a?.cloud??weatherNow.cloud),"%"),
   record("climate-cloud-water","Cloud water",number((view.ecology.cloudCycle?.volume||0)*1000,1),"L eq"),
   record("climate-cloud-base","Cloud base",number(a?.cloudBaseM,0),"m"),
   record("climate-wind","Wind speed",number(wind,1),"km/h"),
   record("climate-direction","Wind direction",direction),
   record("climate-pressure","Pressure",number(a?.pressure),"hPa"),
   record("climate-humidity","Relative humidity",percent(a?.humidity??view.ecology.humidity),"%"),
   record("climate-daylight","Day length",number(view.dayLengthNow*24,1),"h"),
   record("climate-sun","Solar elevation",number(view.solar?.altitudeDeg,1),"°")
  ]);
  const glyph=weatherName==="clear"&&nightMix>.6?"night":weatherName;
  if(stationWeatherSymbol&&stationGlyph!==glyph){stationWeatherSymbol.innerHTML=stationWeatherGlyphs[glyph]||stationWeatherGlyphs.cloudy;stationGlyph=glyph;}
}
function updateLifeUI(force=false){if(!view)return;
  if(!dashboardIsOpen())return;
  if(!force&&seconds-lifeUiAt<.33)return;lifeUiAt=seconds;
  if(stationTab==="ecology"){renderEcology();return;}
  if(stationTab!=="observe")return;
  stationReadout(actionLabel,String(view.actionText||"Exploring").split(" · ")[0]);
  setMeter("duck-energy",duckEnergy);setMeter("duck-full",duckFull);setMeter("duck-water",view.ecology.hydration);
  renderRecords(document.getElementById("duck-records"),duckRecords(view));
  const residents=view.residents||[],home=residents.filter(p=>p.mode==="home"||p.mode==="sheltering").length,away=residents.filter(p=>p.mode==="away").length;
  stationReadout(document.getElementById("station-home"),String(home));stationReadout(document.getElementById("station-travel"),String(residents.length-home-away));stationReadout(document.getElementById("station-away"),String(away));const life=document.getElementById("station-resident-life"),summary=residentActivitySummary(residents);life.hidden=!summary;stationReadout(life,summary);const households=residentHouseholdRecords(residents);stationReadout(document.getElementById("households-title"),households.length+" households");renderRecords(document.getElementById("household-records"),households);
  const hit=inspectionHit,item=hit?.kind==="item"?findGroundItem(hit.id):null,point=pointForHit(hit),subject=subjectRecords(view,hit,item);
  document.getElementById("inspection-hint").hidden=!!hit;document.getElementById("inspection-content").hidden=!hit;document.getElementById("clear-inspection").hidden=!hit;
  if(hit){stationReadout(document.getElementById("subject-name"),subject.title);stationReadout(document.getElementById("subject-status"),subject.status);renderRecords(document.getElementById("subject-records"),subject.rows);document.getElementById("local-records").parentElement.hidden=!point;const profilePanel=document.getElementById("soil-profile-detail");profilePanel.hidden=!point;if(point){const soil=localEnv(point);renderRecords(document.getElementById("local-records"),localRecords(soil));if(profilePanel.open)renderRecords(document.getElementById("soil-profile-records"),soilProfileRecords(soilProfileAt(point,{height:terrainHeight,pondFactor,trailZ,treeSpecs,puddles,buildingZones,waterTableDepthM:soil.groundV>1e-10?Math.max(0,toMeters(soil.height-soil.waterTable)):null}),soil));}}
}
document.getElementById("soil-profile-detail").addEventListener("toggle",()=>{if(stationTab==="observe"&&dashboardIsOpen())updateLifeUI(true);});
document.getElementById("clear-inspection").addEventListener("click",()=>{inspectionHit=null;inspectPoint=null;hoverItem=null;updateLifeUI(true);paint();});
function updateStyle(){const bg=mixHex(mixHex("#f1f4ed","#e8c9a8",twilight*.32),"#142031",nightMix*.97),n=parseInt(bg.slice(1),16),luma=((n>>16&255)*.2126+(n>>8&255)*.7152+(n&255)*.0722)/255,dark=luma<.57,text=dark?"#f5f8f3":"#274637",key=[bg,text].join();if(key!==worldStyleKey){const s=document.body.style;s.setProperty("--world-bg",bg);s.setProperty("--world-text",text);worldStyleKey=key;}}
let lastClimateUi=-100;function paint(force=true){if(!active||!gpu)return;const prior=view;syncView();reportSolverState();try{if(!force&&view===prior){gpu.redraw();return;}updateStyle();if(force||seconds-lastClimateUi>=.15){updateClimateUI();lastClimateUi=seconds;}updateLifeUI(force);gpu.render(view,hoverItem,aimPoint&&influenceMode!=="observe"?{p:aimPoint,kind:influenceMode,strength:Number(influenceStrength.value)}:null);}catch(err){gpu.dispose();gpu=null;failure(err);}}
function resize(){if(!active||!gpu)return;if(gpu.resize()!==false)paint();}
function tick(now){
 if(!active||solverFault)return;
 if(reduced.matches||document.hidden){refresh();return;}
 simulation.requestView();paint(false);
 if(now-saveAt>=5000)saveWorld();raf=requestAnimationFrame(tick);
}
function refresh(){
 cancelAnimationFrame(raf);if(!workerReady||solverFault)return;
 const running=active&&!document.hidden&&!reduced.matches;
 simulation.setRunning(running).then(()=>{reportSolverState();if(active&&!document.hidden&&reduced.matches&&simulation.snapshot()?.revision!==view?.revision)paint();}).catch(solverError);
 if(!active||document.hidden){saveWorld(true);return;}
 paint();if(!reduced.matches)raf=requestAnimationFrame(tick);
}
function configureClimate(){
 if(!workerReady||solverFault)return;
 climatePending++;
 simulation.configure({season:seasonSelect.value,weather:weatherSelect.value,intensity:intensitySelect.value,time:timeSelect.value},{immediate:reduced.matches}).then(()=>{climatePending--;paint();saveWorld(true);}).catch(err=>{climatePending--;solverError(err);});
}
function setMode(value){if(!value){orbitDrag=null;suppressPointerClick=false;if(dashboardIsOpen())closeDashboard();else {activateForce("observe");chooseForce("observe");}}active=value;document.body.classList.toggle("world-mode",active);cover.hidden=active;island.hidden=!active;toggle.setAttribute("aria-pressed",String(active));toggle.setAttribute("aria-label",active?"Switch to 2D view":"Switch to 3D view");document.dispatchEvent(new Event("homepage-modechange"));if(active){gpu.resize();updateLifeUI(true);}refresh();}
function failure(err){console.warn("3D renderer unavailable",err);cancelAnimationFrame(raf);setMode(false);document.getElementById("pet-status").textContent="3D requires WebGL 2 and WebAssembly. The 2D homepage is still available.";toggle.title="3D requires WebGL 2 and WebAssembly";canvas.dataset.backend="unavailable";showViewLoad("error");}
const viewLoadStatus=document.getElementById("view-load-status"),viewLoadLabel=document.getElementById("view-load-label");
function showViewLoad(state){
  if(!viewLoadStatus)return;
  viewLoadStatus.dataset.state=state;
  viewLoadStatus.hidden=state==="idle";
  if(viewLoadLabel)viewLoadLabel.textContent=state==="error"?"3D unavailable":"Loading 3D…";
}
// Give the browser a paint opportunity before parsing modules, restoring the
// saved world and constructing the WebGL scene. A hidden tab may not get RAF.
function firstLoadingPaint(){return new Promise(resolve=>{const timer=setTimeout(resolve,100);requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(timer);resolve();}));});}
async function changeMode(to3D){
  if(loading)return;
  if(!to3D){setMode(false);return;}
  if(gpu){setMode(true);return;}
  const startupAt=performance.now(),startup={};let solver=null,initialization=null;loading=true;toggle.disabled=true;toggle.setAttribute("aria-busy","true");toggle.removeAttribute("title");showViewLoad("loading");document.getElementById("pet-status").textContent="Loading 3D world…";
  try{
    if(solverFault)throw Error("Solver stopped. Reload to restore the last saved world.");
    await firstLoadingPaint();
    const moduleAt=performance.now();
    const modulePromise=import("./island-gpu.js?v=0.1.11.1");
    if(!workerReady){
      solver=createSolverClient({onError:solverError});
      const workerAt=performance.now();
      initialization=solver.init(initialSeed,saves.options.map(option=>option.checkpoint)).then(value=>({value}),error=>({error})).then(result=>{startup.workerMs=performance.now()-workerAt;return result;});
    }
    const {createIslandRenderer}=await modulePromise;startup.moduleMs=performance.now()-moduleAt;
    if(solverFault){solver?.dispose();throw Error("Solver stopped");}
    const sceneAt=performance.now();
    try{gpu=createIslandRenderer(canvas,{reducedMotion:()=>reduced.matches,onLost:()=>{gpu?.dispose();gpu=null;failure("WebGL context lost");}});}
    catch(err){solver?.dispose();throw err;}
    startup.sceneMs=performance.now()-sceneAt;
    if(initialization){
      const r=await initialization;
      if(r.error||solverFault){solver.dispose();gpu?.dispose();gpu=null;throw r.error??Error("Solver stopped");}
      simulation=solver;workerReady=true;syncView();reportSolverState();
      const chosen=r.value.chosenIndex<0?null:saves.options[r.value.chosenIndex];
      saveStatus.textContent=saves.accept(chosen,simulation);
      for(const [key,select] of Object.entries({season:seasonSelect,weather:weatherSelect,intensity:intensitySelect,time:timeSelect}))select.value=view.config[key];
      saveAt=performance.now();if(!chosen)saveWorld(true);
    }
    try{startup.shader=await gpu.compileInitial(view);}catch(err){if(!gpu||solverFault)throw err;console.warn("Initial shader precompile failed; using normal rendering",err);startup.shader={available:false};}if(!gpu||solverFault)throw Error("Renderer or solver stopped during startup");const showAt=performance.now();document.getElementById("pet-status").textContent="";orbitHome=gpu.homeAngle;setViewAngle(orbitAngle??orbitHome);setMode(true);
    startup.showMs=performance.now()-showAt;startup.totalMs=performance.now()-startupAt;startup.draws=+canvas.dataset.renderedFrames;canvas.dataset.startupProfile=JSON.stringify(startup);
  }
  catch(err){if(solver&&simulation!==solver)solver.dispose();gpu?.dispose();gpu=null;failure(err);}
  finally{loading=false;toggle.disabled=false;toggle.removeAttribute("aria-busy");if(viewLoadStatus?.dataset.state!=="error")showViewLoad("idle");}
}
toggle.addEventListener("click",()=>changeMode(!active));
window.addEventListener("resize",resize);
 if(typeof ResizeObserver==="function"){const sceneObserver=new ResizeObserver(()=>resize());sceneObserver.observe(canvas);}
document.addEventListener("visibilitychange",refresh);
window.addEventListener("pagehide",()=>{if(workerReady&&!solverFault){simulation.setRunning(false).catch(()=>{});saveWorld(true);}});
reduced.addEventListener("change",refresh);
for(const select of [seasonSelect,weatherSelect,intensitySelect,timeSelect])select.addEventListener("change",configureClimate);
const pick=e=>active&&gpu?gpu.pick(e):null;
      function pointForHit(hit){
        if(!hit)return null;
        if(hit.kind==="ground")return hit.p;
        if(hit.kind==="refuge")return (hit.supply?REFUGE.supplyP:REFUGE.p).slice();
        if(hit.kind==="duck")return duckPos.slice();
        if(hit.kind==="resident")return view.residents?.[hit.index]?.p?.slice();
        if(hit.kind==="item")return findGroundItem(hit.id)?.p;
        if(hit.kind==="tree")return treeSpecs[hit.index]?.slice(0,2);
        if(hit.kind==="building"){const b=buildingZones[hit.index];return [(b.x1+b.x2)/2,(b.z1+b.z2)/2];}
        return null;
      }
      function inspect(hit){inspectionHit=hit;const p=pointForHit(hit);if(p)inspectPoint=p.slice();hoverItem=hit?.kind==="item"?hit.id:null;if(dashboardIsOpen()&&influenceMode==="observe"&&stationTab!=="observe")selectStationTab("observe");updateLifeUI(true);}
      // A drag is always a camera gesture, even with an influence armed.
      // The subsequent synthesized click is suppressed; a short tap still picks.
      canvas.addEventListener("wheel",e=>{if(!active||!gpu)return;e.preventDefault();const unit=e.deltaMode===1?18:e.deltaMode===2?canvas.clientHeight:1;gpu.setZoomAt(Math.exp(-e.deltaY*unit*.002),e.clientX,e.clientY);paint();},{passive:false});
      canvas.addEventListener("pointerdown",e=>{
        if(!active||!gpu||!e.isPrimary||e.button!==0)return;
        suppressPointerClick=false;
        orbitDrag={id:e.pointerId,x:e.clientX,y:e.clientY,initial:orbitAngle,moved:false};
        try{canvas.setPointerCapture(e.pointerId);}catch{}
      });
      function endOrbitDrag(e){
        if(orbitDrag?.id!==e.pointerId)return;
        if(e.type==="pointerup"){
          const dx=e.clientX-orbitDrag.x,dy=e.clientY-orbitDrag.y;
          if(Math.hypot(dx,dy)>6)orbitDrag.moved=true;
          if(orbitDrag.moved)setViewAngle(orbitDrag.initial-dx*160/Math.max(280,canvas.getBoundingClientRect().width));
        }
        suppressPointerClick=orbitDrag.moved||e.type==="pointercancel";
        orbitDrag=null;canvas.style.cursor=influenceMode==="observe"?"grab":"crosshair";
      }
      for(const type of ["pointerup","pointercancel","lostpointercapture"])canvas.addEventListener(type,endOrbitDrag);
      canvas.addEventListener("keydown",e=>{if(!active||!gpu)return;if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();setViewAngle(orbitAngle+(e.key==="ArrowLeft"?-5:5));}else if(e.key==="Home"){e.preventDefault();gpu.resetZoom();setViewAngle(orbitHome);}else if(e.key==="0"){e.preventDefault();setViewAngle(0);}});
      canvas.addEventListener("pointermove",e=>{
        if(orbitDrag?.id===e.pointerId){
          const dx=e.clientX-orbitDrag.x,dy=e.clientY-orbitDrag.y;
          if(Math.hypot(dx,dy)>6)orbitDrag.moved=true;
          if(orbitDrag.moved){canvas.style.cursor="grabbing";setViewAngle(orbitDrag.initial-dx*160/Math.max(280,canvas.getBoundingClientRect().width));return;}
        }
        const hit=pick(e);hoverItem=hit?.kind==="item"?hit.id:null;inspectPoint=pointForHit(hit)||null;aimPoint=inspectPoint;canvas.style.cursor=active?(influenceMode==="observe"?"grab":"crosshair"):"default";if(reduced.matches){updateLifeUI(true);paint();}});
      canvas.addEventListener("pointerleave",()=>{hoverItem=null;aimPoint=null;inspectPoint=pointForHit(inspectionHit)||null;if(reduced.matches){updateLifeUI(true);paint();}});
      canvas.addEventListener("click",e=>{
        if(suppressPointerClick&&e.detail!==0){suppressPointerClick=false;return;}
        const bounds=canvas.getBoundingClientRect();if(e.clientX<bounds.left||e.clientX>bounds.right||e.clientY<bounds.top||e.clientY>bounds.bottom)return;
        const hit=pick(e),p=pointForHit(hit);if(!p)return;
        inspect(hit);
        if(influenceMode!=="observe"&&workerReady&&!solverFault){
          const kind=influenceMode,strength=influenceStrength.value;
          simulation.intervene(kind,p,strength,reduced.matches).then(({outcome})=>{
            if(influenceMode===kind)influenceStatus.textContent=outcome.ok?String(outcome.message).split(" · ")[0]:outcome.message;
            paint();if(outcome.ok)saveWorld(true);
          }).catch(solverError);
        }
        paint();
      });
      // A selected dashboard tool is only armed when explicitly applied.
      // Closing normally always returns to observation, preventing stray edits.
      function activateForce(kind){
        influenceMode=kind;aimPoint=null;const armed=kind!=="observe";
        worldEntry.dataset.armed=String(armed);worldCancel.hidden=!armed;
        entryLabel.textContent=armed?forceLabels[kind]:"World";
        worldOpen.setAttribute("aria-label",armed?forceLabels[kind]+" active — open world interface":"Open world interface");
        worldOpen.title=armed?"Tap island to apply. Open World for tools.":"Open world interface";
        if(!armed)influenceStatus.textContent="";
        canvas.style.cursor=armed?"crosshair":"grab";
      }
      function chooseForce(kind){
        pendingForce=kind;for(const b of forceButtons)b.setAttribute("aria-pressed",String(b.dataset.force===kind));
        worldApply.textContent=influenceMode===kind?"Active":"Activate";worldApply.hidden=kind==="observe";document.getElementById("strength-row").hidden=kind==="observe";
        influenceStrength.disabled=kind==="observe";if(stationTabs.length){worldApply.disabled=kind==="observe";worldApply.dataset.active=String(kind!=="observe"&&influenceMode===kind);}
      }
      function openDashboard(){
        if(!active||dashboardIsOpen())return;
        chooseForce(influenceMode);selectStationTab(influenceMode==="observe"?stationTab:"influence");
        if(legacyDialog)dashboard.showModal();else dashboard.hidden=false;document.body.classList.add("world-page-open");dashboard.scrollTop=0;
        worldOpen.setAttribute("aria-expanded","true");worldBack.focus({preventScroll:true});
        resize();updateClimateUI();updateLifeUI(true);
      }
      function closeDashboard({keepForce=false}={}){
        if(!keepForce){activateForce("observe");chooseForce("observe");}if(legacyDialog){if(dashboard.open)dashboard.close();}else dashboard.hidden=true;
        worldOpen.setAttribute("aria-expanded","false");document.body.classList.remove("world-page-open");
        if(active){resize();worldOpen.focus({preventScroll:true});}
      }
      function cancelInfluence(){
        activateForce("observe");chooseForce("observe");influenceStatus.textContent="";paint();
      }
      worldOpen.addEventListener("click",()=>dashboardIsOpen()?closeDashboard():openDashboard());
      worldBack.addEventListener("click",()=>closeDashboard());
      worldApply.addEventListener("click",()=>{const kind=pendingForce;activateForce(kind);chooseForce(kind);influenceStatus.textContent=kind==="observe"?"":"Select a point on the island.";if(legacyDialog)closeDashboard({keepForce:true});paint();canvas.focus({preventScroll:true});});
      worldCancel.addEventListener("click",()=>{cancelInfluence();worldOpen.focus({preventScroll:true});});
      influenceStrength.addEventListener("change",()=>paint());
      for(const b of forceButtons)b.addEventListener("click",()=>{const kind=b.dataset.force;if(kind!==influenceMode)activateForce("observe");chooseForce(kind);});
      document.addEventListener("keydown",e=>{if(e.key!=="Escape"||!active)return;if(influenceMode!=="observe"){cancelInfluence();e.preventDefault();}else if(dashboardIsOpen()){closeDashboard();e.preventDefault();}});
      if(legacyDialog)dashboard.addEventListener("cancel",e=>{e.preventDefault();closeDashboard();});
      worldOpen.setAttribute("aria-expanded","false");
      activateForce("observe");chooseForce("observe");

}
