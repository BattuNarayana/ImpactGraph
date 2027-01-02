import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import "./auth.css";

type AuthShellProps = {
  children: ReactNode;
  mode: "sign-in" | "sign-up";
};

function Brand() {
  return (
    <Link href="/" className="auth-brand">
      <svg
        width="36"
        height="36"
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M6 28L18 7L30 28Z"
          stroke="#a78bfa"
          strokeWidth="2"
        />

        <circle cx="18" cy="7" r="5.5" fill="#c4b5fd" />
        <circle cx="6" cy="28" r="5.5" fill="#8b5cf6" />
        <circle cx="30" cy="28" r="5.5" fill="#818cf8" />
      </svg>

      <span>ImpactGraph</span>
    </Link>
  );
}

function ServiceIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2l9 5v10l-9 5-9-5V7z" />
      <path d="M3 7l9 5 9-5M12 12v10" />
    </svg>
  );
}

function ArchitectureVisual() {
  return (
    <div className="auth-visual" aria-hidden="true">
      <svg
        className="auth-lines"
        viewBox="0 0 500 290"
        preserveAspectRatio="none"
        fill="none"
      >
        <path
          d="M250 48 V100 Q250 120 230 120 H115 Q95 120 95 140 V170"
          className="auth-edge"
        />

        <path
          d="M250 48 V100 Q250 120 270 120 H385 Q405 120 405 140 V170"
          className="auth-edge"
        />

        <path
          d="M95 170 V205 Q95 225 115 225 H250 V255"
          className="auth-edge"
        />

        <path
          d="M405 170 V205 Q405 225 385 225 H250 V255"
          className="auth-edge"
        />

        <path
          d="M250 48 V100 Q250 120 230 120 H115 Q95 120 95 140 V170"
          className="auth-flow auth-flow-purple"
          pathLength="100"
        />

        <path
          d="M250 48 V100 Q250 120 270 120 H385 Q405 120 405 140 V170"
          className="auth-flow auth-flow-purple"
          pathLength="100"
        />

        <path
          d="M95 170 V205 Q95 225 115 225 H250 V255"
          className="auth-flow auth-flow-blue"
          pathLength="100"
        />

        <path
          d="M405 170 V205 Q405 225 385 225 H250 V255"
          className="auth-flow auth-flow-blue"
          pathLength="100"
        />
      </svg>

      <div className="auth-service auth-origin">
        <ServiceIcon />
        <div>
          <strong>PaymentService</strong>
          <small>Changed component</small>
        </div>
      </div>

      <div className="auth-service auth-orders">
        <ServiceIcon />
        <div>
          <strong>OrderService</strong>
          <small>Direct impact</small>
        </div>
      </div>

      <div className="auth-service auth-billing">
        <ServiceIcon />
        <div>
          <strong>BillingService</strong>
          <small>Direct impact</small>
        </div>
      </div>

      <div className="auth-service auth-checkout">
        <ServiceIcon />
        <div>
          <strong>CheckoutService</strong>
          <small>Indirect impact</small>
        </div>
      </div>
    </div>
  );
}

export default function AuthShell({
  children,
  mode,
}: AuthShellProps) {
  const signingIn = mode === "sign-in";

  return (
    <main className="auth-page">
      <section className="auth-left">
        <div className="auth-grid" />

        <div className="auth-left-header">
          <Brand />
        </div>

        <div className="auth-story">
          <div className="auth-eyebrow">
            <span />
            Change impact analysis
          </div>

          <h1>
            {signingIn ? (
              <>
                Pick up where
                <br />
                <em>you left off.</em>
              </>
            ) : (
              <>
                Know your code.
                <br />
                <em>Before it changes.</em>
              </>
            )}
          </h1>

          <p>
            {signingIn
              ? "Return to your repositories, explore dependencies and continue reviewing changes across your services."
              : "Discover how your Java microservices connect, understand change impact and prioritize regression tests."}
          </p>

          <ArchitectureVisual />
        </div>

        <div className="auth-left-footer">
          <span>Dependency graphs</span>
          <i />
          <span>Risk intelligence</span>
          <i />
          <span>Test prioritization</span>
        </div>
      </section>

      <section className="auth-right">
        <div className="auth-right-header">
          <div className="auth-mobile-brand">
            <Brand />
          </div>

          <Link href="/" className="auth-back">
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 12H4M11 5l-7 7 7 7" />
            </svg>

            Back to home
          </Link>
        </div>

        <div className="auth-form-area">
          <div className="auth-form-container">
            <Suspense
              fallback={
                <div className="auth-loading" role="status">
                  <div className="auth-spinner" />
                  <span>Loading authentication...</span>
                </div>
              }
            >
              {children}
            </Suspense>

            <div className="auth-secure">
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect
                  x="5"
                  y="10"
                  width="14"
                  height="11"
                  rx="2"
                />
                <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                <path d="M12 14v3" />
              </svg>

              Authentication powered by Clerk
            </div>
          </div>
        </div>

        <div className="auth-right-footer">
          ImpactGraph · Java Microservice Intelligence
        </div>
      </section>
    </main>
  );
}