"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import "./graph-screen.css";

export function GraphScreen({
  children,
  count,
}: {
  children: ReactNode;
  count: string;
}) {
  const panel = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!expanded || !panel.current) return;
    const element = panel.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Keep keyboard navigation inside the map, including in the CSS fallback.
    const hidden: HTMLElement[] = [];
    for (
      let el: HTMLElement | null = element;
      el && el !== document.body;
      el = el.parentElement
    ) {
      for (const sibling of Array.from(el.parentElement?.children ?? [])) {
        if (
          sibling !== el &&
          sibling instanceof HTMLElement &&
          !sibling.inert
        ) {
          sibling.inert = true;
          hidden.push(sibling);
        }
      }
    }
    const button = toggle.current;
    const restore = () => {
      if (document.fullscreenElement !== element) setExpanded(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.fullscreenElement)
        setExpanded(false);
    };
    document.addEventListener("fullscreenchange", restore);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("fullscreenchange", restore);
      document.removeEventListener("keydown", escape);
      document.body.style.overflow = overflow;
      hidden.forEach((node) => (node.inert = false));
      button?.focus({ preventScroll: true });
    };
  }, [expanded]);

  function resize() {
    if (expanded) {
      if (
        document.fullscreenElement === panel.current &&
        document.fullscreenElement
      ) {
        void document.exitFullscreen().catch(() => setExpanded(false));
      } else setExpanded(false);
      return;
    }
    setExpanded(true);
    // The fixed panel fills the browser when native fullscreen is unavailable.
    void panel.current?.requestFullscreen?.().catch(() => {});
  }
  return (
    <section
      ref={panel}
      className={"panel map ig-map" + (expanded ? " ig-wide" : "")}
      aria-label="Dependency map"
    >
      <div className="bar">
        <h2>Dependency map</h2>
        <span>{count}</span>
        <button
          type="button"
          className="secondary ig-expand"
          ref={toggle}
          aria-pressed={expanded}
          onClick={resize}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="2"
            fill="none"
            aria-hidden="true"
          >
            <path
              d={
                expanded
                  ? "M3 8h5V3M16 3v5h5M3 16h5v5M16 21v-5h5"
                  : "M3 9V3h6M15 3h6v6M3 15v6h6M15 21h6v-6"
              }
            />
          </svg>
          {expanded ? "Exit full screen" : "Full screen"}
        </button>
      </div>
      {children}
    </section>
  );
}
