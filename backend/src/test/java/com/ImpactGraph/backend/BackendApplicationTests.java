package com.ImpactGraph.backend;

import com.impactgraph.backend.BackendApplication;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.List;
import static com.impactgraph.backend.scanner.ServiceContracts.*;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(classes = BackendApplication.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=jdbc:h2:mem:impactgraph_test;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.show-sql=false"
})
class BackendApplicationTests {

    @LocalServerPort
    private int port;

    @Autowired
    private ObjectMapper json;

    private final HttpClient client = HttpClient.newHttpClient();

    @Test
    void healthChecksTheDatabase() throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/health"))
                .header("Origin", "http://localhost:3000").GET().build();
        var response = client.send(request, HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(json.readTree(response.body()).get("success").asBoolean()).isTrue();
        var database = org.mockito.Mockito.mock(javax.sql.DataSource.class);
        org.mockito.Mockito.when(database.getConnection()).thenThrow(new java.sql.SQLException("details"));
        var controller = new com.impactgraph.backend.controller.HealthController(
                new com.impactgraph.backend.service.HealthService(), database);
        var failure = controller.health();
        assertThat(failure.getStatusCode().value()).isEqualTo(503);
        assertThat(failure.getBody().getMessage()).isEqualTo("DATABASE_UNAVAILABLE");
    }

    @Test
    void createsScansPersistsAndAnalyzesAProject(@TempDir Path source) throws Exception {
        Files.writeString(source.resolve("Orders.java"),
                "package shop; class Orders { Payments payments; }");
        Files.writeString(source.resolve("Payments.java"),
                "package shop; class Payments { Ledger ledger; }");
        Files.writeString(source.resolve("Ledger.java"), "package shop; class Ledger {}");
        Files.writeString(source.resolve("Catalog.java"), "package shop; class Catalog {}");

        String request = json.writeValueAsString(Map.of(
                "projectName", "Shop Demo", "language", "Java", "projectPath", source.toString()));
        long id = send("POST", "", request, 201).get("id").asLong();
        String project = "/" + id;

        JsonNode scan = send("POST", project + "/graph", null, 200);
        assertThat(scan.get("nodes").size()).isEqualTo(4);
        assertThat(scan.get("edges").size()).isEqualTo(2);
        assertThat(send("GET", project + "/graph", null, 200).get("edges").size())
                .isEqualTo(2);

        JsonNode impact = send("GET", project + "/impact?className=shop.Ledger", null, 200);
        assertThat(impact.size()).isEqualTo(2);
        assertThat(impact.get(0).asText()).isEqualTo("shop.Payments");
        assertThat(impact.get(1).asText()).isEqualTo("shop.Orders");
        assertThat(send("GET", project + "/impact?className=shop.Catalog", null, 200).size())
                .isZero();

        // A rescan must replace the old edges instead of appending to them.
        Files.writeString(source.resolve("Payments.java"), "package shop; class Payments {}");
        send("POST", project + "/graph", null, 200);
        assertThat(send("GET", project + "/graph", null, 200).get("edges").size())
                .isEqualTo(1);
        assertThat(send("GET", project + "/impact?className=shop.Ledger", null, 200).size())
                .isZero();
    }

