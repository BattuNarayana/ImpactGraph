"use client";

import { ImpactLogo } from "./impact-logo";
import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { useRef, type ReactNode } from "react";
import "./workspace-shell.css";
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
    label: "Workspace",
    items: ["dashboard", "repositories"],
  },
  {
    label: "Analysis",
    items: [
      "overview",
      "explorer",
      "impact",
      "changes",
    ],
  },
  {
    label: "Resources",
    items: ["guide", "docs", "about"],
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
  const drawer = useRef<HTMLDialogElement>(null);

  function openView(nextView: View) {
    drawer.current?.close();
    navigate(nextView);
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  const isGeneral = ["dashboard", "about", "guide"].includes(view);
  const isResource = view === "docs";

  const parentView: View = isGeneral
    ? "dashboard"
    : isResource
      ? "docs"
      : view === "repositories" || project === "Workspace"
        ? "repositories"
        : "overview";

  function sidebarContent(mobile = false) {
    return (
      <>
        <div className="igs-brand-row">
          <Link
  href="/"
  className="igs-brand"
  aria-label="ImpactGraph home"
  title="ImpactGraph home"
>
  <ImpactLogo
    size={collapsed && !mobile ? 38 : 34}
    variant={collapsed && !mobile ? "mark" : "compact"}
    motion="static"
    decorative
  />
</Link>

          {mobile && (
            <button
              type="button"
              className="igs-icon-button"
              aria-label="Close navigation"
              onClick={() => drawer.current?.close()}
            >
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          )}
        </div>

        <nav className="igs-navigation" aria-label="Main navigation">
          {navigationGroups.map((group) => (
            <section
              key={group.label}
              className="igs-group"
              aria-label={group.label}
            >
              <h2>{group.label}</h2>

              <div className="igs-items">
                {group.items.map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={`igs-item ${
                      view === key ? "igs-active" : ""
                    }`}
                    aria-label={views[key]}
                    aria-current={view === key ? "page" : undefined}
                    title={views[key]}
                    onClick={() => openView(key)}
                  >
                    <span className="igs-item-icon">
                      <Icon name={key} />
                    </span>

                    <span className="igs-item-text">
                      {views[key]}
                    </span>

                    {view === key && (
                      <span
                        className="igs-active-dot"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </nav>

        <div className="igs-sidebar-footer">
          <Link
            href="/"
            className="igs-item"
            title="Back to home"
            aria-label="Back to home"
          >
            <span className="igs-item-icon">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 11L12 3L21 11V21H15V14H9V21H3Z" />
              </svg>
            </span>

            <span className="igs-item-text">
              Back to home
            </span>
          </Link>
        </div>
      </>
    );
  }

  return (
    <div
      className={`workspace igs-shell ${
        collapsed ? "compact igs-collapsed" : ""
      }`}
    >
      <aside className="igs-sidebar">
        {sidebarContent()}
      </aside>

      <dialog
        ref={drawer}
        className="igs-drawer"
        aria-label="Workspace navigation"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            drawer.current?.close();
          }
        }}
      >
        <div className="igs-drawer-content">
          {sidebarContent(true)}
        </div>
      </dialog>

      <main className="work igs-main">
        <header className="igs-header">
          <div className="igs-header-left">
            <button
              type="button"
              className="igs-icon-button igs-desktop-toggle"
              aria-label={
                collapsed ? "Expand sidebar" : "Collapse sidebar"
              }
              title={
                collapsed ? "Expand sidebar" : "Collapse sidebar"
              }
              aria-expanded={!collapsed}
              onClick={toggle}
            >
              <Icon name={collapsed ? "expand" : "collapse"} />
            </button>

            <button
              type="button"
              className="igs-icon-button igs-mobile-toggle"
              aria-label="Open navigation"
              onClick={() => drawer.current?.showModal()}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M4 6H20M4 12H20M4 18H20" />
              </svg>
            </button>

            <span className="igs-divider" />

            <nav className="igs-breadcrumb" aria-label="Breadcrumb">
              <button
                type="button"
                className="igs-project"
                onClick={() => openView(parentView)}
                title={project}
              >
                <Icon
                  name={
                    isGeneral
                      ? "dashboard"
                      : isResource
                        ? "docs"
                        : "repositories"
                  }
                />

                <span>{project}</span>
              </button>

              <span className="igs-chevron">
                <Icon name="chevron" />
              </span>

              <strong aria-current="page">
                {views[view]}
              </strong>
            </nav>
          </div>

          <div className="igs-header-right">
            <Link
              href="/"
              className="igs-home-link"
              aria-label="Return to ImpactGraph home"
              title="Return to home"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 11L12 3L21 11V21H15V14H9V21H3Z" />
              </svg>

              <span>Home</span>
            </Link>

            <span className="igs-divider" />

            <div className="igs-profile">
              <UserButton />
            </div>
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
