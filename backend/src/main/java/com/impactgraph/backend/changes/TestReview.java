package com.impactgraph.backend.changes;

import java.util.*;
import static com.impactgraph.backend.changes.RevisionGraph.*;
import static com.impactgraph.backend.changes.ChangeAnalysis.*;

/** A target path and the revision-specific Phase III evidence remain separate. */
final class TestReview {
    static final int LIMIT=500, DEPTH=6, VISITS=512;
    record Signal(String component,String risk,int origin,String revision,int impactIndex,int evidenceIndex,int tier) {}
    record Match(Signal signal, TestIndex.Link reference, List<Edge> path) {}
    record Row(TestIndex.Test test,String status,String revision,String previousSource,String association,
               String recommendation,Match match,List<String> diagnostics) {}
    record Review(int version,String base,String target,int baseCount,int targetCount,int eligible,int ranked,
                  int observedBase,int observedTarget,int candidates,int excludedCount,int unknownCount,
                  int omitted,int discoveryOmitted,boolean limited,List<String> notes,List<Row> rows) {}
    record Step(String node,TestIndex.Link link,List<Edge> path) {}

    private static final Comparator<Match> ORDER=Comparator.comparingInt((Match m)->m.signal.tier)
            .thenComparingInt(m->m.path.size()).thenComparing(m->m.signal.component)
            .thenComparing(m->m.reference.source()).thenComparing(m->m.reference.component());

    private static boolean production(RevisionGraph g,String id) {
        var c=g.nodes.get(id);
        return c!=null && !TestIndex.testPath(c.source()) && !id.startsWith("service:");
    }

    private static final Set<String> KINDS=Set.of(
            "CLASS_ADDED","CLASS_REMOVED","SERVICE_ADDED","SERVICE_REMOVED",
            "ENDPOINT_ADDED","ENDPOINT_REMOVED","CLASS_RENAME_CANDIDATE",
            "HTTP_METHOD","HTTP_METHOD_AND_PATH","ENDPOINT_PATH","DEPENDENCY_ADDED","DEPENDENCY_REMOVED",
            "METHOD_ADDED","METHOD_REMOVED","METHOD_SIGNATURE","METHOD_IMPLEMENTATION",
            "FIELD_ADDED","FIELD_REMOVED","FIELD_TYPE","FIELD_IMPLEMENTATION",
            "CONSTRUCTOR_ADDED","CONSTRUCTOR_REMOVED","CONSTRUCTOR_SIGNATURE","CONSTRUCTOR_IMPLEMENTATION",
            "INHERITANCE_OR_INTERFACE","TYPE_OR_RECORD_SHAPE","REQUEST_CONTRACT","RESPONSE_CONTRACT",
            "RETURN_TYPE","ANNOTATIONS_OR_MODIFIERS");

    private static boolean side(RevisionGraph graph,String id,String source) {
        if (id==null || source==null) return false;
        if (id.isEmpty()) return source.isEmpty();
        var component=graph.nodes.get(id);
        if (component==null || graph.duplicate.contains(id)) return false;
        if (id.startsWith("service:") && source.equals(component.source())) return true;
        return EvidenceContract.location(source)==EvidenceContract.Location.SOURCED;
    }

