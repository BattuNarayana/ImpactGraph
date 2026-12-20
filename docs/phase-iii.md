# Phase III — Automated software change intelligence

## Start and inspect

Use the secure Windows startup instructions in README.md. Keep PostgreSQL running. In Change Intelligence, choose a repository, branches, base and target revisions, then **Compare revisions**. Pick an affected component, an origin and a revision. Select nodes or steps to inspect the source of each dependency. The saved list reopens the last 25 comparisons for the project and analyzer version.

For the live Windows example, select spring-petclinic-microservices and compare 1d76b00d6 with e8b747ab5. Select PUT /owners/*/pets/{petId}. The customers-service PetRequest record lost its id field. PetResource.processUpdateForm now takes the path ID. The other PetRequest record belongs to the genai module and has a separate identity. This is an API review signal. No runtime failure was observed or assumed.

![Petclinic comparison in the Windows workspace](phase-iii-petclinic.png)

## Baseline and history

GitHub PR 1 was merged. The checkout was clean and local main had zero unique commits and was 12 commits behind. A fast-forward synchronized main and origin/main at d1e05f4d9b650b7f3f2ae8fbd9eb8fa47466a8bf before phase-3-change-intelligence was created. Both Phase II-B commits remain reachable.

New imports request depth 40. The existing public Petclinic repository was shallow, so its Git metadata was deepened by 32 commits from the verified public upstream. HEAD stayed at 13ada3ceb08d51569ce8a0fbb20f34ca64a6ef8c and the working files stayed clean. No duplicate import, historical checkout, imported code execution or project graph replacement was required. For other shallow repositories extend history manually only after confirming that the origin is trusted.

## API and design

Under /api/projects/{project}/changes the following endpoints operate on the saved local project path.

- GET /history with optional tip and offset returns branches, local commits, author, timestamp, subject, full hash and shallow status. Pages contain up to 50 commits. Offset is bounded at 10,000.
- POST /compare takes a JSON object with base and target full commit hashes. Git cat-file verifies the object type. Git diff-tree reports file changes and similarity-based renames. ls-tree and batch blob reads materialize only supported regular files in a private temporary directory. A finally block deletes those copies on success and failure. External diffs, text conversion, hooks from checked-out content and imported builds are not used.
- GET /saved returns comparison metadata. A separate additive impactgraph_comparisons table stores versioned JSON reports. Its key is project ID, base hash, target hash and analyzer version. Normal graph records and launch credentials are unchanged. First use requires permission to create this table. Saved results require the local commits to remain available. Earlier report versions are retained and their revision pairs can be reopened. During verification the normal database received test comparisons of the two public commits and the identical target, including the earlier analyzer version.
- A four-entry in-memory graph cache is keyed by project and immutable revision. One comparison runs at a time. A concurrent comparison receives 429. Hashes, module-qualified class names, callable kind/name and parameter types distinguish revisions and overloads. Endpoint identity uses service, verb and path. Report origin numbers are local to the comparison. The ordered graph, source evidence, degree counts, coverage, origin, revision and path form the structured record for future analysis. No model, confidence score or training label is generated.

## Corrective update

History is limited to managed GitHub imports and the commerce demo by default. To allow other trusted local repositories set IMPACTGRAPH_HISTORY_ROOTS to a list of approved directories (semicolon-separated on Windows). This replaces the demo root. Restrict these directories to trusted sources. Both the supplied path and its resolved location must be inside an allowed root. This check applies to Change Intelligence only.

Analyzer version 3 recomputes older comparisons on first open to correct shared-controller routing. Previous versions stay stored until project deletion. The saved list groups revision pairs across versions. Deleting a project removes its reports across all versions in the same transaction as its dependency records. Public imports use a two-minute clone timeout and a private staging directory.

## Interpretation

- JavaParser compares declarations and normalized bodies with comments removed. Implementation digests avoid embedding entire method bodies. File moves are independent of component renames. A component rename is a candidate only when a unique same-module member shape and path or detected move support it. Parameter changes pair only one unmatched old and new overload of the same name. Ambiguous cases remain additions and removals.
- The graph includes production and test Java declarations. Service communication comes from Phase II-B. A changed relationship is represented by removed and added edge records. Source movement alone does not change edge identity. Unknown type references include external/JDK types. PRE_EXISTING, NEW and NO_LONGER_OBSERVED compare reference evidence, not compile success. Partial Gateway routes only reach services.
- Removed components propagate over the base graph, additions over the target, modifications and relationship changes over both where the component exists. Reverse breadth-first traversal groups results by component with one representative path per origin and revision. Incoming and outgoing counts refer to typed edges. Distance counts graph edges, including handlers and callers, not just service boundaries. A changed component can itself be a dependent of another origin.
- Handler selection uses available method and parameter references before including a controller endpoint. Class-wide fields and unknown call paths can still broaden the result. A signature change alone is a hint. A static mismatch requires a withdrawn unique route and an observed unchanged consumer reference that became unresolved. Fallbacks and runtime configuration may preserve compatibility.

## Verified measurements

Windows normal Next.js and Spring Boot with local PostgreSQL returned HTTP 200 before implementation. Headless Edge used localhost:3000 and the actual backend without request interception. The test selected the existing repository and base branch, selected two commits, compared, opened the PUT path and clicked the controller node, reopened the saved report and verified the identical-commit state. At 390 px browser width document width was 375 px. The existing backend briefly stopped listening after recompilation. Refreshing the compiled controller timestamp triggered its existing Spring DevTools watcher and restored readiness. The final browser check was repeated after recovery. No user process was terminated.

The real comparison used base 1d76b00d683e86b62867a6bf59530f8ab301244f and target e8b747ab522721076cacb5cf688eb8a54ba8c5c9. The original analysis took 5,278 ms, and one saved HTTP retrieval took 371 ms for 68,744 bytes. There were five changed files, nine classified changes and eight distinct potential dependents. These are individual measurements.

| Metric | Base | Target |
| --- | ---: | ---: |
| Selected Git blobs | 82 | 82 |
| Selected bytes | 157151 | 159465 |
| Parsed Java files | 64 | 64 |
| Components / typed edges | 93 / 119 | 93 / 119 |
| Services / handlers | 8 / 15 | 8 / 15 |
| Communications | 7 | 7 |
| Unique contracts / service-only | 3 / 4 | 3 / 4 |
| Ambiguous / unresolved communication | 0 / 0 | 0 / 0 |
| Pre-existing unbound references | 137 | 137 |

Manual review of the actual Git diff confirmed both PetRequest record changes and the signature and body of processUpdateForm. Target PetResource.java lines 58 and 71 reference the customers-service request type. The POST and PUT handlers remained candidates after narrowing generic reachability. Unrelated GET handlers were excluded. No exhaustive ground truth was available for precision or recall.

### Controlled commerce history

Run powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\examples\create-change-demo.ps1 once from the repository root. It creates a separate source-only Git fixture under backend/data/phase-iii-commerce and refuses to overwrite it. Register that directory with POST /api/projects in an isolated test environment using projectName, language and projectPath. The existing demo has a cycle, shared library, ambiguous contract and unrelated Inventory service.

| Adjacent comparison | Original ms | Files | Changes | Dependents |
| --- | ---: | ---: | ---: | ---: |
| Pricing implementation | 1628 | 1 | 1 | 8 |
| Comments and formatting | 768 | 1 | 0 | 0 |
| HTTP verb, repository signature and dependency | 866 | 2 | 9 | 11 |
| Endpoint removal, dependency removal and file move | 928 | 2 | 5 | 4 |
| Inventory only | 888 | 1 | 1 | 1 |

The isolated packaged backend stored five unique comparisons. After restarting the isolated PostgreSQL cluster the last response was byte-identical and the saved count stayed five. The test stack was stopped. Pricing → Billing → PaymentController → POST /api/charge → PaymentClient → OrderController → POST /orders → Gateway was seven graph edges. The cycle terminated. Inventory stayed separate. The verb change produced a static mismatch for the unchanged Feign consumer.

### Regression commands

- In backend, .\mvnw.cmd -ntp test passed 10 tests, nine Spring HTTP and graph tests and one Git test. Packaging via .\mvnw.cmd -ntp package also passed before the final additional test. Tests used H2 and temporary Git histories, including deleted files, method overloads, constructors, fields, annotations, inheritance, rename candidates, file-only moves, parsing errors, unavailable hashes and unsupported files.
- In frontend/impactgraph-ui, npm.cmd test passed seven existing tests, npm.cmd run lint and tsc --noEmit --incremental false passed. npm.cmd run build passed using a clean copy of the current source and public assets under .next with Turbopack rooted at the existing frontend to avoid the previous Windows cache lock. Browser checks used the normal dev server.

## Bounds and remaining work

Git commands are capped at 40 seconds with bounded output. Snapshot input is capped at 6,000 selected files and 32 MiB per revision. Individual blobs over 1 MiB and unsafe paths are skipped with notes. Graph traversal caps paths at 64 edges and evidence at 12,000 entries. The 90-second parse and 180-second analysis checks are cooperative. They cannot interrupt an individual parser operation. The UI aborts an outstanding comparison request after four minutes. The report size guard uses serialized string length. These are local developer limits, not guarantees for hostile or arbitrarily large repositories.

The analyzer uses source heuristics rather than a compiler. Complex overload resolution, wildcard imports, generated classes, aliasing, reflection, generic substitutions, nested anonymous declarations, build profiles, arbitrary Gateway filters and runtime dispatch can be incomplete. Component rename guesses need review. Unsupported declarations may produce only a file-level note. An incomplete parse can reduce graph coverage. The saved project must be a regular Git directory, and Git worktree indirection and submodule traversal are unsupported. Progress describes the operation rather than estimating percentages. New import depth was changed in code, but the live end-to-end test reused the existing import. No AI/ML, deployment or remote write was performed.

## Modified files

- backend/src/main/java/com/impactgraph/backend/changes/{RevisionStore,RevisionGraph,ChangeAnalysis,ChangeController}.java
- backend/src/main/java/com/impactgraph/backend/service/GithubRepositoryService.java
- backend/src/test/java/com/ImpactGraph/backend/{RevisionStoreTest,BackendApplicationTests}.java
- frontend/impactgraph-ui/src/app/{workspace,page,changes}.tsx
- examples/create-change-demo.ps1
- docs/phase-iii.md and docs/phase-iii-petclinic.png
