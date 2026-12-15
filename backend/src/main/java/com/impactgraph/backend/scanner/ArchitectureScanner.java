package com.impactgraph.backend.scanner;

import com.github.javaparser.JavaParser;
import com.github.javaparser.ParserConfiguration;
import com.github.javaparser.ast.Node;
import com.github.javaparser.ast.body.ClassOrInterfaceDeclaration;
import com.github.javaparser.ast.expr.*;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

import java.io.IOException;
import java.net.URI;
import java.nio.file.*;
import java.util.*;
import static com.impactgraph.backend.scanner.ServiceContracts.*;

public final class ArchitectureScanner {
    public record Module(String name, String directory, boolean service, List<String> evidence, List<String> classes) {}
    public record Handler(Route route, String method, String request, String response, String source) {}
    public record Client(String kind, String method, Match match) {}
    public record Report(List<Module> modules, List<Handler> handlers, List<Client> clients, List<String> warnings) {}
    private record Pending(String kind, String method, Call call) {}
    private record Unit(String file, ClassOrInterfaceDeclaration declaration) {}
    private final List<Handler> handlers = new ArrayList<>();
    private final List<Pending> calls = new ArrayList<>();
    private final List<String> warnings = new ArrayList<>();

    public static Report scan(Path root) throws IOException {
        return new ArchitectureScanner().read(root.toAbsolutePath().normalize());
    }

    private Report read(Path root) throws IOException {
        List<Path> files;
        try (var walk = Files.walk(root)) {
            files = walk.filter(p -> Files.isRegularFile(p, LinkOption.NOFOLLOW_LINKS))
                    .filter(p -> !relative(root,p).matches("(.*/)?(target|build|node_modules|[.]git)/.*"))
                    .sorted().toList();
        }
        Map<Path,List<Path>> groups = new TreeMap<>();
        for (Path file : files) {
            String path = relative(root,file);
            int pos = path.indexOf("src/main/");
            if (pos >= 0) groups.computeIfAbsent(root.resolve(path.substring(0,pos)), k -> new ArrayList<>()).add(file);
            if (file.getFileName().toString().matches("pom.xml|build[.]gradle([.]kts)?"))
                groups.computeIfAbsent(file.getParent(), k -> new ArrayList<>());
        }
        var modules = new ArrayList<Module>();
        var parser = new JavaParser(new ParserConfiguration().setLanguageLevel(ParserConfiguration.LanguageLevel.JAVA_21));
        for (var group : groups.entrySet()) {
            Path dir = group.getKey();
            var evidence = new ArrayList<String>();
            var units = new ArrayList<Unit>();
            var config = new TreeMap<String,String>();
            String directory = relative(root,dir);
            for (Path f : files) {
                String name = f.getFileName().toString();
                if (dir.equals(f.getParent()) && name.matches("Dockerfile|pom[.]xml|build[.]gradle([.]kts)?")) {
                    evidence.add(relative(root,f) + (Files.readString(f).contains("spring-boot") ? " (Spring Boot)" : ""));
                }
                if (name.matches("(docker-)?compose[.]ya?ml") && !directory.isEmpty()
                        && Files.readString(f).contains("./"+directory)) evidence.add(relative(root,f)+" (module reference)");
            }
            for (Path file : group.getValue()) {
                String path = relative(root,file);
                if (path.matches(".*resources/(application|bootstrap)[.](properties|ya?ml)")) {
                    try {
                        if (path.endsWith(".properties")) {
                            var props = new Properties();
                            try (var reader = Files.newBufferedReader(file)) { props.load(reader); }
                            props.forEach((k,v) -> config.put(k.toString(), v.toString()));
                        } else {
                            var yaml = new Yaml(new SafeConstructor(new LoaderOptions()));
                            var documents = yaml.loadAll(Files.readString(file)).iterator();
                            var defaults = new TreeMap<String,String>();
                            if (documents.hasNext()) flatten("",documents.next(),defaults);
                            if (defaults.containsKey("spring.config.activate.on-profile")) {
                                warnings.add("Profile-dependent configuration: "+path);
                            } else config.putAll(defaults);
                            if (documents.hasNext()) warnings.add("Only base YAML document used: "+path);
                        }
                        evidence.add(path);

                    } catch (RuntimeException ex) { warnings.add("Unsupported configuration: "+path); }
                }
                if (!path.endsWith(".java")) continue;
                var parsed = parser.parse(file);
                if (!parsed.isSuccessful()) warnings.add("Partial parse: "+path);
                parsed.getResult().ifPresent(cu -> cu.findAll(ClassOrInterfaceDeclaration.class)
                        .forEach(c -> units.add(new Unit(path,c))));
            }
            if (units.isEmpty()) continue;
            var boots = units.stream().filter(u -> u.declaration.isAnnotationPresent("SpringBootApplication")
                    && u.declaration.getMethodsByName("main").stream().anyMatch(m -> m.isStatic() && m.isPublic())).toList();
            for (var boot : boots) evidence.add(at(boot.file,boot.declaration)+" @SpringBootApplication + main");
            String name = config.getOrDefault("spring.application.name",dir.getFileName().toString());
            if (config.keySet().stream().anyMatch(k -> k.startsWith("eureka.") || k.startsWith("spring.cloud.discovery.")))
                evidence.add("Discovery configuration present");
            boolean service = boots.size()==1 && name.matches("[a-zA-Z0-9_.-]+");
            if (!config.containsKey("spring.application.name")) evidence.add("Identity inferred from directory");
            if (!service) warnings.add(directory+" — library or uncertain module ("+boots.size()+" entry points)");
            modules.add(new Module(service ? name : dir.getFileName().toString(),directory,service,evidence,units.stream()
                    .map(u -> u.declaration.getFullyQualifiedName().orElse(u.declaration.getNameAsString())).sorted().toList()));
            if (service) {
                for (Unit unit : units) inspect(name,unit,config);
                for (Path file : group.getValue()) if (file.getFileName().toString().matches("application[.]ya?ml"))
                    gateway(relative(root,file), Files.readAllLines(file),config);
            }
        }
        var ids = new HashSet<String>();
        var duplicates = new HashSet<String>();
        for (Module module : modules) if (module.service && !ids.add(module.name)) duplicates.add(module.name);
        for (String id : duplicates) warnings.add("Ambiguous service identity: "+id);
        var endpoints = handlers.stream().map(h -> new Endpoint(h.route,h.source)).toList();
        List<Client> clients = new ArrayList<>();
        for (Pending p : calls) {
            var call = p.call;
            Match result = duplicates.contains(call.callerService()) || duplicates.contains(call.destination().service())
                    ? new Match(call, Resolution.AMBIGUOUS,List.of()) : match(call,endpoints);
            clients.add(new Client(p.kind,p.method,result));
        }
        return new Report(modules,handlers,clients,warnings);
    }

