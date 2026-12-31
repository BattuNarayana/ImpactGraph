import {useEffect, useState} from "react";
import {testPage, type TestReview} from "@/lib/test-review";

type Report={
  base:string;target:string;
  changes:{kind:string;before:string;after:string;oldSource:string;newSource:string}[];
  impacts:{evidence:{origin:number;revision:string;path:{from:string;to:string;source:string;kind:string}[]}[]}[];
};
const label=(s:string)=>s.replaceAll("_"," ");

export function TestPrioritization({api,data}:{api:string;data:Report}){
  const [review,setReview]=useState<TestReview>();
  const [error,fail]=useState("");
  const [attempt,retry]=useState(0);
  const [page,turn]=useState(0);
  const [selected,pick]=useState(0);
  const [query,search]=useState("");
  const [association,link]=useState("");
  const [risk,priority]=useState("");
  const [status,life]=useState("");
  useEffect(()=>{
    const task=new AbortController();
    const params=new URLSearchParams({base:data.base,target:data.target});
    // Let a discarded development mount cancel before it takes the server's comparison slot.
    const pending=setTimeout(()=>{
      fetch(api+"/tests?"+params,{signal:AbortSignal.any([task.signal,AbortSignal.timeout(240000)]),cache:"no-store"})
        .then(async response=>{
          const result=await response.json().catch(()=>null);
          if(!response.ok || result?.version!==1 || result.base!==data.base || result.target!==data.target)
            throw new Error(result?.message || "No matching test report. Both saved Git revisions must be available.");
          if(!task.signal.aborted)setReview(result);
        }).catch(e=>{if(!task.signal.aborted)fail(e.message);});
    },0);
    return ()=>{clearTimeout(pending);task.abort();};
  },[api,data.base,data.target,attempt]);
  if(error)return <p role="alert">Test evidence unavailable. {error} <button className="secondary" onClick={()=>{fail("");retry(attempt+1);}}>Retry</button></p>;
  if(!review)return <p role="status">Inspecting Java test declarations in both Git revisions…</p>;
  const filters=[
    {name:"Association",value:association,set:link,options:["DIRECT","INDIRECT","SERVICE","NONE","EXCLUDED","BASE_ONLY"]},
    {name:"Component priority",value:risk,set:priority,options:["HIGH","MEDIUM","REVIEW_REQUIRED","LOW","UNRATED"]},
    {name:"Test change",value:status,set:life,options:["ADDED","MODIFIED","UNCHANGED","REMOVED","UNKNOWN"]},
  ];
  const {total,items}=testPage(review.rows,query,association,risk,status,page);
  const row=items[selected],match=row?.match,s=match?.signal;
  const change=s && data.changes[s.origin-1];
  const proof=s && data.impacts[s.impactIndex]?.evidence[s.evidenceIndex];
  function reset(){turn(0);pick(0);}
  return <section className="risk-review">
    <h2>Test Prioritization</h2>
    <p className="ci-muted">{review.ranked} ranked · {review.targetCount} target declarations · {review.baseCount} base declarations</p>
    <p className="ci-description">Static review of JUnit sources in src/test/java. No tests ran. An absent link does not rule out impact. Dynamic, parameterized, generated, inherited and non-Java tests may be missing.</p>
    <p className="ci-muted">Observed declarations (base / target) {review.observedBase} / {review.observedTarget} · Indexed (base / target) {review.baseCount} / {review.targetCount} · Eligible target candidates {review.candidates} · Excluded {review.excludedCount} · Unknown lifecycle {review.unknownCount}</p>
    <p className="ci-muted">Discovery omissions {review.discoveryOmitted} · Output omissions {review.omitted}. Search and filters cover the {review.rows.length} retained rows only.</p>
    {review.notes.map(note=><p className="ci-warning" key={note}>{note}</p>)}
    <input className="w-full" aria-label="Search tests" placeholder="Find a test, service or component" value={query} onChange={e=>{search(e.target.value);reset();}}/>
    <div className="ci-reference-filters">
      {filters.map(f=><label key={f.name}>{f.name}<select className="w-full" value={f.value}
        onChange={e=>{f.set(e.target.value);reset();}}><option value="">All</option>
        {f.options.map(v=><option key={v} value={v}>{label(v)}</option>)}</select></label>)}
    </div>
    {!row?<p className="ci-empty">{!review.eligible?"No supported or excluded test declarations were discovered.":"No matches among the available rows."}</p>:
    <div className="ci-impact-layout">
      <div className="ci-evidence-list">
        <div className="ci-impact-list">{items.map((r,i)=><button key={r.test.id} className="ci-impact-item" aria-pressed={selected===i} onClick={()=>pick(i)}>
          <small data-priority={r.match?.signal.risk}>{r.match?.signal.risk && label(r.match.signal.risk)+" / "}{label(r.association)} · {r.status}</small>
          <strong>{r.test.id}</strong><small>{label(r.recommendation)}</small>
        </button>)}</div>
        <div><button className="secondary" disabled={!page} onClick={()=>{turn(page-1);pick(0);}}>Previous</button>
          <span> {page*15+1}–{page*15+items.length} of {total} </span>
          <button className="secondary" disabled={(page+1)*15>=total} onClick={()=>{turn(page+1);pick(0);}}>Next</button></div>
      </div>
      <div className="risk-detail">
        <h2>{label(row.recommendation)}</h2>
        <strong>{row.test.id}</strong>
        <p>{row.test.framework} · {row.test.service || row.test.module}</p>
        <p>{row.association==="BASE_ONLY"?"Base only":"Target"} · {row.revision.slice(0,9)} · {row.status}</p>
        <code>{row.test.source}</code>
        {row.previousSource && row.association!=="BASE_ONLY" && <p>Base declaration · {row.previousSource}</p>}
        {row.diagnostics.map(issue=><p key={issue} className="ci-warning">{issue}</p>)}
        {s && !change && <p role="alert">Change evidence unavailable. Do not rely on this selection.</p>}
        {match?.reference?.kind==="MVC_DECLARATION" && <p>Class-level MVC configuration. No individual method execution was verified.</p>}
        {s && change && <>
          <h3>Why this test</h3>
          <p>{label(row.association)} · Component priority {label(s.risk)}</p>
          {match.reference?<p>{match.reference.kind} → {match.reference.component}<br/>{match.reference.source}</p>:
            <p>Spring context in the changed service. No method-level link was established.</p>}
          {match.path.map((edge,i)=><p key={i}>{edge.from} → {edge.to}<br/>{edge.kind} · {edge.source}</p>)}
          <p>{s.component} · {s.revision===data.base?"Historical base evidence":"Target evidence"} · {s.revision.slice(0,9)}</p>
          <p>Origin #{s.origin} · {label(change.kind)} · {s.revision===data.base?change.before:change.after}</p>
          <code>{s.revision===data.base?change.oldSource:change.newSource}</code>
          {proof && proof.origin===s.origin && proof.revision===s.revision && <details><summary>Impact evidence</summary>
            {proof.path.map((edge,i)=><p key={i}>{edge.from} → {edge.to}<br/>{edge.kind} · {edge.source}</p>)}</details>}
        </>}
        {!!row.test.links.length && <details><summary>Observed references ({row.test.links.length})</summary>
          {row.test.links.map(l=><p key={l.component}>{l.component} · {l.kind} · {l.source}</p>)}</details>}
      </div>
    </div>}
  </section>;
}
