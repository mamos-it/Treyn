"use client";
import { useCallback,useEffect,useMemo,useRef,useState } from "react";
import RailMap,{Train,StationGroup} from "./RailMap";
import TrainPreview3D from "./TrainPreview3D";
import {delayedClockTime} from "@/lib/stop-time";
import {journeyProgress} from "@/lib/journey-progress";
import {matchOrderedRoute,type RailLine} from "@/lib/rail-alignment";
import {AnimatePresence,motion,MotionConfig,useDragControls} from "motion/react";
import {AlertTriangle,ArrowRight,ArrowUp,ChevronDown,Construction,ExternalLink,Moon,Search,Sun,X} from "lucide-react";
import {useTheme} from "./ui/useTheme";
import FlipNumber from "./ui/FlipNumber";
import FlapText from "./ui/FlapText";
import TrendChart from "./ui/TrendChart";
import {placeName} from "@/lib/place-name";
import Logo from "./ui/Logo";

const PEEK=184;

const ease=[0.22,1,0.36,1] as const;
const panel={initial:{opacity:0,x:16},animate:{opacity:1,x:0},exit:{opacity:0,x:12},transition:{duration:.32,ease}};
const operatorNames:Record<string,string>={trenitalia:"Trenitalia",italo:"Italo",sta:"STA"};

type Geo={type:"FeatureCollection";features:unknown[]};
type Incident={id:string;kind:string;title:string;body:string;url:string;published_at:string|null;valid_until:string|null;observed_at:string;geometry?:unknown};
type Source={id:string;name:string;status:string;last_realtime_at:string|null;last_static_at:string|null;last_error:string|null;observed_count:number};
type Stop={name:string;platform:string|null;platformKind:"assigned"|"scheduled"|null;sequence:number;shapeDistanceMeters:number|null;scheduledArrival:string;scheduledDeparture:string;arrivalTime:string|null;departureTime:string|null;arrivalDelaySeconds:number|null;canceled:boolean};
type Detail=Train&{service_date:string;stops:Stop[];route:{type:string;coordinates:number[][]|number[][][]}|null;
  progress_fraction:number|null;route_offset_m:number|null;uncertainty_m:number|null};
type Metrics={live:{observed:number;without_position:number;on_time:number;delayed_5_15:number;delayed_15_plus:number;canceled:number};
  history:Array<{day:string;observed:number;average_delay_minutes:number|string|null}>};
type StationRow={train_id:string;name:string;lon:number;lat:number};
type BoardTrain={id:string;operator:string;category:string;train_number:string;origin:string;destination:string;status:string;delay_seconds:number|null;
  stop_sequence:number;total_stops:number;
  platform:string|null;platform_kind:string|null;scheduled_arrival:string|null;scheduled_departure:string|null;arrival_time:string|null;departure_time:string|null;
  arrival_delay_seconds:string|null;departure_delay_seconds:string|null};
const empty:Geo={type:"FeatureCollection",features:[]};

function hhmm(value:string|null|undefined) {
  if(!value)return "—";
  const gtfs=value.match(/^(\d{1,2}):(\d{2})/);
  if(gtfs){const h=Number(gtfs[1]);return `${String(h%24).padStart(2,"0")}:${gtfs[2]}${h>=24?" +1g":""}`;}
  const date=new Date(Number(value)*1000);
  return Number.isNaN(date.getTime())?"—":date.toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Rome"});
}
function stopClock(s:Stop){
  const planned=s.scheduledArrival||s.scheduledDeparture;
  const delay=s.arrivalDelaySeconds??null;
  if(delay!==null){const predicted=delayedClockTime(planned,delay);if(predicted)return predicted}
  return hhmm(s.arrivalTime||s.departureTime||planned);
}
function age(value:string|null|undefined) {
  if(!value)return "mai";
  const seconds=Math.max(0,Math.round((Date.now()-new Date(value).getTime())/1000));
  return seconds<60?`${seconds}s fa`:seconds<3600?`${Math.floor(seconds/60)} min fa`:`${Math.floor(seconds/3600)} h fa`;
}
function delayLabel(seconds:number|null,status?:string) {
  if(status==="canceled")return "Soppresso";
  if(status==="arrived")return "Arrivato";
  if(seconds===null)return "n.d.";
  const min=Math.round(seconds/60);
  return min<=0?"In orario":`+${min}′`;
}
function tone(seconds:number|null,status?:string) {
  if(status==="canceled")return "muted";
  if(status==="arrived")return "arrived";
  if(seconds===null)return "unknown";
  if(seconds>=900)return "bad";
  if(seconds>=300)return "warn";
  return "good";
}
function compass(bearing:number|null){
  if(bearing===null)return "Direzione non disponibile";
  const points=["nord","nord-est","est","sud-est","sud","sud-ovest","ovest","nord-ovest"];
  return `Verso ${points[Math.round(((bearing%360)+360)%360/45)%8]}, ${Math.round(bearing)}°`;
}

