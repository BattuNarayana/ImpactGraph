package com.impactgraph.backend.changes;

import com.github.javaparser.ast.CompilationUnit;
import com.github.javaparser.ast.body.*;
import com.github.javaparser.ast.expr.*;
import com.github.javaparser.ast.type.ClassOrInterfaceType;
import java.util.*;
import static com.impactgraph.backend.changes.RevisionGraph.*;

/** Compact per-revision index. Do not retain syntax trees in the graph cache. */
final class TestIndex {
    static final int LIMIT=16_384;
    // Bound duplicated metadata (especially long method names and repeated MVC literals).
    private long remainingChars=8_000_000;
    int observed;
    private final Set<String> omittedIds=new HashSet<>();
    int duplicates;
    private void omit(String id) {
        omitted++;
        if (!omittedIds.add(digest(id))) duplicates++;
    }
    long associationNanos;
    private record Names(RevisionGraph graph,String pkg,List<String> imports,Set<String> declared,boolean uncertainWildcard) {
        boolean matches(String name,String expected) {
            if (graph.byName.containsKey(expected)) return false;
            if (name.equals(expected)) return true;
            if (name.contains(".") || !expected.endsWith("."+name) || declared.contains(name)
                    || graph.byName.containsKey(pkg.isEmpty()?name:pkg+"."+name)) return false;
            var exact=imports.stream().filter(i->i.endsWith("."+name)).distinct().toList();
            if (!exact.isEmpty()) return exact.size()==1 && exact.getFirst().equals(expected);
            String star=expected.substring(0,expected.lastIndexOf('.')+1)+"*";
            return !uncertainWildcard && imports.contains(star) && imports.stream().noneMatch(i->i.endsWith(".*") && !i.equals(star));
        }
        boolean disabled(AnnotationExpr a) {
            return matches(a.getNameAsString(),"org.junit.Ignore")
                    || matches(a.getNameAsString(),"org.junit.jupiter.api.Disabled");
        }
    }
    record Link(String component,String source,String kind) {}
    record Test(String id,String module,String service,String owner,String method,String source,
                String framework,String fingerprint,String excluded,List<Link> links,List<String> issues) {}
    final Map<String,Test> tests=new TreeMap<>();
    final Set<String> conflicts=new TreeSet<>();
    int omitted;
    private static final String J4="org.junit.Test", J5="org.junit.jupiter.api.Test";
    private static final String SPRING="org.springframework.boot.test.context.SpringBootTest";
    private static final Set<String> SPECIAL=Set.of("ParameterizedTest","TestTemplate","TestFactory","RepeatedTest");

    static boolean testPath(String path) {
        return ("/"+path).contains("/src/test/java/");
    }

