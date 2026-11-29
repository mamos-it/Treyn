import { pool, errorResponse } from "@/lib/db";
import { isDemo, demoMetrics } from "@/lib/demo";
export const dynamic = "force-dynamic";
export async function GET() {
  if (isDemo()) return Response.json(demoMetrics());
  try {
    const [live,historical] = await Promise.all([
      pool.query(`SELECT count(*)::int AS observed,
        count(*) FILTER (WHERE position IS NULL AND status<>'canceled')::int AS without_position,
        count(*) FILTER (WHERE status<>'canceled' AND delay_seconds <= 300)::int AS on_time,
        count(*) FILTER (WHERE status<>'canceled' AND delay_seconds > 300 AND delay_seconds <= 900)::int AS delayed_5_15,
        count(*) FILTER (WHERE status<>'canceled' AND delay_seconds > 900)::int AS delayed_15_plus,
        count(*) FILTER (WHERE status='canceled')::int AS canceled
        FROM live_trains WHERE observed_at > now()-interval '10 minutes'`),
      pool.query(`SELECT date_trunc('day',observed_at AT TIME ZONE 'Europe/Rome')::date AS day,
        count(DISTINCT train_id)::int AS observed,
        round(avg(delay_seconds)/60.0,1) AS average_delay_minutes
        FROM train_snapshots WHERE observed_at > now()-interval '30 days'
        GROUP BY 1 ORDER BY 1 DESC LIMIT 30`)
    ]);
    return Response.json({live:live.rows[0],history:historical.rows},{headers:{"Cache-Control":"no-store"}});
  } catch(e) { return errorResponse(e); }
}
