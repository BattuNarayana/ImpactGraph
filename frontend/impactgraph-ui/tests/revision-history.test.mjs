import test from "node:test";
import assert from "node:assert/strict";
import { appendHistory } from "../src/lib/revision-history.ts";

test("overlapping history pages and retries retain one entry per hash in order",()=>{
  const first=[{hash:"c"},{hash:"b"}];
  const next=[{hash:"b"},{hash:"a"}];
  const joined=appendHistory(first,next);
  assert.deepEqual(joined.map(c=>c.hash),["c","b","a"]);
  assert.deepEqual(appendHistory(joined,next),joined);
  assert.equal(first.length,2);
});
