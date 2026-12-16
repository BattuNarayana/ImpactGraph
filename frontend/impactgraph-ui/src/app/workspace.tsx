import type { ReactNode } from "react";

const icons = {
  dashboard: "M3 11l9-8 9 8v10h-7v-6h-4v6H3z",
  about: "M12 11v6 M12 7v1 M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
  guide: "M4 4h16v16H4z M10 8l6 4-6 4z",
  docs: "M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h4",
  brand: "M5 6h6v6H5z M13 13h6v6h-6z M11 9h5v4 M8 12v4h5",
  repositories: "M3 6h7l2 2h9v11H3z",
  overview: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  explorer: "M3 10h5v5H3z M16 3h5v5h-5z M16 16h5v5h-5z M8 12h4V5h4 M12 12v6h4",
  impact: "M3 13h4l3-8 4 14 3-8h4",
  changes: "M6 5v14 M6 11h6a5 5 0 0 0 5-5 M4 3h4v4H4z M15 3h4v4h-4z M4 17h4v4H4z",
  collapse: "M3 4h18v16H3z M9 4v16",
  search: "M15 15l5 5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0",
  arrow: "M5 12h14 M13 6l6 6-6 6",
  source: "M8 7l-5 5 5 5 M16 7l5 5-5 5",
} as const;

export function Icon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]} /></svg>;
}

export const views = { dashboard: "Dashboard", about: "About", guide: "How it works", docs: "Documentation", repositories: "Repositories", overview: "Architecture overview", explorer: "Dependency explorer", impact: "Change impact", changes: "Change Intelligence" } as const;
export type View = keyof typeof views;

export function Workspace({ view, navigate, collapsed, toggle, project, children }: {
  view: View; navigate: (view: View) => void; collapsed: boolean; toggle: () => void; project: string; children: ReactNode;
}) {
  return <div className={`workspace ${collapsed ? "compact" : ""}`}>
    <aside className="rail">
      <div className="brand"><span className="mark"><Icon name="brand" /></span><strong>ImpactGraph</strong></div>
      <nav aria-label="Workspace navigation">{([["General",["dashboard","about","guide"]],["Workspace",["repositories","overview","explorer","impact","changes"]],["Resources",["docs"]]] as const).map(([group,keys]) => <div key={group} className="contents"><h2>{group}</h2>{keys.map(key =>
        <button key={key} type="button" aria-label={views[key]} title={views[key]} aria-current={view === key ? "page" : undefined} onClick={() => {navigate(key); window.scrollTo(0,0);}}>
          <Icon name={key} /><span>{views[key]}</span>
        </button>)}</div>)}</nav>
      <button className="rail-toggle" type="button" onClick={toggle} aria-label={collapsed ? "Expand navigation" : "Collapse navigation"} aria-expanded={!collapsed}><Icon name="collapse" /><span>Collapse navigation</span></button>
    </aside>
    <main className="work"><header className="crumb"><Icon name="repositories" /><span>{project}</span><span aria-hidden="true">/</span><strong>{views[view]}</strong></header>{children}</main>
  </div>;
}

export function Metric({ label, value }: { label: string; value: number }) {
  return <div className="metric"><span>{label}</span><strong>{value.toLocaleString()}</strong></div>;
}
