package com.impactgraph.backend.changes;

import com.github.javaparser.*;
import com.github.javaparser.ast.*;
import com.github.javaparser.ast.body.*;
import com.github.javaparser.ast.type.ClassOrInterfaceType;
import com.impactgraph.backend.scanner.ArchitectureScanner;
import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** IDs are scoped by the enclosing immutable revision. No working-tree paths enter the graph. */
final class RevisionGraph {
    record Member(String kind,String name,String arguments,String type,String annotations,String body,String source) {}
    record Component(String id,String name,String service,String module,String source,Map<String,Member> members) {}
    record Edge(String from,String to,String kind,String detail,String source) {
        String key(){return String.join("\0",from,to,kind,detail);}
    }
    record Ref(Component owner,String type,String pkg,List<String> imports,String method,String source) {}
    record Coverage(int files,long bytes,int parsed,int components,int edges,int services,int endpoints,
                    int communications,int resolved,int partial,int ambiguous,int unresolved) {}
    final Map<String,Component> nodes=new TreeMap<>();
    final Map<String,Edge> edges=new TreeMap<>();
    final Map<String,String> unknown=new TreeMap<>();
    final Map<String,List<Edge>> incoming=new TreeMap<>();
    final Map<String,Integer> outgoing=new TreeMap<>();
    final List<String> warnings=new ArrayList<>();
    final Set<String> controllers=new HashSet<>();
    final Set<String> invalid=new HashSet<>();
    final Set<String> duplicate=new HashSet<>();
    final Map<String,List<String>> byName=new HashMap<>();
    final Map<String,Set<String>> uses=new TreeMap<>();
    final Map<String,Set<String>> calls=new TreeMap<>();
    final String hash;
    Coverage coverage;
    final TestIndex testIndex=new TestIndex();
    RevisionGraph(String hash){this.hash=hash;}

