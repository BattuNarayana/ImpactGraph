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

@SpringBootTest(classes = {BackendApplication.class, BackendApplicationTests.Tokens.class}, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "impactgraph.history.roots=${java.io.tmpdir}",
        "spring.datasource.url=jdbc:h2:mem:impactgraph_test;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "CLERK_ISSUER=https://test.invalid", "spring.jpa.show-sql=false"
})
class BackendApplicationTests {

    @org.springframework.boot.test.context.TestConfiguration
    static class Tokens {
        static final String ISSUER = "https://test.invalid";
        static final String ORIGIN = "http://localhost:3000";
        static final java.security.KeyPair KEYS = keys();
        static java.security.KeyPair keys() {
            try {
                var generator = java.security.KeyPairGenerator.getInstance("RSA");
                generator.initialize(2048);
                return generator.generateKeyPair();
            } catch(Exception e) { throw new IllegalStateException(e); }
        }
        @org.springframework.context.annotation.Bean
        @org.springframework.context.annotation.Primary
        org.springframework.security.oauth2.jwt.JwtDecoder testDecoder() {
            var decoder = org.springframework.security.oauth2.jwt.NimbusJwtDecoder.withPublicKey(
                (java.security.interfaces.RSAPublicKey)KEYS.getPublic()).build();
            decoder.setJwtValidator(com.impactgraph.backend.security.ClerkSecurity.validators(ISSUER,ORIGIN));
            return decoder;
        }
        static String token(String user, String origin, long lifetime) throws Exception {
            var now = java.time.Instant.now();
            var claims = new com.nimbusds.jwt.JWTClaimsSet.Builder()
                .issuer(ISSUER).subject(user).claim("azp",origin).claim("sid","sess_testing")
                .issueTime(java.util.Date.from(now.minusSeconds(300)))
                .expirationTime(java.util.Date.from(now.plusSeconds(lifetime))).build();
            var jwt = new com.nimbusds.jwt.SignedJWT(
                new com.nimbusds.jose.JWSHeader(com.nimbusds.jose.JWSAlgorithm.RS256),claims);
            jwt.sign(new com.nimbusds.jose.crypto.RSASSASigner(KEYS.getPrivate()));
            return jwt.serialize();
        }
    }

    private String token;
    @org.junit.jupiter.api.BeforeEach
    void authenticate() throws Exception {
        token = Tokens.token("user_owner",Tokens.ORIGIN,600);
        var jwt = new Tokens().testDecoder().decode(token);
        org.springframework.security.core.context.SecurityContextHolder.getContext().setAuthentication(
            new org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken(jwt,List.of()));
    }
    @org.junit.jupiter.api.AfterEach
    void clearSession() {
        org.springframework.security.core.context.SecurityContextHolder.clearContext();
    }

    private long fixture(String body) throws Exception {
        return projects.create(json.readValue(body,com.impactgraph.backend.entity.Project.class)).getId();
    }

    private HttpResponse<String> call(String method, String path, String bearer) throws Exception {
        var b = HttpRequest.newBuilder(URI.create("http://localhost:"+port+"/api/projects"+path))
                .method(method,HttpRequest.BodyPublishers.noBody());
        if (bearer!=null) b.header("Authorization","Bearer "+bearer);
        return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
    }

    @Test void sessionValidationAndLocalPathProtection() throws Exception {
        assertThat(call("GET","",null).statusCode()).isEqualTo(401);
        assertThat(call("GET","","invalid").statusCode()).isEqualTo(401);
        assertThat(call("GET","",Tokens.token("user_a","https://other.invalid",600)).statusCode()).isEqualTo(401);
        assertThat(call("GET","",Tokens.token("user_a",Tokens.ORIGIN,-180)).statusCode()).isEqualTo(401);
        assertThat(call("POST","",token).statusCode()).isEqualTo(405);
    }

