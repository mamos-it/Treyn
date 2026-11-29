"""Build the offline map layers from Natural Earth and GeoNames downloads.

Usage: python3 scripts/build_geography.py countries.geojson IT.zip
Natural Earth: public domain; GeoNames: CC BY 4.0.
"""
import json
import sys
import zipfile
from pathlib import Path

countries = json.loads(Path(sys.argv[1]).read_text())
dest = Path(__file__).resolve().parents[1] / "public" / "data"
dest.mkdir(parents=True, exist_ok=True)

def country_name(f):
    return f["properties"].get("ADMIN") or f["properties"].get("NAME")

italy = [f for f in countries["features"] if country_name(f) == "Italy"]
neighbors = [f for f in countries["features"] if country_name(f) in {
    "France", "Switzerland", "Austria", "Slovenia", "Croatia", "Bosnia and Herzegovina",
    "Montenegro", "Albania", "Greece", "Malta", "Tunisia", "San Marino", "Vatican"
}]
assert len(italy) == 1
for name, features in (("italy", italy), ("neighbor-land", neighbors)):
    reduced = {"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"name": country_name(f)}, "geometry": f["geometry"]}
        for f in features
    ]}
    (dest / f"{name}.geojson").write_text(json.dumps(reduced, separators=(",", ":")))

names = {"Florence": "Firenze", "Genoa": "Genova", "Mantua": "Mantova", "Milan": "Milano",
         "Naples": "Napoli", "Padua": "Padova", "Rome": "Roma", "Turin": "Torino",
         "Venice": "Venezia", "Reggio nell'Emilia": "Reggio Emilia"}
major = {"Milano", "Torino", "Genova", "Venezia", "Bologna", "Firenze", "Roma",
         "Napoli", "Bari", "Palermo", "Catania", "Cagliari", "Trieste", "Verona"}
# GeoNames marks these shared/new provincial seats as PPLA3. The 2026 Sardinian
# administrative arrangement and shared capitals are listed in ISTAT-derived
# provincial-capital classifications; their coordinates remain GeoNames data.
additional_capitals = {"Carrara", "Cesena", "Iglesias", "Lanusei", "Olbia", "Sanluri",
                       "Tempio Pausania", "Tortolì", "Urbino", "Villacidro"}
cities = []
with zipfile.ZipFile(sys.argv[2]) as archive:
    for line in archive.read("IT.txt").decode("utf-8").splitlines():
        p = line.split("\t")
        if (p[7] not in {"PPLA2", "PPLA", "PPLC"} and
            not (p[7] == "PPLA3" and p[1] in additional_capitals)) or p[1] == "Via Monti Lessini":
            continue
        name = names.get(p[1], p[1])
        cities.append({"type": "Feature", "properties": {"name": name, "major": name in major,
            "kind": "capoluogo"}, "geometry": {"type": "Point", "coordinates": [float(p[5]), float(p[4])]}})
(dest / "capoluoghi.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": cities}, ensure_ascii=False, separators=(",", ":")))
assert len(cities) == 119, f"Unexpected capital count: {len(cities)}"
print(f"Italy outline, {len(neighbors)} neighboring countries, {len(cities)} capitals")
