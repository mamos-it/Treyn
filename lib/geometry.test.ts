import { test } from "node:test";
import { strict as assert } from "node:assert";
import { splitLongGaps } from "./geometry";

test("does not draw a railway across a long gap in a source shape",()=>{
  const line={type:"LineString" as const,coordinates:[[11,44],[11.01,44.01],[13,45],[13.01,45.01]]};
  const result=splitLongGaps(line);
  assert.equal(result.type,"MultiLineString");
  if(result.type==="MultiLineString") assert.equal(result.coordinates.length,2);
});

test("keeps a real route continuous when intermediate GTFS points are present",()=>{
  const line={type:"LineString" as const,coordinates:[[11.43,44.47],[11.50,44.44],[11.57,44.41],[11.65,44.38]]};
  const result=splitLongGaps(line);
  assert.equal(result.type,"LineString");
  if(result.type==="LineString")assert.equal(result.coordinates.length,4);
});
