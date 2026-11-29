import {test} from "node:test";
import {strict as assert} from "node:assert";
import {plannedPreviousSegmentAverage} from "./speed";

test("uses the completed timetable segment, including clocks after midnight",()=>{
  const stops=[
    {shapeDistanceMeters:0,scheduledDeparture:"23:50:00"},
    {shapeDistanceMeters:10000,scheduledArrival:"24:00:00",scheduledDeparture:"24:02:00"},
    {shapeDistanceMeters:22000,scheduledArrival:"24:12:00"},
  ];
  assert.equal(plannedPreviousSegmentAverage(stops,0.7),60);
  assert.equal(plannedPreviousSegmentAverage(stops,0.1),null);
  assert.equal(plannedPreviousSegmentAverage(stops,null),null);
});
