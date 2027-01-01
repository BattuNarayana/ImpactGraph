package com.impactgraph.backend.changes;

import com.impactgraph.backend.service.ProjectService;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.*;
import java.util.*;

@RestController
@RequestMapping("/api/projects/{project}/changes")
@CrossOrigin(origins="http://localhost:3000")
public class ChangeController {
    @org.springframework.beans.factory.annotation.Value("${impactgraph.history.roots:data/phase-iii-commerce}")
    private String localRoots;
    private final ProjectService projects;
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private static final int VERSION=3;
    private final Map<String,RevisionGraph> cache=new LinkedHashMap<>(8,0.75f,true);
    private final java.util.concurrent.Semaphore slot=new java.util.concurrent.Semaphore(1);
    public record Request(String base,String target) {}
    public record Saved(String base,String target,String created) {}

    public ChangeController(ProjectService projects,JdbcTemplate db,ObjectMapper json){
        this.projects=projects;
        this.db=db;
        this.json=json;
    }

    private RevisionStore store(Long project) throws IOException {
        String path=projects.getById(project).getProjectPath();
        if(path==null || path.isBlank())throw new IOException("Project has no local source directory.");
        return RevisionStore.authorized(Path.of(path),localRoots);
    }
    @GetMapping("/history")
    public RevisionStore.History history(@PathVariable Long project,@RequestParam(required=false) String tip,
                                         @RequestParam(defaultValue="0") int offset) throws IOException {
        return store(project).history(tip,offset);
    }

    private void schema() {
        db.execute("""
                CREATE TABLE IF NOT EXISTS impactgraph_comparisons (
                    project_id BIGINT NOT NULL, base_hash VARCHAR(64) NOT NULL,
                    target_hash VARCHAR(64) NOT NULL, analyzer_version INTEGER NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, report TEXT NOT NULL,
                    PRIMARY KEY(project_id,base_hash,target_hash,analyzer_version))
                """);
    }
    @GetMapping("/saved")
    public List<Saved> saved(@PathVariable Long project){
        projects.getById(project);
        schema();
        return db.query("""
                SELECT base_hash,target_hash,MAX(created_at) AS created_at FROM impactgraph_comparisons
                WHERE project_id=? AND analyzer_version<=? GROUP BY base_hash,target_hash ORDER BY created_at DESC, base_hash,target_hash LIMIT 25
                """,(row,index)->new Saved(row.getString(1),row.getString(2),row.getString(3)),project,VERSION);
    }

    private RevisionGraph graph(Long project,RevisionStore git,String hash) throws IOException {
        String key=project+":"+hash;
        var cached=cache.get(key);
        if(cached!=null)return cached;
        Path tmp=Files.createDirectories(Path.of("data","revision-work").toAbsolutePath().normalize());
        var graph=RevisionGraph.build(git,hash,tmp);
        if(cache.size()>=4)cache.remove(cache.keySet().iterator().next());
        cache.put(key,graph);
        return graph;
    }

    // Only wholly untyped v3 payloads predate the reason field. Explicit null is unsupported.
    static ChangeAnalysis.Result replay(ObjectMapper mapper, String raw) {
        try {
            return decode(mapper,raw);
        } catch (tools.jackson.core.JacksonException | IllegalArgumentException ex) {
            throw new InvalidReport();
        }
    }

    static final class InvalidReport extends RuntimeException {}

    @ExceptionHandler(InvalidReport.class)
    public ResponseEntity<Map<String,String>> invalidReport() {
        return ResponseEntity.status(422).body(Map.of("message",
                "Saved comparison evidence is malformed. The original report has not been changed."));
    }

    private static ChangeAnalysis.Result decode(ObjectMapper mapper, String raw) {
        if (raw==null || raw.isBlank()) throw new InvalidReport();
        var tree = mapper.readTree(raw);
        if (!tree.isObject() || !tree.path("before").isObject() || !tree.path("after").isObject()
                || !tree.path("base").isString() || !tree.path("target").isString()) throw new InvalidReport();
        for (String key : List.of("files","changes","relationships","references","impacts","warnings"))
            if (!tree.path(key).isArray()) throw new InvalidReport();
        // Reject coercion (for example 1.5 to 1) before change IDs become array references.
        int position=0;
        for (var change:tree.path("changes")) {
            var origin=change.path("origin");
            if (!origin.isIntegralNumber() || !origin.asString().equals(Integer.toString(++position)))
                throw new InvalidReport();
        }
        var paths = new ArrayList<tools.jackson.databind.node.ObjectNode>();
        for (var item : tree.path("impacts"))
            for (var path : item.path("evidence"))
                if (path instanceof tools.jackson.databind.node.ObjectNode p) paths.add(p);
        if (!tree.has("evidenceVersion") && paths.stream().noneMatch(p -> p.has("reason"))) {
            for (var p : paths)
                p.put("reason", "Static contract mismatch".equals(p.path("assessment").asString(""))
                        ? "V1_STATIC_MISMATCH" : "V1_REACHABILITY");
        }
        if (tree.has("evidenceVersion") && !"1".equals(tree.path("evidenceVersion").asString("")))
            for (var p : paths) p.put("reason", "UNSUPPORTED");
        ((tools.jackson.databind.node.ObjectNode)tree).remove("evidenceVersion");
        var result = mapper.treeToValue(tree, ChangeAnalysis.Result.class);
        if (result.base().isBlank() || result.target().isBlank()
                || result.changes().contains(null) || result.files().contains(null)
                || result.warnings().contains(null)
                || result.relationships().stream().anyMatch(d -> d==null || d.edge()==null)
                || result.impacts().stream().anyMatch(i -> i==null || EvidenceContract.blank(i.component())
                        || i.evidence()==null)
                || (result.base().equals(result.target()) && !result.impacts().isEmpty())) throw new InvalidReport();
        return result;
    }

