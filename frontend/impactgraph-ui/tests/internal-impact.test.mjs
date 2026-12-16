import {test} from "node:test";
import assert from "node:assert/strict";
import {affectedServices,coverage,internalPaths} from "../src/lib/service-impact.ts";

test("trace one reachable method, exclude other contracts, partial routes and unrelated clients",()=>{
  const route={service:"pay",verb:"POST",path:"/pay"};
  const h={route,method:"Api.charge",source:"Api.java:3"};
  const edge=(caller,callee)=>({caller,callee,service:"pay",source:"Billing.java:4"});
  const report={handlers:[h,{...h,method:"Api.other"}],invocations:[
    edge("Api.charge","Billing.pay"),edge("Billing.pay","Rate.get"),edge("Rate.get","Billing.pay"),
    edge("Api.other","Billing.other")]};
  const paths=internalPaths(report,"pay","Rate");
  assert.deepEqual([...paths.keys()],[h]);
  assert.equal(paths.get(h).length,2);
  assert.equal(internalPaths(report,"pay","Other").size,0);
  const client=(callerService,resolution)=>({match:{resolution,call:{callerService,destination:route},candidates:[h]}});
  const calls=[client("orders","UNIQUE_LITERAL"),client("proxy","SERVICE_ONLY"),
    client("unknown","UNRESOLVED"),client("dup","AMBIGUOUS")];
  assert.deepEqual(coverage(calls),{detected:4,resolved:1,partial:1,ambiguous:1,unresolved:1});
  assert.deepEqual([...affectedServices(calls,"pay",[...paths.keys()]).keys()],["orders"]);
  assert.equal(affectedServices(calls,"pay").size,2);
});
