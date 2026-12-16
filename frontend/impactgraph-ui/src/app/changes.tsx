import { useEffect, useState } from "react";
import { Background, Controls, MarkerType, Position, ReactFlow } from "@xyflow/react";
import { Metric } from "./workspace";

type Commit={hash:string;author:string;timestamp:string;message:string};
type History={branches:{name:string;hash:string}[];commits:Commit[];shallow:boolean;more:boolean};
type Saved={base:string;target:string;created:string};
type Change={origin:number;kind:string;before:string;after:string;service:string;member:string;oldSource:string;newSource:string;consequence:string};
type Edge={from:string;to:string;kind:string;detail:string;source:string};
type Evidence={origin:number;revision:string;classification:string;distance:number;path:Edge[];incoming:number;outgoing:number;assessment:string};
type Impact={component:string;service:string;evidence:Evidence[]};
type Result=Saved & {
  elapsedMs:number; before:Record<string,number>;after:Record<string,number>;
  files:{before:string;after:string;status:string}[];
  changes:Change[];relationships:{operation:string;edge:Edge}[];
  impacts:Impact[];warnings:string[];references:{status:string;reference:string;source:string}[];
};

async function read<T>(url:string,signal:AbortSignal,body?:object):Promise<T>{
  const response=await fetch(url,{signal,cache:"no-store",...(body?{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)
  }:{})});
  const data=await response.json().catch(()=>null);
  if(!response.ok || !data) throw new Error(data?.message || "Request failed ("+response.status+"). Check the backend and local Git history.");
  return data;
}

