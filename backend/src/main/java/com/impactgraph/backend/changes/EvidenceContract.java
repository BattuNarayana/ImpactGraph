package com.impactgraph.backend.changes;

import java.util.Set;
import java.util.regex.Pattern;
import static com.impactgraph.backend.changes.RevisionGraph.Edge;

/** Shared by generation and replay. Source checks are syntactic only. */
final class EvidenceContract {
    private EvidenceContract() {}
    enum Location { SOURCED, MISSING, INVALID }
    private static final Set<String> REMOTE = Set.of("OpenFeign","RestTemplate","WebClient","Gateway");
    private static final Pattern ENDPOINT = Pattern.compile("api:[^\\s]+ [^\\s]+ /.*");
    private static final Pattern FILE = Pattern.compile("(?:[A-Za-z]:[\\\\/])?[^:\\p{Cntrl}]+[.](?:java|ya?ml|properties)");

    static boolean blank(String s) { return s == null || s.isBlank(); }

    static Location location(String value) {
        if (blank(value) || FILE.matcher(value).matches()) return Location.MISSING;
        int colon = value.lastIndexOf(':');
        if (colon <= 0 || !FILE.matcher(value.substring(0,colon)).matches()) return Location.INVALID;
        String line = value.substring(colon+1);
        if (line.isEmpty() || line.length()>10 || line.charAt(0)=='0') return Location.INVALID;
        for (int i=0;i<line.length();i++)
            if (line.charAt(i)<'0' || line.charAt(i)>'9') return Location.INVALID;
        return Long.parseLong(line)<=Integer.MAX_VALUE ? Location.SOURCED : Location.INVALID;
    }

    private static boolean service(String id) {
        return id.startsWith("service:") && !id.substring(8).isBlank();
    }
    private static boolean component(String id) {
        return !id.startsWith("api:") && !id.startsWith("service:");
    }

    static boolean supported(Edge e) {
        if (e==null || blank(e.kind()) || blank(e.from()) || blank(e.to()) || e.from().equals(e.to())
                || location(e.source())==Location.INVALID) return false;
        return switch (e.kind()) {
            case "CALL", "JAVA_TYPE" -> component(e.from()) && component(e.to());
            case "HANDLER" -> ENDPOINT.matcher(e.from()).matches() && component(e.to());
            case "SERVICE_ROUTE" -> (component(e.from()) || service(e.from())) && service(e.to());
            case "Gateway" -> service(e.from()) && ENDPOINT.matcher(e.to()).matches();
            case "OpenFeign", "RestTemplate", "WebClient" ->
                    component(e.from()) && ENDPOINT.matcher(e.to()).matches();
            default -> false;
        };
    }

    static boolean withdrawal(String kind, String before, String after) {
        if (blank(kind) || blank(before) || !ENDPOINT.matcher(before).matches()) return false;
        if ("ENDPOINT_REMOVED".equals(kind)) return "".equals(after);
        if (blank(after) || !ENDPOINT.matcher(after).matches()) return false;
        String[] a=before.split(" ",3), b=after.split(" ",3);
        if (!a[0].equals(b[0]) || before.equals(after)) return false;
        return kind.equals(a[1].equals(b[1]) ? "ENDPOINT_PATH" :
                a[2].equals(b[2]) ? "HTTP_METHOD" : "HTTP_METHOD_AND_PATH");
    }

    static boolean mismatch(Edge edge, Set<String> unresolved) {
        return supported(edge) && REMOTE.contains(edge.kind()) && !blank(edge.detail())
                && location(edge.source())==Location.SOURCED
                && unresolved.contains(edge.from()+" "+edge.kind()+" "+edge.detail()+" UNRESOLVED");
    }

    static boolean reference(ChangeAnalysis.Unknown ref) {
        return ref!=null && !blank(ref.reference()) && !blank(ref.status())
                && location(ref.source())!=Location.INVALID
                && switch (ref.status()) {
                    case "NEW","PRE_EXISTING","NO_LONGER_OBSERVED" -> true;
                    default -> false;
                };
    }
}