    @Test void ownersOnlyAndNoAutomaticLegacyClaim(@TempDir Path root) throws Exception {
        var project=projects.createFromGitHub("https://github.com/demo/unique-test",root.toString());
        String p="/"+project.getId();
        String other=Tokens.token("user_other",Tokens.ORIGIN,600);
        assertThat(call("GET","",other).body()).isEqualTo("[]");
        for (String suffix : List.of("", "/summary", "/graph", "/architecture", "/impact?className=A",
             "/changes/history","/changes/saved","/changes/risk?base=a&target=b","/changes/tests?base=a&target=b")) {
            assertThat(call("GET",p+suffix,other).statusCode()).as(suffix).isEqualTo(404);
        }
        assertThat(call("POST",p+"/graph",other).statusCode()).isEqualTo(404);
        assertThat(call("DELETE",p,other).statusCode()).isEqualTo(404);
        assertThat(call("GET",p,token).statusCode()).isEqualTo(200);
        db.update("UPDATE projects SET clerk_user_id=NULL WHERE id=?",project.getId());
        assertThat(call("GET",p,token).statusCode()).isEqualTo(404);
        assertThat(call("DELETE",p,other).statusCode()).isEqualTo(404);
    }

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
        long id = fixture(request);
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
        String project = "/" + fixture(request);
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
        long id = fixture(body);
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

