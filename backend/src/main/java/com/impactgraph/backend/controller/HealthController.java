package com.impactgraph.backend.controller;

import com.impactgraph.backend.dto.response.ApiResponse;
import com.impactgraph.backend.dto.response.HealthResponse;
import com.impactgraph.backend.service.HealthService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.sql.DataSource;
import java.sql.SQLException;

@RestController
@CrossOrigin(origins = "http://localhost:3000")
public class HealthController {
    private final HealthService healthService;
    private final DataSource database;

    public HealthController(HealthService healthService, DataSource database) {
        this.healthService = healthService;
        this.database = database;
    }

    @GetMapping("/api/health")
    public ResponseEntity<ApiResponse<HealthResponse>> health() {
        try (var connection = database.getConnection()) {
            if (connection.isValid(2)) return ResponseEntity.ok(healthService.getHealthStatus());
        } catch (SQLException unavailable) {
            // Keep credentials and database details out of the public response.
        }
        return ResponseEntity.status(503).body(new ApiResponse<>(false, "DATABASE_UNAVAILABLE", null));
    }
}
