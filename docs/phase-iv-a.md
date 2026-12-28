# Phase IV-A — Explainable review priorities

Open Change Intelligence, compare two commits or reopen a saved comparison, then choose **Risk review**. Filter by priority and severity. The initially displayed path supports the ranking. The origin selector can inspect other paths for the same component without changing the ranked reason. The coverage link opens the original diagnostics, including unsupported files, ambiguity and unbound references.

## Evidence and persistence

POST /api/projects/{project}/changes/compare retains the Phase III result and X-Comparison header. The risk projection is version 2. Its zero-based impactIndex and evidenceIndex locate the winning path in the enclosing report. Origin is one-based. Preserve the revision, project and hash pair when following evidence. An index has no meaning outside that report.

GET /api/projects/{project}/changes/risk requires base and target hashes for a saved analyzer-v3 comparison. Optional priority and severity query parameters intersect on the winning path only. The response is the risk summary alone. Both endpoints select a winner per component, count all observed winners, then return the top 500 matching winners in the same order as the complete ranking. The filter cannot recover candidates missing upstream. total, priorityCounts and severityCounts cover all eligible components. matching, retained, omitted and truncated describe the current selection before UI pagination. The UI filters locally when all rows fit and requests the saved projection when a filter could reach omitted rows. Legacy v1 servers explicitly show retained scope.

New v3 JSON carries evidenceVersion 1 and V1_STATIC_MISMATCH or V1_REACHABILITY reasons. The version marker is stored independently of the risk response. Only wholly untyped historical v3 reports without that marker use exact legacy assessment text on read. Explicit null or unknown reasons are unsupported. A mismatch also requires the base endpoint change, a direct edge and the same consumer, relationship and detail recorded as unresolved in the target. The response is recomputed without writing priorities, rewriting old payloads, migrating the database or rescanning Git. Older comparisons retain existing Phase III behavior.

## Defensive evidence contract

EvidenceContract is shared by ChangeAnalysis and RiskAssessment. Each edge names a nonblank consumer and provider. The supported shapes follow RevisionGraph.

| Relationship | Consumer | Provider |
| --- | --- | --- |
| JAVA_TYPE, CALL | Java component | Java component |
| HANDLER | REST endpoint | Java component |
| OpenFeign, RestTemplate, WebClient | Java component | REST endpoint |
| Gateway | Service | REST endpoint |
| SERVICE_ROUTE | Component or service | Service only |

A sourced location has a .java, .yml, .yaml or .properties path and a colon followed by a positive decimal line within the Java int range. Directory separators, spaces and Windows drive prefixes are supported. Missing or blank sources and filename-only locations (including a Gateway URI whose configuration line could not be located) are incomplete. Explicit zero, including the scanner's unknown-position sentinel, negative, overflow and malformed lines are invalid. Syntax checks do not prove that a file or line exists.

HIGH requires a direct, sourced OpenFeign, RestTemplate, WebClient or Gateway edge in the base graph. Generation checks withdrawal, absence from the target, parser errors and duplicate identities. The supported change must be ENDPOINT_REMOVED, ENDPOINT_PATH, HTTP_METHOD or HTTP_METHOD_AND_PATH, consistent with the before/after endpoint identities. The exact caller, communication kind and request detail must appear as unresolved in the target. Replay checks this evidence against the report without reopening Git. A mismatched reason or unsupported relationship is rejected. A valid service-only route can never establish a static contract mismatch.

The validator rejects self-loops and revisits within one path, while accepting simple paths through a cyclic graph. It checks origin position, revision, change side, nonnegative degrees, direction, distance, classification, the 64-edge limit and final consumer identity. Invalid alternatives remain at their original offsets in the report. The additive risk v2 excludedEvidence map lists rejected zero-based path indices by original impact index. Both inspectors omit these options and keep original indices for valid paths. invalidPaths counts rejected paths or an empty evidence group. A comparison with no eligible evidence receives no ranking.

invalidReferences counts null records, missing identities, malformed source locations and statuses outside NEW, PRE_EXISTING and NO_LONGER_OBSERVED. These records cannot corroborate mismatches and are omitted from the displayed reference list. They trigger the conservative review rule for otherwise Low findings. Invalid report envelopes and unreadable stored JSON return HTTP 422 without exposing parser details or rewriting the payload. This is structural validation of analyzer output, not independent verification of historical source code.

## Rubric v1 weights, response v2

These are ordinal review points. They have no probabilistic meaning, learned weights or calibration. Each evidence path is evaluated independently.

| Severity | Points | Evidence and rationale |
| --- | ---: | --- |
| MISMATCH | 4 | The analyzer identified a direct static contract mismatch for this consumer, with a sourced endpoint path. This explicitly observed incompatibility outranks inferred exposure. |
| CONTRACT | 2 | ENDPOINT_*, HTTP_* or *_CONTRACT change. A boundary changed, but other consumers may remain compatible. |
| STRUCTURAL | 1 | Remaining categories, including signature hints, types, relationships, declarations and annotations. These warrant inspection without assuming a contract break. |
| IMPLEMENTATION | 0 | *_IMPLEMENTATION only. An internal body or initializer change alone gives no evidence of a broken interface. |

Exposure adds one point for a direct path (distance one), and one if a HANDLER or API endpoint occurs on the path. Indirect paths and paths without endpoints add zero for those factors. This favors proximity and observable API exposure. Neither hop counts nor additional endpoints, cycles, origins, repeated references or graph degree multiply points.

- HIGH requires MISMATCH. Unrelated ambiguity does not downgrade a documented mismatch.
- REVIEW_REQUIRED for service-only or missing-source paths, independently of the sum.
- MEDIUM for remaining paths with at least two points.
- Below two, REVIEW_REQUIRED when the conservative warning rule applies, otherwise LOW. LOW is relative, never a safety claim.