    @Test
    void comparesCommerceHistoryWithoutReplacingTheProject(@TempDir Path repo) throws Exception {
        Path fixture=Path.of("../examples/commerce");
        try(var files=Files.walk(fixture)){
            for(Path file:files.filter(Files::isRegularFile).toList()){
                Path relative=fixture.relativize(file);
                if(relative.startsWith(".gradle"))continue;
                Files.createDirectories(repo.resolve(relative).getParent());
                Files.copy(file,repo.resolve(relative));
            }
        }
        RevisionStoreTest.git(repo,"init","-b","main");
        Path payment=repo.resolve("payments/src/main/java/payments/Application.java");
        Path inventory=repo.resolve("inventory/src/main/java/inventory/Application.java");
        Path helper=payment.resolveSibling("Store.java");
        Files.writeString(helper,"package payments; class Store { String lookup(int id){ return \"v1\"; } void find(int key){} void find(String key){} }");
        Path old=payment.resolveSibling("Legacy.java");
        Files.writeString(old,"package payments; class Legacy {}");
        // Both handler methods call Billing. A repeated call must not duplicate the path.
        Files.writeString(payment,Files.readString(payment).replace("class Pricing {","class Pricing { Billing cycle;").replace("Billing billing;", """
                Billing billing;
                @PostMapping("/second") String secondCharge(@RequestBody String request) {
                    billing.charge(request);
                    return billing.charge(request);
                }
                """));
        Path orders=repo.resolve("orders/src/main/java/orders/Application.java");
        Files.writeString(orders,"""

                @FeignClient(name="payments", path="/api")
                interface SecondClient { @PostMapping("/second") String invoke(String request); }
                """,java.nio.file.StandardOpenOption.APPEND);
        String base=saveRevision(repo,"baseline");
        String request=json.writeValueAsString(Map.of("projectName","Controlled history","language","Java","projectPath",repo.toString()));
        String api="/"+fixture(request);
        var graph=send("POST",api+"/graph",null,200);
        String path=api+"/changes";
        Files.writeString(payment,Files.readString(payment).replace("return request;", "return request.trim();"));
        String logic=saveRevision(repo,"pricing");
        var report=compare(path,base,logic);
        assertThat(report.get("changes").toString()).contains("METHOD_IMPLEMENTATION","payments.Pricing");
        assertThat(report.get("impacts").toString()).contains("payments.Billing","payments.PaymentController","orders.PaymentClient","service:gateway")
                .doesNotContain("inventory.InventoryController","api:payments PATCH /api/adjust","api:payments DELETE /api/history");
        assertThat(report.get("impacts").toString()).contains("api:payments POST /api/second","orders.SecondClient");
        assertThat(report.get("impacts").toString()).doesNotContain("\"component\":\"payments::payments.Pricing\"");
        for (var impact : report.get("impacts")) {
            if (!impact.get("component").asText().endsWith("orders.SecondClient")) continue;
            var paths=impact.get("evidence");
            assertThat(paths.size()).isEqualTo(2);
            for (var evidence : paths) {
                var steps=evidence.get("path");
                assertThat(steps.get(1).get("detail").asText()).contains("PaymentController.secondCharge");
                assertThat(steps.get(2).get("from").asText()).isEqualTo("api:payments POST /api/second");
                assertThat(steps.get(3).get("to")).isEqualTo(steps.get(2).get("from"));
            }
        }
        assertThat(compare(path,base,logic)).isEqualTo(report);
        assertThat(ranked(report)).contains("api:payments POST /api/charge","api:payments POST /api/second");
        assertThat(report.get("risk").get("findings").toString()).doesNotContain("HIGH");
        long replica=fixture(request);
        assertThat(compare("/"+replica+"/changes",base,logic).get("impacts")).isEqualTo(report.get("impacts"));
        assertThat(send("GET",path+"/saved",null,200).size()).isEqualTo(1);
        assertThat(compare(path,logic,logic).get("changes").size()).isZero();

        Files.writeString(payment,Files.readString(payment).replace("class Pricing {","class Pricing {\n\n // comments only\n"));
        String format=saveRevision(repo,"format");
        assertThat(compare(path,logic,format).get("changes").size()).isZero();
        Files.writeString(payment,Files.readString(payment).replace("@PostMapping(\"/charge\")","@PutMapping(\"/charge\")")
                .replace("Billing billing;","Store store; Billing billing;"));
        Files.writeString(helper,Files.readString(helper).replace("String lookup(int id)","String lookup(long id)").replace("v1","v2"));
        Files.delete(old);
        Files.move(helper,helper.resolveSibling("Data.java"));
        String changed=saveRevision(repo,"contract and overload");
        var contract=compare(path,format,changed);
        assertThat(ranked(contract).getFirst()).endsWith("orders.PaymentClient");
        var first=contract.get("risk").get("findings").get(0);
        assertThat(first.get("priority").asText()).isEqualTo("HIGH");
        assertThat(first.get("revision").asText()).isEqualTo(format);
        assertThat(contract.get("risk").get("limitedCoverage").asBoolean()).isTrue();
        assertThat(contract.get("before").get("ambiguous").asInt()).isPositive();
        assertThat(contract.get("changes").toString()).contains("HTTP_METHOD","Static contract mismatch",
                "METHOD_SIGNATURE","CLASS_REMOVED","DEPENDENCY_ADDED").doesNotContain("find(");
        assertThat(contract.get("references").toString()).contains("NEW","PRE_EXISTING");
        assertThat(contract.get("files").toString()).contains("Store.java","Data.java");
        assertThat(contract.get("impacts").toString()).contains(format,changed);
        Files.writeString(payment,Files.readString(payment).replace("@PutMapping(\"/charge\")","").replace("Store store;",""));
        String deleted=saveRevision(repo,"removal");
        assertThat(compare(path,changed,deleted).get("changes").toString()).contains("ENDPOINT_REMOVED","DEPENDENCY_REMOVED");
        Files.writeString(inventory,Files.readString(inventory).replace("return \"\";","return \"stock\";"));
        String unrelated=saveRevision(repo,"unrelated");
        assertThat(compare(path,deleted,unrelated).get("impacts").toString()).doesNotContain("orders.PaymentClient");
        Files.writeString(inventory,"class broken {");
        Files.writeString(repo.resolve("notes.txt"),"unclassified");
        String broken=saveRevision(repo,"bad syntax");
        var partial=compare(path,unrelated,broken);
        assertThat(partial.get("warnings").toString()).contains("Unparsed Java","File metadata only");
        assertThat(partial.get("changes").toString()).doesNotContain("CLASS_REMOVED");
        assertThat(send("GET",path+"/history",null,200).get("commits").size()).isEqualTo(7);
        send("POST",path+"/compare",json.writeValueAsString(Map.of("base","HEAD","target",base)),400);
        assertThat(send("GET",api+"/graph",null,200).get("nodes").size()).isEqualTo(graph.get("nodes").size());
        assertThat(RevisionStoreTest.git(repo,"status","--porcelain")).isEmpty();
    }

