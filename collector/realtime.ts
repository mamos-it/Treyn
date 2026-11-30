import { Pool } from "pg";
import { RailSource,fetchSource } from "./sources";

interface Feed<T> { header?:{timestamp?:string};entity?:T[] }
interface StopTime { stopId?:string;stopSequence?:number;arrival?:{time?:string;delay?:number};departure?:{time?:string;delay?:number};scheduleRelationship?:string;stopTimeProperties?:{assignedStopId?:string} }
interface UpdateEntity { tripUpdate?:{trip?:{tripId?:string;startDate?:string;scheduleRelationship?:string};delay?:number;stopTimeUpdate?:StopTime[]} }
interface VehicleEntity { vehicle?:{trip?:{tripId?:string;startDate?:string};vehicle?:{label?:string;id?:string};position?:{latitude?:number;longitude?:number;bearing?:number};timestamp?:string;currentStopSequence?:number;currentStatus?:string} }
type Scheduled = {id:string;train_number:string;category:string;origin:string;destination:string;shape_id:string;stops:Array<{id:string;name:string;platform:string|null;sequence:number;shapeDistanceMeters:number|null;scheduledArrival:string;scheduledDeparture:string}>};

export function normalizeFeedKeys(value:unknown):unknown {
  if(Array.isArray(value))return value.map(normalizeFeedKeys);
  if(value && typeof value==="object")return Object.fromEntries(Object.entries(value).map(([key,item])=>[
    key.replace(/_([a-z])/g,(_,letter:string)=>letter.toUpperCase()),normalizeFeedKeys(item)
  ]));
  return value;
}

export function parseAssignedPlatform(assignedId:string|undefined):string|null {
  const italoPlatform=assignedId?.match(/:p:([^:]+)$/)?.[1];
  const encodedPlatform=assignedId?.match(/:platform:([0-9a-f]+)$/i)?.[1];
  const trenitaliaPlatform=encodedPlatform&&encodedPlatform.length%2===0
    ?Buffer.from(encodedPlatform,"hex").toString("utf8").trim():null;
  return italoPlatform||(/^[\p{L}\p{N} .-]{1,24}$/u.test(trenitaliaPlatform||"")?trenitaliaPlatform:null);
}

function makeStops(scheduled:Scheduled|undefined,update:UpdateEntity["tripUpdate"]|undefined) {
  const actual=new Map((update?.stopTimeUpdate??[]).map(s=>[s.stopSequence,s]));
  return (scheduled?.stops??[]).map(s=>{
    const a=actual.get(s.sequence);
    const assignedPlatform=parseAssignedPlatform(a?.stopTimeProperties?.assignedStopId);
    return {...s,arrivalTime:a?.arrival?.time??null,departureTime:a?.departure?.time??null,
      arrivalDelaySeconds:a?.arrival?.delay??null,departureDelaySeconds:a?.departure?.delay??null,
      platform:assignedPlatform??s.platform,platformKind:assignedPlatform?"assigned":s.platform?"scheduled":null,
      canceled:a?.scheduleRelationship==="SKIPPED"};
  });
}

export function previousSegmentAverage(stops:ReturnType<typeof makeStops>,sequence:number|undefined,nowSeconds:number):number|null {
  if (!sequence) return null;
  const passed=stops.filter(s=>s.sequence<=sequence && s.shapeDistanceMeters!==null && Number(s.departureTime||s.arrivalTime)>0 && Number(s.departureTime||s.arrivalTime)<=nowSeconds);
  if (passed.length<2) return null;
  const a=passed[passed.length-2],b=passed[passed.length-1];
  const seconds=Number(b.arrivalTime||b.departureTime)-Number(a.departureTime||a.arrivalTime);
  const meters=(b.shapeDistanceMeters??0)-(a.shapeDistanceMeters??0);
  const kmh=meters/seconds*3.6;
  return seconds>=60 && seconds<=14400 && kmh>0 && kmh<=300 ? Math.round(kmh) : null;
}

export function estimateShapeFraction(stops:ReturnType<typeof makeStops>,nowSeconds:number):{fraction:number;segmentMeters:number}|null {
  const timed=stops.map(s=>({distance:s.shapeDistanceMeters,time:Number(s.departureTime||s.arrivalTime)}))
    .filter((s):s is {distance:number;time:number}=>s.distance!==null&&Number.isFinite(s.time)&&s.time>0);
  const total=stops.at(-1)?.shapeDistanceMeters;
  if(!total||total<=0||timed.length<2)return null;
  for(let i=0;i<timed.length-1;i++){
    const a=timed[i],b=timed[i+1];
    if(nowSeconds>=a.time&&nowSeconds<=b.time&&b.time>a.time&&b.distance>a.distance){
      const distance=a.distance+(b.distance-a.distance)*(nowSeconds-a.time)/(b.time-a.time);
      return {fraction:Math.max(0,Math.min(1,distance/total)),segmentMeters:b.distance-a.distance};
    }
  }
  return null;
}

