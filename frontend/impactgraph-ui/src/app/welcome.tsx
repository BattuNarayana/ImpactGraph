import { useState } from "react";
import { Icon, Metric, type View } from "./workspace";
import { buildDependencyIndex, traceDependents } from "@/lib/dependency-explorer";
import "./welcome.css";

const components = ["Checkout", "Orders", "Returns", "Payments", "Ledger"];
const links = [[0,1],[1,3],[2,3],[3,4]];
const sample = buildDependencyIndex(components, links.map(([a,b]) => ({
  id: a+"-"+b, source: components[a], target: components[b],
})));
const points = [[62,76],[204,76],[204,230],[349,153],[495,153]];

function Demo() {
  const [target, select] = useState("Ledger");
  const { hops } = traceDependents(sample, target);
  return <figure className="demo">
    <figcaption>Interactive demo · Sample checkout system</figcaption>
    <div className="diagram">
      <svg viewBox="0 0 560 300" aria-hidden="true">
        {links.map(([a,b]) => {
          const [x,y] = points[b], [u,v] = points[a];
          return <path key={a} className={hops.has(components[b]) ? "flowing" : ""}
            d={`M${x} ${y} C${x-84} ${y} ${u+84} ${v} ${u} ${v}`} />;
        })}
      </svg>
      {components.map((name,i) => {
        const distance = hops.get(name);
        return <button key={name} onClick={() => select(name)} aria-pressed={name===target}
          className={distance ? "reached" : ""}
          style={{left:points[i][0]/5.6+"%",top:points[i][1]/3+"%"}}>
          {name}<small>{distance===0?"Change":distance===1?"Direct":distance?"Indirect":"Outside path"}</small>
        </button>;
      })}
    </div>
    <p aria-live="polite">Changing <strong>{target}</strong> may affect {hops.size-1} other {hops.size===2?"class":"classes"}. Select a class to trace its impact.</p>
  </figure>;
}

const stages = [
  ["Import","Connect a public GitHub repository containing Java source."],
  ["Analyze","Static analysis reads Java declarations and detects references between classes."],
  ["Reconstruct","Each class becomes a node. An arrow from Orders to Payments means Orders uses Payments."],
  ["Explore","Expand Uses to follow dependencies or Used by to find the classes that rely on this one."],
  ["Anticipate","Select Ledger in the sample. Payments depends on it directly. Orders depends on it through Payments."],
  ["Understand","Review direct dependents first, then follow longer paths to decide which callers need tests."],
];
const features = [
  ["overview","Architecture intelligence","See the structure reconstructed from Java source and find frequently used classes."],
  ["explorer","Dependency discovery","Follow a reference from a caller to the class it uses."],
  ["impact","Change impact analysis","Trace direct and indirect dependents before editing a class."],
  ["explorer","Interactive graph exploration","Expand one branch at a time and inspect source files without losing your place."],
] as const;

export type Analysis = { project: string; target: string; count: number };
type Repository = { id: number; projectName: string };
type Props = {
  view: View; navigate: (view: View) => void; projects: Repository[];
  current?: Repository; summary: {totalClasses:number; totalDependencies:number};
  ready: boolean; busy: boolean; history: Analysis[];
  open: (id:number, view:View) => void;
};

