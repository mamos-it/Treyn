import {sslFor} from "../lib/db-ssl";
import { Pool } from "pg";
import { sources } from "./sources";
import { importGtfs } from "./gtfs";
import { importRealtime } from "./realtime";
import { importIncidents } from "./incidents";

const databaseUrl=process.env.DATABASE_URL??"postgres://rail:rail@localhost:5432/rail";
const pool=new Pool({connectionString:databaseUrl,ssl:sslFor(databaseUrl),max:5});
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));

async function staticLoop() {
  while(true) {
    for (const source of sources) {
      try {
        const {rows}=await pool.query("SELECT last_static_at FROM sources WHERE id=$1",[source.id]);
        const previous=rows[0]?.last_static_at?new Date(rows[0].last_static_at).getTime():0;
        if (Date.now()-previous>24*3600*1000) await importGtfs(pool,source);
      } catch(e) {
        console.error(`[${source.id}] static import failed`,e);
        await pool.query("UPDATE sources SET status='error',last_error=$2 WHERE id=$1",[source.id,String(e).slice(0,500)]);
      }
    }
    await sleep(60*60*1000);
  }
}

async function liveLoop() {
  while(true) {
    for (const source of sources) {
      try { await importRealtime(pool,source); }
      catch(e) {
        console.error(`[${source.id}] realtime failed`,e);
        await pool.query("UPDATE sources SET status='error',last_error=$2 WHERE id=$1",[source.id,String(e).slice(0,500)]);
      }
    }
    await pool.query("DELETE FROM live_trains WHERE observed_at < now()-interval '1 day'");
    await sleep(20000);
  }
}

async function incidentLoop() {
  while(true) {
    try { await importIncidents(pool); }
    catch(e) { console.error("[rfi] import failed",e); }
    await sleep(5*60*1000);
  }
}

async function cleanupLoop() {
  while(true) {
    // Snapshots only feed the recent-speed estimate (10 min window): keep a few hours, so the
    // database stays small enough for a free hosted Postgres. Daily history lives in daily_trains.
    await pool.query("DELETE FROM train_snapshots WHERE observed_at < now()-interval '3 hours'");
    await pool.query("DELETE FROM daily_trains WHERE day < (now() AT TIME ZONE 'Europe/Rome')::date - 31");
    await sleep(15*60*1000);
  }
}

async function main() {
  for (const source of sources) await pool.query("INSERT INTO sources(id,name) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name",[source.id,source.name]);
  await Promise.all([staticLoop(),liveLoop(),incidentLoop(),cleanupLoop()]);
}
main().catch(e=>{console.error(e);process.exit(1)});
