import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  Background,
  Controls,
  MarkerType,
  Position,
  ReactFlow,
} from "@xyflow/react";
import { appendHistory } from "@/lib/revision-history";
import { filterPriorities } from "@/lib/risk-filter";
import { TestPrioritization } from "./test-prioritization";
import "./changes.css";
import "./coverage.css";
import "./propagation-theme.css";

type Commit = {
  hash: string;
  author: string;
  timestamp: string;
  message: string;
};
type History = {
  branches: { name: string; hash: string }[];
  commits: Commit[];
  shallow: boolean;
  more: boolean;
};
type Saved = { base: string; target: string; created: string };
type Change = {
  origin: number;
  kind: string;
  before: string;
  after: string;
  service: string;
  member: string;
  oldSource: string;
  newSource: string;
  consequence: string;
};
type Edge = {
  from: string;
  to: string;
  kind: string;
  detail: string;
  source: string;
};
type Evidence = {
  origin: number;
  revision: string;
  classification: string;
  distance: number;
  path: Edge[];
  incoming: number;
  outgoing: number;
  assessment: string;
};
type Impact = { component: string; service: string; evidence: Evidence[] };
type Finding = {
  impactIndex: number;
  evidenceIndex: number;
  origin: number;
  revision: string;
  originCount: number;
  priority: string;
  severity: string;
  severityPoints: number;
  exposurePoints: number;
  direct: boolean;
  endpoint: boolean;
  quality: string;
};
type RiskSummary = {
  version: number;
  total: number;
  limitedCoverage: boolean;
  newReferences: number;
  findings: Finding[];
  matching?: number;
  retained?: number;
  omitted?: number;
  truncated?: boolean;
  preExisting?: number;
  noLongerObserved?: number;
  invalidPaths?: number;
  invalidReferences?: number;
  excludedEvidence?: Record<number, number[]>;
};
type Result = Saved & {
  risk?: RiskSummary;
  elapsedMs: number;
  before: Record<string, number>;
  after: Record<string, number>;
  files: { before: string; after: string; status: string }[];
  changes: Change[];
  relationships: { operation: string; edge: Edge }[];
  impacts: Impact[];
  warnings: string[];
  references: { status: string; reference: string; source: string }[];
};

