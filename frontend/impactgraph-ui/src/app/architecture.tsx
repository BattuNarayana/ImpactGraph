import "./architecture-theme.css";
import dagre from "@dagrejs/dagre";
import { ReactFlow, Position, Background, Controls, MarkerType } from "@xyflow/react";
import { useState } from "react";
import { affectedServices, coverage, internalPaths, isContract, type Report, type Handler, type Client } from "@/lib/service-impact";

function Evidence({link}: {link:Client}) {
  const {call,candidates,resolution} = link.match;
  const route = call.destination;
  return <div className="path">
    <strong>{call.callerService} → {route.service} · {link.kind} · {route.verb} {route.path}</strong>
    <p>{link.method} · {call.source}</p>
    {resolution==="SERVICE_ONLY" ? <p>Route to service only · no handler inferred</p> :
      !isContract(resolution) && <p>{resolution} · excluded from propagation</p>}
    {candidates.map((endpoint,i) => <p key={i}>Handler · {endpoint.source}</p>)}
  </div>;
}

function Topology({report, selected, paths, visit}:{
  report:Report; selected:string; paths:Map<string,Client[]>; visit:(id:string)=>void;
}) {
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({rankdir:"LR",nodesep:24,ranksep:86});
  graph.setDefaultEdgeLabel(()=>({}));
  const modules=report.modules.filter(m=>m.service);
  for (const m of modules) graph.setNode(m.name,{width:176,height:46});
  const links=new Map<string,Client>();
  const resolutions=new Map<string,Set<string>>();
  for (const link of report.clients) {
    const {resolution,call}=link.match;
    if(!isContract(resolution) && resolution!=="SERVICE_ONLY") continue;
    const key=JSON.stringify([call.callerService,call.destination.service]);
    const previous=links.get(key);
    const statuses=resolutions.get(key) ?? new Set<string>();
    statuses.add(resolution);
    resolutions.set(key,statuses);
    links.set(key,previous ? {...link,kind:[...new Set([...previous.kind.split(" + "),link.kind])].join(" + ")} : link);
    graph.setEdge(call.callerService,call.destination.service);
  }
  dagre.layout(graph);
  const nodes=modules.map(m=>{
    const pos=graph.node(m.name);
    const active=m.directory===selected;
    const distance=paths.get(m.name)?.length;
    const role=active?"selected":distance===1?"direct":distance && distance>1?"indirect":"regular";
    return {id:m.directory||".",position:{x:pos.x-88,y:pos.y-23},data:{label:<div className="architecture-node-label"><strong title={m.name}>{m.name}</strong><small>{active?"Selected service":role==="direct"?"Direct impact":role==="indirect"?`Indirect · ${distance} hops`:"Service"}</small></div>},
      sourcePosition:Position.Right,targetPosition:Position.Left,
      className:`architecture-node ${role}`,style:{width:176,borderRadius:9}};
  });
  const edges=Array.from(links,([id,link])=>{
    const {callerService,destination}=link.match.call;
    const source=modules.find(m=>m.name===callerService)?.directory||".";
    const target=modules.find(m=>m.name===destination.service)?.directory||".";
    const statuses=resolutions.get(id);
    const partial=statuses?.has("SERVICE_ONLY") ?? false;
    const mixed=partial && (statuses?.size ?? 0)>1;
    const color=partial?"#fbbf24":"#34d399";
    return {id,source,target,label:`${link.kind} · ${mixed?"Mixed":partial?"Service only":"Resolved"}`,markerEnd:{type:MarkerType.ArrowClosed,color},
      style:{stroke:color,strokeWidth:2,strokeDasharray:partial?"6 4":undefined},labelBgStyle:{fill:"#191e29"},labelStyle:{fill:color,fontSize:10}};
  });
  return <><div className="architecture-canvas">
    <ReactFlow nodes={nodes} edges={edges} fitView fitViewOptions={{maxZoom:1.1}}
      nodesDraggable={false} nodesConnectable={false} onNodeClick={(_,node)=>visit(node.id==="."?"":node.id)}>
      <Background color="#303747" gap={20} size={1}/><Controls showInteractive={false}/>
    </ReactFlow>
  </div><div className="architecture-legend"><span className="resolved">Resolved contract</span><span className="partial">Service-only / mixed route</span><span>Arrows: caller → destination</span><span>Unresolved links: diagnostics below</span></div></>;
}

