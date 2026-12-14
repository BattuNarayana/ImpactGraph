# ImpactGraph (Blast Radius)

ImpactGraph scans Java source, builds a class dependency graph, and shows which classes might be affected by changing a selected class.

**Team:** B Narayana, S Karthik Goud, R Suhas
**Guide:** Mr. C. V. Ajay Kumar

## Run locally

Prerequisites: JDK 21, PostgreSQL, Git, and Node.js 22 or newer. Create an empty PostgreSQL database called `impactgraph`. The backend creates its tables on startup. Set the real PostgreSQL password in your terminal, not in the repository.

Backend (PowerShell):

```powershell
cd backend
$env:DB_USERNAME = "postgres"
$env:DB_PASSWORD = Read-Host "PostgreSQL password" -MaskInput
.\mvnw.cmd spring-boot:run
```

On macOS or Linux, export `DB_USERNAME` and `DB_PASSWORD`, then run `bash mvnw spring-boot:run` from `backend`. Set `DB_URL` only if using a different PostgreSQL host, port, or database.

Frontend (a second terminal, starting at the repository root):

```sh
cd frontend/impactgraph-ui
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Import a public GitHub repository that contains Java source or select a previously saved project. Do not expose the local demo backend publicly.

## Repeatable review demo

The bundled `examples/shop` source has two dependency edges: `Orders → Payments → Ledger`. `Catalog` is unrelated. Register it from a third PowerShell terminal at the repository root:

```powershell
$base = 'http://localhost:8080/api/projects'
$body = @{
    projectName = 'Shop Demo'
    language = 'Java'
    projectPath = (Resolve-Path 'examples/shop').Path
} | ConvertTo-Json
$project = Invoke-RestMethod -Method Post -Uri $base -ContentType 'application/json' -Body $body
Invoke-RestMethod -Method Post -Uri "$base/$($project.id)/graph"
```

Reload the dashboard and select **Shop Demo**. It should show four classes and two dependencies. Select **Ledger** and run impact analysis: **Payments** and **Orders** are affected; **Catalog** is not. Then select **Catalog** to show a zero-impact case. An arrow points from a dependent class to the class it depends on; impact analysis follows those arrows in reverse.

## Explore the dependency map

Use **Find a class to focus** to choose the starting card. On any card, **Uses** shows its dependencies and **Used by** shows its dependents. Toggle either direction independently, or use **More** to page through neighbors. Click a card to select the impact target, then choose **Analyze**. **Focus** starts a new graph from the selection. **Collapse all branches** returns to the current focus. The canvas adjusts when its layout changes, and its zoom and fit controls are in the lower left. The Impact List shows all analysis results, including classes outside the visible graph.

See the [project audit and prioritized backlog](docs/project-audit.md) for the remaining academic milestones.

## Verification and scope

- Backend: `bash mvnw test` (or `.\mvnw.cmd test` on Windows). The integration test exercises the real HTTP endpoints, persistence with an isolated H2 database, and graph replacement on rescan. It does not require the local PostgreSQL database.
- Frontend (Node.js 22.18+): `npm test`, `npm run lint`, and `npm run build` from `frontend/impactgraph-ui`.
- Implemented flow: Spring Boot, JavaParser, PostgreSQL, and a Next.js/React Flow dashboard. The scanner currently uses static class references such as field types and constructor parameters. Results are possible impacts, not proof that a change will break another class.
- The current demo analyzes class dependencies within scanned Java source. Cross-service runtime calls and Neo4j persistence are not implemented in this checkout.