export function Welcome({view,navigate,projects,current,summary,ready,busy,history,open}:Props) {
  const [stage, choose] = useState(0);
  const start = <div className="actions">
    <button className="primary" onClick={()=>navigate("repositories")}>Analyze a repository <Icon name="arrow"/></button>
    {view!=="guide" && <button className="secondary" onClick={()=>navigate("guide")}>Explore demo</button>}
  </div>;
  if(view==="guide") return <article className="welcome">
    <h1>How it works</h1><p>Follow a change from source code to the classes that may need review.</p>
    <div className="pipeline">{stages.map(([name],i)=>
      <button key={name} onClick={()=>choose(i)} aria-pressed={stage===i}>0{i+1} · {name}</button>)}</div>
    <section className="split"><div><h2>{stages[stage][0]}</h2><p aria-live="polite">{stages[stage][1]}</p>
      {stage<5 && <button className="secondary" onClick={()=>choose(stage+1)}>Next stage <Icon name="arrow"/></button>}
    </div><Demo/></section>{start}
  </article>;
  if(view==="about") return <article className="welcome">
    <h1>Making software complexity visually understandable.</h1>
    <p>ImpactGraph turns Java source into a map of dependencies. When a shared class changes, the code that needs review may live several packages away.</p>
    <section className="split"><div><h2>From files to relationships</h2>
      <p>A directory lists files. It leaves you to work out which callers depend on Ledger.</p>
      <pre>{["Checkout.java","Ledger.java","Orders.java","Payments.java","Returns.java"].join("\n")}</pre>
      <p>Follow the highlighted paths to see why a change to Ledger could reach checkout.</p></div><Demo/></section>
    <h2>Built on static analysis</h2><p>Spring Boot scans Java source and stores a directed graph in PostgreSQL. The Next.js explorer uses React Flow to reveal connections on demand. A dependency suggests where to review and test. Runtime behavior still depends on how the code executes.</p>{start}
  </article>;
  if(view==="docs") return <article className="welcome">
    <h1>Documentation</h1>
    <p>Understand dependencies. Anticipate impact. Engineer with confidence.</p>
    {[
      ["Import and rescan","Paste a public GitHub repository URL under Repositories. Open a saved project and use Rescan project to rebuild its graph from the stored source."],
      ["Find a starting point","Search Architecture overview by Java class or package. Used by counts distinct direct dependents. Select a row to open the map."],
      ["Read the graph","An arrow points to a dependency. Use + Uses or + Used by on a card, More for additional neighbors, and Collapse all branches to return to the focus. Drag the background to pan and use the lower-left controls to zoom or fit."],
      ["Evaluate a change","Select a card, then Analyze in the inspector. Open an affected row to see a representative shortest dependency path. Direct means one edge, indirect means two or more."],
      ["Troubleshoot missing results","Check that Spring Boot is reachable and the stored project path contains Java source. Retry after restoring the connection. A missing path means the saved graph cannot explain that API result."],
    ].map(([name,text])=><details key={name}><summary>{name}</summary><p>{text}</p></details>)}{start}
  </article>;
  return <article className="welcome">
    <section className="split hero"><div><h1>Understand your codebase <em>beyond the code.</em></h1>
      <p>ImpactGraph reconstructs software architecture, uncovers hidden dependency relationships, and helps developers anticipate the ripple effects of code changes across complex software systems.</p>{start}</div><Demo/></section>
    <h2>Workspace overview</h2>
    {ready ? <section className="metrics">
      <Metric label="Imported repositories" value={projects.length}/>
      <Metric label={current ? "Classes · "+current.projectName : "Analyzed classes"} value={summary.totalClasses}/>
      <Metric label={current ? "Dependencies · "+current.projectName : "Dependencies"} value={summary.totalDependencies}/>
    </section> : <p role="status">{busy?"Loading workspace…":"Workspace data unavailable."}</p>}
    <section className="recents"><div><h3>Recent repositories</h3>
      {projects.slice(0,4).map(p=><div className="recent" key={p.id}><strong>{p.projectName}</strong>
        <button disabled={busy} onClick={()=>open(p.id,"explorer")}>Explore</button>
        <button disabled={busy} onClick={()=>open(p.id,"impact")}>Analyze</button></div>)}
      {ready && !projects.length && <p>Import a repository to start your workspace.</p>}</div>
      <div><h3>Recent impact analyses · This session</h3>
        {history.length ? history.map((item,i)=><div className="recent" key={i}>
          <strong>{i===0?"Latest · ":""}{item.project} / {item.target}</strong><span>{item.count} affected</span></div>) :
          <p>Run a change analysis to see your latest repository and affected classes here.</p>}</div>
    </section>
    <h2>Explore the platform</h2>
    {features.map(([key,name,description])=><button className="feature" key={name} onClick={()=>navigate(projects.length?key:"guide")}>
      <Icon name={key}/><strong>{name}</strong><span>{description}</span><Icon name="arrow"/></button>)}
  </article>;
}
