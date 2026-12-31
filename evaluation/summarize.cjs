// Generate portable results from a finished run, including raw timings for inspection.
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict');
const dir=fs.realpathSync(process.argv[2]);
assert.ok(dir.startsWith(p.resolve('.git','ivc-run-')));
const load=k=>JSON.parse(fs.readFileSync(p.join(dir,k+'.json'),'utf8'));
const optional=k=>fs.existsSync(p.join(dir,k+'.json'))?load(k):null;
const metrics=load('metrics'),m=require('./manifest.json');
assert.deepEqual(metrics,require('./score.cjs').score(load));
function stats(a){
 const s=a.slice().sort((a,b)=>a-b),n=s.length;
 return {n,median:(s[Math.floor((n-1)/2)]+s[Math.floor(n/2)])/2,
  p95:n>=20?s[Math.ceil(.95*n)-1]:null,max:s[n-1]};
}
const timing=load('timings'),summary={};
for(const cached of [false,true]){
 const rows=timing.runs.filter(r=>!r.warmup&&r.cached===cached);
 const map=summary[cached?'cached':'rebuild']={};
 for(const k of Object.keys(rows[0].ns))map[k]=stats(rows.map(r=>r.ns[k]/1e6));
 map.heapMiB=stats(rows.map(r=>r.heapDeltaBytes/1048576));
}
const pg=optional('postgres'),publicReport=optional('petclinic');
if(pg)summary.savedMixedHTTP=stats(pg.saved.slice(3));
const observational=publicReport&&{before:publicReport.before,after:publicReport.after,
 base:publicReport.selection.base,target:publicReport.selection.target,
 changes:publicReport.changes.length,impacts:publicReport.impacts.length,
 ranked:publicReport.selection.ranked,example:publicReport.selection.rows.find(r=>r.test.method==='shouldCreatePetWithoutBodyId')};
const facts=load('mixed'),supplement=optional('supplement');
const result={schema:1,inputs:m.revisions,metrics,observational,supplement,summary,
 before:facts.before,after:facts.after,hardware:load('hardware'),timing,pg};
fs.writeFileSync(p.join(dir,'results.json'),JSON.stringify(result,null,2)+'\n');
const table=(name,values)=>['## '+name,'','| Measure | TP | FP | FN | Precision | Recall | F1 |',
 '|---|---:|---:|---:|---:|---:|---:|',...Object.entries(values).map(([key,x])=>
 '| '+[key,x.tp,x.fp,x.fn,...[x.precision,x.recall,x.f1].map(n=>n===null?'undefined':n.toFixed(4))].join(' | ')+' |'),''];
const a=metrics.impacts,b=metrics.tests;
const lines=['# Static benchmark v1','', 'Only the predeclared projections are scored. See docs/phase-iv-c.md for denominators and limits.','',
 ...table('Base edges',metrics.typed),...table('Mixed base-side impacts',{all:a.overall,direct:a.direct,indirect:a.indirect,
 directBaseline:a.directOnly,reachabilityBaseline:a.reachable,literalMismatch:a.mismatch}),
 ...table('Logic target tests',{discovery:b.discovery,recommendations:b.recs,direct:b.direct,indirect:b.indirect}),
 '## Author-defined review preferences','',
 ...Object.entries(metrics.risk).map(([key,v])=>'- '+key+' agreed on '+v.correct+'/'+v.pairs+' ordered pairs with '+v.missing+
 ' missing. Top '+v.k+' overlap was '+v.overlap+'/'+v.k+'.'),'',
 '## Retrieval','',...b.atK.map((x,i)=>'- At '+x.k+' positions, '+x.hits+' of six relevant tests versus '+b.identityAtK[i].hits+' by identity.'),'',
 '## Median elapsed milliseconds','','| Stage | Graph rebuild | Graph reuse |','|---|---:|---:|',
 ...Object.keys(summary.rebuild).filter(k=>k!=='heapMiB').map(k=>'| '+k+' | '+summary.rebuild[k].median.toFixed(3)+' | '+summary.cached[k].median.toFixed(3)+' |'),
 '',pg?'Separate saved HTTP median '+summary.savedMixedHTTP.median.toFixed(3)+' ms and p95 '+summary.savedMixedHTTP.p95.toFixed(3)+' ms.':'No HTTP sample.',
 '', 'Static associations cannot establish runtime coverage, regressions or calibrated probabilities.',''];
fs.writeFileSync(p.join(dir,'report.md'),lines.join('\n'));