    private JsonNode testReview(String path,String base,String target) throws Exception {
        return send("GET",path+"/tests?base="+base+"&target="+target,null,200);
    }

    private JsonNode testByName(JsonNode review,String method) {
        for(var row:review.get("rows"))
            if(row.get("test").get("method").asText().equals(method)) return row;
        throw new AssertionError("Missing test "+method);
    }

    @Test void ranksOnlyTargetDeclarationsAcrossServiceChanges(@TempDir Path repo) throws Exception {
        Path fixture=Path.of("../examples/commerce");
        try(var files=Files.walk(fixture)){
            for(Path file:files.filter(Files::isRegularFile).toList()){
                Path dest=repo.resolve(fixture.relativize(file));
                Files.createDirectories(dest.getParent());
                Files.copy(file,dest);
            }
        }
        RevisionStoreTest.git(repo,"init","-b","main");
        Path payment=repo.resolve("payments/src/main/java/payments/Application.java");
        Path dir=Files.createDirectories(repo.resolve("orders/src/test/java/orders"));
        Files.writeString(dir.resolve("Consumer.java"),"""
                package orders;
                import org.junit.jupiter.api.Test;
                class Consumer {
                  PaymentClient client;
                  @Test void checkout(){client.charge("42");client.charge("42");}
                  @Test void unrelated(){}
                  void helper(){}
                  @org.junit.jupiter.api.Disabled @Test void ignored(){}
                  @org.junit.jupiter.params.ParameterizedTest void variants(int x){}
                }
                """);
        Files.writeString(payment.resolveSibling("Extra.java"),"""
                package payments;
                class Leaf { int x(){return 1;} int y(){return 1;} }
                class Middle { Leaf leaf; Outer cycle; }
                class Outer { Middle middle; }
                """);
        Path suite=Files.createDirectories(repo.resolve("payments/src/test/java/payments")).resolve("Suite.java");
        Files.writeString(suite,"""
                package payments;
                import org.junit.jupiter.api.Test;
                class Suite {
                  @Test void removed(){new Leaf();}
                  @Test void direct(){new Leaf();}
                  @Test void indirect(){new Outer();}
                  @Test void unresolved(){new Unknown();}
                }
                @org.springframework.boot.test.context.SpringBootTest
                class Context { @Test void context(){} }
                """);
        Files.writeString(payment.resolveSibling("One.java"),"package one; class Same {}");
        Files.writeString(payment.resolveSibling("Two.java"),"package two; class Same {}");
        Files.writeString(dir.resolve("AmbiguousTest.java"),"""
                package orders;
                import one.*;
                import two.*;
                public class AmbiguousTest {
                    @org.junit.Test public void ambiguous(){new Same();}
                }
                """);
        String base=saveRevision(repo,"test baseline");
        Files.writeString(suite,Files.readString(suite).replace("removed()","added()")
                .replace("direct(){new Leaf();","direct(){new Leaf();new Leaf();"));
        Files.writeString(payment,Files.readString(payment).replace("@PostMapping","@PutMapping"));
        Path extra=payment.resolveSibling("Extra.java");
        Files.writeString(extra,Files.readString(extra).replace("return 1","return 2"));
        String target=saveRevision(repo,"change APIs and internal methods");
        long id=fixture(json.writeValueAsString(Map.of("projectName","Review","language","Java",
                "projectPath",repo.toString())));
        String path="/"+id+"/changes";
        compare(path,base,target);
        JsonNode r=testReview(path,base,target);
        assertThat(testReview(path,base,target)).isEqualTo(r);
        var consumer=testByName(r,"checkout");
        assertThat(consumer.get("match").get("signal").get("risk").asText()).isEqualTo("HIGH");
        assertThat(consumer.get("match").get("signal").get("revision").asText()).isEqualTo(base);
        assertThat(consumer.get("revision").asText()).isEqualTo(target);
        assertThat(consumer.get("test").get("links").size()).isOne();
        assertThat(testByName(r,"ambiguous").get("diagnostics").toString()).contains("Ambiguous");
        assertThat(testByName(r,"ambiguous").get("association").asText()).isEqualTo("NONE");
        assertThat(testByName(r,"indirect").get("match").get("path").size()).isEqualTo(2);
        assertThat(testByName(r,"indirect").get("association").asText()).isEqualTo("INDIRECT");
        assertThat(r.get("limited").asBoolean()).isTrue();
        assertThat(testByName(r,"direct").get("status").asText()).isEqualTo("MODIFIED");
        assertThat(testByName(r,"added").get("association").asText()).isEqualTo("DIRECT");
        assertThat(testByName(r,"added").get("status").asText()).isEqualTo("ADDED");
        assertThat(testByName(r,"removed").get("association").asText()).isEqualTo("BASE_ONLY");
        assertThat(testByName(r,"unrelated").get("association").asText()).isEqualTo("NONE");
        assertThat(testByName(r,"ignored").get("association").asText()).isEqualTo("EXCLUDED");
        assertThat(testByName(r,"variants").get("association").asText()).isEqualTo("EXCLUDED");
        assertThat(testByName(r,"context").get("association").asText()).isEqualTo("SERVICE");
        assertThat(testByName(r,"unresolved").get("diagnostics").toString()).contains("Unresolved");
        assertThat(r.toString()).doesNotContain("helper()");
        compare(path,target,target);
        assertThat(testReview(path,target,target).get("ranked").asInt()).isZero();
    }

