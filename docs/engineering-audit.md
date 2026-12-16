# Functional audit and impact evidence

Baseline 18b8099, Windows, 15 December 2026. This record supersedes the implementation status in project-audit.md. Scope includes the maintained Spring controllers, services, scanner, repositories, entities and tests, Next.js views, graph helpers, fixtures and build configuration. Generated output, dependencies and imported sources are excluded from the implementation review.

## Findings and changes

- JavaSourceScanner previously chose the first class with a matching simple name via DependencyGraphService. The scanner now resolves qualified names, explicit imports, same-package names and unique project wildcard matches. Unresolved or ambiguous references are omitted. Duplicate qualified declarations across modules are logged and excluded, including incoming references. This avoids silently merging different types. Rescan existing projects to replace historical edges.
- Type references include generic arguments, inheritance, field, return and parameter types, arrays and creation expressions. This is syntactic JavaParser analysis of classes and interfaces. Missing external types, shadowing, wildcard imports, local types, static calls, records, enums and malformed or partial parses can lead to missing or incorrect edges. A source line or call site cannot be inferred from the stored edge. IDs lack a module dimension.
- ProjectService and DependencyEdgeRepository / DependencyNodeRepository now remove graph rows transactionally on project deletion. Files stay on disk. ScanController wraps GitHub import database writes in a transaction. An interrupted import can still leave a clone that blocks retry. Concurrent scans, bounded cloning, repository cleanup and parse diagnostics remain open.
- DependencyGraphService exposes reverse breadth-first traversal with sorted caller sets and first-visit deduplication. GET /api/projects/{id}/impact/details?className=demo.D returns one row per dependent with className, distance, classification and nextHop. Follow nextHop toward the target to recover a deterministic representative shortest path. Each step is a saved source-to-target edge. This avoids transmitting quadratic path data for chains. The existing /impact retains its string array. Cycles exclude the starting class.
- frontend/impactgraph-ui/src/app/page.tsx consumes the detailed response, validates decreasing distance and classification, explains the immediate saved dependency and shows the full path. A 404 falls back to the legacy API and local traversal. Results describe possible exposure, not runtime failures. The overview counts incoming neighbors independently of the summary API's outgoing ranking. Full graphs still travel over HTTP and stay in memory. Paging limits initial rendering, while repeated expansions can still produce dense layouts.
- BackendApplicationTests exercises HTTP persistence, rescanning, name collisions, generics, duplicate IDs, cycles, a diamond and a separate contract matcher. The branch and traversal suite covers independent directions, shared nodes, dangling or duplicate edges, paging and shortest paths.

## Verification

Run ./mvnw.cmd test under backend (isolated H2). Under frontend/impactgraph-ui run npm test, npm run lint and npm run build. Three backend tests and four frontend tests passed. Lint and production build passed. Browser automation used a production Next.js server on loopback with API requests forwarded to the real isolated Spring backend. This bypassed ordinary cross-origin policy. The user database was excluded.

For PostgreSQL 17.10, use initdb in a fresh project-local scratch directory, pg_ctl on a free loopback port and a separate Spring process with its JDBC URL and ddl-auto=update. Set the process working directory to scratch for clone isolation. POST /api/projects with projectName, language and projectPath, POST /{id}/graph, GET /{id}/graph and GET /{id}/impact/details?className=demo.D under that prefix. Compare project row counts with psql before and after pg_ctl restart. The local runner used Node fetch wall times including response download, single observations with cold-start and network effects.

| Input | Classes | Edges | Observations |
| --- | ---: | ---: | --- |
| Single-file synthetic package demo, A uses C and B, B and C use D, D uses A, X isolated | 5 | 5 | First save 1221 ms, read 17 ms, details 31 ms. D reaches B and C directly and A via B. DELETE 204. |
| Single-file synthetic package demo with D and N0 through N2999 each declaring a D field | 3001 | 3000 | Save 4523 ms, read 247 ms, details for D 99 ms, 3000 results. |
| spring-projects/spring-petclinic, 3be767b | 50 | 92 | GitHub import 5152 ms |
| iluwatar/java-design-patterns, 4cabb20 | 2020 | 3110 | GitHub import 33870 ms after excluding duplicate qualified declarations such as AppTest |

POST /api/projects/github-import with repositoryUrl used the real public HTTPS URLs and shallow clones in fresh scratch directories. No third-party builds ran. Counts measure extraction output rather than ground-truth accuracy. The first design-patterns attempt returned HTTP 400 on duplicate AppTest. The second run logged excluded IDs and succeeded. The initial failure preceded the import transaction change. Failed-scan rollback and concurrent imports remain unverified.

PostgreSQL node counts before shutdown were 3001, 5, 50 and 2020 for the star, recreated diamond, Petclinic and Design Patterns. After restart their respective edge counts were 3000, 5, 92 and 3110. Deleted fixture ID 1 appeared in neither query. Both scratch clusters were stopped.

The browser opened the 3001-class fixture at one card, expanded to 13 and then 25, and collapsed to one. It searched the diamond, expanded a cycle, collapsed one shared branch, verified three highlights and two direct plus one indirect result, and displayed demo.A → demo.B → demo.D. Separate H2 browser checks covered project filtering, rescan, overview, both expansion directions, pan and zoom retention after analysis, mobile navigation and viewport bounds, and invalid import handling. No sustained load or memory profiling was performed.

## Service boundary

ServiceContracts.java provides a separate tested exact-match seam. A manually supplied orders caller targeting payments POST /payments matches a unique payments endpoint and ignores a catalog route. Multiple matching endpoints are ambiguous. The records retain both source locations. Unique literal agreement is evidence of a possible connection only.

Next extract service IDs from explicit module configuration, Spring controller mappings and literal Feign destinations with file, line, revision and extraction rule. Normalize paths and HTTP methods before matching. Keep unresolved placeholders, ambiguous overloads, gateways and dynamic clients outside confirmed links. Store service edges separately, joining to class paths only at verified caller and handler IDs. No automatic service discovery, REST extraction, runtime verification or cross-service impact is currently exposed.
