const fs=require('node:fs'),path=require('node:path'),m=require('./manifest.json');
const unique=a=>[...new Set(a)].sort();
const ratio=(a,b)=>b?a/b:null;
function metric(ref,out){
 const a=new Set(ref),b=new Set(out);
 const missing=unique([...a].filter(x=>!b.has(x))),extra=unique([...b].filter(x=>!a.has(x)));
 const tp=a.size-missing.length,fp=extra.length,fn=missing.length;
 return {tp,fp,fn,precision:ratio(tp,b.size),recall:ratio(tp,a.size),f1:ratio(2*tp,a.size+b.size),missing,extra};
}
function distances(edges,root,one=false){
 const q=[root],d=new Map([[root,0]]);
 for(const at of q){
  for(const edge of edges){
   const [a,b]=edge.split(' ');
   if(b===at&&!d.has(a)){d.set(a,d.get(at)+1);q.push(a)}
  }
  if(one)break;
 }
 d.delete(root);return Object.fromEntries(d);
}
function agreement(groups,order){
 let pairs=0,correct=0,missing=0;
 for(const [i,g] of groups.entries())for(const x of g)for(const y of groups.slice(i+1).flat()){
  pairs++;const a=order.indexOf(x),b=order.indexOf(y);
  if(a<0||b<0)missing++;else if(a<b)correct++;
 }
 const k=groups[0].length,top=order.filter(x=>groups.flat().includes(x)).slice(0,k);
 return {pairs,correct,missing,agreement:ratio(correct,pairs),k,overlap:top.filter(x=>groups[0].includes(x)).length,top,order};
}
const ids={...Object.fromEntries(m.nodes.map(x=>[x,'atlas::atlas.'+x])),...m.ids};
const alias=id=>Object.keys(ids).find(k=>ids[k]===id)??id;
const key=e=>alias(e.from)+' '+alias(e.to);
function inScope(e){
 const a=alias(e.from),b=alias(e.to);
 if(['JAVA_TYPE','CALL'].includes(e.kind))return a!==b&&m.nodes.includes(a)&&m.nodes.includes(b);
 if(e.kind==='SERVICE_ROUTE')return a==='Gateway'&&b==='Buyer';
 return ['Dispatch','Legacy','Async','Gateway'].includes(a)&&['Ship','Rate','Book'].includes(b)&&Object.hasOwn(m.edges,e.kind);
}
function score(load){
 const graph=load(m.revisions.base),mix=load('mixed'),logic=load('logic'),neg=load('negative');
 const typed=Object.fromEntries(Object.entries(m.edges).map(([kind,ref])=>{
 const actual=unique(graph.edges.filter(e=>e.kind===kind&&inScope(e)).map(key));
 return [kind,{...metric(ref,actual),actual}];
 }));
 const universe=[...m.nodes,'Island','Dispatch','Caller','Legacy','Async','Gateway'];
 const observed=unique(graph.edges.filter(e=>universe.includes(alias(e.from))&&[...universe,'Ship','Rate','Book'].includes(alias(e.to))).map(key));
 const validEdges=new Set([...Object.values(m.edges).flat(),...m.extraPath]);
 const gold=[],pred=[],direct=[],reach=[],paths=[],mismatch=[],strata={};
 for(const [seed,targets] of Object.entries(m.impacts)){
  const tokens=out=>Object.keys(out).filter(x=>universe.includes(x)&&x!==seed).map(x=>seed+' '+x);
  gold.push(...tokens(targets));direct.push(...tokens(distances(observed,seed,true)));
  reach.push(...tokens(distances(observed,seed)));
  const actual={};
  for(const item of mix.impacts){
   const x=alias(item.component);if(!universe.includes(x)||x===seed)continue;
   for(const e of item.evidence){
    const change=mix.changes[e.origin-1];
    if(e.revision!==m.revisions.base||change?.kind!==m.origins[seed]||alias(change.before)!==seed)continue;
    actual[x]=e.distance;
    let current=seed;
    const supported=e.path.every(h=>{
      const ok=alias(h.to)===current&&validEdges.has(key(h))&&graph.edges.some(z=>JSON.stringify(z)===JSON.stringify(h))&&/:[1-9][0-9]*$/.test(h.source);
      current=alias(h.from);return ok;
    });
    paths.push({seed,x,origin:e.origin,distance:e.distance,correct:e.distance===targets[x],
       valid:supported&&current===x&&e.path.length===e.distance&&e.classification===(e.distance===1?'DIRECT':'INDIRECT')});
    if(e.reason==='V1_STATIC_MISMATCH')mismatch.push(x+' '+seed);
   }
  }
  pred.push(...tokens(actual));strata[seed]={actual,...metric(tokens(targets),tokens(actual))};
 }
 const byDistance=kind=>metric(gold.filter(x=>{const [s,t]=x.split(' ');return (m.impacts[s][t]===1)===kind}),
 paths.filter(x=>(x.distance===1)===kind).map(x=>x.seed+' '+x.x));
 const risk={};
 for(const [scenario,groups] of Object.entries(m.risk)){
  const report=load(scenario);
  const records=report.risk.findings.map(f=>{
   const item=report.impacts[f.impactIndex],v=item.evidence[f.evidenceIndex];
   return {id:alias(item.component),priority:f.priority,points:f.severityPoints+f.exposurePoints,
    provenance:v.origin===f.origin&&v.revision===f.revision&&report.changes[v.origin-1]?.origin===v.origin};
  });
  risk[scenario]={...agreement(groups,records.map(f=>f.id)),records};
 }

 const t=m.tests;
 const id=x=>t.others[x]??t.owner+x+'()';
 const rows=logic.selection.rows;
 const name=r=>[...t.present,...t.absent,...t.excluded].find(x=>id(x)===r.test.id)??r.test.id;
 const eligible=rows.filter(r=>!['EXCLUDED','BASE_ONLY'].includes(r.association));
 const relevant=[...t.direct,...t.indirect],judged=[...relevant,...t.controls];
 const run=rows.filter(r=>r.recommendation==='REVIEW_TO_RUN');
 const ranked=run.map(name).filter(x=>judged.includes(x));
 const alphabetical=eligible.map(name).filter(x=>judged.includes(x)).sort((a,b)=>id(a)<id(b)?-1:1);
 function atK(order){return m.k.map(k=>{const hits=order.slice(0,k).filter(x=>relevant.includes(x)).length;
  return {k,hits,recall:hits/relevant.length,precision:hits/k};});}
 const testReport={discovery:metric(t.present,eligible.map(name)),ranked,alphabetical,
  recs:metric(relevant,ranked),atK:atK(ranked),identityAtK:atK(alphabetical),
  leaked:run.filter(r=>[...t.absent,...t.excluded].includes(name(r))||r.revision!==m.revisions.logic).map(name),
  status:rows.map(r=>[name(r),r.association,r.status,r.recommendation]),
  lifecycle:Object.entries(t.life).map(([x,status])=>[x,status,rows.find(r=>name(r)===x)?.status??'missing'])};
 for(const group of ['direct','indirect']){
  const observed=run.filter(r=>judged.includes(name(r))&&r.test.links.some(l=>{
    const a=alias(l.component);
    return group==='direct'?a==='Kernel':a!=='Kernel'&&Object.hasOwn(m.impacts.Kernel,a);
  })).map(name);
  testReport[group]=metric(t[group],observed);
 }
 const same=load('same'),cap=load('cap').selection;
 return {version:1,typed,impacts:{overall:metric(gold,pred),direct:byDistance(true),indirect:byDistance(false),
  directOnly:metric(gold,direct),reachable:metric(gold,reach),mismatch:metric(m.mismatch,mismatch),paths,strata,
  islandHits:pred.filter(x=>x.endsWith(' Island')),shared:paths.filter(x=>x.x==='Both').map(x=>x.seed)},
  risk,tests:testReport,negative:{unknown:graph.unknown,
   diagnostics:rows.filter(r=>r.diagnostics.length).map(r=>[name(r),r.diagnostics]),
   ...neg,cap:[cap.targetCount,cap.rows.length,cap.omitted,cap.notes],
   same:[same.changes.length,same.impacts.length,same.selection.ranked]}};
}
function save(dir){
 const result=score(n=>JSON.parse(fs.readFileSync(path.join(dir,n+'.json'),'utf8')));
 fs.writeFileSync(path.join(dir,'metrics.json'),JSON.stringify(result,null,2)+'\n');
 console.log('Scored frozen corpus');
}
module.exports={save,score,metric,distances,agreement};