    void scan(RevisionGraph graph, String path, CompilationUnit unit,String mod,String service) {
        var imports=unit.getImports().stream().filter(i->!i.isStatic())
                .map(i->i.getNameAsString()+(i.isAsterisk()?".*":"")).toList();
        String pkg=unit.getPackageDeclaration().map(p->p.getNameAsString()).orElse("");
        var declared=new HashSet<String>();
        for (var decl:unit.findAll(TypeDeclaration.class)) declared.add(decl.getNameAsString());
        for (var imp:unit.getImports()) if (imp.isStatic() && !imp.isAsterisk())
            declared.add(imp.getName().getIdentifier());
        boolean staticStar=unit.getImports().stream().anyMatch(i->i.isStatic() && i.isAsterisk());
        for (var type:unit.findAll(ClassOrInterfaceDeclaration.class)) {
            // Inherited member types can also shadow on-demand imports.
            var resolver=new Names(graph,pkg,imports,declared,staticStar || !type.getExtendedTypes().isEmpty()
                    || !type.getImplementedTypes().isEmpty());
            String owner=type.getFullyQualifiedName().orElse("");
            boolean spring=type.getAnnotations().stream().anyMatch(a->resolver.matches(a.getNameAsString(),SPRING));
            boolean unresolvedContext=type.getAnnotations().stream().anyMatch(a->{
                String n=a.getNameAsString();
                return switch(a.getName().getIdentifier()) {
                    case "WebMvcTest" -> !resolver.matches(n,"org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest")
                            && !resolver.matches(n,"org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest");
                    case "SpringBootTest" -> !spring;
                    default -> false;
                };
            });
            var controllers=new ArrayList<ClassExpr>();
            for (var annotation:type.getAnnotations()) {
                String name=annotation.getNameAsString();
                if (!resolver.matches(name,"org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest")
                        && !resolver.matches(name,"org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest")) continue;
                if (annotation.isSingleMemberAnnotationExpr())
                    controllers.addAll(annotation.asSingleMemberAnnotationExpr().getMemberValue().findAll(ClassExpr.class));
                if (annotation.isNormalAnnotationExpr()) for (var pair:annotation.asNormalAnnotationExpr().getPairs())
                    if (Set.of("controllers","value").contains(pair.getNameAsString()))
                        controllers.addAll(pair.getValue().findAll(ClassExpr.class));
            }
            var fields=new HashMap<String,VariableDeclarator>();
            for (var field:type.getFields()) for (var var:field.getVariables()) fields.put(var.getNameAsString(),var);
            for (var m:type.getMethods()) {
                var names=m.getAnnotations().stream().map(a->a.getNameAsString()).toList();
                boolean four=names.stream().anyMatch(n->resolver.matches(n,J4));
                boolean five=names.stream().anyMatch(n->resolver.matches(n,J5));
                boolean special=m.getAnnotations().stream().anyMatch(a->SPECIAL.contains(a.getName().getIdentifier()));
                if (!special && !four && !five && m.getAnnotations().stream()
                        .noneMatch(a->a.getName().getIdentifier().equals("Test"))) continue;
                observed++;
                String id=mod+"::"+owner+"#"+m.getSignature().asString();
                if (tests.containsKey(id)) { conflicts.add(id); duplicates++; continue; }
                if (tests.size()>=LIMIT || remainingChars<=0) { omit(id); continue; }
                String reason="";
                if (four==five || special || path.contains("/generated/") || path.startsWith("generated/")) reason="Unverified or unsupported test annotation";
                else if (type.isInterface() || type.isAbstract() || !type.isTopLevelType()
                        || owner.isEmpty() || m.isStatic() || m.isPrivate() || !m.getType().isVoidType()
                        || !m.getParameters().isEmpty() || m.getBody().isEmpty()
                        || (four && (!type.isPublic() || !m.isPublic())))
                    reason="Unsupported class or method signature";
                else if (type.getAnnotations().stream().anyMatch(resolver::disabled)
                        || m.getAnnotations().stream().anyMatch(resolver::disabled)) reason="Disabled or ignored";
                else if (java.util.stream.Stream.concat(type.getAnnotations().stream(),m.getAnnotations().stream())
                        .anyMatch(a->Set.of("Disabled","Ignore").contains(a.getName().getIdentifier())))
                    reason="Unverified exclusion annotation";
                long start=System.nanoTime();
                var links=new TreeMap<String,Link>();
                var issues=new TreeSet<String>();
                if (unresolvedContext) issues.add("Unverified Spring context annotation");
                if (reason.isEmpty()) {
                    for (var literal:controllers) link(graph,mod,pkg,imports,literal.getType().asString(),
                            location(path,literal),"MVC_DECLARATION",links,issues);
                    var locals=new HashSet<String>();
                    for (var v:m.findAll(VariableDeclarator.class)) locals.add(v.getNameAsString());
                    for (var v:m.findAll(Parameter.class)) locals.add(v.getNameAsString());
                    for (var t:m.findAll(ClassOrInterfaceType.class)) {
                        if (t.getParentNode().orElse(null) instanceof ClassOrInterfaceType parent
                                && parent.getScope().orElse(null)==t) continue;
                        link(graph,mod,pkg,imports,t.getNameWithScope(),location(path,t),"TYPE",links,issues);
                    }
                    for (var call:m.findAll(MethodCallExpr.class)) {
                        var scope=call.getScope().orElse(null);
                        String field="";
                        if (scope instanceof NameExpr n && !locals.contains(n.getNameAsString())) field=n.getNameAsString();
                        if (scope instanceof FieldAccessExpr f && f.getScope().isThisExpr()) field=f.getNameAsString();
                        var v=fields.get(field);
                        if (v!=null && v.getType() instanceof ClassOrInterfaceType t) {
                            link(graph,mod,pkg,imports,t.getNameWithScope(),location(path,call),
                                    "FIELD_CALL "+call.getNameAsString()+" via "+location(path,v),links,issues);
                            if (issues.size()+links.size()<32 && v.getParentNode().orElse(null) instanceof FieldDeclaration fd
                                    && fd.getAnnotations().stream().anyMatch(a->Set.of("Mock","MockBean","MockitoBean","Spy","SpyBean","MockitoSpyBean")
                                            .contains(a.getName().getIdentifier())))
                                issues.add("Possible mock or spy field "+field+". Syntactic reference only.");
                        }
                    }
                }
                associationNanos+=System.nanoTime()-start;
                String framework=(four?"JUnit 4":five?"JUnit Jupiter":"Unsupported")+(spring?" + SpringBootTest":"")
                        +(controllers.isEmpty()?"":" + WebMvcTest");
                var test=new Test(id,mod,service,owner,m.getNameAsString(),location(path,m),framework,
                        digest(m.toString()+framework+reason+controllers),reason,List.copyOf(links.values()),List.copyOf(issues));
                remainingChars-=id.length()+test.source().length()+256L;
                for (var l:links.values()) remainingChars-=l.source().length()+l.kind().length()+l.component().length()+64L;
                for (var issue:issues) remainingChars-=issue.length()+32L;
                if (remainingChars<0) { omit(id); continue; }
                tests.put(id,test);
            }
        }
    }

