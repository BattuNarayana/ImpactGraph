export type Route = { service:string; verb:string; path:string };
export type Handler = { route:Route; method:string; request:string; response:string; source:string };
export type Client = {
  kind:string; method:string;
  match:{
    resolution:string;
    call:{callerService:string; destination:Route; source:string};
    candidates:{route:Route;source:string}[];
  };
};
export type Invocation = {service:string; caller:string; callee:string; source:string};
export type ChangeTarget =
  | {kind:"internal"; service:string; className:string}
  | {kind:"contract"; service:string; handler:Handler}
  | {kind:"service"; service:string};

export type Report = {
  modules:{name:string;directory:string;service:boolean;evidence:string[];classes:string[]}[];
  invocations?:Invocation[];
  handlers:Handler[]; clients:Client[]; warnings:string[];
};

export function coverage(clients:Client[]) {
  const totals={detected:clients.length,resolved:0,partial:0,ambiguous:0,unresolved:0};
  for(const {match} of clients) {
    if(match.resolution==="SERVICE_ONLY") totals.partial++;
    else if(match.resolution==="AMBIGUOUS") totals.ambiguous++;
    else if(isContract(match.resolution)) totals.resolved++;
    else totals.unresolved++;
  }
  return totals;
}

export function isContract(status:string) {
  return status==="UNIQUE_LITERAL" || status==="UNIQUE_TEMPLATE";
}

// Reverse method traversal stays inside one service. A missing call is not proof of isolation.
export function internalPaths(report:Report,service:string,className:string) {
  const paths=new Map<string,Invocation[]>();
  const incoming=new Map<string,Invocation[]>();
  for(const edge of report.invocations ?? []) {
    if(edge.service!==service) continue;
    const list=incoming.get(edge.callee) ?? [];
    list.push(edge);
    incoming.set(edge.callee,list);
    if(edge.callee.startsWith(className+".")) paths.set(edge.callee,[]);
  }
  for(const [method,path] of paths) {
    for(const edge of incoming.get(method) ?? []) {
      if(!paths.has(edge.caller)) paths.set(edge.caller,[edge,...path]);
    }
  }
  const contracts=new Map<Handler,Invocation[]>();
  for(const h of report.handlers) {
    if(h.route.service!==service) continue;
    if(h.method.startsWith(className+".")) contracts.set(h,[]);
    else if(paths.has(h.method)) contracts.set(h,paths.get(h.method)!);
  }
  return contracts;
}

export function affectedServices(clients:Client[], target:string, endpoint?:Handler | Handler[]) {
  const incoming = new Map<string, Client[]>();
  for (const link of clients) {
    const status=link.match.resolution;
    if (!isContract(status) && status!=="SERVICE_ONLY") continue;
    const provider = link.match.call.destination.service;
    if (endpoint && provider === target) {
      if(!isContract(status)) continue;
      const candidate=link.match.candidates[0];
      const {verb,path}=candidate.route ?? link.match.call.destination;
      const targets=Array.isArray(endpoint)?endpoint:[endpoint];
      if (!targets.some(h=>verb===h.route.verb && path===h.route.path && candidate.source===h.source)) continue;
    }
    const list = incoming.get(provider) ?? [];
    list.push(link);
    incoming.set(provider,list);
  }
  const paths = new Map<string,Client[]>([[target,[]]]);
  for (const [provider,path] of paths) {
    for (const link of incoming.get(provider) ?? []) {
      const caller = link.match.call.callerService;
      if (!paths.has(caller)) paths.set(caller,[link,...path]);
    }
  }
  paths.delete(target);
  return paths;
}
