import {test} from "node:test";
import assert from "node:assert/strict";
import {affectedServices} from "../src/lib/service-impact.ts";

function link(callerService, service, source, resolution="UNIQUE_LITERAL") {
  return {match:{resolution,call:{callerService,destination:{service,verb:"POST",path:"/charge"}},candidates:[{source}]}};
}

test("endpoint removal isolates a single provider and terminates cycles",()=>{
  const calls=[link("orders","payments","charge"),link("gateway","orders","place"),
    link("payments","gateway","loop"),link("other","payments","refund"),
    link("inventory","payments","charge","AMBIGUOUS")];
  const result=affectedServices(calls,"payments",{source:"charge",route:{verb:"POST",path:"/charge"}});
  assert.deepEqual([...result.keys()],["orders","gateway"]);
  assert.equal(result.get("gateway").length,2);
  assert.equal(affectedServices(calls,"payments").size,3);
});

test("routes on the same source line are distinct contracts",()=>{
  const get=link("lookup","payments","Payment.java:10");
  get.match.call.destination.verb="GET";
  const refund=link("returns","payments","Payment.java:10");
  refund.match.call.destination.path="/refund";
  const result=affectedServices([get,refund,link("orders","payments","Payment.java:10")],
    "payments",{source:"Payment.java:10",route:{verb:"POST",path:"/charge"}});
  assert.deepEqual([...result.keys()],["orders"]);
});