/** Short, bounded projection from the last observed stop when the next RT time is missing. */
export function projectFromPreviousSegment(stops:ReturnType<typeof makeStops>,nowSeconds:number,speedKmh:number|null):{fraction:number;segmentMeters:number}|null {
  const total=stops.at(-1)?.shapeDistanceMeters;
  if(!total||!speedKmh||speedKmh<=0)return null;
  let index=-1;
  for(let i=0;i<stops.length;i++){
    const time=Number(stops[i].departureTime||stops[i].arrivalTime);
    if(stops[i].shapeDistanceMeters!==null&&time>0&&time<=nowSeconds)index=i;
  }
  if(index<1||index>=stops.length-1)return null;
  const last=stops[index],next=stops[index+1],lastTime=Number(last.departureTime||last.arrivalTime);
  const age=nowSeconds-lastTime,segment=(next.shapeDistanceMeters??0)-(last.shapeDistanceMeters??0);
  if(age<0||age>180||segment<=200)return null;
  const distance=Math.min((next.shapeDistanceMeters??0)-100,(last.shapeDistanceMeters??0)+speedKmh/3.6*age);
  return {fraction:Math.max(0,Math.min(1,distance/total)),segmentMeters:segment};
}

export async function importRealtime(pool:Pool,source:RailSource) {
  const [positionsResponse,updatesResponse]=await Promise.all([fetchSource(source.positionsUrl),fetchSource(source.updatesUrl)]);
  const positions=normalizeFeedKeys(await positionsResponse.json()) as Feed<VehicleEntity>;
  const updates=normalizeFeedKeys(await updatesResponse.json()) as Feed<UpdateEntity>;
  const updateMap=new Map((updates.entity??[]).filter(x=>x.tripUpdate?.trip?.tripId).map(x=>[x.tripUpdate!.trip!.tripId!,x]));
  const tripIds=[...new Set([...(positions.entity??[]).map(x=>x.vehicle?.trip?.tripId),...updateMap.keys()].filter((x):x is string=>Boolean(x)))];
  const {rows}=await pool.query<Scheduled>(`SELECT id,train_number,category,origin,destination,shape_id,stops FROM scheduled_trips WHERE source_id=$1 AND id=ANY($2::text[])`,[source.id,tripIds]);
  const scheduledMap=new Map(rows.map(r=>[r.id,r]));
  const vehicleMap=new Map((positions.entity??[]).filter(x=>x.vehicle?.trip?.tripId).map(x=>[x.vehicle!.trip!.tripId!,x]));
  const nowSeconds=Math.floor(Date.now()/1000);
  const entries=[];
  for (const tripId of tripIds) {
    const vehicle=vehicleMap.get(tripId)?.vehicle;
    const update=updateMap.get(tripId)?.tripUpdate;
    const scheduled=scheduledMap.get(tripId);
    if(source.railRouteTypes && !scheduled)continue;
    const position=vehicle?.position;
    const lat=Number(position?.latitude),lon=Number(position?.longitude);
    const hasPosition=Number.isFinite(lat)&&Number.isFinite(lon)&&lat>35&&lat<48&&lon>6&&lon<20;
    const observedAt=Number(vehicle?.timestamp||positions.header?.timestamp||updates.header?.timestamp||nowSeconds);
    const age=nowSeconds-observedAt;
    const stops=makeStops(scheduled,update);
    const delays=(update?.stopTimeUpdate??[]).map(s=>s.departure?.delay??s.arrival?.delay).filter((x):x is number=>typeof x==="number");
    const delay=typeof update?.delay==="number"?update.delay:(delays.length?delays[delays.length-1]:null);
    const canceled=update?.trip?.scheduleRelationship==="CANCELED";
    // Arrived: the final stop has a real arrival time in the past. Kept visible for a while (see /api/trains).
    const finalArrival=Number(stops.at(-1)?.arrivalTime||0);
    const arrived=!canceled&&finalArrival>0&&finalArrival<=nowSeconds;
    const passedSequence=vehicle?.currentStopSequence??stops.filter(s=>{
      const time=Number(s.departureTime||s.arrivalTime);return time>0&&time<=nowSeconds;
    }).at(-1)?.sequence;
    const speed=previousSegmentAverage(stops,passedSequence,nowSeconds);
    const fallback=!hasPosition?estimateShapeFraction(stops,nowSeconds)
      ??(vehicle?.currentStatus==="STOPPED_AT"?null:projectFromPreviousSegment(stops,nowSeconds,speed)):null;
    const serviceDate=vehicle?.trip?.startDate||update?.trip?.startDate||new Date().toISOString().slice(0,10).replaceAll("-","");
    entries.push({id:`${source.id}:${tripId}:${serviceDate}`,sourceId:source.id,tripId,serviceDate,
      trainNumber:scheduled?.train_number||vehicle?.vehicle?.label?.match(/\d+/)?.[0]||vehicle?.vehicle?.id||"",
      category:scheduled?.category||vehicle?.vehicle?.label?.replace(/\d+/g,"").trim()||"Treno",
      origin:scheduled?.origin||stops[0]?.name||"",destination:scheduled?.destination||stops.at(-1)?.name||"",
      delaySeconds:delay,status:canceled?"canceled":arrived?"arrived":vehicle?.currentStatus==="STOPPED_AT"?"stopped":"running",
      positionKind:hasPosition?source.positionKind:"estimated",confidence:!hasPosition?"low":age<=120?"medium":age<=600?"low":"stale",
      uncertaintyMeters:fallback?Math.min(20000,Math.max(1500,Math.round(fallback.segmentMeters*.25))):
        source.positionKind==="measured"?Math.min(2000,100+Math.max(0,age)*10):Math.min(10000,600+Math.max(0,age)*25),
      observedAt:new Date(observedAt*1000).toISOString(),lat:hasPosition?lat:null,lon:hasPosition?lon:null,
      fallbackFraction:fallback?.fraction??null,bearing:position?.bearing??null,speedKmh:speed,speedKind:speed===null?null:"previous_segment_average",
      stops,shapeId:scheduled?.shape_id||null});
  }
  if (entries.length) {
    await pool.query(`INSERT INTO live_trains(id,source_id,trip_id,service_date,train_number,category,origin,destination,
      delay_seconds,status,position_kind,confidence,observed_at,position,uncertainty_m,bearing,speed_kmh,speed_kind,stops,shape_id)
      SELECT x.id,x."sourceId",x."tripId",x."serviceDate",x."trainNumber",x.category,x.origin,x.destination,
        x."delaySeconds",x.status,x."positionKind",x.confidence,x."observedAt"::timestamptz,
        CASE WHEN x.lat IS NOT NULL THEN ST_SetSRID(ST_MakePoint(x.lon,x.lat),4326)
             WHEN x."fallbackFraction" IS NOT NULL AND sh.geom IS NOT NULL THEN ST_LineInterpolatePoint(sh.geom,x."fallbackFraction")
             ELSE NULL END,x."uncertaintyMeters",
        x.bearing,x."speedKmh",x."speedKind",x.stops,x."shapeId"
      FROM jsonb_to_recordset($1::jsonb) AS x(id text,"sourceId" text,"tripId" text,"serviceDate" text,
        "trainNumber" text,category text,origin text,destination text,"delaySeconds" integer,status text,
        "positionKind" text,confidence text,"observedAt" text,lat double precision,lon double precision,
        "fallbackFraction" double precision,"uncertaintyMeters" integer,
        bearing double precision,"speedKmh" double precision,"speedKind" text,stops jsonb,"shapeId" text)
      LEFT JOIN rail_shapes sh ON sh.source_id=x."sourceId" AND sh.id=x."shapeId"
      ON CONFLICT(id) DO UPDATE SET train_number=EXCLUDED.train_number,category=EXCLUDED.category,
        origin=EXCLUDED.origin,destination=EXCLUDED.destination,delay_seconds=EXCLUDED.delay_seconds,
        status=EXCLUDED.status,position_kind=EXCLUDED.position_kind,confidence=EXCLUDED.confidence,
        observed_at=EXCLUDED.observed_at,
        -- an arrived train often drops its GPS fix: keep the last known position instead of erasing it
        position=COALESCE(EXCLUDED.position,CASE WHEN EXCLUDED.status='arrived' THEN COALESCE(live_trains.position,
          (SELECT st.geom FROM stations st WHERE st.source_id=live_trains.source_id AND st.id=EXCLUDED.stops->-1->>'id')) END),uncertainty_m=EXCLUDED.uncertainty_m,bearing=EXCLUDED.bearing,
        speed_kmh=EXCLUDED.speed_kmh,
        speed_kind=EXCLUDED.speed_kind,
        stops=EXCLUDED.stops,
        shape_id=EXCLUDED.shape_id,updated_at=now()
      WHERE EXCLUDED.observed_at>=live_trains.observed_at`,[JSON.stringify(entries)]);
    // Trains that left the feed after their scheduled final arrival are marked arrived, not left "running".
    await pool.query(`UPDATE live_trains SET status='arrived',updated_at=now()
      WHERE source_id=$1 AND status IN ('running','stopped') AND NOT (trip_id=ANY($2::text[]))
        AND COALESCE((stops->-1->>'arrivalTime')::numeric,0) BETWEEN 1 AND extract(epoch FROM now())`,[source.id,tripIds]);
    await pool.query(`INSERT INTO train_snapshots(train_id,observed_at,source_id,delay_seconds,position,status)
      SELECT id,observed_at,source_id,delay_seconds,position,status FROM live_trains
      WHERE source_id=$1 AND observed_at>now()-interval '10 minutes'
      ON CONFLICT DO NOTHING`,[source.id]);
    // One row per train per day: what the 30-day delay chart needs, at a fraction of the size of snapshots.
    await pool.query(`INSERT INTO daily_trains(day,train_id,source_id,delay_sum,samples)
      SELECT (observed_at AT TIME ZONE 'Europe/Rome')::date,id,source_id,COALESCE(delay_seconds,0),1 FROM live_trains
      WHERE source_id=$1 AND observed_at>now()-interval '2 minutes' AND delay_seconds IS NOT NULL AND status<>'canceled'
      ON CONFLICT(day,train_id) DO UPDATE SET delay_sum=daily_trains.delay_sum+EXCLUDED.delay_sum,samples=daily_trains.samples+1`,[source.id]);
    // Feed positions may themselves be inferred. This is only a recent average along the
    // scheduled shape, and only when both samples plausibly belong to that same route.
    await pool.query(`WITH samples AS (
      SELECT l.id,l.position_kind,l.observed_at,p.observed_at AS previous_at,
        ST_Distance(l.position::geography,ST_ClosestPoint(sh.geom,l.position)::geography) AS current_offset_m,
        ST_Distance(p.position::geography,ST_ClosestPoint(sh.geom,p.position)::geography) AS previous_offset_m,
        ST_LineLocatePoint(sh.geom,l.position) AS current_fraction,
        ST_LineLocatePoint(sh.geom,p.position) AS previous_fraction,sh.geom
      FROM live_trains l
      JOIN rail_shapes sh ON sh.source_id=l.source_id AND sh.id=l.shape_id
      JOIN LATERAL (
        SELECT position,observed_at FROM train_snapshots
        WHERE train_id=l.id AND position IS NOT NULL
          AND observed_at<=l.observed_at-interval '30 seconds'
          AND observed_at>=l.observed_at-interval '10 minutes'
        ORDER BY observed_at DESC LIMIT 1
      ) p ON true
      WHERE l.source_id=$1 AND l.position IS NOT NULL AND l.status='running'
        AND l.observed_at BETWEEN now()-interval '4 minutes' AND now()+interval '1 minute'
    ), distances AS (
      SELECT id,position_kind,observed_at,previous_at,current_offset_m,previous_offset_m,
        current_fraction,previous_fraction,
        CASE WHEN current_fraction>previous_fraction THEN
          ST_Length(ST_LineSubstring(geom,previous_fraction,current_fraction)::geography)
        END AS route_m,
        CASE WHEN current_fraction>previous_fraction THEN
          (SELECT max(ST_Length(segment.geom::geography))
           FROM ST_DumpSegments(ST_LineSubstring(geom,previous_fraction,current_fraction)) AS segment)
        END AS longest_gap_m
      FROM samples WHERE current_fraction>previous_fraction
        AND current_offset_m<=500 AND previous_offset_m<=500
    ), valid AS (
      SELECT id,position_kind,route_m/EXTRACT(EPOCH FROM observed_at-previous_at)*3.6 AS kmh
      FROM distances WHERE route_m BETWEEN 100 AND 50000
        AND longest_gap_m<=20000
    )
    UPDATE live_trains l SET speed_kmh=round(v.kmh::numeric),
      speed_kind='recent_route_'||v.position_kind
    FROM valid v WHERE l.id=v.id AND v.kmh BETWEEN 5 AND 320`,[source.id]);
  }
  await pool.query(`UPDATE sources SET status=$3,last_realtime_at=now(),last_error=NULL,observed_count=$2 WHERE id=$1`,[source.id,entries.length,entries.length?"live":"no_data"]);
  console.log(`[${source.id}] ${entries.length} observed trains`);
}
