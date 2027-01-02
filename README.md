<p align="center">
  <img src="frontend/impactgraph-ui/src/app/impactgraph.svg" width="330" alt="ImpactGraph">
</p>

# ImpactGraph

**One change. What else could break?**

ImpactGraph traces changes across Java classes and Spring microservices. Compare two Git revisions, follow dependency paths to affected consumers, and see which regression tests deserve attention first. Inspect the source evidence behind each ranked recommendation.

[Run locally](#run-locally-on-windows) · [Try Petclinic](#spring-petclinic-walkthrough) · [Architecture](#system-architecture) · [Benchmark](#benchmark-v1) · [Documentation](#documentation)

> **Project status** · Implementation complete through Phase IV-C, including the subsequent Clerk and UI integrations. Designed for local use. Public deployment is deferred.

## A change worth investigating

Suppose a payment service replaces `POST /api/charge` with `PUT /api/charge`. The caller still sends `POST`. A reviewer needs to know which client uses the old method, which components depend on that client, and what to test.

```mermaid
flowchart LR
    C["Checkout"] -->|uses| P["PaymentClient"]
    P -->|"POST /api/charge"| E["Payment endpoint"]
    T["CheckoutTest"] -.->|references| C
    style P fill:#392615,color:#ffdc96,stroke:#eeb258
    style E fill:#292044,color:#e1d5ff,stroke:#ac8aff
```

Read the solid arrows **toward the dependency**. To assess impact, follow them in reverse. In this example, the client is directly exposed and checkout is indirectly exposed. The dotted line gives a reason to review a test. Only running it can tell you whether it passes.

ImpactGraph distinguishes a reachable consumer from a verified static mismatch. For the latter, it needs evidence of the original call and the same unresolved request after the endpoint changes. A service route alone is insufficient.

## What you can do

| Workspace view | Review task |
| --- | --- |
| Repositories | Import public GitHub Java source, reopen a project, or remove it from your workspace. |
| Architecture overview | Inspect classes, discovered Spring services, REST endpoints and cross-service relationships. |
| Dependency explorer | Search for a class, expand **Uses** or **Used by**, and inspect large graphs in full screen. |
| Change impact | Select a class and inspect direct and indirect dependents with their paths. |
| Change Intelligence | Compare Git revisions, inspect source locations and reopen saved comparisons. |
| Risk review | Filter by priority or severity and inspect the evidence behind each component’s ranking. |
| Test Prioritization | Review candidate JUnit tests, historical evidence, exclusions, missing links and omitted results. |

ImpactGraph reads source and Git history without building or executing imported code. Deleting a project removes its stored graph and saved comparisons from ImpactGraph. The upstream repository and local source files remain intact.

## Run locally on Windows

**Before you start**, have a JDK 21+, Node.js 22.18+ with npm, Git, Windows PowerShell, a Clerk development application and a running local PostgreSQL instance with the **existing ImpactGraph schema**.

> The launcher validates the schema. It cannot initialize an empty database. The ownership migration below only extends an existing installation.

### 1. Clone and install

```powershell
git clone https://github.com/BattuNarayana/ImpactGraph.git
Set-Location ImpactGraph
Push-Location frontend\impactgraph-ui
npm.cmd ci
Pop-Location
```

### 2. Configure Clerk

Create `frontend/impactgraph-ui/.env.local` with the keys from the same Clerk application. Replace both placeholders locally. Keep the secret key out of Git, screenshots and browser code.

```dotenv
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=<your-publishable-key>
CLERK_SECRET_KEY=<your-secret-key>
```

The [verification launcher](verify-and-start.ps1) reads the publishable key to determine the expected Clerk issuer. It sets the frontend origin to `http://localhost:3000` and the backend URL to `http://localhost:8080`. Use the same hostname in your browser.

### 3. Check PostgreSQL

Defaults are `jdbc:postgresql://localhost:5432/impactgraph` and user `postgres`. Set `DB_URL` and `DB_USERNAME` in the current PowerShell session if your local setup differs. The launcher prompts privately when `DB_PASSWORD` is absent.

<details>
<summary>Upgrading a database created before Clerk integration</summary>

Stop the app and back up the intended database. Review [001_project_ownership.sql](backend/database/migrations/001_project_ownership.sql) before applying it once. For the default database, run the following from the repository root.

```powershell
psql -h localhost -U postgres -d impactgraph -v ON_ERROR_STOP=1 -f .\backend\database\migrations\001_project_ownership.sql
```

The migration adds the ownership column and index, then lists unassigned projects. It does not assign owners. Verify each legacy project's owner before mapping it to a Clerk user ID. Unassigned projects stay outside user-specific lists.

</details>

### 4. Start the app

From the repository root, with ports 3000 and 8080 free, run the following command.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\verify-and-start.ps1
```

Open [ImpactGraph](http://localhost:3000), sign in and enter the [workspace](http://localhost:3000/workspace). Keep the launcher terminal open. Press **Ctrl+C** there to stop the processes it launched. PostgreSQL stays running.

| Symptom | What to check |
| --- | --- |
| Port already occupied | Check the [health endpoint](http://localhost:8080/api/health) and identify the listener before restarting. |
| Database unavailable | Check `Get-Service *postgres*`, credentials, database name and schema. |
| Direct project request returns 401 | The project API requires a session. Use the signed-in workspace. |
| Older projects are missing | Check the signed-in Clerk account and ownership mapping before reimporting. |

## Spring Petclinic walkthrough

Use the [Spring Petclinic Microservices](https://github.com/spring-petclinic/spring-petclinic-microservices) repository to follow one change from a Java record to a candidate regression test.

1. In **Repositories**, import `https://github.com/spring-petclinic/spring-petclinic-microservices`.
2. In **Change Intelligence**, choose the revisions below and select **Compare revisions**. Both commits must be present in the imported history.
3. Inspect `PUT /owners/*/pets/{petId}` in `customers-service`. The `PetRequest` record lost its `id` field. The update handler now takes the ID from the path.
4. In **Risk review**, inspect the **MEDIUM** finding. The base revision links `PetResource.java:58` to `PetRequest.java:27`. Check the module name because another module defines its own `PetRequest`.
5. In **Test Prioritization**, find `PetResourceTest#shouldCreatePetWithoutBodyId()`. The target revision's `@WebMvcTest` at line 34 links the test class to `PetResource`. That annotation alone cannot establish which handler the method exercises.

| Revision | Commit |
| --- | --- |
| Base | `1d76b00d683e86b62867a6bf59530f8ab301244f` |
| Target | `e8b747ab522721076cacb5cf688eb8a54ba8c5c9` |

The [recorded run](docs/phase-iv-b.md) observed 17 base declarations, 20 target declarations and seven ranked tests. This example demonstrates traceability. Its ground truth is unknown, so it is excluded from the accuracy benchmark.

## System architecture

```mermaid
flowchart TD
    UI["Next.js workspace · React Flow"] <-->|Session| Clerk["Clerk"]
    UI <-->|Project requests| Proxy["Next.js project API proxy"]
    Proxy <-->|REST with bearer token| API["Spring Boot · Spring Security"]
    API <-->|Owned projects, graphs and comparisons| DB[(PostgreSQL)]
    API --> Git["Git import and revision selection"]
    Git --> Parser["JavaParser · Classes and REST contracts"]
    Parser --> Graph["Dependency and service graphs"]
    Graph --> Compare["Change classification and impact paths"]
    Compare --> Review["Risk and regression test ranking"]
    Review --> API
```

The public landing page includes an interactive sample graph. The workspace checks the Clerk session on the server. The Next.js proxy forwards permitted project operations and checks the origin of writes. Spring Security validates the session JWT, and project lookups use the authenticated user's Clerk ID.

| Layer | Implementation |
| --- | --- |
| Interface | Next.js, React, TypeScript, Tailwind CSS, React Flow, Dagre |
| Identity and API | Clerk, Spring Boot 4.1, Spring Security, REST |
| Analysis | Java 21+, JavaParser, Git |
| Persistence | PostgreSQL, Spring Data JPA, JDBC |
| Verification | Maven Wrapper, JUnit, H2, Node.js test runner |

## How priorities are assigned

**Component risk.** Each evidence path receives one severity value and up to two exposure points. The strongest eligible path explains the component's ranking. Repeated paths do not accumulate points.

| Severity | Points |
| --- | ---: |
| Verified static contract mismatch | 4 |
| API or contract change | 2 |
| Structural change | 1 |
| Internal implementation change | 0 |

A direct path adds **1** point. A handler or API endpoint on the path adds **1** more. Evidence quality also matters. **HIGH** requires a supported static mismatch. **MEDIUM** flags meaningful exposure, **REVIEW_REQUIRED** highlights uncertainty and **LOW** indicates lower relative priority. Scores express review order, not failure probabilities.

**Regression tests.** The analyzer compares Java test declarations across revisions, then ranks supported methods present in the target. It prefers stronger component evidence, direct type references and shorter paths. A service-level Spring context link is weaker than a class reference. Removed tests remain available as historical context.

Check discovery omissions separately from output omissions. The first counts declarations the analyzer could not index. The second counts rows left out of the returned list. Search and filters operate on retained test rows.

## Benchmark v1

The frozen [evaluation report](evaluation/report.md) compares the production analyzer at [6f56d9f](https://github.com/BattuNarayana/ImpactGraph/commit/6f56d9f9824ff285f72baf070228b7b491a5001f) with [predefined static expectations](evaluation/manifest.json) on a small controlled corpus.

| Measure | Recorded result |
| --- | ---: |
| Dependency precision | 16/16 · 100% |
| Dependency recall | 16/17 · 94.12% |
| Dependency F1 | 96.97% |
| Expected static impacts identified | 13/14 |
| Valid emitted evidence paths | 13/13 |
| Literal contract mismatches detected | 2/4 |
| Eligible test declarations discovered | 10/10 |
| Relevant test recommendations recovered | 6/6 |
| Agreement with author-defined risk ordering | 50/62 pairs |

**What the baselines show.** Direct-only traversal found 9 of 14 impacts. Both ImpactGraph and unranked reachability found 13. The difference from direct-only traversal came from following indirect paths. ImpactGraph placed five relevant tests in the first five positions, compared with four under alphabetical ordering.

**Where the analyzer missed.** A `RestTemplate` receiver name prevented resolution of one expected dependency. A withdrawn gateway contract produced reachability evidence without a strict mismatch. Both misses remain in the published results.

The review preferences were authored by the project team. Reflection, runtime configuration, dynamic URLs and unsupported frameworks can hide relationships. Missing evidence cannot establish safety. These results measure static agreement on the fixtures and do not establish runtime coverage or failure prediction accuracy.

## Verification

Run the following checks from the repository root. Stop the development frontend before the production build.

```powershell
Push-Location backend
.\mvnw.cmd test
Pop-Location

Push-Location frontend\impactgraph-ui
npm.cmd test
npm.cmd run lint
npx.cmd tsc --noEmit --incremental false
npm.cmd run build
Pop-Location

node --test evaluation/score.test.cjs
git diff --check
```

Previously recorded checks include 32 backend tests after authentication integration, 11 frontend tests after the UI redesign and six evaluation regressions at benchmark acceptance. These were separate validation runs. The scoring tests alone do not rerun the analyzer.

For the full experiment, follow the [benchmark reproduction guide](docs/phase-iv-c.md) at the documented checkpoint. Keep evaluation databases isolated from normal project data. The [machine-readable results](evaluation/results.json) preserve the original measurements.

## Documentation

- [Cross-service tracing](docs/phase-iib.md) · [Git revision comparison](docs/phase-iii.md)
- [Risk scoring and evidence validation](docs/phase-iv-a.md) · [Regression test ranking](docs/phase-iv-b.md)
- [Evaluation methodology and limitations](docs/phase-iv-c.md) · [Historical project audit](docs/project-audit.md)

## Academic project

**Dependency Graph Reconstruction and Change Impact Analysis for Microservice-Based Software Evolution**

ACE Engineering College, Hyderabad · B.Tech, Computer Science and Engineering (AI & ML)

