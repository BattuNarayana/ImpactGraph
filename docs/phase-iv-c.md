# Phase IV-C · Static evidence benchmark v1

Evaluated production checkpoint 6f56d9f9824ff285f72baf070228b7b491a5001f. Scope is static agreement in a small deliberately structured corpus. This is a local evaluation tool. It makes no changes to the analyzer, UI, six severity/exposure weights, test comparator or normal persistence.

## Reproduce

Use a normal, full Git checkout, Git with SHA-1 support, Node 22, a JDK with JAVA_HOME set, and the existing backend Maven dependencies. Run from the repository root in Windows PowerShell. The trusted ImpactGraph application alone is built. Never supply a third-party jar. Keep the optional public source mirror read-only under the checkout and ensure it includes both listed commits. Omit the last argument for a controlled-only run. Do not point the harness at a running database.

~~~powershell
$env:TEMP=$env:TMP=(Resolve-Path .git).Path
$env:MAVEN_USER_HOME="$env:TEMP/maven-home"
$env:JAVA_TOOL_OPTIONS='-XX:-UsePerfData -Djava.io.tmpdir="'+$env:TEMP+'"'
Push-Location backend
.\mvnw.cmd -ntp "-Dmaven.repo.local=$env:TEMP/repository" package
Pop-Location
node --test evaluation/score.test.cjs
$jar='backend/target/backend-0.0.1-SNAPSHOT.jar'
node evaluation/run.cjs $jar backend/data/github-repositories/spring-petclinic-spring-petclinic-microservices
$run=(Get-ChildItem .git/ivc-run-* -Directory | Sort-Object CreationTime -Descending | Select-Object -First 1).FullName
node evaluation/supplement.cjs $run
node evaluation/postgres.cjs $run $jar
node evaluation/summarize.cjs $run
git diff --check
~~~

Use the printed run directory if running concurrent evaluations. Each main run needs a fresh directory. The optional Windows PostgreSQL runner expects PostgreSQL 17 tools under the default Program Files path or IVC_PGBIN, initializes a new loopback cluster with a random transient credential and verifies the server data directory. It stops only its own processes. It uses no normal application records. The supplemental control uses only the local generated specimen. Run summarize last. All generated repositories, jar extracts, database files and detailed results stay in the run directory. Never publish that entire scratch directory. Only the curated report, aggregate JSON and source fixtures are intended for review.

## Independence and matching

Before scoring, the benchmark author wrote the sources, enumerated the edges and reverse effects from those declarations, fixed Git author, date, content and revision IDs, and froze evaluation/manifest.json and fixture.cjs. The LF file SHA-256 values at freeze were f02b176d2ec242a13aa7438222f815b4e59868d484212631e076b74ee3cd2400 and 6cc35c8f094514d16193fe8c75b5075414704215373e80844fb67dd232c7ccff respectively. The runner checks immutable Git revisions. The regression tests independently walk the authored edge list to check hand-enumerated distances. No analyzer output generated the expected set. This is a single-author, source-informed design with prior knowledge of the product. No independent human assessor or incident dataset was available. The preference study remains provisional pending blinded external review.

Manifest schema 1 uses revisions for full hashes and pairs for ordered keys. nodes are classes in atlas::atlas, ids gives exact other component identities. Each edges entry is a set of consumer/provider alias strings, split at a space. impacts maps origin to expected consumer and minimum hop count. origins fixes the semantic kind. extraPath admits the buyer caller in propagation. mismatch records a literal client or route against a withdrawn contract. tests supplies method identities, controls, lifecycle and relevance groups. risk lists earlier-to-later preference groups, with no preference inside a group. rules and k fix scope and cutoffs. Preserve v1 and use a new version for future hypotheses.

| Case | Source revisions in manifest | Reference |
|---|---|---|
| logic | base → logic | Calculation change, added/modified/removed tests, diamond, chain, cycle, shared references, mocks and gaps |
| mixed | base → mixed | Same calculation, changed Policy signature, GET to PUT, changed path, withdrawal, unrelated Island |
| withdraw | logic → mixed | Structural and endpoint changes without the calculation edit |
| same | base → base | Empty change, impact and recommendation sets |
| cap | base → cap | Mixed plus 505 declarations. Check retention and omission warnings |

Scoring projects the base graph onto 110 distinct directed pairs of 11 classes for each of JAVA_TYPE and CALL. For each of four communication mechanisms use four senders × three concrete endpoints. A separate one-pair SERVICE_ROUTE projection covers only the wide buyer route. This makes 269 scoped typed opportunities. Dynamic calls, the ambiguous duplicate endpoint and absent targets are diagnostic probes outside that denominator. Do not generalize scoped precision to unjudged edges.

Mixed impact uses base evidence with five specified origin ID/category combinations × 17 possible consumers, excluding two self pairs, hence 83 opportunities. Distinct origin/consumer is the counting unit. Minimum distance one means direct. Longer minimum paths mean indirect. Each path is checked from changed provider to consumer against frozen adjacency and the actual typed edge including a positive source line and consistent direction and classification. Line syntax cannot prove runtime behavior. Static mismatch agreement uses the four concrete withdrawn request pairs. It is deliberately stricter than service-only resolution.