function ServiceMap({report,focus,classes,edges}:{
  report:Report; focus:(id:string)=>void; classes:ReadonlySet<string>;
  edges:{source:string;target:string}[];
}) {
  const services=report.modules.filter(m=>m.service);
  const [selected,select]=useState(services[0]?.directory);
  const [internal,setInternal]=useState("");
  const [endpoint,setEndpoint]=useState<Handler>();
  const [change,setChange]=useState("Removal");
  const [replacement,replace]=useState("");
  const [query,setQuery]=useState("");
  const current=services.find(m=>m.directory===selected);
  const counts=coverage(report.clients);
  const unresolved=report.clients.filter(c=>!isContract(c.match.resolution));
  const contracts=internalPaths(report,current?.name ?? "",internal);
  const original=change==="HTTP method change"?endpoint?.route.verb:endpoint?.route.path;
  const proposed=change==="HTTP method change"?replacement.trim().toUpperCase():replacement.trim();
  const changed=!endpoint || change==="Removal" || (proposed!==original && (change==="HTTP method change"?/^(POST|GET|PUT|DELETE|PATCH)$/.test(proposed):proposed.startsWith("/")));
  const paths=affectedServices(changed?report.clients:[],current?.name ?? "",internal?[...contracts.keys()]:endpoint);
  const owned=new Set(current?.classes);
  const pkg=(name:string)=>name.substring(0,name.lastIndexOf(".")) || "(default)";
  const packages=new Set(edges.filter(e=>owned.has(e.source) && pkg(e.source)!==pkg(e.target))
    .map(e=>pkg(e.source)+" → "+pkg(e.target)));
  function visit(directory:string) {
    select(directory);
    setInternal("");
    setEndpoint(undefined);
    setQuery("");
  }
  return <>
    <div className="bar"><h2>Service map · {services.length} candidates</h2><span>Static source analysis</span></div>
    <div className="tools flex-wrap" aria-label="Communication coverage">
      {Object.entries(counts).map(([key,count])=><span key={key} className="path"><strong>{count}</strong> {key}</span>)}
    </div>
    <p className="px-4 text-sm text-[var(--soft)]">Resolved means a unique static contract. Partial means a route identifies only a service. A route and a Java call count separately.</p>
    {!!services.length && <Topology report={report} selected={selected} paths={paths} visit={visit} />}
    <div className="tools flex-wrap">
      {services.map(m=><button key={m.directory} aria-label={"Service "+m.name} aria-pressed={selected===m.directory}
        className={selected===m.directory?"primary":"secondary"} onClick={()=>visit(m.directory)}>
        {m.name}{paths.has(m.name) ? " · "+paths.get(m.name)?.length+" hops" : ""}
      </button>)}
    </div>
    {!current ? <p className="empty">No unique Spring Boot entry point found in a supported module.</p> :
      <div className="overview-grid p-4">
        <section>
          <h2>{current.name} · REST contracts</h2>
          <details className="my-3"><summary>Module evidence · {current.directory || "root"}</summary>
            {current.evidence.map(e=><p key={e} className="path">{e}</p>)}
          </details>
          {report.handlers.filter(h=>h.route.service===current.name).map((h,i)=>
            <button className="row" key={i} aria-pressed={endpoint===h} onClick={()=>{setInternal("");setEndpoint(h);}}>
              <strong>{h.route.verb} {h.route.path}</strong><span>{h.method}</span>
            </button>)}
          <label className="block my-4">Trace an internal change
            <select className="w-full" aria-label="Internal change target" value={internal}
              onChange={e=>{setEndpoint(undefined);setInternal(e.target.value);}}>
              <option value="">Select a class</option>
              {[...owned].map(id=><option key={id} value={id}>{id}</option>)}
            </select>
          </label>
          <details className="my-4"><summary>Packages and classes · {owned.size}</summary>
            <input aria-label="Filter service classes" placeholder="Class or package" value={query} onChange={e=>setQuery(e.target.value)} />
            {[...owned].filter(id=>id.toLowerCase().includes(query.toLowerCase())).slice(0,50).map(id=>
              <button className="row" key={id} disabled={!classes.has(id)} onClick={()=>focus(id)}>{id}</button>)}
            {[...packages].map(pair=><p key={pair} className="path">{pair}</p>)}
          </details>
          <h2>Outgoing communication</h2>
          {report.clients.filter(c=>c.match.call.callerService===current.name).map((link,i)=><Evidence key={i} link={link}/>)}
        </section>
        <section>
          <h2>{internal?"Potential behavior change":endpoint?"Contract change":"Service reachability"}</h2>
          {internal && <>
            <p className="path">{current.name} · {internal}</p>
            <p>These handler methods can reach the selected class. A behavior change is possible even when the contract stays compatible.</p>
            {!contracts.size && <p>No supported method path found. Dynamic calls and unresolved types can hide links.</p>}
            {[...contracts].map(([h,steps])=><div className="path" key={h.source+h.method}>
              <strong>{h.route.verb} {h.route.path} · {steps.length} internal calls</strong>
              <p>{h.method} · {h.source}</p>
              {steps.map(step=><p key={step.source+step.caller}>{step.caller} → {step.callee} · {step.source}</p>)}
            </div>)}
            <button className="secondary" onClick={()=>setInternal("")}>Show whole service</button>
          </>}
          {endpoint && <p>Withdrawing the old contract breaks requests that still require it, unless an alias or fallback serves them.</p>}
          {endpoint && <>
            <p className="path">{endpoint.route.verb} {endpoint.route.path}<br/>{endpoint.method}({endpoint.request}) → {endpoint.response}<br/>{endpoint.source}</p>
            <select aria-label="Proposed change" value={change} onChange={e=>{setChange(e.target.value);replace("");}}>
              <option>Removal</option><option>HTTP method change</option><option>Path change</option>
            </select>
            {change!=="Removal" && <input aria-label="Replacement" placeholder={change==="HTTP method change"?"New verb, e.g. PUT":"New path, e.g. /v2/charge"} value={replacement} onChange={e=>replace(e.target.value)} />}
            {!changed && <p>Enter a valid replacement different from the current contract.</p>}
            <p className="my-3 text-sm">{change} may invalidate callers if the original route is withdrawn.</p>
            <button className="secondary" onClick={()=>setEndpoint(undefined)}>Show whole service</button>
          </>}
          <p className="my-3 text-sm text-[var(--soft)]">Distance counts service boundaries. {internal?"Direct consumers reference a reachable handler.":"Review direct references first."} Longer paths show service reachability only. Runtime execution is unverified.</p>
          {changed && !paths.size && <p>No matched external callers.</p>}
          {[...paths].map(([name,path])=><details open key={name} className="mb-3">
            <summary>{name} · {path.length===1?"Direct":"Indirect"} · {path.length} {path.length===1?"hop":"hops"}</summary>
            <p className="path">{[current.name,...[...path].reverse().map(l=>l.match.call.callerService)].join(" → ")} · potential impact</p>
            {path.map((link,i)=><Evidence key={i} link={link}/>)}
          </details>)}
        </section>
      </div>}
    <details className="inset"><summary>Partial or unresolved communication and discovery notes ({unresolved.length+report.warnings.length})</summary>
      {unresolved.map((link,i)=><Evidence link={link} key={i}/>)}
      {report.warnings.map((warning,i)=><p className="path" key={i}>{warning}</p>)}
    </details>
  </>;
}

export function Architecture({api,...props}:Omit<Parameters<typeof ServiceMap>[0],"report"> & {api:string}) {
  const [report,setReport]=useState<Report>();
  const [status,setStatus]=useState("");
  async function scan() {
    setReport(undefined);
    setStatus("Reading Spring source…");
    try {
      const response=await fetch(api+"/architecture");
      if(!response.ok) throw new Error();
      setReport(await response.json());
      setStatus("");
    } catch { setStatus("Cannot read service sources. Check the project path and backend."); }
  }
  return <section className="panel mb-4">
    <div className="bar"><h2>Microservices</h2><button className="secondary" disabled={status.startsWith("Reading")} onClick={scan}>{report?"Scan again":"Discover services"}</button></div>
    {status && <p role="status" className="inset">{status}</p>}
    {report && <ServiceMap {...props} key={JSON.stringify(report.modules.map(m=>m.directory))} report={report}/>}
  </section>;
}
