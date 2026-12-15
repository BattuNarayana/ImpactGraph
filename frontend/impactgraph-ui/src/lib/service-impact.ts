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
export type Report = {
  modules:{name:string;directory:string;service:boolean;evidence:string[];classes:string[]}[];
  handlers:Handler[]; clients:Client[]; warnings:string[];
};

export function affectedServices(clients:Client[], target:string, endpoint?:Handler) {
  const incoming = new Map<string, Client[]>();
  for (const link of clients) {
    if (link.match.resolution !== "UNIQUE_LITERAL") continue;
    const provider = link.match.call.destination.service;
    if (endpoint && provider === target) {
      const {verb, path} = link.match.call.destination;
      if (verb !== endpoint.route.verb || path !== endpoint.route.path ||
          link.match.candidates[0].source !== endpoint.source) continue;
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
