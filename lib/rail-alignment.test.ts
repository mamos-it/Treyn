import test from "node:test";
import assert from "node:assert/strict";
import { buildRailIndex, matchOrderedRoute, matchRail } from "./rail-alignment";

test("the selected eastbound train is snapped onto the route and faces east", () => {
  const match = matchOrderedRoute({ type: "LineString", coordinates: [[11, 44], [12, 44]] }, [11.5, 44.006]);
  assert.ok(match);
  assert.ok(Math.abs(match.point[1] - 44) < 1e-8);
  assert.ok(Math.abs(match.bearing - 90) < 1e-8);
});

test("OSM way order does not reverse a westbound train", () => {
  const grid = buildRailIndex([{ geometry: { type: "LineString", coordinates: [[11, 44], [12, 44]] } }]);
  const match = matchRail(grid, [11.5, 44.004], 270);
  assert.ok(match);
  assert.ok(Math.abs(match.bearing - 270) < 1e-8);
  assert.equal(matchRail(grid, [11.5, 44.1], 270), null);
});

test("branches remain separate and the nearest branch wins", () => {
  const grid = buildRailIndex([{ geometry: { type: "MultiLineString", coordinates: [
    [[11, 44], [12, 44]], [[11, 44.02], [12, 44.02]]
  ] } }]);
  const match = matchRail(grid, [11.5, 44.019], 90);
  assert.ok(match);
  assert.ok(Math.abs(match.point[1] - 44.02) < 1e-8);
});
