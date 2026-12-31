import test from "node:test";
import assert from "node:assert/strict";
import {testPage} from "../src/lib/test-review.ts";
const rows=Array.from({length:17},(_,i)=>({test:{id:"T"+i,links:[]},status:i?"ADDED":"REMOVED",
  association:i?"DIRECT":"BASE_ONLY",match:i?{signal:{component:"PaymentClient",risk:"HIGH"}}:null}));
test("test review filters intersect before paging and preserve evidence",()=>{
  const page=testPage(rows,"payment","DIRECT","HIGH","ADDED",1);
  assert.equal(page.total,16);
  assert.deepEqual(page.items,[rows[16]]);
  assert.equal(testPage(rows,"","BASE_ONLY","HIGH","",0).total,0);
});
test("base gaps remain searchable without an associated finding",()=>{
  assert.deepEqual(testPage(rows,"t0","","","REMOVED",0).items,[rows[0]]);
});
