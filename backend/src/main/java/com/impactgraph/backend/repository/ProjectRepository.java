package com.impactgraph.backend.repository;

import com.impactgraph.backend.entity.Project;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ProjectRepository extends JpaRepository<Project, Long> {
    java.util.List<Project> findAllByClerkUserId(String clerkUserId);
    java.util.Optional<Project> findByIdAndClerkUserId(Long id, String clerkUserId);
}