async function read<T>(
  url: string,
  signal: AbortSignal,
  body?: object,
): Promise<T> {
  const response = await fetch(url, {
    signal,
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw new Error(
      data?.message ||
        "Request failed (" +
          response.status +
          "). Check the backend and local Git history.",
    );
  return data;
}

function PathMap({
  item,
  report,
  initial = 0,
}: {
  item: Impact;
  report: Result;
  initial?: number;
}) {
  const excluded = new Set(
    report.risk?.excludedEvidence?.[report.impacts.indexOf(item)],
  );
  const choices = item.evidence.flatMap((entry, i) =>
    entry && !excluded.has(i) ? [i] : [],
  );
  const [index, select] = useState(() =>
    choices.includes(initial) ? initial : choices[0],
  );
  const [step, inspect] = useState(0);
  const evidence = choices.includes(index) ? item.evidence[index] : undefined;
  const change = evidence ? report.changes[evidence.origin - 1] : undefined;
  const path = evidence?.path ?? [];
  if (!evidence || !change || !path.length || path.some((edge) => !edge))
    return (
      <p className="ci-empty">
        No dependency path available for this evidence record.
      </p>
    );
  const ids = [path[0].to, ...path.map((e) => e.from)];
  const nodes = ids.map((id, i) => ({
    id: String(i),
    position: { x: 0, y: i * 145 },
    sourcePosition: Position.Bottom,
    targetPosition: Position.Top,
    data: {
      label: (
        <div className="ci-path-label">
          <small>
            {i === 0
              ? "Change origin"
              : i === 1
                ? "Direct path step"
                : "Indirect path step"}{" "}
            · {i} {i === 1 ? "hop" : "hops"}
          </small>
          <span title={id}>{id.split("::").pop()?.split(".").pop()}</span>
        </div>
      ),
    },
    className: `ci-path-node ${i === 0 ? "origin" : i === 1 ? "direct" : "indirect"} ${i === step + 1 ? "inspected" : ""}`,
    style: { width: 245, overflowWrap: "anywhere" as const },
  }));
  const edges = path.map((e, i) => ({
    id: String(i),
    source: String(i),
    target: String(i + 1),
    label: e.kind,
    labelBgStyle: { fill: "var(--panel-elevated)" },
    labelStyle: { fill: "var(--ink)" },
    style: { stroke: i === 0 ? "#fbbf24" : "#38bdf8", strokeWidth: 1.8 },
    markerEnd: {
      type: MarkerType.ArrowClosed,
      color: i === 0 ? "#fbbf24" : "#38bdf8",
    },
  }));
  return (
    <div className="ci-inspector">
      <div className="ci-inspector-content">
        <h2>
          {item.service || "Project"} · {item.component}
        </h2>
        <label>
          Origin and revision
          <select
            className="w-full"
            value={index}
            onChange={(e) => {
              select(Number(e.target.value));
              inspect(0);
            }}
          >
            {choices.map((i) => {
              const v = item.evidence[i];
              return (
                <option key={i} value={i}>
                  #{v.origin} ·{" "}
                  {report.changes[v.origin - 1]?.kind ?? "Unknown change"} ·{" "}
                  {v.revision === report.base ? "base" : "target"} ·{" "}
                  {v.distance} hops
                </option>
              );
            })}
          </select>
        </label>
        <p className="path">
          {change.member || change.before || change.after}
          <br />
          {change.consequence}
        </p>
        <p>
          {evidence.assessment} · {evidence.classification} ·{" "}
          {evidence.distance} hops
        </p>
        <p>
          {evidence.incoming} incoming and {evidence.outgoing} outgoing
          relationships in this revision
        </p>
      </div>
      <div className="ci-graph">
        <ReactFlow
          key={index}
          nodes={nodes}
          edges={edges}
          fitView
          fitViewOptions={{ maxZoom: 1 }}
          onNodeClick={(_, n) => inspect(Math.max(0, Number(n.id) - 1))}
          nodesConnectable={false}
          nodesDraggable={false}
          minZoom={0.04}
        >
          <Controls showInteractive={false} />
          <Background color="var(--border)" />
        </ReactFlow>
      </div>
      <div className="ci-path-legend">
        <span className="origin">Change origin</span>
        <span className="direct">First hop</span>
        <span className="indirect">Later hops</span>
      </div>
      <div className="ci-inspector-content">
        <p className="ci-description">
          Arrows follow potential impact. Select a step for the underlying
          dependency.
        </p>
        <div className="cx-steps">
          <button
            className="secondary"
            disabled={step === 0}
            onClick={() => inspect(step - 1)}
          >
            Previous
          </button>
          <small aria-live="polite">
            Step {step + 1} of {path.length}
          </small>
          <button
            className="secondary"
            disabled={step === path.length - 1}
            onClick={() => inspect(step + 1)}
          >
            Next
          </button>
        </div>
        <div className="cx-links">
          {path.map((e, i) => (
            <button
              key={i}
              className="row"
              aria-pressed={step === i}
              onClick={() => inspect(i)}
            >
              {i + 1} · {e.kind} · {e.from}
            </button>
          ))}
        </div>
        <p className="ci-evidence-card">
          {path[step].from} depends on {path[step].to}
          <br />
          {path[step].detail}
          <br />
          {path[step].source}
        </p>
      </div>
    </div>
  );
}

function Coverage({ data }: { data: Result }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const keys = [
    ...new Set([...Object.keys(data.before), ...Object.keys(data.after)]),
  ];
  const labels: Record<string, string> = {
    files: "Files scanned",
    bytes: "Source size",
    parsed: "Parsed files",
    components: "Components",
    edges: "Dependencies",
    services: "Microservices",
    endpoints: "REST endpoints",
    communications: "Communications",
    resolved: "Fully resolved",
    partial: "Partially resolved",
    ambiguous: "Ambiguous",
    unresolved: "Unresolved communications",
  };
  const communicationKeys = ["resolved", "partial", "ambiguous", "unresolved"];
  const format = (k: string, v: number | undefined) =>
    v === undefined
      ? "—"
      : k === "bytes"
        ? `${(v / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} KiB`
        : v.toLocaleString();
  const groups = new Map<string, string[]>();
  for (const warning of data.warnings) {
    const match = warning.match(/^(Base|Target)\s*·\s*(.*)$/i);
    const message = match ? match[2] : warning;
    groups.set(message, [
      ...(groups.get(message) ?? []),
      match ? match[1] : "Report",
    ]);
  }
  const statuses = [...new Set(data.references.map((r) => r.status))].sort(
    (a, b) =>
      Number(a === "PRE_EXISTING") - Number(b === "PRE_EXISTING") ||
      a.localeCompare(b),
  );
  const filtered = data.references
    .filter(
      (r) =>
        (!status || r.status === status) &&
        `${r.reference} ${r.source} ${r.status}`
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(a.status === "PRE_EXISTING") -
        Number(b.status === "PRE_EXISTING"),
    );
  const pages = Math.max(1, Math.ceil(filtered.length / 10));
  const current = Math.min(page, pages - 1);
  return (
    <section className="ci-coverage">
      <div>
        <h2>Analysis coverage</h2>
        <p className="ci-description">
          Base → target · Scope and limitations of static analysis.
        </p>
      </div>
      <div className="ci-coverage-grid">
        {keys
          .filter((k) => !communicationKeys.includes(k))
          .map((k) => (
            <div className="ci-coverage-stat" key={k}>
              <span>{labels[k] ?? k}</span>
              <strong>{format(k, data.after[k])}</strong>
              <small>
                {data.before[k] !== undefined &&
                data.before[k] === data.after[k]
                  ? "Unchanged"
                  : `Base: ${format(k, data.before[k])}`}
              </small>
            </div>
          ))}
      </div>
      <section className="ci-evidence-card">
        <h2>Communication resolution</h2>
        <p className="ci-description">
          Resolution counts, not an accuracy score.
        </p>
        <div className="ci-resolution-grid">
          {communicationKeys
            .filter((k) => keys.includes(k))
            .map((k) => (
              <div key={k}>
                <span>{labels[k]}</span>
                <strong>
                  {format(k, data.before[k])} → {format(k, data.after[k])}
                </strong>
              </div>
            ))}
        </div>
        {(["Base", "Target"] as const).map((revision) => {
          const stats = revision === "Base" ? data.before : data.after;
          const total = communicationKeys.reduce(
            (sum, k) => sum + (stats[k] ?? 0),
            0,
          );
          return (
            <div key={revision}>
              <small>{revision}</small>
              {total > 0 ? (
                <div
                  className="ci-resolution-bar"
                  role="img"
                  aria-label={communicationKeys
                    .map((k) => `${labels[k]}: ${format(k, stats[k])}`)
                    .join(", ")}
                >
                  {communicationKeys.map((k) => (
                    <span
                      key={k}
                      className={k}
                      style={{ width: `${((stats[k] ?? 0) / total) * 100}%` }}
                    />
                  ))}
                </div>
              ) : (
                <p className="ci-description">
                  No communication resolution counts available.
                </p>
              )}
            </div>
          );
        })}
      </section>
      <details className="ci-diagnostic">
        <summary>
          Analysis notes{" "}
          <small>
            {data.warnings.length} notes · {groups.size} distinct messages
          </small>
        </summary>
        <div className="ci-diagnostic-body">
          {!groups.size && <p>No analysis notes reported.</p>}
          {[...groups].map(([message, revisions]) => (
            <div className="ci-evidence-card" key={message}>
              <strong>{[...new Set(revisions)].join(" & ")}</strong>
              <p>{message}</p>
            </div>
          ))}
        </div>
      </details>
      <details className="ci-diagnostic">
        <summary>
          Unbound references <small>{data.references.length} records</small>
        </summary>
        <div className="ci-diagnostic-body">
          <p className="ci-description">
            External library and Java types may appear here. An absent reference
            may have been removed or resolved. These records are not necessarily
            defects.
          </p>
          <div className="ci-reference-filters">
            <input
              aria-label="Search references"
              placeholder="Search component, type or source"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
            <select
              aria-label="Reference status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(0);
              }}
            >
              <option value="">All statuses</option>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {s.replace(/_/g, " ")} (
                  {data.references.filter((r) => r.status === s).length})
                </option>
              ))}
            </select>
          </div>
          <p className="ci-description">{filtered.length} matching records</p>
          {!filtered.length && (
            <p className="ci-empty">No matching references.</p>
          )}
          {filtered.slice(current * 10, current * 10 + 10).map((r, i) => (
            <details
              className="ci-reference"
              key={`${current}-${i}-${r.reference}`}
            >
              <summary>
                <span className="ci-reference-status">
                  {r.status.replace(/_/g, " ")}
                </span>
                <code>{r.reference}</code>
              </summary>
              <p>{r.source}</p>
            </details>
          ))}
          {filtered.length > 10 && (
            <div className="ci-pagination">
              <button
                className="secondary"
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
              >
                Previous
              </button>
              <span>
                Page {current + 1} of {pages}
              </span>
              <button
                className="secondary"
                disabled={current === pages - 1}
                onClick={() => setPage(current + 1)}
              >
                Next
              </button>
            </div>
          )}
        </div>
      </details>
      <p className="ci-description">
        Static analysis cannot guarantee complete runtime dependency detection.
      </p>
    </section>
  );
}

