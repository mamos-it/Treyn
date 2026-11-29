import { pool } from "@/lib/db";
import { isDemo } from "@/lib/demo";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let last = "";
      const tick = async () => {
        if (request.signal.aborted) { clearInterval(timer); try { controller.close(); } catch {} return; }
        if (isDemo()) { controller.enqueue(encoder.encode(`event: update\ndata: {"version":"${Date.now()}"}\n\n`)); return; }
        try {
          const {rows} = await pool.query("SELECT coalesce(max(updated_at)::text,'') AS version FROM live_trains");
          const version = rows[0].version;
          if (version !== last) { last = version; controller.enqueue(encoder.encode(`event: update\ndata: ${JSON.stringify({version})}\n\n`)); }
          else controller.enqueue(encoder.encode(": keepalive\n\n"));
        } catch { controller.enqueue(encoder.encode("event: error\ndata: {}\n\n")); }
      };
      const timer = setInterval(tick,15000);
      await tick();
      request.signal.addEventListener("abort",()=>{clearInterval(timer);try {controller.close();} catch {}},{once:true});
    }
  });
  return new Response(stream,{headers:{"Content-Type":"text/event-stream","Cache-Control":"no-cache, no-transform","Connection":"keep-alive"}});
}
