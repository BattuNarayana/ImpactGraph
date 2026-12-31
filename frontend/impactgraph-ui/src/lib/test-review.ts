type Link={component:string;source:string;kind:string};
type Edge={from:string;to:string;source:string;kind:string};
export type ReviewRow={
  test:{id:string;source:string;module:string;service:string;framework:string;links:Link[]};
  revision:string;status:string;previousSource:string;association:string;recommendation:string;diagnostics:string[];
  match:null|{signal:{component:string;risk:string;origin:number;revision:string;impactIndex:number;evidenceIndex:number};
    reference:Link|null;path:Edge[]};
};
export type TestReview={base:string;target:string;targetCount:number;baseCount:number;eligible:number;ranked:number;
  observedBase:number;observedTarget:number;candidates:number;excludedCount:number;unknownCount:number;
  omitted:number;discoveryOmitted:number;notes:string[];rows:ReviewRow[]};

export function testPage(rows:ReviewRow[],query:string,association:string,risk:string,status:string,page:number){
  const needle=query.trim().toLowerCase();
  const matches=rows.filter(r=>
    (!association||r.association===association)&&(!status||r.status===status)&&
    (!risk||r.match?.signal.risk===risk)&&
    [r.test.id,r.test.service,r.test.source,r.match?.signal.component,...r.test.links.map(l=>l.component)]
      .some(v=>v?.toLowerCase().includes(needle)));
  return {total:matches.length,items:matches.slice(page*15,page*15+15)};
}