    static void validate(RevisionGraph base,RevisionGraph target,Result report) {
        if (!base.hash.equals(report.base()) || !target.hash.equals(report.target())
                || report.changes()==null || (base.hash.equals(target.hash) && !report.changes().isEmpty()))
            throw new ChangeController.InvalidReport();
        // Paired class and route changes can also emit member changes for the same pair.
        var pairs=new HashSet<List<String>>();
        int position=0;
        for (var c:report.changes()) {
            if (c==null || c.origin()!=++position || c.kind()==null || !KINDS.contains(c.kind())
                    || c.member()==null || c.service()==null || EvidenceContract.blank(c.consequence())
                    || !side(base,c.before(),c.oldSource()) || !side(target,c.after(),c.newSource()))
                throw new ChangeController.InvalidReport();
            String k=c.kind(), old=c.before(), next=c.after();
            boolean addition=old.isEmpty(), removal=next.isEmpty();
            boolean dependency=k.startsWith("DEPENDENCY_");
            boolean entity=k.matches("(CLASS|SERVICE|ENDPOINT)_(ADDED|REMOVED)");
            boolean transition=k.equals("CLASS_RENAME_CANDIDATE") || k.startsWith("HTTP_") || k.equals("ENDPOINT_PATH");
            if ((addition && removal) || (addition && (base.nodes.containsKey(next) || !k.endsWith("_ADDED")))
                    || (removal && (target.nodes.containsKey(old) || !k.endsWith("_REMOVED")))
                    || (!dependency && entity!=(addition || removal))
                    || (transition && old.equals(next))
                    || (!addition && !removal && !transition && !old.equals(next)
                        && (dependency || !pairs.contains(List.of(old,next))))
                    || (transition && (base.nodes.containsKey(next) || target.nodes.containsKey(old)))
                    || !c.service().equals((removal?base.nodes.get(old):target.nodes.get(next)).service()))
                throw new ChangeController.InvalidReport();
            if (transition) pairs.add(List.of(old,next));
            String id=removal?old:next;
            if (!dependency && !entity && !transition && (c.member().isBlank() || id.startsWith("service:")
                    || id.startsWith("api:")!=Set.of("REQUEST_CONTRACT","RESPONSE_CONTRACT").contains(k)))
                throw new ChangeController.InvalidReport();
            if (k.equals("CLASS_RENAME_CANDIDATE") && (old.startsWith("api:") || next.startsWith("api:")
                    || old.startsWith("service:") || next.startsWith("service:")))
                throw new ChangeController.InvalidReport();
            if (!dependency && ((!addition && !file(c.oldSource()).equals(file(base.nodes.get(old).source())))
                    || (!removal && !file(c.newSource()).equals(file(target.nodes.get(next).source())))))
                throw new ChangeController.InvalidReport();
            if ((entity && !k.startsWith(id.startsWith("api:")?"ENDPOINT":id.startsWith("service:")?"SERVICE":"CLASS"))
                    || (transition && !k.equals("CLASS_RENAME_CANDIDATE") && !EvidenceContract.withdrawal(k,old,next)))
                throw new ChangeController.InvalidReport();
        }
    }

