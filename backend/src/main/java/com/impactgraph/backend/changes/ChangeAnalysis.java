package com.impactgraph.backend.changes;

import java.io.*;
import java.util.*;
import static com.impactgraph.backend.changes.RevisionGraph.*;

final class ChangeAnalysis {
    record Change(int origin,String kind,String before,String after,String service,String member,
                  String oldSource,String newSource,String consequence) {}
    record Delta(String operation,Edge edge) {}
    enum Reason {
        V1_STATIC_MISMATCH, V1_REACHABILITY, UNSUPPORTED;

        @com.fasterxml.jackson.annotation.JsonCreator
        static Reason parse(String value) {
            for (var reason : values()) if (reason.name().equals(value)) return reason;
            return UNSUPPORTED;
        }
    }
    record PathEvidence(int origin,String revision,int distance,String classification,List<Edge> path,
                        int incoming,int outgoing,String assessment, Reason reason) {}
    record Impact(String component,String service,List<PathEvidence> evidence) {}
    record Unknown(String status,String reference,String source) {}
    record Result(String base,String target,Coverage before,Coverage after,List<RevisionStore.FileChange> files,
                  List<Change> changes,List<Delta> relationships,List<Unknown> references,
                  List<Impact> impacts,List<String> warnings,long elapsedMs) {}

    private final Set<Integer> withdrawn = new HashSet<>();
    private final RevisionGraph base,target;
    private final List<Change> changes=new ArrayList<>();
    private final List<Delta> deltas=new ArrayList<>();
    private final Map<String,Impact> impacts=new TreeMap<>();
    private final List<String> warnings=new ArrayList<>();
    private int remaining=12000;

    ChangeAnalysis(RevisionGraph base,RevisionGraph target){this.base=base;this.target=target;}

    Result compare(List<RevisionStore.FileChange> files,long started) throws IOException {
        base.warnings.forEach(w->warnings.add("Base · "+w));
        target.warnings.forEach(w->warnings.add("Target · "+w));
        var removed=new TreeSet<>(base.nodes.keySet());
        removed.removeAll(target.nodes.keySet());
        var added=new TreeSet<>(target.nodes.keySet());
        added.removeAll(base.nodes.keySet());
        var moves=new HashMap<String,String>();
        for(var f:files) {
            if(f.status().startsWith("R")) moves.put(f.before(),f.after());
            if(!(f.after().isEmpty()?f.before():f.after()).matches(".*[.](java|ya?ml|properties)"))
                warnings.add("File metadata only: "+(f.after().isEmpty()?f.before():f.after()));
        }
        for(String id:base.nodes.keySet()) {
            var old=base.nodes.get(id);
            if(target.nodes.containsKey(id)) compareMembers(old,target.nodes.get(id));
        }
        for(String id:removed) {
            var old=base.nodes.get(id);
            if(uncertain(old,target)){warnings.add("Cannot verify removal: "+id);continue;}
            var matches=added.stream().map(target.nodes::get).filter(n->paired(old,n,moves)).limit(2).toList();
            if(matches.size()==1 && removed.stream().map(base.nodes::get)
                    .filter(n->paired(n,matches.getFirst(),moves)).limit(2).count()==1) {
                var next=matches.getFirst();
                added.remove(next.id());
                String kind="CLASS_RENAME_CANDIDATE";
                if(id.startsWith("api:")) {
                    String[] a=id.split(" ",3),b=next.id().split(" ",3);
                    kind=!a[1].equals(b[1])?(!a[2].equals(b[2])?"HTTP_METHOD_AND_PATH":"HTTP_METHOD"):"ENDPOINT_PATH";
                }
                add(kind,old,next,"",old.source(),next.source());
                compareMembers(old,next);
            } else add(category(id)+"_REMOVED",old,null,"",old.source(),"");
        }
        for(String id:added) {
            var next=target.nodes.get(id);
            if(uncertain(next,base)){warnings.add("Cannot verify addition: "+id);continue;}
            add(category(id)+"_ADDED",null,next,"","",next.source());
        }
        relationships(base,target,"REMOVED");
        relationships(target,base,"ADDED");
        var unknown=new ArrayList<Unknown>();
        target.unknown.forEach((key,value)->unknown.add(new Unknown(base.unknown.containsKey(key)?"PRE_EXISTING":"NEW",key,value)));
        base.unknown.forEach((key,value)->{if(!target.unknown.containsKey(key))unknown.add(new Unknown("NO_LONGER_OBSERVED",key,value));});
        var seen=new HashSet<String>();
        for(var change:changes){
            if(!change.oldSource().isEmpty()) seen.add(file(change.oldSource()));
            if(!change.newSource().isEmpty()) seen.add(file(change.newSource()));
            if(remaining<=0) break;
            boolean relation=change.kind().startsWith("DEPENDENCY_");
            if(relation || !change.kind().endsWith("_ADDED")) propagate(base,change.before(),change);
            if(relation || !change.kind().endsWith("_REMOVED")) propagate(target,change.after(),change);
            if(System.nanoTime()-started>180_000_000_000L)throw new IOException("Comparison exceeded the analysis time limit.");
        }
        if(remaining<=0) warnings.add("Impact evidence limit reached. Narrow the comparison.");
        for(var f:files) if(f.after().endsWith(".java") && !seen.contains(f.after()) && !target.invalid.contains(f.after()))
            warnings.add("No classified declaration change (formatting, move or unsupported syntax): "+f.after());
        return new Result(base.hash,target.hash,base.coverage,target.coverage,files,changes,deltas,unknown,
                List.copyOf(impacts.values()),warnings,(System.nanoTime()-started)/1_000_000);
    }

