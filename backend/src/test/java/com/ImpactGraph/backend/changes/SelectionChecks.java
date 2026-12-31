package com.impactgraph.backend.changes;

import com.github.javaparser.StaticJavaParser;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static com.impactgraph.backend.changes.ChangeAnalysis.*;
import static com.impactgraph.backend.changes.RevisionGraph.*;

public class SelectionChecks {
    static final String ID="m::A";
    static final String J="@org.junit.jupiter.api.Test void run(){new A();}";
    static final Coverage COVER=new Coverage(1,80,1,1,0,0,0,0,0,0,0,0);
    static RevisionGraph graph(String hash) {
        var g=new RevisionGraph(hash);
        g.nodes.put(ID,new Component(ID,"A","shop","m","A.java:1",Map.of()));
        g.byName.put("A",List.of(ID));
        return g;
    }
    static void scan(RevisionGraph g,String source,String module) {
        g.testIndex.scan(g,module+"/src/test/java/S.java",StaticJavaParser.parse(source),module,"shop");
    }
    static Change change(int i,String kind,String before,String after) {
        return new Change(i,kind,before,after,"shop","x()",before.isEmpty()?"":"A.java:1",
                after.isEmpty()?"":"A.java:1","Potential impact");
    }
    static Change origin(int i){return change(i,"METHOD_IMPLEMENTATION",ID,ID);}
    static Result report(Change... changes) {
        return new Result("base","target",COVER,COVER,List.of(),Arrays.asList(changes),List.of(),
                List.of(),List.of(),List.of(),0);
    }
    static TestReview.Review review(RevisionGraph g){
        return TestReview.analyze(graph("base"),g,report(origin(1)));
    }
    static TestReview.Row row(String src){
        var g=graph("target"); scan(g,src,"m"); return review(g).rows().getFirst();
    }

    @Test public void qualifiedExplicitAndSingleWildcardJUnit() {
        for(String s:List.of("class S{"+J+"}","public class S{@org.junit.Test public void run(){new A();}}",
                "import org.junit.jupiter.api.Test; class S{@Test public void run(){new A();}}",
                "import org.junit.jupiter.api.*; class S{@Test public void run(){new A();}}",
                "import org.junit.*; public class S{@Test public void run(){new A();}}"))
            assertEquals("DIRECT",row(s).association());
    }
    @Test public void shadowsAndAmbiguitiesDoNotRun() {
        String star="import org.junit.jupiter.api.*; ", suite="class S{@Test public void run(){new A();}}";
        for(String s:List.of(star+"@interface Test{}"+suite,star+"class S{@interface Test{} @Test public void run(){new A();}}",
                star+"import static other.Types.Test;"+suite,star+"import unknown.*;"+suite,"import unknown.Test; import org.junit.jupiter.api.Test;"+suite,
                "import unknown.Test;"+suite,suite))
            assertEquals("EXCLUDED",row(s).association());
        var g=graph("target");
        g.byName.put("p.Test",List.of("m::p.Test","other::p.Test"));
        scan(g,"package p;"+star+suite,"m");
        assertEquals("EXCLUDED",review(g).rows().getFirst().association());
    }
    @Test public void contextExclusionsAndMockEvidence() {
        var r=row("import org.springframework.boot.test.context.*; @interface SpringBootTest{} @SpringBootTest class S{@org.junit.jupiter.api.Test void x(){}}");
        assertEquals("NONE",r.association());
        assertFalse(r.diagnostics().isEmpty());
        assertEquals("NONE",row("import org.springframework.boot.test.autoconfigure.web.servlet.*; @interface WebMvcTest{} @WebMvcTest(A.class) class S{@org.junit.jupiter.api.Test void x(){}}").association());
        for(String n:List.of("org.junit.jupiter.api.Disabled","org.junit.Ignore"))
            assertTrue(row("class S{@"+n+" "+J+"}").diagnostics().contains("Disabled or ignored"));
        assertTrue(row("class S{@custom.Ignore "+J+"}").diagnostics().contains("Unverified exclusion annotation"));
        assertTrue(row("class S{@org.mockito.Mock A a; @org.junit.jupiter.api.Test void x(){a.run();}}")
                .diagnostics().toString().contains("mock"));
    }

