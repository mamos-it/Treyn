// Demo mode: synthetic but plausible data so the UI can be developed without Postgres/collector.
// Enabled only when TREYN_DEMO=1. Never used in production builds unless explicitly set.
import { routeThroughStops } from "./rail-route";
export const isDemo = () => process.env.TREYN_DEMO === "1";

type City = { name: string; lon: number; lat: number };
const C: Record<string, City> = {
  mi: { name: "Milano Centrale", lon: 9.2040, lat: 45.4864 }, bo: { name: "Bologna Centrale", lon: 11.3426, lat: 44.5058 },
  fi: { name: "Firenze S. M. Novella", lon: 11.2480, lat: 43.7764 }, rm: { name: "Roma Termini", lon: 12.5016, lat: 41.9010 },
  na: { name: "Napoli Centrale", lon: 14.2724, lat: 40.8529 }, to: { name: "Torino Porta Nuova", lon: 7.6782, lat: 45.0621 },
  ve: { name: "Venezia S. Lucia", lon: 12.3210, lat: 45.4410 }, vr: { name: "Verona Porta Nuova", lon: 10.9822, lat: 45.4291 },
  bs: { name: "Brescia", lon: 10.2128, lat: 45.5328 }, pd: { name: "Padova", lon: 11.8806, lat: 45.4174 },
  ge: { name: "Genova Piazza Principe", lon: 8.9213, lat: 44.4166 }, ba: { name: "Bari Centrale", lon: 16.8710, lat: 41.1177 },
  sa: { name: "Salerno", lon: 14.7720, lat: 40.6762 }, pi: { name: "Pisa Centrale", lon: 10.3990, lat: 43.7084 },
  an: { name: "Ancona", lon: 13.4990, lat: 43.6070 }, bz: { name: "Bolzano", lon: 11.3546, lat: 46.4963 },
  tn: { name: "Trento", lon: 11.1197, lat: 46.0722 }, rc: { name: "Reggio Calabria Centrale", lon: 15.6510, lat: 38.1055 },
  pe: { name: "Pescara Centrale", lon: 14.2125, lat: 42.4580 }, rn: { name: "Rimini", lon: 12.5700, lat: 44.0640 },
  bg: { name: "Bergamo", lon: 9.6750, lat: 45.6910 }, co: { name: "Como S. Giovanni", lon: 9.0700, lat: 45.8090 },
  mz: { name: "Monza", lon: 9.2730, lat: 45.5780 }, pr: { name: "Parma", lon: 10.3290, lat: 44.8100 },
  mo: { name: "Modena", lon: 10.9270, lat: 44.6540 }, ls: { name: "La Spezia Centrale", lon: 9.8150, lat: 44.1110 },
  me: { name: "Merano", lon: 11.1580, lat: 46.6720 }, fg: { name: "Foggia", lon: 15.5520, lat: 41.4650 },
  ct: { name: "Catania Centrale", lon: 15.1000, lat: 37.5060 }, pa: { name: "Palermo Centrale", lon: 13.3660, lat: 38.1100 },
};
type Def = { op: string; cat: string; num: string; stops: string[]; minutes: number; offset: number; delay: number; canceled?: boolean };
const DEFS: Def[] = [
  { op: "trenitalia", cat: "FR", num: "9515", stops: ["mi", "bo", "fi", "rm", "na"], minutes: 290, offset: 0.12, delay: 0 },
  { op: "trenitalia", cat: "FR", num: "9524", stops: ["na", "rm", "fi", "bo", "mi"], minutes: 290, offset: 0.55, delay: 420 },
  { op: "trenitalia", cat: "FR", num: "9541", stops: ["to", "mi", "bo", "fi", "rm"], minutes: 260, offset: 0.33, delay: 60 },
  { op: "italo", cat: "ITA", num: "9919", stops: ["to", "mi", "bo", "fi", "rm", "na", "sa"], minutes: 330, offset: 0.41, delay: 1260 },
  { op: "italo", cat: "ITA", num: "8907", stops: ["ve", "pd", "bo", "fi", "rm"], minutes: 240, offset: 0.22, delay: 0 },
  { op: "italo", cat: "ITA", num: "9984", stops: ["na", "rm", "fi", "bo", "mi"], minutes: 300, offset: 0.68, delay: 180 },
  { op: "trenitalia", cat: "FR", num: "9721", stops: ["mi", "bs", "vr", "pd", "ve"], minutes: 145, offset: 0.48, delay: 0 },
  { op: "trenitalia", cat: "FR", num: "9726", stops: ["ve", "pd", "vr", "bs", "mi"], minutes: 145, offset: 0.17, delay: 540 },
  { op: "trenitalia", cat: "IC", num: "35", stops: ["mi", "ge", "ls", "pi", "rm"], minutes: 380, offset: 0.62, delay: 960 },
  { op: "trenitalia", cat: "IC", num: "605", stops: ["bo", "rn", "an", "pe", "fg", "ba"], minutes: 340, offset: 0.37, delay: 300 },
  { op: "trenitalia", cat: "IC", num: "723", stops: ["rm", "na", "sa", "rc"], minutes: 420, offset: 0.51, delay: 0 },
  { op: "trenitalia", cat: "FR", num: "8301", stops: ["mi", "bo", "rn", "an", "pe", "fg", "ba"], minutes: 420, offset: 0.27, delay: 1800 },
  { op: "trenitalia", cat: "REG", num: "2617", stops: ["mi", "mz", "co"], minutes: 55, offset: 0.4, delay: 120 },
  { op: "trenitalia", cat: "REG", num: "2088", stops: ["bg", "mz", "mi"], minutes: 60, offset: 0.72, delay: 0 },
  { op: "trenitalia", cat: "REG", num: "2245", stops: ["mi", "bs", "vr"], minutes: 110, offset: 0.2, delay: 360 },
  { op: "trenitalia", cat: "REG", num: "6421", stops: ["bo", "mo", "pr"], minutes: 70, offset: 0.58, delay: 0 },
  { op: "trenitalia", cat: "REG", num: "17411", stops: ["fi", "pi"], minutes: 65, offset: 0.31, delay: 0 },
  { op: "trenitalia", cat: "REG", num: "3054", stops: ["ge", "ls"], minutes: 90, offset: 0.66, delay: 1080 },
  { op: "trenitalia", cat: "REG", num: "5711", stops: ["vr", "tn", "bz"], minutes: 120, offset: 0.45, delay: 0 },
  { op: "trenitalia", cat: "REG", num: "12354", stops: ["rm", "na"], minutes: 130, offset: 0.13, delay: 240 },
  { op: "trenitalia", cat: "REG", num: "3341", stops: ["ve", "pd"], minutes: 30, offset: 0.5, delay: 0 },
  { op: "trenitalia", cat: "REG", num: "8812", stops: ["pa", "ct"], minutes: 180, offset: 0.3, delay: 600 },
  { op: "sta", cat: "REG", num: "R 1612", stops: ["bz", "me"], minutes: 40, offset: 0.25, delay: 0 },
  { op: "sta", cat: "REG", num: "R 1633", stops: ["me", "bz"], minutes: 40, offset: 0.7, delay: 120 },
  { op: "trenitalia", cat: "REG", num: "2131", stops: ["to", "mi"], minutes: 110, offset: 0.0, delay: 0, canceled: true },
  { op: "trenitalia", cat: "FR", num: "9637", stops: ["rm", "fi", "bo", "vr", "bz"], minutes: 300, offset: 0.44, delay: 720 },
  { op: "trenitalia", cat: "REG", num: "6044", stops: ["pr", "mo", "bo"], minutes: 70, offset: 0.9, delay: 0 },
  { op: "trenitalia", cat: "REG", num: "2620", stops: ["co", "mz", "mi"], minutes: 55, offset: 0.97, delay: 0 },
];

