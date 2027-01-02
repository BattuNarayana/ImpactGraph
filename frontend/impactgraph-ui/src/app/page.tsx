"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useState } from "react";
import "./landing.css";
import { ImpactIntro, ImpactLogo } from "./impact-logo";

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
  "Clerk",
];

const services = [
  "Payments",
  "Inventory",
  "Orders",
  "Billing",
  "Checkout",
  "Gateway",
];

const edges = [
  [0, 2],
  [0, 3],
  [1, 3],
  [2, 4],
  [3, 5],
  [2, 5],
];

const roles = [
  "Changed",
  "Direct impact",
  "Indirect impact",
  "Outside path",
];

const icons = {
  graph:
    "M6 3h5v5H6z M2 16h5v5H2z M17 16h5v5h-5z M8.5 8v4H4.5v4 M8.5 12h11v4",

  change:
    "M6 3v12 M18 9v2a5 5 0 0 1-5 5H9 M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6",

  test:
    "M9 3h6 M10 3v7L4 19a1.5 1.5 0 0 0 1.3 2h13.4a1.5 1.5 0 0 0 1.3-2l-6-9V3 M7 15h10",

  arrow:
    "M4 12h16 M13 5l7 7-7 7",

  external:
    "M7 17 17 7 M7 7h10v10",

  service:
    "M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10",

  reset:
    "M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5",

  code:
    "M8 6l-6 6 6 6 M16 6l6 6-6 6 M14 3l-4 18",
} as const;

function Icon({
  name,
  size = 20,
}: {
  name: keyof typeof icons;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  );
}

function Logo() {
  return (
    <Link
  href="/"
  className="ig-logo"
  aria-label="ImpactGraph home"
>
  <ImpactLogo
    size={36}
    variant="compact"
    motion="static"
  />
</Link>
  );
}

