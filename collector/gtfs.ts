import { Pool } from "pg";
import { parse } from "csv-parse";
import unzipper from "unzipper";
import { RailSource, fetchSource } from "./sources";

type Zip = Awaited<ReturnType<typeof unzipper.Open.buffer>>;
async function* csv(zip:Zip,name:string):AsyncGenerator<Record<string,string>> {
  const entry=zip.files.find(f=>f.path===name);
  if (!entry) return;
  const stream=entry.stream().pipe(parse({columns:true,skip_empty_lines:true,bom:true}));
  for await (const row of stream) yield row as Record<string,string>;
}

async function batch(pool:Pool,sql:string,items:unknown[],sourceId:string) {
  if (items.length) await pool.query(sql,[JSON.stringify(items),sourceId]);
  items.length=0;
}

export async function importGtfs(pool:Pool,source:RailSource) {
  console.log(`[${source.id}] downloading static GTFS`);
  const response=await fetchSource(source.staticUrl);
  const zip=await unzipper.Open.buffer(Buffer.from(await response.arrayBuffer()));
  const stationBatch:unknown[]=[];
  const stations=new Map<string,{name:string;platform:string|null}>();
  for await (const r of csv(zip,"stops.txt")) {
    stations.set(r.stop_id,{name:r.stop_name,platform:r.platform_code||null});
    if (!r.stop_lat || !r.stop_lon) continue;
    stationBatch.push({id:r.stop_id,name:r.stop_name,lat:Number(r.stop_lat),lon:Number(r.stop_lon)});
    if (stationBatch.length>=500) await batch(pool,`INSERT INTO stations(source_id,id,name,geom)
      SELECT $2,x.id,x.name,ST_SetSRID(ST_MakePoint(x.lon,x.lat),4326)
      FROM jsonb_to_recordset($1::jsonb) AS x(id text,name text,lat double precision,lon double precision)
      ON CONFLICT(source_id,id) DO UPDATE SET name=EXCLUDED.name,geom=EXCLUDED.geom`,stationBatch,source.id);
  }
  if (stationBatch.length) await pool.query(`INSERT INTO stations(source_id,id,name,geom)
    SELECT $2,x.id,x.name,ST_SetSRID(ST_MakePoint(x.lon,x.lat),4326)
    FROM jsonb_to_recordset($1::jsonb) AS x(id text,name text,lat double precision,lon double precision)
    ON CONFLICT(source_id,id) DO UPDATE SET name=EXCLUDED.name,geom=EXCLUDED.geom`,[JSON.stringify(stationBatch),source.id]);

  const junctions=new Map<string,unknown>();
  for await (const r of csv(zip,"railway_locations.txt")) {
    if (!["junction","crossover"].includes(r.location_type)) continue;
    const lat=Number(r.location_lat),lon=Number(r.location_lon);
    if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat<35||lat>48||lon<6||lon>20)continue;
    junctions.set(`${r.location_name}|${r.location_type}`,{name:r.location_name,kind:r.location_type,lat,lon});
  }
  const junctionBatch=[...junctions.values()];
  if(junctionBatch.length) await pool.query(`INSERT INTO junctions(source_id,name,kind,geom)
    SELECT $2,x.name,x.kind,ST_SetSRID(ST_MakePoint(x.lon,x.lat),4326)
    FROM jsonb_to_recordset($1::jsonb) AS x(name text,kind text,lat double precision,lon double precision)
    ON CONFLICT(source_id,name,kind) DO UPDATE SET geom=EXCLUDED.geom`,[JSON.stringify(junctionBatch),source.id]);

  const routeNames=new Map<string,string>();
  for await (const r of csv(zip,"routes.txt")) {
    if(source.railRouteTypes && !source.railRouteTypes.includes(r.route_type))continue;
    routeNames.set(r.route_id,r.route_short_name||r.route_long_name||"Treno");
  }

  const trips=new Map<string,{routeId:string;number:string;category:string;destination:string;shapeId:string;stops:unknown[]}>();
  for await (const r of csv(zip,"trips.txt")) {
    if(!routeNames.has(r.route_id))continue;
    trips.set(r.trip_id,{
    routeId:r.route_id,number:r.trip_short_name||"",category:routeNames.get(r.route_id)||"Treno",
    destination:r.trip_headsign||"",shapeId:r.shape_id||"",stops:[]
  });
  }
  for await (const r of csv(zip,"stop_times.txt")) {
    const trip=trips.get(r.trip_id);
    if (trip) trip.stops.push({id:r.stop_id,name:stations.get(r.stop_id)?.name||r.stop_id,
      platform:stations.get(r.stop_id)?.platform||null,
      sequence:Number(r.stop_sequence),scheduledArrival:r.arrival_time,scheduledDeparture:r.departure_time,
      shapeDistanceMeters:Number(r.shape_dist_traveled)||null});
  }
  const tripBatch:unknown[]=[];
  for (const [id,t] of trips) {
    tripBatch.push({id,routeId:t.routeId,number:t.number,category:t.category,destination:t.destination,
      origin:(t.stops[0] as {name?:string})?.name||"",shapeId:t.shapeId,stops:t.stops});
    if (tripBatch.length>=200) {
      await pool.query(`INSERT INTO scheduled_trips(source_id,id,route_id,train_number,category,destination,origin,shape_id,stops)
        SELECT $2,x.id,x."routeId",x.number,x.category,x.destination,x.origin,x."shapeId",x.stops
        FROM jsonb_to_recordset($1::jsonb) AS x(id text,"routeId" text,number text,category text,destination text,origin text,"shapeId" text,stops jsonb)
        ON CONFLICT(source_id,id) DO UPDATE SET route_id=EXCLUDED.route_id,train_number=EXCLUDED.train_number,
          category=EXCLUDED.category,destination=EXCLUDED.destination,origin=EXCLUDED.origin,
          shape_id=EXCLUDED.shape_id,stops=EXCLUDED.stops`,[JSON.stringify(tripBatch),source.id]);
      tripBatch.length=0;
    }
  }
  if (tripBatch.length) await pool.query(`INSERT INTO scheduled_trips(source_id,id,route_id,train_number,category,destination,origin,shape_id,stops)
    SELECT $2,x.id,x."routeId",x.number,x.category,x.destination,x.origin,x."shapeId",x.stops
    FROM jsonb_to_recordset($1::jsonb) AS x(id text,"routeId" text,number text,category text,destination text,origin text,"shapeId" text,stops jsonb)
    ON CONFLICT(source_id,id) DO UPDATE SET route_id=EXCLUDED.route_id,train_number=EXCLUDED.train_number,
      category=EXCLUDED.category,destination=EXCLUDED.destination,origin=EXCLUDED.origin,
      shape_id=EXCLUDED.shape_id,stops=EXCLUDED.stops`,[JSON.stringify(tripBatch),source.id]);

  const usedShapes=new Set([...trips.values()].map(t=>t.shapeId).filter(Boolean));
  let current="",points:number[][]=[];
  const shapeBatch:{id:string;geometry:string}[]=[];
  const flush=async()=>{
    if (current && points.length>=2) shapeBatch.push({id:current,geometry:JSON.stringify({type:"LineString",coordinates:points})});
    if (shapeBatch.length>=50) {
      await pool.query(`INSERT INTO rail_shapes(source_id,id,geom)
        SELECT $2,x.id,ST_SetSRID(ST_GeomFromGeoJSON(x.geometry),4326)
        FROM jsonb_to_recordset($1::jsonb) AS x(id text,geometry text)
        ON CONFLICT(source_id,id) DO UPDATE SET geom=EXCLUDED.geom`,[JSON.stringify(shapeBatch),source.id]);
      shapeBatch.length=0;
    }
  };
  for await (const r of csv(zip,"shapes.txt")) {
    if (r.shape_id!==current) { await flush(); current=r.shape_id; points=[]; }
    if(usedShapes.has(r.shape_id))points.push([Number(r.shape_pt_lon),Number(r.shape_pt_lat)]);
  }
  await flush();
  if (shapeBatch.length) await pool.query(`INSERT INTO rail_shapes(source_id,id,geom)
    SELECT $2,x.id,ST_SetSRID(ST_GeomFromGeoJSON(x.geometry),4326)
    FROM jsonb_to_recordset($1::jsonb) AS x(id text,geometry text)
    ON CONFLICT(source_id,id) DO UPDATE SET geom=EXCLUDED.geom`,[JSON.stringify(shapeBatch),source.id]);
  await pool.query("UPDATE sources SET last_static_at=now() WHERE id=$1",[source.id]);
  console.log(`[${source.id}] imported ${trips.size} trips`);
}
