import {pool,validBbox,errorResponse} from "@/lib/db";
import { isDemo, demoStations } from "@/lib/demo";

export const dynamic="force-dynamic";

export async function GET(request:Request){
  if (isDemo()) return Response.json({stations:demoStations()});
  try{
    const bbox=validBbox(new URL(request.url).searchParams.get("bbox"));
    if(!bbox)return Response.json({stations:[]});
    const {rows}=await pool.query(`
      SELECT l.id AS train_id,s.name,ST_X(s.geom) AS lon,ST_Y(s.geom) AS lat
      FROM live_trains l
      JOIN LATERAL (
        SELECT name,geom FROM stations s
        WHERE s.source_id=l.source_id AND s.geom IS NOT NULL
          AND s.id NOT LIKE '%:platform:%' AND s.id NOT LIKE '%:p:%'
          AND s.id NOT LIKE '%:station'
          AND ST_DWithin(s.geom,l.position,0.007)
          AND ST_DWithin(s.geom::geography,l.position::geography,450)
        ORDER BY s.geom <-> l.position LIMIT 1
      ) s ON true
      WHERE l.position IS NOT NULL AND l.observed_at>now()-interval '20 minutes'
        AND ST_Intersects(l.position,ST_MakeEnvelope($1,$2,$3,$4,4326))
      LIMIT 3000`,bbox);
    return Response.json({stations:rows},{headers:{"Cache-Control":"no-store"}});
  }catch(e){return errorResponse(e)}
}
