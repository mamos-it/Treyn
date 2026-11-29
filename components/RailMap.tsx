"use client";
import { useEffect,useRef,useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource,Map as MapLibre,Marker } from "maplibre-gl";
import * as THREE from "three";
import {motion} from "motion/react";
import {createTrainModel,disposeTrainModel,mapModelRotation,trainLivery,type TrainLivery} from "@/lib/train3d";
import {buildRailIndex,matchOrderedRoute,matchRail,type RailLine} from "@/lib/rail-alignment";

export type Train={id:string;operator:string;train_number:string;category:string;origin:string;destination:string;
  delay_seconds:number|null;status:string;position_kind:string;confidence:string;observed_at:string;
  lon:number|null;lat:number|null;bearing:number|null;speed_kmh:number|null;speed_kind:string|null};
export type StationGroup={name:string;lon:number;lat:number;trainIds:string[]};
type FeatureCollection={type:"FeatureCollection";features:unknown[]};
type Detail={id?:string;route?:{type:string;coordinates:number[][]|number[][][]}|null;uncertainty_m?:number|null;lon?:number|null;lat?:number|null};
const empty:FeatureCollection={type:"FeatureCollection",features:[]};
type Motion={from:[number,number];to:[number,number];fromBearing:number;toBearing:number;start:number;duration:number;observedAt:number};
export type MapTheme="light"|"dark";
const PALETTE={
  light:{sea:"#e7eaee",neighbor:"#efefed",neighborCoast:"#d6d7d9",land:"#fbfbfa",coast:"#b9bcc2",railHalo:"#ffffff",rail:"#9aa0a8",
    route:"#1f4fbf",uncertainty:"#1f4fbf",cityDot:"#6f737a",cityStroke:"#fbfbfa",cluster:"#1a1a19",clusterText:"#ffffff",clusterStroke:"#ffffff",
    station:"#1d4596",stationStroke:"#ffffff",stationHalo:"#ffffff",halo:"#ffffff",works:"#c68016",disruption:"#d9443a",
    iconStroke:"#ffffff",iconShadow:"rgba(0,0,0,.28)",windshield:"#1a1a19",nose:"#ffffff",stripe:"rgba(255,255,255,.75)",
    trains:{green:"#1f9d55",amber:"#d99a22",red:"#d9443a",gray:"#8d9099"}},
  dark:{sea:"#0b0d11",neighbor:"#121419",neighborCoast:"#20232a",land:"#1d2128",coast:"#3a404b",railHalo:"#0b0d11",rail:"#6d7482",
    route:"#7aa2ff",uncertainty:"#7aa2ff",cityDot:"#80858f",cityStroke:"#1d2128",cluster:"#ecedf0",clusterText:"#0b0c0f",clusterStroke:"#181b21",
    station:"#244fa8",stationStroke:"#ecedf0",stationHalo:"#181b21",halo:"#181b21",works:"#f0b44a",disruption:"#ff6b62",
    iconStroke:"#0f1115",iconShadow:"rgba(0,0,0,.6)",windshield:"#0b0c0f",nose:"#ffffff",stripe:"rgba(255,255,255,.7)",
    trains:{green:"#4cc38a",amber:"#f0b44a",red:"#ff6b62",gray:"#6f7480"}},
} as const;
type Palette=(typeof PALETTE)[MapTheme];
function paintMap(m:MapLibre,p:Palette){
  const set=(layer:string,prop:string,value:unknown)=>{if(m.getLayer(layer))m.setPaintProperty(layer,prop as never,value as never)};
  set("background","background-color",p.sea);
  set("neighbor-land","fill-color",p.neighbor);set("neighbor-coast","line-color",p.neighborCoast);
  set("italy-land","fill-color",p.land);set("italy-coast","line-color",p.coast);
  set("rail-halo","line-color",p.railHalo);set("rail","line-color",p.rail);
  set("incident-lines","line-color",["case",["==",["get","kind"],"works"],p.works,p.disruption]);
  set("selected-route","line-color",p.route);
  set("uncertainty","fill-color",p.uncertainty);set("uncertainty-edge","line-color",p.uncertainty);
  set("city-dots","circle-color",p.cityDot);set("city-dots","circle-stroke-color",p.cityStroke);
  set("clusters","circle-color",p.cluster);set("clusters","circle-stroke-color",p.clusterStroke);set("cluster-count","text-color",p.clusterText);
  set("selected-train-halo","circle-color",p.halo);set("selected-train-halo","circle-stroke-color",p.route);
  set("busy-station-halo","circle-color",p.stationHalo);set("busy-station","circle-color",p.station);set("busy-station","circle-stroke-color",p.stationStroke);
  for(const kind of LIVERIES)for(const [name,fill] of Object.entries(p.trains)){
    const id=`train-${kind}-${name}`,img=trainIcon(fill,kind,p);
    if(m.hasImage(id))m.updateImage(id,img);else m.addImage(id,img,{pixelRatio:2});
  }
}
function color(t:Train){return t.status==="canceled"?"gray":(t.delay_seconds??0)>=900?"red":(t.delay_seconds??0)>=300?"amber":"green"}
const LIVERIES=["frecciarossa","frecciargento","italo","intercity","regionale","sta"] as const;
function livery(t:Train):TrainLivery{return trainLivery(t.category,t.operator)}
// Top-down livery: body, nose accent, roof line. Nose lengths follow the real rolling stock.
const TOP:Record<TrainLivery,{body:string;nose:string;roof:string;band?:string;noseLen:number;tip:number}>={
  frecciarossa:{body:"#d7dade",nose:"#c8102e",roof:"#9a9fa7",band:"#c8102e",noseLen:15,tip:1.6},
  frecciargento:{body:"#d7dade",nose:"#8e9298",roof:"#9a9fa7",band:"#c8102e",noseLen:11,tip:2.4},
  italo:{body:"#a3132c",nose:"#a3132c",roof:"#3d4047",band:"#c9a24a",noseLen:10,tip:3.4},
  intercity:{body:"#eef0f2",nose:"#4a4f57",roof:"#9a9fa7",band:"#1d4596",noseLen:3,tip:8},
  regionale:{body:"#f1f2f3",nose:"#1d9a5b",roof:"#b9bdc3",band:"#1d9a5b",noseLen:5,tip:6.5},
  sta:{body:"#f1f2f3",nose:"#4a4f57",roof:"#b9bdc3",band:"#7fb241",noseLen:5,tip:6},
};
function trainIcon(status:string,kind:TrainLivery,p:Palette=PALETTE.light):ImageData {
  const S=2,W=17,H=66,c=document.createElement("canvas");c.width=W*S;c.height=H*S;
  const x=c.getContext("2d")!;x.scale(S,S);x.lineJoin="round";
  const l=TOP[kind],cx=W/2,half=5.5,head=3,headEnd=35,tail=37,end=H-3;
  const headPath=()=>{x.beginPath();x.moveTo(cx-l.tip/2,head);x.lineTo(cx+l.tip/2,head);
    x.bezierCurveTo(cx+half*0.95,head+l.noseLen*0.35,cx+half,head+l.noseLen*0.8,cx+half,head+l.noseLen);
    x.lineTo(cx+half,headEnd-1.5);x.quadraticCurveTo(cx+half,headEnd,cx+half-1.5,headEnd);x.lineTo(cx-half+1.5,headEnd);x.quadraticCurveTo(cx-half,headEnd,cx-half,headEnd-1.5);
    x.lineTo(cx-half,head+l.noseLen);x.bezierCurveTo(cx-half,head+l.noseLen*0.8,cx-half*0.95,head+l.noseLen*0.35,cx-l.tip/2,head);x.closePath()};
  const carPath=()=>{x.beginPath();x.roundRect(cx-half,tail,half*2,end-tail,1.8)};
  // Status outline (delay color) drawn first, under the body, with a soft shadow for lift.
  x.shadowColor=p.iconShadow;x.shadowBlur=3;x.shadowOffsetY=1;
  x.strokeStyle=status;x.lineWidth=4;headPath();x.stroke();carPath();x.stroke();x.shadowColor="transparent";
  x.fillStyle=l.body;headPath();x.fill();carPath();x.fill();
  // Nose accent, clipped to the head shape.
  x.save();headPath();x.clip();x.fillStyle=l.nose;x.fillRect(0,0,W,head+l.noseLen*0.62);
  // Windscreen: a dark arc across the cab.
  x.fillStyle=p.windshield;x.beginPath();x.ellipse(cx,head+l.noseLen*0.72+1.4,half*0.82,1.6,0,0,Math.PI*2);x.fill();x.restore();
  // Roof line with a pantograph mark, and the livery band along both sides.
  x.fillStyle=l.roof;x.fillRect(cx-1.6,head+l.noseLen+2.5,3.2,headEnd-head-l.noseLen-4);x.fillRect(cx-1.6,tail+2,3.2,end-tail-4);
  x.strokeStyle=p.windshield;x.lineWidth=0.8;x.beginPath();x.moveTo(cx-2.6,headEnd-9);x.lineTo(cx+2.6,headEnd-7);x.stroke();
  if(l.band){x.fillStyle=l.band;for(const side of [-1,1]){x.fillRect(cx+side*half-(side>0?1.2:0),head+l.noseLen,1.2,headEnd-head-l.noseLen-1);x.fillRect(cx+side*half-(side>0?1.2:0),tail+1,1.2,end-tail-2)}}
  return x.getImageData(0,0,W*S,H*S);
}
function interpolate(a:number,b:number,t:number){return a+(b-a)*t}
function interpolateBearing(a:number,b:number,t:number){return (a+(((b-a+540)%360)-180)*t+360)%360}
function segmentMeters(a:number[],b:number[]){return Math.hypot((b[0]-a[0])*111320*Math.cos(a[1]*Math.PI/180),(b[1]-a[1])*111320)}
function nearestAlong(route:number[][],point:number[]):{distance:number;offset:number}{
  let traveled=0,best={distance:Infinity,offset:0};
  for(let i=1;i<route.length;i++){
    const a=route[i-1],b=route[i],scale=111320*Math.cos(a[1]*Math.PI/180);
    const dx=(b[0]-a[0])*scale,dy=(b[1]-a[1])*111320;
    const px=(point[0]-a[0])*scale,py=(point[1]-a[1])*111320;
    const length=Math.hypot(dx,dy),fraction=length?Math.max(0,Math.min(1,(px*dx+py*dy)/(length*length))):0;
    const distance=Math.hypot(px-dx*fraction,py-dy*fraction);
    if(distance<best.distance)best={distance,offset:traveled+length*fraction};
    traveled+=length;
  }
  return best;
}
function alongRoute(route:number[][],meters:number):[number,number]{
  let traveled=0;
  for(let i=1;i<route.length;i++){
    const length=segmentMeters(route[i-1],route[i]);
    if(traveled+length>=meters){const p=length?(meters-traveled)/length:0;return [interpolate(route[i-1][0],route[i][0],p),interpolate(route[i-1][1],route[i][1],p)]}
    traveled+=length;
  }
  return route.at(-1) as [number,number];
}
function routeMotion(state:Motion,route:Detail["route"],progress:number):[number,number]|null{
  if(!route||route.type!=="LineString"||!Array.isArray(route.coordinates)||!route.coordinates.length)return null;
  const coordinates=route.coordinates as number[][];
  const from=nearestAlong(coordinates,state.from),to=nearestAlong(coordinates,state.to);
  if(from.distance>600||to.distance>600||Math.abs(to.offset-from.offset)>9000)return null;
  return alongRoute(coordinates,interpolate(from.offset,to.offset,progress));
}

