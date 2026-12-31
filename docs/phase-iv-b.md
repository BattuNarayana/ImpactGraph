# Phase IV-B — Static regression test review

## Ranking policy

Rank only supported methods present in the target revision. Use a single strongest target association. In order, prefer High, Medium, changed components without a stronger priority, Review Required, then Low. Within each group prefer a direct observed type reference over an indirect path, then fewer edges, component ID, reference location and stable test ID. A repeated path or origin never adds weight. Use the existing risk ranking unchanged. A base-side priority is historical context for the same stable component only when it still exists and has a separate target association. Keep the revision and origin of the risk path distinct from the target test path.

Direct evidence identifies a class to investigate. Indirect evidence is weaker because it crosses other dependency edges. Spring context alone goes to manual review. Removed, excluded and unassociated tests never enter the execution shortlist. Unresolved links, ambiguous names and analysis limits are uncertainties, never evidence of safety. This is a review order, with no runtime coverage, failure probability or recommendation to skip remaining tests.

## Lifecycle

Compute on demand against the saved v3 comparison and exact Git objects. Reuse revision graph parsing and the bounded cache. No new table, migration or rewrite of existing reports. Missing history means the evidence is unavailable.

Open Change Intelligence, compare revisions or reopen a saved pair, then choose **Test Prioritization**. The tab calls GET /api/projects/{project}/changes/tests with full base and target hashes. The endpoint verifies the project source root, commits and saved analyzer-v3 row, and uses the existing comparison semaphore. The version 1 response contains revision hashes, discovery counts, ranked count, omitted rows, uncertainty notes and ordered rows. Each row has a declaration, revision, lifecycle, recommendation, association and optional winning signal. Impact and evidence indices address the existing report. A negative index identifies an unrated change with no risk finding. Historical payloads contain no test index. They are read through the existing v3 adapter and discovery runs against original Git objects. The tab reports unavailability with Retry on missing source, missing comparison or unsupported responses.

## Source contract

- Inspect tracked Java sources under src/test/java, including multi-module roots, in the existing read-only extraction. No checkout of either revision, build, annotation processing, test runner or imported project code execution. Existing Git limits are 6,000 files, 32 MiB total and 1 MiB per file. Parsing uses JavaParser with the existing Java 21 settings.
- Recognize org.junit.Test and org.junit.jupiter.api.Test via fully qualified annotation, explicit import or matching package wildcard. Require a top-level concrete class and nonprivate, nonstatic void method with body and no parameters. JUnit 4 requires public class and method. A filename alone is insufficient. @SpringBootTest alone does not define a test. Ignore and Disabled, special test templates, factories, repeated and parameterized methods, unknown Test annotations, incompatible signatures and duplicate identities are review exclusions.
- Identity is module plus qualified class plus method signature. Compare the comment-stripped method AST text, framework markers, exclusion state and declared MVC controller literals using SHA-256. Changes outside these inputs, including fixture setup and most class configuration, may not change the reported method status. Renames are independent additions and removals. Unknown lifecycle is used when discovery was clipped or the other revision has unparsed files and a counterpart cannot be established.
- Resolve explicit type references, direct method calls on declared fields and literal WebMvcTest value/controllers declarations in the Spring Boot 3 and 4 packages. Class declarations indicate controller scope, not that every method invokes the controller. Prefer module-scoped types and reject conflicting observed names. Record unresolved and ambiguous types separately, including possible external dependencies. Field calls are type evidence, without overload or runtime dispatch resolution. SpringBootTest in the same discovered service as a changed class supplies context only.
- Walk target consumer-to-provider edges using deterministic breadth-first traversal with a visited set. Skip test nodes, service-only routes and invalid or unsourced edges. Use the full internal Phase IV-A ranking, including findings beyond its separate public 500 cap. Join only traced component findings whose path is production evidence. Direct means the observed test type is itself a selected component. Indirect means at least one production edge connects that type to the signal.
- Phase IV-A's weights are unchanged. When a component is both changed and impacted, retain its real priority and give it at least the changed-component ordering position. The winning origin is representative, never a count multiplier. Consult the comparison to inspect additional origins.

## Limits and interpretation

Use the bounded index described below. Per method, retain up to 32 distinct link/issue entries plus a clipping notice. Search up to six production edges deep with a budget of 512 examined edges per method. The server returns the first 500 ordered rows and rejects serialized reports above 4,194,304 characters. UI search, filters and 15-row pages operate on retained rows only. Counts and diagnostics describe observed evidence. Missing, excluded and removed tests are not runnable suggestions.