    private static String relative(Path root, Path path) { return root.relativize(path).toString().replace('\\','/'); }
    private static String at(String file,Node node) { return file+":"+node.getBegin().map(p -> p.line).orElse(0); }
    private static void flatten(String key,Object value,Map<String,String> out) {
        if (key.length()>512) throw new IllegalArgumentException();
        if (value instanceof Map<?,?> map) map.forEach((k,v) -> flatten(key.isEmpty()?k.toString():key+"."+k,v,out));
        else if (value instanceof String text) out.put(key,text);
    }
    private void gateway(String file,List<String> lines,Map<String,String> config) {
        String name = config.get("spring.application.name");
        if (name==null || !lines.stream().anyMatch(l -> l.trim().equals("gateway:"))) return;
        for (int i=0;i<lines.size();i++) {
            String line=lines.get(i).trim();
            if (line.equals("---")) break;
            if (!line.matches("uri: +lb://[\\w.-]+")) continue;
            String provider=line.substring(line.indexOf("//")+2);
            String path="",verb="";
            for(int j=i+1;j<lines.size() && !lines.get(j).contains("- id:");j++) {
                String predicate=lines.get(j).trim();
                if (predicate.equals("---")) break;
                if (predicate.startsWith("- Path=")) path=predicate.substring(7);
                if (predicate.startsWith("- Method=")) verb=predicate.substring(9);
                if (predicate.contains("filters:")) { path=""; break; }
            }
            calls.add(new Pending("Gateway","route",new Call(name,new Route(provider,verb,path),file+":"+(i+1))));
        }
    }

