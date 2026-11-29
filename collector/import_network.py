"""Import connected railway ways from a Geofabrik Italy OSM PBF.

Two streaming passes avoid an in-memory index for every OSM node in Italy.
"""
import json
import os
import sys
import osmium
import psycopg

RAIL_TYPES = {"rail", "light_rail", "narrow_gauge"}

class Ways(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.ways = []
        self.wanted = set()

    def way(self, way):
        railway = way.tags.get("railway")
        if railway not in RAIL_TYPES:
            return
        refs = [node.ref for node in way.nodes]
        if len(refs) < 2:
            return
        self.ways.append((way.id, railway, way.tags.get("service"), refs))
        self.wanted.update(refs)

class Locations(osmium.SimpleHandler):
    def __init__(self, wanted):
        super().__init__()
        self.wanted = wanted
        self.coords = {}
        self.seen = 0

    def node(self, node):
        self.seen += 1
        if node.id in self.wanted and node.location.valid():
            self.coords[node.id] = (node.location.lon, node.location.lat)
        if self.seen % 20_000_000 == 0:
            print(f"Scanned {self.seen} OSM nodes", flush=True)

def main():
    if len(sys.argv) != 2:
        raise SystemExit("Provide an Italy .osm.pbf file")
    path = sys.argv[1]
    ways = Ways()
    ways.apply_file(path, locations=False)
    print(f"Found {len(ways.ways)} railway ways and {len(ways.wanted)} referenced nodes", flush=True)
    locations = Locations(ways.wanted)
    locations.apply_file(path, locations=False)
    print(f"Resolved {len(locations.coords)} node coordinates", flush=True)
    del ways.wanted
    with psycopg.connect(os.environ.get("DATABASE_URL", "postgres://rail:rail@localhost:5432/rail")) as conn:
        batch = []
        count = 0
        for osm_id, railway, service, refs in ways.ways:
            points = [locations.coords[ref] for ref in refs if ref in locations.coords]
            if len(points) < 2:
                continue
            if not all(6 <= lon <= 20 and 35 <= lat <= 48 for lon, lat in points):
                continue
            batch.append((osm_id, railway, service, json.dumps({"type":"LineString","coordinates":points})))
            if len(batch) >= 500:
                with conn.cursor() as cur:
                    cur.executemany("""INSERT INTO osm_rail_segments(osm_id,railway,service,geom)
                      VALUES(%s,%s,%s,ST_SetSRID(ST_GeomFromGeoJSON(%s),4326))
                      ON CONFLICT(osm_id) DO UPDATE SET railway=EXCLUDED.railway,service=EXCLUDED.service,geom=EXCLUDED.geom""", batch)
                conn.commit()
                count += len(batch)
                print(f"Imported {count} railway ways", flush=True)
                batch.clear()
        if batch:
            with conn.cursor() as cur:
                cur.executemany("""INSERT INTO osm_rail_segments(osm_id,railway,service,geom)
                  VALUES(%s,%s,%s,ST_SetSRID(ST_GeomFromGeoJSON(%s),4326))
                  ON CONFLICT(osm_id) DO UPDATE SET railway=EXCLUDED.railway,service=EXCLUDED.service,geom=EXCLUDED.geom""", batch)
            conn.commit()
            count += len(batch)
        print(f"Complete: {count} railway ways", flush=True)

if __name__ == "__main__":
    main()
