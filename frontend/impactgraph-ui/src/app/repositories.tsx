"use client";

import { useState } from "react";
import { DeleteProject } from "./delete-project";
import { Icon } from "./workspace";
import "./repositories.css";

type Repository = {
  id: number;
  projectName: string;
  projectPath?: string;
  language?: string;
  status?: string;
};

type Props = {
  projects: Repository[];
  activeProjectId: number | null;

  repoUrl: string;
  setRepoUrl: (value: string) => void;

  repoFilter: string;
  setRepoFilter: (value: string) => void;

  repoError: string;
  removedNotice: string;

  loadingProjects: boolean;
  repoScanning: boolean;
  busy: boolean;
  listError: string;

  apiBase: string;

  onImport: () => Promise<void>;

  onOpen: (
    id: number,
    destination: "overview" | "explorer" | "changes"
  ) => void;

  onRemove: (project: Repository) => void;
};

const colors = [
  "#b69aff",
  "#75c8ff",
  "#65dbb4",
  "#f6b66f",
  "#ee91c7",
  "#8d9fff",
];

function getInitials(name: string) {
  const words = name.split(/[-_.\s]+/).filter(Boolean);

  if (words.length >= 2) {
    return (
      words[0].charAt(0) + words[1].charAt(0)
    ).toUpperCase();
  }

  return name.slice(0, 2).toUpperCase();
}

function GitHubIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 .7a11.5 11.5 0 0 0-3.64 22.41c.58.11.79-.25.79-.55v-2.15c-3.21.7-3.89-1.36-3.89-1.36-.52-1.34-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.95.11-.74.41-1.25.74-1.54-2.56-.29-5.26-1.28-5.26-5.7 0-1.26.45-2.29 1.19-3.1-.12-.29-.51-1.47.11-3.06 0 0 .97-.31 3.17 1.18a10.97 10.97 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.59.23 2.77.11 3.06.74.81 1.19 1.84 1.19 3.1 0 4.43-2.7 5.41-5.28 5.7.42.36.79 1.06.79 2.14v3.16c0 .31.21.67.8.55A11.5 11.5 0 0 0 12 .7Z" />
    </svg>
  );
}

function LayoutIcon({ grid }: { grid: boolean }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path
        d={
          grid
            ? "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z"
            : "M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1"
        }
      />
    </svg>
  );
}

