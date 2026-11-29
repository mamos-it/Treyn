import {pool,errorResponse} from "@/lib/db";
import { isDemo, demoBoard } from "@/lib/demo";

export const dynamic="force-dynamic";

export async function GET(request:Request){
  if (isDemo()) { const u=new URL(request.url); return Response.json({trains:demoBoard(Number(u.searchParams.get("lon")),Number(u.searchParams.get("lat")))}); }
  try{
    const u=new URL(request.url),lon=Number(u.searchParams.get("lon")),lat=Number(u.searchParams.get("lat"));
    if(!Number.isFinite(lon)||!Number.isFinite(lat)||lon<6||lon>20||lat<35||lat>48)
      return Response.json({error:"Coordinate non valide"},{status:400});
    const {rows}=await pool.query(`
      WITH local_stations AS (
        SELECT source_id,id,name FROM stations
        WHERE geom IS NOT NULL AND id NOT LIKE '%:platform:%' AND id NOT LIKE '%:p:%'
          AND id NOT LIKE '%:station'
          AND ST_DWithin(geom,ST_SetSRID(ST_MakePoint($1,$2),4326),0.007)
          AND ST_DWithin(geom::geography,ST_SetSRID(ST_MakePoint($1,$2),4326)::geography,450)
      )
      SELECT l.id,l.source_id AS operator,l.category,l.train_number,l.origin,l.destination,
        l.status,l.delay_seconds,l.observed_at,
        stop.ordinality::integer AS stop_sequence,jsonb_array_length(l.stops) AS total_stops,
        stop.value->>'platform' AS platform,stop.value->>'platformKind' AS platform_kind,
        stop.value->>'scheduledArrival' AS scheduled_arrival,
        stop.value->>'scheduledDeparture' AS scheduled_departure,
        stop.value->>'arrivalTime' AS arrival_time,
        stop.value->>'departureTime' AS departure_time,
        stop.value->>'arrivalDelaySeconds' AS arrival_delay_seconds,
        stop.value->>'departureDelaySeconds' AS departure_delay_seconds
      FROM live_trains l
      JOIN LATERAL jsonb_array_elements(l.stops) WITH ORDINALITY stop(value,ordinality) ON true
      JOIN local_stations s ON s.source_id=l.source_id AND
        (stop.value->>'id'=s.id OR lower(stop.value->>'name')=lower(s.name))
      WHERE l.observed_at>now()-interval '20 minutes'
      ORDER BY l.observed_at DESC LIMIT 500`,[lon,lat]);
    const unique=new Map<string,typeof rows[number]>();
    for(const row of rows)if(!unique.has(row.id))unique.set(row.id,row);
    return Response.json({trains:[...unique.values()]},{headers:{"Cache-Control":"no-store"}});
  }catch(e){return errorResponse(e)}
}
