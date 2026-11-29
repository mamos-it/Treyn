import test from "node:test";
import assert from "node:assert/strict";
import {journeyProgress} from "./journey-progress";

const stops=[{name:"Firenze",shapeDistanceMeters:0},{name:"Faenza",shapeDistanceMeters:50000},{name:"Ravenna",shapeDistanceMeters:80000}];
const now=Date.parse("2026-10-25T12:00:00Z");
const recent="2026-10-25T11:55:00Z";
test("identifies the current section and proximity to a stop",()=>{
  assert.deepEqual(journeyProgress(stops,.5,80,recent,"running","low",now),
    {kind:"between",from:0,to:1,fraction:.5,segmentFraction:.8});
  assert.deepEqual(journeyProgress(stops,.625,80,recent,"running","low",now),{kind:"at",index:1,fraction:.625});
  assert.equal(journeyProgress([{...stops[0],shapeDistanceMeters:null},...stops.slice(1)],.5,80,recent,"running","low",now).kind,"between");
});
test("does not infer progress from stale, off-route, or canceled positions",()=>{
  assert.equal(journeyProgress(stops,.5,80,"2026-10-25T11:30:00Z","running","low",now).kind,"unknown");
  assert.equal(journeyProgress(stops,.5,1500,recent,"running","low",now).kind,"unknown");
  assert.equal(journeyProgress(stops,.5,80,recent,"canceled","low",now).kind,"unknown");
});
