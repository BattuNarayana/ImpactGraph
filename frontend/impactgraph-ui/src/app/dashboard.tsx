"use client";

import { useUser } from "@clerk/nextjs";
import { useState } from "react";
import { Icon, type View } from "./workspace";
import type { Analysis } from "./welcome";
import "./dashboard.css";

type Repository = {
  id: number;
  projectName: string;
};

type DashboardProps = {
  projects: Repository[];
  current?: Repository;

  summary: {
    totalClasses: number;
    totalDependencies: number;
  };

  directory: string[];

  dependents: ReadonlyMap<
    string,
    readonly { peer: string }[]
  >;

  history: Analysis[];

  ready: boolean;
  busy: boolean;

  navigate: (view: View) => void;

  open: (id: number, view: View) => void;

  focus: (id: string) => void;
};

const actions = [
  {
    icon: "overview",
    title: "Architecture",
    description: "Explore classes and service structure.",
    destination: "overview",
    color: "violet",
  },
  {
    icon: "explorer",
    title: "Dependencies",
    description: "Navigate connected components.",
    destination: "explorer",
    color: "blue",
  },
  {
    icon: "impact",
    title: "Change impact",
    description: "Identify potentially affected classes.",
    destination: "impact",
    color: "orange",
  },
  {
    icon: "changes",
    title: "Change Intelligence",
    description: "Compare revisions, risks and tests.",
    destination: "changes",
    color: "green",
  },
] as const;

function shortName(id: string) {
  return id.split(".").at(-1) || id;
}