    @Test
    void resolvesPackagesAndExplainsCycles(@TempDir Path source) throws Exception {
        Files.writeString(source.resolve("One.java"), "package one; class Pay {} class Local { Pay p; }");
        Files.writeString(source.resolve("Two.java"), "package two; class Pay {}");
        Files.writeString(source.resolve("Caller.java"),
                "package demo; import two.Pay; class Caller { java.util.List<Pay> payments; one.Pay other; }");
        Files.writeString(source.resolve("Ambiguous.java"),
                "package demo; import one.*; import two.*; class Ambiguous { Pay p; }");
        Files.writeString(source.resolve("Left.java"), "package dup; class Conflict {}");
        Files.writeString(source.resolve("Right.java"), "package dup; class Conflict {}");
        Files.writeString(source.resolve("Cycle.java"),
                "package demo; class A { C c; B b; } class B { D d; } class C { D d; } class D { A a; }");
        String request = json.writeValueAsString(Map.of(
                "projectName", "Resolution", "language", "Java", "projectPath", source.toString()));
        String project = "/" + send("POST", "", request, 201).get("id").asLong();
        JsonNode graph = send("POST", project + "/graph", null, 200);
        assertThat(graph.get("edges").size()).isEqualTo(8);
        assertThat(graph.get("nodes").toString()).doesNotContain("dup.Conflict");
        assertThat(send("GET", project + "/impact?className=two.Pay", null, 200).toString())
                .isEqualTo("[\"demo.Caller\"]");
        assertThat(send("GET", project + "/impact?className=one.Pay", null, 200).size()).isEqualTo(2);
        JsonNode details = send("GET", project + "/impact/details?className=demo.D", null, 200);
        assertThat(details.size()).isEqualTo(3);
        assertThat(details.get(0).get("classification").asText()).isEqualTo("DIRECT");
        assertThat(details.get(2).get("className").asText()).isEqualTo("demo.A");
        assertThat(details.get(2).get("classification").asText()).isEqualTo("INDIRECT");
        assertThat(details.get(2).get("distance").asInt()).isEqualTo(2);
        assertThat(details.get(2).get("nextHop").asText()).isEqualTo("demo.B");
    }

    @Test
    void linksOnlyUniqueLiteralContracts() {
        var route = new Route("payments", "POST", "/payments");
        var call = new Call("orders", route, "OrdersClient.java:9");
        var endpoint = new Endpoint(route, "PaymentController.java:7");
        var other = new Endpoint(new Route("catalog", "POST", "/payments"), "Catalog.java:8");
        assertThat(match(call, List.of(endpoint, other)).candidates()).containsExactly(endpoint);
        assertThat(match(call, List.of(other)).resolution()).isEqualTo(Resolution.UNRESOLVED);
        assertThat(match(call, List.of(endpoint, new Endpoint(route, "Other.java:1"))).resolution())
                .isEqualTo(Resolution.AMBIGUOUS);
    }

    @Test
    void discoversServiceContractsThroughHttp() throws Exception {
        String body = json.writeValueAsString(Map.of("projectName", "Commerce", "language", "Java",
                "projectPath", Path.of("../examples/commerce").toAbsolutePath().normalize().toString()));
        long id = send("POST", "", body, 201).get("id").asLong();
        var report = send("GET", "/" + id + "/architecture", null, 200);
        assertThat(report.get("modules").size()).isEqualTo(5);
        assertThat(report.get("handlers").size()).isEqualTo(8);
        assertThat(report.get("clients").size()).isEqualTo(5);
        assertThat(report.get("invocations").toString()).contains("payments.Pricing.total", "payments.Billing.charge");
        var gateway=report.get("clients").get(0);
        assertThat(gateway.get("method").asText()).contains("StripPrefix=1");
        assertThat(gateway.get("match").get("resolution").asText()).isEqualTo("UNIQUE_LITERAL");
        assertThat(report.get("clients").get(4).get("match").get("resolution").asText()).isEqualTo("UNIQUE_LITERAL");
        assertThat(report.get("clients").toString()).contains("UNRESOLVED", "AMBIGUOUS", "Gateway", "OpenFeign");
        assertThat(report.get("clients").get(1).get("match").get("resolution").asText()).isEqualTo("UNIQUE_LITERAL");
    }