Java symbol resolution is conservative but syntactic. It does not establish import classpath validity or actual execution. Dynamic, generated, nested, inherited, custom-engine, parameter-injected, disabled-by-configuration, helper-driven and non-Java cases can be missed or misinterpreted. Same-name wildcard shadowing, lambdas, anonymous classes, reflective calls and changed application wiring remain uncertain. Stable identifiers cannot establish unchanged behavior. The existing production comparison still parses test sources as before. No precision, recall, prediction or runtime coverage is inferred.

## Controlled checks

Run the backend Maven wrapper with package and the existing examples/commerce directory next to backend. The HTTP regression ranksOnlyTargetDeclarationsAcrossServiceChanges creates a disposable Git history from those sources and adds JUnit, Spring, wildcard ambiguity, a cyclic class graph and repeated references. It verifies a two-edge indirect path from Outer through Middle to Leaf, a directly referenced changed type, an unchanged client with a base mismatch, a service context, an unrelated test, new and removed methods and identical revisions. capsRanksAndReportsAmbiguousTests verifies no tests, 505 ordered JUnit 4 candidates, 500 retained, 5 explicitly omitted and deterministic replay. The ambiguity assertion is in the commerce test.

A separate Windows shop fixture compared 30aedd6b8319c7b89370c0e5acdb6002abeb567a to fea2efe2bc6335aa98ecda7f0bf41269500bca78. Six declarations per side gave seven distinct identities. Three target tests ranked.

- orders::orders.CheckoutTest#checkout() was first. Two charge calls on line 5 resolve to the PaymentClient field on line 4 in the target. The associated High priority comes from base origin 6. The OpenFeign edge at orders/Application.java:18 targets POST /api/charge. The provider changed to PUT at payments/Application.java:14. This is historical API evidence plus an independently observed target reference.
- payments::payments.PriceTest#newPrice() and #price() were added and modified, respectively. They reference Pricing at lines 4 and 5, target origin 5. UNRATED means the change has no separate winning component priority. The removed #oldPrice() was base-only. The empty, unresolved and factory methods were outside the ranked set.

## Public source check

Spring Petclinic microservices, 1d76b00d683e86b62867a6bf59530f8ab301244f to e8b747ab522721076cacb5cf688eb8a54ba8c5c9. The analyzer observed 17 base and 20 target declarations, with seven ranked. In customers-service, PetResourceTest#shouldCreatePetWithoutBodyId() at line 131 is added. The unchanged shouldGetAPetInJSonFormat() starts at line 47. Both have an explicit target WebMvcTest declaration for PetResource at line 34. The Medium component evidence is base origin 2, a JAVA_TYPE edge at PetResource.java:58 to PetRequest.java:27 whose record shape changed. This is class-level association, with no assertion that every test exercises the affected behavior.

## Original checkpoint performance and verification

Single-machine Windows measurements. Each in-memory row uses 200 warmups and 1,000 timed calls with System.nanoTime. Risk alone calls RiskAssessment.assess. Selection includes risk, indexing production adjacency and ranking on already parsed graphs. Both exclude JSON, HTTP, database and Git. The final column is a separate comparison measurement including extraction and graph construction, from the analyzer elapsedMs field.

| Source | Risk median / p95 (ms) | Selection median / p95 (ms) | Comparison (ms) |
| --- | ---: | ---: | ---: |
| Petclinic | 1.573 / 2.396 | 3.037 / 4.551 | 5408 |
| Controlled shop | 0.886 / 1.444 | 1.048 / 1.479 | 1978 |

These samples include concurrent validation load and do not predict throughput. No imported tests or build tools were run.

Separate local HTTP timings were 5,860 ms for the Petclinic comparison and 3,602 ms for its test endpoint. Shop took 2,002 ms and 1,303 ms respectively. The HTTP timings include Git object checks and any graph cache misses, so they should not be compared directly with the in-memory selection times.

The isolated Windows validation used 21 passing backend tests and 11 passing frontend tests, TypeScript, ESLint and a production build. PostgreSQL replay covered five historical v3 and five newly typed reports, plus the shop. Ordered selections matched after restart and stored comparison checksums stayed unchanged. Edge opened the shop report, inspected checkout, filtered base-only and direct rows and switched between Risk review and Test Prioritization. At 1536, 768 and 390 pixels the document widths matched the available widths. The browser used a local bridge and alternate ports. The normal database was not used.

## Defensive stabilization from 541c387

### Conservative annotation resolution

The previous wildcard matcher could promote a locally declared Test. TestIndex now consults the revision's type index, including other files in the same package and duplicate qualified names. A repository type at the exact framework identity disqualifies it. Otherwise accept fully qualified references. Reject short names shadowed by any observed type in the compilation unit, including nested declarations, a same-package type or a single static import. Require a unique matching explicit import or, for wildcard-only resolution, one matching package wildcard with no competing wildcard, static wildcard, superclass or implemented interface. This trades recall for safer selection. It does not load external dependencies, expand inherited test suites or prove runtime availability.

