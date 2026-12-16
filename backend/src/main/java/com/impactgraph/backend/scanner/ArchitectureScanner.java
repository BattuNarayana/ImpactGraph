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
    public record Report(List<Module> modules, List<Handler> handlers, List<Client> clients, List<String> warnings, List<Invocation> invocations) {}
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
            var routes=new LinkedHashMap<Path,Map<String,String>>();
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
                        var local=new TreeMap<String,String>();
                        if (path.endsWith(".properties")) {
                            var props = new Properties();
                            try (var reader = Files.newBufferedReader(file)) { props.load(reader); }
                            props.forEach((k,v) -> local.put(k.toString(), v.toString()));
                        } else {
                            var yaml = new Yaml(new SafeConstructor(new LoaderOptions()));
                            var documents = yaml.loadAll(Files.readString(file)).iterator();
                            var defaults = new TreeMap<String,String>();
                            if (documents.hasNext()) flatten("",documents.next(),defaults);
                            if (defaults.containsKey("spring.config.activate.on-profile")) {
                                warnings.add("Profile-dependent configuration: "+path);
                            } else local.putAll(defaults);
                            if (documents.hasNext()) warnings.add("Only base YAML document used: "+path);
                        }
                        config.putAll(local);
                        routes.put(file,local);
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
                var bases=beans(units,config);
                traceCalls(name,units);
                for (Unit unit : units) inspect(name,unit,config,bases);
                for(var file:routes.keySet()) gateway(name,relative(root,file),Files.readAllLines(file),routes.get(file));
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
            if(result.resolution()==Resolution.UNRESOLVED && ids.contains(call.destination().service())
                    && p.kind.equals("Gateway")) result=new Match(call,Resolution.SERVICE_ONLY,List.of());
            clients.add(new Client(p.kind,p.method,result));
        }
        return new Report(modules,handlers,clients,warnings,invocations);
    }

    private static String relative(Path root, Path path) { return root.relativize(path).toString().replace('\\','/'); }
    private static String at(String file,Node node) { return file+":"+node.getBegin().map(p -> p.line).orElse(0); }
    private static void flatten(String key,Object value,Map<String,String> out) {
        if (key.length()>512) throw new IllegalArgumentException();
        if (value instanceof Map<?,?> map) map.forEach((k,v) -> flatten(key.isEmpty()?k.toString():key+"."+k,v,out));
        else if (value instanceof List<?> list) {
            for(int i=0;i<list.size();i++) flatten(key+"["+i+"]",list.get(i),out);
        } else if (value instanceof String text) out.put(key,text);
    }
    private void gateway(String service,String file,List<String> lines,Map<String,String> fields) {
        var keys = fields.keySet().stream().filter(k -> k.matches(
                "spring[.]cloud[.]gateway[.](server[.](webflux|webmvc)[.])?routes\\[\\d+][.]uri")).toList();
        int cursor=0;
        for (String key:keys) {
            String base=key.substring(0,key.length()-3);
            String id=fields.getOrDefault(base+"id",base);
            String uri=fields.get(key);
            String host=uri.matches("(lb|https?)://[\\w.-]+/?") ? uri.split("/")[2] : "?";
            String source=file;
            for (int i=cursor;i<lines.size();i++) {
                if(lines.get(i).contains(uri) && lines.get(i).contains("uri")) {
                    source+=":"+(i+1); cursor=i+1; break;
                }
            }
            String incoming="", http="";
            boolean unknown=false;
            var filters=new ArrayList<String>();
            for(String k:fields.keySet()) {
                if(k.startsWith(base+"predicates[")) {
                    String p=fields.get(k);
                    if(p.startsWith("Path=") && incoming.isEmpty()) incoming=p.substring(5).trim();
                    else if(p.startsWith("Method=") && http.isEmpty()) http=p.substring(7).trim();
                    else unknown=true;
                }
            }
            for(int i=0;fields.containsKey(base+"filters["+i+"]");i++)
                filters.add(fields.get(base+"filters["+i+"]"));
            if(fields.keySet().stream().filter(k->k.startsWith(base+"filters[")).count()!=filters.size()) unknown=true;
            String downstream=incoming;
            for(String filter:filters) {
                if(filter.matches("StripPrefix=[0-9]{1,3}")) {
                    int n=Integer.parseInt(filter.substring(12));
                    String[] parts=downstream.split("/",-1);
                    if(n>=parts.length) { unknown=true; break; }
                    downstream="/"+String.join("/",Arrays.copyOfRange(parts,n+1,parts.length));
                } else if(filter.startsWith("RewritePath=")) {
                    String[] pair=filter.substring(12).split(",\\s*",2);
                    // Interpret only anchored literal prefixes and one named tail. Never run imported regex.
                    if(pair.length!=2) { unknown=true; break; }
                    String pattern=pair[0].replaceFirst("^\\^","");
                    String replacement=pair[1].replace("$\\{","$"+"{");
                    int group=pattern.indexOf("(?<");
                    if(group>=0 && pattern.substring(group).matches("[(][?]<[a-zA-Z]+>[.][*][)]")) {
                        String prefix=pattern.substring(0,group);
                        String token="$"+"{"+pattern.substring(group+3,pattern.indexOf('>',group))+"}";
                        if(!prefix.matches("/[A-Za-z0-9_/-]*") || !downstream.startsWith(prefix)
                                || !replacement.contains(token)) { unknown=true; break; }
                        downstream=replacement.replace(token,downstream.substring(group));
                    } else if(pattern.matches("/[A-Za-z0-9_/-]*") && downstream.startsWith(pattern)) {
                        downstream=replacement+downstream.substring(pattern.length());
                    } else unknown=true;
                } else if(!filter.startsWith("CircuitBreaker=")) unknown=true;
            }
            if(!incoming.startsWith("/") || incoming.contains(",") || incoming.contains("*") || incoming.contains("{")) unknown=true;
            String evidence=id+" · "+incoming+" → "+downstream+" · "+String.join(", ",filters);
            calls.add(new Pending("Gateway",evidence,new Call(service,
                    new Route(host,unknown?"ANY":http,downstream),source)));
        }
    }

    public record Invocation(String service,String caller,String callee,String source) {}
    private final List<Invocation> invocations=new ArrayList<>();

    private void traceCalls(String service,List<Unit> units) {
        var types=new HashMap<String,List<Unit>>();
        for(Unit unit:units) types.computeIfAbsent(unit.declaration.getNameAsString(),k->new ArrayList<>()).add(unit);
        for(Unit unit:units) {
            var cls=unit.declaration;
            String owner=cls.getFullyQualifiedName().orElse("");
            for(var method:cls.getMethods()) {
                if(cls.getMethodsByName(method.getNameAsString()).size()!=1) continue;
                for(var call:method.findAll(MethodCallExpr.class)) {
                    if(call.findAncestor(ClassOrInterfaceDeclaration.class).orElse(null)!=cls) continue;
                    var target=cls;
                    String receiver=call.getScope().map(Object::toString).orElse("this");
                    if(!receiver.equals("this")) {
                        String field=receiver.replaceFirst("^this[.]","");
                        if(!receiver.startsWith("this.") && (method.getParameterByName(field).isPresent()
                                || method.findAll(com.github.javaparser.ast.body.VariableDeclarator.class).stream()
                                .anyMatch(v->v.getNameAsString().equals(field)))) continue;
                        var declaration=cls.getFieldByName(field);
                        if(declaration.isEmpty()) continue;
                        var variable=declaration.get().getVariables().stream().filter(v->v.getNameAsString().equals(field)).findFirst();
                        if(variable.isEmpty() || !variable.get().getType().isClassOrInterfaceType()) continue;
                        var type=variable.get().getType().asClassOrInterfaceType();
                        var matches=types.getOrDefault(type.getNameAsString(),List.of());
                        if(matches.size()!=1) continue;
                        target=matches.get(0).declaration;
                        var cu=cls.findCompilationUnit().orElseThrow();
                        String expected=type.getNameWithScope();
                        if(!expected.contains(".")) expected=cu.getImports().stream()
                                .filter(i->!i.isAsterisk() && i.getName().getIdentifier().equals(type.getNameAsString()))
                                .map(i->i.getNameAsString()).findFirst()
                                .orElse(cu.getPackageDeclaration().map(p->p.getNameAsString()+".").orElse("")+expected);
                        if(!target.getFullyQualifiedName().orElse("").equals(expected)) continue;
                    }
                    var candidates=target.getMethodsByName(call.getNameAsString());
                    if(candidates.size()!=1 || candidates.get(0).getParameters().size()!=call.getArguments().size()) continue;
                    invocations.add(new Invocation(service,owner+"."+method.getNameAsString(),
                            target.getFullyQualifiedName().orElse("")+"."+call.getNameAsString(),at(unit.file,call)));
                }
            }
        }
    }

    private static String configured(String value,Map<String,String> config) {
        if(value.startsWith("$"+"{") && value.endsWith("}")) {
            String[] parts=value.substring(2,value.length()-1).split(":",2);
            return config.getOrDefault(parts[0],parts.length==2?parts[1]:"?");
        }
        return value;
    }

    private static String stringValue(Expression e,Map<String,String> values) {
        if(e.isBinaryExpr() && e.asBinaryExpr().getOperator()==BinaryExpr.Operator.PLUS) {
            String left=stringValue(e.asBinaryExpr().getLeft(),values);
            String right=stringValue(e.asBinaryExpr().getRight(),values);
            if(left.equals("?") || right.equals("?")) return left.contains("?") && !left.equals("?")?left:"?";
            return left+right;
        }
        if(e.isNameExpr() || e.isFieldAccessExpr()) return values.getOrDefault(e.toString().replaceFirst("^this[.]",""),"?");
        return literal(e);
    }

    private static String clientBase(Expression expression,Map<String,String> values) {
        for(var step:expression.findAll(MethodCallExpr.class)) {
            if(step.getNameAsString().matches("baseUrl|create") && step.getArguments().size()==1)
                return stringValue(step.getArgument(0),values);
        }
        return "?";
    }

    private static Map<String,String> strings(ClassOrInterfaceDeclaration cls,Map<String,String> config) {
        var values=new HashMap<String,String>();
        for(var field:cls.getFields()) for(var v:field.getVariables()) {
            String value=field.getAnnotationByName("Value").map(a->configured(attribute(a,"value"),config))
                    .orElseGet(()->v.getInitializer().map(e->stringValue(e,values)).orElse("?"));
            values.put(v.getNameAsString(),value);
        }
        return values;
    }

    private static Map<String,String> beans(List<Unit> units,Map<String,String> config) {
        var bases=new HashMap<String,String>();
        for(var unit:units) for(var method:unit.declaration.getMethods()) {
            if(!method.isAnnotationPresent("Bean") || !method.getTypeAsString().equals("WebClient")) continue;
            var values=strings(unit.declaration,config);
            for(var param:method.getParameters()) param.getAnnotationByName("Value").ifPresent(a->
                    values.put(param.getNameAsString(),configured(attribute(a,"value"),config)));
            var returns=method.findAll(com.github.javaparser.ast.stmt.ReturnStmt.class);
            String base=returns.size()==1?returns.get(0).getExpression().map(e->clientBase(e,values)).orElse("?"):"?";
            bases.merge(method.getNameAsString(),base,(a,b)->"?");
        }
        return bases;
    }

    private void webClient(String service,Unit unit,com.github.javaparser.ast.body.MethodDeclaration method,
                           String symbol,MethodCallExpr expr,Map<String,String> config,Map<String,String> beans) {
        if(expr.getScope().isEmpty() || !expr.getScope().get().isMethodCallExpr()) return;
        var request=expr.getScope().get().asMethodCallExpr();
        if(!request.getNameAsString().matches("get|put|post|delete|patch") || request.getScope().isEmpty()) return;
        var receiver=request.getScope().get();
        var cls=unit.declaration;
        var values=strings(cls,config);
        var clients=new HashMap<String,String>();
        for(var field:cls.getFields()) for(var v:field.getVariables()) {
            if(!v.getTypeAsString().matches("WebClient([.]Builder)?")) continue;
            String key=field.getAnnotationByName("Qualifier").map(a->attribute(a,"value")).orElse("");
            String base=key.isEmpty()?(beans.size()==1?beans.values().iterator().next():"?"):beans.getOrDefault(key,"?");
            if(v.getInitializer().isPresent()) base=clientBase(v.getInitializer().get(),values);
            clients.put(v.getNameAsString(),base);
        }
        for(var constructor:cls.getConstructors()) for(var assignment:constructor.findAll(AssignExpr.class)) {
            String target=assignment.getTarget().toString().replaceFirst("^this[.]","");
            if(clients.containsKey(target) && assignment.getValue().isMethodCallExpr())
                clients.put(target,clientBase(assignment.getValue(),values));
        }
        for(var p:method.getParameters()) {
            values.remove(p.getNameAsString());
            if(p.getTypeAsString().equals("WebClient")) clients.put(p.getNameAsString(),beans.size()==1?beans.values().iterator().next():"?");
        }
        for(var v:method.findAll(com.github.javaparser.ast.body.VariableDeclarator.class)) {
            if(v.getBegin().orElseThrow().isAfter(expr.getBegin().orElseThrow())) continue;
            if(v.getTypeAsString().equals("WebClient")) clients.put(v.getNameAsString(),
                    v.getInitializer().map(e->clientBase(e,values)).orElse("?"));
            values.put(v.getNameAsString(),v.getInitializer().map(e->stringValue(e,values)).orElse("?"));
        }
        for(var assignment:method.findAll(AssignExpr.class)) values.remove(assignment.getTarget().toString().replaceFirst("^this[.]",""));
        String field=receiver.toString().replaceFirst("^this[.]","").split("[.]")[0];
        if(!clients.containsKey(field) && !field.matches("webClient|webClientBuilder|WebClient")) return;
        String url=stringValue(expr.getArgument(0),values);
        String base=receiver.isMethodCallExpr()?clientBase(receiver,values):clients.getOrDefault(field,"?");
        if(url.startsWith("/") && !url.startsWith("//") && !base.equals("?")) url=base.replaceFirst("/$","")+url;
        boolean mutable=cls.findAll(AssignExpr.class).stream().anyMatch(a->expr.getArgument(0).toString()
                .contains(a.getTarget().toString().replaceFirst("^this[.]","")));
        String note=mutable?" · source default, overridable":" · static configuration";
        if(url.contains("?") && !url.equals("?")) note+=" · query excluded";
        String host="?", suffix="";
        var match=java.util.regex.Pattern.compile("^(?:https?|lb)://([A-Za-z0-9_.-]+)(?::[0-9]+)?(/[^?#]*)?(?:[?#].*)?$").matcher(url);
        if(match.matches()) {
            host=match.group(1);
            suffix=path(Objects.toString(match.group(2),""));
        }
        calls.add(new Pending("WebClient",symbol+note,new Call(service,new Route(host,
                request.getNameAsString().toUpperCase(Locale.ROOT),suffix),at(unit.file,expr))));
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

    private void inspect(String service,Unit unit,Map<String,String> config,Map<String,String> beans) {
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
                } else if(operation.equals("uri")) {
                    webClient(service,unit,method,symbol,expr,config,beans);
                    continue;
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
