# ImpactGraph project audit and implementation backlog

**Academic title:** Dependency Graph Reconstruction and Change Impact Analysis for Microservice-Based Software Evolution

## Code inspected

The public `main` branch was at `346be59` (Checkpoint before expandable dependency graph UI). The Phase 1 branch builds on that checkpoint and the separately verified class-level demo changes. It does not include unpublished edits from another computer.

| Area | Verified baseline and remaining gap |
| --- | --- |
| Stack and layout | `backend/` contains Spring Boot REST controllers, JPA entities/repositories, a JavaParser scanner and services. `frontend/impactgraph-ui/` contains the Next.js dashboard, React Flow canvas and Dagre layout. The Dockerfiles are placeholders. |
| Import | `GithubRepositoryService` validates public GitHub URL format and shallow-clones without running the imported project. `ScanController` creates a project, then scans and saves its graph. Imports are synchronous. Duplicate or interrupted imports are not safely recoverable through the UI. |
| Dependency scanner | `JavaSourceScanner` identifies classes and interfaces, object creation, field types, and constructor/method parameter types. `DependencyGraphService` resolves edges using a simple-name lookup. Same-named classes in different packages can resolve to the wrong target. Generics, inheritance, and method calls are not comprehensively resolved. A Java parse with no AST can stop the scan. |
| Storage/API | PostgreSQL stores project records, dependency nodes and edges. The existing API supports project listing, graph retrieval/rescan, summary, and a flat impact result. Project deletion and graph cleanup are not coordinated. The dashboard now supports reopening saved projects; full management remains unfinished. |
| Impact logic | Reverse breadth-first traversal finds the classes that may be affected. A visited set prevents duplicate results and infinite loops. It returns class IDs, not direct/indirect groups, distances, paths, or evidence. Class-level reachability is not proof of breakage. |
| Visualization | The earlier view rendered and laid out the full graph. Phase 1 indexes incoming/outgoing edges in the frontend, opens on a single class, and lays out only visible nodes. |
| Cross-service analysis | Not implemented. There are no detected service boundaries, client-to-endpoint links, or cross-service impact paths in the baseline. This is required for the academic title. |
| AI/ML | Not implemented or evaluated. The final contribution must be traceable to graph evidence or clearly labeled experimental. |

## Phase 1: expandable dependency explorer

The existing graph response is sufficient for the first version. Build the adjacency index once per graph and keep it separate from visible branches. Start at one class. Expand **Dependencies** (things it uses) or **Dependents** (things that use it). Select any visible class to inspect it and expand further, or make it the new focus. Collapse hides only nodes no longer reachable through an open branch. A directed cycle retains its edge without cloning a class. The first click reveals at most 12 neighbors per direction; use **More** for the next batch. Arrows still point from dependent to dependency. The full payload is still downloaded; progressive rendering does not reduce response size. Keep PostgreSQL and the existing APIs.

Run the frontend graph tests with `npm test`, lint with `npm run lint`, and build with `npm run build` from `frontend/impactgraph-ui`. The graph tests cover separate directions, duplicate/missing edges, cycle handling, shared-node collapse, and paging a 2,500-neighbor fixture.

## Prioritized backlog

1. **Stabilize Java analysis and import.** Resolve unambiguous qualified, imported and same-package types; report unresolved references and skipped files. Add regression fixtures. Make imports recoverable and add time, size and concurrency limits. Reject unsafe file paths and symlinks, minimize local paths/error details in responses, and do not expose the local demo API publicly. If sharing beyond a local demo, require access control and per-project isolation first.
2. **Explain class impact.** Return direct/indirect counts, shortest distance and one representative path from each affected component to the changed component, keeping the current list endpoint compatible. Test cyclic, disconnected and diamond graphs.
3. **Prove cross-service impact.** Start with two Spring Boot services, Spring MVC endpoint annotations and explicit OpenFeign clients. Match on service identity, HTTP verb and normalized path, and surface source evidence. Show a Payment API contract change reaching an Order caller; include an unrelated service as a negative control. Do not claim arbitrary traffic or runtime discovery.
4. **Add change-aware analysis.** Map a limited set of Git diff changes to recognized Java classes or API contracts. Clearly show unsupported or ambiguous changes.
5. **Ground the AI/ML component.** Compare a deterministic template baseline with an evidence-grounded explanation of affected components and test recommendations. Evaluate factual agreement with traced paths. Do not call it trained risk prediction without labeled data or send private source externally without permission.
6. **Finish the academic deliverables.** Provide reproducible setup, realistic benchmarks, architecture diagrams, a recorded demo and a report with limitations. Treat Docker/deployment separately from demonstrating local correctness.

No backend contract or database schema changes are required for Phase 1. Do not merge or publish this branch without approval.

## Verification on this branch

- `npm run lint`, `npm test` (3/3), `npm run build`, and `bash mvnw test` (1/1) passed.
- Browser checks with controlled API fixtures confirmed independent expansion, cycle safety, shared-node collapse, impact highlights, project switching, and search. The 2,501-class fixture showed 1, then 13, then 25 nodes after paging. This is a rendering check, not a performance benchmark.
- With the real Spring Boot backend and a fresh PostgreSQL 17 database, imported the public ImpactGraph repository (18 parsed classes, 16 edges) and Java Design Patterns (2,036 parsed classes, 2,252 edges) through the dashboard. The graph opened at one class and showed 6 and 13 nodes respectively after expanding a branch. These are observed graph sizes, not independently validated extraction accuracy.
- Windows-only paths and deployed hosting were not exercised. No changes were pushed.
