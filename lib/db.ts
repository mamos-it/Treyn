import { Pool } from "pg";
import { sslFor } from "./db-ssl";

const globalPool = globalThis as typeof globalThis & { railPool?: Pool };
const url = process.env.DATABASE_URL ?? "postgres://rail:rail@localhost:5432/rail";
export const pool = globalPool.railPool ?? new Pool({
  connectionString: url,
  ssl: sslFor(url),
  max: 10,
});
if (process.env.NODE_ENV !== "production") globalPool.railPool = pool;

export function validBbox(raw: string | null): [number,number,number,number] | null {
  if (!raw) return null;
  const n = raw.split(",").map(Number);
  if (n.length !== 4 || n.some(x => !Number.isFinite(x))) return null;
  const [west,south,east,north] = n;
  if (west < -180 || east > 180 || south < -90 || north > 90 || west >= east || south >= north) return null;
  return [west,south,east,north];
}

export function errorResponse(e: unknown) {
  console.error(e);
  return Response.json({error:"Dati temporaneamente non disponibili"},{status:503});
}
