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

    // Keep persisted v3 JSON unchanged. Recompute the versioned projection on every read.
    private ResponseEntity<String> response(ChangeAnalysis.Result result, String state) {
        tools.jackson.databind.node.ObjectNode payload = json.valueToTree(result);
        payload.set("risk", json.valueToTree(RiskAssessment.assess(result)));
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
            if(!saved.isEmpty())return response(json.readValue(saved.getFirst(),ChangeAnalysis.Result.class),"saved");
            var files=git.diff(base,target);
            var old=graph(project,git,base);
            var current=graph(project,git,target);
            var result=new ChangeAnalysis(old,current).compare(files,start);
            String report=json.writeValueAsString(result);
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