    static RevisionGraph build(RevisionStore store,String hash,Path temp) throws IOException {
        Path dir=Files.createTempDirectory(temp,"revision-");
        try {
            var result=new RevisionGraph(hash);
            result.parse(dir,store.extract(hash,dir));
            return result;
        } finally {
            try(var files=Files.walk(dir)){
                for(Path path:files.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(path);
            }
        }
    }
    static String digest(String value) {
        try {return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(UTF_8)));}
        catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
    }
    static String file(String source){return source.substring(0,source.lastIndexOf(':'));}
    static String location(String path,Node node){return path+":"+node.getBegin().map(p->p.line).orElse(0);}
    private static String module(String path){
        int pos=path.indexOf("src/");
        return pos<0?".":pos==0?".":path.substring(0,pos-1);
    }
    private void add(Component c) {
        if(nodes.putIfAbsent(c.id,c)!=null) {
            duplicate.add(c.id);
            warnings.add("Duplicate component excluded: "+c.id);
        }
    }
    private void edge(String from,String to,String kind,String detail,String source) {
        if(from==null || to==null || from.equals(to) || duplicate.contains(from) || duplicate.contains(to)) return;
        var e=new Edge(from,to,kind,detail,source);
        edges.putIfAbsent(e.key(),e);
    }
    private void parse(Path dir,RevisionStore.Material material) throws IOException {
        long deadline=System.nanoTime()+90_000_000_000L;
        for(String path:material.skipped()){invalid.add(path); warnings.add("Skipped unsafe or oversized path: "+path);}
        var parser=new JavaParser(new ParserConfiguration().setLanguageLevel(ParserConfiguration.LanguageLevel.JAVA_21));
        int parsed=0;
        var refs=new ArrayList<Ref>();
        var sources=new TreeMap<String,CompilationUnit>();
        try(var walk=Files.walk(dir)) {
            for(var path:walk.filter(f->f.toString().endsWith(".java")).sorted().toList()) {
                if(System.nanoTime()>deadline) throw new IOException("Revision parsing timed out.");
                String relative=dir.relativize(path).toString().replace('\\','/');
                var result=parser.parse(path);
                if(!result.isSuccessful()){
                    invalid.add(relative); warnings.add("Unparsed Java: "+relative);
                    Files.delete(path); // only the private temporary copy
                    continue;
                }
                var cu=result.getResult().orElseThrow();
                cu.getAllContainedComments().forEach(Node::remove);
                cu.walk(Node::removeComment);
                sources.put(relative,cu);
                parsed++;
            }
        }
        var report=ArchitectureScanner.scan(dir);
        warnings.addAll(report.warnings());
        var owners=new HashMap<String,String>();
        for(var m:report.modules()) if(m.service()) {
            String root=m.directory().isEmpty()?".":m.directory();
            owners.put(root,m.name());
            add(new Component("service:"+m.name(),m.name(),m.name(),root,root+"/src/main:0",Map.of()));
        }
        for(var entry:sources.entrySet()) {
            var cu=entry.getValue();
            String path=entry.getKey(),mod=module(path);
            var imports=cu.getImports().stream().filter(i->!i.isStatic()).map(i->i.getNameAsString()+(i.isAsterisk()?".*":"")).toList();
            String pkg=cu.getPackageDeclaration().map(p->p.getNameAsString()).orElse("");
            for(var decl:cu.findAll(TypeDeclaration.class)) {
                var name=decl.getFullyQualifiedName();
                if(name.isEmpty()){warnings.add("Local declaration omitted at "+location(path,decl));continue;}
                String fqcn=name.get().toString();
                String id=mod+"::"+fqcn;
                var members=members(path,decl);
                var component=new Component(id,fqcn,owners.getOrDefault(mod,""),mod,location(path,decl),members);
                add(component);
                byName.computeIfAbsent(fqcn,k->new ArrayList<>()).add(id);
                for(var type:(List<ClassOrInterfaceType>)decl.findAll(ClassOrInterfaceType.class)) {
                    if(type.findAncestor(TypeDeclaration.class).orElse(null)!=decl) continue;
                    if(type.getParentNode().orElse(null) instanceof ClassOrInterfaceType parent && parent.getScope().orElse(null)==type) continue;
                    String method=type.findAncestor(MethodDeclaration.class)
                            .map(m->fqcn+"."+m.getNameAsString()).orElse("*");
                    refs.add(new Ref(component,type.getNameWithScope(),pkg,imports,method,location(path,type)));
                }
            }
        }
        for(var ref:refs) {
            String resolved=resolve(ref);
            if(resolved!=null) {
                edge(ref.owner.id,resolved,"JAVA_TYPE",ref.type,ref.source);
                uses.computeIfAbsent(ref.owner.id+"→"+resolved,k->new TreeSet<>()).add(ref.method);
            }
            else if(!ref.type.matches("String|Integer|Long|Double|Boolean|Object|Class|Void|Exception|RuntimeException"))
                unknown.put(ref.owner.id+" uses "+ref.type,ref.source);
        }
        for(var call:report.invocations()){
            String mod=module(file(call.source()));
            calls.computeIfAbsent(mod+"::"+call.callee(),k->new TreeSet<>()).add(call.caller());
            edge(mod+"::"+owner(call.caller()),mod+"::"+owner(call.callee()),"CALL",
                    call.caller()+" → "+call.callee(),call.source());
        }
        for(var h:report.handlers()) {
            String mod=module(file(h.source()));
            String id=endpoint(h.route());
            var member=new Member("CONTRACT",h.method(),h.request(),h.response(),"","",h.source());
            add(new Component(id,id,h.route().service(),mod,h.source(),Map.of("contract",member)));
            edge(id,mod+"::"+owner(h.method()),"HANDLER",h.method(),h.source());
        }
        int resolved=0,partial=0,ambiguous=0,unresolved=0;
        for(var client:report.clients()) {
            var match=client.match();
            var call=match.call();
            boolean gateway=client.kind().equals("Gateway");
            String method=client.method().split(" · ")[0];
            String caller=gateway?"service:"+call.callerService():module(file(call.source()))+"::"+owner(method);
            String detail=client.method()+" → "+endpoint(call.destination());
            switch(match.resolution()) {
                case UNIQUE_LITERAL, UNIQUE_TEMPLATE -> {
                    resolved++;
                    edge(caller,endpoint(match.candidates().getFirst().route()),client.kind(),detail,call.source());
                }
                case SERVICE_ONLY -> {
                    partial++;
                    edge(caller,"service:"+call.destination().service(),"SERVICE_ROUTE",detail,call.source());
                }
                default -> {
                    if(match.resolution().name().equals("AMBIGUOUS")) ambiguous++; else unresolved++;
                    unknown.put(caller+" "+client.kind()+" "+detail+" "+match.resolution(),call.source());
                }
            }
        }
        duplicate.forEach(nodes::remove);
        edges.values().removeIf(e->!nodes.containsKey(e.from)||!nodes.containsKey(e.to));
        for(var e:edges.values()){
            if(e.kind.equals("HANDLER")) controllers.add(e.to);
            incoming.computeIfAbsent(e.to,k->new ArrayList<>()).add(e);
            outgoing.merge(e.from,1,Integer::sum);
        }
        for (var entry:sources.entrySet()) if (TestIndex.testPath(entry.getKey())) {
            if (System.nanoTime()>deadline) throw new IOException("Test discovery timed out.");
            String mod=module(entry.getKey());
            testIndex.scan(this,entry.getKey(),entry.getValue(),mod,owners.getOrDefault(mod,""));
        }
        coverage=new Coverage(material.files(),material.bytes(),parsed,nodes.size(),edges.size(),owners.size(),
                report.handlers().size(),report.clients().size(),resolved,partial,ambiguous,unresolved);
    }
    static String endpoint(com.impactgraph.backend.scanner.ServiceContracts.Route route){
        return "api:"+route.service()+" "+route.verb()+" "+route.path();
    }
    private static String owner(String symbol){return symbol.substring(0,Math.max(0,symbol.lastIndexOf('.')));}
    private String resolve(Ref ref) {
        String first=ref.type.split("[.]")[0];
        var explicit=ref.imports.stream().filter(i->i.endsWith("."+first)).map(i->i+ref.type.substring(first.length())).distinct().toList();
        String local=ref.pkg.isEmpty()?ref.type:ref.pkg+"."+ref.type;
        String name;
        if(byName.containsKey(ref.type) && ref.type.contains(".")) name=ref.type;
        else if(!explicit.isEmpty()) {if(explicit.size()!=1)return null; name=explicit.getFirst();}
        else if(byName.containsKey(local)) name=local;
        else {
            var wildcard=ref.imports.stream().filter(i->i.endsWith(".*")).map(i->i.substring(0,i.length()-1)+ref.type)
                    .filter(byName::containsKey).distinct().toList();
            if(wildcard.size()!=1)return null;
            name=wildcard.getFirst();
        }
        String scoped=ref.owner.module+"::"+name;
        if(nodes.containsKey(scoped)) return duplicate.contains(scoped)?null:scoped;
        var ids=byName.getOrDefault(name,List.of());
        return ids.size()==1?ids.getFirst():null;
    }

    private static Map<String,Member> members(String path,TypeDeclaration<?> type){
        var result=new TreeMap<String,Member>();
        String inheritance=type instanceof ClassOrInterfaceDeclaration c?
                c.getExtendedTypes()+" "+c.getImplementedTypes()+" "+c.getPermittedTypes():"";
        String shape=type instanceof RecordDeclaration r?r.getParameters().toString():
                type instanceof ClassOrInterfaceDeclaration c?(c.isInterface()?"interface":"class")+c.getTypeParameters():
                type.getClass().getSimpleName();
        result.put("type",new Member("TYPE",type.getNameAsString(),inheritance,shape,
                type.getAnnotations()+" "+type.getModifiers(),"",location(path,type)));
        for(var m:type.getMembers()){
            String source=location(path,m);
            if(m instanceof CallableDeclaration<?> method){
                String params=method.getParameters().stream().map(p->p.getTypeAsString()+(p.isVarArgs()?"...":""))
                        .collect(java.util.stream.Collectors.joining(","));
                boolean constructor=m.isConstructorDeclaration();
                String kind=constructor?"CONSTRUCTOR":"METHOD";
                String name=constructor?"<init>":method.getNameAsString();
                String body=constructor?m.asConstructorDeclaration().getBody().toString():
                        m.asMethodDeclaration().getBody().map(Object::toString).orElse("");
                String annotations=method.getAnnotations()+" "+method.getModifiers()+" "+method.getThrownExceptions()
                        +" "+method.getTypeParameters()+" "+method.getParameters();
                result.put(kind+" "+name+"("+params+")",new Member(kind,name,params,
                        constructor?"":m.asMethodDeclaration().getTypeAsString(),annotations,digest(body),source));
            } else if(m.isFieldDeclaration()){
                var field=m.asFieldDeclaration();
                for(var v:field.getVariables()) result.put("FIELD "+v.getNameAsString(),new Member("FIELD",
                        v.getNameAsString(),"",v.getTypeAsString(),field.getAnnotations()+" "+field.getModifiers(),
                        digest(v.getInitializer().map(Object::toString).orElse("")),source));
            }
        }
        return result;
    }
}
