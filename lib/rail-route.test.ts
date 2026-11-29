import test from "node:test";
import assert from "node:assert/strict";
import { isCoarseShape, routeThroughStops } from "./rail-route";

test("routes follow the rail network instead of a straight line", () => {
  // Milano Centrale -> Bologna Centrale: ~215 km by rail, ~200 km as the crow flies.
  const r = routeThroughStops([[9.204, 45.4864], [11.3426, 44.5058]]);
  assert.equal(r.matched, 1);
  assert.ok(r.coordinates.length > 20, "the line has the curves of the real track");
  assert.ok(r.stopMeters[1] > 205_000 && r.stopMeters[1] < 250_000, `length ${r.stopMeters[1]}`);
});

test("stop-to-stop straight shapes are detected as coarse", () => {
  assert.equal(isCoarseShape([[9.2, 45.48], [11.34, 44.5], [11.25, 43.77]]), true);
  const dense = Array.from({ length: 200 }, (_, i) => [9.2 + i * 0.01, 45.48 - i * 0.005]);
  assert.equal(isCoarseShape(dense), false);
});