    @Test public void corruptOriginsNeverBecomeSuggestions() {
        var b=graph("base"); var g=graph("target"); scan(g,"class S{"+J+"}","m");
        assertEquals(1,review(g).ranked());
        for(var r:List.of(report(origin(0)),report(origin(-1)),report(origin(999)),report(origin(1),origin(1)),
                report((Change)null),report(change(1,"UNKNOWN",ID,ID)),report(change(1,"METHOD_IMPLEMENTATION","bad",ID)),
                report(change(1,"METHOD_IMPLEMENTATION",ID,"bad")),report(change(1,"CLASS_REMOVED",ID,ID)),
                report(new Change(1,"METHOD_IMPLEMENTATION",ID,ID,"shop","x","A.java:-1","A.java:1","hint"))))
            assertThrows(ChangeController.InvalidReport.class,()->TestReview.analyze(b,g,r));
        assertThrows(ChangeController.InvalidReport.class,()->TestReview.analyze(g,b,report(origin(1))));
    }
    @Test public void additionsAndRemovalsRespectSides() {
        var b=new RevisionGraph("base"); var g=graph("target"); scan(g,"class S{"+J+"}","m");
        assertEquals(1,TestReview.analyze(b,g,report(change(1,"CLASS_ADDED","",ID))).ranked());
        var old=graph("base");scan(old,"class S{"+J+"}","m");
        var removed=TestReview.analyze(old,new RevisionGraph("target"),report(change(1,"CLASS_REMOVED",ID,"")));
        assertEquals(0,removed.ranked());
        assertEquals("CHECK_GAP",removed.rows().getFirst().recommendation());
    }
    @Test public void lateOnlyMatchAndDuplicateAcrossBoundaries() {
        for(int n:new int[]{499,500,501,3999,4000,4001,12000}) {
            var g=graph("target");
            var s=new StringBuilder("class S{");
            for(int i=1;i<n;i++)s.append("@org.junit.jupiter.api.Test void t").append(i).append("(){}\n");
            scan(g,s.append(J).append("}").toString(),"m");
            var r=review(g);
            assertEquals(n,r.targetCount());assertEquals(0,r.discoveryOmitted());
            assertEquals(1,r.ranked());assertEquals("run",r.rows().getFirst().test().method());
            assertEquals(Math.max(0,n-500),r.omitted());
            if(n>4000){
                scan(g,"class S{"+J+"}","m");
                assertEquals(0,review(g).ranked());
            }
        }
    }
    public static void checkSeparateFile(java.nio.file.Path repo,String hash,java.nio.file.Path tmp) throws Exception {
        var graph=RevisionGraph.build(new RevisionStore(repo),hash,tmp);
        assertEquals(1,graph.testIndex.observed);
        assertFalse(graph.testIndex.tests.values().iterator().next().excluded().isEmpty());
    }
    @Test public void fractionalOriginIsNotCoerced() {
        var mapper=new tools.jackson.databind.ObjectMapper();
        var text=mapper.writeValueAsString(report(origin(1)));
        assertThrows(ChangeController.InvalidReport.class,()->ChangeController.replay(mapper,
                text.replace("\"origin\":1","\"origin\":1.5")));
    }
    @Test public void moduleOrderAndRepeatedReferencesKeepStableRank() {
        var x=graph("target");var y=graph("target");
        for(String m:List.of("m","other"))scan(x,"class S{"+J+ "}",m);
        for(String m:List.of("other","m"))scan(y,"class S{"+J+ "}",m);
        assertEquals(2,review(x).ranked());assertEquals(review(x),review(y));
        assertEquals(1,row("class S{"+J.replace("new A();","new A();new A();")+"}").test().links().size());
    }
}
