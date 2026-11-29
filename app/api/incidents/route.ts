import { pool, errorResponse } from "@/lib/db";
import { isDemo, demoIncidents } from "@/lib/demo";
export const dynamic = "force-dynamic";
export async function GET() {
  if (isDemo()) return Response.json(demoIncidents());
  try {
    const {rows} = await pool.query(`SELECT id,source_id,kind,title,body,url,published_at,valid_until,observed_at,affected_stations,
      CASE WHEN geom IS NULL OR ST_Length(geom::geography)>50000 THEN NULL ELSE ST_AsGeoJSON(geom)::json END AS geometry
      FROM incidents WHERE observed_at > now()-interval '2 days'
        AND published_at <= now() AND valid_until >= now()
      ORDER BY published_at DESC NULLS LAST LIMIT 300`);
    return Response.json({incidents:rows},{headers:{"Cache-Control":"no-store"}});
  } catch(e) { return errorResponse(e); }
}
