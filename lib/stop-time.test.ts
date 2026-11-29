import test from "node:test";
import assert from "node:assert/strict";
import {delayedClockTime} from "./stop-time";

test("formats predicted stop time from schedule and delay across DST change",()=>{
  assert.equal(delayedClockTime("17:16:00",480),"17:24");
  assert.equal(delayedClockTime("23:57:00",600),"00:07 +1g");
});
