import { ImpactLogo } from "../impact-logo";
import "./workspace-loading.css";

export default function WorkspaceLoading() {
  return (
    <main
      className="ig-loading"
      aria-busy="true"
      aria-label="Loading ImpactGraph workspace"
    >
      <div className="ig-loading-grid" aria-hidden="true" />

      <div className="ig-loading-glow" aria-hidden="true" />

      <svg
        className="ig-loading-network"
        viewBox="0 0 1200 700"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <g
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
        >
          <path d="M0 180H180L280 280H400" />
          <path d="M0 480H140L260 360H390" />
          <path d="M180 180V80H340" />
          <path d="M140 480V600H310" />

          <path d="M1200 180H1020L920 280H800" />
          <path d="M1200 480H1060L940 360H810" />
          <path d="M1020 180V80H860" />
          <path d="M1060 480V600H890" />
        </g>

        {[
          [180, 180],
          [280, 280],
          [140, 480],
          [260, 360],
          [340, 80],
          [310, 600],
          [1020, 180],
          [920, 280],
          [1060, 480],
          [940, 360],
          [860, 80],
          [890, 600],
        ].map(([x, y], index) => (
          <circle
            key={index}
            cx={x}
            cy={y}
            r="4"
            className="ig-loading-node"
            style={{
              animationDelay: `${index * 0.23}s`,
            }}
          />
        ))}
      </svg>

      <div className="ig-loading-content">
        <div className="ig-loading-logo">
          <ImpactLogo
            variant="compact"
            size={58}
            motion="static"
          />
        </div>

        <div className="ig-loading-line">
          <div />
        </div>

        <div className="ig-loading-status" role="status">
          <span className="ig-loading-dot" />

          <span>Preparing your workspace</span>

          <span className="ig-loading-ellipsis">
            <i />
            <i />
            <i />
          </span>
        </div>
      </div>
    </main>
  );
}