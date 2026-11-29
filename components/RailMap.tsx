"use client";
import { useEffect,useRef,useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource,Map as MapLibre,Marker } from "maplibre-gl";
import * as THREE from "three";
import {createTrainModel,disposeTrainModel,mapModelRotation,trainFamily} from "@/lib/train3d";
import {buildRailIndex,matchOrderedRoute,matchRail,type RailLine} from "@/lib/rail-alignment";

export type Train={id:string;operator:string;train_number:string;category:string;origin:string;destination:string;
  delay_seconds:number|null;status:string;position_kind:string;confidence:string;observed_at:string;
  lon:number|null;lat:number|null;bearing:number|null;speed_kmh:number|null;speed_kind:string|null};
export type StationGroup={name:string;lon:number;lat:number;trainIds:string[]};
type FeatureCollection={type:"FeatureCollection";features:unknown[]};
type Detail={id?:string;route?:{type:string;coordinates:number[][]|number[][][]}|null;uncertainty_m?:number|null;lon?:number|null;lat?:number|null};
const empty:FeatureCollection={type:"FeatureCollection",features:[]};
type Motion={from:[number,number];to:[number,number];fromBearing:number;toBearing:number;start:number;duration:number;observedAt:number};
function color(t:Train){return t.status==="canceled"?"gray":(t.delay_seconds??0)>=900?"red":(t.delay_seconds??0)>=300?"amber":"green"}
type TrainFamily="av"|"intercity"|"regionale";
function family(t:Train):TrainFamily {
  return trainFamily(t.category,t.operator);
}
function trainIcon(fill:string,kind:TrainFamily):ImageData {
  const c=document.createElement("canvas");c.width=64;c.height=100;
  const x=c.getContext("2d")!;x.scale(2,2);
  // All silhouettes are a single vehicle pointing up. Nose lengths distinguish service types.
  x.shadowColor="#14342d55";x.shadowBlur=4;x.shadowOffsetY=2;
  x.fillStyle=fill;x.strokeStyle="#fff";x.lineWidth=3;x.lineJoin="round";x.beginPath();
  if(kind==="av"){
    x.moveTo(16,1);x.bezierCurveTo(20,4,24,11,26,21);x.lineTo(26,44);x.quadraticCurveTo(26,48,22,48);x.lineTo(10,48);x.quadraticCurveTo(6,48,6,44);x.lineTo(6,21);x.bezierCurveTo(8,11,12,4,16,1);
  }else if(kind==="intercity"){
    x.moveTo(16,3);x.lineTo(25,13);x.lineTo(25,42);x.quadraticCurveTo(25,46,21,46);x.lineTo(11,46);x.quadraticCurveTo(7,46,7,42);x.lineTo(7,13);
  }else{
    x.moveTo(16,5);x.lineTo(27,13);x.lineTo(27,37);x.quadraticCurveTo(27,42,22,42);x.lineTo(10,42);x.quadraticCurveTo(5,42,5,37);x.lineTo(5,13);
  }
  x.closePath();x.fill();x.stroke();x.shadowColor="transparent";
  // The white nose highlight and dark windshield keep the heading readable at map scale.
  x.fillStyle="#fafffa";x.beginPath();x.moveTo(16,kind==="av"?5:kind==="intercity"?7:9);x.lineTo(20,kind==="av"?15:16);x.lineTo(12,kind==="av"?15:16);x.closePath();x.fill();
  x.fillStyle="#173c37";x.beginPath();x.roundRect(kind==="regionale"?8:10,kind==="av"?19:18,kind==="regionale"?16:12,kind==="av"?7:6,2);x.fill();
  x.fillStyle="#d8e6dd";x.fillRect(11,kind==="regionale"?29:32,10,2);
  if(kind==="av"){x.fillStyle="#fff";x.fillRect(13,28,6,2)}
  if(kind==="intercity"){x.fillStyle="#fff";x.fillRect(9,29,3,5);x.fillRect(20,29,3,5)}
  return x.getImageData(0,0,64,100);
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
    return {type:"Feature",id:t.id,properties:{id:t.id,operator:t.operator,icon:`train-${family(t)}-${color(t)}`,
      bearing,selected:t.id===selected?1:0,kind:t.position_kind,trackAligned:matched?1:0},geometry:{type:"Point",coordinates:[lon,lat]}};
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

export default function RailMap({trains,stations,network,incidents,selected,detail,onSelect,onStationSelect,onIncidentSelect,onBounds}:{trains:Train[];stations:StationGroup[];
  network:FeatureCollection;incidents:FeatureCollection;selected:string|null;
  detail:Detail|null;onSelect:(id:string)=>void;onStationSelect:(station:StationGroup)=>void;onIncidentSelect:(id:string)=>void;onBounds:(bbox:string,zoom:number)=>void}) {
  const div=useRef<HTMLDivElement>(null);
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
      style:{version:8,sources:{},layers:[{id:"background",type:"background",paint:{"background-color":"#dce9ec"}}]}});
    map.current=m;
    m.addControl(new maplibregl.NavigationControl({showCompass:false}),"bottom-right");
    m.addControl(new maplibregl.AttributionControl({compact:true,customAttribution:"© OpenStreetMap contributors · Natural Earth · GeoNames · BusOne · RFI"}),"bottom-right");
    m.on("load",()=>{
      m.addSource("neighbor-land",{type:"geojson",data:"/data/neighbor-land.geojson"});
      m.addLayer({id:"neighbor-land",type:"fill",source:"neighbor-land",paint:{"fill-color":"#e4e9e4","fill-opacity":0.9}});
      m.addLayer({id:"neighbor-coast",type:"line",source:"neighbor-land",paint:{"line-color":"#becfc8","line-width":0.8}});
      m.addSource("italy-land",{type:"geojson",data:"/data/italy.geojson"});
      m.addLayer({id:"italy-land",type:"fill",source:"italy-land",paint:{"fill-color":"#f4f3e9"}});
      m.addLayer({id:"italy-coast",type:"line",source:"italy-land",paint:{"line-color":"#94aaa0","line-width":["interpolate",["linear"],["zoom"],5,1.1,10,2]}});
      m.addSource("network",{type:"geojson",data:empty as never});
      m.addLayer({id:"rail-halo",type:"line",source:"network",paint:{"line-color":"#fffdf5","line-width":["interpolate",["linear"],["zoom"],6,1.2,10,2.5],"line-opacity":["interpolate",["linear"],["zoom"],6,0.25,10,0.5]}});
      m.addLayer({id:"rail",type:"line",source:"network",paint:{"line-color":"#8ba79c","line-width":["interpolate",["linear"],["zoom"],6,0.45,10,1.15],"line-opacity":["interpolate",["linear"],["zoom"],6,0.32,10,0.6]}});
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
      m.addLayer({id:"clusters",type:"circle",source:"train-points",filter:["has","point_count"],
        paint:{"circle-color":"#163b36","circle-radius":["step",["get","point_count"],15,25,20,100,27],"circle-stroke-color":"#fff","circle-stroke-width":2}});
      m.addLayer({id:"cluster-count",type:"symbol",source:"train-points",filter:["has","point_count"],
        layout:{"text-field":["get","point_count_abbreviated"],"text-size":12},paint:{"text-color":"#fff"}});
      for(const kind of ["av","intercity","regionale"] as const)
        for(const [name,fill] of [["green","#087d69"],["amber","#c88922"],["red","#cb534a"],["gray","#8b9692"]])
          m.addImage(`train-${kind}-${name}`,trainIcon(fill,kind),{pixelRatio:2});
      m.addSource("moving-trains",{type:"geojson",data:empty as never});
      m.addLayer({id:"selected-train-halo",type:"circle",source:"moving-trains",minzoom:7.3,filter:["==",["get","selected"],1],
        paint:{"circle-color":"#ffffff","circle-radius":23,"circle-opacity":0.65,"circle-stroke-color":"#0a7966","circle-stroke-width":1.5}});
      m.addLayer({id:"train",type:"symbol",source:"moving-trains",minzoom:7.3,
        layout:{"icon-image":["get","icon"],"icon-size":["interpolate",["linear"],["zoom"],7.3,0.65,10,0.88,13,1.1],
          "icon-rotate":["get","bearing"],"icon-rotation-alignment":"map","icon-allow-overlap":true},
        paint:{"icon-opacity":["case",["==",["get","kind"],"stale"],0.5,1]}});
      m.addLayer({id:"train-3d-hit",type:"circle",source:"moving-trains",minzoom:7.3,
        paint:{"circle-radius":["case",["==",["get","selected"],1],34,19],"circle-color":"#ffffff","circle-opacity":0.01}});
      const scene=new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xffffff,0x638476,2.1));
      const light=new THREE.DirectionalLight(0xffffff,2);
      light.position.set(-3,4,7);scene.add(light);
      const camera=new THREE.Camera();
      let renderer:THREE.WebGLRenderer|null=null;
      const models=new Map<string,THREE.Group>();
      modelUpdate.current=(data:FeatureCollection)=>{
        if(m.getPitch()<30||m.getZoom()<8.5)return;
        const wanted=new Set<string>();
        const trainById=new Map(trainsRef.current.map(t=>[t.id,t]));
        for(const feature of data.features as Array<{properties:{id:string;bearing:number;selected:number;kind:string};geometry:{coordinates:[number,number]}}>) {
          const t=trainById.get(feature.properties.id);
          if(!t)continue;
          const id=t.id;wanted.add(id);
          let model=models.get(id);
          const variant=`${family(t)}-${color(t)}`;
          if(model&&model.userData.variant!==variant){scene.remove(model);disposeTrainModel(model);models.delete(id);model=undefined;}
          if(!model){model=createTrainModel(family(t),color(t));model.userData.variant=variant;models.set(id,model);scene.add(model);}
          const [lon,lat]=feature.geometry.coordinates;
          const merc=maplibregl.MercatorCoordinate.fromLngLat([lon,lat],0);
          const metersPerPixel=78271.5*Math.cos(lat*Math.PI/180)/Math.pow(2,m.getZoom());
          const visualMeters=Math.max(30,Math.min(6000,metersPerPixel*(feature.properties.selected?60:32)));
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
  return <><div ref={div} className="map-canvas" aria-label="Mappa ferroviaria italiana"/><button type="button" className={`map-3d-toggle ${is3d?"active":""}`} aria-pressed={is3d} onClick={toggle3d}>{is3d?"2D":"3D"}<span>{is3d?"Vista piatta":"Inclina mappa"}</span></button></>;
}
