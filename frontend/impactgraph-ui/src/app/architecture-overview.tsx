"use client";

import { useMemo, useState } from "react";
import "./architecture-overview.css";

type Relations = ReadonlyMap<string, readonly { peer: string }[]>;
type Props = {
  directory: readonly string[];
  dependencies: Relations;
  dependents: Relations;
  links: number;
  busy: boolean;
  focus: (id: string) => void;
  analyze: (id: string) => void;
};

const pageSize = 10;
const palette = [
  "#b59aff",
  "#69d4ee",
  "#72dbb6",
  "#ffc27b",
  "#ec9dcb",
  "#909cf8",
  "#79849d",
];
const short = (id: string) => id.slice(id.lastIndexOf(".") + 1);
const count = (map: Relations, id: string) => map.get(id)?.length ?? 0;

export function ArchitectureOverview({
  directory,
  dependencies,
  dependents,
  links,
  busy,
  focus,
  analyze,
}: Props) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [mode, setMode] = useState("incoming");
  const [page, setPage] = useState(0);

  const graph = useMemo(() => {
    const groups = new Map<string, number>();
    const classes = directory.map((id) => {
      const pkg = id.includes(".")
        ? id.slice(0, id.lastIndexOf("."))
        : "(unqualified)";
      groups.set(pkg, (groups.get(pkg) ?? 0) + 1);
      return {
        id,
        pkg,
        uses: count(dependencies, id),
        users: count(dependents, id),
      };
    });
    const packages = [...groups].sort(
      ([a, x], [b, y]) => y - x || a.localeCompare(b),
    );
    const bars = packages.slice(0, 6);
    if (packages.length > 6)
      bars.push([
        "Other packages",
        packages.slice(6).reduce((sum, item) => sum + item[1], 0),
      ]);
    return { classes, packages, bars };
  }, [directory, dependencies, dependents]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return graph.classes
      .filter(
        (row) =>
          (!group || row.pkg === group) && row.id.toLowerCase().includes(q),
      )
      .sort(
        (a, b) =>
          (mode === "incoming"
            ? b.users - a.users
            : mode === "outgoing"
              ? b.uses - a.uses
              : 0) ||
          short(a.id).localeCompare(short(b.id)) ||
          a.id.localeCompare(b.id),
      );
  }, [graph, group, query, mode]);

  const total = directory.length;
  const users = graph.classes.filter((row) => row.users > 0).length;
  const isolated = graph.classes.filter(
    (row) => !row.users && !row.uses,
  ).length;
  const last = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
  const current = Math.min(page, last);
  const start = current * pageSize;
  const metrics = [
    ["Classes", total, "In the saved graph"],
    ["Dependencies", links, "Directed links"],
    ["Referenced classes", users, "With incoming links"],
    ["Isolated classes", isolated, "No recorded links"],
  ] as const;
  const top = directory[0];
  const maximum = top ? graph.classes[0].users : 0;
  const leaders = graph.classes.filter((row) => row.users > 0).slice(0, 5);

  function reset() {
    setQuery("");
    setGroup("");
    setPage(0);
  }
  function choose(pkg: string) {
    setGroup(pkg);
    setPage(0);
    setQuery("");
  }

  return (
    <div className="iga">
      <div className="iga-metrics">
        {metrics.map(([label, value, hint], i) => (
          <div key={label}>
            <span>
              <i style={{ background: palette[i] }} />
              {label}
            </span>
            <strong>{value.toLocaleString()}</strong>
            <small>{hint}</small>
          </div>
        ))}
      </div>

      <div className="iga-insights">
        <section>
          <h2>
            Package distribution <small>{graph.packages.length} groups</small>
          </h2>
          <p>
            Grouped by class ID prefix. Select a package to filter the
            directory.
          </p>
          {total > 0 ? (
            <>
              <div className="iga-strip" aria-hidden="true">
                {graph.bars.map(([pkg, n], i) => (
                  <span key={pkg} style={{ flex: n, background: palette[i] }} />
                ))}
              </div>
              {graph.bars.map(([pkg, n], i) => {
                const label = (
                  <>
                    <i style={{ background: palette[i] }} />
                    <span title={pkg}>{pkg}</span>
                    <b>{n}</b>
                    <small>{((100 * n) / total).toFixed(1)}%</small>
                  </>
                );
                return i === 6 ? (
                  <div className="iga-package" key={pkg}>
                    {label}
                  </div>
                ) : (
                  <button
                    key={pkg}
                    type="button"
                    className="iga-package"
                    aria-pressed={group === pkg}
                    onClick={() => choose(group === pkg ? "" : pkg)}
                  >
                    {label}
                  </button>
                );
              })}
            </>
          ) : (
            <p>
              No classes available. Rescan the project to refresh the graph.
            </p>
          )}
        </section>

        <section>
          <h2>Most referenced classes</h2>
          <p>Ranked by distinct direct dependents across the repository.</p>
          {leaders.length ? (
            leaders.map(({ id, users }) => (
              <button
                type="button"
                className="iga-leader"
                key={id}
                title={id}
                disabled={busy}
                onClick={() => focus(id)}
                aria-label={`Explore ${id}, used by ${users} classes`}
              >
                <span>{short(id)}</span>
                <b>{users}</b>
                <span className="iga-meter">
                  <span style={{ width: (100 * users) / maximum + "%" }} />
                </span>
              </button>
            ))
          ) : (
            <p>No incoming links recorded.</p>
          )}
        </section>
      </div>

      <section>
        <h2>
          Class directory{" "}
          <small role="status">
            {matches.length.toLocaleString()} of {total.toLocaleString()}
          </small>
        </h2>
        <div className="iga-tools">
          <input
            type="search"
            aria-label="Search class or package"
            placeholder="Find a class or package…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !busy &&
                matches.length &&
                !e.nativeEvent.isComposing
              )
                focus(matches[0].id);
            }}
          />
          <select
            aria-label="Package"
            value={group}
            onChange={(e) => {
              setGroup(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All packages</option>
            {graph.packages.map(([pkg]) => (
              <option key={pkg} value={pkg}>
                {pkg}
              </option>
            ))}
          </select>
          <select
            aria-label="Sort classes"
            value={mode}
            onChange={(e) => {
              setMode(e.target.value);
              setPage(0);
            }}
          >
            <option value="incoming">Most used by others</option>
            <option value="outgoing">Most dependencies</option>
            <option value="name">Class name A–Z</option>
          </select>
        </div>
        <div className="iga-line iga-head">
          <span>Class / package</span>
          <span>Uses</span>
          <span>Used by</span>
          <span>Action</span>
        </div>
        {matches
          .slice(start, start + pageSize)
          .map(({ id, pkg, uses, users }) => (
            <div className="iga-line" key={id}>
              <button
                type="button"
                className="iga-class"
                disabled={busy}
                title={"Explore " + id}
                onClick={() => focus(id)}
              >
                <strong>{short(id)}</strong>
                <small>{pkg}</small>
              </button>
              <span>
                <small>Uses </small>
                {uses}
              </span>
              <span>
                <small>Used by </small>
                {users}
              </span>
              <button
                className="iga-action"
                type="button"
                disabled={busy}
                aria-label={"Analyze impact of " + id}
                onClick={() => analyze(id)}
              >
                Impact →
              </button>
            </div>
          ))}
        {!matches.length && (
          <p>
            {total ? "No matching classes. " : "No classes in this graph."}
            {(query || group) && (
              <button type="button" className="iga-action" onClick={reset}>
                Clear filters
              </button>
            )}
          </p>
        )}
        {!!matches.length && (
          <div className="iga-pages">
            <small>
              {start + 1}–{Math.min(start + pageSize, matches.length)} of{" "}
              {matches.length}
            </small>
            <button
              type="button"
              disabled={!current}
              onClick={() => setPage(current - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={current >= last}
              onClick={() => setPage(current + 1)}
            >
              Next
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