    static Review analyze(RevisionGraph base, RevisionGraph target, Result report) {
        validate(base,target,report);
        var risk=RiskAssessment.forTests(report);
        var signals=new TreeMap<String,Signal>();
        var services=new TreeMap<String,Signal>();
        for (var c:report.changes()) {
            if (production(target,c.after())) {
                var signal=new Signal(c.after(),"UNRATED",c.origin(),target.hash,-1,-1,2);
                signals.putIfAbsent(c.after(),signal);
                String owner=target.nodes.get(c.after()).service();
                if (!owner.isBlank()) services.putIfAbsent(owner,signal);
            }
        }
        for (var f:risk.findings()) {
            var item=report.impacts().get(f.impactIndex());
            if (!production(target,item.component()) || !f.quality().equals("TRACED")) continue;
            var origin=report.changes().get(f.origin()-1);
            boolean old=f.revision().equals(base.hash);
            var graph=old?base:target;
            if (TestIndex.testPath(old?origin.oldSource():origin.newSource())) continue;
            var evidence=item.evidence().get(f.evidenceIndex());
            if (evidence.path().stream().anyMatch(e->!production(graph,e.from()) || !production(graph,e.to()))) continue;
            int tier=switch (f.priority()) {case HIGH->0; case MEDIUM->1; case REVIEW_REQUIRED->3; case LOW->4;};
            if (signals.containsKey(item.component())) tier=Math.min(2,tier);
            signals.put(item.component(),new Signal(item.component(),f.priority().name(),f.origin(),f.revision(),
                    f.impactIndex(),f.evidenceIndex(),tier));
        }
        var edges=new TreeMap<String,List<Edge>>();
        for (var edge:target.edges.values())
            if (production(target,edge.from()) && production(target,edge.to()) && EvidenceContract.supported(edge)
                    && EvidenceContract.location(edge.source())==EvidenceContract.Location.SOURCED)
                edges.computeIfAbsent(edge.from(),k->new ArrayList<>()).add(edge);

        var notes=new ArrayList<String>();
        if (risk.limitedCoverage()) notes.add("Comparison coverage is incomplete. Inspect Coverage.");
        int skipped=base.testIndex.omitted+target.testIndex.omitted;
        int duplicates=base.testIndex.duplicates+target.testIndex.duplicates;
        if (duplicates>0) notes.add("Duplicate declarations across both revisions: "+duplicates+". Conflicting identities excluded.");
        if (skipped>0) notes.add("Discovery resource limit reached. Some test identities and lifecycle changes are unknown.");
        if (!base.invalid.isEmpty() || !target.invalid.isEmpty()) notes.add("Test discovery incomplete due to unparsed files.");
        var rows=new ArrayList<Row>();
        int ranked=0;
        for (var test:target.testIndex.tests.values()) {
            var prior=base.testIndex.tests.get(test.id());
            String status=prior==null ? (skipped>0 || !base.invalid.isEmpty()?"UNKNOWN":"ADDED")
                    : prior.fingerprint().equals(test.fingerprint())?"UNCHANGED":"MODIFIED";
            var issues=new ArrayList<>(test.issues());
            if (!test.excluded().isEmpty()) issues.add(test.excluded());
            boolean conflict=target.testIndex.conflicts.contains(test.id()) || base.testIndex.conflicts.contains(test.id());
            if (conflict) issues.add("Duplicate test identity");
            boolean excluded=conflict || !test.excluded().isEmpty();
            Match best=excluded?null:trace(test,signals,edges,issues);
            String association=excluded?"EXCLUDED":best==null?"NONE":best.path.isEmpty()?"DIRECT":"INDIRECT";
            if (best!=null) ranked++;
            else if (!excluded && test.framework().contains("SpringBootTest") && services.containsKey(test.service())) {
                association="SERVICE";
                best=new Match(services.get(test.service()),null,List.of());
            }
            String action=switch (association) {
                case "DIRECT","INDIRECT" -> "REVIEW_TO_RUN";
                case "SERVICE" -> "REVIEW_CONTEXT";
                case "EXCLUDED" -> "UNSUPPORTED";
                default -> "NO_OBSERVED_LINK";
            };
            rows.add(new Row(test,conflict?"UNKNOWN":status,target.hash,prior==null?"":prior.source(),
                    association,action,best,issues));
        }
        for (var prior:base.testIndex.tests.values()) if (!target.testIndex.tests.containsKey(prior.id())) {
            boolean unknown=skipped>0 || !target.invalid.isEmpty() || base.testIndex.conflicts.contains(prior.id());
            rows.add(new Row(prior,unknown?"UNKNOWN":"REMOVED",base.hash,prior.source(),"BASE_ONLY",
                    "CHECK_GAP",null,List.of(unknown?"Target discovery incomplete":"No target declaration for this ID")));
        }
        rows.sort(Comparator.comparingInt((Row row)->row.recommendation.equals("REVIEW_TO_RUN")?0:
                row.association.equals("SERVICE")?1:2).thenComparing(Row::match,Comparator.nullsLast(ORDER))
                .thenComparing(row->row.test.id()));
        int count=Math.min(rows.size(),LIMIT);
        if (rows.size()>count) notes.add("Only the first 500 ordered rows are available. Filters search retained rows.");
        if (rows.stream().anyMatch(row->!row.diagnostics.isEmpty())) notes.add("Some rows have gaps or exclusions.");
        return new Review(1,base.hash,target.hash,base.testIndex.tests.size(),target.testIndex.tests.size(),
                rows.size(),ranked,base.testIndex.observed,target.testIndex.observed,
                (int)rows.stream().filter(r->!Set.of("EXCLUDED","BASE_ONLY").contains(r.association)).count(),
                (int)rows.stream().filter(r->r.association.equals("EXCLUDED")).count(),
                (int)rows.stream().filter(r->r.status.equals("UNKNOWN")).count(),rows.size()-count,skipped,!notes.isEmpty(),notes,List.copyOf(rows.subList(0,count)));
    }

    private static Match trace(TestIndex.Test test,Map<String,Signal> signals,Map<String,List<Edge>> edges,
                               List<String> issues) {
        var queue=new ArrayDeque<Step>();
        var seen=new HashSet<String>();
        for (var link:test.links()) if (seen.add(link.component())) queue.add(new Step(link.component(),link,List.of()));
        Match best=null;
        int budget=VISITS;
        boolean clipped=false;
        while (!queue.isEmpty()) {
            var step=queue.remove();
            var signal=signals.get(step.node);
            if (signal!=null) {
                var candidate=new Match(signal,step.link,step.path);
                if (best==null || ORDER.compare(candidate,best)<0) best=candidate;
            }
            for (var edge:edges.getOrDefault(step.node,List.of())) {
                if (--budget<0 || step.path.size()>=DEPTH) {clipped=true;break;}
                if (!seen.add(edge.to())) continue;
                var next=new ArrayList<>(step.path);
                next.add(edge);
                queue.add(new Step(edge.to(),step.link,next));
            }
        }
        if (clipped) issues.add("Traversal bound reached");
        return best;
    }
}
