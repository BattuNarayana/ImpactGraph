import test from "node:test";
import assert from "node:assert/strict";
import { filterPriorities } from "../src/lib/risk-filter.ts";

test("risk filters intersect without moving or relabeling evidence",()=>{
  const rows=[{priority:"HIGH",severity:"MISMATCH",impactIndex:4},
    {priority:"MEDIUM",severity:"CONTRACT",impactIndex:0},
    {priority:"REVIEW_REQUIRED",severity:"CONTRACT",impactIndex:2}];
  assert.deepEqual(filterPriorities(rows,"","CONTRACT"),rows.slice(1));
  assert.equal(filterPriorities(rows,"REVIEW_REQUIRED","CONTRACT")[0],rows[2]);
  assert.deepEqual(filterPriorities(rows,"HIGH","IMPLEMENTATION"),[]);
  assert.deepEqual(filterPriorities(rows,"",""),rows);
  assert.deepEqual(filterPriorities([],"",""),[]);
});