    @Test void capsRanksAndReportsAmbiguousTests(@TempDir Path repo) throws Exception {
        RevisionStoreTest.git(repo,"init","-b","main");
        Path production=repo.resolve("A.java");
        Files.writeString(production,"class A { int x(){return 1;} }");
        String base=saveRevision(repo,"base");
        Files.writeString(production,"class A { int x(){return 2;} }");
        String methods=java.util.stream.IntStream.range(0,505).mapToObj(i->
                "@org.junit.Test public void run"+i+"(){new A();}").collect(java.util.stream.Collectors.joining("\n"));
        Files.writeString(Files.createDirectories(repo.resolve("src/test/java")).resolve("Suite.java"),
                "public class Suite {"+methods+"}");
        String target=saveRevision(repo,"many tests");
        long id=fixture(json.writeValueAsString(Map.of("projectName","Limit","language","Java",
                "projectPath",repo.toString())));
        String path="/"+id+"/changes";
        compare(path,base,target);
        var r=testReview(path,base,target);
        assertThat(r.get("rows").size()).isEqualTo(500);
        assertThat(r.get("ranked").asInt()).isEqualTo(505);
        assertThat(r.get("omitted").asInt()).isEqualTo(5);
        assertThat(r).isEqualTo(testReview(path,base,target));
        compare(path,base,base);
        assertThat(testReview(path,base,base).get("targetCount").asInt()).isZero();
    }

    private String saveRevision(Path root,String message) throws Exception {
        RevisionStoreTest.git(root,"add",".");
        RevisionStoreTest.git(root,"commit","-m",message);
        return RevisionStoreTest.git(root,"rev-parse","HEAD");
    }
    private JsonNode compare(String path,String base,String target) throws Exception {
        return send("POST",path+"/compare",json.writeValueAsString(Map.of("base",base,"target",target)),200);
    }