function PathMap({item,report}:{item:Impact;report:Result}){
  const [index,select]=useState(0);
  const [step,inspect]=useState(0);
  const evidence=item.evidence[index];
  const change=report.changes[evidence.origin-1];
  const path=evidence.path;
  const ids=[path[0].to,...path.map(e=>e.from)];
  const nodes=ids.map((id,i)=>({id:String(i),position:{x:0,y:i*128},
    sourcePosition:Position.Bottom,targetPosition:Position.Top,
    data:{label:<span title={id}>{id.split("::").pop()?.split(".").pop()}</span>},
    style:{width:245,overflowWrap:"anywhere" as const,background:i===0?"#4a357a":"#242435",
      color:"#ffffff",borderColor:i===step+1?"#63d9de":"#9986de"}}));
  const edges=path.map((e,i)=>({id:String(i),source:String(i),target:String(i+1),label:e.kind,
    labelBgStyle:{fill:"#20202d"},labelStyle:{fill:"white"},markerEnd:{type:MarkerType.ArrowClosed,color:"#b297ff"}}));
  return <div className="min-w-0">
    <h2>{item.service || "Project"} · {item.component}</h2>
    <label>Origin and revision
      <select className="w-full" value={index} onChange={e=>{select(Number(e.target.value));inspect(0);}}>
        {item.evidence.map((v,i)=><option key={i} value={i}>#{v.origin} · {report.changes[v.origin-1].kind} · {v.revision===report.base?"base":"target"} · {v.distance} hops</option>)}
      </select>
    </label>
    <p className="path">{change.member || change.before || change.after}<br/>{change.consequence}</p>
    <p>{evidence.assessment} · {evidence.classification} · {evidence.distance} hops</p>
    <p>{evidence.incoming} incoming and {evidence.outgoing} outgoing relationships in this revision</p>
    <div className="h-80 bg-[#14141e]">
      <ReactFlow key={index} nodes={nodes} edges={edges} fitView fitViewOptions={{maxZoom:1}}
        onNodeClick={(_,n)=>inspect(Math.max(0,Number(n.id)-1))} nodesConnectable={false} nodesDraggable={false} minZoom={0.04}>
        <Controls showInteractive={false}/><Background color="#38344a"/>
      </ReactFlow>
    </div>
    <p>Arrows follow potential impact. Select a step for the underlying dependency.</p>
    {path.map((e,i)=><button key={i} className="row" aria-pressed={step===i} onClick={()=>inspect(i)}>{i+1} · {e.kind} · {e.from}</button>)}
    <p className="path">{path[step].from} depends on {path[step].to}<br/>{path[step].detail}<br/>{path[step].source}</p>
  </div>;
}

function Report({data}:{data:Result}){
  const [selected,pick]=useState(0);
  const [filter,search]=useState("");
  const [limit,more]=useState(40);
  const affected=data.impacts.filter(i=>(i.service+" "+i.component).toLowerCase().includes(filter.toLowerCase()));
  const services=new Set(data.impacts.map(i=>i.service).filter(Boolean));
  return <>
    <section className="metrics">
      <Metric label="Changed files" value={data.files.length}/>
      <Metric label="Classified changes" value={data.changes.length}/>
      <Metric label="Potential dependents" value={data.impacts.length}/>
    </section>
    <p className="path">Base {data.base}<br/>Target {data.target}<br/>Original analysis · {data.elapsedMs} ms</p>
    {data.base===data.target?<p className="notice">These commits are identical.</p>:
      !data.changes.length && <p className="notice">No semantic changes classified. Review the files and coverage below.</p>}
    <section className="panel p-4">
      <h2>Potential impact · {services.size} services</h2>
      <p>{[...services].join(" · ")}</p>
      <p>Static reachability suggests what to review. It cannot establish runtime failure. Multiple origins are grouped by component.</p>
      <input className="w-full my-3" aria-label="Filter affected components" placeholder="Find a service, class or endpoint" value={filter} onChange={e=>{search(e.target.value);pick(0);}}/>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="min-w-0 max-h-[650px] overflow-auto">
          {!affected.length && <p>No matching dependents.</p>}
          {affected.slice(0,limit).map((item,i)=><button className="row" key={item.component} aria-pressed={i===selected} onClick={()=>pick(i)}>
            <strong>{item.component}</strong><span>{item.service} · {item.evidence.length} paths</span></button>)}
          {affected.length>limit && <button className="secondary" onClick={()=>more(limit+40)}>Show more</button>}
        </div>
        {affected[selected] && <PathMap key={affected[selected].component} item={affected[selected]} report={data}/>}
      </div>
    </section>
    <details className="panel p-4" open><summary>Source changes · {data.changes.length}</summary>
      {data.changes.slice(0,limit).map(c=><div className="path" key={c.origin}>
        <strong>#{c.origin} · {c.kind} · {c.service}</strong><p>{c.before || "Added"} → {c.after || "Removed"}</p>
        <p>{c.member}</p><p>{c.oldSource} → {c.newSource}</p>{c.consequence}</div>)}
    </details>
    <details className="panel p-4"><summary>File changes · {data.files.length}</summary>
      {data.files.slice(0,limit).map((f,i)=><p key={i} className="path">{f.status} · {f.before} → {f.after}</p>)}
    </details>
    <details className="panel p-4"><summary>Relationship changes · {data.relationships.length}</summary>
      {data.relationships.slice(0,limit).map(({edge:e,operation},i)=><p className="path" key={i}>{operation} · {e.kind} · {e.from} → {e.to}<br/>{e.detail} · {e.source}</p>)}
    </details>
    <details className="panel p-4"><summary>Coverage and limitations · {data.warnings.length} notes</summary>
      <p>Base → target. External types are included among unbound references. An absent reference may have been removed or resolved.</p>
      {Object.entries(data.before).map(([k,v])=><p key={k}>{k} · {v} → {data.after[k]}</p>)}
      {data.warnings.slice(0,limit).map((w,i)=><p key={i} className="path">{w}</p>)}
      {data.references.slice(0,limit).map((r,i)=><p className="path" key={i}>{r.status} · {r.reference} · {r.source}</p>)}
    </details>
    {Math.max(data.files.length,data.changes.length,data.relationships.length,data.warnings.length,data.references.length)>limit &&
      <button className="secondary" onClick={()=>more(limit+80)}>Show more evidence</button>}
  </>;
}

export function Changes({api}:{api:string}){
  const [history,setHistory]=useState<History>();
  const [tip,branch]=useState("");
  const [baseTip,switchBase]=useState("");
  const [baseHistory,setBaseHistory]=useState<History>();
  const [baseOffset,basePage]=useState(0);
  const [offset,page]=useState(0);
  const [base,setBase]=useState("");
  const [target,setTarget]=useState("");
  const [saved,setSaved]=useState<Saved[]>([]);
  const [pending,request]=useState<{base:string;target:string}>();
  const [result,show]=useState<Result>();
  const [error,fail]=useState("");
  const [busy,status]=useState("Reading Git history…");
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    if(!baseTip)return;
    const task=new AbortController();
    read<History>(api+"/history?tip="+baseTip+"&offset="+baseOffset,AbortSignal.any([task.signal,AbortSignal.timeout(60000)]))
      .then(data=>{
        if(task.signal.aborted)return;
        setBaseHistory(old=>baseOffset && old?{...data,commits:[...old.commits,...data.commits]}:data);
        if(!baseOffset)setBase(data.commits[0]?.hash ?? "");
      }).catch(()=>{if(!task.signal.aborted)fail("Could not load the selected base branch. Retry or select another branch.");});
    return ()=>task.abort();
  },[api,baseTip,baseOffset,attempt]);
  useEffect(()=>{
    const task=new AbortController();
    const signal=AbortSignal.any([task.signal,AbortSignal.timeout(240000)]);
    async function run(){
      fail("");
      try{
        if(pending){
          status("Reading committed source, comparing both graphs and tracing dependents…");
          const data=await read<Result>(api+"/compare",signal,pending);
          if(!task.signal.aborted)show(data);
        }else{
          status("Reading local Git history…");
          const data=await read<History>(api+"/history?offset="+offset+(tip?"&tip="+tip:""),signal);
          if(task.signal.aborted)return;
          setHistory(old=>offset && old?{...data,commits:[...old.commits,...data.commits]}:data);
          if(!offset){if(!baseTip)setBase(data.commits[1]?.hash ?? "");setTarget(data.commits[0]?.hash ?? "");}
        }
        const recent=await read<Saved[]>(api+"/saved",signal);
        if(!task.signal.aborted)setSaved(recent);
      }catch(e){
        if(!task.signal.aborted)fail(e instanceof TypeError?"Backend unavailable. Check the startup terminal.":e instanceof Error?e.message:"Analysis failed.");
      }finally{if(!task.signal.aborted)status("");}
    }
    void run();
    return ()=>task.abort();
  },[api,tip,offset,pending,attempt,baseTip]);
  function compare(a:string,b:string){show(undefined);setBase(a);setTarget(b);request({base:a,target:b});}
  function revision(label:string,value:string,choose:(v:string)=>void){
    const choices=label==="Base revision" && baseTip?baseHistory:history;
    const c=choices?.commits.find(o=>o.hash===value);
    return <label className="min-w-0">{label}
      <select className="w-full" disabled={!!busy} value={value} onChange={e=>{show(undefined);choose(e.target.value);}}>
        {!c && <option value={value}>{value || "Choose revision"}</option>}
        {choices?.commits.map(o=><option key={o.hash} value={o.hash}>{o.hash.slice(0,9)} · {o.message}</option>)}
      </select>
      {c && <span className="block text-sm text-slate-300">{c.author} · {c.timestamp}<br/>{c.hash}</span>}
    </label>;
  }
  return <div className="grid min-w-0 gap-4 [overflow-wrap:anywhere]">
    {busy && <p role="status" className="notice">{busy}</p>}
    {error && <p role="alert" className="notice error">{error} <button disabled={!!busy} onClick={()=>retry(v=>v+1)}>Retry</button></p>}
    {history && <section className="panel grid gap-4 p-4">
      <div className="grid gap-4 md:grid-cols-2"><label>Base branch<select aria-label="Base branch" className="w-full" value={baseTip} disabled={!!busy} onChange={e=>{show(undefined);request(undefined);setBaseHistory(undefined);basePage(0);setBase("");switchBase(e.target.value);}}>
        <option value="">Same as target</option>{history.branches.map(b=><option key={b.name} value={b.hash}>{b.name}</option>)}
      </select></label>
      <label>Target branch<select aria-label="Target branch" className="w-full" value={tip} disabled={!!busy} onChange={e=>{show(undefined);page(0);request(undefined);branch(e.target.value);}}>
        <option value="">Current HEAD</option>{history.branches.map(b=><option key={b.name} value={b.hash}>{b.name}</option>)}
      </select></label>
      </div>
      {history.shallow && <p className="notice">Shallow repository. Only local commits are available. To extend trusted history, run git fetch --deepen=40 origin in that repository, then reopen this workspace.</p>}
      {!history.commits.length && <p>No local commits.</p>}
      <div className="grid gap-4 md:grid-cols-2">{revision("Base revision",base,setBase)}{revision("Target revision",target,setTarget)}</div>
      <div className="tools flex-wrap">
        <button className="primary" disabled={!!busy || !base || !target} onClick={()=>compare(base,target)}>Compare revisions</button>
        {baseTip && baseHistory?.more && <button className="secondary" disabled={!!busy} onClick={()=>basePage(baseOffset+50)}>Older base commits</button>}
        {history.more && <button className="secondary" disabled={!!busy} onClick={()=>{request(undefined);page(offset+50);}}>Older commits</button>}
      </div>
      {!!saved.length && <details><summary>Saved comparisons · {saved.length}</summary>{saved.map(s=><button key={s.base+s.target} className="row" disabled={!!busy} onClick={()=>compare(s.base,s.target)}>{s.base.slice(0,9)} → {s.target.slice(0,9)} · {s.created}</button>)}</details>}
    </section>}
    {result && <Report key={result.base+result.target} data={result}/>}
  </div>;
}