function railGeometry(value:Detail["route"]):RailLine|null {
  if(!value||!Array.isArray(value.coordinates)||!(["LineString","MultiLineString"].includes(value.type)))return null;
  return value as RailLine;
}
function trainsGeojson(trains:Train[],motion?:Map<string,Motion>,now=0,selected:string|null=null,detail:Detail|null=null,hidden?:Set<string>,railIndex?:ReturnType<typeof buildRailIndex>):FeatureCollection {
  return {type:"FeatureCollection",features:trains.filter(t=>t.lon!==null&&t.lat!==null&&!hidden?.has(t.id)).map(t=>{
    const state=motion?.get(t.id);const progress=state?Math.min(1,Math.max(0,(now-state.start)/state.duration)):1;
    const routed=state&&t.id===selected?routeMotion(state,detail?.route,progress):null;
    const raw:[number,number]=[routed?.[0]??(state?interpolate(state.from[0],state.to[0],progress):t.lon!),routed?.[1]??(state?interpolate(state.from[1],state.to[1],progress):t.lat!)];
    const rawBearing=state?interpolateBearing(state.fromBearing,state.toBearing,progress):t.bearing??0;
    const matched=(t.id===selected&&detail?.id===selected?matchOrderedRoute(railGeometry(detail.route),raw):null)
      ??(railIndex?matchRail(railIndex,raw,rawBearing):null);
    const [lon,lat]=matched?.point??raw;
    const bearing=matched?.bearing??rawBearing;
    return {type:"Feature",id:t.id,properties:{id:t.id,operator:t.operator,icon:`train-${livery(t)}-${color(t)}`,
      bearing,selected:t.id===selected?1:0,kind:t.position_kind,arrived:t.status==="arrived"?1:0,trackAligned:matched?1:0},geometry:{type:"Point",coordinates:[lon,lat]}};
  })};
}
function uncertaintyCircle(lon:number,lat:number,meters:number):FeatureCollection {
  const radius=Math.min(10000,Math.max(100,meters));
  const coordinates=[];
  for(let i=0;i<=48;i++){
    const a=i/48*Math.PI*2;
    coordinates.push([lon+Math.cos(a)*radius/(111320*Math.cos(lat*Math.PI/180)),lat+Math.sin(a)*radius/111320]);
  }
  return {type:"FeatureCollection",features:[{type:"Feature",properties:{},geometry:{type:"Polygon",coordinates:[coordinates]}}]};
}
function showDetail(m:MapLibre,detail:Detail|null,selected:string|null,trains:Train[]){
  (m.getSource("selected-route") as GeoJSONSource)?.setData(detail?.route?{type:"FeatureCollection",features:[{type:"Feature",properties:{},geometry:detail.route}]} as never:empty as never);
  (m.getSource("uncertainty") as GeoJSONSource)?.setData(detail?.lon!=null&&detail?.lat!=null&&detail.uncertainty_m?uncertaintyCircle(detail.lon,detail.lat,detail.uncertainty_m) as never:empty as never);
  if(selected&&detail?.id===selected){const t=trains.find(x=>x.id===selected)??detail as Train;
    if(t.lon!==null&&t.lat!==null){const matched=matchOrderedRoute(railGeometry(detail.route),[t.lon,t.lat]);
      m.easeTo({center:matched?.point??[t.lon,t.lat],offset:window.innerWidth<=700?[0,-255]:[-190,0],zoom:Math.max(m.getZoom(),m.getPitch()>=30?10.5:8),duration:500});}}
}

