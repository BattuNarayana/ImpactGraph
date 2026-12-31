package com.ImpactGraph.backend;

// Keep Surefire discovery in the same case-sensitive package as the existing tests on Windows.
class SelectionTest extends com.impactgraph.backend.changes.SelectionChecks {
    @org.junit.jupiter.api.Test
    void samePackageShadowFromOtherFile(@org.junit.jupiter.api.io.TempDir java.nio.file.Path tmp) throws Exception {
        var repo=java.nio.file.Files.createDirectory(tmp.resolve("sample"));
        RevisionStoreTest.git(repo,"init","-b","main");
        var dir=java.nio.file.Files.createDirectories(repo.resolve("src/test/java/p"));
        java.nio.file.Files.writeString(dir.resolve("Test.java"),"package p; @interface Test {}");
        java.nio.file.Files.writeString(dir.resolve("S.java"),
                "package p; import org.junit.jupiter.api.*; class S { @Test void sample(){} }");
        RevisionStoreTest.git(repo,"add",".");
        RevisionStoreTest.git(repo,"commit","-m","shadow");
        checkSeparateFile(repo,RevisionStoreTest.git(repo,"rev-parse","HEAD"),tmp);
    }
}