function ArchitecturePreview({
  directory,
  dependents,
  focus,
  busy,
}: {
  directory: string[];
  dependents: DashboardProps["dependents"];
  focus: (id: string) => void;
  busy: boolean;
}) {
  const [selected, setSelected] = useState<string>("");

  const candidates = directory
    .filter((id) => (dependents.get(id)?.length ?? 0) > 0)
    .slice(0, 10);

  const root = candidates.includes(selected)
    ? selected
    : candidates[0];

  if (!root) {
    return (
      <div className="db-empty">
        <Icon name="explorer" />
        <h3>No dependency relationships</h3>
        <p>
          No direct dependency relationships were found
          in the current graph.
        </p>
      </div>
    );
  }

  const neighbors = dependents.get(root) ?? [];

  const visible = neighbors.slice(0, 4);

  const positions = visible.map((_, i) =>
    ((i + 1) * 100) / (visible.length + 1)
  );

  return (
    <>
      <div className="db-preview-toolbar">
        <span>Focus class</span>

        <select
          aria-label="Select focus class"
          value={root}
          disabled={busy}
          onChange={(e) => setSelected(e.target.value)}
        >
          {candidates.map((id) => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
        </select>
      </div>

      <div className="db-graph">
        <svg
          className="db-connections"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {positions.map((y, i) => {
            const d = `
              M 76 ${y}
              C 48 ${y},
              52 50,
              24 50
            `;

            return (
              <g key={i}>
                <path d={d} className="db-edge" />

                <path
                  d={d}
                  pathLength="100"
                  className="db-edge-flow"
                  style={{
                    animationDelay: `${i * 0.35}s`,
                  }}
                />
              </g>
            );
          })}
        </svg>

        <button
          type="button"
          disabled={busy}
          className="db-graph-node db-root-node"
          title={root}
          onClick={() => focus(root)}
        >
          <span className="db-node-type">
            <i />
            Focus class
          </span>

          <strong>{shortName(root)}</strong>
        </button>

        {visible.map(({ peer }, i) => (
          <button
            key={peer}
            type="button"
            disabled={busy}
            className="db-graph-node db-child-node"
            title={peer}
            style={{
              top: `${positions[i]}%`,
            }}
            onClick={() => focus(peer)}
          >
            <span className="db-node-type">
              <i />
              Dependent
            </span>

            <strong>{shortName(peer)}</strong>
          </button>
        ))}
      </div>

      <div className="db-graph-footer">
        <div>
          <strong>{neighbors.length}</strong>
          <span> direct dependents</span>

          {neighbors.length > visible.length && (
            <small>
              Showing {visible.length} of {neighbors.length}
            </small>
          )}
        </div>

        <button
          className="db-link"
          disabled={busy}
          onClick={() => focus(root)}
        >
          Open explorer
          <Icon name="arrow" />
        </button>
      </div>
    </>
  );
}

export default function Dashboard({
  projects,
  current,
  summary,
  directory,
  dependents,
  history,
  ready,
  busy,
  navigate,
  open,
  focus,
}: DashboardProps) {
  const { user, isLoaded } = useUser();

  const name =
    user?.firstName ||
    user?.username ||
    user?.fullName?.split(" ")[0];

  const hasProject = Boolean(current);

  const metrics = [
    {
      icon: "repositories",
      label: "Repositories",
      value: projects.length,
      caption: "Your workspace",
      color: "violet",
      destination: "repositories",
    },
    {
      icon: "overview",
      label: "Java classes",
      value: summary.totalClasses,
      caption: "Selected repository",
      color: "blue",
      destination: "overview",
    },
    {
      icon: "explorer",
      label: "Dependencies",
      value: summary.totalDependencies,
      caption: "Selected repository",
      color: "green",
      destination: "explorer",
    },
    {
      icon: "impact",
      label: "Classes with dependents",
      value: dependents.size,
      caption: "Used by other classes",
      color: "orange",
      destination: "impact",
    },
  ] as const;

  return (
    <article className="db-page">
      {/* Welcome section */}

      <section className="db-welcome">
        <div>
          <span className="db-eyebrow">
            <i />
            Developer workspace
          </span>

          <h1>
            Welcome back
            {isLoaded && name ? (
              <>
                , <em>{name}</em>
              </>
            ) : null}
            .
          </h1>

          <p>
            {hasProject
              ? "Explore your architecture and understand the impact of your next change."
              : "Import your first Java repository to start exploring dependencies."}
          </p>
        </div>

        <button
          className="db-primary"
          disabled={busy}
          onClick={() => navigate("repositories")}
        >
          <span className="db-plus">+</span>
          Import repository
        </button>
      </section>

      {/* Current repository */}

      {current && (
        <section className="db-current">
          <div className="db-current-info">
            <div className="db-current-icon">
              <Icon name="repositories" />
            </div>

            <div>
              <small>Active repository</small>
              <strong>{current.projectName}</strong>
            </div>
          </div>

          <button
            className="db-switch"
            disabled={busy}
            onClick={() => navigate("repositories")}
          >
            Switch repository
            <Icon name="chevron" />
          </button>
        </section>
      )}

      {/* Statistics */}

      <section className="db-metrics">
        {metrics.map((metric) => (
          <button
            key={metric.label}
            className={`db-metric db-${metric.color}`}
            disabled={
              busy ||
              (!hasProject &&
                metric.destination !== "repositories")
            }
            onClick={() => navigate(metric.destination)}
          >
            <div className="db-metric-top">
              <div className="db-icon">
                <Icon name={metric.icon} />
              </div>

              <span className="db-metric-arrow">
                <Icon name="arrow" />
              </span>
            </div>

            <strong className="db-metric-value">
              {!ready
                ? "—"
                : !hasProject &&
                    metric.destination !== "repositories"
                  ? "—"
                  : metric.value.toLocaleString()}
            </strong>

            <span className="db-metric-label">
              {metric.label}
            </span>

            <small>{metric.caption}</small>
          </button>
        ))}
      </section>

      {/* Primary dashboard content */}

      {hasProject ? (
        <>
          <section className="db-main-grid">
            <div className="db-panel">
              <div className="db-panel-header">
                <div>
                  <h2>
                    <Icon name="explorer" />
                    Architecture spotlight
                  </h2>

                  <p>
                    Explore the most depended-on classes
                    in your repository.
                  </p>
                </div>
              </div>

              {ready ? (
                <ArchitecturePreview
                  key={current?.id}
                  directory={directory}
                  dependents={dependents}
                  busy={busy}
                  focus={focus}
                />
              ) : (
                <div className="db-empty" role="status">
                  {busy ? (
                    <>
                      <div className="db-spinner" />
                      <p>Loading dependency graph…</p>
                    </>
                  ) : (
                    <p>Dependency graph unavailable.</p>
                  )}
                </div>
              )}
            </div>

            {/* Quick actions */}

            <div className="db-panel db-quick-panel">
              <div className="db-panel-header">
                <div>
                  <h2>
                    <Icon name="dashboard" />
                    Quick actions
                  </h2>

                  <p>Jump into your analysis tools.</p>
                </div>
              </div>

              <div className="db-actions">
                {actions.map((action) => (
                  <button
                    type="button"
                    key={action.title}
                    className={`db-action db-${action.color}`}
                    disabled={busy}
                    onClick={() =>
                      navigate(action.destination)
                    }
                  >
                    <div className="db-icon">
                      <Icon name={action.icon} />
                    </div>

                    <div className="db-action-copy">
                      <strong>{action.title}</strong>

                      <span>{action.description}</span>
                    </div>

                    <Icon name="chevron" />
                  </button>
                ))}
              </div>
            </div>
          </section>
        </>
      ) : ready ? (
        <section className="db-onboarding">
          <div className="db-onboarding-icon">
            <Icon name="explorer" />
          </div>

          <h2>Your architecture starts here.</h2>

          <p>
            Import a public GitHub repository containing
            Java source code to reconstruct its dependencies
            and explore potential change impacts.
          </p>

          <div className="db-onboarding-actions">
            <button
              className="db-primary"
              onClick={() => navigate("repositories")}
            >
              Import repository
              <Icon name="arrow" />
            </button>

            <button
              className="db-secondary"
              onClick={() => navigate("guide")}
            >
              Explore demo
            </button>
          </div>
        </section>
      ) : null}

      {/* Recent activity */}

      <section className="db-bottom-grid">
        <div className="db-panel">
          <div className="db-panel-header">
            <div>
              <h2>
                <Icon name="repositories" />
                Recent repositories
              </h2>

              <p>Your most recently imported projects.</p>
            </div>

            <button
              className="db-link"
              onClick={() => navigate("repositories")}
            >
              View all
              <Icon name="chevron" />
            </button>
          </div>

          <div className="db-repositories">
            {projects.slice(0, 5).map((project) => (
              <button
                key={project.id}
                type="button"
                className="db-repository"
                disabled={busy}
                onClick={() =>
                  open(project.id, "overview")
                }
              >
                <span className="db-repo-icon">
                  <Icon name="repositories" />
                </span>

                <div className="db-repo-name">
                  <strong>{project.projectName}</strong>

                  {current?.id === project.id && (
                    <small>Active repository</small>
                  )}
                </div>

                <Icon name="arrow" />
              </button>
            ))}

            {!projects.length && (
              <div className="db-empty db-small-empty">
                <Icon name="repositories" />

                <p>
                  {busy
                    ? "Loading repositories…"
                    : ready
                      ? "No repositories imported yet."
                      : "Repository list unavailable."}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="db-panel">
          <div className="db-panel-header">
            <div>
              <h2>
                <Icon name="impact" />
                Recent impact analyses
              </h2>

              <p>Results from your current session.</p>
            </div>
          </div>

          <div className="db-history">
            {history.length ? (
              history.map((item, i) => (
                <div
                  key={`${item.project}-${item.target}-${i}`}
                  className="db-history-row"
                >
                  <div className="db-history-icon">
                    <Icon name="impact" />
                  </div>

                  <div className="db-history-copy">
                    <strong>{shortName(item.target)}</strong>
                    <small>{item.project}</small>
                  </div>

                  <div className="db-history-count">
                    <strong>{item.count}</strong>
                    <small>Affected</small>
                  </div>
                </div>
              ))
            ) : (
              <div className="db-empty db-small-empty">
                <Icon name="impact" />

                <h3>No analyses this session</h3>

                <p>
                  Run a change impact analysis to see
                  your results here.
                </p>

                {hasProject && (
                  <button
                    className="db-link"
                    disabled={busy}
                    onClick={() => navigate("impact")}
                  >
                    Analyze a change
                    <Icon name="arrow" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Footer */}

      <footer className="db-footer">
        <span>
          ImpactGraph · Java Microservice Intelligence
        </span>

        <div>
          <button onClick={() => navigate("guide")}>
            How it works
          </button>

          <button onClick={() => navigate("docs")}>
            Documentation
          </button>
        </div>
      </footer>
    </article>
  );
}