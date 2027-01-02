"use client";
import { useState } from "react";
import { Icon, type View } from "./workspace";
import {
  buildDependencyIndex,
  traceDependents,
} from "@/lib/dependency-explorer";
import "./welcome.css";

const components = ["Checkout", "Orders", "Returns", "Payments", "Ledger"];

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
  })),
);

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

const repo = "https://github.com/BattuNarayana/ImpactGraph";
const steps = [
  [
    "Import a repository",
    "repositories",
    "Paste a public GitHub URL containing Java source. ImpactGraph reads the source without building or running the imported project.",
  ],
  [
    "Map the architecture",
    "overview",
    "Review class counts and packages. Select a package to narrow the class directory, or discover services to inspect Spring communication links.",
  ],
  [
    "Follow dependencies",
    "explorer",
    "In Dependency Explorer, expand Used by to find callers. Expand Uses to see the classes a caller depends on.",
  ],
  [
    "Trace the impact",
    "impact",
    "Choose a target in Change Impact. Direct dependents are one hop away. Expand an affected class to inspect the path that connects it to the target.",
  ],
  [
    "Compare revisions",
    "changes",
    "Choose a base and target commit. Check the changed files and semantic changes, then inspect each affected component in the revision where its path was observed.",
  ],
  [
    "Plan regression tests",
    "changes",
    "Review the winning risk evidence, then open Test Prioritization. Check the test declaration and its link to the change before deciding what to run.",
  ],
] as const;
const docs = [
  [
    "Repositories",
    "Import and rescan",
    "In Repositories, paste a public GitHub URL and select Import repository. Rescan project rebuilds the graph from stored source. A rescan does not guarantee that remote commits have been fetched.",
    "repositories",
  ],
  [
    "Repositories",
    "Remove a saved repository",
    "Use the trash icon and confirm the project name. Deletion removes its graph and saved comparisons from ImpactGraph. The GitHub repository and local files stay intact.",
    "repositories",
  ],
  [
    "Architecture",
    "Find a shared class",
    "Sort the class directory by Most used by others. Used by counts distinct direct dependents. Select a class to explore its neighbors.",
    "overview",
  ],
  [
    "Architecture",
    "Read dependency arrows",
    "Orders → Payments means Orders uses Payments. Follow arrows backward to find callers a change could affect. In a revision impact path, arrows instead follow potential impact from the origin.",
    "explorer",
  ],
  [
    "Architecture",
    "Navigate a large graph",
    "Expand Uses or Used by. The ellipsis loads additional neighbors. Fit all shows the whole visible graph. Center class restores a readable zoom. Reset map opens a connected class when one exists.",
    "explorer",
  ],
  [
    "Architecture",
    "Why do I see only one class?",
    "The selected class may have no recorded links. Try Reset map or choose a class with dependents. Discover services checks for separate service relationships.",
    "explorer",
  ],
  [
    "Impact",
    "Understand direct and indirect results",
    "Direct means one dependency hop. Indirect means two or more. Expand a row to follow the path toward the selected target. A missing path means the saved graph cannot explain that result.",
    "impact",
  ],
  [
    "Impact",
    "What does zero impact mean?",
    "No dependents were identified in the available graph. Reflection, dynamic calls and unresolved configuration can hide relationships. Check relevant callers and tests before merging.",
    "impact",
  ],
  [
    "Revisions",
    "Compare commits or reopen a report",
    "Choose the base and target branches, then their commits. Search covers loaded history. Load older commits if needed. Saved comparisons can be searched by SHA or date.",
    "changes",
  ],
  [
    "Revisions",
    "Interpret risk points",
    "Risk review explains severity and exposure for the winning path. Review priority helps order your investigation. A LOW result cannot establish safety. Inspect Coverage for unresolved references.",
    "changes",
  ],
  [
    "Revisions",
    "Check test recommendations",
    "Filter Test Prioritization by association, component priority or lifecycle. Inspect Why this test and the source references. No tests are executed. Discovery omissions and output omissions are separate limits.",
    "changes",
  ],
  [
    "Revisions",
    "Diagnose missing evidence",
    "Check Coverage for unresolved links and warnings. Verify that both Git revisions remain available locally. Missing historical source may prevent rebuilding test evidence.",
    "changes",
  ],
  [
    "Repositories",
    "Restore a lost connection",
    "Confirm the backend and PostgreSQL are running. Use Retry connection, then check the saved list before repeating an interrupted import.",
    "repositories",
  ],
] as const;

