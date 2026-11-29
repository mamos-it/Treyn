import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import * as cheerio from "cheerio";
import { Pool } from "pg";

const PAGE="https://www.rfi.it/it/news-e-media/infomobilita.html?noup=updates";
type RfiItem={ti?:string;tx?:string;l?:string;ds?:string;de?:string;r?:string;cc?:string};

function decodeAgenda(value:string|undefined):RfiItem[] {
  if (!value) return [];
  try { return JSON.parse(gunzipSync(Buffer.from(value,"base64")).toString("utf8")); }
  catch { return []; }
}

function endpointNames(title:string):[string,string]|null {
  const match=title.match(/\blinea\s+(?:alta velocit[aà]\s+)?([^:–—]+?)\s*[-–—]\s*([^:,–—]+)/i);
  if (!match) return null;
  const clean=(s:string)=>s.replace(/\b(dalle|dopo|tra|per|in prossimità).*$/i,"").trim().toUpperCase();
  const a=clean(match[1]),b=clean(match[2]);
  return a&&b?[a,b]:null;
}

export async function importIncidents(pool:Pool) {
  const response=await fetch(PAGE,{headers:{"User-Agent":"RailDashboardItalia/0.1 (personal local prototype)"},signal:AbortSignal.timeout(30000)});
  if (!response.ok) throw new Error(`RFI HTTP ${response.status}`);
  const $=cheerio.load(await response.text());
  const datasets:[string,RfiItem[]][]=[
    ["disruption",decodeAgenda($("#updates").attr("data-agenda"))],
    ["works",decodeAgenda($("#notices").attr("data-agenda"))]
  ];
  let count=0;
  for (const [kind,items] of datasets) {
    for (const item of items) {
      if (!item.ti || !item.l) continue;
      const url=new URL(item.l,"https://www.rfi.it").toString();
      const id=createHash("sha256").update(url).digest("hex").slice(0,24);
      const published=item.ds && !isNaN(Date.parse(item.ds))?new Date(item.ds):null;
      const validUntil=item.de && !isNaN(Date.parse(item.de))?new Date(item.de):null;
      const names=endpointNames(item.ti);
      await pool.query(`INSERT INTO incidents(id,source_id,kind,title,body,url,published_at,valid_until,observed_at,affected_stations)
        VALUES($1,'rfi',$2,$3,$4,$5,$6,$7,now(),$8)
        ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,body=EXCLUDED.body,
        published_at=EXCLUDED.published_at,valid_until=EXCLUDED.valid_until,
        observed_at=now(),affected_stations=EXCLUDED.affected_stations`,
        [id,kind,item.ti,item.tx||"",url,published,validUntil,names??[]]);
      if (names && validUntil && validUntil.getTime()>=Date.now() &&
          (kind==="works" || !/tornata regolare|ripresa regolare|circolazione regolare|circolazione riattivata/i.test(`${item.ti} ${item.tx}`))) {
        // Map only when a single credible line contains both named stations.
        await pool.query(`WITH pair AS (
            SELECT (SELECT geom FROM stations WHERE source_id='trenitalia' AND geom IS NOT NULL
                     AND (upper(name)=($2::text[])[1] OR upper(name) LIKE ($2::text[])[1]||' %')
                     ORDER BY (upper(name)=($2::text[])[1]) DESC,(upper(name) LIKE '%CENTRALE%') DESC LIMIT 1) AS a,
                   (SELECT geom FROM stations WHERE source_id='trenitalia' AND geom IS NOT NULL
                     AND (upper(name)=($2::text[])[2] OR upper(name) LIKE ($2::text[])[2]||' %')
                     ORDER BY (upper(name)=($2::text[])[2]) DESC,(upper(name) LIKE '%CENTRALE%') DESC LIMIT 1) AS b
          ), candidates AS (
            SELECT s.geom,ST_LineLocatePoint(s.geom,p.a) AS start_fraction,
                   ST_LineLocatePoint(s.geom,p.b) AS end_fraction
            FROM rail_shapes s CROSS JOIN pair p
            WHERE s.source_id='trenitalia' AND p.a IS NOT NULL AND p.b IS NOT NULL
              AND ST_DWithin(s.geom,p.a,0.02) AND ST_DWithin(s.geom,p.b,0.02)
              AND ST_DWithin(s.geom::geography,p.a::geography,800)
              AND ST_DWithin(s.geom::geography,p.b::geography,800)
              AND ST_Distance(p.a::geography,p.b::geography)>2000
            ORDER BY ST_Length(s.geom::geography) LIMIT 1
          )
          UPDATE incidents SET geom=(SELECT CASE WHEN ST_Length(segment::geography)<=50000 THEN segment ELSE NULL END
            FROM (SELECT ST_LineSubstring(geom,least(start_fraction,end_fraction),greatest(start_fraction,end_fraction)) AS segment FROM candidates) c)
          WHERE id=$1 AND geom IS NULL`,[id,names]);
      }
      count++;
    }
  }
  console.log(`[rfi] ${count} notices`);
}