    @Test
    void readsBaseYamlAndLiteralHttpClients(@TempDir Path root) throws Exception {
        Path module = Files.createDirectories(root.resolve("clients/src/main/java"));
        Files.writeString(module.resolve("Client.java"), """
                package client;
                @SpringBootApplication class Client {
                    public static void main(String[] args) {}
                    void send() {
                        restTemplate.getForObject("http://payments/state", String.class);
                        webClient.post().uri("https://payments/charge");
                        restTemplate.getForObject(dynamic, String.class);
                    }
                }
                """);
        Path resources = Files.createDirectories(root.resolve("clients/src/main/resources"));
        Files.writeString(resources.resolve("application.yml"), """
                spring:
                  application:
                    name: consumers
                ---
                spring.application.name: ignored
                """);
        Path provider = Files.createDirectories(root.resolve("payments/src/main/java"));
        Files.writeString(provider.resolve("Api.java"), """
                package payments;
                @SpringBootApplication @RestController class Api {
                    public static void main(String[] args) {}
                    @GetMapping("/state") String state() {return "";}
                    @PostMapping("/charge") void charge() {}
                }
                """);
        var report = com.impactgraph.backend.scanner.ArchitectureScanner.scan(root);
        assertThat(report.modules().get(0).name()).isEqualTo("consumers");
        assertThat(report.clients()).extracting(c -> c.match().resolution())
                .containsExactly(Resolution.UNIQUE_LITERAL, Resolution.UNIQUE_LITERAL, Resolution.UNRESOLVED);
    }

    @Test
    void distinguishesGatewayTargetsAndConfiguredClients(@TempDir Path root) throws Exception {
        Path src=Files.createDirectories(root.resolve("caller/src/main/java"));
        Files.writeString(src.resolve("Caller.java"), """
                @SpringBootApplication class Caller {
                    public static void main(String[] args) {}
                    @Value("${target.url}") String url;
                    @Bean WebClient orders() { return WebClient.builder().baseUrl(url).build(); }
                    WebClient injected;
                    static final String PATH="/items/{key}";
                    void read(String id) {
                        injected.get().uri(PATH, id);
                        injected.get().uri(dynamicUrl);
                    }
                }
                """);
        var res=Files.createDirectories(root.resolve("caller/src/main/resources"));
        Files.writeString(res.resolve("application.properties"), """
                target.url=http://store
                spring.cloud.gateway.routes[0].id=legacy
                spring.cloud.gateway.routes[0].uri=lb://store
                spring.cloud.gateway.routes[0].predicates[0]=Path=/old/state
                spring.cloud.gateway.routes[0].predicates[1]=Method=GET
                spring.cloud.gateway.routes[0].filters[0]=RewritePath=/old/(?<tail>.*), /${tail}
                spring.cloud.gateway.routes[1].id=broad
                spring.cloud.gateway.routes[1].uri=lb://store
                spring.cloud.gateway.routes[1].predicates[0]=Path=/old/**
                spring.cloud.gateway.routes[1].filters[0]=StripPrefix=1
                """);
        Path target=Files.createDirectories(root.resolve("store/src/main/java"));
        Files.writeString(target.resolve("Store.java"), """
                @SpringBootApplication @RestController class Store {
                    public static void main(String[] args) {}
                    @GetMapping("/state") String state() {return "";}
                    @GetMapping("/items/{id}") String item() {return "";}
                }
                """);
        var report = com.impactgraph.backend.scanner.ArchitectureScanner.scan(root);
        assertThat(report.clients()).extracting(c -> c.match().resolution()).containsExactly(
                Resolution.UNIQUE_TEMPLATE, Resolution.UNRESOLVED, Resolution.UNIQUE_LITERAL, Resolution.SERVICE_ONLY);
        assertThat(report.clients().get(3).match().candidates()).isEmpty();
        assertThat(report.clients().get(2).match().call().source()).endsWith("application.properties:3");
    }

    private JsonNode send(String method, String path, String body, int status) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(
                        URI.create("http://localhost:" + port + "/api/projects" + path))
                .header("Content-Type", "application/json")
                .method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                        : HttpRequest.BodyPublishers.ofString(body))
                .build();
        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).as("response to %s %s: %s", method, path, response.body())
                .isEqualTo(status);
        return json.readTree(response.body());
    }
}