The same rules apply to JUnit 4 Test and Ignore, Jupiter Test and Disabled, SpringBootTest and both WebMvcTest namespaces. Unverified Test and ambiguous exclusion markers prevent selection. Unverified Spring annotations cannot supply context or controller links. Class-level MVC evidence identifies a controller without proving invocation. Mock, Spy, MockBean, SpyBean, MockitoBean and MockitoSpyBean field annotations add a possible mock/spy note by short name. The note describes syntax only.

### Provenance before ranking

The previous direct and service signals trusted change records even when no matching indexed origin existed. Saved JSON now requires integral one-based origin positions before mapping to records. TestReview.validate checks the revision pair and rejects changes on identical revisions. Every record must have an allowed analyzer category, consistent position, required metadata, owning service and valid revision-side components. Source locations use the IV-A EvidenceContract. Nondependency paths must match the component file. The analyzer's synthetic service root ending in src/main:0 is allowed only when it matches the recorded service source. Dependencies can originate in separate configuration files. Syntax checks cannot prove that a specific line exists or an invocation will execute.

Component additions and removals use only the present side. Member changes on surviving components use both sides. Dependency changes can use one side when their consumer was added or removed. Renames and endpoint transitions can establish pairs for subsequent member changes. A malformed report returns HTTP 422 before selection. Unavailable Git objects return HTTP 400 and allow Retry. No comparison payload rewrite or new persistence. The test panel defers initial dispatch by one event-loop turn so a discarded React mount can cancel before occupying the comparison slot.

### Compact index and interpretation of counts

The former 4,000-identity cutoff hid the only relevant declaration in a 12,000-method case. The new single-pass index retains compact metadata for up to 16,384 identities per revision within an estimated eight-million-unit text budget. It charges ID and source lengths plus 256 per declaration, link text plus 64 per link, issue text plus 32 per issue. This heuristic bounds retention, not peak memory. It does not retain ASTs in the graph cache. Continue checking retained identities for conflicts after saturation and keep digests of omitted IDs to detect repeats. The existing 6,000-file, 32 MiB revision and 1 MiB single-file bounds still apply. The 90-second parsing deadline is checked between files. A single expensive AST can exceed it. Missing files, association clipping or discovery omissions prevent global completeness claims.

Version 1 adds observedBase and observedTarget (all candidate declarations including repeats), candidates (supported unique target rows), excludedCount (excluded target rows) and unknownCount (unknown lifecycle). baseCount and targetCount are indexed identities. Legacy eligible is the union row count including gaps. ranked counts direct and indirect recommendations before slicing. discoveryOmitted counts skipped declarations across revisions, omitted counts ordered rows beyond 500. Unknown lifecycle can overlap other counts. Traversal, conflict and clipping warnings remain visible. Filtering and search cover retained rows only. The ranking comparator is unchanged, including the reference component tie-break before test identity. Severity remains 4/2/1/0 for mismatch/contract/structural/implementation with +1 each for direct and endpoint exposure.

### Large workload verification on Windows

Synthetic Java source had 12,000 Jupiter declarations. Only t11999 referenced the changed A. The old analyzer indexed 4,000 and ranked zero. The correction indexed 12,000 and ranked t11999 first. Discovery omitted zero and the response omitted 11,500 after ordering. Boundary checks cover 499, 500, 501, 3,999, 4,000, 4,001 and 12,000.

Same 512 MiB JVM heap limit, one initial run then three measured runs, medians below. The pre-fix discovery figure includes link construction because separate instrumentation did not exist. Zero in that raw link column means unavailable. Corrected discovery excludes the timed association block. Selection includes validation, risk projection, adjacency, traversal, sorting and slicing. No Git, database, HTTP or serialization in these samples.

| Metric | Original | Corrected |
| --- | ---: | ---: |
| JavaParser (ms) | 816.07 | 1055.01 |
| Discovery (ms) | 1409.66 including links | 7133.61 |
| Association construction (ms) | unavailable separately | 126.50 |
| In-memory selection (ms) | 4.44 | 11.16 |
| Heap delta after selection (MiB) | 86.63 | 144.06 |
| Heap delta after releasing AST and requesting GC (MiB) | 1.68 | 5.02 |

Heap deltas are snapshots and not peak RSS. A separate isolated Windows HTTP run recorded 9530.90 ms for comparison including Git extraction, parsing and persistence and 256.36 ms for the subsequent tests request with cached graphs, database read and JSON transport. These timings vary with system load. No imported tests were compiled or run.
