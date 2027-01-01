
package com.impactgraph.backend.service;

import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

@Service
public class GithubRepositoryService {

    private final Path repositoryRoot =
            Paths.get("data", "github-repositories")
                    .toAbsolutePath()
                    .normalize();

    public Path cloneRepository(String repositoryUrl)
            throws IOException, InterruptedException {

        if (repositoryUrl == null) {
            throw new IllegalArgumentException(
                    "Please enter a GitHub repository URL."
            );
        }

        String url = repositoryUrl.trim()
                .replaceAll("/+$", "");

        if (url.endsWith(".git")) {
            url = url.substring(0, url.length() - 4);
        }

        if (!url.matches(
                "https://github\\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+")) {
            throw new IllegalArgumentException(
                    "Enter a valid URL like https://github.com/owner/repo"
            );
        }

        String[] parts = url.split("/");
        String owner = parts[parts.length - 2];
        String repo = parts[parts.length - 1];

        Files.createDirectories(repositoryRoot);

        Path destination = repositoryRoot
                .resolve(java.util.UUID.randomUUID().toString())
                .normalize();

        if (!destination.startsWith(repositoryRoot)) {
            throw new IllegalArgumentException("Invalid repository path.");
        }

        if (Files.exists(destination)) {
            throw new IllegalArgumentException(
                    "Repository already exists locally. Use another repository URL."
            );
        }

        // Publish only a complete clone. Never remove an existing project on failure.
        Path staging = Files.createTempDirectory(repositoryRoot, ".pending-");
        boolean complete = false;
        try {
            var builder = new ProcessBuilder("git", "-c", "credential.helper=", "clone",
                    "--quiet", "--depth", "40", "--",
                    "https://github.com/" + owner + "/" + repo + ".git", staging.toString());
            builder.environment().put("GIT_TERMINAL_PROMPT", "0");
            builder.redirectOutput(ProcessBuilder.Redirect.DISCARD);
            builder.redirectError(ProcessBuilder.Redirect.DISCARD);
            Process process = builder.start();
            try {
                if (!process.waitFor(120, java.util.concurrent.TimeUnit.SECONDS)) {
                    throw new IOException("Git clone timed out. Check connectivity and repository size.");
                }
                if (process.exitValue() != 0) {
                    throw new IOException("Git clone failed. Check the public repository URL and network.");
                }
            } finally {
                if (process.isAlive()) {
                    process.descendants().forEach(ProcessHandle::destroyForcibly);
                    process.destroyForcibly().waitFor(5, java.util.concurrent.TimeUnit.SECONDS);
                }
            }
            Files.move(staging, destination);
            complete = true;
            return destination;
        } finally {
            if (!complete) org.springframework.util.FileSystemUtils.deleteRecursively(staging);
        }
    }
}