// Follow dependency relationships toward affected consumers.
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
  const [replay, setReplay] = useState(0);

  const paths = trace(root);

  const longest = Array.from(paths.values()).at(-1)!;

  const role = (i: number) =>
    paths.has(i)
      ? Math.min(paths.get(i)!.length - 1, 2)
      : 3;

  const direct = services.filter((_, i) => role(i) === 1).length;

  const indirect = services.filter((_, i) => role(i) === 2).length;

  function selectService(index: number) {
    select(index);
    setReplay((value) => value + 1);
  }

  return (
    <section
      className="ig-demo"
      id="demo"
      aria-label="Interactive change impact example"
    >
      <div className="ig-demo-top">
        <div className="ig-demo-title">
          <Icon name="graph" size={18} />
          Impact explorer
        </div>

        <div className="ig-demo-controls">
          <span className="ig-sample">
            <i />
            Sample graph
          </span>

          <button
            type="button"
            className="ig-reset"
            title="Reset example"
            aria-label="Reset example"
            onClick={() => selectService(0)}
          >
            <Icon name="reset" size={16} />
          </button>
        </div>
      </div>

      <div className="ig-demo-context">
        <span>Simulating change in</span>
        <strong>{services[root]}Service</strong>
      </div>

      <div className="ig-field">
        <svg
          className="ig-connections"
          viewBox="0 0 100 360"
          preserveAspectRatio="none"
          aria-hidden="true"
          key={`${root}-${replay}`}
        >
          {edges.map(([a, b]) => {
            const x = a % 2 ? 74 : 26;
            const y = 60 + Math.floor(a / 2) * 120;

            const endX = b % 2 ? 74 : 26;
            const endY = 60 + Math.floor(b / 2) * 120;

            const d = `
              M ${x} ${y}
              C ${x} ${y + 82},
              ${endX} ${endY - 82},
              ${endX} ${endY}
            `;

            const active = paths.has(a);

            return (
              <g
                key={`${a}-${b}`}
                className={`ig-r${active ? role(b) : 3}`}
              >
                <path
                  d={d}
                  className="ig-edge"
                  opacity={active ? 0.65 : 0.2}
                />

                {active && (
                  <path
                    d={d}
                    pathLength="100"
                    className="ig-travel"
                    style={{
                      animationDelay: `${role(a) * 0.65}s`,
                    }}
                  />
                )}
              </g>
            );
          })}
        </svg>

        {services.map((name, i) => (
          <button
            type="button"
            key={name}
            aria-pressed={root === i}
            onClick={() => selectService(i)}
            className={`ig-node ig-r${role(i)}`}
            style={{
              left: i % 2 ? "74%" : "26%",
              top: `${60 + Math.floor(i / 2) * 120}px`,
            }}
          >
            <div className="ig-node-icon">
              <Icon name="service" size={19} />
            </div>

            <div className="ig-node-copy">
              <b>{name}</b>
              <small>{roles[role(i)]}</small>
            </div>
          </button>
        ))}
      </div>

      <div className="ig-statistics" aria-live="polite">
        <div>
          <strong>{paths.size - 1}</strong>
          <span>Potentially affected</span>
        </div>

        <div>
          <strong className="ig-direct-count">{direct}</strong>
          <span>Direct impact</span>
        </div>

        <div>
          <strong className="ig-indirect-count">{indirect}</strong>
          <span>Indirect impact</span>
        </div>
      </div>

      <div className="ig-evidence">
        <span>Example impact path</span>

        <div className="ig-path">
          {longest.length === 1 ? (
            <small>No dependents in this example</small>
          ) : (
            longest.map((id, index) => (
              <div key={id}>
                {index > 0 && <Icon name="arrow" size={15} />}
                <strong>{services[id]}</strong>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="ig-demo-hint">
        Select any service to explore its potential impact.
      </div>
    </section>
  );
}

const steps = [
  {
    icon: "graph",
    title: "Map your architecture",
    description:
      "Import a Java repository and explore its classes, service boundaries, REST endpoints and dependencies.",
    tag: "Dependency reconstruction",
  },
  {
    icon: "change",
    title: "Trace every change",
    description:
      "Compare Git revisions and follow direct and indirect impact paths across connected components.",
    tag: "Change intelligence",
  },
  {
    icon: "test",
    title: "Prioritize your tests",
    description:
      "Review risk rankings, inspect supporting evidence and identify relevant regression tests.",
    tag: "Test prioritization",
  },
] as const;

export default function Home() {
  const { isSignedIn, isLoaded } = useAuth();

  return (
    <main className="ig-home">
      <ImpactIntro />
      <div className="ig-background" aria-hidden="true" />

      {/* Navigation */}

      <header className="ig-header">
        <div className="ig-wrap ig-navigation">
          <Logo />

          <nav aria-label="Landing page navigation">
            <a href="#demo">Interactive demo</a>

            <a href="#workflow">How it works</a>

            <a
              href={repo}
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub
              <Icon name="external" size={15} />
            </a>
          </nav>

          <Link
            className="ig-open"
            prefetch={false}
            href={
              isLoaded && !isSignedIn
                ? "/sign-in"
                : "/workspace"
            }
          >
            {isLoaded && !isSignedIn ? "Sign in" : "Workspace"}

            <Icon name="arrow" size={16} />
          </Link>
        </div>
      </header>

      {/* Hero section */}

      <div className="ig-wrap ig-hero">
        <section className="ig-intro">
          <div className="ig-kicker">
            <span className="ig-status-dot" />
            Java microservice analysis
          </div>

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
            Understand how code changes propagate across Java
            microservices. Explore dependencies, assess risks and
            identify the tests that matter before you merge.
          </p>

          <div className="ig-actions">
            <Link
              href="/workspace"
              prefetch={false}
              className="ig-primary"
            >
              Open workspace
              <Icon name="arrow" size={19} />
            </Link>

            <a
              href={repo}
              target="_blank"
              rel="noopener noreferrer"
              className="ig-secondary"
            >
              <Icon name="code" size={19} />
              View source
            </a>
          </div>

          <div className="ig-note">
            <span>Static analysis</span>
            <i />
            <span>Evidence-based insights</span>
          </div>
        </section>

        <Demo />
      </div>

      {/* Technology ribbon */}

      <div className="ig-strip">
        <div className="ig-wrap ig-ribbon">
          <span className="ig-built">Built with</span>

          <div className="ig-window">
            <div className="ig-track">
              {[0, 1, 2, 3].map((k) => (
                <div key={k} aria-hidden={k !== 0}>
                  {stack.map((technology) => (
                    <b key={technology}>{technology}</b>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Workflow */}

      <section id="workflow" className="ig-wrap ig-workflow">
        <div className="ig-section-heading">
          <span className="ig-section-label">
            How it works
          </span>

          <h2>
            From Git diff to
            <em> test plan.</em>
          </h2>

          <p>
            Follow the evidence from a changed component to the
            services and tests that depend on it.
          </p>
        </div>

        <div className="ig-steps">
          {steps.map((step, i) => (
            <article key={step.title} className="ig-step">
              <div className="ig-step-top">
                <div className="ig-step-icon">
                  <Icon name={step.icon} size={25} />
                </div>

                <span>0{i + 1}</span>
              </div>

              <h3>{step.title}</h3>

              <p>{step.description}</p>

              <div className="ig-step-tag">
                {step.tag}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Final call to action */}

      <section className="ig-wrap ig-cta">
        <div>
          <h2>Explore your own codebase.</h2>

          <p>
            Import a public Java repository and discover how its
            components connect.
          </p>
        </div>

        <Link
          href="/workspace"
          prefetch={false}
          className="ig-primary"
        >
          Get started
          <Icon name="arrow" size={19} />
        </Link>
      </section>

      {/* Footer */}

      <footer className="ig-wrap ig-footer">
        <Logo />

        <span>Static analysis identifies potential impacts.</span>

        <a
          href={`${repo}/blob/main/docs/phase-iv-c.md`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Evaluation methodology
          <Icon name="external" size={15} />
        </a>
      </footer>
    </main>
  );
}