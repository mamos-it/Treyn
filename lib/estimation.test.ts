import test from "node:test";
import assert from "node:assert/strict";
import { estimateShapeFraction,previousSegmentAverage,projectFromPreviousSegment,parseAssignedPlatform,normalizeFeedKeys } from "../collector/realtime";
import { validBbox } from "./db";

const stop=(sequence:number,distance:number,time:number)=>({
  id:String(sequence),name:`Stop ${sequence}`,platform:null,platformKind:null,sequence,shapeDistanceMeters:distance,
  scheduledArrival:"",scheduledDeparture:"",arrivalTime:String(time),departureTime:String(time),
  arrivalDelaySeconds:0,departureDelaySeconds:0,canceled:false
});

test("interpolates only between known stop times, including across midnight",()=>{
  const stops=[stop(1,0,1792885800),stop(2,10000,1792886400),stop(3,20000,1792887000)];
  assert.deepEqual(estimateShapeFraction(stops,1792886700),{fraction:0.75,segmentMeters:10000});
  assert.equal(estimateShapeFraction(stops,1792885700),null);
  assert.equal(estimateShapeFraction(stops,1792887100),null);
});

test("estimates previous segment average without claiming instantaneous speed",()=>{
  const stops=[stop(1,0,1000),stop(2,10000,1600),stop(3,20000,2200)];
  assert.equal(previousSegmentAverage(stops,2,1700),60);
  assert.equal(previousSegmentAverage(stops,1,1700),null);
});

test("bounds a short projection from the last observed stop",()=>{
  const stops=[stop(1,0,1000),stop(2,10000,1600),stop(3,20000,0)];
  assert.deepEqual(projectFromPreviousSegment(stops,1660,60),{fraction:0.55,segmentMeters:10000});
  assert.equal(projectFromPreviousSegment(stops,1800,60),null);
  assert.equal(projectFromPreviousSegment(stops,1660,null),null);
});

test("rejects impossible speeds and invalid map bounds",()=>{
  assert.equal(previousSegmentAverage([stop(1,0,1000),stop(2,20000,1060)],2,1100),null);
  assert.equal(validBbox("13,48,6,35"),null);
  assert.deepEqual(validBbox("6,35,19,48"),[6,35,19,48]);
});

test("accepts both GTFS Realtime JSON naming conventions",()=>{
  const raw={entity:[{trip_update:{trip:{trip_id:"rail-1"},stop_time_update:[{stop_sequence:2}]}}]};
  assert.deepEqual(normalizeFeedKeys(raw),{entity:[{tripUpdate:{trip:{tripId:"rail-1"},stopTimeUpdate:[{stopSequence:2}]}}]});
});

test("reads assigned platform identifiers from both railway feeds",()=>{
  assert.equal(parseAssignedPlatform("BC_:p:7"),"7");
  assert.equal(parseAssignedPlatform("05043:platform:3130"),"10");
  assert.equal(parseAssignedPlatform("05043:platform:00"),null);
});
