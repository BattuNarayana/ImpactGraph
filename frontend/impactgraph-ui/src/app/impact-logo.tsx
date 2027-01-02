"use client";

import { useId } from "react";
import "./impact-logo.css";

type LogoProps = {
  /** Height of the mark in CSS pixels. */
  size?: number;
  variant?: "full" | "compact" | "mark";
  motion?: "static" | "intro" | "short" | "loop";
  decorative?: boolean;
};

export function ImpactLogo({
  size = 34,
  variant = "compact",
  motion = "static",
  decorative = false,
}: LogoProps) {
  const id = "ig" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const paint = (name: string) => "url(#" + id + name + ")";
  const compact = variant === "compact";
  const width = variant === "mark" ? 100 : compact ? 478 : 238;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className={"ig-brand-art ig-motion-" + motion}
      viewBox={`0 0 ${width} 100`}
      height={size}
      width={(width * size) / 100}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : "ImpactGraph"}
      focusable="false"
    >
      <defs>
        <linearGradient id={id + "arc"} x1="0" y1="0" x2="1" y2=".64">
          <stop stopColor="#8792ff" />
          <stop offset=".35" stopColor="#d397fc" />
          <stop offset=".7" stopColor="#a27af8" />
          <stop offset="1" stopColor="#7050e8" />
        </linearGradient>
        <linearGradient
          id={id + "cap"}
          gradientUnits="userSpaceOnUse"
          x1="46"
          x2="76"
        >
          <stop stopColor="#869dfc" />
          <stop offset="1" stopColor="#ba82f7" />
        </linearGradient>
        <linearGradient
          id={id + "stem"}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="52"
          x2="0"
          y2="90"
        >
          <stop stopColor="#6351d8" />
          <stop offset="1" stopColor="#bc8ffc" />
        </linearGradient>
        <linearGradient id={id + "dot"} x1="0" y1="0" x2=".7" y2="1">
          <stop stopColor="#d4adff" />
          <stop offset="1" stopColor="#8870f3" />
        </linearGradient>
        <linearGradient id={id + "type"}>
          <stop stopColor="#c3a4fc" />
          <stop offset="1" stopColor="#f5eaff" />
        </linearGradient>
      </defs>
      <g
        className="ig-brand-symbol"
        transform={variant === "mark" ? "translate(11 0)" : undefined}
      >
        <path
          className="ig-stroke ig-stem"
          d="M72 92.4V54"
          pathLength="1"
          stroke={paint("stem")}
          strokeWidth="8.2"
          fill="none"
        />
        <path
          className="ig-stroke ig-cap"
          d="M76.1 54H46.4"
          pathLength="1"
          stroke={paint("cap")}
          strokeWidth="8.2"
          fill="none"
        />
        <circle
          className="ig-brand-dot"
          cx="72"
          cy="39.1"
          r="5.9"
          fill={paint("dot")}
        />
        <path
          className="ig-stroke ig-arc"
          d="M74 88.8 A45 45 0 1 1 73 10.6"
          pathLength="1"
          stroke={paint("arc")}
          strokeWidth="8.2"
          fill="none"
        />
      </g>
      {variant !== "mark" && (
        <g
          transform={
            compact ? "translate(94 25) scale(2.42)" : "translate(82 40)"
          }
        >
          <g className="ig-brand-word">
            <g
              fill="none"
              stroke="#f3f5ff"
              strokeWidth="3.1"
              strokeLinejoin="round"
            >
              <path d="M2 0V18 M8 18V5 M8 10C8 4 16.5 3 16.5 10V18 M16.5 10C16.5 4 25 3 25 10V18" />
              <path d="M30 5V23 M56 5V18 M70.5 7.8A6 6 0 1 0 70.5 15.2 M77 1.5V14Q77 17 80.5 16.6 M73 6H82" />
              <circle cx="35.4" cy="11.5" r="5.5" />
              <circle cx="49.9" cy="11.5" r="5.5" transform="translate(1 0)" />
            </g>
            <g stroke={paint("type")} fill="none" strokeWidth="2.35">
              <path d="M99.5 4.6A8 8 0 1 0 100.7 10H93 M105 5V18 M105 11Q105 5 111 5.7 M124 5V18 M129 5V23 M145 0V18 M145 11C145 4 154 4 154 10V18" />
              <circle cx="118.5" cy="11.5" r="5.7" />
              <circle cx="134.6" cy="11.5" r="5.7" />
            </g>
          </g>
        </g>
      )}
    </svg>
  );
}

// Static script only. It runs as the browser parses the initial homepage,
// before hydration. Client-side returns to the homepage keep the intro off.
const playIntro = `
(function () {
  var intro = document.currentScript.parentElement;
  if (!intro || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  try {
    var key = 'impactgraph.intro.v1';
    if (sessionStorage.getItem(key)) return;

  } catch {
    // Without storage, play once per full page load.
  }

  var frame, timer, done = false;
  function dismiss(event) {
    if (done) return;
    done = true;
    if (event && event.type !== 'pagehide') {
      try { sessionStorage.setItem(key, '1'); } catch {}
    }
    intro.removeAttribute('data-playing');
    intro.removeAttribute('data-waiting');
    window.removeEventListener('load', ready);
    document.removeEventListener('visibilitychange', ready);
    window.removeEventListener('keydown', dismiss);
    window.removeEventListener('pagehide', dismiss);
    intro.removeEventListener('pointerdown', dismiss);
    intro.removeEventListener('animationend', finish);
    cancelAnimationFrame(frame);
    clearTimeout(timer);
  }

  function finish(event) {
    if (event.target === intro && event.animationName === 'ig-dismiss') dismiss(event);
  }

  function ready() {
    if (done || document.hidden || document.readyState !== 'complete') return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(function () {
      if (done || document.hidden) return;
      document.removeEventListener('visibilitychange', ready);
      intro.removeAttribute('data-waiting');
      intro.setAttribute('data-playing', '');
      timer = setTimeout(dismiss, 5000);
    });
  }

  intro.setAttribute('data-waiting', '');
  intro.addEventListener('animationend', finish);
  intro.addEventListener('pointerdown', dismiss);
  window.addEventListener('keydown', dismiss);
  window.addEventListener('pagehide', dismiss);
  document.addEventListener('visibilitychange', ready);
  if (document.readyState === 'complete') ready();
  else window.addEventListener('load', ready, { once: true });
})();
`;

export function ImpactIntro() {
  return (
    <div className="ig-brand-intro" aria-hidden="true" suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: playIntro }} />
      <ImpactLogo size={190} variant="full" motion="intro" decorative />
      <span>Click or press any key to skip</span>
    </div>
  );
}