    @Test
    void distinguishesMovesRenamesSignaturesAndUnsupportedFiles(@TempDir Path repo) throws Exception {
        RevisionStoreTest.git(repo,"init","-b","main");
        Path old=repo.resolve("Old.java");
        Path api=repo.resolve("Api.java");
        Files.writeString(old,"package api; class Old { int value; void handle() {} }");
        Files.writeString(api,"package api; class A { int n; A(int n){} int foo(int i){return 1;} void foo(String s){} }");
        String first=saveRevision(repo,"first");
        Files.writeString(old,"package api; class New { int value; void handle() {} }");
        Files.writeString(api,"package api; class A extends Base implements Task { long n; A(long n){} @Deprecated long foo(int i){return 1;} void foo(String s){} }");
        String second=saveRevision(repo,"shape");
        Files.move(api,repo.resolve("RenamedFile.java"));
        String third=saveRevision(repo,"move");
        Files.writeString(repo.resolve("readme.md"),"text");
        String last=saveRevision(repo,"docs");
        var request=json.writeValueAsString(Map.of("projectName","Ast","language","Java","projectPath",repo.toString()));
        String path="/"+fixture(request)+"/changes";
        var shape=compare(path,first,second);
        assertThat(shape.get("changes").toString()).contains("CLASS_RENAME_CANDIDATE","INHERITANCE_OR_INTERFACE",
                "CONSTRUCTOR_SIGNATURE","FIELD_TYPE","RETURN_TYPE","ANNOTATIONS_OR_MODIFIERS").doesNotContain("foo(String)");
        var moved=compare(path,second,third);
        assertThat(moved.get("files").get(0).get("status").asText()).isEqualTo("R100");
        assertThat(moved.get("changes").size()).isZero();
        var docs=compare(path,third,last);
        assertThat(docs.get("changes").size()).isZero();
        assertThat(docs.get("warnings").toString()).contains("File metadata only");
        send("POST",path+"/compare",json.writeValueAsString(Map.of("base","b".repeat(40),"target",last)),400);
    }

    @Autowired private com.impactgraph.backend.service.ProjectService projects;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate db;
    @Autowired private org.springframework.transaction.PlatformTransactionManager transactions;

    @Test void deletionIsAtomicAcrossVersionsAndIsolatedByProject(@TempDir Path repo) throws Exception {
        RevisionStoreTest.git(repo,"init","-b","main");
        Files.writeString(repo.resolve("A.java"),"class A { B b; } class B {}");
        String hash=saveRevision(repo,"single");
        String body=json.writeValueAsString(Map.of("projectName","Lifecycle","language","Java","projectPath",repo.toString()));
        long id=fixture(body);
        long other=fixture(body);
        for(long key:List.of(id,other)){
            send("POST","/"+key+"/graph",null,200);
            compare("/"+key+"/changes",hash,hash);
            projects.saveComparison(key,hash,hash,1,"historical");
        }
        var original=ownedRecords(id);
        var unrelated=ownedRecords(other);
        assertThat(original).containsExactly(1,2,1,2);
        var tx=new org.springframework.transaction.support.TransactionTemplate(transactions);
        org.assertj.core.api.Assertions.assertThatThrownBy(()->tx.executeWithoutResult(status->{
            projects.delete(id);
            assertThat(ownedRecords(id).getLast()).isZero();
            throw new IllegalStateException("injected rollback");
        })).hasMessage("injected rollback");
        assertThat(ownedRecords(id)).isEqualTo(original);
        projects.delete(id);
        assertThat(ownedRecords(id)).containsOnly(0);
        org.assertj.core.api.Assertions.assertThatThrownBy(()->projects.delete(id))
            .isInstanceOf(IllegalArgumentException.class);
        org.assertj.core.api.Assertions.assertThatThrownBy(()->projects.saveComparison(id,hash,hash,1,"late"))
            .isInstanceOf(IllegalArgumentException.class);
        assertThat(ownedRecords(id)).containsOnly(0);
        assertThat(ownedRecords(other)).isEqualTo(unrelated);
        assertThat(db.queryForObject("SELECT report FROM impactgraph_comparisons WHERE project_id=? AND analyzer_version=1",
            String.class,other)).isEqualTo("historical");
    }

    private List<Integer> ownedRecords(long id) {
        return List.of("projects","dependency_nodes","dependency_edges","impactgraph_comparisons").stream()
            .map(table->db.queryForObject("SELECT COUNT(*) FROM "+table+" WHERE "+
                (table.equals("projects")?"id":"project_id")+"=?",Integer.class,id)).toList();
    }

    private List<String> ranked(JsonNode result) {
        var names=new java.util.ArrayList<String>();
        var risk=result.get("risk");
        assertThat(risk.get("version").asInt()).isEqualTo(2);
        assertThat(risk.get("total").asInt()).isEqualTo(result.get("impacts").size());
        for(var row:risk.get("findings")){
            var item=result.get("impacts").get(row.get("impactIndex").asInt());
            var evidence=item.get("evidence").get(row.get("evidenceIndex").asInt());
            assertThat(row.get("revision")).isEqualTo(evidence.get("revision"));
            assertThat(row.get("origin")).isEqualTo(evidence.get("origin"));
            names.add(item.get("component").asText());
        }
        assertThat(names).doesNotHaveDuplicates();
        return names;
    }