Both impact baselines receive the same named origin seeds and the same observed production graph restricted to the stated nodes. One stops at immediate incoming edges. One traverses all incoming dependencies without ranking. Neither predicts contract mismatches. Both share reconstruction omissions. Counts use sets. Precision = TP/(TP+FP), recall = TP/(TP+FN), F1 = 2TP/(2TP+FP+FN). Null means undefined. No unknown case contributes a true negative.

Risk preference prioritizes consumers of lost literal contracts, then structural exposure, then internal edits, with nearer internal dependents first. Compare all cross-group pairs using the emitted total order restricted to named candidates. Missing candidates earn zero pair credit. Top group overlap uses the first group's size. Numeric ties may be resolved by the analyzer's stable tie-breaks. This evaluates an ordinal review preference only. Six production weights remain 4/2/1/0 and +1/+1. No sensitivity sweep, probability calibration or reviewer consensus is claimed.

Test discovery compares eligible target identities with the ten expected supported methods. For retrieval restrict both orders to seven judged tests, six statically linked to Kernel and one unrelated. Three directly mention Kernel, including a mocked receiver, and three reference known downstream classes. Judge against the changed Kernel rather than assuming that the displayed risk winner is the only possible association. The alphabetical baseline uses ascending full identity on the same discovered judged candidates. At k, use hits/k and hits/6. Separately inspect exclusions, lifecycle, ambiguous and absent evidence. There are no observed runtime outcomes, APFD, failure prediction, measured test reduction or CI savings.

## Results and discrepancies

See evaluation/results.json for all counts, identities, selected evidence, ordering, diagnostics and sample arrays. The generated report.md gives the metric tables. All figures below are from the unmodified packaged analyzer except the explicitly instrumented performance observations.

- Java types recovered 11/11 and calls 1/1. Exact remote matches were OpenFeign 1/1, WebClient 1/1, Gateway 1/1 and RestTemplate 0/1. No scoped extra positives. The service-only route was correctly partial, 1/1 separately. Combined typed counts 16 TP, 0 FP, 1 FN give precision 1, recall 16/17 and F1 32/33. The exact remote subset alone has recall 3/4.
- The scanner checks the receiver spelling restTemplate in ArchitectureScanner.java (around line 401). The frozen source uses rest.getForObject. The literal call is absent from communication edges even though the type appears as external. In a separately authored post-hoc control, changing only that receiver name restored the RestTemplate edge to GET /rate at Clients.java line 8. Keep this as diagnostic evidence, outside the original score.
- Mixed base-side impacts recovered 13/14 expected pairs with no extras. Direct 9/10 and indirect 4/4. All 13 emitted paths had the reference distance and passed the path checks. Both retained origins for Both (Kernel and Policy), and Island had zero predictions across the five origins. Reachability matched the full impact set, while direct-only missed four additional indirect pairs. No demonstrated improvement over ordinary reachability on this set.
- Two of four expected literal mismatches had a typed mismatch, Dispatch and Async. Legacy is absent. The exact Gateway edge exists in base, but its withdrawal produces reachability instead of the expected strict mismatch. The report therefore understates the reference contract-loss set. No runtime compatibility assertion follows.
- In mixed, Old and New were paired as a rename candidate. This is inherently ambiguous from their empty class structures. The separate supplemental comparison adds two classes in a distinct file and compares both directions. It emits two class additions, two removals in reverse and the expected UsesAdditional dependent on the appropriate revision. Supplemental hashes and reports are in results.json. This directed control was added after inspecting results and is not pooled.
- Author-defined pair agreement was 14/14 for logic, 30/37 for mixed and 6/11 for withdraw, totaling 50/62 (80.65%). Top-group overlaps were 4/4, 2/3 and 2/3. Ten comparisons involved missing Legacy. Two others put Caller above Adapter and Both on contract withdrawal. A missing candidate is penalized rather than silently dropped. All 38 risk winners in these three reports referenced matching change origins and evidence revisions. Complete output equality across two processes included the tie order. No claim of stability under arbitrary source refactoring.
- Eligible test discovery was 10 TP, 0 FP, 0 FN. The six relevant tests were all selected and no judged irrelevant test was selected. Direct 3/3 and indirect 3/3. Relevant hits at 1/3/5 were 1/3/5 against 1/2/4 by identity, recall 1/6, 3/6, 5/6 against 1/6, 2/6, 4/6. The mocked field test ranked first with an explicit warning. This illustrates why static relevance cannot be interpreted as actual behavior exercised. Modified core, added added and removed removed received their expected lifecycles, with no base-only execution selection. The custom and disabled declarations were excluded, the helper absent and ambiguous and missing references unranked.
- Duplicate /double, dynamic WebClient and absent route were recorded as ambiguous or unresolved. Clash's Same reference was unresolved, without an explicit ambiguity reason in the graph. The test conflict did carry an ambiguity notice. Missing path sources yielded 19 REVIEW_REQUIRED winners and 2 invalid paths. The malformed report was rejected and a missing Git revision reported unavailable. The equal pair yielded zero changes, impacts and ranked tests. The cap case retained 500 of 518 union rows (517 target and one removed), with a scoped warning for 18 omissions.
- Public observation only. Spring Petclinic microservices 1d76b00d683e86b62867a6bf59530f8ab301244f → e8b747ab522721076cacb5cf688eb8a54ba8c5c9 had 64 parsed files, 93 components and 119 edges on each side. Nine semantic changes, eight impact rows and seven ranked tests. PetResourceTest#shouldCreatePetWithoutBodyId() was linked through a MEDIUM MVC declaration. Unknown full truth precludes precision or recall on this repository.

