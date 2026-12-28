# Phase IV-A — Explainable review priorities

Open Change Intelligence, compare two commits or reopen a saved comparison, then choose **Risk review**. Filter by priority and severity. The initially displayed path supports the ranking. The origin selector can inspect other paths for the same component without changing the ranked reason. The coverage link opens the original diagnostics, including unsupported files, ambiguity and unbound references.

## Evidence and persistence

POST /api/projects/{project}/changes/compare still returns Phase III's result and X-Comparison header. The additive risk object has version 1, total (distinct ranked components before the cap), limitedCoverage, newReferences and findings. Each finding identifies the zero-based impactIndex and evidenceIndex in that response, plus the original one-based origin and full revision. Follow these references to inspect the actual component, service, typed edges, direction, source lines, distance and change. Indices are local to one report. Use project, comparison hashes, component ID, origin and evidence revision for identification within the same analysis.

The projection uses v3 results in memory or from the original stored JSON. The table, schema, analyzer version and saved payload are unchanged. No second Git scan or graph traversal is performed. Older pre-v3 pairs retain Phase III's existing recomputation behavior. Only the response gets priorities. A frontend connected to an older backend explicitly reports missing priorities.

## Rubric v1

These are ordinal review points. They have no probabilistic meaning, learned weights or calibration. Each evidence path is evaluated independently.

| Severity | Points | Evidence and rationale |
| --- | ---: | --- |
| MISMATCH | 4 | The analyzer identified a direct static contract mismatch for this consumer, with a sourced endpoint path. This explicitly observed incompatibility outranks inferred exposure. |
| CONTRACT | 2 | ENDPOINT_*, HTTP_* or *_CONTRACT change. A boundary changed, but other consumers may remain compatible. |
| STRUCTURAL | 1 | Remaining categories, including signature hints, types, relationships, declarations and annotations. These warrant inspection without assuming a contract break. |
| IMPLEMENTATION | 0 | *_IMPLEMENTATION only. An internal body or initializer change alone gives no evidence of a broken interface. |

Exposure adds one point for a direct path (distance one), and one if a HANDLER or API endpoint occurs on the path. Indirect paths and paths without endpoints add zero for those factors. This favors proximity and observable API exposure. Neither hop counts nor additional endpoints, cycles, origins, repeated references or graph degree multiply points.

- HIGH requires MISMATCH. Unrelated ambiguity does not downgrade a documented mismatch.
- REVIEW_REQUIRED for service-only, missing-source, empty or inconsistent-length paths, independently of the sum.
- MEDIUM for remaining paths with at least two points.
- Below two, REVIEW_REQUIRED when coverage is limited, otherwise LOW. LOW is relative, never a safety claim.

Quality is independent of point totals. LIMITED_PATH flags weak path evidence. COVERAGE_GAPS flags a traced path in a report with warnings, newly unbound references, zero parsed Java files or partial, ambiguous or unresolved communications in either graph. TRACED means neither flag applied. Existing unbound types may be external libraries. They remain visible under Coverage. Even formatting notes may trigger the conservative warning rule. Gaps apply report-wide because the analyzer cannot always localize them. No affected paths yields no ranking, including identical revisions.

Choose one strongest path per component by HIGH, MEDIUM, REVIEW_REQUIRED, LOW, then descending points and severity in table order. Exact path ties retain Phase III evidence order. Final component ties use ascending component ID. This review order puts uncertain weak cases ahead of traced low ones without awarding extra points for uncertainty. All other paths remain inspectable. The list contains up to 500 ranked findings with explicit truncation and local filters. Work scales with existing evidence and edge counts plus sorting distinct components. Phase III limits evidence to 12,000 paths of at most 64 edges each and bounds stored report size. The additional response uses references instead of copying paths.

Static paths may overstate or miss runtime effects, particularly with overloads, dynamic configuration, incomplete parsing and service-only routes. No runtime traffic, tests, business criticality, developer history or ML signals enter this rubric.

## Windows verification

Single HTTP measurements on an isolated PostgreSQL instance, including analysis and transport. These are examples, not throughput or accuracy estimates.

| Base / target | Changes | Distinct dependents | Priorities | ms |
| --- | ---: | ---: | --- | ---: |
| Petclinic 1d76b00d6 / e8b747ab5 | 9 | 8 | 7 Medium, 1 Review required | 4094 |
| Commerce c7791ce6e / a98e836e4 | 1 | 8 | 8 Review required | 2070 |
| Commerce c79c546a7 / 3f8933849 | 9 | 11 | 1 High, 10 Medium | 1930 |
| Commerce c79c546a7 / 3d217f5f3 | 6 | 6 | 1 High, 5 Medium | 1346 |
| Commerce 142269a38 / itself | 0 | 0 | None | 1185 |

Petclinic's customers-service PUT /owners/*/pets/{petId} ranked first. The METHOD_SIGNATURE change led directly to a HANDLER edge at PetResource.java:69 (1 structural + 1 direct + 1 endpoint). The POST handler at line 55 had a two-edge record shape path through the type reference on line 58 (1 structural + 1 endpoint). Both were Medium with coverage gaps.

In commerce the HTTP verb change and the withdrawn route each put orders.PaymentClient first. The original OpenFeign reference in orders/Application.java:18 still requests POST /api/charge. Its direct mismatch earned 4 + 2 despite unrelated ambiguity. The upstream POST /orders handler was three edges away and received 2 + 1 for inferred exposure. The pricing-only comparison had no mismatch and limited coverage, so no component received a false assurance of safety.

### Regression procedure

- Run the Maven wrapper with package in backend. The 12 tests include the commerce HTTP regression (shared routes, two consumers, ambiguity, cycles, mismatch and revision evidence) and ranksInternalChangesWithStableTiesAndNoDoubleCounting (internal changes, tied order, two origins, indirect reachability, unparsed source, identical commits and v3 replay). The fixture repositories are source-only.
- In frontend/impactgraph-ui run npm test (9 tests), tsc --noEmit --incremental false, npm run lint and npm run build. On Windows use a separate checkout-local build directory if the active development cache is locked.
- To reproduce the controlled examples, follow docs/phase-iii.md for the isolated commerce history. Select the corresponding revisions by subject if local hashes differ. Check both the ranked path and Coverage.

The isolated Windows run started a freshly packaged backend and Next.js on alternate ports with a loopback CORS bridge forwarding real API responses. PostgreSQL and Spring Boot were restarted. All five rankings replayed identically and stored payload checksums stayed unchanged. Edge reopened the saved commerce comparison, selected High and Mismatch, displayed base origin 5 and its source, and opened coverage. Document widths at 1536, 768 and 390 pixels were 1529, 761 and 383 pixels. The test processes were stopped. The normal database was not used.

### Changed interfaces and files

- RiskAssessment.java and ChangeController.java implement the derived response. BackendApplicationTests.java exercises it through HTTP.
- changes.tsx and changes.css reuse the existing impact path graph. risk-filter.ts and risk-filter.test.mjs handle intersecting filters while preserving ranking order.
- No new endpoint, database migration, runtime dependency or configuration is required.
