"""Import physical switch locations from an OSM PBF extract into PostGIS.

Usage: python collector/import_switches.py /path/to/italy-latest.osm.pbf
Requires: pip install osmium 'psycopg[binary]'
"""
import os
import sys
import osmium
import psycopg

class Switches(osmium.SimpleHandler):
    def __init__(self, connection):
        super().__init__()
        self.connection = connection
        self.buffer = []
        self.count = 0

    def node(self, node):
        if node.tags.get("railway") != "switch" or not node.location.valid():
            return
        lon, lat = node.location.lon, node.location.lat
        if not (6 <= lon <= 20 and 35 <= lat <= 48):
            return
        self.buffer.append((node.id, lon, lat, node.tags.get("name"), node.tags.get("ref")))
        if len(self.buffer) >= 1000:
            self.flush()

    def flush(self):
        if not self.buffer:
            return
        with self.connection.cursor() as cur:
            cur.executemany("""
                INSERT INTO switches(osm_id,geom,name,ref)
                VALUES(%s,ST_SetSRID(ST_MakePoint(%s,%s),4326),%s,%s)
                ON CONFLICT(osm_id) DO UPDATE SET geom=EXCLUDED.geom,name=EXCLUDED.name,ref=EXCLUDED.ref
            """, self.buffer)
        self.connection.commit()
        self.count += len(self.buffer)
        print(f"Imported {self.count} switches", flush=True)
        self.buffer.clear()

def main():
    if len(sys.argv) != 2:
        raise SystemExit("Provide the path to an Italy .osm.pbf extract")
    with psycopg.connect(os.environ.get("DATABASE_URL", "postgres://rail:rail@localhost:5432/rail")) as conn:
        handler = Switches(conn)
        # Node records already carry coordinates. A location index for ways
        # would consume several GB on a national extract.
        handler.apply_file(sys.argv[1], locations=False)
        handler.flush()
        print(f"Complete: {handler.count} switches")

if __name__ == "__main__":
    main()