    private static void link(RevisionGraph graph,String mod,String pkg,List<String> imports,String name,
                             String source,String kind,Map<String,Link> links,Set<String> issues) {
        if (links.size()+issues.size()>=32) { issues.add("Association limit reached"); return; }
        String first=name.split("[.]",2)[0];
        var choices=new TreeSet<String>();
        for (String imp:imports) if (imp.endsWith("."+first)) choices.add(imp+name.substring(first.length()));
        String local=pkg.isEmpty()?name:pkg+"."+name;
        if (!choices.isEmpty() && graph.byName.containsKey(local)) choices.add(local);
        if (choices.isEmpty() && name.contains(".") && graph.byName.containsKey(name)) choices.add(name);
        if (choices.isEmpty() && graph.byName.containsKey(local)) choices.add(local);
        if (choices.isEmpty()) for (String imp:imports) if (imp.endsWith(".*")) {
            String candidate=imp.substring(0,imp.length()-1)+name;
            if (graph.byName.containsKey(candidate)) choices.add(candidate);
        }
        var ids=new TreeSet<String>();
        for (var fq:choices) {
            String scoped=mod+"::"+fq;
            if (graph.nodes.containsKey(scoped)) ids.add(scoped);
            else ids.addAll(graph.byName.getOrDefault(fq,List.of()));
        }
        if (choices.size()>1 || ids.size()>1 || (!ids.isEmpty() && graph.duplicate.contains(ids.first())))
            issues.add("Ambiguous "+name+" at "+source);
        else if (ids.isEmpty() || !graph.nodes.containsKey(ids.first()))
            issues.add("Unresolved or external "+name+" at "+source);
        else if (!testPath(graph.nodes.get(ids.first()).source()))
            links.putIfAbsent(ids.first(),new Link(ids.first(),source,kind));
    }
}
