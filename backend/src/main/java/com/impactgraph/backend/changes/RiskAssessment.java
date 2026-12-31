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
                   int preExisting, int noLongerObserved, int invalidPaths, int invalidReferences,
                   Map<Integer,List<Integer>> excludedEvidence, int matching,
                   int retained, int omitted, boolean truncated, Map<Priority,Integer> priorityCounts,
                   Map<Severity,Integer> severityCounts, List<Finding> findings) {}

    private static boolean gaps(RevisionGraph.Coverage c) {
        return c.parsed() == 0 || c.ambiguous() + c.partial() + c.unresolved() > 0;
    }

    static Summary assess(Result report) {
        return assess(report, null, null);
    }

    static Summary assess(Result report, Priority priority, Severity severity) {
        return project(report,priority,severity,LIMIT);
    }

    // Only the internal test selector needs the full bounded Phase III set.
    static Summary forTests(Result report) {
        return project(report,null,null,12000);
    }

    private static Summary project(Result report, Priority priority, Severity severity, int limit) {
        int fresh = 0, prior = 0, gone = 0, invalid = 0, badRefs = 0;
        var excluded = new TreeMap<Integer,List<Integer>>();
        var unresolved = new HashSet<String>();
        for (var ref : report.references()) {
            if (!EvidenceContract.reference(ref)) { badRefs++; continue; }
            switch (ref.status()) {
                case "NEW" -> fresh++;
                case "PRE_EXISTING" -> prior++;
                case "NO_LONGER_OBSERVED" -> { gone++; continue; }
                default -> throw new IllegalStateException();
            }
            unresolved.add(ref.reference());
        }
        boolean limited = badRefs > 0 || fresh > 0 || !report.warnings().isEmpty()
                || gaps(report.before()) || gaps(report.after());
        var findings = new ArrayList<Finding>();
        var priorities = new EnumMap<Priority,Integer>(Priority.class);
        var severities = new EnumMap<Severity,Integer>(Severity.class);
        for (var p : Priority.values()) priorities.put(p,0);
        for (var s : Severity.values()) severities.put(s,0);
        int total = 0;
        if (!report.base().equals(report.target())) {
            for (int i = 0; i < report.impacts().size(); i++) {
                var item = report.impacts().get(i);
                if (item == null || item.evidence() == null || item.evidence().isEmpty()) { invalid++; continue; }
                var origins = new HashSet<Integer>();
                Finding best = null;
                for (int j = 0; j < item.evidence().size(); j++) {
                    var path = item.evidence().get(j);
                    if (!valid(report, item, path, unresolved)) {
                        excluded.computeIfAbsent(i, ignored -> new ArrayList<>()).add(j);
                        invalid++;
                        continue;
                    }
                    origins.add(path.origin());
                    var change = report.changes().get(path.origin() - 1);
                    var candidate = score(i, j, 0, path, change, limited);
                    if (best == null || better(candidate, best, item, report)) best = candidate;
                }
                if (best == null) continue;
                total++;
                priorities.merge(best.priority(), 1, Integer::sum);
                severities.merge(best.severity(), 1, Integer::sum);
                if ((priority == null || priority == best.priority()) && (severity == null || severity == best.severity()))
                    findings.add(new Finding(i, best.evidenceIndex(), best.origin(), best.revision(), origins.size(),
                            best.priority(), best.severity(), best.severityPoints(), best.exposurePoints(),
                            best.direct(), best.endpoint(), best.quality()));
            }
        }
        findings.sort(ORDER.thenComparing(f -> report.impacts().get(f.impactIndex()).component()));
        int count = Math.min(limit, findings.size());
        return new Summary(2, total, limited || prior > 0 || invalid > 0, fresh, prior, gone, invalid, badRefs, excluded,
                findings.size(), count, findings.size()-count, count < findings.size(), priorities, severities,
                List.copyOf(findings.subList(0,count)));
    }

    private static boolean blank(String value) { return value == null || value.isBlank(); }

    // Propagation walks incoming edges. Start at the changed node, finish at the consumer.
    private static boolean valid(Result r, Impact item, PathEvidence p, Set<String> unresolved) {
        if (p == null || p.origin() < 1 || p.origin() > r.changes().size()
                || p.reason() == null || p.reason() == Reason.UNSUPPORTED
                || p.path() == null || p.path().isEmpty() || p.path().size()>64 || p.path().size() != p.distance()
                || !(p.distance()==1 ? "DIRECT" : "INDIRECT").equals(p.classification())) return false;
        var change = r.changes().get(p.origin()-1);
        if (change == null || change.origin()!=p.origin() || blank(change.kind())) return false;
        boolean base = r.base().equals(p.revision());
        if (!base && !r.target().equals(p.revision())) return false;
        String node = base ? change.before() : change.after();
        if (blank(node) || p.incoming()<0 || p.outgoing()<0) return false;
        if (!change.kind().startsWith("DEPENDENCY_") &&
                (base ? change.kind().endsWith("_ADDED") : change.kind().endsWith("_REMOVED"))) return false;
        var seen = new HashSet<String>();
        seen.add(node);
        for (var edge : p.path()) {
            if (!EvidenceContract.supported(edge) || !node.equals(edge.to()) || !seen.add(edge.from())) return false;
            node = edge.from();
        }
        if (!node.equals(item.component())) return false;
        if (p.reason()!=Reason.V1_STATIC_MISMATCH) return true;
        return base && p.distance()==1 && EvidenceContract.withdrawal(change.kind(),change.before(),change.after())
                && EvidenceContract.mismatch(p.path().getFirst(), unresolved);
    }

    private static boolean better(Finding a, Finding b, Impact item, Result r) {
        int cmp = ORDER.compare(a,b);
        if (cmp != 0) return cmp < 0;
        var left = item.evidence().get(a.evidenceIndex());
        var right = item.evidence().get(b.evidenceIndex());
        cmp = Integer.compare(a.origin(), b.origin());
        if (cmp == 0) cmp = Boolean.compare(!a.revision().equals(r.base()), !b.revision().equals(r.base()));
        if (cmp == 0) cmp = left.reason().compareTo(right.reason());
        if (cmp == 0) cmp = Integer.compare(left.distance(), right.distance());
        for (int i=0; cmp==0 && i<left.distance(); i++)
            cmp = EDGE.compare(left.path().get(i), right.path().get(i));
        return cmp < 0;
    }

    private static final Comparator<RevisionGraph.Edge> EDGE = Comparator.comparing(RevisionGraph.Edge::kind)
            .thenComparing(RevisionGraph.Edge::from).thenComparing(RevisionGraph.Edge::to)
            .thenComparing(RevisionGraph.Edge::detail, Comparator.nullsFirst(String::compareTo))
            .thenComparing(RevisionGraph.Edge::source, Comparator.nullsFirst(String::compareTo));

    private static final Comparator<Finding> ORDER = Comparator.comparing(Finding::priority)
            .thenComparing(Comparator.comparingInt(Finding::points).reversed())
            .thenComparing(Finding::severity);

    private static Finding score(int i, int j, int origins, PathEvidence path, Change change, boolean limited) {
        boolean direct = path.distance() == 1;
        boolean endpoint = path.path().stream().anyMatch(e -> e.kind().equals("HANDLER")
                || e.to().startsWith("api:") || e.from().startsWith("api:"));
        boolean incomplete = path.path().size() != path.distance() || path.path().isEmpty()
                || path.path().stream().anyMatch(e -> e.kind().equals("SERVICE_ROUTE") ||
                        EvidenceContract.location(e.source()) != EvidenceContract.Location.SOURCED);
        String kind = change.kind();
        Severity severity;
        if (direct && endpoint && !incomplete && path.reason() == Reason.V1_STATIC_MISMATCH)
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
                incomplete ? "LIMITED_PATH" : "TRACED");
    }
}
