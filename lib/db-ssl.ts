/** Hosted Postgres (e.g. Supabase) needs TLS; the local Docker database does not. */
export function sslFor(connectionString: string) {
  return /@(localhost|127\.0\.0\.1|db)(:|\/)/.test(connectionString) ? false : { rejectUnauthorized: false };
}