// The dependency index points from caller to dependency. Its reverse
// lets the same traversal show what the selected class uses.
const reverse = buildDependencyIndex(
  components,
  links.map(([a, b]) => ({
    id: a + "-" + b,
    source: components[b],
    target: components[a],
  })),
);
const positions = [
  [26, 87.5],
  [26, 62.5],
  [74, 62.5],
  [50, 37.5],
  [50, 12.5],
];
const examples = [
  "Ledger",
  "Payments",
  "Payments",
  "Ledger",
  "Orders",
  "Payments",
];
const tips = [
  "The sample uses five classes. Select any one to simulate a change.",
  "Payments sits between the ledger and two callers. Compare the two directions.",
  "Orders and Returns call Payments. Checkout reaches it through Orders.",
  "Ledger reaches Checkout in three hops through Payments and Orders. Select Checkout to try a zero-impact change.",
  "Imagine a change to Orders between two commits. Checkout is its direct caller.",
  "A checkout test is worth inspecting because Checkout reaches Payments through Orders.",
];

function Demo({ stage = 0 }: { stage?: number }) {
  const [target, select] = useState(examples[stage]);
  const [uses, setUses] = useState(false);
  const { hops, towardTarget } = traceDependents(
    uses ? reverse : sample,
    target,
  );
  const reached = components
    .filter((c) => c !== target && hops.has(c))
    .sort((a, b) => hops.get(b)! - hops.get(a)!);
  const chain: string[] = [];
  for (let id: string | undefined = reached[0]; id; id = towardTarget.get(id))
    chain.unshift(id);
  const direct = reached.filter((c) => hops.get(c) === 1).length;
  const relation = uses ? "dependencies" : "potentially affected";
  return (
    <section className="wg-demo" aria-label="Interactive checkout example">
      <div className="wg-demo-head">
        <div className="wg-eyebrow">Sample · Checkout</div>
        <button
          type="button"
          onClick={() => {
            select(examples[stage]);
            setUses(false);
          }}
        >
          Reset
        </button>
      </div>
      <div className="wg-mode" role="group" aria-label="Trace direction">
        <button
          type="button"
          aria-pressed={!uses}
          onClick={() => setUses(false)}
        >
          Change impact
        </button>
        <button type="button" aria-pressed={uses} onClick={() => setUses(true)}>
          Dependencies
        </button>
      </div>
      <div className="wg-network">
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          {links.map(([a, b]) => {
            const from = uses ? a : b,
              to = uses ? b : a;
            const [x, y] = positions[from],
              [u, v] = positions[to];
            const depth = hops.get(components[to]);
            const active =
              towardTarget.get(components[to]) === components[from];
            const mid = (y + v) / 2;
            const d = `M${x} ${y} C${x} ${mid} ${u} ${mid} ${u} ${v}`;
            return (
              <g
                key={a + "-" + b}
                data-depth={active ? (depth === 1 ? "one" : "many") : "off"}
              >
                <path d={d} />
                {active && (
                  <path
                    className="wg-chevron"
                    transform={`translate(${(x + u) / 2} ${mid}) rotate(${(Math.atan2(v - y, (u - x) * 2) * 180) / Math.PI})`}
                    d="M-1.5 -1.3 L0 0 L-1.5 1.3"
                  />
                )}
                {active && (
                  <path
                    className="wg-pulse"
                    d={d}
                    pathLength={100}
                    style={{ animationDelay: ((depth ?? 1) - 1) * 0.55 + "s" }}
                  />
                )}
              </g>
            );
          })}
        </svg>
        {components.map((name, i) => {
          const depth = hops.get(name);
          const role =
            depth === 0
              ? "start"
              : depth === 1
                ? "one"
                : depth === undefined
                  ? "off"
                  : "many";
          return (
            <button
              type="button"
              className="wg-node"
              key={name}
              data-depth={role}
              aria-pressed={name === target}
              style={{
                left: positions[i][0] + "%",
                top: positions[i][1] + "%",
              }}
              onClick={() => select(name)}
            >
              <strong>{name}</strong>
              <small>
                {depth === 0
                  ? uses
                    ? "Selected"
                    : "Changed"
                  : depth === undefined
                    ? "Outside path"
                    : depth === 1
                      ? "Direct"
                      : depth + " hops"}
              </small>
            </button>
          );
        })}
        <div className="wg-count" aria-hidden="true">
          <b>{reached.length}</b>
          <small>{uses ? "Dependencies" : "Affected"}</small>
        </div>
      </div>
      <div className="wg-trace" aria-live="polite" aria-atomic="true">
        <strong>
          {target} · {reached.length} {relation}
        </strong>
        {!!reached.length && (
          <div className="wg-key">
            <span>{direct} direct</span>
            <span>{reached.length - direct} indirect</span>
          </div>
        )}
        <p>
          {chain.length
            ? chain.join(" → ")
            : uses
              ? "This class uses no other class in the sample."
              : "No other sample class depends on this one."}
        </p>
      </div>
      <p>
        {uses
          ? "Arrows point to dependencies."
          : "Impact travels toward callers."}{" "}
        Select a class to change the starting point.
      </p>
    </section>
  );
}

