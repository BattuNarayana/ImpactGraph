
import { useState } from "react";
import { Icon, Metric, type View } from "./workspace";
import {
  buildDependencyIndex,
  traceDependents,
} from "@/lib/dependency-explorer";
import "./welcome.css";

const components = [
  "Checkout",
  "Orders",
  "Returns",
  "Payments",
  "Ledger",
];

const links = [
  [0, 1],
  [1, 3],
  [2, 3],
  [3, 4],
];

const sample = buildDependencyIndex(
  components,
  links.map(([a, b]) => ({
    id: a + "-" + b,
    source: components[a],
    target: components[b],
  }))
);

const points = [
  [62, 76],
  [204, 76],
  [204, 230],
  [349, 153],
  [495, 153],
];

function Demo() {
  const [target, select] = useState("Ledger");
  const { hops } = traceDependents(sample, target);

  return (
    <figure className="demo">
      <figcaption>
        <span className="demo-indicator" />
        Interactive demo · Sample checkout system
      </figcaption>

      <div className="diagram">
        <svg viewBox="0 0 560 300" aria-hidden="true">
          {links.map(([a, b]) => {
            const [x, y] = points[b];
            const [u, v] = points[a];

            return (
              <path
                key={`${a}-${b}`}
                className={
                  hops.has(components[b]) ? "flowing" : ""
                }
                d={`M${x} ${y} C${x - 84} ${y} ${u + 84} ${v} ${u} ${v}`}
              />
            );
          })}
        </svg>

        {components.map((name, i) => {
          const distance = hops.get(name);

          return (
            <button
              type="button"
              key={name}
              onClick={() => select(name)}
              aria-pressed={name === target}
              className={distance ? "reached" : ""}
              style={{
                left: points[i][0] / 5.6 + "%",
                top: points[i][1] / 3 + "%",
              }}
            >
              {name}

              <small>
                {distance === 0
                  ? "Change"
                  : distance === 1
                  ? "Direct"
                  : distance
                  ? "Indirect"
                  : "Outside path"}
              </small>
            </button>
          );
        })}
      </div>

      <div className="demo-legend">
        <span>
          <i className="legend-change" />
          Changed
        </span>

        <span>
          <i className="legend-reached" />
          Potential impact
        </span>

        <span>
          <i className="legend-outside" />
          Outside path
        </span>
      </div>

      <p aria-live="polite">
        Changing <strong>{target}</strong> may affect{" "}
        <strong>{hops.size - 1}</strong> other{" "}
        {hops.size === 2 ? "class" : "classes"}.
        Select a class to trace its impact.
      </p>
    </figure>
  );
}

const stages = [
  [
    "Import",
    "Connect a public GitHub repository containing Java source.",
  ],
  [
    "Analyze",
    "Static analysis reads Java declarations and detects references between classes.",
  ],
  [
    "Reconstruct",
    "Each class becomes a node. An arrow from Orders to Payments means Orders uses Payments.",
  ],
  [
    "Explore",
    "Expand Uses to follow dependencies or Used by to find the classes that rely on this one.",
  ],
  [
    "Anticipate",
    "Select Ledger in the sample. Payments depends on it directly. Orders depends on it through Payments.",
  ],
  [
    "Understand",
    "Review direct dependents first, then follow longer paths to decide which callers need tests.",
  ],
];

const features = [
  {
    key: "overview",
    name: "Architecture overview",
    category: "SYSTEM STRUCTURE",
    description:
      "Understand the reconstructed architecture and discover frequently used components.",
  },
  {
    key: "explorer",
    name: "Dependency explorer",
    category: "GRAPH EXPLORATION",
    description:
      "Navigate component relationships and explore dependencies one branch at a time.",
  },
  {
    key: "impact",
    name: "Change impact",
    category: "IMPACT ANALYSIS",
    description:
      "Trace direct and indirect dependents before modifying a component.",
  },
  {
    key: "changes",
    name: "Change Intelligence",
    category: "SOFTWARE EVOLUTION",
    description:
      "Compare Git revisions, inspect semantic changes and trace their potential impact.",
  },
] as const;

export type Analysis = {
  project: string;
  target: string;
  count: number;
};

type Repository = {
  id: number;
  projectName: string;
};

type Props = {
  view: View;
  navigate: (view: View) => void;
  projects: Repository[];
  current?: Repository;
  summary: {
    totalClasses: number;
    totalDependencies: number;
  };
  ready: boolean;
  busy: boolean;
  history: Analysis[];
  open: (id: number, view: View) => void;
};

