import { pool, errorResponse } from "@/lib/db";
import { isDemo, demoDetail } from "@/lib/demo";
import { splitLongGaps } from "@/lib/geometry";
import {plannedPreviousSegmentAverage} from "@/lib/speed";
import {isCoarseShape,routeThroughStops} from "@/lib/rail-route";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, ctx: {params:Promise<{id:string}>}) {
  if (isDemo()) { const d=demoDetail((await ctx.params).id); return d?Response.json(d):Response.json({error:"Treno non trovato"},{status:404}); }
  try {
    const {id} = await ctx.params;
    const {rows} = await pool.query(`
      SELECT l.id,l.source_id AS operator,l.trip_id,l.service_date,l.train_number,l.category,
        l.origin,l.destination,l.delay_seconds,l.status,l.position_kind,l.confidence,l.observed_at,
        l.bearing,l.speed_kmh,l.speed_kind,l.uncertainty_m,l.stops,l.shape_id,
        ST_X(l.position) AS lon,ST_Y(l.position) AS lat,
        CASE WHEN s.geom IS NULL THEN NULL ELSE ST_AsGeoJSON(s.geom)::json END AS route,
        CASE WHEN s.geom IS NULL OR l.position IS NULL THEN NULL ELSE ST_LineLocatePoint(s.geom,l.position) END AS progress_fraction,
        CASE WHEN s.geom IS NULL OR l.position IS NULL THEN NULL ELSE
          ST_Distance(l.position::geography,ST_ClosestPoint(s.geom,l.position)::geography) END AS route_offset_m
      FROM live_trains l LEFT JOIN rail_shapes s ON s.source_id=l.source_id AND s.id=l.shape_id
      WHERE l.id=$1`,[id]);
    if (!rows.length) return Response.json({error:"Treno non trovato"},{status:404});
    const detail=rows[0];
    const speedIsStale=Date.now()-new Date(detail.observed_at).getTime()>4*60*1000;
    if(speedIsStale){
      detail.speed_kmh=null;
      detail.speed_kind=null;
      detail.confidence="stale";
    } else if(detail.speed_kmh==null){
      const speed=plannedPreviousSegmentAverage(detail.stops,detail.progress_fraction);
      if(speed!==null){detail.speed_kmh=speed;detail.speed_kind="planned_previous_segment_average"}
    }
    // GTFS shapes that are just stop-to-stop straight lines get re-drawn along the rail network.
    // progress_fraction stays computed on the original shape; only the drawn geometry changes.
    if(detail.route?.type==="LineString"&&isCoarseShape(detail.route.coordinates)){
      const stops=(detail.stops as Array<{id?:string}>|null)??[];
      const ids=stops.map(s=>s.id).filter((x):x is string=>Boolean(x));
      const {rows:coords}=ids.length?await pool.query(`SELECT id,ST_X(geom) AS lon,ST_Y(geom) AS lat FROM stations WHERE source_id=$1 AND id=ANY($2::text[]) AND geom IS NOT NULL`,[detail.operator,ids]):{rows:[]};
      const byId=new Map(coords.map((r:{id:string;lon:number;lat:number})=>[r.id,[r.lon,r.lat] as [number,number]]));
      const points=ids.map(id=>byId.get(id)).filter((p):p is [number,number]=>Boolean(p));
      const source=points.length>=2?points:detail.route.coordinates as [number,number][];
      try{const routed=routeThroughStops(source);if(routed.matched>0)detail.route={type:"LineString",coordinates:routed.coordinates}}catch{}
    }
    if(detail.route)detail.route=splitLongGaps(detail.route);
    return Response.json(detail,{headers:{"Cache-Control":"no-store"}});
  } catch(e) { return errorResponse(e); }
}
