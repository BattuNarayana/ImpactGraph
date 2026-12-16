# ImpactGraph (Blast Radius)

ImpactGraph scans Java source, builds a class dependency graph, and shows which classes might be affected by changing a selected class.

**Team:** B Narayana, S Karthik Goud, R Suhas
**Guide:** Mr. C. V. Ajay Kumar

## Run locally on Windows

Use a JDK 21 or later, Node 22, Git, and the existing local PostgreSQL database with the ImpactGraph schema. Run `npm.cmd ci` in `frontend/impactgraph-ui` once if dependencies are missing. From the repository root in PowerShell run

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\start-impactgraph.ps1
```

This command sets the execution policy only for that process. The launcher checks ports and PostgreSQL, packages the backend with the Maven wrapper, prompts privately for the database password if DB_PASSWORD is absent, and validates the existing schema without changing it. It checks both [health](http://localhost:8080/api/health) and saved projects before starting Next.js. Open [ImpactGraph](http://localhost:3000) and keep the terminal open. The first build may take several minutes. No imported repository is built.

- Defaults are DB_USERNAME=postgres and DB_URL=jdbc:postgresql://localhost:5432/impactgraph. Set these in the current PowerShell session before launching if needed. Never put passwords in commands, files or source control. A terminal-only password does not survive closing that terminal.
- Press **Ctrl+C** in the launcher terminal once requests finish to stop the processes it launched. PostgreSQL stays running. To restart, repeat the command. Add `-CheckStartup` to check readiness then immediately shut down the launched processes.
- If your ImpactGraph dev frontend is already running on 3000, append `-ReuseFrontend`. Stop that frontend separately in its original terminal. If 8080 is occupied, check the health link and use the existing instance or close its original terminal before restarting. Never stop an unknown listener.
- If startup fails, check `Get-Service *postgres*`, verify the database name and credentials locally, and confirm the schema exists. This launcher does not bootstrap an empty database. A refused connection to 8080 means the browser cannot reach Spring. An HTTP 503 with DATABASE_UNAVAILABLE means Spring could not validate a database connection. Check NEXT_PUBLIC_API_URL and any frontend environment overrides if the browser uses a different URL. After restoring connectivity use **Retry connection** in Repositories. Check the saved list before retrying an interrupted import.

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

Open **Architecture overview** to find a class or review its incoming dependencies. Select a class to focus the **Dependency explorer**. Expand **Uses** or **Used by** on a card and use its inspector to analyze a change. **Change impact** lists the classes returned by the backend and explains direct and indirect results with dependency paths. **Repositories** lets you switch projects or import public GitHub Java source.

See the [project audit and prioritized backlog](docs/project-audit.md) for the remaining academic milestones.

## Verification and scope

- Backend: `bash mvnw test` (or `.\mvnw.cmd test` on Windows). The integration test exercises the real HTTP endpoints, persistence with an isolated H2 database, and graph replacement on rescan. It does not require the local PostgreSQL database.
- Frontend (Node.js 22.18+): `npm test`, `npm run lint`, and `npm run build` from `frontend/impactgraph-ui`.
- Implemented flow: Spring Boot, JavaParser, PostgreSQL, and a Next.js/React Flow dashboard. The scanner currently uses static class references such as field types and constructor parameters. Results are possible impacts, not proof that a change will break another class.
- The current demo analyzes class dependencies within scanned Java source. Cross-service runtime calls and Neo4j persistence are not implemented in this checkout.