export function Welcome({
  view,
  navigate,
  projects,
  current,
  summary,
  ready,
  busy,
  history,
  open,
}: Props) {
  const [stage, choose] = useState(0);

  const start = (
    <div className="actions">
      <button
        type="button"
        className="primary"
        onClick={() => navigate("repositories")}
      >
        Analyze a repository
        <Icon name="arrow" />
      </button>

      {view !== "guide" && (
        <button
          type="button"
          className="secondary"
          onClick={() => navigate("guide")}
        >
          Explore demo
        </button>
      )}
    </div>
  );

  if (view === "guide") {
    return (
      <article className="welcome information-page">
        <div className="information-heading">
          <span className="section-kicker">
            LEARN IMPACTGRAPH
          </span>

          <h1>How it works</h1>

          <p>
            Follow a change from source code to the
            classes that may need review.
          </p>
        </div>

        <div className="pipeline">
          {stages.map(([name], i) => (
            <button
              type="button"
              key={name}
              onClick={() => choose(i)}
              aria-pressed={stage === i}
            >
              <small>0{i + 1}</small>
              {name}
            </button>
          ))}
        </div>

        <section className="split">
          <div className="stage-content">
            <span className="section-kicker">
              STEP {stage + 1} OF {stages.length}
            </span>

            <h2>{stages[stage][0]}</h2>

            <p aria-live="polite">
              {stages[stage][1]}
            </p>

            <div className="stage-actions">
              {stage > 0 && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => choose(stage - 1)}
                >
                  Previous
                </button>
              )}

              {stage < stages.length - 1 && (
                <button
                  type="button"
                  className="primary"
                  onClick={() => choose(stage + 1)}
                >
                  Next stage
                  <Icon name="arrow" />
                </button>
              )}
            </div>
          </div>

          <Demo />
        </section>

        {start}
      </article>
    );
  }

  if (view === "about") {
    return (
      <article className="welcome information-page">
        <div className="information-heading">
          <span className="section-kicker">
            ABOUT IMPACTGRAPH
          </span>

          <h1>
            Making software complexity{" "}
            <em>visually understandable.</em>
          </h1>

          <p>
            ImpactGraph turns Java source into a map
            of dependencies. When a shared class
            changes, the code that needs review may
            live several packages away.
          </p>
        </div>

        <section className="split">
          <div>
            <h2>From files to relationships</h2>

            <p>
              A directory lists files. It leaves you
              to work out which callers depend on
              Ledger.
            </p>

            <pre>
              {[
                "Checkout.java",
                "Ledger.java",
                "Orders.java",
                "Payments.java",
                "Returns.java",
              ].join("\n")}
            </pre>

            <p>
              Follow the highlighted paths to see why
              a change to Ledger could reach checkout.
            </p>
          </div>

          <Demo />
        </section>

        <section className="information-card">
          <h2>Built on static analysis</h2>

          <p>
            Spring Boot scans Java source and stores
            a directed graph in PostgreSQL. The
            Next.js explorer uses React Flow to reveal
            connections on demand.
          </p>

          <p>
            A dependency suggests where to review and
            test. Runtime behavior still depends on
            how the code executes.
          </p>
        </section>

        <section className="information-card">
          <h2>Understanding software evolution</h2>

          <p>
            Change Intelligence compares Git revisions
            to identify semantic source changes and
            trace potentially affected components
            using revision-aware dependency graphs.
          </p>

          <p>
            Analysis results provide source evidence
            and dependency paths rather than
            predictions of guaranteed failures.
          </p>
        </section>

        {start}
      </article>
    );
  }

  if (view === "docs") {
    return (
      <article className="welcome information-page">
        <div className="information-heading">
          <span className="section-kicker">
            KNOWLEDGE BASE
          </span>

          <h1>Documentation</h1>

          <p>
            Understand dependencies. Anticipate impact.
            Engineer with confidence.
          </p>
        </div>

        <div className="documentation-list">
          {[
            [
              "Import and rescan",
              "Paste a public GitHub repository URL under Repositories. Open a saved project and use Rescan project to rebuild its graph from the stored source.",
            ],
            [
              "Find a starting point",
              "Search Architecture overview by Java class or package. Used by counts distinct direct dependents. Select a row to open the map.",
            ],
            [
              "Read the graph",
              "An arrow points to a dependency. Use + Uses or + Used by on a card, More for additional neighbors, and Collapse all branches to return to the focus. Drag the background to pan and use the lower-left controls to zoom or fit.",
            ],
            [
              "Evaluate a change",
              "Select a card, then Analyze in the inspector. Open an affected row to see a representative shortest dependency path. Direct means one edge, indirect means two or more.",
            ],
            [
              "Compare Git revisions",
              "Open Change Intelligence, select a repository and choose the base and target revisions. Review semantic changes, affected components and the available dependency evidence.",
            ],
            [
              "Interpret analysis results",
              "Potential impact identifies components that may require review or testing. Static dependency evidence does not guarantee a runtime failure.",
            ],
            [
              "Troubleshoot missing results",
              "Check that Spring Boot is reachable and the stored project path contains Java source. Retry after restoring the connection. A missing path means the saved graph cannot explain that API result.",
            ],
          ].map(([name, text]) => (
            <details key={name}>
              <summary>{name}</summary>
              <p>{text}</p>
            </details>
          ))}
        </div>

        {start}
      </article>
    );
  }

  return (
    <article className="welcome dashboard-home">
      {/* Workspace introduction */}

      <section className="dashboard-intro">
        <div className="dashboard-intro-copy">
          <span className="section-kicker">
            SOFTWARE INTELLIGENCE WORKSPACE
          </span>

          <h1>Your engineering workspace.</h1>

          <p>
            Understand your architecture, explore
            dependencies and trace the impact of
            software changes.
          </p>
        </div>

        <div className="dashboard-actions">
          <button
            type="button"
            className="primary"
            onClick={() => navigate("repositories")}
          >
            <Icon name="repositories" />
            Import repository
          </button>

          <button
            type="button"
            className="secondary"
            disabled={busy || !ready || !projects.length}
            onClick={() => navigate("changes")}
          >
            <Icon name="changes" />
            Compare revisions
          </button>
        </div>
      </section>

      {/* Live workspace metrics */}

      <section className="dashboard-section">
        <div className="dashboard-section-heading">
          <div>
            <h2>Workspace overview</h2>

            <p>
              Your repositories and reconstructed
              architecture.
            </p>
          </div>

          <div
            className={`workspace-status ${
              busy
                ? "loading"
                : ready
                ? "available"
                : "unavailable"
            }`}
            role="status"
          >
            <span />

            {busy
              ? "Loading workspace"
              : ready
              ? "Workspace available"
              : "Workspace unavailable"}
          </div>
        </div>

        {ready ? (
          <>
            <div className="dashboard-metrics">
              <div className="dashboard-metric-card">
                <div className="metric-icon">
                  <Icon name="repositories" />
                </div>

                <Metric
                  label="Imported repositories"
                  value={projects.length}
                />

                <small>Saved in your workspace</small>
              </div>

              <div className="dashboard-metric-card">
                <div className="metric-icon">
                  <Icon name="overview" />
                </div>

                <Metric
                  label="Analyzed classes"
                  value={summary.totalClasses}
                />

                <small>
                  {current?.projectName ??
                    "Workspace summary"}
                </small>
              </div>

              <div className="dashboard-metric-card">
                <div className="metric-icon">
                  <Icon name="explorer" />
                </div>

                <Metric
                  label="Dependency relationships"
                  value={summary.totalDependencies}
                />

                <small>
                  {current?.projectName ??
                    "Workspace summary"}
                </small>
              </div>
            </div>

            {current && (
              <div className="repository-context">
                <Icon name="repositories" />

                <span>Selected repository</span>

                <strong>{current.projectName}</strong>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    navigate("repositories")
                  }
                >
                  Change repository
                  <Icon name="chevron" />
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="dashboard-empty">
            <Icon name="database" />

            <p role="status">
              {busy
                ? "Loading workspace data…"
                : "Workspace data is currently unavailable."}
            </p>
          </div>
        )}
      </section>

      {/* Main analysis workspaces */}

      <section className="dashboard-section">
        <div className="dashboard-section-heading">
          <div>
            <h2>Analysis workspaces</h2>

            <p>
              Explore your software from structure
              to evolution.
            </p>
          </div>
        </div>

        <div className="analysis-workspaces">
          {features.map((feature) => (
            <button
              type="button"
              key={feature.key}
              className={`analysis-workspace-card feature-${feature.key}`}
              onClick={() =>
                navigate(
                  projects.length
                    ? feature.key
                    : "guide"
                )
              }
            >
              <div className="analysis-card-top">
                <span className="analysis-card-icon">
                  <Icon name={feature.key} />
                </span>

                <span className="analysis-card-arrow">
                  <Icon name="arrow" />
                </span>
              </div>

              <span className="analysis-category">
                {feature.category}
              </span>

              <h3>{feature.name}</h3>

              <p>{feature.description}</p>

              <span className="analysis-card-link">
                {projects.length
                  ? "Open workspace"
                  : "Learn more"}
                <Icon name="chevron" />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Repositories and recent activity */}

      <section className="dashboard-activity">
        <div className="dashboard-panel">
          <div className="dashboard-panel-heading">
            <div>
              <h2>Recent repositories</h2>
              <p>Continue exploring your projects.</p>
            </div>

            <button
              type="button"
              className="text-action"
              onClick={() => navigate("repositories")}
            >
              View all
              <Icon name="chevron" />
            </button>
          </div>

          <div className="repository-list">
            {projects.slice(0, 4).map((p) => (
              <div
                className="repository-list-row"
                key={p.id}
              >
                <span className="repository-list-icon">
                  <Icon name="repositories" />
                </span>

                <div className="repository-list-name">
                  <strong>{p.projectName}</strong>

                  {current?.id === p.id && (
                    <small>Selected repository</small>
                  )}
                </div>

                <div className="repository-list-actions">
                  <button
                    type="button"
                    className="text-action"
                    disabled={busy}
                    onClick={() =>
                      open(p.id, "explorer")
                    }
                  >
                    Explore
                  </button>

                  <button
                    type="button"
                    className="text-action"
                    disabled={busy}
                    onClick={() =>
                      open(p.id, "impact")
                    }
                  >
                    Analyze
                  </button>
                </div>
              </div>
            ))}

            {!projects.length && (
              <div className="dashboard-empty">
                <Icon name="repositories" />

                <p>
                  {busy
                    ? "Loading repositories…"
                    : ready
                    ? "Import a repository to start your workspace."
                    : "Repository data unavailable."}
                </p>

                {ready && !busy && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      navigate("repositories")
                    }
                  >
                    Import repository
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="dashboard-panel">
          <div className="dashboard-panel-heading">
            <div>
              <h2>Recent impact analyses</h2>
              <p>Activity from this session.</p>
            </div>

            <span className="session-label">
              This session
            </span>
          </div>

          <div className="analysis-history">
            {history.length ? (
              history.map((item, i) => (
                <div
                  className="history-row"
                  key={i}
                >
                  <span className="history-icon">
                    <Icon name="impact" />
                  </span>

                  <div className="history-description">
                    <strong>{item.target}</strong>
                    <small>{item.project}</small>

                    {i === 0 && (
                      <span className="latest-label">
                        Latest analysis
                      </span>
                    )}
                  </div>

                  <span className="history-count">
                    <strong>{item.count}</strong>
                    <small>Affected</small>
                  </span>
                </div>
              ))
            ) : (
              <div className="dashboard-empty">
                <Icon name="impact" />

                <h3>No recent analyses</h3>

                <p>
                  Run a change impact analysis to see
                  potentially affected components here.
                </p>

                <button
                  type="button"
                  className="secondary"
                  disabled={
                    busy || !ready || !projects.length
                  }
                  onClick={() => navigate("impact")}
                >
                  Run impact analysis
                  <Icon name="arrow" />
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Educational section */}

      <section className="dashboard-learning">
        <div className="learning-copy">
          <span className="section-kicker">
            INTERACTIVE LEARNING
          </span>

          <h2>
            Understand the ripple effect of change.
          </h2>

          <p>
            Explore how a change to one component
            can propagate through a dependency graph.
            Select a node to see its potential impact.
          </p>

          <button
            type="button"
            className="secondary"
            onClick={() => navigate("guide")}
          >
            How ImpactGraph works
            <Icon name="arrow" />
          </button>
        </div>

        <Demo />
      </section>

      <footer className="dashboard-footer">
        <span>
          <Icon name="brand" />
          ImpactGraph
        </span>

        <p>
          Static analysis · Dependency evidence ·
          Software evolution
        </p>

        <button
          type="button"
          className="text-action"
          onClick={() => navigate("docs")}
        >
          Documentation
          <Icon name="chevron" />
        </button>
      </footer>
    </article>
  );
}