    private static String attribute(AnnotationExpr a, String... keys) {
        for (String key : keys) {
            if (a.isSingleMemberAnnotationExpr() && key.equals("value")) return literal(a.asSingleMemberAnnotationExpr().getMemberValue());
            if (a.isNormalAnnotationExpr()) for (var pair : a.asNormalAnnotationExpr().getPairs())
                if (pair.getNameAsString().equals(key)) return literal(pair.getValue());
        }
        return "";
    }
    private static String literal(Expression e) {
        return e.isStringLiteralExpr() ? e.asStringLiteralExpr().asString() : "?";
    }
    private static String path(String... pieces) {
        String value=("/"+String.join("/",pieces)).replaceAll("/+","/").replaceAll("/$","");
        return value.isEmpty()?"/":value;
    }
    private static String verb(AnnotationExpr annotation) {
        String name=annotation.getName().getIdentifier();
        if (!name.equals("RequestMapping")) return name.replace("Mapping","").toUpperCase(Locale.ROOT);
        if (annotation.isNormalAnnotationExpr()) for(var pair:annotation.asNormalAnnotationExpr().getPairs())
            if(pair.getNameAsString().equals("method") && pair.getValue().isFieldAccessExpr())
                return pair.getValue().asFieldAccessExpr().getNameAsString();
        return "ANY";
    }

    private void inspect(String service,Unit unit,Map<String,String> config) {
        var cls=unit.declaration;
        var feign=cls.getAnnotationByName("FeignClient");
        String prefix=cls.getAnnotationByName("RequestMapping").map(a -> attribute(a,"path","value")).orElse("");
        for(var method:cls.getMethods()) {
            String symbol=cls.getFullyQualifiedName().orElse(cls.getNameAsString())+"."+method.getNameAsString();
            for(var a:method.getAnnotations()) {
                if(!a.getName().getIdentifier().matches("(Get|Post|Put|Patch|Delete|Request)Mapping")) continue;
                String route=path(prefix,attribute(a,"path","value"));
                if(feign.isPresent()) {
                    var annotation=feign.get();
                    String url=attribute(annotation,"url");
                    String host=url.isEmpty()?attribute(annotation,"name","value"):url;
                    if(host.startsWith("$"+"{") && host.endsWith("}")) host=config.getOrDefault(host.substring(2,host.length()-1),"?");
                    call(service,"OpenFeign",symbol,verb(a),host,path(attribute(annotation,"path"),route),at(unit.file,a));
                } else if(cls.isAnnotationPresent("RestController") || cls.isAnnotationPresent("Controller")) {
                    String request=method.getParameters().stream().map(p -> p.getAnnotations().stream()
                            .map(n -> n.getName().getIdentifier()).filter(n -> n.matches("PathVariable|RequestParam|RequestBody"))
                            .findFirst().orElse("Parameter")+" "+p.getType()+" "+p.getNameAsString())
                            .collect(java.util.stream.Collectors.joining(", "));
                    handlers.add(new Handler(new Route(service,verb(a),route),symbol,request,method.getTypeAsString(),at(unit.file,a)));
                }
            }
            for(var expr:method.findAll(MethodCallExpr.class)) {
                if(expr.getArguments().isEmpty()) continue;
                String scope=expr.getScope().map(Object::toString).orElse("");
                String operation=expr.getNameAsString();
                String kind, http;
                if(scope.matches("(this[.])?restTemplate") && operation.matches("getForObject|getForEntity|postForObject|postForEntity|put|delete|patchForObject")) {
                    kind="RestTemplate";
                    http=operation.split("For")[0].toUpperCase(Locale.ROOT);
                } else if(operation.equals("uri") && scope.matches("(this[.])?webClient[.](get|post|put|delete|patch)[(][)]")) {
                    kind="WebClient";
                    http=scope.substring(scope.lastIndexOf('.')+1,scope.length()-2).toUpperCase(Locale.ROOT);
                } else continue;
                call(service,kind,symbol,http,literal(expr.getArgument(0)),"",at(unit.file,expr));
            }
        }
    }

    private void call(String service,String kind,String symbol,String verb,String host,String suffix,String source) {
        String name=host;
        if(host.startsWith("http://") || host.startsWith("https://")) {
            try {
                URI uri=URI.create(host);
                name=Objects.toString(uri.getHost(),"?");
                suffix=path(uri.getPath(),suffix);
            } catch(IllegalArgumentException ex) { name="?"; }
        } else if(!kind.equals("OpenFeign")) name="?";
        if(!name.matches("[\\w.-]+")) name="?";
        calls.add(new Pending(kind,symbol,new Call(service,new Route(name,verb,suffix),source)));
    }
}
