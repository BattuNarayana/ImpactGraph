package com.impactgraph.backend.changes;

import tools.jackson.databind.ObjectMapper;
import java.util.*;
import static com.impactgraph.backend.changes.ChangeAnalysis.*;
import static com.impactgraph.backend.changes.RevisionGraph.*;
import static com.impactgraph.backend.changes.RiskAssessment.*;
import static org.junit.jupiter.api.Assertions.*;

public final class RiskChecks {
    private static final Coverage OK = new Coverage(1,1,1,1,1,1,1,0,0,0,0,0);
    private static final String API = "api:s GET /x";
    private static final Unknown GAP = new Unknown("NEW","Client OpenFeign get UNRESOLVED","Client.java:3");
    private static final List<Change> CHANGES = List.of(
            new Change(1,"METHOD_IMPLEMENTATION","A","A","","","","",""),
            new Change(2,"METHOD_SIGNATURE","A","A","","","","",""),
            new Change(3,"HTTP_METHOD",API,"api:s PUT /x","","","","",""));

    private Result report(List<Impact> impacts, Unknown... refs) {
        return new Result("b","t",OK,OK,List.of(),CHANGES,List.of(),List.of(refs),impacts,List.of(),0);
    }

    private PathEvidence path(int origin, String rev, Reason reason, Edge... edges) {
        return new PathEvidence(origin,rev,edges.length,edges.length==1?"DIRECT":"INDIRECT",
                List.of(edges),0,1,"Display wording changed",reason);
    }

    private Impact client(String name, Reason reason) {
        return new Impact(name,"s",List.of(path(3,"b",reason,new Edge(name,API,"OpenFeign","get","C.java:1"))));
    }

    public void filtersBeforeLimitAndRanksLateMismatch() {
        for (int n : new int[]{499,500,501,12000}) {
            var items = new ArrayList<Impact>();
            for (int i=0;i<n;i++) {
                var id = "item"+i;
                items.add(new Impact(id,"s",List.of(path(i==n-1?1:2,"b",Reason.V1_REACHABILITY,
                        new Edge(id,"A","CALL","x","C.java:1")))));
            }
            var r = report(items);
            var all = assess(r);
            assertEquals(n,all.total());
            assertEquals(n>500,all.truncated());
            assertEquals(Math.min(n,500),all.retained());
            assertEquals(n-all.retained(),all.omitted());
            assertEquals(1,all.priorityCounts().get(Priority.LOW));
            assertEquals(1,all.severityCounts().get(Severity.IMPLEMENTATION));
            var low = assess(r,Priority.LOW,Severity.IMPLEMENTATION);
            assertEquals(n-1,low.findings().getFirst().impactIndex());
            assertEquals(1,low.matching());
            assertEquals(0,assess(r,Priority.MEDIUM,Severity.IMPLEMENTATION).matching());
            items.set(n-1,client("Client",Reason.V1_STATIC_MISMATCH));
            var high = assess(report(items,GAP)).findings().getFirst();
            assertEquals(Priority.HIGH,high.priority());
            assertEquals(n-1,high.impactIndex());
        }
    }

    public void typedReasonNeedsExactConsumerAndLegacyIsExplicit() {
        var r = report(List.of(client("Client",Reason.V1_STATIC_MISMATCH),
                client("Other",Reason.V1_STATIC_MISMATCH)),GAP);
        var result = assess(r);
        assertEquals(1,result.invalidPaths());
        assertEquals(Priority.HIGH,result.findings().getFirst().priority());
        var mapper = new ObjectMapper();
        var raw = mapper.writeValueAsString(r).replace("Display wording changed","Static contract mismatch");
        var legacy = raw.replace(",\"reason\":\"V1_STATIC_MISMATCH\"","");
        assertFalse(legacy.contains("reason"));
        assertEquals(result,assess(ChangeController.replay(mapper,legacy)));
        for (String token : List.of("null","\"FUTURE\""))
            assertEquals(0,assess(ChangeController.replay(mapper,raw.replace("\"V1_STATIC_MISMATCH\"",token))).total());
        assertEquals(0,assess(ChangeController.replay(mapper,"{\"evidenceVersion\":1,"+legacy.substring(1))).total());
    }

    public void tiesFollowProvenanceAndGlobalUnknownsRemainVisible() {
        var edges = new ArrayList<PathEvidence>();
        for (String rev : List.of("t","b"))
            for (String src : List.of("B.java:9","B.java:1","B.java:1"))
                edges.add(path(1,rev,Reason.V1_REACHABILITY,new Edge("B","A","CALL","x",src)));
        var r = report(List.of(new Impact("B","s",edges)),new Unknown("PRE_EXISTING","Missing","B.java:2"),
                new Unknown("NO_LONGER_OBSERVED","Old","A.java:3"));
        for (int i=0;i<2;i++) {
            var s = assess(r);
            assertTrue(s.limitedCoverage());
            assertEquals(1,s.preExisting());
            assertEquals(1,s.noLongerObserved());
            var f = s.findings().getFirst();
            assertEquals(Priority.LOW,f.priority());
            assertEquals(1,f.originCount());
            assertEquals("b",f.revision());
            assertEquals("B.java:1",edges.get(f.evidenceIndex()).path().getFirst().source());
            Collections.reverse(edges);
        }
    }

    public void malformedPathsNeverBecomeLow() {
        var e = new Edge("B","A","CALL","x","");
        var reason = Reason.V1_REACHABILITY;
        var item = new Impact("B","",List.of(path(0,"b",reason,e),path(4,"b",reason,e),
                path(1,"b",reason,e,e),path(1,"unknown",reason,e),
                new PathEvidence(1,"b",2,"INDIRECT",List.of(e),0,0,"",reason),path(1,"b",reason,e)));
        var s = assess(report(List.of(item)));
        assertEquals(5,s.invalidPaths());
        assertEquals(Priority.REVIEW_REQUIRED,s.findings().getFirst().priority());
    }
}
