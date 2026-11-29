"""Smooth the generalized rail overview that was exported on a 0.005 degree grid.

The old export snapped every vertex to a ~500 m grid, so diagonal lines turned into
staircases. Without the OSM database at hand we repair the shipped file:
1. merge the many short pieces into continuous chains (through nodes of degree 2),
2. average each vertex with its neighbours (removes the stair pattern),
3. simplify with Douglas-Peucker to keep the file small.
Usage: python3 scripts/smooth_rail_overview.py public/data/rail-overview.geojson
"""
import json
import math
import sys
from collections import defaultdict


def key(p):
    return (round(p[0], 6), round(p[1], 6))


def merge_chains(lines):
    adjacency = defaultdict(list)
    for i, line in enumerate(lines):
        adjacency[key(line[0])].append(i)
        adjacency[key(line[-1])].append(i)
    used = [False] * len(lines)
    chains = []

    def extend(chain):
        while True:
            end = key(chain[-1])
            nxt = [i for i in adjacency[end] if not used[i]]
            if len(adjacency[end]) != 2 or len(nxt) != 1:
                return chain
            i = nxt[0]
            used[i] = True
            seg = lines[i] if key(lines[i][0]) == end else lines[i][::-1]
            chain.extend(seg[1:])

    for i, line in enumerate(lines):
        if used[i]:
            continue
        used[i] = True
        chain = extend(list(line))
        chain.reverse()
        chain = extend(chain)
        chains.append(chain)
    return chains


def dedupe(points):
    out = [points[0]]
    for p in points[1:]:
        if key(p) != key(out[-1]):
            out.append(p)
    return out


def smooth(points, radius=3, passes=2):
    if len(points) < 3:
        return points
    for _ in range(passes):
        n = len(points)
        out = [points[0]]
        for i in range(1, n - 1):
            r = min(radius, i, n - 1 - i)
            xs = [points[j][0] for j in range(i - r, i + r + 1)]
            ys = [points[j][1] for j in range(i - r, i + r + 1)]
            out.append([sum(xs) / len(xs), sum(ys) / len(ys)])
        out.append(points[-1])
        points = out
    return points


def perpendicular(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    if dx == 0 and dy == 0:
        return math.hypot(p[0] - a[0], p[1] - a[1])
    t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)


def simplify(points, tolerance):
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        s, e = stack.pop()
        best, index = 0.0, -1
        for i in range(s + 1, e):
            d = perpendicular(points[i], points[s], points[e])
            if d > best:
                best, index = d, i
        if best > tolerance and index > 0:
            keep[index] = True
            stack.append((s, index))
            stack.append((index, e))
    return [p for p, k in zip(points, keep) if k]


def main(path):
    data = json.load(open(path))
    lines = []
    for feature in data["features"]:
        g = feature["geometry"]
        parts = [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]
        lines.extend(dedupe(p) for p in parts if len(p) >= 2)
    lines = [l for l in lines if len(l) >= 2]
    chains = merge_chains(lines)
    out = []
    for chain in chains:
        chain = simplify(smooth(dedupe(chain)), 0.0006)
        if len(chain) >= 2:
            out.append([[round(x, 5), round(y, 5)] for x, y in chain])
    data = {"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {"source": "OpenStreetMap", "detail": "generalized, smoothed"},
                                                       "geometry": {"type": "MultiLineString", "coordinates": out}}]}
    json.dump(data, open(path, "w"), separators=(",", ":"))
    print(f"{len(lines)} segmenti -> {len(out)} linee continue, {sum(len(c) for c in out)} vertici")


if __name__ == "__main__":
    main(sys.argv[1])
