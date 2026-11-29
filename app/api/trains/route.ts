import { pool, validBbox, errorResponse } from "@/lib/db";
import { isDemo, demoTrainList } from "@/lib/demo";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (isDemo()) return Response.json({trains:demoTrainList(new URL(request.url)),generatedAt:new Date().toISOString()});
  try {
    const u = new URL(request.url);
    const bbox = validBbox(u.searchParams.get("bbox"));
    const search = (u.searchParams.get("q") ?? "").trim().slice(0,80);
    const operator = (u.searchParams.get("operator") ?? "").trim();
    const category = (u.searchParams.get("category") ?? "").trim();
    const status = (u.searchParams.get("status") ?? "").trim();
    const params: unknown[] = [search,operator,category,status];
    let geographic = "";
    if (bbox && !search) {
      params.push(...bbox);
      geographic = `AND (ST_Intersects(position,ST_MakeEnvelope($5,$6,$7,$8,4326))
        OR (status='canceled' AND EXISTS (SELECT 1 FROM stations st
          WHERE st.source_id=live_trains.source_id AND st.name IN (live_trains.origin,live_trains.destination)
          AND ST_Intersects(st.geom,ST_MakeEnvelope($5,$6,$7,$8,4326)))))`;
    }
    const {rows} = await pool.query(`
      SELECT id,source_id AS operator,train_number,category,origin,destination,delay_seconds,
        status,position_kind,confidence,observed_at,updated_at,uncertainty_m,bearing,speed_kmh,speed_kind,
        ST_X(position) AS lon,ST_Y(position) AS lat
      FROM live_trains WHERE (position IS NOT NULL OR status='canceled')
        AND observed_at > now() - interval '20 minutes'
        -- arrived trains stay on the map for 10 minutes after their final arrival, then disappear
        AND (status <> 'arrived' OR COALESCE((stops->-1->>'arrivalTime')::numeric, extract(epoch FROM observed_at)) > extract(epoch FROM now()) - 600)
        AND ($1 = '' OR train_number ILIKE '%'||$1||'%' OR origin ILIKE '%'||$1||'%' OR destination ILIKE '%'||$1||'%'
          OR EXISTS (SELECT 1 FROM jsonb_array_elements(stops) stop WHERE stop->>'name' ILIKE '%'||$1||'%'))
        AND ($2 = '' OR source_id = $2)
        AND ($3 = '' OR category ILIKE '%'||$3||'%')
        AND ($4 = '' OR status = $4)
        ${geographic}
      ORDER BY observed_at DESC LIMIT 3000`,params);
    return Response.json({trains:rows,generatedAt:new Date().toISOString()},{headers:{"Cache-Control":"no-store"}});
  } catch(e) { return errorResponse(e); }
}