export default function RailMap({theme="light",trains,stations,network,incidents,selected,detail,onSelect,onStationSelect,onIncidentSelect,onBounds}:{theme?:MapTheme;trains:Train[];stations:StationGroup[];
  network:FeatureCollection;incidents:FeatureCollection;selected:string|null;
  detail:Detail|null;onSelect:(id:string)=>void;onStationSelect:(station:StationGroup)=>void;onIncidentSelect:(id:string)=>void;onBounds:(bbox:string,zoom:number)=>void}) {
  const div=useRef<HTMLDivElement>(null);
  const themeRef=useRef<MapTheme>(theme);themeRef.current=theme;
  const map=useRef<MapLibre|null>(null);
  const cityMarkers=useRef<Array<{marker:Marker;major:boolean}>>([]);
  const trainsRef=useRef(trains),motionRef=useRef(new Map<string,Motion>());
  const detailRef=useRef(detail),networkRef=useRef(network),incidentsRef=useRef(incidents),stationsRef=useRef(stations);
  trainsRef.current=trains;detailRef.current=detail;networkRef.current=network;incidentsRef.current=incidents;stationsRef.current=stations;
  const selectedRef=useRef(selected),onSelectRef=useRef(onSelect),onIncidentRef=useRef(onIncidentSelect),onBoundsRef=useRef(onBounds);
  const [is3d,setIs3d]=useState(false);
  const modelUpdate=useRef<(data:FeatureCollection)=>void>(()=>{});
  const railIndexRef=useRef<ReturnType<typeof buildRailIndex>>(new Map());
  const onStationRef=useRef(onStationSelect);
  selectedRef.current=selected;onSelectRef.current=onSelect;onIncidentRef.current=onIncidentSelect;onBoundsRef.current=onBounds;onStationRef.current=onStationSelect;
  const stationData=(groups:StationGroup[]):FeatureCollection=>({type:"FeatureCollection",features:groups.map((s,i)=>({type:"Feature",properties:{index:i,name:s.name,count:s.trainIds.length},geometry:{type:"Point",coordinates:[s.lon,s.lat]}}))});
  const hiddenIds=(groups:StationGroup[])=>new Set(groups.flatMap(s=>s.trainIds));

  useEffect(()=>{
    if (!div.current || map.current) return;
    maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");
    const mobile=window.innerWidth<=700;
    const m=new maplibregl.Map({container:div.current,center:mobile?[12.5,42]:[12.45,41.8],zoom:mobile?4.35:4.95,
      minZoom:4,maxZoom:14,maxPitch:60,attributionControl:false,
      style:{version:8,sources:{},layers:[{id:"background",type:"background",paint:{"background-color":PALETTE[themeRef.current].sea}}]}});
    map.current=m;
    m.addControl(new maplibregl.NavigationControl({showCompass:false}),"bottom-right");
    m.addControl(new maplibregl.AttributionControl({compact:true,customAttribution:"© OpenStreetMap contributors · Natural Earth · GeoNames · BusOne · RFI"}),"bottom-right");
    m.on("load",()=>{
      if(mobile)div.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      m.addSource("neighbor-land",{type:"geojson",data:"/data/neighbor-land.geojson"});
      m.addLayer({id:"neighbor-land",type:"fill",source:"neighbor-land",paint:{"fill-color":"#e4e9e4","fill-opacity":0.9}});
      m.addLayer({id:"neighbor-coast",type:"line",source:"neighbor-land",paint:{"line-color":"#becfc8","line-width":0.8}});
      m.addSource("italy-land",{type:"geojson",data:"/data/italy.geojson"});
      m.addLayer({id:"italy-land",type:"fill",source:"italy-land",paint:{"fill-color":"#f4f3e9"}});
      m.addLayer({id:"italy-coast",type:"line",source:"italy-land",paint:{"line-color":"#94aaa0","line-width":["interpolate",["linear"],["zoom"],5,1.1,10,2]}});
      m.addSource("network",{type:"geojson",data:empty as never});
      m.addLayer({id:"rail-halo",type:"line",source:"network",paint:{"line-color":"#fffdf5","line-width":["interpolate",["linear"],["zoom"],6,1.2,10,2.5],"line-opacity":["interpolate",["linear"],["zoom"],6,0.25,10,0.5]}});
      m.addLayer({id:"rail",type:"line",source:"network",paint:{"line-color":"#8ba79c","line-width":["interpolate",["linear"],["zoom"],6,0.7,10,1.6,13,2.4],"line-opacity":["interpolate",["linear"],["zoom"],6,0.55,10,0.85]}});
      m.addSource("incident-lines",{type:"geojson",data:empty as never});
      m.addLayer({id:"incident-lines",type:"line",source:"incident-lines",paint:{"line-color":["case",["==",["get","kind"],"works"],"#c29545","#ce6c4b"],"line-width":3,"line-opacity":0.8,"line-dasharray":[2,1]}});
      m.addSource("selected-route",{type:"geojson",data:empty as never});
      m.addLayer({id:"selected-route",type:"line",source:"selected-route",paint:{"line-color":"#006a5b","line-width":4,"line-opacity":0.88}});
      m.addSource("uncertainty",{type:"geojson",data:empty as never});
      m.addLayer({id:"uncertainty",type:"fill",source:"uncertainty",paint:{"fill-color":"#0d8069","fill-opacity":0.14}});
      m.addLayer({id:"uncertainty-edge",type:"line",source:"uncertainty",paint:{"line-color":"#0d8069","line-width":1,"line-opacity":0.55}});
      m.addSource("capoluoghi",{type:"geojson",data:"/data/capoluoghi.geojson"});
      m.addLayer({id:"city-dots",type:"circle",source:"capoluoghi",minzoom:7.2,
        paint:{"circle-color":"#738783","circle-radius":["case",["get","major"],3,2],"circle-stroke-color":"#f4f3e9","circle-stroke-width":1}});
      fetch("/data/capoluoghi.geojson").then(r=>r.json()).then(data=>{
        if(!map.current)return;
        for(const f of data.features as Array<{properties:{name:string;major:boolean};geometry:{coordinates:[number,number]}}>) {
          const el=document.createElement("span");el.className=`city-marker ${f.properties.major?"major":"capital"}`;
          el.textContent=f.properties.name;
          const marker=new maplibregl.Marker({element:el,anchor:"top",offset:[0,7]}).setLngLat(f.geometry.coordinates).addTo(m);
          cityMarkers.current.push({marker,major:f.properties.major});
        }
        const mobileNames=new Set(["Milano","Torino","Venezia","Bologna","Firenze","Roma","Napoli","Bari","Palermo","Cagliari"]);
        const visibility=()=>{const z=m.getZoom();for(const x of cityMarkers.current){
          const name=x.marker.getElement().textContent||"";
          x.marker.getElement().style.display=x.major?mobile&&z<6&&!mobileNames.has(name)?"none":"":z>=7.8?"":"none";
          x.marker.getElement().style.marginTop=x.major&&z<7.3?"22px":"0";
          x.marker.setOffset([0,x.major&&z<7.3?27:8]);
        }};
        m.on("zoom",visibility);visibility();
      }).catch(()=>{});
      m.addSource("train-points",{type:"geojson",data:empty as never,cluster:true,clusterRadius:45,clusterMaxZoom:7});
      m.addLayer({id:"clusters",type:"circle",source:"train-points",maxzoom:7.3,filter:["has","point_count"],
        paint:{"circle-color":"#163b36","circle-radius":["step",["get","point_count"],15,25,20,100,27],"circle-stroke-color":"#fff","circle-stroke-width":2}});
      m.addLayer({id:"cluster-count",type:"symbol",source:"train-points",maxzoom:7.3,filter:["has","point_count"],
        layout:{"text-field":["get","point_count_abbreviated"],"text-size":12},paint:{"text-color":"#fff"}});
      paintMap(m,PALETTE[themeRef.current]);
      m.addSource("moving-trains",{type:"geojson",data:empty as never});
      m.addLayer({id:"selected-train-halo",type:"circle",source:"moving-trains",minzoom:7.3,filter:["==",["get","selected"],1],
        paint:{"circle-color":"#ffffff","circle-radius":23,"circle-opacity":0.65,"circle-stroke-color":"#0a7966","circle-stroke-width":1.5}});
      m.addLayer({id:"train",type:"symbol",source:"moving-trains",minzoom:7.3,
        layout:{"icon-image":["get","icon"],"icon-size":["interpolate",["linear"],["zoom"],7.3,0.62,10,0.85,13,1.15],
          "icon-rotate":["get","bearing"],"icon-rotation-alignment":"map","icon-allow-overlap":true},
        paint:{"icon-opacity":["case",["==",["get","arrived"],1],0.55,["==",["get","kind"],"stale"],0.5,1]}});
      m.addLayer({id:"train-3d-hit",type:"circle",source:"moving-trains",minzoom:7.3,
        paint:{"circle-radius":["case",["==",["get","selected"],1],34,19],"circle-color":"#ffffff","circle-opacity":0.01}});
      const scene=new THREE.Scene();
      // Mercator space is Z-up; light intensities are physical (×π vs the legacy model).
      const sky=new THREE.HemisphereLight(0xffffff,0xa3a8b0,3.4);sky.position.set(0,0,1);scene.add(sky);
      const light=new THREE.DirectionalLight(0xffffff,4.2);
      light.position.set(-0.4,0.6,1);scene.add(light);
      const camera=new THREE.Camera();
      let renderer:THREE.WebGLRenderer|null=null;
      const models=new Map<string,THREE.Group>();
      modelUpdate.current=(data:FeatureCollection)=>{
        if(m.getPitch()<30||m.getZoom()<8.5)return;
        const wanted=new Set<string>();
        const trainById=new Map(trainsRef.current.map(t=>[t.id,t]));
        const view=m.getBounds();let built=0;
        for(const feature of data.features as Array<{properties:{id:string;bearing:number;selected:number;kind:string};geometry:{coordinates:[number,number]}}>) {
          const t=trainById.get(feature.properties.id);
          if(!t)continue;
          // Only trains in view get a model (max 80): hundreds of live trains would waste GPU time.
          if(!feature.properties.selected&&(!view.contains(feature.geometry.coordinates)||built>=80))continue;
          built++;
          const id=t.id;wanted.add(id);
          let model=models.get(id);
          const cars=feature.properties.selected?2:1,variant=`${livery(t)}-${color(t)}-${cars}`;
          if(model&&model.userData.variant!==variant){scene.remove(model);disposeTrainModel(model);models.delete(id);model=undefined;}
          if(!model){model=createTrainModel(livery(t),color(t),{detail:"low",flat:true,cars});model.userData.variant=variant;models.set(id,model);scene.add(model);}
          const [lon,lat]=feature.geometry.coordinates;
          const merc=maplibregl.MercatorCoordinate.fromLngLat([lon,lat],0);
          const metersPerPixel=78271.5*Math.cos(lat*Math.PI/180)/Math.pow(2,m.getZoom());
          // Real length below ~1.5 km of screen scale, otherwise a readable fixed on-screen size.
          const visualMeters=Math.max(model.userData.length,Math.min(8000,metersPerPixel*(feature.properties.selected?150:70)));
          const scale=merc.meterInMercatorCoordinateUnits()*visualMeters/(model.userData.length??3);
          model.position.set(merc.x,merc.y,merc.z+scale*0.08);
          model.scale.set(scale,-scale,scale);
          // Mercator Y points south; the model's negative Y scale already flips north.
          model.rotation.z=mapModelRotation(feature.properties.bearing);
          model.visible=m.getPitch()>=30&&m.getZoom()>=8.5;
        }
        for(const [id,model] of models)if(!wanted.has(id)){scene.remove(model);disposeTrainModel(model);models.delete(id);}
        m.triggerRepaint();
      };
      m.addLayer({id:"trains-3d",type:"custom",renderingMode:"3d",
        onAdd:(_map,gl)=>{renderer=new THREE.WebGLRenderer({canvas:m.getCanvas(),context:gl,antialias:true});renderer.autoClear=false;},
        render:(_gl,args)=>{
          if(!renderer||m.getPitch()<30||m.getZoom()<8.5)return;
          camera.projectionMatrix=new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix);
          renderer.resetState();renderer.render(scene,camera);
        },
        onRemove:()=>{for(const model of models.values())disposeTrainModel(model);models.clear();renderer?.dispose();renderer=null;}
      });
      const sync3d=()=>{
        const active=m.getPitch()>=30&&m.getZoom()>=8.5;
        m.setLayoutProperty("train","visibility",active?"none":"visible");
        m.setLayoutProperty("train-3d-hit","visibility",active?"visible":"none");
        for(const model of models.values())model.visible=active;
        m.triggerRepaint();
      };
      m.on("pitch",sync3d);m.on("zoom",sync3d);m.on("pitchend",()=>setIs3d(m.getPitch()>=30));sync3d();
      m.addSource("busy-stations",{type:"geojson",data:empty as never});
      m.addLayer({id:"busy-station-halo",type:"circle",source:"busy-stations",minzoom:7.3,
        paint:{"circle-color":"#ffffff","circle-radius":["step",["get","count"],20,8,24,20,28],"circle-opacity":0.95}});
      m.addLayer({id:"busy-station",type:"circle",source:"busy-stations",minzoom:7.3,
        paint:{"circle-color":"#173d37","circle-radius":["step",["get","count"],17,8,21,20,25],"circle-stroke-color":"#d9eee3","circle-stroke-width":1.5}});
      m.addLayer({id:"busy-station-count",type:"symbol",source:"busy-stations",minzoom:7.3,
        layout:{"text-field":["to-string",["get","count"]],"text-size":12},
        paint:{"text-color":"#ffffff"}});
      m.on("click","busy-station",e=>{const i=Number(e.features?.[0]?.properties?.index);const s=stationsRef.current[i];if(s)onStationRef.current(s)});
      m.on("click","busy-station-count",e=>{const i=Number(e.features?.[0]?.properties?.index);const s=stationsRef.current[i];if(s)onStationRef.current(s)});
      m.on("click","train",e=>{
        if(m.queryRenderedFeatures(e.point,{layers:["busy-station","busy-station-count"]}).length)return;
        const id=e.features?.[0]?.properties?.id;if(id)onSelectRef.current(id);
      });
      m.on("click","train-3d-hit",e=>{
        if(m.getPitch()<30||m.queryRenderedFeatures(e.point,{layers:["busy-station","busy-station-count"]}).length)return;
        const id=e.features?.[0]?.properties?.id;if(id)onSelectRef.current(id);
      });
      m.on("click","incident-lines",e=>{const id=e.features?.[0]?.properties?.id;if(id)onIncidentRef.current(id)});
      for(const layer of ["train","train-3d-hit","incident-lines","busy-station","busy-station-count"]) {
        m.on("mouseenter",layer,()=>{m.getCanvas().style.cursor="pointer"});
        m.on("mouseleave",layer,()=>{m.getCanvas().style.cursor=""});
      }
      m.on("click","clusters",async e=>{const f=e.features?.[0];if(!f)return;
        const src=m.getSource("train-points") as GeoJSONSource;
        const z=await src.getClusterExpansionZoom(f.properties?.cluster_id);
        m.easeTo({center:(f.geometry as unknown as {coordinates:[number,number]}).coordinates,zoom:z});});
      (m.getSource("train-points") as GeoJSONSource)?.setData(trainsGeojson(trainsRef.current) as never);
      const initialTrains=trainsGeojson(trainsRef.current,motionRef.current,performance.now(),selectedRef.current,detailRef.current,hiddenIds(stationsRef.current),railIndexRef.current);
      (m.getSource("moving-trains") as GeoJSONSource)?.setData(initialTrains as never);modelUpdate.current(initialTrains);
      (m.getSource("busy-stations") as GeoJSONSource)?.setData(stationData(stationsRef.current) as never);
      const emit=()=>{const b=m.getBounds();onBoundsRef.current([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()].map(v=>v.toFixed(3)).join(","),m.getZoom())};
      m.on("moveend",emit);emit();
      (m.getSource("network") as GeoJSONSource).setData(networkRef.current as never);
      (m.getSource("incident-lines") as GeoJSONSource).setData(incidentsRef.current as never);
      showDetail(m,detailRef.current,selectedRef.current,trainsRef.current);
      paintMap(m,PALETTE[themeRef.current]);
    });
    return ()=>{cityMarkers.current.forEach(x=>x.marker.remove());cityMarkers.current=[];modelUpdate.current=()=>{};m.remove();map.current=null};
  },[]);

  useEffect(()=>{
    const m=map.current;if(!m?.getSource("moving-trains"))return;
    const now=performance.now();const next=new Map<string,Motion>();
    for(const t of trains){if(t.lon===null||t.lat===null)continue;
      const prior=motionRef.current.get(t.id);
      const observedAt=new Date(t.observed_at).getTime();
      if(prior&&observedAt<=prior.observedAt){next.set(t.id,prior);continue}
      const progress=prior?Math.min(1,Math.max(0,(now-prior.start)/prior.duration)):1;
      const from:[number,number]=prior?[interpolate(prior.from[0],prior.to[0],progress),interpolate(prior.from[1],prior.to[1],progress)]:[t.lon,t.lat];
      const fromBearing=prior?interpolateBearing(prior.fromBearing,prior.toBearing,progress):t.bearing??0;
      const to:[number,number]=[t.lon,t.lat];
      const distance=Math.hypot((to[0]-from[0])*75000,(to[1]-from[1])*111000);
      const previousObserved=prior?.observedAt??0;
      const fresh=Date.now()-observedAt<90000;
      const duration=fresh&&t.confidence!=="stale"&&observedAt>previousObserved&&distance>4&&distance<8000?Math.min(30000,Math.max(8000,observedAt-previousObserved)):1;
      next.set(t.id,{from:duration>1?from:to,to,fromBearing,toBearing:t.bearing??fromBearing,start:now,duration,observedAt});
    }
    motionRef.current=next;
    (m.getSource("train-points") as GeoJSONSource)?.setData(trainsGeojson(trains) as never);
    const positions=trainsGeojson(trains,next,now,selected,detail,hiddenIds(stations),railIndexRef.current);
    (m.getSource("moving-trains") as GeoJSONSource)?.setData(positions as never);modelUpdate.current(positions);
  },[trains,selected,detail,stations]);
  useEffect(()=>{const m=map.current;if(m?.getLayer("train"))paintMap(m,PALETTE[theme])},[theme]);
  useEffect(()=>{const m=map.current;if(m?.getSource("busy-stations"))(m.getSource("busy-stations") as GeoJSONSource).setData(stationData(stations) as never)},[stations]);
  useEffect(()=>{const timer=setInterval(()=>{const m=map.current;if(!m?.getSource("moving-trains")||m.getZoom()<7.3||document.hidden||window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const positions=trainsGeojson(trainsRef.current,motionRef.current,performance.now(),selectedRef.current,detailRef.current,hiddenIds(stationsRef.current),railIndexRef.current);
    (m.getSource("moving-trains") as GeoJSONSource)?.setData(positions as never);modelUpdate.current(positions);
  },80);return()=>clearInterval(timer)},[]);
  useEffect(()=>{railIndexRef.current=buildRailIndex(network.features as Array<{geometry?:RailLine|null}>);
    const m=map.current;if(m?.getSource("network"))(m.getSource("network") as GeoJSONSource).setData(network as never)},[network]);
  useEffect(()=>{const m=map.current;if(m?.getSource("incident-lines"))(m.getSource("incident-lines") as GeoJSONSource).setData(incidents as never)},[incidents]);
  useEffect(()=>{const m=map.current;if(!m?.getSource("selected-route"))return;
    showDetail(m,detail,selected,trainsRef.current);
  },[detail,selected]);
  const toggle3d=()=>{const m=map.current;if(!m)return;const next=m.getPitch()<30;setIs3d(next);
    m.easeTo({pitch:next?55:0,zoom:next?Math.max(m.getZoom(),9):m.getZoom(),duration:650});};
  return <><div ref={div} className="map-canvas" aria-label="Mappa ferroviaria italiana"/>
    <div className="map-3d-toggle float" role="group" aria-label="Vista mappa">
      {(["2D","3D"] as const).map(v=>{const active=(v==="3D")===is3d;return <button key={v} type="button" aria-pressed={active} className={active?"active":""} onClick={()=>{if(!active)toggle3d()}} title={v==="3D"?"Inclina la mappa e mostra i treni in 3D":"Vista piatta"}>
        {active&&<motion.span layoutId="map-view" className="tab-pill" transition={{type:"spring",bounce:0,duration:.35}}/>}<span style={{position:"relative"}}>{v}</span></button>})}
    </div></>;
}