export function Repositories({
  projects,
  activeProjectId,
  repoUrl,
  setRepoUrl,
  repoFilter,
  setRepoFilter,
  repoError,
  removedNotice,
  loadingProjects,
  repoScanning,
  busy,
  listError,
  apiBase,
  onImport,
  onOpen,
  onRemove,
}: Props) {
  const [layout, setLayout] = useState<"grid" | "list">("grid");

  const [sort, setSort] = useState("newest");
  const [filter, setFilter] = useState("all");

  const visibleProjects = projects
    .filter((project) =>
      project.projectName
        .toLowerCase()
        .includes(repoFilter.trim().toLowerCase())
    )
    .filter((project) =>
      filter === "current"
        ? project.id === activeProjectId
        : true
    )
    .sort((a, b) => {
      if (sort === "az") {
        return a.projectName.localeCompare(b.projectName);
      }

      if (sort === "za") {
        return b.projectName.localeCompare(a.projectName);
      }

      if (sort === "oldest") {
        return a.id - b.id;
      }

      return b.id - a.id;
    });

  function clearFilters() {
    setRepoFilter("");
    setFilter("all");
  }

  return (
    <div className="igr-root">
      {/* GitHub import */}

      <section className="igr-import">
        <div className="igr-import-decoration" aria-hidden="true" />

        <div className="igr-import-heading">
          <div className="igr-github-icon">
            <GitHubIcon />
          </div>

          <div>
            <h2>Import from GitHub</h2>

            <p>
              Connect a public Java repository to explore its
              architecture and dependencies.
            </p>
          </div>
        </div>

        <form
          className="igr-form"
          onSubmit={(event) => {
            event.preventDefault();

            if (!busy && !listError) {
              void onImport();
            }
          }}
        >
          <div className="igr-url">
            <Icon name="source" />

            <input
              id="repo-url"
              type="url"
              required
              aria-label="Public GitHub repository URL"
              placeholder="https://github.com/owner/repository"
              value={repoUrl}
              disabled={repoScanning}
              onChange={(event) => setRepoUrl(event.target.value)}
            />
          </div>

          <button
            type="submit"
            className="igr-import-button"
            disabled={busy || !!listError}
          >
            {repoScanning ? (
              <>
                <span className="igr-spinner" />
                Importing…
              </>
            ) : (
              <>
                Import repository
                <Icon name="arrow" />
              </>
            )}
          </button>
        </form>

        {repoError && (
          <p className="igr-import-error" role="alert">
            {repoError}
          </p>
        )}

        <div className="igr-import-note">
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 3L3 7V12C3 17 7 20 12 22C17 20 21 17 21 12V7L12 3Z" />
            <path d="M8 12L11 15L16 9" />
          </svg>

          Static analysis only. Imported source code is never executed.
        </div>
      </section>

      {/* Repository collection */}

      <section className="igr-collection">
        <div className="igr-heading">
          <div className="igr-heading-title">
            <h2>Your repositories</h2>

            {!loadingProjects && !listError && (
              <span className="igr-count">
                {projects.length}
              </span>
            )}
          </div>

          <div
            className="igr-layout-switch"
            role="group"
            aria-label="Repository layout"
          >
            <button
              type="button"
              aria-label="Grid view"
              aria-pressed={layout === "grid"}
              title="Grid view"
              onClick={() => setLayout("grid")}
            >
              <LayoutIcon grid />
            </button>

            <button
              type="button"
              aria-label="List view"
              aria-pressed={layout === "list"}
              title="List view"
              onClick={() => setLayout("list")}
            >
              <LayoutIcon grid={false} />
            </button>
          </div>
        </div>

        {/* Search and filters */}

        <div className="igr-toolbar">
          <div className="igr-search">
            <Icon name="search" />

            <input
              aria-label="Search repositories"
              placeholder="Search repositories..."
              value={repoFilter}
              onChange={(event) =>
                setRepoFilter(event.target.value)
              }
            />

            {repoFilter && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setRepoFilter("")}
              >
                ×
              </button>
            )}
          </div>

          <select
            aria-label="Filter repositories"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="all">All repositories</option>
            <option value="current">Current project</option>
          </select>

          <select
            aria-label="Sort repositories"
            value={sort}
            onChange={(event) => setSort(event.target.value)}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="az">Name A–Z</option>
            <option value="za">Name Z–A</option>
          </select>
        </div>

        {removedNotice && (
          <div className="igr-success" role="status">
            {removedNotice}
          </div>
        )}

        {/* Loading state */}

        {loadingProjects && !projects.length && (
          <div className="igr-grid" aria-hidden="true">
            {Array.from({ length: 6 }, (_, index) => (
              <div
                key={index}
                className="igr-skeleton"
              />
            ))}
          </div>
        )}

        {/* Repository cards */}

        <div
          className={`igr-grid ${
            layout === "list" ? "igr-list" : ""
          }`}
        >
          {visibleProjects.map((project) => {
            const current = project.id === activeProjectId;

            const color = colors[project.id % colors.length];

            return (
              <article
                key={project.id}
                className={`igr-card ${
                  current ? "igr-current" : ""
                }`}
              >
                <div className="igr-card-top">
                  <div
                    className="igr-avatar"
                    style={{
                      background: `${color}15`,
                      color,
                      borderColor: `${color}35`,
                    }}
                  >
                    {getInitials(project.projectName)}
                  </div>

                  <div className="igr-card-tools">
                    {current && (
                      <span className="igr-current-label">
                        <i />
                        Current
                      </span>
                    )}

                    <DeleteProject
                      project={project}
                      current={current}
                      disabled={busy || !!listError}
                      apiBase={apiBase}
                      onRemoved={() => onRemove(project)}
                    />
                  </div>
                </div>

                <div className="igr-card-body">
                  <button
                    type="button"
                    className="igr-name"
                    disabled={busy}
                    title={project.projectName}
                    onClick={() => onOpen(project.id, "overview")}
                  >
                    {project.projectName}
                  </button>

                  <div className="igr-meta">
                    {project.language && (
                      <span className="igr-language">
                        <i />
                        {project.language}
                      </span>
                    )}

                    {project.status && (
                      <span className="igr-status">
                        {project.status
                          .replaceAll("_", " ")
                          .toLowerCase()}
                      </span>
                    )}

                    {!project.language && !project.status && (
                      <span>Imported repository</span>
                    )}
                  </div>
                </div>

                <div className="igr-card-actions">
                  <button
                    type="button"
                    className="igr-open"
                    disabled={busy}
                    onClick={() => onOpen(project.id, "overview")}
                  >
                    Open project
                    <Icon name="arrow" />
                  </button>

                  <div className="igr-quick-actions">
                    <button
                      type="button"
                      disabled={busy}
                      title="Dependency explorer"
                      aria-label={`Explore dependencies of ${project.projectName}`}
                      onClick={() => onOpen(project.id, "explorer")}
                    >
                      <Icon name="explorer" />
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      title="Change Intelligence"
                      aria-label={`Compare revisions of ${project.projectName}`}
                      onClick={() => onOpen(project.id, "changes")}
                    >
                      <Icon name="changes" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Empty state */}

        {!loadingProjects &&
          !listError &&
          !visibleProjects.length && (
            <div className="igr-empty">
              <div className="igr-empty-icon">
                <Icon
                  name={projects.length ? "search" : "repositories"}
                />
              </div>

              <h3>
                {projects.length
                  ? "No matching repositories"
                  : "Your workspace is ready"}
              </h3>

              <p>
                {projects.length
                  ? "Try another repository name or clear your filters."
                  : "Import your first Java repository to start tracing dependencies."}
              </p>

              <button
                type="button"
                onClick={() => {
                  if (projects.length) {
                    clearFilters();
                  } else {
                    document.getElementById("repo-url")?.focus();
                  }
                }}
              >
                {projects.length
                  ? "Clear filters"
                  : "Import your first repository"}
              </button>
            </div>
          )}

        {!loadingProjects &&
          !listError &&
          projects.length > 0 && (
            <div className="igr-result-count" role="status">
              Showing {visibleProjects.length} of {projects.length}{" "}
              {projects.length === 1 ? "repository" : "repositories"}
            </div>
          )}
      </section>
    </div>
  );
}