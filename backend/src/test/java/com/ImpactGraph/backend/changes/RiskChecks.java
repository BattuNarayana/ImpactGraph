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

    public void validatesAnalyzerRelationshipsAndLocations() {
        for (String kind : List.of("OpenFeign","WebClient","RestTemplate","Gateway")) {
            var name=kind.equals("Gateway")?"service:gateway":"Client";
            var source=kind.equals("Gateway")?"config/application.yml:9":"orders/C.java:2";
            var edge=new Edge(name,API,kind,"get",source);
            var ref=new Unknown("NEW",name+" "+kind+" get UNRESOLVED",source);
            var item=new Impact(name,"s",List.of(path(3,"b",Reason.V1_STATIC_MISMATCH,edge)));
            var f=assess(report(List.of(item),ref)).findings().getFirst();
            assertEquals(Priority.HIGH,f.priority());
            assertEquals(6,f.points());
            assertEquals(0,assess(report(List.of(item))).total());
        }
        for (String kind : Arrays.asList(null,""," ","JAVA_TYPE","CALL","HANDLER","SERVICE_ROUTE","Other")) {
            var edge=new Edge("Client",API,kind,"get","C.java:1");
            var item=new Impact("Client","s",List.of(path(3,"b",Reason.V1_STATIC_MISMATCH,edge)));
            assertEquals(1,assess(report(List.of(item),new Unknown("NEW","Client "+kind+" get UNRESOLVED","C.java:1"))).invalidPaths());
        }
        assertFalse(EvidenceContract.withdrawal("HTTP_METHOD",API,API));
        assertFalse(EvidenceContract.withdrawal("ENDPOINT_ADDED",API,"api:s PUT /x"));
        assertTrue(EvidenceContract.withdrawal("ENDPOINT_REMOVED",API,""));
        assertTrue(EvidenceContract.withdrawal("ENDPOINT_PATH",API,"api:s GET /y"));
        assertTrue(EvidenceContract.withdrawal("HTTP_METHOD_AND_PATH",API,"api:s POST /y"));
        for (String source : List.of("C.java:-1","C.java:0","C.java:","C.java:abc","C.java:2147483648",":1","bad"))
            assertEquals(EvidenceContract.Location.INVALID,EvidenceContract.location(source));
        for (String source : Arrays.asList(null,"","C.java","config/application.yaml","C.java:0","C.java:-1")) {
            var item=new Impact("B","s",List.of(path(1,"b",Reason.V1_REACHABILITY,new Edge("B","A","CALL","x",source))));
            var s=assess(report(List.of(item)));
            if (source!=null && source.contains(":")) assertEquals(1,s.invalidPaths());
            else assertEquals(Priority.REVIEW_REQUIRED,s.findings().getFirst().priority());
        }
        for (String source : List.of("dir with spaces/C.java:1","application.yml:1","application.yaml:2",
                "src/main/resources/application.properties:3","C:\\app\\A.java:4"))
            assertEquals(EvidenceContract.Location.SOURCED,EvidenceContract.location(source));
        assertTrue(EvidenceContract.supported(new Edge("service:g","service:s","SERVICE_ROUTE","route","application.yml")));
    }

    public void rejectsCyclesAndKeepsOriginalEvidenceIndices() {
        var reason=Reason.V1_REACHABILITY;
        var a=new Edge("B","A","JAVA_TYPE","A","B.java:1");
        var b=new Edge("C","B","CALL","f","C.java:2");
        var cycle=new Edge("B","C","CALL","g","B.java:3");
        var handler=new Edge(API,"C","HANDLER","h","C.java:2");
        var paths=new ArrayList<PathEvidence>();
        for (String kind : Arrays.asList("unknown","",null))
            paths.add(path(1,"b",reason,new Edge(API,"A",kind,"f","A.java:1")));
        paths.add(null);
        paths.add(path(1,"b",reason,a,b,cycle,b,handler));
        paths.add(path(1,"b",reason,new Edge("A","A","CALL","g","A.java:3"),a,b,handler));
        paths.add(path(1,"b",reason,a,handler));
        paths.add(path(1,"b",reason,a,b,handler));
        var r=report(List.of(new Impact("B","s",List.of(path(2,"b",reason,a))),new Impact(API,"s",paths)));
        var summary=assess(r,Priority.LOW,Severity.IMPLEMENTATION);
        assertEquals(7,summary.invalidPaths());
        assertEquals(List.of(0,1,2,3,4,5,6),summary.excludedEvidence().get(1));
        var winner=summary.findings().getFirst();
        assertEquals(1,winner.impactIndex());
        assertEquals(7,winner.evidenceIndex());
        assertEquals(1,winner.originCount());
    }

    public void diagnosesMalformedReferencesAndSavedStructures() {
        var edge=new Edge("B","A","JAVA_TYPE","A","B.java:1");
        var item=new Impact("B","s",List.of(path(1,"b",Reason.V1_REACHABILITY,edge)));
        var r=report(List.of(item));
        var broken=new Result("b","t",OK,OK,List.of(),CHANGES,List.of(),Arrays.asList(null,
                new Unknown(null,"x","A.java:1"),new Unknown("OTHER","x","A.java:1"),
                new Unknown("NEW"," ","A.java:1"),new Unknown("PRE_EXISTING",null,"A.java:1"),
                new Unknown("NEW","x","A.java:-1")),r.impacts(),List.of(),0);
        var mapper=new ObjectMapper();
        var s=assess(ChangeController.replay(mapper,mapper.writeValueAsString(broken)));
        assertEquals(6,s.invalidReferences());
        assertEquals(0,s.invalidPaths());
        assertEquals(Priority.REVIEW_REQUIRED,s.findings().getFirst().priority());
        for (var raw : Arrays.asList(null,"","{","[]","null","{}","{\"impacts\":{}}",
                mapper.writeValueAsString(r).replace("\"references\":[]","\"references\":null")))
            assertThrows(ChangeController.InvalidReport.class,()->ChangeController.replay(mapper,raw));
    }
}
