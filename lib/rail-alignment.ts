export type RailLine = { type: "LineString"; coordinates: number[][] } | { type: "MultiLineString"; coordinates: number[][][] };
export type RailMatch = { point: [number, number]; bearing: number; distanceMeters: number };
type Segment = { a: [number, number]; b: [number, number] };

function lines(geometry: RailLine): number[][][] {
  return geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates;
}

function segmentMatch(segment: Segment, point: [number, number]): RailMatch | null {
  const [lon, lat] = point;
  const east = 111320 * Math.cos(lat * Math.PI / 180);
  const dx = (segment.b[0] - segment.a[0]) * east;
  const dy = (segment.b[1] - segment.a[1]) * 111320;
  const length2 = dx * dx + dy * dy;
  if (length2 < 4) return null;
  const px = (lon - segment.a[0]) * east;
  const py = (lat - segment.a[1]) * 111320;
  const fraction = Math.max(0, Math.min(1, (px * dx + py * dy) / length2));
  const projected: [number, number] = [
    segment.a[0] + (segment.b[0] - segment.a[0]) * fraction,
    segment.a[1] + (segment.b[1] - segment.a[1]) * fraction
  ];
  return {
    point: projected,
    bearing: (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360,
    distanceMeters: Math.hypot(px - dx * fraction, py - dy * fraction)
  };
}

function nearest(segments: Iterable<Segment>, point: [number, number], limitMeters: number): RailMatch | null {
  let best: RailMatch | null = null;
  for (const segment of segments) {
    const candidate = segmentMatch(segment, point);
    if (candidate && candidate.distanceMeters <= limitMeters && (!best || candidate.distanceMeters < best.distanceMeters)) best = candidate;
  }
  return best;
}

function* segmentsOf(geometry: RailLine): Generator<Segment> {
  for (const line of lines(geometry)) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      if (a?.length >= 2 && b?.length >= 2 && a.every(Number.isFinite) && b.every(Number.isFinite)) {
        yield { a: [a[0], a[1]], b: [b[0], b[1]] };
      }
    }
  }
}

/** GTFS shapes are ordered in the direction of travel. */
export function matchOrderedRoute(geometry: RailLine | null | undefined, point: [number, number], limitMeters = 4000): RailMatch | null {
  return geometry ? nearest(segmentsOf(geometry), point, limitMeters) : null;
}

const CELL = 0.02;
const key = (x: number, y: number) => `${x}:${y}`;

/** A small spatial grid avoids scanning the whole Italian rail network each animation frame. */
export function buildRailIndex(features: Array<{ geometry?: RailLine | null }>): Map<string, Segment[]> {
  const grid = new Map<string, Segment[]>();
  for (const feature of features) {
    const geometry = feature.geometry;
    if (!geometry || (geometry.type !== "LineString" && geometry.type !== "MultiLineString")) continue;
    for (const segment of segmentsOf(geometry)) {
      const minX = Math.floor(Math.min(segment.a[0], segment.b[0]) / CELL);
      const maxX = Math.floor(Math.max(segment.a[0], segment.b[0]) / CELL);
      const minY = Math.floor(Math.min(segment.a[1], segment.b[1]) / CELL);
      const maxY = Math.floor(Math.max(segment.a[1], segment.b[1]) / CELL);
      for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) {
        const cell = key(x, y);
        const bucket = grid.get(cell) ?? [];
        bucket.push(segment);
        grid.set(cell, bucket);
      }
    }
  }
  return grid;
}

function angularDistance(a: number, b: number) {
  return Math.abs(((a - b + 540) % 360) - 180);
}

/** OSM way order is arbitrary; the feed heading selects the travel direction. */
export function matchRail(grid: Map<string, Segment[]>, point: [number, number], heading: number, limitMeters = 1800): RailMatch | null {
  const x = Math.floor(point[0] / CELL), y = Math.floor(point[1] / CELL);
  const candidates: Segment[] = [];
  for (let ix = x - 2; ix <= x + 2; ix++) for (let iy = y - 2; iy <= y + 2; iy++) {
    const bucket = grid.get(key(ix, iy));
    if (bucket) candidates.push(...bucket);
  }
  const match = nearest(candidates, point, limitMeters);
  if (!match) return null;
  const reverse = (match.bearing + 180) % 360;
  return { ...match, bearing: angularDistance(reverse, heading) < angularDistance(match.bearing, heading) ? reverse : match.bearing };
}