    @GetMapping(value="/tests",produces=MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<String> tests(@PathVariable Long project, @RequestParam String base,
                                        @RequestParam String target) throws IOException {
        if (!slot.tryAcquire()) return ResponseEntity.status(429).body("{\"message\":\"Comparison busy. Retry shortly.\"}");
        try {
            var git=store(project);
            if (!git.verify(base).equals(base) || !git.verify(target).equals(target))
                throw new IOException("Use the exact saved revisions.");
            var rows=db.queryForList("""
                    SELECT report FROM impactgraph_comparisons
                    WHERE project_id=? AND base_hash=? AND target_hash=? AND analyzer_version=?
                    """,String.class,project,base,target,VERSION);
            if (rows.isEmpty()) return ResponseEntity.notFound().build();
            var result=replay(json,rows.getFirst());
            if (!base.equals(result.base()) || !target.equals(result.target())) throw new InvalidReport();
            var review=TestReview.analyze(graph(project,git,base),graph(project,git,target),result);
            String body=json.writeValueAsString(review);
            if (body.length()>4*1024*1024)
                throw new IOException("Test report exceeds the output limit. Narrow the comparison.");
            return ResponseEntity.ok(body);
        } finally {slot.release();}
    }

    @GetMapping("/risk")
    public ResponseEntity<RiskAssessment.Summary> filtered(@PathVariable Long project,
            @RequestParam String base, @RequestParam String target,
            @RequestParam(required=false) RiskAssessment.Priority priority,
            @RequestParam(required=false) RiskAssessment.Severity severity) {
        projects.getById(project);
        if (!slot.tryAcquire()) return ResponseEntity.status(429).build();
        try {
            var rows = db.queryForList("""
                    SELECT report FROM impactgraph_comparisons WHERE project_id=? AND base_hash=? AND target_hash=? AND analyzer_version=?
                    """, String.class, project, base, target, VERSION);
            if (rows.isEmpty()) return ResponseEntity.notFound().build();
            var result = replay(json, rows.getFirst());
            if (!base.equals(result.base()) || !target.equals(result.target())) return ResponseEntity.status(409).build();
            return ResponseEntity.ok(RiskAssessment.assess(result, priority, severity));
        } finally { slot.release(); }
    }

    // Keep persisted v3 JSON unchanged. Recompute the versioned projection on every read.
    private ResponseEntity<String> response(ChangeAnalysis.Result result, String state) {
        tools.jackson.databind.node.ObjectNode payload = json.valueToTree(result);
        var summary = RiskAssessment.assess(result);
        if (summary.invalidReferences()>0)
            payload.set("references",json.valueToTree(result.references().stream()
                    .filter(EvidenceContract::reference).toList()));
        payload.set("risk", json.valueToTree(summary));
        return ResponseEntity.ok().header("X-Comparison", state).body(json.writeValueAsString(payload));
    }

    @PostMapping(value="/compare",produces=MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<String> compare(@PathVariable Long project,@RequestBody Request input) throws IOException {
        if(!slot.tryAcquire()) return ResponseEntity.status(429).body("{\"message\":\"Another comparison is running. Retry shortly.\"}");
        try {
            long start=System.nanoTime();
            var git=store(project);
            String base=git.verify(input.base()),target=git.verify(input.target());
            schema();
            var saved=db.queryForList("""
                    SELECT report FROM impactgraph_comparisons WHERE project_id=? AND base_hash=? AND target_hash=? AND analyzer_version=?
                    """,String.class,project,base,target,VERSION);
            if(!saved.isEmpty()) {
                var prior = replay(json,saved.getFirst());
                if (!base.equals(prior.base()) || !target.equals(prior.target())) throw new InvalidReport();
                return response(prior,"saved");
            }
            var files=git.diff(base,target);
            var old=graph(project,git,base);
            var current=graph(project,git,target);
            var result=new ChangeAnalysis(old,current).compare(files,start);
            tools.jackson.databind.node.ObjectNode stored = json.valueToTree(result);
            String report=json.writeValueAsString(stored.put("evidenceVersion",1));
            if(report.length()>16*1024*1024)throw new IOException("Report exceeds 16 MiB. Compare a smaller change.");
            projects.saveComparison(project,base,target,VERSION,report);
            return response(result,"created");
        } finally {slot.release();}
    }

    @ExceptionHandler(IOException.class)
    public ResponseEntity<Map<String,String>> badHistory(IOException ex) {
        String message=ex instanceof FileSystemException?"Source unavailable. Check repository location and file permissions.":ex.getMessage();
        return ResponseEntity.badRequest().body(Map.of("message",Objects.toString(message,"Revision analysis failed.")));
    }
    @ExceptionHandler(org.springframework.dao.DataAccessException.class)
    public ResponseEntity<Map<String,String>> storage() {
        return ResponseEntity.status(503).body(Map.of("message","Comparison storage unavailable. Check database access and schema permissions."));
    }
}
