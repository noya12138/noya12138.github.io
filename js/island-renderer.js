import {buildFieldGrid,gridAt} from "./island-performance.js?v=nutrient-1";
// World view controller: DOM input and read-only simulation snapshots.
// Three.js is loaded only when the 3D view is requested. No legacy Canvas2D renderer.
import {createIslandWorld,forceLabels,clamp,allowedWeather,seasonLabel,weatherLabel,mixHex,treeSpecs,buildingZones,dist,itemTypes} from "./island-world.js?v=nutrient-1";
import {createIslandSave} from "./island-save.js?v=nutrient-1";
{
      const toggle = document.getElementById("view-switch");
      const cover = document.querySelector(".cover");
      const island = document.getElementById("island-view");
      const canvas = document.getElementById("island-canvas");
      const dashboard=document.getElementById("world-page"),worldEntry=document.getElementById("world-entry"),worldOpen=document.getElementById("world-open"),worldBack=document.getElementById("world-back"),worldApply=document.getElementById("world-apply"),worldCancel=document.getElementById("world-cancel"),entryLabel=document.getElementById("world-entry-label");
      // A cached pre-sidebar document may still contain a native dialog.
      // Treat its open state separately from the current hidden aside.
      const legacyDialog=dashboard.tagName==="DIALOG",dashboardIsOpen=()=>legacyDialog?dashboard.open:!dashboard.hidden;
      const seasonSelect=document.getElementById("season-select"),weatherSelect=document.getElementById("weather-select"),climateState=document.getElementById("climate-state"),intensitySelect=document.getElementById("intensity-select"),timeSelect=document.getElementById("time-select"),climateDetail=document.getElementById("climate-detail"),climateMetrics=document.getElementById("climate-metrics");

const reduced=matchMedia("(prefers-reduced-motion: reduce)");
let active=false,loading=false,gpu=null,raf=0,last=null,influenceMode="observe",pendingForce="observe",inspectionHit=null,inspectPoint=null,hoverItem=null,lifeUiAt=-100,worldStyleKey="",aimPoint=null;
let orbitAngle=null,orbitHome=0,orbitDrag=null,suppressPointerClick=false;
const orbitReset=document.getElementById("orbit-reset");
function setViewAngle(value){
  orbitAngle=clamp(Number.isFinite(Number(value))?Number(value):orbitHome,-80,80);
  if(orbitReset){const rounded=Math.round(orbitAngle);orbitReset.textContent=(rounded>0?"+":rounded<0?"−":"")+Math.abs(rounded)+"°";orbitReset.setAttribute("aria-label","View angle "+rounded+" degrees. Reset to initial view.");}
  hoverItem=null;aimPoint=null;inspectPoint=pointForHit(inspectionHit)||null;
  if(gpu){gpu.setOrbit(orbitAngle);paint();}
}
orbitReset?.addEventListener("click",()=>setViewAngle(orbitHome));
let simulation=createIslandWorld();
let storage=null;try{storage=window.localStorage;}catch{}
const saves=createIslandSave(storage),saveStatus=document.getElementById("save-status");
let saveAt=0;
function saveWorld(force=false){if(!view.physics?.enabled)return;const result=saves.save(simulation,{force});if(result.message)saveStatus.textContent=result.message;saveAt=performance.now();}
let view=simulation.snapshot(),{seconds,solarPhase,daylight,nightMix,twilight,airTemperature,seasonName,weatherName,weatherNow,duckPos,duckEnergy,duckFull,duckWet,duckFeels,duckAlarm,held,worldItems,fieldCells}=view;
let fieldLookup=buildFieldGrid(fieldCells);
function syncView(){const next=simulation.snapshot();if(next===view)return;const priorField=fieldCells;view=next;({seconds,solarPhase,daylight,nightMix,twilight,airTemperature,seasonName,weatherName,weatherNow,duckPos,duckEnergy,duckFull,duckWet,duckFeels,duckAlarm,held,worldItems,fieldCells}=view);if(fieldCells!==priorField)fieldLookup=buildFieldGrid(fieldCells);}
function localEnv(p){
  const i=Math.round((p[0]+8.1)/.60),j=Math.round((p[1]+5.1)/.60),direct=gridAt(fieldLookup,i,j);if(direct)return direct;
  let best=fieldCells[0],d=Infinity;for(let di=-2;di<=2;di++)for(let dj=-2;dj<=2;dj++){const c=gridAt(fieldLookup,i+di,j+dj);if(c){const q=dist(p,c.p);if(q<d){best=c;d=q;}}}return best;
}

const findGroundItem=id=>worldItems.find(o=>o.id===id);
      const actionLabel=document.getElementById("island-action"),pouchDetail=document.getElementById("pouch-detail"),duckMetrics=document.getElementById("duck-metrics"),localMetrics=document.getElementById("local-metrics"),influenceStatus=document.getElementById("influence-status"),modeLabel=document.getElementById("influence-mode-label"),influenceStrength=document.getElementById("influence-strength");
      const forceButtons=Array.from(document.querySelectorAll("[data-force]"));
      const meters=Object.fromEntries(["duck-energy","duck-full","duck-water","pond-fill","air-humidity"].map(k=>[k,{meter:document.getElementById(k+"-meter"),value:document.getElementById(k+"-value")} ]));
      function setMeter(key,ratio){const value=Math.round(clamp(ratio,0,1)*100),m=meters[key];if(m.meter.value!==value)m.meter.value=value;if(m.value.textContent!==value+"%")m.value.textContent=value+"%";}

const stationTabs=Array.from(document.querySelectorAll("[data-station-tab]")),stationPanels=Array.from(document.querySelectorAll("[data-station-panel]"));
let stationTab="observe";
function selectStationTab(name,{focus=false}={}){
  if(!stationTabs.length||!stationTabs.some(t=>t.dataset.stationTab===name))return;
  if(name!=="influence"&&influenceMode!=="observe")cancelInfluence();
  stationTab=name;
  for(const t of stationTabs){const on=t.dataset.stationTab===name;t.setAttribute("aria-selected",String(on));t.tabIndex=on?0:-1;if(on&&focus)t.focus({preventScroll:true});}
  for(const panel of stationPanels)panel.hidden=panel.dataset.stationPanel!==name;
  dashboard.scrollTop=0;paint();
}
for(const t of stationTabs){t.addEventListener("click",()=>selectStationTab(t.dataset.stationTab));t.addEventListener("keydown",e=>{const i=stationTabs.indexOf(t);let n=e.key==="ArrowRight"?(i+1)%stationTabs.length:e.key==="ArrowLeft"?(i+stationTabs.length-1)%stationTabs.length:e.key==="Home"?0:e.key==="End"?stationTabs.length-1:-1;if(n>=0){e.preventDefault();selectStationTab(stationTabs[n].dataset.stationTab,{focus:true});}});}
const stationTemp=document.getElementById("station-temp"),stationClock=document.getElementById("station-clock"),stationCloud=document.getElementById("station-cloud"),stationWind=document.getElementById("station-wind"),stationWeatherSymbol=document.getElementById("station-weather-symbol");
const stationWeatherGlyphs={"clear":"<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2\"/>","cloudy":"<path d=\"M6 17a4.5 4.5 0 0 1-.5-9A5.5 5.5 0 0 1 16 7a5 5 0 0 1 1 10Z\"/>","rain":"<path d=\"M6 13a4 4 0 0 1 .8-7.9A5 5 0 0 1 16.3 6a3.5 3.5 0 0 1 .7 7H6m2 3-1 3m5-3-1 4m5-4-1 3\"/>","snow":"<path d=\"M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9 5l3 3 3-3m-6 14 3-3 3 3M5 11l4-1-1-4m11 7-4 1 1 4M5 13l4 1-1 4m11-7-4-1 1-4\"/>","fog":"<path d=\"M6 17a4.5 4.5 0 0 1-.5-9A5.5 5.5 0 0 1 16 7a5 5 0 0 1 1 10Z\"/>","wind":"<path d=\"M3 8h12a2.5 2.5 0 1 0-2.5-2.5M3 12h16a2 2 0 1 1-2 2M3 16h8a2 2 0 1 1-2 2\"/>","storm":"<path d=\"M6 13a4 4 0 0 1 .8-7.9A5 5 0 0 1 16.3 6a3.5 3.5 0 0 1 .7 7H6m2 3-1 3m5-3-1 4m5-4-1 3\"/>","night":"<path d=\"M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z\"/>"};
let stationGlyph="";
const stationReadout=(el,value)=>{if(el&&el.textContent!==value)el.textContent=value;};
function updateClimateUI(){
  if(weatherSelect.value!==view.config.weather)weatherSelect.value=view.config.weather;
  for(const opt of weatherSelect.options)opt.disabled=!allowedWeather(seasonName,opt.value);
  if(actionLabel.textContent!==view.actionText)actionLabel.textContent=view.actionText;
        const label=seasonLabel[seasonName]+" · "+weatherLabel[weatherName];if(climateState.textContent!==label)climateState.textContent=label;
        const parts=[];
        if(weatherNow.rain>.025)parts.push((weatherNow.rain<.30?"Light":weatherNow.rain<.62?"Steady":"Heavy")+" rain");
        if(weatherNow.snow>.025)parts.push((weatherNow.snow<.30?"Flurries":weatherNow.snow<.61?"Snowfall":"Heavy snow"));
        if(weatherNow.fog>.14)parts.push(weatherNow.fog>.57?"Dense fog":"Mist");
        if(weatherNow.wind>.20)parts.push(weatherNow.wind>.67?"Strong gusts":weatherNow.wind>.43?"Windy":"Breezy");
        if(weatherNow.storm>.47)parts.push("Distant thunder");
        if(weatherNow.cloud<.30&&daylight>.5)parts.push("Sunshine");
        if(weatherNow.cloud>.60&&!parts.some(x=>x.includes("rain")||x.includes("snow")))parts.push("Overcast");
        if(!parts.length)parts.push(nightMix>.6?"Quiet night":"Calm air");
        const description=parts.join(" · ");if(climateDetail.textContent!==description)climateDetail.textContent=description;
        const mins=Math.floor(solarPhase*1440),clock=String(Math.floor(mins/60)).padStart(2,"0")+":"+String(mins%60).padStart(2,"0");
        const metrics=clock+"  ·  "+Math.round(airTemperature)+"°C  ·  "+Math.round(weatherNow.cloud*100)+"% cloud  ·  "+Math.round(weatherNow.wind*49)+" km/h";
        if(climateMetrics.textContent!==metrics)climateMetrics.textContent=metrics;
        stationReadout(stationTemp,Math.round(airTemperature)+"°");
        stationReadout(stationClock,clock);stationReadout(document.getElementById("overview-clock"),clock);stationReadout(document.getElementById("overview-season"),label);
        stationReadout(stationCloud,Math.round((view.atmosphere?.cloud??weatherNow.cloud)*100)+"%");
        if(view.brain&&view.duckMetabolism)stationReadout(document.getElementById("duck-motive"),view.brain.reason+" · vision "+view.brain.range.toFixed(1)+" m · "+Object.keys(view.brain.food).length+" food memories · fuel "+Math.round(Math.min(1,view.duckMetabolism.reserve/.035)*100)+"%");
        const atm=view.atmosphere;stationReadout(stationWind,atm?Math.round(atm.speed*3.6)+" km/h "+["N","NE","E","SE","S","SW","W","NW"][Math.round(atm.direction/45)%8]:Math.round(weatherNow.wind*49)+" km/h");stationReadout(document.getElementById("station-pressure"),atm?Math.round(atm.pressure)+" hPa":"—");stationReadout(document.getElementById("station-humidity"),Math.round((atm?.humidity??view.ecology.humidity)*100)+"%");
        const glyph=weatherName==="clear"&&nightMix>.6?"night":weatherName;
        if(stationWeatherSymbol&&stationGlyph!==glyph){stationWeatherSymbol.innerHTML=stationWeatherGlyphs[glyph]||stationWeatherGlyphs.cloudy;stationGlyph=glyph;}
}

      function qualityLabel(o){if(o.kind==="stone")return o.moisture>.6?"Wet stone":o.moisture>.22?"Damp stone":"Dry stone";const q=o.quality>.78?"Fresh":o.quality>.43?"Aged":"Withered";return q+(o.moisture>.62?" · soaked":o.moisture>.27?" · damp":" · dry");}
      function updateLifeUI(force=false){
        if(!force&&seconds-lifeUiAt<.33)return;lifeUiAt=seconds;
        const inspected=inspectionHit?.kind==="item"?findGroundItem(inspectionHit.id):null;
        const physical=inspected?.physics;const motion=physical?" · "+(physical.submerged>.1?(physical.grounded?"submerged":"in water"):physical.grounded?"on ground":"in motion")+" · "+Math.round(physical.mass*1000)+" g":"";const msg=inspected?itemTypes[inspected.kind].name+" · "+(inspected.phase||qualityLabel(inspected))+motion:held?"Duck carries "+itemTypes[held.kind].name.toLowerCase()+" independently.":"Duck chooses its own activity.";
        const b=inspectionHit?.kind==="building"?view.buildingState[inspectionHit.index]:null;const resident=inspectionHit?.kind==="resident"?view.residents?.[inspectionHit.index]:null;const residentStatus=resident?({home:"At home",away:"At work off island",sheltering:"Sheltering indoors",outbound:"Walking to work",inbound:"Returning home",yielding:"Giving way"}[resident.mode]):"";const detail=resident?"Resident "+(resident.id+1)+" · "+residentStatus+(resident.coat?" · coat":"")+(resident.umbrella?" · umbrella":"")+(resident.hat?" · hat":"")+(resident.lantern?" · lantern":"")+(resident.wet>.45?" · wet":""):b?"Building · wall "+b.wallTemp.toFixed(1)+"°C · interior "+b.interiorTemp.toFixed(1)+"°C · roof "+Math.round(b.roofWater*1000)+" L · runoff "+(b.roofFlow*1000).toFixed(1)+" L/s · weathering "+Math.round(b.weathering*100)+"%":msg;if(pouchDetail.textContent!==detail)pouchDetail.textContent=detail;
        setMeter("duck-energy",duckEnergy);setMeter("duck-full",duckFull);setMeter("duck-water",view.ecology.hydration);const stats=(duckWet>.70?"Soaked":duckWet>.27?"Damp":"Dry")+(duckFeels<1?" · Chilly":"")+(duckAlarm>.4?" · Alert":"")+(view.duckCoreTemp!==undefined?" · "+view.duckCoreTemp.toFixed(1)+"°C body · "+view.duckMemorySize+" remembered sites · "+Math.round(view.duckHealth*100)+"% health":"");if(duckMetrics.textContent!==stats)duckMetrics.textContent=stats;
        const c=localEnv(inspectPoint||duckPos);if(c){const txt="Local: soil "+Math.round(c.moisture*100)+"% · fertility "+Math.round(c.nutrient*100)+"% · "+Math.round(c.temp)+"°C"+(c.shelter>.36?" · sheltered":"")+(c.compaction>.17?" · compacted":"")+(c.ice>.12?" · icy":"")+(Number.isFinite(c.rootOxygen)?" · root O₂ "+Math.round(c.rootOxygen*100)+"%":"")+(Number.isFinite(c.soilTemp)?" · soil "+c.soilTemp.toFixed(1)+"°C":"")+(Number.isFinite(c.relief)?" · relief "+(c.relief*1000).toFixed(1)+" mm":"");if(localMetrics.textContent!==txt)localMetrics.textContent=txt;}const residents=view.residents||[],home=residents.filter(p=>p.mode==="home"||p.mode==="sheltering").length,away=residents.filter(p=>p.mode==="away").length;stationReadout(document.getElementById("resident-metrics"),"Residents: "+home+" home · "+(residents.length-home-away)+" travelling · "+away+" away");stationReadout(document.getElementById("station-home"),String(home));stationReadout(document.getElementById("station-travel"),String(residents.length-home-away));stationReadout(document.getElementById("station-away"),String(away));const eco=view.ecology,el=document.getElementById("eco-metrics"),ec=eco.plants+" established plants · "+(eco.waterQuality?.fishCount??0)+" fish";if(el.textContent!==ec)el.textContent=ec;setMeter("pond-fill",eco.pondFill);setMeter("air-humidity",eco.vaporField?.relativeHumidity??eco.humidity);const water=eco.waterQuality;stationReadout(document.getElementById("pond-summary"),water?water.oxygen.toFixed(1)+" mg/L O₂":"—");stationReadout(document.getElementById("land-summary"),eco.plants+" plants");stationReadout(document.getElementById("built-summary"),Math.round((eco.materials?.buildingDamage||0)*100)+"% damage");stationReadout(document.getElementById("vegetation-reading"),"Grass C "+((eco.grassCarbon||0)*1000).toFixed(0)+" g · tree C "+((eco.treeCarbon||0)*1000).toFixed(0)+" g · "+eco.plants+" herbs");stationReadout(document.getElementById("mass-balance"),"C Δ "+(eco.carbon?.error??0).toExponential(1)+" kg · N Δ "+eco.nError.toExponential(1)+" kg · H₂O Δ "+eco.waterError.toExponential(1)+" m³");if(water)stationReadout(document.getElementById("water-quality"),"Water: O₂ "+water.oxygen.toFixed(1)+" mg/L · pH "+water.pH.toFixed(1)+" · "+water.fishCount+" fish · "+Math.round(water.turbidity*100)+"% turbidity");if(water?.carbon){const q=water.carbon;stationReadout(document.getElementById("aquatic-carbon"),"Total C "+(q.total*1000).toFixed(1)+" g · DIC "+q.surfaceDIC.toFixed(1)+" / "+q.deepDIC.toFixed(1)+" mg/L · organic "+((q.doc+q.poc)*1000).toFixed(1)+" g");stationReadout(document.getElementById("aquatic-carbon-flux"),"Aquatic fixation "+(q.fixed*1000).toFixed(1)+" g · sediment "+((q.sediment+q.buried)*1000).toFixed(1)+" g · CH₄ "+(q.methaneOut*1000).toFixed(2)+" g released");stationReadout(document.getElementById("aquatic-carbon-biota"),"Living C "+((q.biomass+q.microbes)*1000).toFixed(1)+" g · microbes "+(q.microbes*1000).toFixed(1)+" g · carbonate sediment "+(q.mineralCarbon*1000).toFixed(2)+" g");stationReadout(document.getElementById("aquatic-carbon-chemistry"),"pH surface "+q.surfacePH.toFixed(2)+" / deep "+q.deepPH.toFixed(2)+" · CO₂ exchange "+(q.co2Flux*1000).toFixed(3)+" g C/s · CH₄ flux "+(q.methaneFlux*1000).toFixed(3)+" g C/s");}if(water&&Number.isFinite(water.deepTemp))stationReadout(document.getElementById("pond-layers"),"Surface "+water.surfaceTemp.toFixed(1)+"°C · deep "+water.deepTemp.toFixed(1)+"°C · deep O₂ "+water.deepOxygen.toFixed(1)+" mg/L");if(eco.materials){const m=eco.materials;stationReadout(document.getElementById("material-cycle"),"Damage "+(m.maxDamage*100).toFixed(1)+"% · "+m.impacts+" impacts");stationReadout(document.getElementById("building-cycle"),"Wall water "+(m.wallWater*1000).toFixed(1)+" L · settlement "+(m.settlement*1000).toFixed(1)+" mm · cracks "+(m.buildingDamage*100).toFixed(1)+"% · corrosion "+(m.corrosion*100).toFixed(1)+"%");}if(eco.carbon)stationReadout(document.getElementById("carbon-cycle"),"Plant C "+((eco.plantCarbon+eco.treeCarbon+eco.grassCarbon)*1000).toFixed(0)+" g · fixed "+(eco.carbon.photosynthesis*1000).toFixed(1)+" g");if(eco.nutrients){const q=eco.nutrients;stationReadout(document.getElementById("nutrient-reserves"),q.humusC.toFixed(2)+" kg C · "+q.humusN.toFixed(2)+" kg N");stationReadout(document.getElementById("leaf-litter"),(q.fresh*1000).toFixed(0)+" g fresh C · "+(q.aged*1000).toFixed(0)+" g decaying C · "+(q.air*1000).toFixed(1)+" g airborne");stationReadout(document.getElementById("tree-foliage"),view.treeBiomass.map((b,i)=>(i===0?"Evergreen ":"Deciduous ")+(b.leaf*1000).toFixed(0)+" g C").join(" · "));}if(eco.soilLife){const q=eco.soilLife;stationReadout(document.getElementById("soil-life"),"Microbial C "+(q.microbeC*1000).toFixed(1)+" g · living soil N "+(q.nitrogen*1000).toFixed(1)+" g");stationReadout(document.getElementById("ground-life"),"Moss "+q.mossCover+" cells · grass "+q.grassCover+" cells · seed C "+(q.seedC*1000).toFixed(1)+" g");stationReadout(document.getElementById("dynamic-water"),(eco.surface*1000).toFixed(1)+" L · "+eco.puddleCells+" wet cells");}if(eco.vaporField)stationReadout(document.getElementById("vapor-cycle"),"Dew/frost "+(eco.vaporField.dew*1000).toFixed(1)+" L · local RH "+Math.round((c?.airHumidity??eco.vaporField.relativeHumidity)*100)+"%");if(eco.groundwater)stationReadout(document.getElementById("groundwater-metrics"),"Groundwater "+Math.round(eco.groundwater.volume*1000)+" L · table "+eco.groundwater.meanDepth.toFixed(2)+" m below ground");if(eco.landHeat)stationReadout(document.getElementById("thermal-metrics"),"Ground "+eco.landHeat.surfaceTemp.toFixed(1)+"°C · soil "+eco.landHeat.soilTemp.toFixed(1)+"°C");if(Number.isFinite(eco.roofStorage))stationReadout(document.getElementById("terrain-metrics"),"Roof "+Math.round(eco.roofStorage*1000)+" L · sediment "+((eco.pondSilt+eco.pondSuspended)*1000).toFixed(2)+" L");
      }

function updateStyle(){const bg=mixHex(mixHex("#f1f4ed","#e8c9a8",twilight*.32),"#142031",nightMix*.97),n=parseInt(bg.slice(1),16),luma=((n>>16&255)*.2126+(n>>8&255)*.7152+(n&255)*.0722)/255,dark=luma<.57,text=dark?"#f5f8f3":"#274637",panel=dark?"#293c49":"#eef1e8",border=dark?"#8294a0":"#b8c9ba",key=[bg,text,panel,border].join();if(key!==worldStyleKey){const s=document.body.style;s.setProperty("--world-bg",bg);s.setProperty("--world-text",text);s.setProperty("--world-panel",panel);s.setProperty("--world-border",border);document.body.dataset.stationTone=dark?"night":"day";worldStyleKey=key;}}
let lastClimateUi=-100;function paint(force=true){if(!active||!gpu)return;const prior=view;syncView();try{if(!force&&view===prior){gpu.redraw();return;}updateStyle();if(force||seconds-lastClimateUi>=.15){updateClimateUI();lastClimateUi=seconds;}updateLifeUI(force);gpu.render(view,hoverItem,aimPoint&&influenceMode!=="observe"?{p:aimPoint,kind:influenceMode,strength:Number(influenceStrength.value)}:null);}catch(err){gpu.dispose();gpu=null;failure(err);}}
function resize(){if(!active||!gpu)return;gpu.resize();paint();}
function tick(now){if(!active||document.hidden)return;if(reduced.matches){last=null;paint(true);return;}if(last!==null)simulation.advance(Math.max(0,(now-last)/1000));last=now;paint(false);if(now-saveAt>=5000)saveWorld();raf=requestAnimationFrame(tick);}
function refresh(){cancelAnimationFrame(raf);last=null;if(!active||document.hidden){saveWorld();return;}paint();if(!reduced.matches)raf=requestAnimationFrame(tick);}
function configureClimate(){simulation.configure({season:seasonSelect.value,weather:weatherSelect.value,intensity:intensitySelect.value,time:timeSelect.value},{immediate:reduced.matches});paint();saveWorld();}
function setMode(value){if(!value){orbitDrag=null;suppressPointerClick=false;if(dashboardIsOpen())closeDashboard();else {activateForce("observe");chooseForce("observe");}}active=value;document.body.classList.toggle("world-mode",active);cover.hidden=active;island.hidden=!active;toggle.setAttribute("aria-pressed",String(active));toggle.setAttribute("aria-label",active?"Switch to 2D view":"Switch to 3D view");document.dispatchEvent(new Event("homepage-modechange"));if(active){resize();updateLifeUI(true);}refresh();}
function failure(err){console.warn("3D renderer unavailable",err);cancelAnimationFrame(raf);last=null;setMode(false);document.getElementById("pet-status").textContent="3D requires WebGL 2 and WebAssembly. The 2D homepage is still available.";toggle.title="3D requires WebGL 2 and WebAssembly";canvas.dataset.backend="unavailable";showViewLoad("error");}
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
  loading=true;toggle.disabled=true;toggle.setAttribute("aria-busy","true");toggle.removeAttribute("title");showViewLoad("loading");document.getElementById("pet-status").textContent="Loading 3D world…";
  try{await firstLoadingPaint();const [{createIslandRenderer},{createIslandPhysics}]=await Promise.all([import("./island-gpu.js?v=nutrient-1"),import("./island-physics.js?v=nutrient-1")]);if(!view.physics?.enabled){let restored=null,chosen=null;for(const option of saves.options){const physics=await createIslandPhysics();try{restored=createIslandWorld({seed:option.checkpoint.seed,physics,checkpoint:option.checkpoint});chosen=option;break;}catch(err){physics.dispose();console.warn('Checkpoint rejected',err);}}if(!restored){const physics=await createIslandPhysics();restored=createIslandWorld({seed:view.seed,physics});}simulation.dispose();simulation=restored;syncView();saveStatus.textContent=saves.accept(chosen,simulation);for(const [key,select] of Object.entries({season:seasonSelect,weather:weatherSelect,intensity:intensitySelect,time:timeSelect}))select.value=view.config[key];saveAt=performance.now();if(!chosen)saveWorld();}gpu=createIslandRenderer(canvas,{reducedMotion:()=>reduced.matches,onLost:()=>{gpu?.dispose();gpu=null;failure("WebGL context lost");}});document.getElementById("pet-status").textContent="";orbitHome=gpu.homeAngle;setViewAngle(orbitAngle??orbitHome);setMode(true);}
  catch(err){gpu=null;failure(err);}
  finally{loading=false;toggle.disabled=false;toggle.removeAttribute("aria-busy");if(viewLoadStatus?.dataset.state!=="error")showViewLoad("idle");}
}
toggle.addEventListener("click",()=>changeMode(!active));
window.addEventListener("resize",resize);
document.addEventListener("visibilitychange",refresh);
window.addEventListener("pagehide",()=>saveWorld());
reduced.addEventListener("change",refresh);
for(const select of [seasonSelect,weatherSelect,intensitySelect,timeSelect])select.addEventListener("change",configureClimate);
const pick=e=>active&&gpu?gpu.pick(e):null;
      function pointForHit(hit){
        if(!hit)return null;
        if(hit.kind==="ground")return hit.p;
        if(hit.kind==="duck")return duckPos.slice();
        if(hit.kind==="resident")return view.residents?.[hit.index]?.p?.slice();
        if(hit.kind==="item")return findGroundItem(hit.id)?.p;
        if(hit.kind==="tree")return treeSpecs[hit.index]?.slice(0,2);
        if(hit.kind==="building"){const b=buildingZones[hit.index];return [(b.x1+b.x2)/2,(b.z1+b.z2)/2];}
        return null;
      }
      function inspect(hit){inspectionHit=hit;const p=pointForHit(hit);if(p)inspectPoint=p.slice();hoverItem=hit?.kind==="item"?hit.id:null;updateLifeUI(true);}
      // A drag is always a camera gesture, even with an influence armed.
      // The subsequent synthesized click is suppressed; a short tap still picks.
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
      canvas.addEventListener("keydown",e=>{if(!active||!gpu)return;if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();setViewAngle(orbitAngle+(e.key==="ArrowLeft"?-5:5));}else if(e.key==="Home"){e.preventDefault();setViewAngle(orbitHome);}else if(e.key==="0"){e.preventDefault();setViewAngle(0);}});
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
        if(influenceMode!=="observe"){const result=simulation.intervene(influenceMode,p,influenceStrength.value);influenceStatus.textContent=result.message;modeLabel.textContent=forceLabels[influenceMode]+" · active on the island";if(result.ok){if(reduced.matches)simulation.advance(.2);saveWorld();}}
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
        modeLabel.textContent=armed?forceLabels[kind]+" · active on the island":"Observe only · no intervention";
        canvas.style.cursor=armed?"crosshair":"grab";
      }
      function chooseForce(kind){
        pendingForce=kind;for(const b of forceButtons)b.setAttribute("aria-pressed",String(b.dataset.force===kind));
        worldApply.textContent=kind==="observe"?"Observe only":influenceMode===kind?"Active · tap island":"Activate "+forceLabels[kind].toLowerCase();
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
        activateForce("observe");chooseForce("observe");influenceStatus.textContent="Observe mode · no intervention.";paint();
      }
      worldOpen.addEventListener("click",()=>dashboardIsOpen()?closeDashboard():openDashboard());
      worldBack.addEventListener("click",()=>closeDashboard());
      worldApply.addEventListener("click",()=>{const kind=pendingForce;activateForce(kind);chooseForce(kind);influenceStatus.textContent=kind==="observe"?"Observe mode · no intervention.":"Tap a location on the island to apply "+forceLabels[kind].toLowerCase()+".";if(legacyDialog)closeDashboard({keepForce:true});paint();canvas.focus({preventScroll:true});});
      worldCancel.addEventListener("click",()=>{cancelInfluence();worldOpen.focus({preventScroll:true});});
      influenceStrength.addEventListener("change",()=>paint());
      for(const b of forceButtons)b.addEventListener("click",()=>{const kind=b.dataset.force;if(kind!==influenceMode)activateForce("observe");chooseForce(kind);});
      document.addEventListener("keydown",e=>{if(e.key!=="Escape"||!active)return;if(influenceMode!=="observe"){cancelInfluence();e.preventDefault();}else if(dashboardIsOpen()){closeDashboard();e.preventDefault();}});
      if(legacyDialog)dashboard.addEventListener("cancel",e=>{e.preventDefault();closeDashboard();});
      worldOpen.setAttribute("aria-expanded","false");
      activateForce("observe");chooseForce("observe");

}
