"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useState } from "react";
import "./landing.css";

const repo = "https://github.com/BattuNarayana/ImpactGraph";
const stack = [
  "Java",
  "Spring Boot",
  "JavaParser",
  "PostgreSQL",
  "Next.js",
  "React Flow",
  "TypeScript",
  "Git",
];
const services = [
  "Payments",
  "Inventory",
  "Orders",
  "Billing",
  "Checkout",
  "Gateway",
];
// Example links point from dependency to consumer, in impact order.
const edges = [
  [0, 2],
  [0, 3],
  [1, 3],
  [2, 4],
  [3, 5],
  [2, 5],
];
const roles = ["Changed", "Direct", "Indirect", "Outside path"];

function trace(start: number) {
  const paths = new Map<number, number[]>([[start, [start]]]);
  const queue = [start];
  for (const node of queue) {
    for (const [from, to] of edges) {
      if (from !== node || paths.has(to)) continue;
      paths.set(to, [...paths.get(node)!, to]);
      queue.push(to);
    }
  }
  return paths;
}

function Demo() {
  const [root, select] = useState(0);
  const paths = trace(root);
  const longest = Array.from(paths.values()).at(-1)!;
  const role = (i: number) =>
    paths.has(i) ? Math.min(paths.get(i)!.length - 1, 2) : 3;
  return (
    <section className="ig-demo" id="demo" aria-label="Interactive example">
      <div className="ig-bar">
        <strong>Impact explorer</strong>
        <span>Sample graph</span>
      </div>
      <div className="ig-field">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
          key={root}
        >
          {edges.map(([a, b]) => {
            const x = a % 2 ? 74 : 26,
              y = 18 + Math.floor(a / 2) * 32;
            const end = b % 2 ? 74 : 26;
            const d =
              "M" +
              x +
              " " +
              y +
              " C" +
              x +
              " " +
              (y + 22) +
              " " +
              end +
              " " +
              (y + 10) +
              " " +
              end +
              " " +
              (y + 32);
            const active = paths.has(a);
            return (
              <g key={a + "-" + b} className={"ig-r" + (active ? role(b) : 3)}>
                <path d={d} opacity={active ? 0.75 : 0.34} />
                {active && (
                  <path
                    d={d}
                    pathLength="100"
                    className="ig-travel"
                    style={{ animationDelay: role(a) * 0.65 + "s" }}
                  />
                )}
              </g>
            );
          })}
        </svg>
        {services.map((name, i) => (
          <button
            key={name}
            aria-pressed={root === i}
            onClick={() => select(i)}
            className={"ig-node ig-r" + role(i)}
            style={{
              left: i % 2 ? "74%" : "26%",
              top: 18 + Math.floor(i / 2) * 32 + "%",
            }}
          >
            <b>{name}</b>
            <small>{roles[role(i)]}</small>
          </button>
        ))}
      </div>
      <div className="ig-result" aria-live="polite">
        <strong>{paths.size - 1} potentially affected</strong>
        <div>
          {longest.length === 1
            ? "No dependents in this example"
            : longest.map((i) => services[i]).join(" → ")}
        </div>
      </div>
      <p>Select any service. Pulses travel toward its dependents.</p>
    </section>
  );
}

const steps = [
  [
    "Map the architecture",
    "Import a Java repository. Explore classes, service boundaries and REST endpoints without running the imported code.",
  ],
  [
    "Trace a change",
    "Compare Git revisions. Follow a changed endpoint back to the clients and services that use it.",
  ],
  [
    "Plan your review",
    "Inspect the evidence behind each risk ranking. Find related regression tests and see where coverage is uncertain.",
  ],
];

export default function Home() {
  const { isSignedIn, isLoaded } = useAuth();
  const paused = false;
  return (
    <main className="ig-home">
      <header>
        <div className="ig-wrap ig-row">
          <Link href="/" className="ig-logo">
            <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
              <path
                d="M6 24L16 7L26 24Z"
                stroke="#aa93ff"
                strokeWidth="2"
                fill="none"
              />
              {[6, 16, 26].map((x) => (
                <circle
                  key={x}
                  cx={x}
                  cy={x === 16 ? 7 : 24}
                  r="5"
                  fill={x === 16 ? "#beacff" : "#8564ff"}
                />
              ))}
            </svg>
            ImpactGraph
          </Link>
          <nav>
            <a href="#workflow">How it works</a>
            <a href={repo}>GitHub ↗</a>
          </nav>
          <Link className="ig-open" prefetch={false} href={isLoaded && !isSignedIn ? "/sign-in" : "/workspace"}>
            {isLoaded && !isSignedIn ? "Sign in →" : "Workspace →"}
          </Link>
        </div>
      </header>
      <div className="ig-wrap ig-hero">
        <section>
          <div className="ig-kicker">Java · Change impact analysis</div>
          <h1>
            One change.
            <br />
            <em>
              What else
              <br />
              could break?
            </em>
          </h1>
          <p>
            Trace dependencies across Java microservices, review risks and
            decide which tests to run before you merge.
          </p>
          <div className="ig-actions">
            <Link href="/workspace" prefetch={false} className="ig-primary">
              Open workspace ↗
            </Link>
            <a href="#demo">Try the graph ↓</a>
          </div>
        </section>
        <Demo />
      </div>
      <div className="ig-strip">
        <div className="ig-wrap ig-row">
          <span>Built with</span>
          <div className="ig-window">
            <div
              className="ig-track"
              style={{ animationPlayState: paused ? "paused" : undefined }}
            >
              {[0, 1, 2, 3].map((k) => (
                <div key={k} aria-hidden={k !== 0}>
                  {stack.map((s) => (
                    <b key={s}>{s}</b>
                  ))}
                </div>
              ))}
            </div>
          </div>
          {/* <button
            onClick={() => pause(!paused)}
            aria-label={paused ? "Play ribbon" : "Pause ribbon"}
          >
            {paused ? "▶" : "Ⅱ"}
          </button> */}
        </div>
      </div>
      <section id="workflow" className="ig-wrap">
        <div className="ig-kicker">How it works</div>
        <h2>From Git diff to test plan</h2>
        <div className="ig-steps">
          {steps.map(([title, text], i) => (
            <article key={title}>
              <span>0{i + 1}</span>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
        <footer>
          Static analysis identifies possible impacts. Runtime behavior can
          differ.
          <a href={repo + "/blob/main/docs/phase-iv-c.md"}>
            Evaluation methodology ↗
          </a>
        </footer>
      </section>
    </main>
  );
}
