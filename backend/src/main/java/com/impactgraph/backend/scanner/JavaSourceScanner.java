
package com.impactgraph.backend.scanner;

import com.github.javaparser.JavaParser;
import com.github.javaparser.ParserConfiguration;
import com.github.javaparser.ast.CompilationUnit;
import com.github.javaparser.ast.body.ClassOrInterfaceDeclaration;
import com.github.javaparser.ast.type.ClassOrInterfaceType;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.TreeSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;

@Component
public class JavaSourceScanner {

    public List<ClassInfo> scanProject(String projectPath)
            throws IOException {

        Path root = Path.of(projectPath);

        if (!Files.isDirectory(root)) {
            throw new IllegalArgumentException(
                    "Project directory does not exist: " + projectPath);
        }

        List<Source> sources = new ArrayList<>();
        Set<String> names = new HashSet<>();
        Set<String> duplicates = new HashSet<>();

        ParserConfiguration config = new ParserConfiguration()
                .setLanguageLevel(
                        ParserConfiguration.LanguageLevel.JAVA_21);

        JavaParser parser = new JavaParser(config);

        try (Stream<Path> files = Files.walk(root)) {

            for (Path file : files
                    .filter(p -> Files.isRegularFile(p, java.nio.file.LinkOption.NOFOLLOW_LINKS))
                    .sorted()
                    .filter(p -> p.toString().endsWith(".java"))
                    .toList()) {

                CompilationUnit cu = parser.parse(file)
                        .getResult()
                        .orElseThrow();

                String packageName = cu.getPackageDeclaration()
                        .map(p -> p.getNameAsString())
                        .orElse("");

                List<String> imports = cu.getImports().stream()
                        .filter(i -> !i.isStatic())
                        .map(i -> i.getNameAsString() + (i.isAsterisk() ? ".*" : ""))
                        .toList();
                for (var declaration : cu.findAll(ClassOrInterfaceDeclaration.class)) {
                    var qualified = declaration.getFullyQualifiedName();
                    if (qualified.isEmpty()) continue;
                    String name = qualified.get();
                    if (!names.add(name)) duplicates.add(name);
                    Set<String> references = new TreeSet<>();
                    for (var type : declaration.findAll(ClassOrInterfaceType.class)) {
                        if (type.findAncestor(ClassOrInterfaceDeclaration.class).orElse(null) != declaration) continue;
                        if (type.getParentNode().orElse(null) instanceof ClassOrInterfaceType parent
                                && parent.getScope().orElse(null) == type) continue;
                        references.add(type.getNameWithScope());
                    }
                    sources.add(new Source(name, packageName, file.toString(), imports, references));
                }
            }
        }
        if (!duplicates.isEmpty()) {
            System.getLogger(JavaSourceScanner.class.getName()).log(System.Logger.Level.WARNING,
                    "Omitting duplicate qualified class IDs: " + new TreeSet<>(duplicates));
        }
        return sources.stream().filter(source -> !duplicates.contains(source.name()))
                .map(source -> new ClassInfo(source.name(), source.file(),
                source.references().stream().map(ref -> source.resolve(ref, names))
                        .filter(names::contains).filter(id -> !duplicates.contains(id) && !id.equals(source.name()))
                        .distinct().sorted().toList())).toList();
    }

    private record Source(String name, String pkg, String file, List<String> imports, Set<String> references) {
        String resolve(String ref, Set<String> names) {
            if (ref.contains(".") && names.contains(ref)) return ref;
            String first = ref.split("[.]", 2)[0];
            Set<String> explicit = new HashSet<>();
            Set<String> wildcard = new HashSet<>();
            for (String entry : imports) {
                if (entry.endsWith("." + first)) explicit.add(entry + ref.substring(first.length()));
                if (entry.endsWith(".*")) {
                    String candidate = entry.substring(0, entry.length() - 1) + ref;
                    if (names.contains(candidate)) wildcard.add(candidate);
                }
            }
            if (!explicit.isEmpty()) return explicit.size() == 1 ? explicit.iterator().next() : "";
            String local = pkg.isEmpty() ? ref : pkg + "." + ref;
            if (names.contains(local)) return local;
            return wildcard.size() == 1 ? wildcard.iterator().next() : "";
        }
    }

    public record ClassInfo(
            String className,
            String filePath,
            List<String> dependencies) {
    }
}
