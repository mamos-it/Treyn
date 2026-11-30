import { pool, validBbox, errorResponse } from "@/lib/db";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const u = new URL(request.url);
    const bbox = validBbox(u.searchParams.get("bbox")) ?? [6,35,19,48];
    const zoom = Math.max(4,Math.min(15,Number(u.searchParams.get("zoom") ?? 6)));
    if(zoom<6)return Response.json({type:"FeatureCollection",features:[]},{headers:{"Cache-Control":"public, max-age=180"}});
    const overview=async()=>new Response(await readFile(join(process.cwd(),"public/data/rail-overview.geojson"),"utf8"),
      {headers:{"Content-Type":"application/geo+json","Cache-Control":"public, max-age=3600"}});
    if(zoom<9||process.env.TREYN_DEMO==="1")return overview();
    const {rows}=await pool.query(`SELECT osm_id,railway,ST_AsGeoJSON(ST_Simplify(geom,$5))::json AS geom
      FROM osm_rail_segments WHERE railway IN ('rail','narrow_gauge') AND service IS NULL
      AND ST_Intersects(geom,ST_MakeEnvelope($1,$2,$3,$4,4326)) LIMIT 20000`,
      [...bbox,zoom>=11?0.000015:0.00008]);
    // Without the optional OSM import the detailed table is empty: fall back to the overview network.
    if(!rows.length)return overview();
    return Response.json({type:"FeatureCollection",features:rows.map(r=>({type:"Feature",properties:{source:"OpenStreetMap",id:r.osm_id,railway:r.railway},geometry:r.geom}))},{headers:{"Cache-Control":"public, max-age=180"}});
  } catch(e) { return errorResponse(e); }
}