    private boolean uncertain(Component node,RevisionGraph other) {
        return other.invalid.contains(file(node.source())) || other.duplicate.contains(node.id());
    }
    private String category(String id){return id.startsWith("api:")?"ENDPOINT":id.startsWith("service:")?"SERVICE":"CLASS";}
    private boolean paired(Component a,Component b,Map<String,String> moves){
        if(!a.module().equals(b.module()) || !a.service().equals(b.service())) return false;
        if(a.id().startsWith("api:") && b.id().startsWith("api:"))
            return a.members().get("contract").name().equals(b.members().get("contract").name());
        if(!a.members().containsKey("type") || !b.members().containsKey("type"))return false;
        String path=file(a.source());
        return moves.getOrDefault(path,path).equals(file(b.source())) && a.members().keySet().equals(b.members().keySet());
    }

    private void add(String kind,Component old,Component next,String member,String before,String after){
        String consequence="Potential implementation impact";
        if(kind.contains("SIGNATURE") || kind.contains("RETURN") || kind.equals("METHOD_REMOVED"))
            consequence="Signature hint · review calling code, overload selection is unverified";
        if(kind.contains("CONTRACT")) consequence="Potential API behavior or schema change";
        if(kind.startsWith("ENDPOINT") || kind.startsWith("HTTP_")) {
            consequence="Potential API behavior change";
            if(old!=null && !target.nodes.containsKey(old.id()) && target.invalid.isEmpty() &&
                    !target.duplicate.contains(old.id()) && base.incoming.getOrDefault(old.id(),List.of()).stream()
                    .anyMatch(e->target.unknown.keySet().stream().anyMatch(k->k.equals(
                            e.from()+" "+e.kind()+" "+e.detail()+" UNRESOLVED")))) {
                withdrawn.add(changes.size()+1);
                consequence="Static contract mismatch · unchanged consumer still requests the withdrawn route. Check aliases and runtime overrides.";
            }
        }
        changes.add(new Change(changes.size()+1,kind,old==null?"":old.id(),next==null?"":next.id(),
                next==null?old.service():next.service(),member,before,after,consequence));
    }

    private void compareMembers(Component a,Component b) {
        var extra=new TreeSet<>(b.members().keySet());
        extra.removeAll(a.members().keySet());
        for(var entry:a.members().entrySet()) {
            String key=entry.getKey();
            var x=entry.getValue();
            Member y=b.members().get(key);
            if(y==null && (x.kind().equals("METHOD") || x.kind().equals("CONSTRUCTOR"))) {
                var candidates=extra.stream().filter(k->b.members().get(k).name().equals(x.name())).toList();
                long old=a.members().entrySet().stream().filter(e->!b.members().containsKey(e.getKey()) && e.getValue().name().equals(x.name())).count();
                if(candidates.size()==1 && old==1){
                    String replacement=candidates.getFirst();
                    y=b.members().get(replacement);extra.remove(replacement);
                    key+=" → "+replacement;
                }
            }
            if(y==null) {add(x.kind()+"_REMOVED",a,b,key,x.source(),b.source());continue;}
            var kinds=new ArrayList<String>();
            if(!x.arguments().equals(y.arguments()))kinds.add(switch(x.kind()){
                case "TYPE"->"INHERITANCE_OR_INTERFACE";case "CONTRACT"->"REQUEST_CONTRACT";default->x.kind()+"_SIGNATURE";});
            if(!x.type().equals(y.type()))kinds.add(switch(x.kind()){
                case "CONTRACT"->"RESPONSE_CONTRACT";case "FIELD"->"FIELD_TYPE";case "TYPE"->"TYPE_OR_RECORD_SHAPE";default->"RETURN_TYPE";});
            if(!x.annotations().equals(y.annotations()) && x.arguments().equals(y.arguments()))kinds.add("ANNOTATIONS_OR_MODIFIERS");
            if(!x.body().equals(y.body()))kinds.add(x.kind()+"_IMPLEMENTATION");
            for(String kind:kinds){
                String detail=key;
                if(!x.type().equals(y.type()))detail+=" · "+x.type()+" → "+y.type();
                if(!x.arguments().equals(y.arguments()) && (x.kind().equals("CONTRACT") || x.kind().equals("TYPE")))
                    detail+=" · "+x.arguments()+" → "+y.arguments();
                add(kind,a,b,detail,x.source(),y.source());
            }
        }
        for(String key:extra) {
            Member y=b.members().get(key);
            add(y.kind()+"_ADDED",a,b,key,a.source(),y.source());
        }
    }