## Performance design

Windows 11 x64, i7-12700H, 20 logical processors, 16,849,739,776 bytes system RAM, JDK 23.0.2, Node 22.12.0. Probe JVM maximum 768 MiB. Mixed base and target contained 26 selected files each (4,627/4,601 bytes, 16 Java files each). JavaScript creates fresh deterministic histories. Probe calls RevisionStore, RevisionGraph, ChangeAnalysis, RiskAssessment and TestReview directly. No alternate analyzer is used. The primary outputs are recomputed in two fresh JVMs and compared structurally. Elapsed time is excluded from this comparison. The timing process compiles disposable copies of exactly two trusted analyzer classes with clock hooks around extraction, JavaParser calls, propagation and test scanning. Selection uses the existing association counter. The timed mixed projection must equal the uninstrumented one.

Alternate graph rebuild and graph reuse, three warmup pairs then ten measured pairs. Rebuild means fresh graph objects, not cold OS caches or JVM startup. Both include Git diff. Rebuild medians in ms were 522.276 diff, 1230.506 extraction, 80.033 primary parsing, 381.461 residual graph construction including the architecture scanner, its own parsing, cleanup and other overhead, 8.757 discovery excluding 1.714 link construction, 0.653 propagation within 2.499 change analysis, 1.505 risk and 2.623 full test selection including risk reprojection. Compare through risk took 2212.088 ms versus 583.580 with graph reuse. Decode and risk reprojection alone took 6.651 and 5.317 ms respectively. Positive or negative heap changes include serialization and GC effects. Median deltas 13.75/1.00 MiB are not peaks or retained-size estimates. Do not sum overlapping scopes or medians. No p95 for ten samples per group.

Separate HTTP timings include request, Git checks where applicable, JSON, application and isolated PostgreSQL. The saved comparison sampler drops three warmups and reports median and nearest-rank p95 over twenty. Controlled legacy-format copies are made by removing typed fields from new reports. A separate local compatibility run also replayed five earlier historical v3 snapshots and five new typed reports across restart with checksum 79f0c6369a1964457e5339312f433183 unchanged. Saved Petclinic comparison median 363.663 ms, p95 466.894 ms. That supplemental environment used existing local fixtures and is not needed to reproduce the frozen synthetic benchmark. Timing figures are descriptive, sensitive to warm caches and concurrent validation activity.

## Threats and next review

Small single-language samples, syntactic frameworks, near-identical scenarios, reused components, selected endpoints and one public observation limit external validity. Cases and pair comparisons are correlated. The matching universe deliberately ignores large parts of the graph. An alternative approach with a different graph could change baseline performance. Missing signals and static false positives matter even when the ranked subset looks strong. Keep this snapshot fixed, obtain independent blinded judgments and evaluate additional projects and naming variants before considering methodology changes. No production changes are proposed by this runner.

## Validation at the evaluated checkpoint

The isolated cluster retained ten reports across the application and PostgreSQL restart. Five typed and five legacy-format reports matched the expected risk and test projections. The aggregate database checksum remained a8d38f0164e2e81e3a2db5b4da6532b0. Controlled saved HTTP median 194.424 ms and p95 218.720 ms. The five initial POST timings in postgres.json span different comparisons and cache states and are not pooled. No production data was queried or changed by this harness.

The offline build used a project-local copy of the backend, wrapper and adjacent commerce example, with the existing local Maven cache. In the commands below, $s denotes .git/impactgraph-validation under the checkout. The clean frontend build copy was under frontend/impactgraph-ui/.next/ivb with access to the existing dependencies. The benchmark commands above used the resulting jar in $s/ivc-backend/target. See evaluation/validation.txt for test names and evaluation/results.json for the structured snapshot.

~~~powershell
# Isolated backend build directory
.\mvnw.cmd -o -ntp "-Dmaven.repo.local=$s/repository" package
# frontend/impactgraph-ui
npm.cmd test
npm.cmd run lint
# Isolated frontend build directory
../../node_modules/.bin/tsc.cmd --noEmit --incremental false
../../node_modules/.bin/next.cmd build --webpack
~~~

All 30 backend tests, 11 frontend tests and 6 benchmark tests passed. TypeScript, ESLint and production compilation passed. These checks validate the evaluation mechanics and existing regression suite. They do not eliminate the observed detection gaps.