function RiskPanel({
  data,
  coverage,
  api,
}: {
  data: Result;
  coverage: () => void;
  api: string;
}) {
  const [priority, setPriority] = useState("");
  const [severity, setSeverity] = useState("");
  const [selected, pick] = useState(0);
  const [limit, more] = useState(30);
  const [attempt, retry] = useState(0);
  const [response, setResponse] = useState<{
    url: string;
    result?: RiskSummary;
    error?: string;
  }>();
  const remote = data.risk?.truncated && (priority || severity);
  const params = new URLSearchParams({ base: data.base, target: data.target });
  if (priority) params.set("priority", priority);
  if (severity) params.set("severity", severity);
  const url = remote ? api + "/risk?" + params + "&retry=" + attempt : "";
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    read<RiskSummary>(url, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setResponse({ url, result });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setResponse({ url, error: error.message });
      });
    return () => controller.abort();
  }, [url]);
  const risk = data.risk;
  if (!risk)
    return (
      <p className="ci-warning">
        Review priorities are unavailable on this backend.
      </p>
    );
  const page = url
    ? response?.url === url
      ? response.result
      : undefined
    : risk;
  const rows = filterPriorities(page?.findings ?? [], priority, severity);
  const legacyLimit = risk.version === 1 && risk.total > risk.findings.length;
  const current = rows[selected];
  const item = current && data.impacts[current.impactIndex];
  const change = current && data.changes[current.origin - 1];
  const evidence = item?.evidence[current.evidenceIndex];
  const filters = [
    {
      label: "Priority",
      value: priority,
      set: setPriority,
      values: ["HIGH", "MEDIUM", "REVIEW_REQUIRED", "LOW"],
    },
    {
      label: "Severity",
      value: severity,
      set: setSeverity,
      values: ["MISMATCH", "CONTRACT", "STRUCTURAL", "IMPLEMENTATION"],
    },
  ];
  const full = !risk.truncated && risk.total === risk.findings.length;
  const valid =
    !!current &&
    !!item &&
    !!change &&
    !!evidence &&
    current.origin === evidence.origin &&
    current.revision === evidence.revision &&
    (current.revision === data.base || current.revision === data.target) &&
    !risk.excludedEvidence?.[current.impactIndex]?.includes(
      current.evidenceIndex,
    );
  function updatePriority(value: string) {
    setPriority(value);
    pick(0);
    more(30);
  }
  return (
    <section className="risk-review rx">
      <div className="rx-head">
        <div>
          <h2>Risk Intelligence</h2>
          <p>
            {risk.total.toLocaleString()} ranked components across this
            comparison
          </p>
        </div>
        <button className="secondary" onClick={coverage}>
          Inspect coverage · {data.warnings.length} notes
        </button>
      </div>
      <p>
        Each component is ranked by its winning path. Points guide review order.
        A low priority or a traced path cannot establish runtime safety.
      </p>
      {full && (
        <div className="rx-counts" role="group" aria-label="Filter by priority">
          {filters[0].values.map((value) => (
            <button
              key={value}
              type="button"
              data-rank={value}
              aria-pressed={priority === value}
              onClick={() => updatePriority(priority === value ? "" : value)}
            >
              <span>{value.replaceAll("_", " ")}</span>
              <strong>
                {risk.findings.filter((row) => row.priority === value).length}
              </strong>
            </button>
          ))}
        </div>
      )}
      {full && (
        <small>Counts cover all ranked components before filtering.</small>
      )}
      {risk.limitedCoverage && (
        <p className="ci-warning">
          Coverage is incomplete. Check analysis notes, unresolved calls and
          missing evidence before ruling anything out.
        </p>
      )}
      <div className="rx-refs">
        <strong>Unbound references</strong>
        <span>{risk.newReferences} new</span>
        {risk.version >= 2 && (
          <>
            <span>{risk.preExisting ?? "—"} pre-existing</span>
            <span>{risk.noLongerObserved ?? "—"} no longer observed</span>
          </>
        )}
        <small>
          Report-wide counts may include external types. An unresolved reference
          alone does not confirm a defect.
        </small>
      </div>
      {legacyLimit && (
        <p className="ci-warning">
          Filters cover only the first {risk.findings.length} of {risk.total}{" "}
          observed components.
        </p>
      )}
      {page?.truncated && (
        <p className="ci-warning">
          Showing the first {page.retained} of {page.matching} matching
          components. {page.omitted} omitted. Filters search all {risk.total}{" "}
          observed components.
        </p>
      )}
      <div className="rx-controls">
        {filters.map((filter) => (
          <label key={filter.label}>
            {filter.label}
            <select
              className="w-full"
              value={filter.value}
              onChange={(e) => {
                filter.set(e.target.value);
                pick(0);
                more(30);
              }}
            >
              <option value="">All</option>
              {filter.values.map((value) => (
                <option key={value} value={value}>
                  {value.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="rx-head">
        <small role="status">
          {page
            ? legacyLimit
              ? rows.length + " matches in retained rows"
              : (page.truncated ? page.matching : rows.length) +
                " matching components"
            : "Updating results…"}
        </small>
        <button
          type="button"
          className="rx-reset"
          disabled={!severity && !priority}
          onClick={() => {
            setSeverity("");
            updatePriority("");
          }}
        >
          Clear filters
        </button>
      </div>
      {!page ? (
        response?.url === url && response.error ? (
          <p role="alert">
            {response.error}{" "}
            <button onClick={() => retry(attempt + 1)}>Retry</button>
          </p>
        ) : (
          <p role="status">Filtering ranked components…</p>
        )
      ) : !rows.length ? (
        <p className="ci-empty">
          {legacyLimit
            ? "No matches among retained components. Other matches may exist."
            : risk.total
              ? "No matching winning paths among observed ranked components."
              : "No affected paths to rank. Missing evidence does not establish safety."}
        </p>
      ) : (
        <div className="ci-impact-layout">
          <div className="ci-evidence-list">
            <div className="ci-impact-list">
              {rows.slice(0, limit).map((row, i) => {
                const impact = data.impacts[row.impactIndex];
                return (
                  <button
                    key={row.impactIndex}
                    className="ci-impact-item"
                    aria-pressed={i === selected}
                    onClick={() => pick(i)}
                  >
                    <small className="rx-badge" data-rank={row.priority}>
                      {row.priority.replaceAll("_", " ")} / {row.severity}
                    </small>
                    <strong>
                      {impact?.component ?? "Component unavailable"}
                    </strong>
                    <span className="rx-points">
                      {row.severityPoints + row.exposurePoints} points
                    </span>
                    <small>
                      {impact?.service || "Project"} /{" "}
                      {row.direct ? "Direct" : "Indirect"} / {row.originCount}{" "}
                      {row.originCount === 1 ? "origin" : "origins"}
                    </small>
                  </button>
                );
              })}
            </div>
            {rows.length > limit && (
              <button className="secondary" onClick={() => more(limit + 30)}>
                Show more priorities
              </button>
            )}
          </div>
          {!valid ? (
            <p role="alert" className="ci-warning">
              The ranked evidence could not be verified against this comparison.
              Inspect coverage before relying on this finding.
            </p>
          ) : (
            <div className="risk-detail" data-rank={current.priority}>
              <div className="rx-summary">
                <span className="rx-badge" data-rank={current.priority}>
                  {current.priority.replaceAll("_", " ")}
                </span>
                <h2>{item.component}</h2>
                <p>
                  {item.service || "Project"} · Origin #{current.origin} ·{" "}
                  {current.revision === data.base ? "Base" : "Target"}{" "}
                  <code>{current.revision.slice(0, 9)}</code>
                </p>
                <div className="rx-score">
                  <div>
                    <strong>{current.severityPoints}</strong>Severity
                  </div>
                  <span>+</span>
                  <div>
                    <strong>{current.exposurePoints}</strong>Exposure
                  </div>
                  <span>=</span>
                  <div>
                    <strong>
                      {current.severityPoints + current.exposurePoints}
                    </strong>
                    Points
                  </div>
                </div>
                <h3>Why this priority</h3>
                <p>
                  {current.severity} · {change.kind.replaceAll("_", " ")}
                </p>
                <p>
                  {current.direct ? "Direct (+1)" : "Indirect (+0)"} ·{" "}
                  {current.endpoint
                    ? "Endpoint on path (+1)"
                    : "No endpoint on path (+0)"}
                </p>
                <p>Winning path · {current.quality.replaceAll("_", " ")}</p>
                <code>{evidence.path.map((e) => e.kind).join(" → ")}</code>
                <div className="rx-sources">
                  <small>Base source</small>
                  <code>{change.oldSource || "Unavailable"}</code>
                  <small>Target source</small>
                  <code>{change.newSource || "Unavailable"}</code>
                </div>
                <details>
                  <summary>How ranking works</summary>
                  <p>
                    Only direct static mismatches qualify for High. Other traced
                    paths with at least two points are Medium. Warnings, new
                    unknowns and incomplete graph coverage move weaker paths to
                    Review Required. Pre-existing unknowns are shown separately.
                    Service-only or incomplete paths require review. Counts
                    never multiply points.
                  </p>
                </details>
                <p>
                  Inspect evidence below. Changing the path does not change the
                  ranking above.
                </p>
              </div>
              <PathMap
                key={JSON.stringify([
                  current.impactIndex,
                  current.evidenceIndex,
                ])}
                item={item}
                report={data}
                initial={current.evidenceIndex}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function tone(value: string) {
  const k = value.toUpperCase();
  return /REMOV|DELET/.test(k)
    ? "removed"
    : /ADDED|CREATED/.test(k)
      ? "added"
      : "other";
}

function SemanticChanges({ changes }: { changes: Change[] }) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [limit, more] = useState(30);
  const counts = new Map<string, number>();
  for (const c of changes) counts.set(c.kind, (counts.get(c.kind) ?? 0) + 1);
  const matches = changes.filter(
    (c) =>
      (!kind || kind === c.kind) &&
      [c.service, c.member, c.before, c.after, c.oldSource, c.newSource, c.kind]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <div className="cx-title">
        <h2>Semantic changes</h2>
        <small role="status">
          {matches.length} of {changes.length}
        </small>
      </div>
      <div className="cx-tools">
        <input
          type="search"
          value={query}
          placeholder="Search service, member or source"
          aria-label="Search semantic changes"
          onChange={(e) => {
            setQuery(e.target.value);
            more(30);
          }}
        />
        <select
          value={kind}
          aria-label="Change kind"
          onChange={(e) => {
            setKind(e.target.value);
            more(30);
          }}
        >
          <option value="">All change types</option>
          {Array.from(counts, ([key, n]) => (
            <option key={key} value={key}>
              {key.replaceAll("_", " ")} ({n})
            </option>
          ))}
        </select>
      </div>
      {!matches.length && (
        <p className="ci-empty">
          {changes.length
            ? "No changes match these filters."
            : "No classified semantic changes."}
        </p>
      )}
      {matches.slice(0, limit).map((c) => (
        <details className="cx-diff" key={c.origin}>
          <summary>
            <span className="cx-chip" data-tone={tone(c.kind)}>
              #{c.origin} · {c.kind.replaceAll("_", " ")}
            </span>{" "}
            {c.service}
            <strong>{c.member || c.after || c.before}</strong>
          </summary>
          <div className="cx-pair">
            <div>
              <small>Base</small>
              <code>{c.before || "—"}</code>
              <small>{c.oldSource || "Source unavailable"}</small>
            </div>
            <div>
              <small>Target</small>
              <code>{c.after || "—"}</code>
              <small>{c.newSource || "Source unavailable"}</small>
            </div>
          </div>
          <p>{c.consequence}</p>
        </details>
      ))}
      {matches.length > limit && (
        <button className="secondary" onClick={() => more(limit + 30)}>
          Show more changes
        </button>
      )}
    </>
  );
}

function Report({ data, api }: { data: Result; api: string }) {
  const [selected, pick] = useState(0);
  const [filter, search] = useState("");
  const [limit, more] = useState(40);
  const affected = data.impacts.filter((i) =>
    (i.service + " " + i.component)
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  const services = new Set(data.impacts.map((i) => i.service).filter(Boolean));
  const [tab, setTab] = useState("Impact analysis");
  const distribution = new Map<string, number>();
  for (const file of data.files)
    distribution.set(file.status, (distribution.get(file.status) ?? 0) + 1);
  const tabs = [
    "Impact analysis",
    "Risk review",
    "Test Prioritization",
    "Semantic changes",
    "Files",
    "Relationships",
    "Coverage",
  ];
  return (
    <section className="ci-results">
      <div className="ci-results-heading">
        <h2>Comparison results</h2>
        <span className="ci-completed">Analysis completed</span>
      </div>
      <div className="ci-report-meta">
        <span>Base</span>
        <code title={data.base}>{data.base.slice(0, 9)}</code>
        <span>→ Target</span>
        <code title={data.target}>{data.target.slice(0, 9)}</code>
        <small>Original analysis · {data.elapsedMs} ms</small>
      </div>
      <div className="ci-metrics">
        {(
          [
            ["files", "Changed files", data.files.length, "Files"],
            [
              "changes",
              "Semantic changes",
              data.changes.length,
              "Semantic changes",
            ],
            [
              "impacts",
              "Potential dependents",
              data.impacts.length,
              "Impact analysis",
            ],
          ] as const
        ).map(([key, label, n, destination]) => (
          <button
            type="button"
            key={key}
            className={"ci-metric " + key}
            aria-pressed={tab === destination}
            onClick={() => setTab(destination)}
          >
            <span>{label} ↗</span>
            <strong>{n.toLocaleString()}</strong>
          </button>
        ))}
      </div>
      {data.files.length > 0 && (
        <div className="cx-dist">
          <div className="cx-track" aria-hidden="true">
            {Array.from(distribution, ([key, n]) => (
              <i key={key} data-tone={tone(key)} style={{ flex: n }} />
            ))}
          </div>
          {Array.from(distribution, ([key, n]) => (
            <span key={key} data-tone={tone(key)}>
              {key.replaceAll("_", " ")} · {n}
            </span>
          ))}
        </div>
      )}
      {!!data.risk?.invalidPaths && (
        <p className="ci-warning">
          {data.risk.invalidPaths} invalid or unsupported path records excluded
          from review and path selection.
        </p>
      )}
      {!!data.risk?.invalidReferences && (
        <p className="ci-warning">
          {data.risk.invalidReferences} malformed references excluded. Coverage
          is incomplete.
        </p>
      )}
      {data.base === data.target ? (
        <p className="notice">These commits are identical.</p>
      ) : (
        !data.changes.length && (
          <p className="notice">
            No semantic changes classified. Review the files and coverage below.
          </p>
        )
      )}
      <section className="ci-panel">
        <nav className="ci-tabs" aria-label="Comparison results">
          {tabs.map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </nav>
        <div className="ci-tab-content ci-evidence-list">
          {tab === "Impact analysis" && (
            <>
              <h2>Potential impact · {services.size} services</h2>
              <p className="ci-description">{[...services].join(" · ")}</p>
              <p className="ci-description">
                Static reachability suggests what to review. It cannot establish
                runtime failure. Multiple origins are grouped by component.
              </p>
              <div className="ci-impact-layout">
                <div className="ci-evidence-list">
                  <input
                    aria-label="Filter affected components"
                    placeholder="Find a service, class or endpoint"
                    value={filter}
                    onChange={(e) => {
                      search(e.target.value);
                      pick(0);
                    }}
                  />
                  <div className="ci-impact-list">
                    {!affected.length && (
                      <p className="ci-empty">
                        {data.impacts.length
                          ? "No components match this search."
                          : "No potential dependents reported. Review changes and coverage for unresolved links."}
                      </p>
                    )}
                    {affected.slice(0, limit).map((item, i) => (
                      <button
                        className="ci-impact-item"
                        key={JSON.stringify([item.service, item.component, i])}
                        aria-pressed={i === selected}
                        onClick={() => pick(i)}
                      >
                        <strong>{item.component}</strong>
                        <small>
                          {item.service || "Project"} ·{" "}
                          {item.evidence.length -
                            (data.risk?.excludedEvidence?.[
                              data.impacts.indexOf(item)
                            ]?.length ?? 0)}{" "}
                          available paths
                        </small>
                      </button>
                    ))}
                  </div>
                  {affected.length > limit && (
                    <button
                      className="secondary"
                      onClick={() => more(limit + 40)}
                    >
                      Show more
                    </button>
                  )}
                </div>
                {affected[selected] && (
                  <PathMap
                    key={data.impacts.indexOf(affected[selected])}
                    item={affected[selected]}
                    report={data}
                  />
                )}
              </div>
            </>
          )}
          {tab === "Semantic changes" && (
            <SemanticChanges changes={data.changes} />
          )}
          {tab === "Files" && (
            <>
              <h2>Changed files · {data.files.length}</h2>
              {!data.files.length && (
                <p className="ci-empty">No changed files.</p>
              )}
              {data.files.slice(0, limit).map((f, i) => (
                <div className="ci-evidence-card" key={i}>
                  <strong className="cx-chip" data-tone={tone(f.status)}>
                    {f.status}
                  </strong>
                  <code>
                    {f.before || "—"} → {f.after || "—"}
                  </code>
                </div>
              ))}
            </>
          )}
          {tab === "Relationships" && (
            <>
              <h2>Relationship changes · {data.relationships.length}</h2>
              {!data.relationships.length && (
                <p className="ci-empty">No relationship changes.</p>
              )}
              {data.relationships
                .slice(0, limit)
                .map(({ edge: e, operation }, i) => (
                  <div className="ci-evidence-card" key={i}>
                    <strong>
                      {operation} · {e.kind}
                    </strong>
                    <code>
                      {e.from} → {e.to}
                    </code>
                    <p>{e.detail}</p>
                    <code>{e.source}</code>
                  </div>
                ))}
            </>
          )}
          {tab === "Test Prioritization" && (
            <TestPrioritization api={api} data={data} />
          )}
          {tab === "Risk review" && (
            <RiskPanel
              api={api}
              data={data}
              coverage={() => setTab("Coverage")}
            />
          )}
          {tab === "Coverage" && <Coverage data={data} />}
          {(tab === "Files"
            ? data.files.length
            : tab === "Relationships"
              ? data.relationships.length
              : 0) > limit && (
            <button className="secondary" onClick={() => more(limit + 80)}>
              Show more evidence
            </button>
          )}
        </div>
      </section>
    </section>
  );
}

export function Changes({ api }: { api: string }) {
  const historyLoaded = useRef(false);
  const [savedQuery, findSaved] = useState("");
  const [baseQuery, findBase] = useState("");
  const [targetQuery, findTarget] = useState("");
  const [history, setHistory] = useState<History>();
  const [tip, branch] = useState("");
  const [baseTip, switchBase] = useState("");
  const [baseHistory, setBaseHistory] = useState<History>();
  const [baseOffset, basePage] = useState(0);
  const [offset, page] = useState(0);
  const [base, setBase] = useState("");
  const [target, setTarget] = useState("");
  const [saved, setSaved] = useState<Saved[]>([]);
  const [pending, request] = useState<{ base: string; target: string }>();
  const [result, show] = useState<Result>();
  const [error, fail] = useState("");
  const [baseBusy, loadingBase] = useState(false);
  const [baseError, failBase] = useState("");
  const [baseAttempt, retryBase] = useState(0);
  const [activity, status] = useState("Reading Git history…");
  const busy = baseBusy ? "Reading base branch history." : activity;
  const initializeTarget = useEffectEvent((data: History) => {
    if (!baseTip) setBase(data.commits[1]?.hash ?? "");
    setTarget(data.commits[0]?.hash ?? "");
  });
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!baseTip) return;
    const task = new AbortController();
    read<History>(
      api + "/history?tip=" + baseTip.split(":")[0] + "&offset=" + baseOffset,
      AbortSignal.any([task.signal, AbortSignal.timeout(60000)]),
    )
      .then((data) => {
        if (task.signal.aborted) return;
        setBaseHistory((old) =>
          baseOffset && old
            ? { ...data, commits: appendHistory(old.commits, data.commits) }
            : data,
        );
        if (!baseOffset) setBase(data.commits[0]?.hash ?? "");
      })
      .catch(() => {
        if (!task.signal.aborted)
          failBase(
            "Could not load the selected base branch. Retry or select another branch.",
          );
      })
      .finally(() => {
        if (!task.signal.aborted) loadingBase(false);
      });
    return () => task.abort();
  }, [api, baseTip, baseOffset, baseAttempt]);
  useEffect(() => {
    const task = new AbortController();
    const signal = AbortSignal.any([task.signal, AbortSignal.timeout(240000)]);
    async function run() {
      fail("");
      try {
        if (pending) {
          status(
            "Reading committed source, comparing both graphs and tracing dependents…",
          );
          const data = await read<Result>(api + "/compare", signal, pending);
          if (!task.signal.aborted) show(data);
        } else {
          status("Reading local Git history…");
          const data = await read<History>(
            api +
              "/history?offset=" +
              offset +
              (tip ? "&tip=" + tip.split(":")[0] : ""),
            signal,
          );
          if (task.signal.aborted) return;
          setHistory((old) =>
            offset && old
              ? { ...data, commits: appendHistory(old.commits, data.commits) }
              : data,
          );
          if (!offset && !historyLoaded.current) initializeTarget(data);
          historyLoaded.current = true;
        }
        const recent = await read<Saved[]>(api + "/saved", signal);
        if (!task.signal.aborted) setSaved(recent);
      } catch (e) {
        if (!task.signal.aborted)
          fail(
            e instanceof TypeError
              ? "Backend unavailable. Check the startup terminal."
              : e instanceof Error
                ? e.message
                : "Analysis failed.",
          );
      } finally {
        if (!task.signal.aborted) status("");
      }
    }
    void run();
    return () => task.abort();
  }, [api, tip, offset, pending, attempt]);
  function matchesSaved(s: Saved) {
    return [s.base, s.target, s.created]
      .join(" ")
      .toLowerCase()
      .includes(savedQuery.trim().toLowerCase());
  }
  function compare(a: string, b: string) {
    findBase("");
    findTarget("");
    show(undefined);
    setBase(a);
    setTarget(b);
    request({ base: a, target: b });
  }
  function revision(label: string, value: string, choose: (v: string) => void) {
    const choices =
      label === "Base revision" && baseTip ? baseHistory : history;
    const [q, find] =
      label === "Base revision"
        ? ([baseQuery, findBase] as const)
        : ([targetQuery, findTarget] as const);
    const options =
      choices?.commits.filter((o) =>
        [o.message, o.author, o.hash]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
      ) ?? [];
    const c = choices?.commits.find((o) => o.hash === value);
    return (
      <div className="cx-picker">
        <input
          type="search"
          aria-label={"Search " + label}
          placeholder="Search loaded commits by author, message or SHA"
          value={q}
          disabled={!!busy}
          onChange={(e) => find(e.target.value)}
        />
        {q.trim() && (
          <small role="status">
            {options.length} matches in loaded history · selection retained
          </small>
        )}
        <label className="min-w-0">
          {label}
          <select
            className="w-full"
            disabled={!!busy}
            value={value}
            onChange={(e) => {
              show(undefined);
              choose(e.target.value);
              find("");
            }}
          >
            {!options.some((o) => o.hash === value) && (
              <option value={value}>
                {value ? "Selected · " + value.slice(0, 9) : "Choose revision"}
              </option>
            )}
            {options.map((o) => (
              <option key={o.hash} value={o.hash}>
                {o.hash.slice(0, 9)} · {o.message}
              </option>
            ))}
          </select>
          {c && (
            <span className="ci-commit-meta">
              <strong>{c.message}</strong>
              <small>
                {c.author} · {c.timestamp}
              </small>
              <code>{c.hash}</code>
            </span>
          )}
        </label>
      </div>
    );
  }
  return (
    <div className="ci-workspace">
      {busy && (
        <div role="status" className="ci-loading">
          <span className="ci-spinner" aria-hidden="true" />
          {busy}
        </div>
      )}
      {baseError && (
        <p role="alert" className="notice error">
          {baseError}{" "}
          <button
            disabled={!!busy}
            onClick={() => {
              loadingBase(true);
              failBase("");
              retryBase((v) => v + 1);
            }}
          >
            Retry
          </button>
        </p>
      )}
      {error && (
        <p role="alert" className="notice error">
          {error}{" "}
          <button disabled={!!busy} onClick={() => retry((v) => v + 1)}>
            Retry
          </button>
        </p>
      )}
      {history && (
        <section className="ci-panel">
          <div className="ci-panel-header">
            <div>
              <h2>Compare Git revisions</h2>
              <p>
                Choose a starting commit and a target. Search covers loaded
                commits only.
              </p>
            </div>
          </div>
          <div className="ci-revision-grid">
            <div className="ci-revision-card">
              <span className="ci-revision-title">BASE · BEFORE</span>
              <label>
                Base branch
                <select
                  aria-label="Base branch"
                  className="w-full"
                  value={baseTip}
                  disabled={!!busy}
                  onChange={(e) => {
                    show(undefined);
                    request(undefined);
                    findBase("");
                    setBaseHistory(undefined);
                    basePage(0);
                    failBase("");
                    loadingBase(!!e.target.value);
                    setBase(
                      e.target.value ? "" : (history.commits[1]?.hash ?? ""),
                    );
                    switchBase(e.target.value);
                  }}
                >
                  <option value="">Same as target</option>
                  {history.branches.map((b) => (
                    <option key={b.name} value={b.hash + ":" + b.name}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              {revision("Base revision", base, setBase)}
            </div>
            <div className="ci-revision-card target">
              <span className="ci-revision-title">TARGET · AFTER</span>
              <label>
                Target branch
                <select
                  aria-label="Target branch"
                  className="w-full"
                  value={tip}
                  disabled={!!busy}
                  onChange={(e) => {
                    show(undefined);
                    findTarget("");
                    if (!baseTip) findBase("");
                    page(0);
                    request(undefined);
                    historyLoaded.current = false;
                    setTarget("");
                    setHistory({ ...history, commits: [], more: false });
                    if (!baseTip) setBase("");
                    branch(e.target.value);
                  }}
                >
                  <option value="">Current HEAD</option>
                  {history.branches.map((b) => (
                    <option key={b.name} value={b.hash + ":" + b.name}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              {revision("Target revision", target, setTarget)}
            </div>
          </div>
          {history.shallow && (
            <p className="ci-warning">
              Shallow repository. Only local commits are available. To extend
              trusted history, run git fetch --deepen=40 origin in that
              repository, then reopen this workspace.
            </p>
          )}
          {!busy && !history.commits.length && (
            <p className="ci-empty">No local commits.</p>
          )}
          <div className="ci-action-bar">
            <button
              className="primary"
              disabled={!!busy || !base || !target}
              onClick={() => compare(base, target)}
            >
              Compare revisions
            </button>
            {baseTip && !baseError && baseHistory?.more && (
              <button
                className="secondary"
                disabled={!!busy}
                onClick={() => {
                  loadingBase(true);
                  basePage(baseOffset + 50);
                }}
              >
                Older base commits
              </button>
            )}
            {history.more && (
              <button
                className="secondary"
                disabled={!!busy}
                onClick={() => {
                  request(undefined);
                  page(offset + 50);
                }}
              >
                Older commits
              </button>
            )}
          </div>
          {!!saved.length && (
            <details className="ci-history">
              <summary>Saved comparisons · {saved.length}</summary>
              <div className="ci-history-list">
                <input
                  type="search"
                  placeholder="Find a saved pair by commit SHA or date"
                  aria-label="Search saved comparisons"
                  value={savedQuery}
                  onChange={(e) => findSaved(e.target.value)}
                />
                {!saved.some(matchesSaved) && (
                  <p className="ci-empty">No matching comparisons.</p>
                )}
                {saved.filter(matchesSaved).map((s) => (
                  <button
                    key={s.base + s.target + s.created}
                    className="ci-history-row"
                    aria-pressed={
                      result?.base === s.base && result?.target === s.target
                    }
                    disabled={!!busy}
                    onClick={() => compare(s.base, s.target)}
                  >
                    <code>
                      {s.base.slice(0, 9)} → {s.target.slice(0, 9)}
                    </code>
                    <time>{s.created}</time>
                  </button>
                ))}
              </div>
            </details>
          )}
        </section>
      )}
      {result && (
        <Report api={api} key={result.base + result.target} data={result} />
      )}
    </div>
  );
}