export default function Dashboard() {
  const [trains,setTrains]=useState<Train[]>([]),[network,setNetwork]=useState<Geo>(empty);
  const [incidents,setIncidents]=useState<Incident[]>([]),[sources,setSources]=useState<Source[]>([]);
  const [metrics,setMetrics]=useState<Metrics|null>(null),[selected,setSelected]=useState<string|null>(null);
  const [detail,setDetail]=useState<Detail|null>(null),[search,setSearch]=useState(""),[operator,setOperator]=useState("");
  const [category,setCategory]=useState(""),[delayFilter,setDelayFilter]=useState(""),[tab,setTab]=useState<"trains"|"incidents"|"trend">("trains");
  const {theme,toggle:toggleTheme}=useTheme();
  const searchRef=useRef<HTMLInputElement>(null);
  const sheetDrag=useDragControls();
  const [viewport,setViewport]=useState({w:1440,h:900});
  useEffect(()=>{const on=()=>setViewport({w:window.innerWidth,h:window.innerHeight});on();window.addEventListener("resize",on);return()=>window.removeEventListener("resize",on)},[]);
  const isMobile=viewport.w<=700;
  const collapsedY=Math.max(0,viewport.h-56-PEEK);
  useEffect(()=>{const onKey=(e:KeyboardEvent)=>{
    const typing=e.target instanceof HTMLElement&&["INPUT","SELECT","TEXTAREA"].includes(e.target.tagName);
    if(e.key==="/"&&!typing){e.preventDefault();setTab("trains");setMobilePanel(true);requestAnimationFrame(()=>searchRef.current?.focus())}
    if(e.key==="Escape"){setSelected(null);setSelectedStation(null)}
  };window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey)},[]);
  const [selectedIncident,setSelectedIncident]=useState<string|null>(null);
  const [mobilePanel,setMobilePanel]=useState(false),[bbox,setBbox]=useState("6,35,19,48"),[zoom,setZoom]=useState(5.25);
  const [updated,setUpdated]=useState<string|null>(null),[error,setError]=useState(false);
  const [stationRows,setStationRows]=useState<StationRow[]>([]),[selectedStation,setSelectedStation]=useState<StationGroup|null>(null);
  const [stationBoard,setStationBoard]=useState<BoardTrain[]>([]),[boardMode,setBoardMode]=useState<"departures"|"arrivals">("departures");
  const stopListRef=useRef<HTMLDivElement>(null),lastFocusedRef=useRef<string|null>(null);
  useEffect(()=>{if(selected)setSelectedStation(null)},[selected]);

  const loadTrains=useCallback(async()=>{
    const params=new URLSearchParams({bbox,q:search,operator,category});
    if(delayFilter==="canceled")params.set("status","canceled");
    try {const r=await fetch(`/api/trains?${params}`);if(!r.ok)throw Error();const x=await r.json();setTrains((x.trains as Train[]).map(t=>({...t,origin:placeName(t.origin),destination:placeName(t.destination)})));setUpdated(x.generatedAt);setError(false)}
    catch {setError(true)}
  },[bbox,search,operator,category,delayFilter]);
  const loadNetwork=useCallback(async()=>{
    if(zoom<6){setNetwork(empty);return}
    try {const r=await fetch(zoom<9?"/data/rail-overview.geojson":`/api/network?bbox=${bbox}&zoom=${zoom}`);if(r.ok)setNetwork(await r.json())}catch{}
  },[bbox,zoom]);
  const loadOther=useCallback(async()=>{
    try {const [a,b,c]=await Promise.all([fetch("/api/incidents"),fetch("/api/coverage"),fetch("/api/metrics")]);
      if(a.ok)setIncidents((await a.json()).incidents);if(b.ok)setSources((await b.json()).sources);
      if(c.ok)setMetrics(await c.json());}catch{}
  },[]);
  useEffect(()=>{loadTrains()},[loadTrains]);
  useEffect(()=>{loadNetwork()},[loadNetwork]);
  useEffect(()=>{if(zoom<7.3){setStationRows([]);return}let canceled=false;
    fetch(`/api/stations?bbox=${encodeURIComponent(bbox)}`).then(r=>r.ok?r.json():{stations:[]}).then(x=>{if(!canceled)setStationRows(x.stations??[])}).catch(()=>{});
    return()=>{canceled=true};},[bbox,zoom,updated]);
  useEffect(()=>{loadOther();const timer=setInterval(loadOther,60000);return()=>clearInterval(timer)},[loadOther]);
  useEffect(()=>{const stream=new EventSource("/api/stream");stream.addEventListener("update",()=>{loadTrains();loadOther()});
    const timer=setInterval(loadTrains,45000);return()=>{stream.close();clearInterval(timer)}},[loadTrains,loadOther]);
  useEffect(()=>{if(!selected){setDetail(null);return}let canceled=false;
    fetch(`/api/trains/${encodeURIComponent(selected)}`).then(r=>r.ok?r.json():null).then(x=>{if(!canceled)setDetail(x?{...x,origin:placeName(x.origin),destination:placeName(x.destination),stops:(x.stops??[]).map((s:Stop)=>({...s,name:placeName(s.name)}))}:x)});
    return()=>{canceled=true};},[selected,updated]);
  useEffect(()=>{if(tab==="incidents"&&selectedIncident)document.getElementById(`incident-${selectedIncident}`)?.scrollIntoView({block:"nearest"})},[tab,selectedIncident]);

  const filtered=useMemo(()=>trains.filter(t=>{
    if(delayFilter==="late" && (t.delay_seconds??0)<300)return false;
    if(delayFilter==="severe" && (t.delay_seconds??0)<900)return false;
    return true;
  }).sort((a,b)=>Number(a.status==="arrived")-Number(b.status==="arrived")||(b.delay_seconds??-1)-(a.delay_seconds??-1)),[trains,delayFilter]);
  const visibleStats=useMemo(()=>({
    onTime:filtered.filter(t=>t.status!=="canceled"&&t.delay_seconds!==null&&t.delay_seconds<=300).length,
    delayed15:filtered.filter(t=>t.status!=="canceled"&&t.delay_seconds!==null&&t.delay_seconds>900).length
  }),[filtered]);
  const mapTrains=useMemo(()=>detail&&selected?[...trains.filter(t=>t.id!==detail.id),detail]:trains,[trains,detail,selected]);
  const stationGroups=useMemo(()=>{
    const visible=new Set(mapTrains.map(t=>t.id)),groups:StationGroup[]=[];
    for(const row of stationRows){if(!visible.has(row.train_id))continue;
      const group=groups.find(s=>Math.hypot((s.lon-row.lon)*111320*Math.cos(row.lat*Math.PI/180),(s.lat-row.lat)*111320)<400);
      if(group){if(!group.trainIds.includes(row.train_id))group.trainIds.push(row.train_id);
        if(row.name.toLowerCase().includes("centrale")&&!group.name.toLowerCase().includes("centrale"))group.name=placeName(row.name);
      }else groups.push({name:placeName(row.name),lon:row.lon,lat:row.lat,trainIds:[row.train_id]});
    }
    return groups.filter(s=>s.trainIds.length>=2);
  },[stationRows,mapTrains]);
  useEffect(()=>{if(!selectedStation)return;let canceled=false;
    const p=new URLSearchParams({lon:String(selectedStation.lon),lat:String(selectedStation.lat)});
    fetch(`/api/stations/board?${p}`).then(r=>r.ok?r.json():{trains:[]}).then(x=>{if(!canceled)setStationBoard((x.trains??[]).map((t:BoardTrain)=>({...t,origin:placeName(t.origin),destination:placeName(t.destination)})))}).catch(()=>{if(!canceled)setStationBoard([])});
    return()=>{canceled=true};},[selectedStation,updated]);
  const boardTrains=useMemo(()=>stationBoard.filter(t=>{
    const epoch=Number(boardMode==="departures"?t.departure_time:t.arrival_time);
    const validDirection=boardMode==="departures"?t.stop_sequence<t.total_stops:t.stop_sequence>1;
    return validDirection&&epoch>0&&epoch>Date.now()/1000-1800&&epoch<Date.now()/1000+3*3600;
  }).sort((a,b)=>Number(boardMode==="departures"?a.departure_time:a.arrival_time)-Number(boardMode==="departures"?b.departure_time:b.arrival_time)).slice(0,80),[stationBoard,selectedStation,boardMode]);
  const nearStationTrains=useMemo(()=>selectedStation?selectedStation.trainIds.map(id=>mapTrains.find(t=>t.id===id)).filter((t):t is Train=>Boolean(t)):[],[selectedStation,mapTrains]);
  const incidentGeo:Geo=useMemo(()=>({type:"FeatureCollection",features:incidents.filter(i=>i.geometry).map(i=>({type:"Feature",properties:{id:i.id,kind:i.kind},geometry:i.geometry}))}),[incidents]);
  const progress=useMemo(()=>detail?journeyProgress(detail.stops??[],detail.progress_fraction,detail.route_offset_m,
    detail.observed_at,detail.status,detail.confidence):null,[detail]);
  const routeHeading=useMemo(()=>detail?.lon!=null&&detail.lat!=null&&detail.route&&["LineString","MultiLineString"].includes(detail.route.type)
    ?matchOrderedRoute(detail.route as RailLine,[detail.lon,detail.lat]):null,[detail]);
  useEffect(()=>{
    if(!selected){lastFocusedRef.current=null;return}
    if(!detail||detail.id!==selected||!progress||progress.kind==="unknown"||lastFocusedRef.current===selected)return;
    lastFocusedRef.current=selected;
    if(window.innerWidth<=700)return;
    const list=stopListRef.current,index=progress.kind==="between"?progress.to:progress.index;
    const row=list?.children.item(index) as HTMLElement|null;
    if(list&&row)list.scrollTop=Math.max(0,row.offsetTop-list.offsetTop-72);
  },[selected,detail,progress]);
  const operators=useMemo(()=>sources.map(s=>s.id),[sources]);
  const freshestSource=useMemo(()=>sources.map(s=>s.last_realtime_at).filter((s):s is string=>Boolean(s)).sort().at(-1)??null,[sources]);
  const onBounds=useCallback((b:string,z:number)=>{setBbox(b);setZoom(z)},[]);

  const trend=useMemo(()=>(metrics?.history??[]).filter(h=>h.average_delay_minutes!==null)
    .map(h=>({day:String(h.day).slice(0,10),value:Number(h.average_delay_minutes)})).reverse(),[metrics]);
  const trendLatest=trend.at(-1)?.value??null;
  const trendAvg=trend.length?trend.reduce((a,b)=>a+b.value,0)/trend.length:null;
  const share=useMemo(()=>{const l=metrics?.live;if(!l)return null;
    const parts=[{key:"good",label:"In orario",n:l.on_time,color:"var(--dot-good)"},{key:"warn",label:"5–15 min",n:l.delayed_5_15,color:"var(--dot-warn)"},
      {key:"bad",label:"Oltre 15 min",n:l.delayed_15_plus,color:"var(--dot-bad)"},{key:"off",label:"Soppressi",n:l.canceled,color:"var(--off)"}];
    return {parts,total:parts.reduce((a,b)=>a+b.n,0)}},[metrics]);
  const fmt1=useCallback((n:number)=>n.toLocaleString("it-IT",{minimumFractionDigits:1,maximumFractionDigits:1}),[]);
  const tabs=[{id:"trains",label:"Treni",count:filtered.length},{id:"incidents",label:"Avvisi",count:incidents.length},{id:"trend",label:"Andamento",count:null}] as const;

  return <MotionConfig reducedMotion="user"><main className="app-shell">
    <section className="workspace">
      <motion.aside className={`sidebar ${mobilePanel?"mobile-open":""}`} drag={isMobile?"y":false} dragListener={false} dragControls={sheetDrag}
        dragConstraints={{top:0,bottom:collapsedY}} dragElastic={{top:0.04,bottom:0.12}} dragMomentum={false}
        animate={isMobile?{y:mobilePanel?0:collapsedY}:{y:0}} transition={{type:"spring",bounce:0,duration:.42}}
        onDragEnd={(_,info)=>{const open=info.velocity.y<-250||(info.velocity.y<250&&info.offset.y<-60)?true:info.velocity.y>250||info.offset.y>60?false:mobilePanel;setMobilePanel(open)}}>
        <motion.div className="sidebar-inner" initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:.4,ease}}>
          <h1 className="sr-only">Treyn, treni in Italia in tempo reale</h1>
          <div className="sheet-grip" onPointerDown={e=>{if(isMobile)sheetDrag.start(e)}} onClick={()=>isMobile&&setMobilePanel(v=>!v)}>
            <span className="sheet-handle" aria-hidden="true"/>
            <div className="brand-row">
              <Logo/>
              <div className="top-actions">
                <div className="live" title={error?"Connessione al server assente":`Feed aggiornato ${freshestSource?age(freshestSource):"in attesa"}`}><span className={`live-dot ${error?"offline":""}`}/>
                  {error?<b>Offline</b>:<span className="label num">{freshestSource?age(freshestSource):"in attesa"}</span>}</div>
                <button className="icon-btn" onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();toggleTheme()}} aria-label={theme==="dark"?"Passa al tema chiaro":"Passa al tema scuro"} title={theme==="dark"?"Tema chiaro":"Tema scuro"}>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span key={theme} initial={{y:-14,opacity:0,rotate:-40}} animate={{y:0,opacity:1,rotate:0}} exit={{y:14,opacity:0,rotate:40}} transition={{duration:.22,ease}} style={{display:"grid"}}>
                      {theme==="dark"?<Sun size={16} strokeWidth={1.5}/>:<Moon size={16} strokeWidth={1.5}/>}
                    </motion.span>
                  </AnimatePresence>
                </button>
              </div>
            </div>
          <div className="stats">
            <div className="stat lead"><span>{search?"Risultati":"Nell’area visibile"}</span><strong><FlipNumber value={updated?filtered.length:null}/></strong></div>
            <div className="stat good"><span>In orario</span><strong><FlipNumber value={updated?visibleStats.onTime:null}/></strong></div>
            <div className="stat bad"><span>Oltre 15 min</span><strong><FlipNumber value={updated?visibleStats.delayed15:null}/></strong></div>
          </div>
          </div>
          <p className="stats-note">Treni in circolazione in Italia: corse, ritardi e avvisi RFI. Posizioni stimate, dati degli ultimi 20 min{metrics?`. Nei feed: ${metrics.live.observed} corse, ${metrics.live.without_position} senza posizione`:""}</p>
          <div className="tabs" role="tablist" aria-label="Vista dati">
            {tabs.map(t=><button key={t.id} role="tab" aria-selected={tab===t.id} className={tab===t.id?"active":""} onClick={()=>setTab(t.id)}>
              {tab===t.id&&<motion.span layoutId="sidebar-tab" className="tab-pill" transition={{type:"spring",bounce:0,duration:.35}}/>}
              {t.label}{t.count!==null&&<span className="count">{t.count}</span>}
            </button>)}
          </div>
          {tab==="trains"?<>
            <div className="filters">
              <label className="search-box"><Search size={16} strokeWidth={1.5}/><input ref={searchRef} aria-label="Cerca treno o stazione" placeholder="Numero treno o stazione" value={search} onChange={e=>setSearch(e.target.value)}/>
                {search?<button className="icon-btn" style={{width:24,height:24,border:0,background:"none"}} onClick={()=>setSearch("")} aria-label="Cancella ricerca"><X size={14}/></button>:<span className="kbd" aria-hidden="true">/</span>}</label>
              <div className="select-row">
                <label className="select"><span className="sr-only">Operatore</span><select className={operator?"set":""} value={operator} onChange={e=>setOperator(e.target.value)}><option value="">Operatori</option>{operators.map(o=><option key={o} value={o}>{sources.find(s=>s.id===o)?.name||o}</option>)}</select><ChevronDown size={16} strokeWidth={1.5}/></label>
                <label className="select"><span className="sr-only">Categoria</span><select className={category?"set":""} value={category} onChange={e=>setCategory(e.target.value)}><option value="">Categorie</option><option value="REG">Regionali</option><option value="FR">Frecce</option><option value="IC">Intercity</option><option value="AV">Alta velocità</option></select><ChevronDown size={16} strokeWidth={1.5}/></label>
                <label className="select"><span className="sr-only">Stato</span><select className={delayFilter?"set":""} value={delayFilter} onChange={e=>setDelayFilter(e.target.value)}><option value="">Ogni stato</option><option value="late">Ritardo da 5 min</option><option value="severe">Ritardo da 15 min</option><option value="canceled">Soppressi</option></select><ChevronDown size={16} strokeWidth={1.5}/></label>
              </div>
            </div>
            <div className="list-heading"><b>{search?"Risultati ricerca":"Ordinati per ritardo"}</b><span className="num">{filtered.length} corse</span></div>
            <div className="scroll-list">{filtered.length?filtered.slice(0,250).map(t=><button key={t.id} className={`train-row ${selected===t.id?"selected":""}`} onClick={()=>{setSelected(t.id);setMobilePanel(false)}}>
              <span className={`signal ${tone(t.delay_seconds,t.status)}`} aria-hidden="true"/>
              <span className="train-main"><b><span className="cat">{t.category}</span><span className="num">{t.train_number}</span><span className="op">{operatorNames[t.operator]??t.operator}</span></b><small>{t.origin||"Origine n.d."} → {t.destination||"Destinazione n.d."}</small></span>
              <span className={`delay ${tone(t.delay_seconds,t.status)}`}>{delayLabel(t.delay_seconds,t.status)}</span>
            </button>):<div className="empty-state">Nessun treno con questi filtri. Sposta la mappa o cambia la ricerca</div>}</div>
          </>:tab==="incidents"?<div className="scroll-list incidents-list" style={{paddingTop:12}}>{incidents.length?incidents.map(i=>{const open=selectedIncident===i.id;return <div key={i.id} id={`incident-${i.id}`} className={`incident-card ${open?"open":""}`}>
            <button className="incident-open" aria-expanded={open} onClick={()=>setSelectedIncident(open?null:i.id)}>
              {i.kind==="works"?<Construction size={16} strokeWidth={1.5} className="kind-works"/>:<AlertTriangle size={16} strokeWidth={1.5} className="kind-disruption"/>}
              <span className="incident-text"><b>{i.title}</b><small>{i.kind==="works"?"Lavori":"Circolazione"} · dal {i.published_at?new Date(i.published_at).toLocaleDateString("it-IT"):"n.d."} al {i.valid_until?new Date(i.valid_until).toLocaleDateString("it-IT"):"n.d."}</small></span>
              <ChevronDown size={16} strokeWidth={1.5} className="incident-chev"/>
            </button>
            <AnimatePresence initial={false}>{open&&<motion.div className="incident-body" initial={{height:0,opacity:0}} animate={{height:"auto",opacity:1}} exit={{height:0,opacity:0}} transition={{duration:.28,ease}}>
              <p>{i.body||"Testo non disponibile."}</p><a href={i.url} target="_blank" rel="noreferrer">Avviso originale RFI <ExternalLink size={14} strokeWidth={1.5}/></a></motion.div>}</AnimatePresence>
          </div>}):<div className="empty-state">Nessun avviso in corso</div>}</div>
          :<div className="scroll-list"><div className="trend">
            <section>
              <div className="trend-head"><div><h3>Ritardo medio</h3><p className="sub">Al giorno, ultimi {trend.length||30} giorni</p></div>
                <div className="trend-figure"><strong>{trendLatest!==null?<><FlipNumber value={trendLatest} format={fmt1}/> min</>:"—"}</strong><small>{trendAvg!==null?`oggi, media ${fmt1(trendAvg)} min`:"oggi"}</small></div></div>
              <TrendChart data={trend}/>
            </section>
            {share&&share.total>0&&<section className="share">
              <div><h3>Stato delle corse ora</h3><p className="sub">{share.total} corse nei feed negli ultimi 10 min</p></div>
              <div className="share-bar" role="img" aria-label={share.parts.map(p=>`${p.label} ${p.n}`).join(", ")}>
                {share.parts.filter(p=>p.n>0).map((p,k)=><motion.i key={p.key} style={{background:p.color}} initial={{flexGrow:0}} animate={{flexGrow:p.n}} transition={{duration:.6,delay:k*.05,ease}}/>)}
              </div>
              <ul className="share-list">{share.parts.map(p=><li key={p.key}><i style={{background:p.color}}/>{p.label}<b>{Math.round(p.n/share.total*100)}%</b></li>)}</ul>
            </section>}
            <section><h3>Fonti</h3><p className="sub">Ultimo dato ricevuto da ciascun feed</p>
              <div className="sources-table" style={{marginTop:8}}>{sources.map(s=><div key={s.id} title={s.last_error??undefined}><i className={s.status==="live"?"ok":""}/>{s.name}<span>{s.observed_count} corse</span><span>{age(s.last_realtime_at)}</span></div>)}</div>
            </section>
          </div></div>}
          <div className="source-footer"><div className="source-row">{sources.map(s=><span key={s.id} className="source-pill" title={`${s.observed_count} corse osservate · aggiornato ${age(s.last_realtime_at)}${s.last_error?` · ${s.last_error}`:""}`}><i className={s.status==="live"?"ok":""}/>{s.name}<span className="mono">{s.observed_count}</span></span>)}</div><small>© OpenStreetMap · Natural Earth · GeoNames · BusOne · RFI</small></div>
        </motion.div>
      </motion.aside>
      <div className="map-panel">
        <RailMap theme={theme} trains={mapTrains} stations={stationGroups} network={network} incidents={incidentGeo} selected={selected} detail={detail}
          onSelect={id=>{setSelectedStation(null);setSelected(id);setMobilePanel(false)}}
          onStationSelect={station=>{setSelected(null);setSelectedStation(station);setStationBoard([]);setBoardMode("departures");setMobilePanel(false)}}
          onIncidentSelect={id=>{setSelectedIncident(id);setTab("incidents");setMobilePanel(true)}} onBounds={onBounds}/>
        <div className="map-legend float"><span><i className="legend-dot good"/>In orario</span><span><i className="legend-dot warn"/>Da 5 min</span><span><i className="legend-dot bad"/>Da 15 min</span><span className="legend-incident"><i/>Avviso RFI</span><span className="legend-note">La punta indica la direzione</span></div>
        <AnimatePresence mode="wait">
        {selectedStation&&<motion.div key={`station-${selectedStation.name}`} className="detail-card station-card" {...panel}>
          <button className="icon-btn close-detail" onClick={()=>setSelectedStation(null)} aria-label="Chiudi stazione"><X size={16} strokeWidth={1.5}/></button>
          <div className="detail-overline">Stazione<span className="sep"/>{selectedStation.trainIds.length} treni vicini sulla mappa</div>
          <div className="detail-title"><div><span className="plate">{selectedStation.name}</span><span className="sub">Arrivi e partenze delle corse osservate</span></div></div>
          <div className="nearby-title">Vicino alla stazione<span>posizioni anche stimate</span></div>
          <div className="nearby-trains">{nearStationTrains.map(t=><button key={t.id} onClick={()=>{setSelectedStation(null);setSelected(t.id)}}><b><span className="cat">{t.category}</span> <span className="num">{t.train_number}</span></b><span className={`delay ${tone(t.delay_seconds,t.status)}`}>{delayLabel(t.delay_seconds,t.status)}</span></button>)}</div>
          <div className="board">
            <div className="tabs" role="tablist" aria-label="Tabellone stazione">
              {(["departures","arrivals"] as const).map(m=><button key={m} role="tab" aria-selected={boardMode===m} className={boardMode===m?"active":""} onClick={()=>setBoardMode(m)}>
                {boardMode===m&&<motion.span layoutId="board-tab" className="tab-pill" transition={{type:"spring",bounce:0,duration:.35}}/>}{m==="departures"?"Partenze":"Arrivi"}</button>)}
            </div>
            <div className="board-heading"><span>Ora</span><span>{boardMode==="departures"?"Treno e destinazione":"Treno e provenienza"}</span><span>Bin.</span><span>Stato</span></div>
            <div className="board-list">{boardTrains.length?boardTrains.map((t,row)=>{
              const time=boardMode==="departures"?t.scheduled_departure:t.scheduled_arrival;
              const epoch=boardMode==="departures"?t.departure_time:t.arrival_time;
              const delay=boardMode==="departures"?t.departure_delay_seconds:t.arrival_delay_seconds;
              const shownTime=time&&delay!==null?delayedClockTime(time,Number(delay))??hhmm(epoch||time):hhmm(epoch||time);
              const near=selectedStation.trainIds.includes(t.id);
              return <button key={`${boardMode}-${t.id}`} className="board-row" onClick={()=>{setSelectedStation(null);setSelected(t.id)}}>
                <FlapText className="board-time" text={shownTime} delay={Math.min(row,10)*40}/>
                <span className="board-main"><b>{boardMode==="departures"?t.destination:t.origin}</b><small>{t.category} {t.train_number}</small>{near?<em>Vicino alla stazione</em>:null}</span>
                <span className="board-platform">{t.platform??"—"}{t.platform&&t.platform_kind!=="assigned"?<small>prog.</small>:null}</span>
                <span className={`board-state ${tone(t.delay_seconds,t.status)}`}>{delayLabel(t.delay_seconds,t.status)}</span>
              </button>;
            }):<div className="empty-state">Nessuna corsa con orario recente o nelle prossime tre ore</div>}</div>
          </div>
          <p className="board-footnote">Binario assegnato quando il feed lo comunica, altrimenti programmato (prog.). La vicinanza sulla mappa deriva da posizioni anche stimate.</p>
        </motion.div>}
        {selected&&detail&&<motion.div key={`train-${selected}`} className="detail-card" {...panel}>
          <button className="icon-btn close-detail" onClick={()=>setSelected(null)} aria-label="Chiudi dettaglio"><X size={16} strokeWidth={1.5}/></button>
          <div className="detail-scroll">
          <div className="detail-overline">{operatorNames[detail.operator]??detail.operator}<span className="sep"/>{detail.status==="arrived"?`Arrivato a ${detail.destination}`:detail.lon===null?"Posizione non disponibile":detail.position_kind==="measured"?"Posizione rilevata":"Posizione stimata"}</div>
          <div className="detail-title"><div><strong><span className="cat">{detail.category}</span><span className="num">{detail.train_number}</span></strong><span className="detail-route">{detail.origin}<ArrowRight size={14} strokeWidth={1.5}/>{detail.destination}</span></div><span className={`delay detail-delay ${tone(detail.delay_seconds,detail.status)}`}>{delayLabel(detail.delay_seconds,detail.status)}</span></div>
          <TrainPreview3D theme={theme} category={detail.category} operator={detail.operator} status={detail.status} delay={detail.delay_seconds}/>
          <div className="facts"><div><small>Ultimo dato</small><b>{age(detail.observed_at)}</b></div><div><small>Incertezza</small><b>{detail.uncertainty_m?`±${(detail.uncertainty_m/1000).toLocaleString("it-IT",{maximumFractionDigits:1,minimumFractionDigits:1})} km`:"n.d."}</b></div><div><small>Velocità media*</small><b>{detail.speed_kmh&&detail.confidence!=="stale"?`${Math.round(detail.speed_kmh)} km/h`:"n.d."}</b></div></div>
          <div className="direction"><span className="direction-arrow" style={{transform:`rotate(${routeHeading?.bearing??detail.bearing??0}deg)`}}><ArrowUp size={16} strokeWidth={1.75}/></span><div><b>Direzione {detail.destination||"n.d."}</b><span>{compass(routeHeading?.bearing??detail.bearing)} · {routeHeading?"allineata al percorso":"dal feed"}</span></div></div>
          <p className="detail-note">Stima {detail.confidence==="medium"?"recente":detail.confidence==="low"?"a bassa confidenza":"con dato scaduto"}: il cerchio sulla mappa indica l’incertezza. {detail.speed_kmh&&detail.confidence!=="stale"?`* ${detail.speed_kind?.startsWith("recent_route_")?"Media recente lungo il percorso fra due posizioni del feed, non velocità istantanea.":detail.speed_kind==="planned_previous_segment_average"?"Media programmata del tratto precedente, da distanza e orario.":"Media stimata del tratto precedente dagli orari del feed."}`:"* Velocità non determinabile con i dati disponibili."}</p>
          <div className="section-label">Percorso e fermate<span>{detail.stops?.length??0}</span></div>
          {progress?.kind==="between"?<div className="journey-status"><span className="journey-kicker">Tratto attuale, posizione stimata</span><strong>{detail.stops[progress.from].name}<ArrowRight size={14} strokeWidth={1.5}/>{detail.stops[progress.to].name}</strong><div className="journey-track"><motion.i initial={{scaleX:0}} animate={{scaleX:progress.segmentFraction}} transition={{duration:.8,ease}} style={{width:"100%"}}/></div></div>
          :progress?.kind==="at"?<div className="journey-status"><span className="journey-kicker">Posizione stimata</span><strong>Nei pressi di {detail.stops[progress.index].name}</strong><small>{progress.index<detail.stops.length-1?`Prossima fermata: ${detail.stops[progress.index+1].name}`:"Vicino alla destinazione"}</small></div>
          :<div className="journey-status"><span className="journey-kicker">Avanzamento non determinabile</span><small>{progress?.reason??"Posizione lungo il percorso non disponibile."}</small></div>}
          <div className="stops-list" ref={stopListRef}>{(detail.stops??[]).map((s,index)=>{
            const phase=progress?.kind==="at"?(index<progress.index?"past":index===progress.index?"current":"future"):
              progress?.kind==="between"?(index<=progress.from?"past":index===progress.to?"next":"future"):"unknown";
            const label=phase==="past"?"Superata*":phase==="current"?"Posizione attuale*":phase==="next"?"Prossima fermata":"";
            return <div key={s.sequence} className={`stop ${phase} ${s.canceled?"canceled":""}`}><span className="stop-node"/><span className="stop-text"><b>{s.name}</b>{label&&<small className="stop-phase">{label}</small>}{s.platform?<small className="platform">Binario {s.platform}{s.platformKind==="assigned"?"":", programmato"}</small>:null}</span><time>{stopClock(s)}<small>{hhmm(s.scheduledArrival||s.scheduledDeparture)}</small></time></div>;
          })}</div>
          {progress&&progress.kind!=="unknown"?<p className="journey-footnote">* Avanzamento dedotto dalla posizione stimata, non da un passaggio confermato in stazione</p>:null}
          </div>
        </motion.div>}
        </AnimatePresence>
      </div>
    </section>
  </main></MotionConfig>;
}
