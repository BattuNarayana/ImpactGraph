# Phase II-B engineering record

Baseline 1992d71. Backend and commerce fixture ddf7322. The remaining changes are in the explorer, service-impact library, frontend tests and this record.

## Use the result

Start the application as described in README.md. Open Repositories, choose spring-petclinic-microservices, then Dependency explorer → Discover services. Choose visits-service and GET /pets/visits. The incoming WebClient reference is based on the initial hostname in VisitsServiceClient, which can be changed by its setter. The query supplies a dynamic pet ID. Neither a populated query nor a live service instance has been verified.

In an isolated test workspace scan examples/commerce as a local project. Choose payments and select payments.Pricing under Trace an internal change. PaymentController.charge calls Billing.charge, which calls Pricing.total. POST /api/charge is the affected handler. The orders Feign client references it, and the Gateway routes POST /public/orders to POST /orders. The reverse orders callback tests cycle handling. The similarly named Inventory contract stays independent.

![Controlled commerce source and potential consumer path](phase-iib-demo.png)

## Reading results

- The scanner reads source only. A unique literal or simple variable-template match is a resolved static contract. Service-only means a unique configured provider with insufficient evidence for a handler. Ambiguous and unresolved references cannot propagate. Counts describe detected records, including separate route declarations and Java calls to the same service. They are not confidence scores.
- Service mode includes routing evidence. Contract mode requires a matching handler on the first hop. Removing a route or changing its verb or path makes requests requiring the withdrawn contract incompatible if there is no alias or fallback. This is a scenario, not a prediction of an outage.
- Internal mode walks incoming method references in one service to handlers and then uses the same consumer traversal. Internal steps and service boundaries are counted separately. Source paths and lines distinguish method calls, controller contracts and communication. Breadth-first discovery retains a representative shortest service path and excludes cycles. Longer paths show potential reachability. They do not prove that an incoming handler actually executes a downstream call.
- Service reports are computed from current files. Only the existing class graph and project records are persisted. No schema, credential or launcher changes.

## Reviewed Petclinic sample

The Windows import HEAD was 13ada3ceb08d51569ce8a0fbb20f34ca64a6ef8c. Manually reviewed the following seven declarations under src/main. Each row is a separate positive service destination. Only the last three are labeled positive handler matches.

| Source | Evidence | Result |
| --- | --- | --- |
| Gateway application.yml 24 | /api/vet/** → vets-service | service only |
| Gateway application.yml 30 | /api/visit/** → visits-service | service only |
| Gateway application.yml 36 | /api/customer/** → customers-service | service only |
| Gateway application.yml 42 | /api/genai/** → genai-service | service only |
| CustomersServiceClient.java 36 | customers-service GET /owners/{ownerId} | template |
| VisitsServiceClient.java 43 | visits-service GET /pets/visits | literal path, overridable host |
| VectorStoreController.java 67 | vets-service GET /vets | literal path |

All four routes strip two segments, leaving /**. No specific endpoint was assigned to them. Phase II reported five unresolved records and missed the builder calls. Phase II-B detected seven records, three resolved, four partial, zero ambiguous and zero unresolved. Service target precision and recall were both 7/7 on these reviewed declarations. Handler precision and recall were both 3/3 on the three known contracts, with zero handler claims on the four wildcard controls. These small, selected cases do not establish repository-wide recall or runtime behavior.

## Windows verification

- Initial normal checks on localhost ports 3000 and 8080 returned HTTP 200, PostgreSQL was running, six saved projects and project 6 with 55 classes and 48 edges were available. No duplicate import. The first live architecture request timed out at 35 seconds under concurrent work. A successful retry took 9,730 ms and returned 15 handlers, seven communications and 33 internal references. No latency guarantee.
- Headless Edge at http://localhost:3000 with the normal backend, no interception, opened the existing project and overview, explored Owner, obtained six direct and one indirect dependents, opened the service map, checked coverage and inspected the Visits reference and override caveat.
- backend/mvnw.cmd -ntp test with the project-local Maven repository passed seven tests on H2. The initial run saw the new fifth fixture record before its expected count was updated. The final run includes configuration properties, named-tail rewrite, StripPrefix, configured injected client, template, dynamic URL, static client and real HTTP cases.
- From frontend/impactgraph-ui, npm.cmd test passed seven tests and npm.cmd run lint passed. npm.cmd run build initially failed to unlink .next/server/route-cache on Windows. The production build passed in a clean directory under .next containing the same source and assets, using the existing frontend directory as Turbopack root. Existing cache was not manually removed.
- Separate temporary PostgreSQL cluster with a memory-only credential and Spring HTTP. The imported source was analyzed from disk only. Petclinic took 1,239 ms for architecture and retained 55 classes and 48 edges after cluster restart. Commerce took 122 ms for architecture with 13 classes, three class edges, eight handlers, three matched contracts, one ambiguous and one unresolved. Single observations. Browser requests from the dev UI were forwarded to this isolated backend for the commerce screenshot. Positive Pricing and charge, negative Application and adjust, indirect Gateway, cycle and unrelated Inventory checks passed. The test cluster and API were stopped.

## Scope and next steps

Gateway supports indexed YAML and properties shortcut predicates, literal discovery destinations, StripPrefix and bounded prefix or named-tail RewritePath. Arbitrary regex is never executed. Long-form filters, profiles, layered overrides and runtime discovery can affect results. WebClient resolution uses explicit strings, field defaults, local constants, simple property references, inline builders and bounded bean selection. It is not full Spring injection resolution or a Java dataflow engine. URI template comparison handles simple variable names only. Multiple beans, aliases, runtime reassignment and arbitrary builders require manual review. Unknown calls can be missed. Method traversal handles simple same-class and unambiguous field receiver calls by name and arity. Overloads, polymorphism, external libraries, wildcard imports, callbacks and generated code can hide paths.

The ChangeTarget type in service-impact.ts separates internal, contract and service selections for a future comparison adapter. A later Git reader should supply immutable revision, file and symbol identities plus before/after route signatures. Compare withdrawn and added contracts separately from method-body edits, retaining source evidence on both sides. No Git comparison or AI inference is implemented.

## Files

- backend/src/main/java/com/impactgraph/backend/scanner/ArchitectureScanner.java and ServiceContracts.java
- backend/src/test/java/com/ImpactGraph/backend/BackendApplicationTests.java
- examples/commerce/gateway/src/main/resources/application.yml and examples/commerce/payments/src/main/java/payments/Application.java
- frontend/impactgraph-ui/src/app/architecture.tsx, src/lib/service-impact.ts and tests/internal-impact.test.mjs
- docs/phase-iib.md and docs/phase-iib-demo.png
