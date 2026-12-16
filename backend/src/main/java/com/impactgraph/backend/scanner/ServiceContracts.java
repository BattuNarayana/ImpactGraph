package com.impactgraph.backend.scanner;

import java.util.List;

// Independent of Java type edges. Callers must provide explicit service identities and literal routes.
public final class ServiceContracts {
    private ServiceContracts() {}

    public record Route(String service, String verb, String path) {}
    public record Endpoint(Route route, String source) {}
    public record Call(String callerService, Route destination, String source) {}
    public enum Resolution { UNIQUE_LITERAL, UNIQUE_TEMPLATE, SERVICE_ONLY, AMBIGUOUS, UNRESOLVED }
    public record Match(Call call, Resolution resolution, List<Endpoint> candidates) {}

    private static String template(String path) {
        return path.replaceAll("\\{[a-zA-Z_][a-zA-Z_0-9]*}", "{}");
    }

    public static Match match(Call call, List<Endpoint> endpoints) {
        Route route = call.destination();
        if (route.service().isBlank() || !route.verb().matches("GET|POST|PATCH|PUT|DELETE|HEAD|OPTIONS") || !route.path().startsWith("/")
                || template(route.path()).replace("{}", "").matches(".*[{}*$?].*")) {
            return new Match(call, Resolution.UNRESOLVED, List.of());
        }
        List<Endpoint> candidates = endpoints.stream().filter(e -> e.route().service().equals(route.service())
                && e.route().verb().equals(route.verb()) && template(e.route().path()).equals(template(route.path()))).toList();
        Resolution resolution = switch (candidates.size()) {
            case 0 -> Resolution.UNRESOLVED;
            case 1 -> route.path().contains("{") ? Resolution.UNIQUE_TEMPLATE : Resolution.UNIQUE_LITERAL;
            default -> Resolution.AMBIGUOUS;
        };
        return new Match(call, resolution, candidates);
    }
}
