# ImpactGraph

### Understand dependencies. Trace changes. Assess impact.

An explainable static analysis platform for dependency graph reconstruction, cross-service change impact analysis and risk-based regression test prioritization in Java microservice architectures.

![Java](https://img.shields.io/badge/Java-21%2B-orange?logo=openjdk)
![Spring Boot](https://img.shields.io/badge/Spring%20Boot-4.1-green?logo=springboot)
![Next.js](https://img.shields.io/badge/Next.js-Frontend-black?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Database-4169E1?logo=postgresql&logoColor=white)
![Status](https://img.shields.io/badge/Status-Active%20Development-blue)

---

## Overview

Modern microservice applications contain interconnected services, classes, API contracts and dependencies. A seemingly minor source-code change can have consequences across multiple components, making software maintenance and evolution increasingly complex.

ImpactGraph helps developers understand these relationships before introducing changes.

By analyzing Java source code and immutable Git revisions, ImpactGraph reconstructs dependency graphs, identifies microservice communication boundaries, traces potential change propagation and generates explainable risk assessments.

Unlike conventional dependency visualization tools, ImpactGraph connects architectural relationships with source-level changes and revision-specific evidence.

> What changed? What could be affected? Why could it be affected? What should developers investigate first?

## Core Features

| Feature | Description |
|---|---|
| Repository Intelligence | Import public GitHub repositories containing Java source code. |
| Dependency Reconstruction | Automatically reconstruct directed class dependency graphs through static source analysis. |
| Architecture Visualization | Explore architectural components, dependencies and service relationships interactively. |
| Microservice Discovery | Identify Spring-based services, REST endpoints and communication boundaries. |
| Cross-Service Traceability | Trace supported OpenFeign, RestTemplate, WebClient and Gateway relationships. |
| Change Impact Analysis | Identify direct and indirect potential impacts with dependency paths. |
| Git Revision Comparison | Compare immutable Git commits without modifying the repository working tree. |
| Semantic Change Classification | Distinguish implementation, structural, signature and API contract changes. |
| Risk Intelligence | Prioritize potentially impacted components using an explainable, deterministic scoring methodology. |
| Test Prioritization | Discover and rank existing Java tests using static associations with changed components. Currently under validation. |
| Historical Comparisons | Persist and revisit previously analyzed revision comparisons. |
| Evidence-Based Explanations | Inspect source locations, change origins, relationship types and revision provenance. |

## How It Works

```mermaid
flowchart TD
    A[GitHub Repository] --> B[Source and Git Revision Extraction]
    B --> C[Static Source Analysis]
    C --> D[Dependency Graph Reconstruction]
    C --> E[Microservice and API Discovery]
    D --> F[Change Intelligence]
    E --> F
    F --> G[Change Impact Analysis]
    G --> H[Explainable Risk Intelligence]
    H --> I[Regression Test Prioritization]
    G --> J[Interactive Dashboard]
    H --> J
    I --> J
```

ImpactGraph performs static source inspection. Imported repositories are not compiled or executed.

## System Architecture

```mermaid
flowchart LR
    U[Developer] --> F[Next.js Dashboard]
    F <-->|REST API| B[Spring Boot Backend]
    B --> R[Repository and Revision Management]
    R --> G[Git Source]
    B --> A[JavaParser Analysis Engine]
    A --> D[Dependency and Service Graph]
    D --> C[Change Intelligence]
    C --> K[Risk Intelligence]
    K --> T[Test Prioritization]
    B <--> P[(PostgreSQL)]
```

The architecture separates source extraction, static analysis, dependency reconstruction, change intelligence and presentation into distinct responsibilities.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js, React, TypeScript |
| Graph Visualization | React Flow, Dagre |
| Backend | Java, Spring Boot |
| Static Analysis | JavaParser |
| Database | PostgreSQL |
| Version Control Analysis | Git |
| API Communication | REST APIs |
| Build Tools | Maven Wrapper, npm |
| Testing | JUnit, Spring Boot Test, H2, Node.js test runner |

## Understanding Change Impact

Consider an application with the following dependency relationships:

```mermaid
flowchart LR
    O[Orders] --> P[Payments]
    P --> L[Ledger]
    C[Catalog]
```

An arrow from A to B indicates that A depends on B.

If Ledger changes:

- Payments is directly impacted.
- Orders is indirectly impacted through Payments.
- Catalog has no observed dependency path to Ledger.

ImpactGraph traverses incoming dependency relationships to identify potential downstream consequences of a change.

The absence of an observed dependency does not guarantee that a component is unaffected at runtime.

## Cross-Service Change Intelligence

Consider a microservice architecture where an Order Service communicates with a Payment Service through an HTTP API.

```mermaid
flowchart LR
    G[API Gateway] --> O[Order Service]
    O --> P[Payment Service]
    P --> L[Ledger Component]
    I[Inventory Service]
```

Suppose the Payment Service changes an endpoint from:

```http
POST /api/charge
```

to:

```http
PUT /api/charge
```

If an existing consumer still requests the withdrawn POST endpoint, ImpactGraph can identify a supported static contract mismatch.

The analysis can expose:

- The changed API contract.
- The directly affected consumer.
- Potential indirect impacts across dependent components.
- Source-level evidence supporting the finding.
- A prioritized recommendation for developer review.

These findings represent static evidence of potential incompatibility, not guaranteed runtime failures.

## Explainable Risk Intelligence

ImpactGraph uses a deterministic, evidence-based review methodology rather than an opaque prediction model.

### Severity Factors

| Change Category | Points |
|---|---:|
| Verified static contract mismatch | 4 |
| API or contract change | 2 |
| Structural change | 1 |
| Internal implementation change | 0 |

### Exposure Factors

| Exposure | Points |
|---|---:|
| Direct dependency path | +1 |
| API endpoint involvement | +1 |

Each eligible evidence path is assessed using severity, exposure and evidence quality.

### Review Priorities

| Priority | Interpretation |
|---|---|
| HIGH | Supported static contract mismatch requiring investigation. |
| MEDIUM | Meaningful observed structural or contract exposure. |
| REVIEW_REQUIRED | Incomplete evidence or uncertainty requiring manual inspection. |
| LOW | Lower relative priority under the available static evidence. |

The ranking preserves source locations, change origins and revision provenance.

Repeated paths and multiple references do not artificially inflate the score.

These points are ordinal review heuristics, not calibrated failure probabilities.

## Regression Test Prioritization

**Development status: Implemented — corrective validation in progress.**

The test prioritization module extends change intelligence by discovering existing Java test declarations and identifying static associations with changed or potentially impacted components.

The intended workflow includes:

- JUnit test discovery.
- Revision-aware test identification.
- Direct and indirect test associations.
- Spring test-context associations.
- Risk-informed regression test ranking.
- Added and removed test identification.
- Coverage-gap and uncertainty reporting.

Recommendations are based on static source evidence. ImpactGraph does not execute imported tests or claim measured runtime test coverage.

## Getting Started

### Prerequisites

- JDK 21 or later
- Node.js 22.18 or later
- Git
- PostgreSQL
- Windows PowerShell for the provided startup launcher
- An existing ImpactGraph database schema

### 1. Clone the Repository

```bash
git clone https://github.com/BattuNarayana/ImpactGraph.git
cd ImpactGraph
```

### 2. Install Frontend Dependencies

```powershell
cd frontend/impactgraph-ui
npm.cmd ci
cd ../..
```

### 3. Configure PostgreSQL

The default database configuration is:

| Property | Default |
|---|---|
| Host | localhost |
| Port | 5432 |
| Database | impactgraph |
| Username | postgres |

Optional environment overrides:

```powershell
$env:DB_USERNAME = "postgres"
$env:DB_URL = "jdbc:postgresql://localhost:5432/impactgraph"
```

The launcher securely prompts for the database password when required.

Never commit database passwords or credentials to source control.

The existing launcher validates the database schema but does not bootstrap an empty database.

### 4. Start ImpactGraph

From the repository root:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\start-impactgraph.ps1
```

The launcher:

- Checks required ports and PostgreSQL connectivity.
- Packages the backend using the Maven Wrapper.
- Validates the existing database schema.
- Verifies backend health and project availability.
- Starts the Next.js frontend.

The first startup may take several minutes.

### 5. Open the Application

| Service | URL |
|---|---|
| Frontend | http://localhost:3000 |
| Backend | http://localhost:8080 |
| Health Endpoint | http://localhost:8080/api/health |

Keep the launcher terminal open while using the application.

Press `Ctrl+C` to stop the processes started by the launcher. PostgreSQL remains running.

### Additional Launcher Options

Check startup readiness and stop the launched processes:

```powershell
.\start-impactgraph.ps1 -CheckStartup
```

Reuse an existing development frontend:

```powershell
.\start-impactgraph.ps1 -ReuseFrontend
```

Use the existing instance or stop its original process if port 8080 is occupied. Never terminate an unidentified listener.

## Application Workflow

1. Import a public Java GitHub repository or select a saved project.
2. Explore the reconstructed architecture.
3. Inspect dependencies and dependent components.
4. Perform class-level change impact analysis.
5. Select base and target Git revisions.
6. Review semantic changes and affected components.
7. Inspect risk priorities and supporting evidence.
8. Review test recommendations when the test prioritization module is available.

## Repeatable Demo

The bundled `examples/shop` repository contains a controlled dependency structure:

`Orders → Payments → Ledger`

Catalog remains unrelated.

With ImpactGraph running, execute the following from another PowerShell terminal at the repository root:

```powershell
$base = 'http://localhost:8080/api/projects'

$body = @{
    projectName = 'Shop Demo'
    language = 'Java'
    projectPath = (Resolve-Path 'examples/shop').Path
} | ConvertTo-Json

$project = Invoke-RestMethod `
    -Method Post `
    -Uri $base `
    -ContentType 'application/json' `
    -Body $body

Invoke-RestMethod `
    -Method Post `
    -Uri "$base/$($project.id)/graph"
```

Reload the dashboard and select **Shop Demo**.

Expected results:

| Selected Component | Direct Impact | Indirect Impact |
|---|---|---|
| Ledger | Payments | Orders |
| Payments | Orders | None |
| Catalog | None | None |

The demo provides a controlled example for verifying dependency direction and impact propagation.

## Repository Structure

```text
ImpactGraph/
├── backend/
│   ├── src/
│   │   ├── main/
│   │   └── test/
│   ├── pom.xml
│   └── mvnw.cmd
├── frontend/
│   └── impactgraph-ui/
├── examples/
│   └── shop/
├── docs/
├── start-impactgraph.ps1
└── README.md
```

## Testing and Validation

### Backend

From the backend directory:

```powershell
.\mvnw.cmd test
```

Backend integration tests exercise HTTP endpoints, graph construction, impact propagation, evidence validation and persistence using isolated test data.

### Frontend

From `frontend/impactgraph-ui`:

```bash
npm test
npm run lint
npx tsc --noEmit --incremental false
npm run build
```

### Validation Strategy

ImpactGraph is evaluated using:

- Controlled Java dependency graphs.
- Synthetic microservice revision histories.
- Public Java and Spring repositories.
- Static API contract modifications and removals.
- Cyclic and shared dependencies.
- Ambiguous and unresolved references.
- Historical comparison compatibility.
- Isolated PostgreSQL persistence and restart verification.
- Responsive browser testing.

The merged Phase IV-A checkpoint passed 19 backend and 9 frontend automated tests, alongside production build and isolated persistence validation.

## Development Roadmap

| Phase | Capability | Status |
|---|---|---|
| Phase I | Dependency Graph Reconstruction | Completed |
| Phase II | Microservice Discovery and Communication Analysis | Completed |
| Phase II-B | Cross-Service Traceability | Completed |
| Phase III | Git-Based Change Intelligence | Completed |
| Phase III-A | Integration and Interface Stabilization | Completed |
| Phase IV-A | Explainable Risk Intelligence | Completed |
| Phase IV-B | Regression Test Prioritization | Under Validation |
| Phase IV-C | Methodology Evaluation and Calibration | Planned |
| Phase V | Research Benchmarking | Planned |

## Documentation

- [Project Audit and Backlog](docs/project-audit.md)
- [Cross-Service Traceability](docs/phase-iib.md)
- [Change Intelligence](docs/phase-iii.md)
- [Explainable Risk Intelligence](docs/phase-iv-a.md)

## Scope and Limitations

ImpactGraph is a static analysis and developer decision-support platform.

Its current scope focuses on Java and supported Spring-based microservice patterns.

The analysis does not guarantee complete resolution of:

- Reflection and dynamically dispatched behavior.
- Runtime configuration and service discovery.
- Dynamically constructed HTTP requests.
- Unsupported frameworks and programming languages.
- All possible dependency and execution paths.
- Actual runtime test coverage.

Risk priorities are explainable heuristics rather than statistically calibrated predictions.

Missing or incomplete evidence must not be interpreted as proof of software safety.

The local demonstration backend is not intended for unrestricted public exposure.

---

**ImpactGraph — Making software evolution more understandable, traceable and explainable.**