export function Welcome({ view, navigate, current, busy }: Props) {
  const [step, setStep] = useState(0);
  const [query, search] = useState("");
  const [topic, filter] = useState("All");
  function go(to: View) {
    navigate(to);
    window.scrollTo(0, 0);
  }
  function action(to: View) {
    const dest = current ? to : "repositories";
    return (
      <button
        type="button"
        className="wg-action"
        disabled={busy}
        onClick={() => go(dest)}
      >
        Open{" "}
        {dest === "repositories"
          ? "repositories"
          : dest === "changes"
            ? "Change Intelligence"
            : dest === "overview"
              ? "architecture overview"
              : dest === "impact"
                ? "change impact"
                : "dependency explorer"}{" "}
        <Icon name="arrow" />
      </button>
    );
  }
  const entries = docs.filter(
    ([group, title, body]) =>
      (topic === "All" || topic === group) &&
      [group, title, body]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <article className="wg">
      {view === "about" ? (
        <>
          <div className="wg-hero">
            <div>
              <div className="wg-eyebrow">About ImpactGraph</div>
              <h1>
                One change. <em>Which classes need review?</em>
              </h1>
              <p>
                ImpactGraph maps Java classes and microservices, traces changes
                across Git revisions and links affected components to regression
                tests.
              </p>
              <div className="wg-actions">
                <button
                  type="button"
                  className="wg-action"
                  onClick={() => go("guide")}
                >
                  Try the walkthrough <Icon name="arrow" />
                </button>
                <a href={repo} target="_blank" rel="noreferrer">
                  GitHub ↗
                </a>
              </div>
            </div>
            <Demo />
          </div>
          <section>
            <h2>How the system fits together</h2>
            <div className="wg-stack">
              {[
                [
                  "source",
                  "Source analysis",
                  "Spring Boot uses Git and JavaParser to inspect committed Java source, declarations and supported REST relationships.",
                ],
                [
                  "database",
                  "Saved graphs",
                  "PostgreSQL stores projects, dependency graphs and comparisons. Clerk identity and backend ownership checks separate users’ projects.",
                ],
                [
                  "explorer",
                  "Interactive review",
                  "Next.js and React Flow show dependencies, evidence paths and suggested tests. Static evidence cannot predict runtime failure.",
                ],
              ].map(([icon, title, text]) => (
                <div key={title}>
                  <Icon name={icon as "source" | "database" | "explorer"} />
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              ))}
            </div>
          </section>
          <section className="wg-credit">
            <div className="wg-eyebrow">Academic project</div>
            <h3>
              Dependency Graph Reconstruction and Change Impact Analysis for
              Microservice-Based Software Evolution
            </h3>
            <h2>Project team</h2>
            <p>B. Narayana · S. Karthik Goud · R. Suhas</p>
            <p>Project guide · Mr. C. V. Ajay Kumar</p>
            <a
              href={repo + "/blob/main/docs/phase-iv-c.md"}
              target="_blank"
              rel="noreferrer"
            >
              Evaluation methodology and limitations ↗
            </a>
          </section>
        </>
      ) : view === "guide" ? (
        <>
          <header>
            <div className="wg-eyebrow">Guided walkthrough</div>
            <h1>How it works</h1>
            <p>
              Follow a change from Java source to a regression test shortlist.
              The example works without importing a repository.
            </p>
          </header>
          <div className="wg-split">
            <section className="wg-steps">
              <div
                className="wg-progress"
                aria-label={`Step ${step + 1} of ${steps.length}`}
              >
                {steps.map(([name], i) => (
                  <i key={name} data-on={i <= step} />
                ))}
              </div>
              {steps.map(([name, destination, description], i) => (
                <div key={name}>
                  <button
                    type="button"
                    aria-expanded={step === i}
                    onClick={() => setStep(i)}
                  >
                    <span>0{i + 1}</span>
                    {name}
                  </button>
                  {step === i && (
                    <div className="wg-body">
                      <p>{description}</p>
                      <div className="wg-tip">
                        <small>In the sample</small>
                        {tips[i]}
                      </div>
                      {action(destination)}
                    </div>
                  )}
                </div>
              ))}
              <div className="wg-actions">
                <button
                  type="button"
                  disabled={!step}
                  onClick={() => setStep(step - 1)}
                >
                  ← Previous
                </button>
                <small>
                  {step + 1} / {steps.length}
                </small>
                <button
                  type="button"
                  onClick={() =>
                    step === steps.length - 1 ? go("docs") : setStep(step + 1)
                  }
                >
                  {step === steps.length - 1 ? "Documentation" : "Next step"} →
                </button>
              </div>
            </section>
            <Demo key={step} stage={step} />
          </div>
        </>
      ) : (
        <>
          <header>
            <div className="wg-eyebrow">Workspace reference</div>
            <h1>Documentation</h1>
            <p>
              Find a workflow, interpret a result or troubleshoot missing
              evidence.
            </p>
          </header>
          <section className="wg-help">
            <div className="wg-find">
              <Icon name="search" />
              <input
                type="search"
                aria-label="Search documentation"
                value={query}
                placeholder="Search by topic, feature or question…"
                onChange={(e) => search(e.target.value)}
              />
            </div>
            <div className="wg-choices">
              {["All", ...new Set(docs.map((d) => d[0]))].map((t) => (
                <button
                  type="button"
                  key={t}
                  aria-label={t}
                  aria-pressed={topic === t}
                  onClick={() => filter(t)}
                >
                  {t}{" "}
                  <small>
                    {t === "All"
                      ? docs.length
                      : docs.filter((d) => d[0] === t).length}
                  </small>
                </button>
              ))}
            </div>
            <div className="wg-demo-head">
              <small role="status">
                {entries.length} {entries.length === 1 ? "article" : "articles"}
              </small>
              {entries.length > 0 && (topic !== "All" || query) && (
                <button
                  type="button"
                  onClick={() => {
                    filter("All");
                    search("");
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>
            {entries.map(([group, title, text, to]) => (
              <details key={title}>
                <summary>
                  <strong>{title}</strong>
                  <small>{group}</small>
                </summary>
                <p>{text}</p>
                {action(to)}
              </details>
            ))}
            {!entries.length && (
              <div className="wg-actions">
                No matching articles.
                <button
                  type="button"
                  onClick={() => {
                    filter("All");
                    search("");
                  }}
                >
                  Clear filters
                </button>
              </div>
            )}
          </section>
        </>
      )}
      <div className="wg-bottom">
        {(["about", "guide", "docs"] as const)
          .filter((v) => v !== view)
          .map((v) => (
            <button type="button" key={v} onClick={() => go(v)}>
              <Icon name={v} />
              {v === "guide"
                ? "How it works"
                : v === "docs"
                  ? "Documentation"
                  : "About"}
            </button>
          ))}
      </div>
    </article>
  );
}
