"use client";
import { useCallback,useEffect,useMemo,useRef,useState } from "react";
import RailMap,{Train,StationGroup} from "./RailMap";
import TrainPreview3D from "./TrainPreview3D";
import {delayedClockTime} from "@/lib/stop-time";
import {journeyProgress} from "@/lib/journey-progress";
import {matchOrderedRoute,type RailLine} from "@/lib/rail-alignment";

type Geo={type:"FeatureCollection";features:unknown[]};
type Incident={id:string;kind:string;title:string;body:string;url:string;published_at:string|null;valid_until:string|null;observed_at:string;geometry?:unknown};
type Source={id:string;name:string;status:string;last_realtime_at:string|null;last_static_at:string|null;last_error:string|null;observed_count:number};
type Stop={name:string;platform:string|null;platformKind:"assigned"|"scheduled"|null;sequence:number;shapeDistanceMeters:number|null;scheduledArrival:string;scheduledDeparture:string;arrivalTime:string|null;departureTime:string|null;arrivalDelaySeconds:number|null;canceled:boolean};
type Detail=Train&{service_date:string;stops:Stop[];route:{type:string;coordinates:number[][]|number[][][]}|null;
  progress_fraction:number|null;route_offset_m:number|null;uncertainty_m:number|null};
type Metrics={live:{observed:number;without_position:number;on_time:number;delayed_5_15:number;delayed_15_plus:number;canceled:number};history:unknown[]};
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
  if(seconds===null)return "n.d.";
  const min=Math.round(seconds/60);
  return min<=0?"In orario":`+${min} min`;
}
function tone(seconds:number|null,status?:string) {
  if(status==="canceled")return "muted";
  if(seconds===null)return "unknown";
  if(seconds>=900)return "bad";
  if(seconds>=300)return "warn";
  return "good";
}
function compass(bearing:number|null){
  if(bearing===null)return "Direzione non disponibile";
  const points=["N","NE","E","SE","S","SO","O","NO"];
  return `${points[Math.round(((bearing%360)+360)%360/45)%8]} · ${Math.round(bearing)}°`;
}

