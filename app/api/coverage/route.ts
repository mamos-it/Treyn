import { pool, errorResponse } from "@/lib/db";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const {rows} = await pool.query(`SELECT id,name,status,last_static_at,last_realtime_at,last_error,observed_count FROM sources ORDER BY id`);
    return Response.json({sources:rows,generatedAt:new Date().toISOString()},{headers:{"Cache-Control":"no-store"}});
  } catch(e) { return errorResponse(e); }
}
