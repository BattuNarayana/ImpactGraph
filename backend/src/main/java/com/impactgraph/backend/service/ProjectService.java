package com.impactgraph.backend.service;

import com.impactgraph.backend.entity.Project;
import com.impactgraph.backend.repository.ProjectRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.impactgraph.backend.repository.DependencyEdgeRepository;
import com.impactgraph.backend.repository.DependencyNodeRepository;

import java.util.List;
import static com.impactgraph.backend.security.ClerkSecurity.currentUser;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ConnectionCallback;

@Service
public class ProjectService {

    private final ProjectRepository repository;

    private final DependencyEdgeRepository edges;
    private final DependencyNodeRepository nodes;

    private final JdbcTemplate db;

    public ProjectService(JdbcTemplate db, ProjectRepository repository, DependencyEdgeRepository edges, DependencyNodeRepository nodes) {
        this.db = db;
        this.edges = edges;
        this.nodes = nodes;
        this.repository = repository;
    }

    public Project create(Project project) {
        project.assignOwner(currentUser());
        return repository.save(project);
    }

    public List<Project> getAll() {
        return repository.findAllByClerkUserId(currentUser());
    }

    public Project getById(Long id) {
        return repository.findByIdAndClerkUserId(id, currentUser())
                .orElseThrow(() -> new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.NOT_FOUND, "Project not found"));
    }

    // Serialize the final insert with deletion, without holding a lock during analysis.
    private void lockProject(Long id) {
        if (db.queryForList("SELECT id FROM projects WHERE id=? AND clerk_user_id=? FOR UPDATE", Long.class, id, currentUser()).isEmpty()) {
            throw new IllegalArgumentException("Project not found: " + id);
        }
    }

    @Transactional
    public void saveComparison(Long id, String base, String target, int version, String report) {
        lockProject(id);
        db.update("""
                INSERT INTO impactgraph_comparisons(project_id,base_hash,target_hash,analyzer_version,report)
                VALUES (?,?,?,?,?)
                """, id, base, target, version, report);
    }

    @Transactional
    public void delete(Long id) {
        lockProject(id);
        // Older installations may never have opened Change Intelligence.
        boolean installed = Boolean.TRUE.equals(db.execute((ConnectionCallback<Boolean>) connection -> {
            var metadata = connection.getMetaData();
            String table = metadata.storesUpperCaseIdentifiers() ? "IMPACTGRAPH_COMPARISONS" : "impactgraph_comparisons";
            try (var rows = metadata.getTables(connection.getCatalog(), connection.getSchema(), table, null)) {
                while (rows.next()) if (table.equals(rows.getString("TABLE_NAME"))) return true;
                return false;
            }
        }));
        if (installed) db.update("DELETE FROM impactgraph_comparisons WHERE project_id=?", id);
        edges.deleteByProjectId(id);
        nodes.deleteByProjectId(id);
        repository.deleteById(id);
    }

    public Project createFromGitHub(
            String repositoryUrl,
            String repositoryPath) {

        Project project = new Project();

        String repoName = repositoryUrl
                .replaceAll("/+$", "")
                .substring(repositoryUrl.replaceAll("/+$", "").lastIndexOf('/') + 1)
                .replace(".git", "");

        project.setProjectName(repoName);
        project.setDescription("Imported from GitHub: " + repositoryUrl);
        project.setLanguage("Java");
        project.setProjectPath(repositoryPath);
        project.assignOwner(currentUser());

        return repository.save(project);
    }

}