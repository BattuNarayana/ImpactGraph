package com.ImpactGraph.backend;

import com.impactgraph.backend.changes.RevisionStore;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.*;
import static org.assertj.core.api.Assertions.*;

class RevisionStoreTest {
    static String git(Path root,String... args) throws Exception {
        var cmd=new java.util.ArrayList<>(java.util.List.of("git","-c","user.name=Demo","-c","user.email=demo@example.invalid",
                "-c","commit.gpgsign=false","-c","core.hooksPath=unused"));
        cmd.addAll(java.util.List.of(args));
        var p=new ProcessBuilder(cmd).directory(root.toFile()).redirectErrorStream(true).start();
        var result=new String(p.getInputStream().readAllBytes()).trim();
        assertThat(p.waitFor()).as(result).isZero();
        return result;
    }

    @Test void readsObjectsWithoutTouchingWorkingFiles(@TempDir Path dir) throws Exception {
        Path repo=Files.createDirectory(dir.resolve("repo"));
        git(repo,"init","-b","main");
        Files.writeString(repo.resolve("A.java"),"class A {}");
        git(repo,"add","."); git(repo,"commit","-m","first");
        String base=git(repo,"rev-parse","HEAD");
        git(repo,"mv","A.java","B.java");
        git(repo,"commit","-m","move");
        String target=git(repo,"rev-parse","HEAD");
        Files.writeString(repo.resolve("B.java"),"unsaved");
        var store=RevisionStore.authorized(repo,dir.toString());
        assertThatThrownBy(()->RevisionStore.authorized(repo,dir.resolve("other").toString()))
            .isInstanceOf(java.io.IOException.class).hasMessageContaining("approved local source root");
        assertThat(store.history(null,0).commits()).extracting(RevisionStore.Commit::hash).containsExactly(target,base);
        assertThat(store.diff(base,target).getFirst().status()).isEqualTo("R100");
        assertThat(store.diff(target,target)).isEmpty();
        assertThatThrownBy(()->store.verify("--all")).isInstanceOf(java.io.IOException.class);
        Path snapshot=Files.createDirectory(dir.resolve("snapshot"));
        store.extract(base,snapshot);
        assertThat(Files.readString(snapshot.resolve("A.java"))).isEqualTo("class A {}");
        assertThat(Files.readString(repo.resolve("B.java"))).isEqualTo("unsaved");
    }
}
