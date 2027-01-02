// A decorative network. These paths never represent imported project data.
const routes = [
  "M-8 154H93L155 216H284L318 250H410",
  "M93 154V84H189L221 52H324",
  "M-8 554H69L166 457H244L298 403H381",
  "M69 554V669H150L206 725H336",
  "M166 457V360L128 322H-8",
  "M150 669V617L199 568H301",
];

const nodes = [
  [93, 154],
  [155, 216],
  [284, 216],
  [189, 84],
  [324, 52],
  [69, 554],
  [166, 457],
  [244, 457],
  [381, 403],
  [150, 669],
  [206, 725],
  [128, 322],
  [301, 568],
];

export default function GlobalBackground() {
  return (
    <div className="ig-network" aria-hidden="true">
      {["left", "right"].map((side, index) => (
        <svg
          key={side}
          className={`ig-network-${side}`}
          viewBox="0 0 420 800"
          preserveAspectRatio="none"
          focusable="false"
        >
          <g fill="none" stroke="currentColor">
            {routes.map((d) => (
              <path key={d} d={d} />
            ))}
            {[0, 2, 3].map((route, i) => (
              <path
                key={route}
                className="ig-network-signal"
                d={routes[route]}
                pathLength={100}
                style={{ animationDelay: `-${i * 3.1 + index * 1.6}s` }}
              />
            ))}
          </g>
          {nodes.map(([x, y], i) => (
            <g key={i} transform={`translate(${x} ${y})`}>
              {i % 3 === 0 && (
                <circle
                  className="ig-network-halo"
                  r="9"
                  style={{ animationDelay: `-${i * 0.57 + index}s` }}
                />
              )}
              <circle r={i % 3 === 0 ? 3.4 : 2.4} fill="#bfa8ff" />
            </g>
          ))}
        </svg>
      ))}
    </div>
  );
}
