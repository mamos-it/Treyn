import {Pool} from "pg";
import {writeFile} from "node:fs/promises";

async function main(){
const pool=new Pool({connectionString:process.env.DATABASE_URL??"postgres://rail:rail@localhost:5432/rail"});
try{
  const {rows}=await pool.query(`SELECT ST_AsGeoJSON(
    ST_LineMerge(ST_UnaryUnion(ST_Collect(ST_SnapToGrid(geom,0.005)))))::json AS geometry
    FROM osm_rail_segments WHERE railway IN ('rail','narrow_gauge') AND service IS NULL`);
  if(!rows[0]?.geometry)throw Error("Importare prima la rete OSM");
  const data={type:"FeatureCollection",features:[{type:"Feature",properties:{source:"OpenStreetMap",detail:"generalized"},geometry:rows[0].geometry}]};
  await writeFile("public/data/rail-overview.geojson",JSON.stringify(data));
  console.log(`Esportata rete OSM generalizzata: ${data.features[0].geometry.coordinates.length} segmenti`);
}finally{await pool.end()}
}
main().catch(error=>{console.error(error);process.exitCode=1});
