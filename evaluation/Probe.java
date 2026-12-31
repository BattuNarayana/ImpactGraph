package com.impactgraph.backend.changes;

import java.nio.file.*;
import java.util.*;
import tools.jackson.databind.ObjectMapper;
import static com.impactgraph.backend.changes.ChangeAnalysis.*;

// Package access to the production code. Never classload the specimen.
public final class Probe {
    private static final ObjectMapper JSON=new ObjectMapper();
    static long extraction, parsing, propagation, discovery;
    private static long now(){return System.nanoTime();}
    private static long heap(){var r=Runtime.getRuntime();return r.totalMemory()-r.freeMemory();}
    private static void write(String file,Object value)throws Exception{
        Files.writeString(Path.of(file),JSON.writeValueAsString(value));
    }
    static Map<String,Object> output(Result r,TestReview.Review tests){
        var record=new TreeMap<String,Object>();
        record.put("changes",r.changes());
        record.put("impacts",r.impacts());
        record.put("references",r.references());
        record.put("warnings",r.warnings());
        record.put("before",r.before());record.put("after",r.after());
        record.put("risk",RiskAssessment.assess(r));record.put("selection",tests);
        return record;
    }
    private static void negatives(RevisionStore git,Result r)throws Exception {
        var checks=new TreeMap<String,Object>();
        try {git.verify("0".repeat(40)); checks.put("missingRevision","accepted");}
        catch(java.io.IOException expected){checks.put("missingRevision","unavailable");}
        try {ChangeController.replay(JSON,"{\"changes\":[]}");checks.put("malformed","accepted");}
        catch(ChangeController.InvalidReport expected){checks.put("malformed","rejected");}
        var tree=(tools.jackson.databind.node.ObjectNode)JSON.valueToTree(r);
        for(var item:tree.path("impacts"))for(var e:item.path("evidence"))
            ((tools.jackson.databind.node.ObjectNode)e).remove("reason");
        var replay=ChangeController.replay(JSON,tree.toString());
        checks.put("legacyRiskEqual",RiskAssessment.assess(replay).equals(RiskAssessment.assess(r)));
        for(var item:tree.path("impacts"))for(var e:item.path("evidence"))
            for(var edge:e.path("path"))((tools.jackson.databind.node.ObjectNode)edge).put("source","");
        checks.put("missingSource",RiskAssessment.assess(ChangeController.replay(JSON,tree.toString())));
        write("negative.json",checks);
    }
    public static void main(String[] args)throws Exception {
        var git=new RevisionStore(Path.of(args[0]).toAbsolutePath());
        var tmp=Path.of(".").toAbsolutePath().normalize();
        var graphs=new HashMap<String,RevisionGraph>();
        for(int i=1;i<args.length;i+=3){
            String name=args[i],left=args[i+1],right=args[i+2];
            for(String sha:List.of(left,right)) if(!graphs.containsKey(sha)){
                var g=RevisionGraph.build(git,sha,tmp);
                graphs.put(sha,g);
                write(sha+".json",Map.of("edges",g.edges.values(),"unknown",g.unknown,
                        "components",g.nodes.keySet(),"invalid",g.invalid,"coverage",g.coverage));
            }
            var a=graphs.get(left);var b=graphs.get(right);
            var r=new ChangeAnalysis(a,b).compare(git.diff(left,right),now());
            var selected=TestReview.analyze(a,b,r);
            write(name+".json",output(r,selected));
            if(name.equals("mixed")) negatives(git,r);
        }
    }
    // Separate process, instrumented copies only. Cold graph rebuild then warm graph reuse.
    public static class Timings {
        public static void main(String[] args)throws Exception {
            var git=new RevisionStore(Path.of(args[0]).toAbsolutePath());
            var dir=Path.of(".").toAbsolutePath().normalize();
            var rows=new ArrayList<Object>();
            RevisionGraph a=null,b=null;
            for(int i=0;i<26;i++){
                boolean cached=i%2!=0;
                extraction=parsing=propagation=discovery=0;
                long mem=heap(),start=now();
                var files=git.diff(args[1],args[2]);
                long begin=now();
                if(!cached){
                    a=RevisionGraph.build(git,args[1],dir);
                    b=RevisionGraph.build(git,args[2],dir);
                }
                long built=now();
                var r=new ChangeAnalysis(a,b).compare(files,start);
                long compared=now();
                var risk=RiskAssessment.assess(r);
                long ranked=now();
                var tests=TestReview.analyze(a,b,r);
                long end=now();
                String stored=JSON.writeValueAsString(r);
                long read=now();
                var replay=ChangeController.replay(JSON,stored);
                var again=RiskAssessment.assess(replay);
                long done=now();
                if(!again.equals(risk))throw new AssertionError("unstable risk");
                if(i==0)write("timed-result.json",output(r,tests));
                long links=cached?0:a.testIndex.associationNanos+b.testIndex.associationNanos;
                var values=new TreeMap<String,Long>();
                values.put("diff",begin-start);values.put("extract",extraction);
                values.put("parse",parsing);values.put("discovery",discovery-links);
                values.put("link",links);values.put("graphResidual",built-begin-extraction-parsing-discovery);
                values.put("propagation",propagation);values.put("changeTotal",compared-built);
                values.put("risk",ranked-compared);values.put("testSelection",end-ranked);
                values.put("compareThroughRisk",ranked-start);values.put("throughSelection",end-start);
                values.put("decodeAndRisk",done-read);
                rows.add(Map.of("index",i,"cached",cached,"warmup",i<6,"ns",values,"heapDeltaBytes",heap()-mem));
            }
            write("timings.json",Map.of("java",System.getProperty("java.version"),"os",System.getProperty("os.name"),
                    "processors",Runtime.getRuntime().availableProcessors(),"maxHeapBytes",Runtime.getRuntime().maxMemory(),"runs",rows));
        }
    }
}
