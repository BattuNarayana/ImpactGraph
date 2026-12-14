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
