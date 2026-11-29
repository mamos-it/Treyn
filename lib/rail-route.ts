// Routes a train along the real rail network instead of drawing straight lines between stops.
// The graph comes from the generalized OSM overview (public/data/rail-overview.geojson): good
// for display at country/regional zoom, not a claim about the exact track the train uses.
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Point = [number, number];
type Graph = { nodes: Point[]; edges: Array<Array<{ to: number; w: number }>>; grid: Map<string, number[]> };

const CELL = 0.1; // degrees, spatial index cell
let cached: Graph | null = null;

function meters(a: Point, b: Point) {
  const east = 111320 * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180);
  return Math.hypot((b[0] - a[0]) * east, (b[1] - a[1]) * 111320);
}
const cellKey = (p: Point) => `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`;

export function loadRailGraph(path = join(process.cwd(), "public/data/rail-overview.geojson")): Graph {
  if (cached) return cached;
  const data = JSON.parse(readFileSync(path, "utf8")) as { features: Array<{ geometry: { type: string; coordinates: number[][] | number[][][] } }> };
  const ids = new Map<string, number>(), nodes: Point[] = [], edges: Graph["edges"] = [];
  const node = (p: number[]) => {
    const key = `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
    let id = ids.get(key);
    if (id === undefined) { id = nodes.length; ids.set(key, id); nodes.push([p[0], p[1]]); edges.push([]); }
    return id;
  };
  for (const f of data.features) {
    const parts = f.geometry.type === "LineString" ? [f.geometry.coordinates as number[][]] : f.geometry.coordinates as number[][][];
    for (const line of parts) for (let i = 1; i < line.length; i++) {
      const a = node(line[i - 1]), b = node(line[i]);
      if (a === b) continue;
      const w = meters(nodes[a], nodes[b]);
      edges[a].push({ to: b, w }); edges[b].push({ to: a, w });
    }
  }
  // Bridge tiny gaps left by the generalization, so lines that meet on the ground also meet in the graph.
  const grid = new Map<string, number[]>();
  nodes.forEach((p, i) => { const k = cellKey(p); (grid.get(k) ?? grid.set(k, []).get(k)!).push(i); });
  nodes.forEach((p, i) => {
    if (edges[i].length !== 1) return; // only dangling ends
    for (const j of nearby({ nodes, grid }, p, 1)) {
      if (j === i || edges[i].some(e => e.to === j)) continue;
      const d = meters(p, nodes[j]);
      if (d < 900) { edges[i].push({ to: j, w: d * 1.5 }); edges[j].push({ to: i, w: d * 1.5 }); }
    }
  });
  cached = { nodes, edges, grid };
  return cached;
}

function* nearby(g: Pick<Graph, "nodes" | "grid">, p: Point, rings: number) {
  const cx = Math.floor(p[0] / CELL), cy = Math.floor(p[1] / CELL);
  for (let dx = -rings; dx <= rings; dx++) for (let dy = -rings; dy <= rings; dy++) yield* g.grid.get(`${cx + dx},${cy + dy}`) ?? [];
}

function nearestNode(g: Graph, p: Point, maxMeters: number): number | null {
  let best: number | null = null, bestD = maxMeters;
  for (const i of nearby(g, p, 1)) { const d = meters(p, g.nodes[i]); if (d < bestD) { bestD = d; best = i; } }
  return best;
}

/** A* between two nodes; gives up after a detour budget so a bad match never produces a tour of Italy. */
function shortest(g: Graph, from: number, to: number, budget: number): number[] | null {
  const goal = g.nodes[to];
  const dist = new Map<number, number>([[from, 0]]), prev = new Map<number, number>();
  const heap: Array<[number, number]> = [[meters(g.nodes[from], goal), from]];
  const push = (item: [number, number]) => { heap.push(item); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length) {
    const [, u] = pop();
    if (u === to) { const path = [u]; let c = u; while (prev.has(c)) { c = prev.get(c)!; path.push(c); } return path.reverse(); }
    const du = dist.get(u)!;
    if (du > budget) return null;
    for (const e of g.edges[u]) {
      const nd = du + e.w;
      if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, u); push([nd + meters(g.nodes[e.to], goal), e.to]); }
    }
  }
  return null;
}

/**
 * Follows the rail network through the given stops. Returns the polyline and, for each stop,
 * its distance along it (meters). Legs that cannot be matched stay straight.
 */
export function routeThroughStops(stops: Point[], graph = loadRailGraph()): { coordinates: Point[]; stopMeters: number[]; matched: number } {
  const coordinates: Point[] = [stops[0]], stopMeters = [0];
  let total = 0, matched = 0;
  const add = (p: Point) => { const last = coordinates[coordinates.length - 1]; const d = meters(last, p); if (d < 1) return; total += d; coordinates.push(p); };
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1], b = stops[i];
    const na = nearestNode(graph, a, 6000), nb = nearestNode(graph, b, 6000);
    const straight = meters(a, b);
    const path = na !== null && nb !== null && na !== nb ? shortest(graph, na, nb, straight * 1.9 + 8000) : null;
    if (path) { matched++; for (const id of path) add(graph.nodes[id]); }
    add(b);
    stopMeters.push(total);
  }
  return { coordinates, stopMeters, matched };
}

/** True when a GTFS shape is just stop-to-stop straight lines (sparse vertices). */
export function isCoarseShape(coordinates: number[][]): boolean {
  if (coordinates.length < 2) return false;
  let length = 0;
  for (let i = 1; i < coordinates.length; i++) length += meters(coordinates[i - 1] as Point, coordinates[i] as Point);
  return length / (coordinates.length - 1) > 2500;
}
