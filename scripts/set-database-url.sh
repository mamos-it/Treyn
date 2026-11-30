#!/bin/bash
# Paste the Supabase connection string once: it is saved to Vercel (production) and to .env for the collector.
# Accepts either pooler string from Supabase → Connect (port 6543 or 5432); the other port is derived.
set -euo pipefail
cd "$(dirname "$0")/.."
VERCEL="vercel --global-config $PWD/.vercel-cli"

printf "Incolla la stringa di connessione Supabase (pooler, con la password) e premi Invio: "
read -rs url
echo
url="${url//[[:space:]]/}"
# If the string was pasted twice by accident, keep only the last complete one.
if [[ "$url" == *"postgresql://"* ]]; then url="postgresql://${url##*postgresql://}"; elif [[ "$url" == *"postgres://"* ]]; then url="postgres://${url##*postgres://}"; fi
case "$url" in
  postgres://*|postgresql://*) ;;
  *) echo "Non sembra una stringa postgres://... — niente è stato salvato."; exit 1 ;;
esac
if [[ "$url" == *"[YOUR-PASSWORD]"* ]]; then echo "Sostituisci [YOUR-PASSWORD] con la password — niente è stato salvato."; exit 1; fi
if [[ $(grep -o "@" <<<"$url" | wc -l) -ne 1 || ! "$url" =~ :(5432|6543)/postgres$ ]]; then
  echo "La stringa non ha la forma attesa (…@host:6543/postgres o :5432/postgres). Niente è stato salvato."; exit 1
fi
if [[ "$url" != *"pooler.supabase.com"* ]]; then
  echo "Serve la stringa del pooler (…pooler.supabase.com): la connessione diretta non funziona da Vercel. Niente è stato salvato."; exit 1
fi

transaction="${url/:5432\//:6543/}"   # Vercel: short-lived functions → transaction pooler
session="${url/:6543\//:5432/}"       # collector: long-running process → session pooler

# Vercel production env (replace if it already exists)
$VERCEL env rm DATABASE_URL production --yes >/dev/null 2>&1 || true
printf "%s" "$transaction" | $VERCEL env add DATABASE_URL production >/dev/null
echo "✓ DATABASE_URL salvata su Vercel (production)"

# .env for docker compose (collector) — keep other lines
touch .env
grep -v '^COLLECTOR_DATABASE_URL=' .env > .env.tmp || true
mv .env.tmp .env
printf "COLLECTOR_DATABASE_URL=%s\n" "$session" >> .env
chmod 600 .env
echo "✓ COLLECTOR_DATABASE_URL salvata in .env"
