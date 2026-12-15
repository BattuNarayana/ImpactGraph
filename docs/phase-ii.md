# Phase II engineering record

Baseline 4f292b7 · Spring source extraction 7b9738d · Explorer and validation in this change.

## Reproduce the commerce case

Use an isolated test instance. Register the absolute path to examples/commerce with POST /api/projects (projectPath), then POST /api/projects/{id}/graph. Open Dependency explorer → Discover services → payments → POST /api/charge. Select Removal, HTTP method change (PUT), or Path change (/v2/charge). The fixture is source only. No Gradle build or service launch is needed.

![Commerce demo showing the two-hop review](service-impact.png)

Order's PaymentClient.charge names the payments contract. Withdrawing it may break that call. Gateway routes to Order, so review Gateway too. The scan cannot establish whether every Order request invokes Payment. Inventory has the same path under a different identity and stays outside this result. Choosing the whole service broadens the first hop to all matched contracts.

## Decisions and files

- Backend scanner/ArchitectureScanner.java and controller/ScanController.java expose GET /api/projects/{id}/architecture. Re-read available source on demand without a schema migration. The report can therefore differ from a previously saved class graph after edits. Rescan both after changes.
- Conventional src/main modules with a single Spring Boot entry point are candidates. Show application name or directory fallback and supporting module evidence. Build, container, Compose and registration hints do not establish runtime deployment. Shared and uncertain modules remain visible as evidence.
- JavaParser reads controller mappings, request and response declarations and source locations. scanner/ServiceContracts.java requires a unique service, literal verb and exact normalized path. Ambiguous and unresolved calls are excluded from traversal. OpenFeign supports simple literal or configured targets. RestTemplate and WebClient use conventional receiver names and literal call shapes without type resolution. Gateway handles simple lb:// YAML Path and Method predicates without rewrites. No imported code or plugins are needed.
- Frontend src/app/page.tsx and src/app/architecture.tsx integrate a service map with the existing class explorer. One arrow per service pair summarizes calls. Inspect evidence for individual links and drill into packages and classes. src/lib/service-impact.ts walks resolved incoming calls breadth first, retaining one shortest path per service and stopping at cycles. Endpoint selection restricts the first hop by source, verb and path. Scenarios assume the old contract is withdrawn. They do not predict runtime breakage or validate a replacement deployment.
- Regression files include BackendApplicationTests.java, tests/service-impact.test.mjs and examples/commerce. Use git diff --name-only 4f292b7 HEAD for the complete manifest at this checkpoint.

## Validation on Windows

- backend/mvnw.cmd -ntp test with isolated H2, five passing tests including real HTTP, fixture extraction, static clients and dynamic rejection. In frontend/impactgraph-ui, npm.cmd test passed six tests including cycles and same-line routes. npm.cmd run lint and npm.cmd run build passed.
- Commerce via local project HTTP and H2, 10 classes, one internal edge, four of four services, shared library excluded, eight of eight handler declarations including the duplicate pair. Two of two expected links, zero false links, one ambiguous and one unresolved client. Architecture request 72 and 84 ms.
- Production Next.js with headless Edge and requests forwarded to live isolated Spring HTTP exercised the commerce flow above, checked source symbols, one and two hops, negative inventory and changed method/path inputs. This bypassed normal cross-origin configuration.
- Public GitHub import spring-petclinic/spring-petclinic-microservices at 13ada3c via POST /api/projects/github-import took 7405 ms. Project-local PostgreSQL 17.10 retained 55 classes and 48 edges across restart. Initial architecture scan took 855 ms and exposed multi-document YAML handling issues. After fixing default-document reading, the same checkout via H2 took 783 and 772 ms. Manual source counts matched eight of eight Boot entry points and 15 handler declarations. Seven configured identities and one directory fallback. Four wildcard or filtered Gateway routes and dynamic WebClient communication remain unresolved. Zero verified remote links here, so real-world link accuracy remains unproven. These are individual observations, not throughput estimates.

## Next steps

Support profile selection beyond base YAML, symbol-resolved clients, templated paths and Gateway rewrites with negative tests. Validate against additional independently labeled repositories. Persist versioned reports if historical comparison is required. Service and contract analysis remain separate from class reachability. Method-level call chains would be needed to trace an arbitrary internal class to remote consumers reliably. The system map renders all service candidates while progressive expansion remains at class level. Large service maps and mobile service interactions still require dedicated validation.