Quality describes only the winning path. LIMITED_PATH includes service routes and missing sources. TRACED indicates a sourced path, never proof of safety. Reject unsupported reasons, unknown revisions, invalid origin links, empty paths, inconsistent distances or classifications and broken chains. Incoming edges run from consumer to provider, so the first target must be the revision-specific changed component, each next target the prior consumer, and the final consumer the ranked component. invalidPaths counts excluded records. No eligible paths or identical revisions give no ranking.

Warnings, malformed reference records, NEW unbound references, zero parsed Java files, or partial, ambiguous or unresolved communications in either graph move otherwise Low findings to Review Required. Even a formatting warning can do this. limitedCoverage also surfaces PRE_EXISTING references and rejected paths without penalizing unrelated valid paths. newReferences, preExisting and noLongerObserved count reference statuses separately. NO_LONGER_OBSERVED alone does not indicate a current gap. Unbound references can be external types. None of these counts alone proves a defect.

Choose one strongest path per component by HIGH, MEDIUM, REVIEW_REQUIRED, LOW, then descending points and severity in table order. Exact ties use ascending origin ID, base before target, typed reason, distance, then ordered edge kind, consumer, provider, detail and source. Equivalent duplicates do not multiply points. Final component ties use ascending component ID. This review order puts uncertain weak cases ahead of traced low ones without awarding extra points for uncertainty. All other paths remain inspectable. The list contains up to 500 ranked findings per filter combination with explicit truncation. Work scales with existing evidence and edge counts plus sorting distinct components. Phase III limits evidence to 12,000 paths of at most 64 edges each and bounds stored report size. The additional response uses references instead of copying paths.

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

- Run the Maven wrapper with package in backend. The 19 tests include the commerce HTTP regression (shared routes, two consumers, ambiguity, cycles, mismatch and revision evidence) and ranksInternalChangesWithStableTiesAndNoDoubleCounting (internal changes, tied order, two origins, indirect reachability, unparsed source, identical commits and v3 replay). The fixture repositories are source-only.
- In frontend/impactgraph-ui run npm test (9 tests), tsc --noEmit --incremental false, npm run lint and npm run build. On Windows use a separate checkout-local build directory if the active development cache is locked.
- To reproduce the controlled examples, follow docs/phase-iii.md for the isolated commerce history. Select the corresponding revisions by subject if local hashes differ. Check both the ranked path and Coverage.

The isolated Windows run started a freshly packaged backend and Next.js on alternate ports with a loopback CORS bridge forwarding real API responses. PostgreSQL and Spring Boot were restarted. All five rankings replayed identically and stored payload checksums stayed unchanged. Edge reopened the saved commerce comparison, selected High and Mismatch, displayed base origin 5 and its source, and opened coverage. Document widths at 1536, 768 and 390 pixels were 1529, 761 and 383 pixels. The test processes were stopped. The normal database was not used.

### Changed interfaces and files

- RiskAssessment.java and ChangeController.java implement the derived response. BackendApplicationTests.java exercises it through HTTP.
- changes.tsx and changes.css reuse the existing impact path graph. risk-filter.ts and risk-filter.test.mjs handle intersecting filters while preserving ranking order.
- ChangeAnalysis.java emits typed reasons and ChangeController.java adds the saved risk endpoint. No database migration or new runtime dependency is required.

## Stabilization verification

The final defensive regressions are validatesAnalyzerRelationshipsAndLocations, rejectsCyclesAndKeepsOriginalEvidenceIndices and diagnosesMalformedReferencesAndSavedStructures. They complement the existing typed and historical compatibility checks. The timing table below predates the defensive validation pass.

The four additional checks are filtersBeforeLimitAndRanksLateMismatch, typedReasonNeedsExactConsumerAndLegacyIsExplicit, tiesFollowProvenanceAndGlobalUnknownsRemainVisible and malformedPathsNeverBecomeLow. The Windows test entry point invokes RiskChecks to avoid a case collision between test and main Java package names on NTFS. A final Low implementation behind 500 or 11,999 Medium rows is now returned by the intersecting filter. High placed last ranks first at 499, 500, 501 and 12,000. Explicit null, future reason codes and a different caller without corroboration do not become High. Malformed chains are excluded rather than silently receiving Low. Valid path priority rules are unchanged.

A local JVM benchmark ran the original 8f7c9de scoring class and v2 against identical in-memory inputs. Times are median / p95 microseconds from nanoTime. Each report used 2,000 warmups and 10,000 measurements. Nearly sorted synthetic workloads used 100 warmups and 300 measurements with a final direct mismatch. Inputs include the consumer reference for corroboration. These timings exclude JSON, database access, graph building and UI rendering. Machine load and JIT variation limit comparisons.

| Case | Original | Corrected |
| --- | ---: | ---: |
| Petclinic | 24.5 / 68.1 | 32.1 / 75.6 |
| Pricing | 9.4 / 37.0 | 11.6 / 20.8 |
| HTTP method | 12.4 / 28.2 | 23.7 / 50.4 |
| Removal | 8.0 / 11.4 | 9.0 / 23.1 |
| Identical | 0.7 / 0.8 | 1.5 / 2.8 |
| 501 | 963.2 / 1835.2 | 749.9 / 1403.9 |
| 12,000 | 3708.1 / 7489.5 | 3758.6 / 5430.2 |

At 12,000 paths, thread allocation per call rose from about 5.89 MB to 6.89 MB. This is not peak heap. The summary cap does not bound all temporary allocations. All five historical reports were read via the legacy adapter with zero rejected paths. Petclinic had 137 pre-existing references, now explicitly counted. Calibration remains deferred.
