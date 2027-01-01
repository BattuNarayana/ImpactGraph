
import ImpactHomeLink from "next/link";
import { UserButton } from "@clerk/nextjs";
import type { ReactNode } from "react";

const icons = {
  dashboard:
    "M3 3h7v9H3z M14 3h7v5h-7z M14 12h7v9h-7z M3 16h7v5H3z",

  about:
    "M12 11v6 M12 7h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0",

  guide:
    "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M10 8l6 4-6 4z",

  docs:
    "M4 19V5a2 2 0 0 1 2-2h14v18H6a2 2 0 0 1 0-4h14 M8 7h8 M8 11h6",

  brand:
    "M12 2l4 2.3v4.6L12 11 8 8.9V4.3z M5 13l4 2.3v4.4L5 22l-4-2.3v-4.4z M19 13l4 2.3v4.4L19 22l-4-2.3v-4.4z M10 10l-3 4 M14 10l3 4 M9 17h6",

  repositories:
    "M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10H3z",

  overview:
    "M12 3l9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5",

  explorer:
    "M3 9h6v6H3z M15 3h6v6h-6z M15 15h6v6h-6z M9 12h3 M12 6v12 M12 6h3 M12 18h3",

  impact:
    "M2 12h5l3-8 4 16 3-8h5",

  changes:
    "M6 8v8 M18 8v2a6 6 0 0 1-6 6H6 M6 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M18 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M6 16a3 3 0 1 0 0 6 3 3 0 0 0 0-6",

  collapse:
    "M3 4h18v16H3z M9 4v16 M16 9l-3 3 3 3",

  expand:
    "M3 4h18v16H3z M9 4v16 M13 9l3 3-3 3",

  search:
    "M15 15l5 5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0",

  arrow:
    "M5 12h14 M13 6l6 6-6 6",

  chevron:
    "M9 6l6 6-6 6",

  source:
    "M8 6l-6 6 6 6 M16 6l6 6-6 6 M14 3l-4 18",

  database:
    "M3 6c0-2 4-4 9-4s9 2 9 4-4 4-9 4-9-2-9-4z M3 6v6c0 2 4 4 9 4s9-2 9-4V6 M3 12v6c0 2 4 4 9 4s9-2 9-4v-6",
} as const;

export function Icon({
  name,
}: {
  name: keyof typeof icons;
}) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={icons[name]} />
    </svg>
  );
}

export const views = {
  dashboard: "Dashboard",
  about: "About",
  guide: "How it works",
  docs: "Documentation",
  repositories: "Repositories",
  overview: "Architecture overview",
  explorer: "Dependency explorer",
  impact: "Change impact",
  changes: "Change Intelligence",
} as const;

export type View = keyof typeof views;

const navigationGroups = [
  {
    label: "General",
    items: ["dashboard", "about", "guide"],
  },
  {
    label: "Workspace",
    items: [
      "repositories",
      "overview",
      "explorer",
      "impact",
      "changes",
    ],
  },
  {
    label: "Resources",
    items: ["docs"],
  },
] as const;

type WorkspaceProps = {
  view: View;
  navigate: (view: View) => void;
  collapsed: boolean;
  toggle: () => void;
  project: string;
  children: ReactNode;
};

export function Workspace({
  view,
  navigate,
  collapsed,
  toggle,
  project,
  children,
}: WorkspaceProps) {
  function openView(nextView: View) {
    navigate(nextView);
    window.scrollTo(0, 0);
  }

  return (
    <div
      className={`workspace ${collapsed ? "compact" : ""}`}
    >
      <aside className="rail">
        <div className="rail-header">
          <button
  type="button"
  className="brand"
  title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
  aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
  aria-expanded={!collapsed}
  onClick={toggle}
>
            <span className="mark">
              <Icon name="brand" />
            </span>

            <div className="brand-copy">
              <strong>ImpactGraph</strong>
              <small>Software Intelligence</small>
            </div>
          </button>
        </div>

        <div className="rail-separator" />

        <nav
          className="rail-navigation"
          aria-label="Workspace navigation"
        >
          {navigationGroups.map((group) => (
            <section
              key={group.label}
              className="nav-group"
              aria-label={group.label}
            >
              <h2>{group.label}</h2>

              <div className="nav-items">
                {group.items.map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={`nav-item ${
                      view === key ? "active" : ""
                    }`}
                    aria-label={views[key]}
                    title={views[key]}
                    aria-current={
                      view === key ? "page" : undefined
                    }
                    onClick={() => openView(key)}
                  >
                    <span className="nav-icon">
                      <Icon name={key} />
                    </span>

                    <span className="nav-label">
                      {views[key]}
                    </span>

                    {view === key && (
                      <i
                        className="nav-active-indicator"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </nav>

        <div className="rail-footer">
          <div className="rail-separator" />


        </div>
      </aside>

      <main className="work">
        <header className="crumb workspace-header">
          <nav className="breadcrumb" aria-label="Breadcrumb navigation">
  <ImpactHomeLink href="/" data-ig-home="" aria-label="Back to ImpactGraph home" title="Back to home"
    style={{display:"inline-flex",alignItems:"center",gap:5,flexShrink:0,padding:"6px 9px",border:"1px solid #b7a3ff55",borderRadius:8,color:"#cbbaff",fontSize:13,textDecoration:"none"}}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 11 12 3l9 8v10h-6v-7H9v7H3Z"/></svg>
    <span className="hidden sm:inline">Home</span>
  </ImpactHomeLink>
  <button
    type="button"
    className="breadcrumb-link breadcrumb-icon"
    title="Back to repositories"
    aria-label="Back to repositories"
    onClick={() => openView("repositories")}
  >
    <Icon name="repositories" />
  </button>

  <button
    type="button"
    className="breadcrumb-link breadcrumb-project"
    title={`Open ${project}`}
    onClick={() =>
      openView(
        project === "General"
          ? "dashboard"
          : project === "Resources"
          ? "docs"
          : project === "Workspace"
          ? "repositories"
          : "overview"
      )
    }
  >
    {project}
  </button>

  <span
    className="breadcrumb-divider"
    aria-hidden="true"
  >
    <Icon name="chevron" />
  </span>

  <strong
    className="breadcrumb-current"
    aria-current="page"
  >
    {views[view]}
  </strong>
</nav>

          <div className="workspace-header-end">
            <span className="workspace-context-label">
              <Icon name="source" />
              <span>Developer Workspace</span>
            </span>
          </div>
          <div style={{ display: "flex", flexShrink: 0, marginInlineStart: 10 }}>
            <UserButton />
          </div>
        </header>

        {children}
      </main>
    </div>
  );
}

export function Metric({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div className="metric">
      <div className="metric-heading">
        <span>{label}</span>
      </div>

      <strong className="metric-value">
        {value.toLocaleString()}
      </strong>
    </div>
  );
}