export default function Dashboard() {
  const [trains,setTrains]=useState<Train[]>([]),[network,setNetwork]=useState<Geo>(empty);
  const [incidents,setIncidents]=useState<Incident[]>([]),[sources,setSources]=useState<Source[]>([]);
  const [metrics,setMetrics]=useState<Metrics|null>(null),[selected,setSelected]=useState<string|null>(null);
  const [detail,setDetail]=useState<Detail|null>(null),[search,setSearch]=useState(""),[operator,setOperator]=useState("");
  const [category,setCategory]=useState(""),[delayFilter,setDelayFilter]=useState(""),[tab,setTab]=useState<"trains"|"incidents">("trains");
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
    try {const r=await fetch(`/api/trains?${params}`);if(!r.ok)throw Error();const x=await r.json();setTrains(x.trains);setUpdated(x.generatedAt);setError(false)}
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
    fetch(`/api/trains/${encodeURIComponent(selected)}`).then(r=>r.ok?r.json():null).then(x=>{if(!canceled)setDetail(x)});
    return()=>{canceled=true};},[selected,updated]);
  useEffect(()=>{if(tab==="incidents"&&selectedIncident)document.getElementById(`incident-${selectedIncident}`)?.scrollIntoView({block:"nearest"})},[tab,selectedIncident]);

  const filtered=useMemo(()=>trains.filter(t=>{
    if(delayFilter==="late" && (t.delay_seconds??0)<300)return false;
    if(delayFilter==="severe" && (t.delay_seconds??0)<900)return false;
    return true;
  }).sort((a,b)=>(b.delay_seconds??-1)-(a.delay_seconds??-1)),[trains,delayFilter]);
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
        if(row.name.toLowerCase().includes("centrale")&&!group.name.toLowerCase().includes("centrale"))group.name=row.name;
      }else groups.push({name:row.name,lon:row.lon,lat:row.lat,trainIds:[row.train_id]});
    }
    return groups.filter(s=>s.trainIds.length>=2);
  },[stationRows,mapTrains]);
  useEffect(()=>{if(!selectedStation)return;let canceled=false;
    const p=new URLSearchParams({lon:String(selectedStation.lon),lat:String(selectedStation.lat)});
    fetch(`/api/stations/board?${p}`).then(r=>r.ok?r.json():{trains:[]}).then(x=>{if(!canceled)setStationBoard(x.trains??[])}).catch(()=>{if(!canceled)setStationBoard([])});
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

  return <main className="app-shell">
    <header className="topbar">
      <div className="brand"><span className="brand-mark">⌁</span><span>FERROVIA<span className="brand-light"> LIVE</span></span><span className="brand-country">ITALIA</span></div>
      <div className="top-status"><span className={`live-dot ${error?"offline":""}`}/><span>{error?"Connessione assente":"Aggiornamento automatico"}</span><span className="status-time">Feed {freshestSource?age(freshestSource):"in attesa"}</span></div>
    </header>
    <section className="workspace">
      <aside className={`sidebar ${mobilePanel?"mobile-open":""}`}>
        <div className="sidebar-inner">
          <div className="section-heading"><span>OSSERVATORIO FERROVIARIO</span><span className="micro">01 / IT</span></div>
          <h1>La rete, <em>in movimento.</em></h1>
          <p className="intro">Segui corse, ritardi e avvisi sulla rete italiana. Ogni posizione mostra la propria affidabilità.</p>
          <div className="metric-grid">
            <div className="metric main"><span>{search?"RISULTATI RICERCA":"CORSE NELL’AREA"}</span><strong>{updated?filtered.length:"—"}</strong></div>
            <div className="metric"><span>IN ORARIO</span><strong>{updated?visibleStats.onTime:"—"}</strong></div>
            <div className="metric"><span>RITARDO &gt;15′</span><strong className="bad-text">{updated?visibleStats.delayed15:"—"}</strong></div>
          </div>
          <p className="metric-scope">Le schede seguono la mappa e i filtri (dati fino a 20 min). {metrics?`Nei feed negli ultimi 10 min: ${metrics.live.observed} corse, di cui ${metrics.live.without_position} senza posizione.`:""}</p>
          <div className="tabs" role="tablist" aria-label="Vista dati">
            <button role="tab" aria-selected={tab==="trains"} className={tab==="trains"?"active":""} onClick={()=>setTab("trains")}>Treni <span>{filtered.length}</span></button>
            <button role="tab" aria-selected={tab==="incidents"} className={tab==="incidents"?"active":""} onClick={()=>setTab("incidents")}>Avvisi <span>{incidents.length}</span></button>
          </div>
          {tab==="trains"?<>
            <div className="filters">
              <label className="search-box"><span>⌕</span><input aria-label="Cerca treno o stazione" placeholder="Numero treno o stazione" value={search} onChange={e=>setSearch(e.target.value)}/></label>
              <div className="select-row">
                <select aria-label="Operatore" value={operator} onChange={e=>setOperator(e.target.value)}><option value="">Tutti gli operatori</option>{operators.map(o=><option key={o} value={o}>{sources.find(s=>s.id===o)?.name||o}</option>)}</select>
                <select aria-label="Ritardo" value={delayFilter} onChange={e=>setDelayFilter(e.target.value)}><option value="">Ogni stato</option><option value="late">Ritardo ≥5′</option><option value="severe">Ritardo ≥15′</option><option value="canceled">Soppressi</option></select>
              </div>
              <select className="category-select" aria-label="Categoria" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Tutte le categorie</option><option value="REG">Regionali</option><option value="FR">Frecce</option><option value="IC">Intercity</option><option value="AV">Alta velocità</option></select>
            </div>
            <div className="list-heading"><span>{search?"RISULTATI RICERCA":"CORSE NELL’AREA"}</span><span>{filtered.length} risultati</span></div>
            <div className="scroll-list">{filtered.length?filtered.slice(0,250).map(t=><button key={t.id} className={`train-row ${selected===t.id?"selected":""}`} onClick={()=>{setSelected(t.id);setMobilePanel(false)}}>
              <span className={`train-badge ${tone(t.delay_seconds,t.status)}`}/><span className="train-main"><b><span className="category-tag">{t.category}</span> {t.train_number}</b><small>{t.origin||"Origine n.d."} <span className="row-arrow">→</span> {t.destination||"Destinazione n.d."}</small></span>
              <span className={`delay ${tone(t.delay_seconds,t.status)}`}>{delayLabel(t.delay_seconds,t.status)}</span>
            </button>):<div className="empty-state">Nessun treno visibile con questi filtri. Sposta la mappa o modifica la ricerca.</div>}</div>
          </>:<div className="scroll-list incidents-list">{incidents.length?incidents.map(i=><div key={i.id} id={`incident-${i.id}`} className="incident-card"><button className="incident-open" aria-expanded={selectedIncident===i.id} onClick={()=>setSelectedIncident(selectedIncident===i.id?null:i.id)}><span className={`incident-kind ${i.kind}`}>{i.kind==="works"?"LAVORI":"CIRCOLAZIONE"}</span><b>{i.title}</b><small>{i.published_at?new Date(i.published_at).toLocaleDateString("it-IT"):"Data n.d."} · valido fino a {i.valid_until?new Date(i.valid_until).toLocaleDateString("it-IT"):"n.d."}</small></button>{selectedIncident===i.id?<div className="incident-body"><p>{i.body||"Testo non disponibile."}</p><a href={i.url} target="_blank" rel="noreferrer">Avviso originale RFI ↗</a></div>:null}</div>):<div className="empty-state">Nessun avviso disponibile.</div>}</div>}
          <div className="source-footer"><span>FONTI E COPERTURA</span><div>{sources.map(s=><span key={s.id} className="source-pill" title={`${s.observed_count} corse osservate · aggiornato ${age(s.last_realtime_at)}${s.last_error?` · ${s.last_error}`:""}`}><i className={s.status==="live"?"ok":""}/>{s.name} · {s.observed_count}</span>)}</div><small>© OpenStreetMap · Natural Earth · GeoNames · BusOne · RFI</small></div>
        </div>
      </aside>
      <div className="map-panel">
        <RailMap trains={mapTrains} stations={stationGroups} network={network} incidents={incidentGeo} selected={selected} detail={detail}
          onSelect={id=>{setSelectedStation(null);setSelected(id);setMobilePanel(false)}}
          onStationSelect={station=>{setSelected(null);setSelectedStation(station);setStationBoard([]);setBoardMode("departures");setMobilePanel(false)}}
          onIncidentSelect={id=>{setSelectedIncident(id);setTab("incidents");setMobilePanel(true)}} onBounds={onBounds}/>
        <div className={`map-heading ${selected?"with-selection":""}`}><span className="eyebrow"><span className="heading-pulse"/> RETE NAZIONALE · LIVE</span><strong>Italia <span>/</span> {filtered.length} {search?"risultati ricerca":"corse nell’area"}</strong><small>Treni animati tra aggiornamenti · posizione indicativa</small></div>
        <div className="map-legend"><span className="legend-title">LEGENDA</span><span><i className="legend-dot good"/>In orario</span><span><i className="legend-dot warn"/>+5′</span><span><i className="legend-dot bad"/>+15′</span><span className="legend-incident"><i/>Avviso RFI</span><span className="legend-note">Binari principali OSM · punta del treno = direzione</span></div>
        {selectedStation&&<div className="detail-card station-card">
          <button className="close-detail" onClick={()=>setSelectedStation(null)} aria-label="Chiudi stazione">×</button>
          <div className="detail-overline">STAZIONE · {selectedStation.trainIds.length} TRENI VICINI SULLA MAPPA</div>
          <div className="detail-title"><div><strong>{selectedStation.name}</strong><span>Arrivi e partenze dalle corse osservate</span></div></div>
          <div className="nearby-title">POSIZIONI VICINE <span>anche stimate</span></div>
          <div className="nearby-trains">{nearStationTrains.map(t=><button key={t.id} onClick={()=>{setSelectedStation(null);setSelected(t.id)}}><b>{t.category} {t.train_number}</b><span className={`delay ${tone(t.delay_seconds,t.status)}`}>{delayLabel(t.delay_seconds,t.status)}</span></button>)}</div>
          <div className="board-tabs" role="tablist" aria-label="Tabellone stazione">
            <button role="tab" aria-selected={boardMode==="departures"} className={boardMode==="departures"?"active":""} onClick={()=>setBoardMode("departures")}>Partenze</button>
            <button role="tab" aria-selected={boardMode==="arrivals"} className={boardMode==="arrivals"?"active":""} onClick={()=>setBoardMode("arrivals")}>Arrivi</button>
          </div>
          <div className="board-heading"><span>ORA · TRENO / DESTINAZIONE</span><span>BINARIO · STATO</span></div>
          <div className="board-list">{boardTrains.length?boardTrains.map(t=>{
            const time=boardMode==="departures"?t.scheduled_departure:t.scheduled_arrival;
            const epoch=boardMode==="departures"?t.departure_time:t.arrival_time;
            const delay=boardMode==="departures"?t.departure_delay_seconds:t.arrival_delay_seconds;
            const shownTime=time&&delay!==null?delayedClockTime(time,Number(delay))??hhmm(epoch||time):hhmm(epoch||time);
            const near=selectedStation.trainIds.includes(t.id);
            return <button key={t.id} className="board-row" onClick={()=>{setSelectedStation(null);setSelected(t.id)}}>
              <span className="board-time">{shownTime}</span>
              <span className="board-main"><b>{t.category} {t.train_number}</b><small>{boardMode==="departures"?`→ ${t.destination}`:`← ${t.origin}`}</small>{near?<em>Vicino alla stazione · posizione indicativa</em>:null}</span>
              <span className="board-state"><b>{t.platform?`Bin. ${t.platform}${t.platform_kind==="assigned"?"":" · prog."}`:"Bin. n.d."}</b><small className={`delay ${tone(t.delay_seconds,t.status)}`}>{delayLabel(t.delay_seconds,t.status)}</small></span>
            </button>;
          }):<div className="empty-state">Nessuna corsa osservata con orario recente o nelle prossime tre ore.</div>}</div>
          <p className="board-footnote">Binario assegnato quando comunicato dal feed; altrimenti dato programmato o non disponibile. La vicinanza sulla mappa deriva da posizioni anche stimate.</p>
        </div>}
        {selected&&detail&&<div className="detail-card">
          <button className="close-detail" onClick={()=>setSelected(null)} aria-label="Chiudi dettaglio">×</button>
          <div className="detail-overline">{detail.operator.toUpperCase()} · {detail.lon===null?"POSIZIONE NON DISPONIBILE":detail.position_kind==="measured"?"POSIZIONE RILEVATA":"POSIZIONE STIMATA"}</div>
          <div className="detail-title"><div><strong>{detail.category} {detail.train_number}</strong><span>{detail.origin} → {detail.destination}</span></div><span className={`detail-delay ${tone(detail.delay_seconds,detail.status)}`}>{delayLabel(detail.delay_seconds,detail.status)}</span></div>
          <TrainPreview3D category={detail.category} operator={detail.operator} status={detail.status} delay={detail.delay_seconds}/>
          <div className="direction-card"><span className="direction-arrow" style={{transform:`rotate(${routeHeading?.bearing??detail.bearing??0}deg)`}}>↑</span><div><small>DIREZIONE DI MARCIA</small><b>Verso {detail.destination||"destinazione n.d."}</b><span>{compass(routeHeading?.bearing??detail.bearing)} · {routeHeading?"allineata al percorso stimato":"orientamento dal feed"}</span></div></div>
          <div className="detail-facts"><div><small>ULTIMO DATO</small><b>{age(detail.observed_at)}</b></div><div><small>INCERTEZZA</small><b>{detail.uncertainty_m?`±${(detail.uncertainty_m/1000).toFixed(1)} km`:"n.d."}</b></div><div><small>VELOCITÀ STIMATA</small><b>{detail.speed_kmh&&detail.confidence!=="stale"?`${Math.round(detail.speed_kmh)} km/h*`:"n.d."}</b></div></div>
          <p className="detail-note">Stima {detail.confidence==="medium"?"recente":detail.confidence==="low"?"a bassa confidenza":"con dato scaduto"}; il cerchio sulla mappa indica l’incertezza indicativa.</p>
          {detail.speed_kmh&&detail.confidence!=="stale"?<p className="detail-note">* {detail.speed_kind?.startsWith("recent_route_")?"Media recente lungo il percorso fra due posizioni del feed. Le posizioni possono essere stimate: non è velocità istantanea misurata.":detail.speed_kind==="planned_previous_segment_average"?"Media programmata del tratto precedente, ricavata da distanza e orario. Non misura la velocità attuale.":"Media stimata del tratto precedente da orari del feed; non è velocità istantanea."}</p>:<p className="detail-note">Velocità recente non determinabile con i dati disponibili.</p>}
          <div className="stops-heading">PERCORSO E FERMATE <span>{detail.stops?.length??0}</span></div>
          {progress?.kind==="between"?<div className="journey-status"><span className="journey-kicker">TRATTO ATTUALE · POSIZIONE STIMATA</span><strong>{detail.stops[progress.from].name} <span>→</span> {detail.stops[progress.to].name}</strong><div className="journey-track"><i style={{width:`${Math.round(progress.segmentFraction*100)}%`}}/></div><small>Da {detail.stops[progress.from].name} verso la prossima fermata, {detail.stops[progress.to].name}.</small></div>
          :progress?.kind==="at"?<div className="journey-status"><span className="journey-kicker">POSIZIONE STIMATA</span><strong>Nei pressi di {detail.stops[progress.index].name}</strong><small>{progress.index<detail.stops.length-1?`Prossima fermata: ${detail.stops[progress.index+1].name}`:"Vicino alla destinazione."}</small></div>
          :<div className="journey-status unavailable"><span className="journey-kicker">AVANZAMENTO NON DETERMINABILE</span><small>{progress?.reason??"Posizione lungo il percorso non disponibile."}</small></div>}
          <div className="stops-list" ref={stopListRef}>{(detail.stops??[]).map((s,index)=>{
            const phase=progress?.kind==="at"?(index<progress.index?"past":index===progress.index?"current":"future"):
              progress?.kind==="between"?(index<=progress.from?"past":index===progress.to?"next":"future"):"unknown";
            const label=phase==="past"?"Superata*":phase==="current"?"Posizione attuale*":phase==="next"?"Prossima fermata":"";
            return <div key={s.sequence} className={`stop ${phase} ${s.canceled?"canceled":""}`}><span className="stop-node"/><span className="stop-text"><b>{s.name}</b>{label&&<small className="stop-phase">{label}</small>}{s.platform?<small className="platform">Bin. {s.platform} ({s.platformKind==="assigned"?"assegnato":"prog."})</small>:null}</span><time>{stopClock(s)} <small>({hhmm(s.scheduledArrival||s.scheduledDeparture)})</small></time></div>;
          })}</div>
          {progress&&progress.kind!=="unknown"?<p className="journey-footnote">* Avanzamento dedotto dalla posizione stimata sul percorso, non da un passaggio confermato in stazione.</p>:null}
        </div>}
      </div>
    </section>
    <button className="mobile-toggle" aria-expanded={mobilePanel} aria-label="Apri o chiudi il pannello treni e avvisi" onClick={()=>setMobilePanel(v=>!v)}>{mobilePanel?"Chiudi pannello":"≡  Treni e avvisi"}</button>
  </main>;
}