const R = 6371000, rad = Math.PI / 180;
function dist(a: City, b: City) {
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function bearing(a: City, b: City) {
  const y = Math.sin((b.lon - a.lon) * rad) * Math.cos(b.lat * rad);
  const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lon - a.lon) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}
const clock = (epoch: number) => new Date(epoch * 1000).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Europe/Rome" });

const routes = new Map<string, ReturnType<typeof routeThroughStops>>();
function routeOf(def: Def) {
  let r = routes.get(def.num);
  if (!r) { r = routeThroughStops(def.stops.map(k => [C[k].lon, C[k].lat] as [number, number])); routes.set(def.num, r); }
  return r;
}
function build(def: Def, i: number) {
  const nowS = Date.now() / 1000, period = def.minutes * 60, dwell = 600, cycle = period + dwell;
  const cycleStart = Math.floor((nowS - def.offset * cycle) / cycle) * cycle + def.offset * cycle;
  const fraction = def.canceled ? 0 : Math.min(1, (nowS - cycleStart) / period);
  const arrived = !def.canceled && nowS - cycleStart >= period;
  const pts = def.stops.map(k => C[k]);
  // Trains run on the real (generalized) rail network, so routes and positions follow the tracks.
  const routed = routeOf(def);
  const line = routed.coordinates.map(([lon, lat]) => ({ name: "", lon, lat }));
  const along = [0]; for (let s = 1; s < line.length; s++) along.push(along[s - 1] + dist(line[s - 1], line[s]));
  const cum = routed.stopMeters;
  const total = cum.at(-1)!, target = fraction * total;
  let seg = 0; while (seg < line.length - 2 && along[seg + 1] < target) seg++;
  const t = Math.min(1, Math.max(0, (target - along[seg]) / (along[seg + 1] - along[seg] || 1)));
  const a = line[seg], b = line[seg + 1];
  const lon = a.lon + (b.lon - a.lon) * t, lat = a.lat + (b.lat - a.lat) * t;
  const speed = total / period * 3.6;
  const stops = pts.map((p, s) => {
    const sched = cycleStart + (cum[s] / total) * period;
    const reached = cum[s] <= target;
    const arr = sched + (s === 0 ? 0 : def.delay);
    return { name: p.name, platform: String(((i * 3 + s * 5) % 18) + 1), platformKind: (s + i) % 3 ? "assigned" : "scheduled", sequence: s + 1,
      shapeDistanceMeters: cum[s], scheduledArrival: clock(sched), scheduledDeparture: clock(sched + (s === pts.length - 1 ? 0 : 120)),
      arrivalTime: String(Math.round(arr)), departureTime: String(Math.round(arr + 120)), arrivalDelaySeconds: s === 0 ? 0 : reached ? def.delay : def.delay,
      departureDelaySeconds: def.delay, canceled: !!def.canceled };
  });
  const observed = new Date(Date.now() - ((i * 7) % 50) * 1000).toISOString();
  return {
    id: `demo:${def.op}:${def.num}`, operator: def.op, train_number: def.num, category: def.cat, origin: pts[0].name, destination: pts.at(-1)!.name,
    delay_seconds: def.canceled ? null : def.delay, status: def.canceled ? "canceled" : arrived ? "arrived" : "running", position_kind: def.op === "sta" ? "measured" : "estimated",
    confidence: "medium", observed_at: observed, updated_at: observed, uncertainty_m: def.op === "sta" ? 120 : 1500 + (i % 4) * 400,
    bearing: def.canceled ? null : bearing(a, b), speed_kmh: def.canceled ? null : Math.round(speed), speed_kind: "recent_route_average",
    lon: def.canceled ? null : lon, lat: def.canceled ? null : lat,
    service_date: new Date().toISOString().slice(0, 10), stops,
    route: { type: "LineString", coordinates: routed.coordinates }, progress_fraction: fraction, route_offset_m: 40,
  };
}