    private void relationships(RevisionGraph graph,RevisionGraph other,String operation) {
        for(var e:graph.edges.values()) {
            if(other.edges.containsKey(e.key()))continue;
            if(other.invalid.contains(file(e.source())) || uncertain(graph.nodes.get(e.to()),other))continue;
            deltas.add(new Delta(operation,e));
            var a=base.nodes.get(e.from());var b=target.nodes.get(e.from());
            add("DEPENDENCY_"+operation,a,b,e.kind()+" → "+e.to(),
                    a==null?"":graph==base?e.source():a.source(),b==null?"":graph==target?e.source():b.source());
        }
    }

    // An explicitly bound controller parameter or method call narrows the candidate
    // handlers. With a class-wide reference only, keep the broader review hint.
    private boolean reachesHandler(RevisionGraph graph,Edge handler,List<Edge> path,Change change){
        Component controller=graph.nodes.get(handler.to());
        Set<String> roots=new TreeSet<>();
        if(path.isEmpty()){
            String member=change.member();
            if(!member.startsWith("METHOD ") || !member.contains("("))return true;
            roots.add(controller.name()+"."+member.substring(7,member.indexOf('(')));
        } else {
            Edge previous=path.getLast();
            if(previous.kind().equals("CALL")) roots.add(previous.detail().split(" → ")[0]);
            else if(previous.kind().equals("JAVA_TYPE"))
                roots.addAll(graph.uses.getOrDefault(previous.from()+"→"+previous.to(),Set.of()));
            else return true;
        }
        if(roots.isEmpty() || roots.contains("*"))return true;
        var queue=new ArrayDeque<>(roots);
        while(!queue.isEmpty()){
            String method=queue.remove();
            if(method.equals(handler.detail()))return true;
            for(String caller:graph.calls.getOrDefault(controller.module()+"::"+method,Set.of()))
                if(roots.add(caller))queue.add(caller);
        }
        return false;
    }

    private void propagate(RevisionGraph graph,String id,Change change) {
        if(id.isEmpty() || remaining<=0)return;
        // Expand each component once, but test every distinct controller call
        // against its handlers. Retain the actual call edge in each route's path.
        record Visit(String node,List<Edge> path,boolean handlersOnly) {}
        var visited=new HashSet<String>();
        var queue=new ArrayDeque<Visit>();
        queue.add(new Visit(id,List.of(),false));
        visited.add(id);
        while(!queue.isEmpty() && remaining>0) {
            var visit=queue.remove();
            for(var edge:graph.incoming.getOrDefault(visit.node(),List.of())) {
                boolean handler=edge.kind().equals("HANDLER");
                if(remaining<=0 || (visit.handlersOnly() && !handler)) continue;
                if(handler && !reachesHandler(graph,edge,visit.path(),change)) continue;
                boolean first=visited.add(edge.from());
                if(!first) {
                    if(!edge.kind().equals("CALL") || edge.from().equals(id)
                            || !graph.controllers.contains(edge.from())
                            || visit.path().stream().anyMatch(e->e.from().equals(edge.from()))) continue;
                }
                var path=new ArrayList<>(visit.path());
                path.add(edge);
                if(path.size()>64) {warnings.add("Path depth limit for "+id);return;}
                queue.add(new Visit(edge.from(),path,!first));
                if(!first) continue;
                Component item=graph.nodes.get(edge.from());
                var impact=impacts.computeIfAbsent(item.id(),key->new Impact(key,item.service(),new ArrayList<>()));
                String assessment=path.stream().anyMatch(e->e.kind().equals("HANDLER"))?
                        "Potential API behavior change via class reachability": "Potential dependency impact";
                boolean mismatch=path.size()==1 && graph==base && withdrawn.contains(change.origin())
                        && target.unknown.containsKey(edge.from()+" "+edge.kind()+" "+edge.detail()+" UNRESOLVED");
                if(mismatch) assessment="Static contract mismatch";
                impact.evidence.add(new PathEvidence(change.origin(),graph.hash,path.size(),path.size()==1?"DIRECT":"INDIRECT",
                        path,graph.incoming.getOrDefault(item.id(),List.of()).size(),
                        graph.outgoing.getOrDefault(item.id(),0),assessment,mismatch ? Reason.V1_STATIC_MISMATCH : Reason.V1_REACHABILITY));
                remaining--;
            }
        }
    }
}
