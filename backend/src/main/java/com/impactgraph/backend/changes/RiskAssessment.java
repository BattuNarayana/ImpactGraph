package com.impactgraph.backend.changes;

import java.util.*;
import static com.impactgraph.backend.changes.ChangeAnalysis.*;

/** Pure projection of ordered Phase III evidence. Indices refer to the enclosing report. */
final class RiskAssessment {
    private static final int LIMIT = 500;
    enum Priority { HIGH, MEDIUM, REVIEW_REQUIRED, LOW }
    enum Severity {
        MISMATCH(4), CONTRACT(2), STRUCTURAL(1), IMPLEMENTATION(0);
        final int points;
        Severity(int points) { this.points = points; }
    }
    record Finding(int impactIndex, int evidenceIndex, int origin, String revision, int originCount,
                   Priority priority, Severity severity, int severityPoints, int exposurePoints,
                   boolean direct, boolean endpoint, String quality) {
        int points() { return severityPoints + exposurePoints; }
    }
    record Summary(int version, int total, boolean limitedCoverage, int newReferences,
                   List<Finding> findings) {}

    private static boolean gaps(RevisionGraph.Coverage c) {
        return c.parsed() == 0 || c.ambiguous() + c.partial() + c.unresolved() > 0;
    }

    static Summary assess(Result report) {
        int unknown = (int) report.references().stream().filter(r -> r.status().equals("NEW")).count();
        boolean limited = unknown > 0 || !report.warnings().isEmpty()
                || gaps(report.before()) || gaps(report.after());
        var findings = new ArrayList<Finding>();
        if (!report.base().equals(report.target())) {
            for (int i = 0; i < report.impacts().size(); i++) {
                var item = report.impacts().get(i);
                var origins = new HashSet<Integer>();
                for (var path : item.evidence()) origins.add(path.origin());
                Finding best = null;
                for (int j = 0; j < item.evidence().size(); j++) {
                    var path = item.evidence().get(j);
                    var change = report.changes().get(path.origin() - 1);
                    var candidate = score(i, j, origins.size(), path, change, limited);
                    if (best == null || ORDER.compare(candidate, best) < 0) best = candidate;
                }
                if (best != null) findings.add(best);
            }
        }
        findings.sort(ORDER.thenComparing(f -> report.impacts().get(f.impactIndex()).component()));
        return new Summary(1, findings.size(), limited, unknown,
                List.copyOf(findings.subList(0, Math.min(LIMIT, findings.size()))));
    }

    private static final Comparator<Finding> ORDER = Comparator.comparing(Finding::priority)
            .thenComparing(Comparator.comparingInt(Finding::points).reversed())
            .thenComparing(Finding::severity);

    private static Finding score(int i, int j, int origins, PathEvidence path, Change change, boolean limited) {
        boolean direct = path.distance() == 1;
        boolean endpoint = path.path().stream().anyMatch(e -> e.kind().equals("HANDLER")
                || e.to().startsWith("api:") || e.from().startsWith("api:"));
        boolean incomplete = path.path().size() != path.distance() || path.path().isEmpty()
                || path.path().stream().anyMatch(e -> e.kind().equals("SERVICE_ROUTE") || e.source().isBlank());
        String kind = change.kind();
        Severity severity;
        if (direct && endpoint && !incomplete && path.assessment().equals("Static contract mismatch"))
            severity = Severity.MISMATCH;
        else if (kind.startsWith("ENDPOINT_") || kind.startsWith("HTTP_") || kind.endsWith("_CONTRACT"))
            severity = Severity.CONTRACT;
        else if (kind.endsWith("_IMPLEMENTATION")) severity = Severity.IMPLEMENTATION;
        else severity = Severity.STRUCTURAL;
        int exposure = (direct ? 1 : 0) + (endpoint ? 1 : 0);
        Priority priority;
        if (severity == Severity.MISMATCH) priority = Priority.HIGH;
        else if (incomplete) priority = Priority.REVIEW_REQUIRED;
        else if (severity.points + exposure >= 2) priority = Priority.MEDIUM;
        else priority = limited ? Priority.REVIEW_REQUIRED : Priority.LOW;
        return new Finding(i, j, path.origin(), path.revision(), origins, priority, severity,
                severity.points, exposure, direct, endpoint,
                incomplete ? "LIMITED_PATH" : limited ? "COVERAGE_GAPS" : "TRACED");
    }
}