export function demoTrains() { return DEFS.map(build); }
export function demoTrainList(u: URL) {
  const q = (u.searchParams.get("q") ?? "").toLowerCase(), op = u.searchParams.get("operator") ?? "", cat = u.searchParams.get("category") ?? "";
  const status = u.searchParams.get("status") ?? "";
  const bb = (u.searchParams.get("bbox") ?? "").split(",").map(Number);
  return demoTrains().filter(t => (!q || [t.train_number, t.origin, t.destination, ...t.stops.map(s => s.name)].some(x => x.toLowerCase().includes(q)))
    && (!op || t.operator === op) && (!cat || t.category.includes(cat)) && (!status || t.status === status)
    && (q || bb.length !== 4 || t.lon === null || (t.lon >= bb[0] && t.lon <= bb[2] && t.lat! >= bb[1] && t.lat! <= bb[3])))
    .map(({ stops: _s, route: _r, service_date: _d, progress_fraction: _p, route_offset_m: _o, ...rest }) => rest);
}
export function demoDetail(id: string) { return demoTrains().find(t => t.id === id) ?? null; }
export function demoStations() {
  const rows: { train_id: string; name: string; lon: number; lat: number }[] = [];
  for (const t of demoTrains()) {
    if (t.lon === null) continue;
    for (const c of Object.values(C)) if (dist(c, { name: "", lon: t.lon, lat: t.lat! }) < 9000) rows.push({ train_id: t.id, name: c.name, lon: c.lon, lat: c.lat });
  }
  return rows;
}
export function demoBoard(lon: number, lat: number) {
  const city = Object.values(C).sort((a, b) => dist(a, { name: "", lon, lat }) - dist(b, { name: "", lon, lat }))[0];
  return demoTrains().flatMap(t => {
    const idx = t.stops.findIndex(s => s.name === city.name); if (idx < 0) return [];
    const s = t.stops[idx];
    return [{ id: t.id, operator: t.operator, category: t.category, train_number: t.train_number, origin: t.origin, destination: t.destination, status: t.status,
      delay_seconds: t.delay_seconds, observed_at: t.observed_at, stop_sequence: idx + 1, total_stops: t.stops.length, platform: s.platform, platform_kind: s.platformKind,
      scheduled_arrival: s.scheduledArrival, scheduled_departure: s.scheduledDeparture, arrival_time: s.arrivalTime, departure_time: s.departureTime,
      arrival_delay_seconds: String(s.arrivalDelaySeconds), departure_delay_seconds: String(s.departureDelaySeconds) }];
  });
}
export function demoMetrics() {
  const ts = demoTrains(), run = ts.filter(t => t.status !== "canceled");
  const history = Array.from({ length: 30 }, (_, d) => {
    const day = new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
    const wave = Math.sin(d * 0.7) * 1.4 + Math.cos(d * 0.31) * 0.9 + (d % 7 === 1 ? 2.2 : 0);
    return { day, observed: 6100 + Math.round(Math.sin(d * 0.9) * 420) - (new Date(day).getDay() === 0 ? 1500 : 0), average_delay_minutes: Math.round((4.2 + wave) * 10) / 10 };
  });
  return { live: { observed: ts.length + 3, without_position: 3, on_time: run.filter(t => (t.delay_seconds ?? 0) <= 300).length,
    delayed_5_15: run.filter(t => (t.delay_seconds ?? 0) > 300 && (t.delay_seconds ?? 0) <= 900).length,
    delayed_15_plus: run.filter(t => (t.delay_seconds ?? 0) > 900).length, canceled: ts.length - run.length }, history };
}
export function demoCoverage() {
  const ts = demoTrains(), now = new Date(Date.now() - 14000).toISOString();
  const s = (id: string, name: string) => ({ id, name, status: "live", last_static_at: now, last_realtime_at: now, last_error: null, observed_count: ts.filter(t => t.operator === id).length });
  return { sources: [s("italo", "Italo"), s("sta", "STA Alto Adige"), s("trenitalia", "Trenitalia")], generatedAt: new Date().toISOString() };
}
export function demoIncidents() {
  const d = (days: number) => new Date(Date.now() + days * 86400000).toISOString();
  return { incidents: [
    { id: "demo-1", source_id: "rfi", kind: "disruption", title: "Linea Genova – La Spezia: circolazione rallentata tra Sestri Levante e Riva Trigoso", body: "Dalle 7:40 la circolazione è rallentata per un guasto tecnico agli impianti di segnalamento.\nI treni regionali possono registrare ritardi fino a 30 minuti.", url: "https://www.rfi.it/it/news-e-media/infomobilita.html", published_at: d(-0.1), valid_until: d(0.4), observed_at: d(0), geometry: { type: "LineString", coordinates: [[9.40, 44.27], [9.47, 44.24]] } },
    { id: "demo-2", source_id: "rfi", kind: "works", title: "Linea Verona – Brennero: lavori notturni tra Bolzano e Trento", body: "Dalle 23:30 alle 5:00 alcuni treni regionali sono sostituiti da autobus tra Bolzano e Trento.", url: "https://www.rfi.it/it/news-e-media/infomobilita.html", published_at: d(-2), valid_until: d(5), observed_at: d(0), geometry: null },
    { id: "demo-3", source_id: "rfi", kind: "works", title: "Nodo di Firenze: modifiche alla circolazione nel fine settimana", body: "Sabato e domenica alcune Frecce non fermano a Firenze Campo di Marte. Consulta l'orario aggiornato prima di partire.", url: "https://www.rfi.it/it/news-e-media/infomobilita.html", published_at: d(-1), valid_until: d(3), observed_at: d(0), geometry: null },
  ] };
}