    @Test void ranksInternalChangesWithStableTiesAndNoDoubleCounting(@TempDir Path repo) throws Exception {
        RevisionStoreTest.git(repo,"init","-b","main");
        var source=repo.resolve("A.java");
        String code="class A { int x(){return 1;} int y(){return 1;} } class C { A a; } class B { A a; } class D { B b; }";
        Files.writeString(source,code);
        String base=saveRevision(repo,"base");
        Files.writeString(source,code.replace("return 1","return 2"));
        String target=saveRevision(repo,"two internal changes");
        var body=json.writeValueAsString(Map.of("projectName","Ties","projectPath",repo.toString(),"language","Java"));
        long id=fixture(body);
        String path="/"+id+"/changes";
        var report=compare(path,base,target);
        assertThat(ranked(report)).containsExactly(".::B",".::C",".::D");
        var rows=report.get("risk").get("findings");
        for(var row:rows){
            assertThat(row.get("priority").asText()).isEqualTo("LOW");
            assertThat(row.get("originCount").asInt()).isEqualTo(2);
        }
        assertThat(rows.get(0).get("direct").asBoolean()).isTrue();
        assertThat(rows.get(2).get("direct").asBoolean()).isFalse();
        var stored=db.queryForObject("SELECT report FROM impactgraph_comparisons WHERE project_id=?",String.class,id);
        assertThat(json.readTree(stored).has("risk")).isFalse();
        assertThat(compare(path,base,target)).isEqualTo(report);
        assertThat(compare(path,target,target).get("risk").get("findings").size()).isZero();
        Files.writeString(repo.resolve("Broken.java"),"class Invalid {");
        String incomplete=saveRevision(repo,"missing coverage");
        var limited=compare(path,base,incomplete).get("risk");
        assertThat(limited.get("limitedCoverage").asBoolean()).isTrue();
        assertThat(limited.get("findings").get(0).get("priority").asText()).isEqualTo("REVIEW_REQUIRED");
    }

    private JsonNode send(String method, String path, String body, int status) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(
                        URI.create("http://localhost:" + port + "/api/projects" + path))
                .header("Authorization","Bearer "+token)
                .header("Content-Type", "application/json")
                .method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                        : HttpRequest.BodyPublishers.ofString(body))
                .build();
        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).as("response to %s %s: %s", method, path, response.body())
                .isEqualTo(status);
        return json.readTree(response.body());
    }

    // Windows shares the test output directory for com.ImpactGraph and com.impactgraph.
    private final com.impactgraph.backend.changes.RiskChecks riskChecks =
            new com.impactgraph.backend.changes.RiskChecks();

    @Test void filtersBeforeLimitAndRanksLateMismatch() {
        riskChecks.filtersBeforeLimitAndRanksLateMismatch();
    }

    @Test void typedReasonNeedsExactConsumerAndLegacyIsExplicit() {
        riskChecks.typedReasonNeedsExactConsumerAndLegacyIsExplicit();
    }

    @Test void tiesFollowProvenanceAndGlobalUnknownsRemainVisible() {
        riskChecks.tiesFollowProvenanceAndGlobalUnknownsRemainVisible();
    }

    @Test void malformedPathsNeverBecomeLow() {
        riskChecks.malformedPathsNeverBecomeLow();
    }

    @Test void validatesAnalyzerRelationshipsAndLocations() {
        riskChecks.validatesAnalyzerRelationshipsAndLocations();
    }

    @Test void rejectsCyclesAndKeepsOriginalEvidenceIndices() {
        riskChecks.rejectsCyclesAndKeepsOriginalEvidenceIndices();
    }

    @Test void diagnosesMalformedReferencesAndSavedStructures() {
        riskChecks.diagnosesMalformedReferencesAndSavedStructures();
    }
}
