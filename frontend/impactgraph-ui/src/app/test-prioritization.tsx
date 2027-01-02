"use client";
import "./test-prioritization.css";
import { useEffect, useState } from "react";
import { testPage, type TestReview } from "@/lib/test-review";

type Report = {
  base: string;
  target: string;
  changes: {
    kind: string;
    before: string;
    after: string;
    oldSource: string;
    newSource: string;
  }[];
  impacts: {
    evidence: {
      origin: number;
      revision: string;
      path: { from: string; to: string; source: string; kind: string }[];
    }[];
  }[];
};
const label = (s: string) => s.replaceAll("_", " ");

export function TestPrioritization({
  api,
  data,
}: {
  api: string;
  data: Report;
}) {
  const [review, setReview] = useState<TestReview>();
  const [error, fail] = useState("");
  const [attempt, retry] = useState(0);
  const [page, turn] = useState(0);
  const [selected, pick] = useState(0);
  const [query, search] = useState("");
  const [association, link] = useState("");
  const [risk, priority] = useState("");
  const [status, life] = useState("");
  useEffect(() => {
    const task = new AbortController();
    const params = new URLSearchParams({
      base: data.base,
      target: data.target,
    });
    // Let a discarded development mount cancel before it takes the server's comparison slot.
    const pending = setTimeout(() => {
      fetch(api + "/tests?" + params, {
        signal: AbortSignal.any([task.signal, AbortSignal.timeout(240000)]),
        cache: "no-store",
      })
        .then(async (response) => {
          const result = await response.json().catch(() => null);
          if (
            !response.ok ||
            result?.version !== 1 ||
            result.base !== data.base ||
            result.target !== data.target
          )
            throw new Error(
              result?.message ||
                "No matching test report. Both saved Git revisions must be available.",
            );
          if (!task.signal.aborted) setReview(result);
        })
        .catch((e) => {
          if (!task.signal.aborted) fail(e.message);
        });
    }, 0);
    return () => {
      clearTimeout(pending);
      task.abort();
    };
  }, [api, data.base, data.target, attempt]);
  if (error)
    return (
      <p role="alert">
        Test evidence unavailable. {error}{" "}
        <button
          className="secondary"
          onClick={() => {
            fail("");
            retry(attempt + 1);
          }}
        >
          Retry
        </button>
      </p>
    );
  if (!review)
    return (
      <p className="ci-loading" role="status">
        <span className="ci-spinner" aria-hidden="true" />
        Inspecting Java test declarations in both Git revisions…
      </p>
    );
  const filters = [
    {
      name: "Association",
      value: association,
      set: link,
      options: [
        "DIRECT",
        "INDIRECT",
        "SERVICE",
        "NONE",
        "EXCLUDED",
        "BASE_ONLY",
      ],
    },
    {
      name: "Component priority",
      value: risk,
      set: priority,
      options: ["HIGH", "MEDIUM", "REVIEW_REQUIRED", "LOW", "UNRATED"],
    },
    {
      name: "Test change",
      value: status,
      set: life,
      options: ["ADDED", "MODIFIED", "UNCHANGED", "REMOVED", "UNKNOWN"],
    },
  ];
  const { total, items } = testPage(
    review.rows,
    query,
    association,
    risk,
    status,
    page,
  );
  const row = items[selected],
    match = row?.match,
    s = match?.signal;
  const change = s && data.changes[s.origin - 1];
  const proof = s && data.impacts[s.impactIndex]?.evidence[s.evidenceIndex];
  function reset() {
    turn(0);
    pick(0);
  }
  const hasFilters = !!(query.trim() || association || risk || status);
  const verified =
    !!s &&
    !!change &&
    (s.revision === data.base || s.revision === data.target) &&
    !!proof &&
    proof.origin === s.origin &&
    proof.revision === s.revision;
  function clear() {
    search("");
    link("");
    priority("");
    life("");
    reset();
  }
  return (
    <section className="tr-review">
      <div className="tr-head">
        <h2>Test Prioritization</h2>
        <span>Static analysis · No tests run</span>
      </div>
      <div className="tr-metrics">
        {(
          [
            ["Ranked tests", review.ranked],
            ["Target declarations", review.targetCount],
            ["Eligible candidates", review.candidates],
            ["Excluded", review.excludedCount],
          ] as const
        ).map(([name, n]) => (
          <div key={name}>
            <small>{name}</small>
            <strong>{n.toLocaleString()}</strong>
          </div>
        ))}
      </div>
      <p>
        ImpactGraph checks JUnit declarations in <code>src/test/java</code>.
        Missing links do not rule out impact. Dynamic, parameterized, generated,
        inherited and non-Java tests may be missing.
      </p>
      <div className="tr-scope">
        <strong>Search covers {review.rows.length} retained rows</strong>
        <span>Discovery omissions · {review.discoveryOmitted}</span>
        <span>Output omissions · {review.omitted}</span>
      </div>
      <details className="tr-discovery">
        <summary>
          Discovery details · {review.unknownCount} unknown lifecycle
        </summary>
        <table>
          <thead>
            <tr>
              <th>Declarations</th>
              <th>Base</th>
              <th>Target</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>Observed</th>
              <td>{review.observedBase}</td>
              <td>{review.observedTarget}</td>
            </tr>
            <tr>
              <th>Indexed</th>
              <td>{review.baseCount}</td>
              <td>{review.targetCount}</td>
            </tr>
          </tbody>
        </table>
      </details>
      {review.notes.map((note, i) => (
        <p className="ci-warning" key={i}>
          {note}
        </p>
      ))}
      <div className="tr-filters">
        <label>
          Search tests
          <input
            type="search"
            placeholder="Test, service or component"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              reset();
            }}
          />
        </label>
        {filters.map((f) => (
          <label key={f.name}>
            {f.name}
            <select
              className="w-full"
              value={f.value}
              onChange={(e) => {
                f.set(e.target.value);
                reset();
              }}
            >
              <option value="">All</option>
              {f.options.map((v) => (
                <option key={v} value={v}>
                  {label(v)}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="tr-head">
        <small role="status">
          {total} matching rows · Original ranking order
        </small>
        <button
          type="button"
          className="secondary"
          disabled={!hasFilters}
          onClick={clear}
        >
          Clear filters
        </button>
      </div>
      {!row ? (
        <p className="ci-empty">
          {!review.eligible && !review.rows.length
            ? "No supported or excluded test declarations were discovered."
            : "No matches among the available rows."}
        </p>
      ) : (
        <div className="tr-layout">
          <div className="ci-evidence-list">
            <div className="ci-impact-list">
              {items.map((r, i) => (
                <button
                  key={JSON.stringify([r.test.id, r.revision, i])}
                  className="ci-impact-item"
                  aria-pressed={selected === i}
                  onClick={() => pick(i)}
                >
                  <span className="tr-tags">
                    {r.match?.signal.risk && (
                      <b data-risk={r.match.signal.risk}>
                        {label(r.match.signal.risk)}
                      </b>
                    )}
                    <small>
                      {label(r.association)} · {label(r.status)}
                    </small>
                  </span>
                  <strong>{r.test.id}</strong>
                  <small>{label(r.recommendation)}</small>
                </button>
              ))}
            </div>
            <div className="tr-pages">
              <button
                className="secondary"
                disabled={!page}
                onClick={() => {
                  turn(page - 1);
                  pick(0);
                }}
              >
                Previous
              </button>
              <span>
                {" "}
                {page * 15 + 1}–{page * 15 + items.length} of {total}{" "}
              </span>
              <button
                className="secondary"
                disabled={(page + 1) * 15 >= total}
                onClick={() => {
                  turn(page + 1);
                  pick(0);
                }}
              >
                Next
              </button>
            </div>
          </div>
          <div
            className="tr-detail"
            key={JSON.stringify([row.test.id, page, selected])}
          >
            <span className="tr-recommend">{label(row.recommendation)}</span>
            <h3>{row.test.id}</h3>
            <p>
              {row.test.framework} · {row.test.service || row.test.module}
            </p>
            <p>
              {row.association === "BASE_ONLY" ? "Base only" : "Target"} ·{" "}
              {row.revision.slice(0, 9)} · {row.status}
            </p>
            <code>{row.test.source}</code>
            {row.previousSource && row.association !== "BASE_ONLY" && (
              <p>Base declaration · {row.previousSource}</p>
            )}
            {row.diagnostics.map((issue) => (
              <p key={issue} className="ci-warning">
                {issue}
              </p>
            ))}
            {s && !verified && (
              <p role="alert">
                Change evidence unavailable. Do not rely on this selection.
              </p>
            )}
            {match?.reference?.kind === "MVC_DECLARATION" && (
              <p>
                Class-level MVC configuration. No individual method execution
                was verified.
              </p>
            )}
            {s && change && verified && (
              <>
                <h3>Why this test</h3>
                <p>
                  {label(row.association)} · Component priority {label(s.risk)}
                </p>
                {match.reference ? (
                  <p>
                    {match.reference.kind} → {match.reference.component}
                    <br />
                    {match.reference.source}
                  </p>
                ) : (
                  <p>
                    Spring context in the changed service. No method-level link
                    was established.
                  </p>
                )}
                {match.path.map((edge, i) => (
                  <p className="tr-hop" key={i}>
                    {edge.from} → {edge.to}
                    <br />
                    {edge.kind} · {edge.source}
                  </p>
                ))}
                <p>
                  {s.component} ·{" "}
                  {s.revision === data.base
                    ? "Historical base evidence"
                    : "Target evidence"}{" "}
                  · {s.revision.slice(0, 9)}
                </p>
                <p>
                  Origin #{s.origin} · {label(change.kind)} ·{" "}
                  {s.revision === data.base ? change.before : change.after}
                </p>
                <code>
                  {s.revision === data.base
                    ? change.oldSource
                    : change.newSource}
                </code>
                {proof &&
                  proof.origin === s.origin &&
                  proof.revision === s.revision && (
                    <details>
                      <summary>Impact evidence</summary>
                      {proof.path.map((edge, i) => (
                        <p className="tr-hop" key={i}>
                          {edge.from} → {edge.to}
                          <br />
                          {edge.kind} · {edge.source}
                        </p>
                      ))}
                    </details>
                  )}
              </>
            )}
            {!!row.test.links.length && (
              <details>
                <summary>Observed references ({row.test.links.length})</summary>
                {row.test.links.map((l, i) => (
                  <p className="tr-hop" key={i}>
                    {l.component} · {l.kind} · {l.source}
                  </p>
                ))}
              </details>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
