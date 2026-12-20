package com.impactgraph.backend.changes;

import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static java.util.concurrent.TimeUnit.SECONDS;

/** Local Git plumbing only. No shell, filters, checkout, revision expressions or build tools. */
public final class RevisionStore {
    public record Branch(String name,String hash) {}
    public record Commit(String hash,String author,String timestamp,String message) {}
    public record History(List<Branch> branches,List<Commit> commits,boolean shallow,boolean more) {}
    public record FileChange(String status,String before,String after) {}
    public record Material(int files,long bytes,List<String> skipped) {}
    private final Path root;
    public RevisionStore(Path folder) throws IOException {
        root=folder.toRealPath();
        if(!Files.isDirectory(root.resolve(".git"),LinkOption.NOFOLLOW_LINKS))
            throw new IOException("Select a repository with a local .git directory.");
    }

    /** Only managed imports or explicitly configured local source roots. */
    public static RevisionStore authorized(Path folder,String localRoots) throws IOException {
        Path normalized=folder.toAbsolutePath().normalize();
        var roots=new ArrayList<Path>();
        roots.add(Path.of("data","github-repositories"));
        for(String value:localRoots.split(java.util.regex.Pattern.quote(File.pathSeparator))) {
            if(!value.isBlank()) roots.add(Path.of(value.trim()));
        }
        for(Path entry:roots) {
            Path root=entry.toAbsolutePath().normalize();
            if(!normalized.startsWith(root) || !Files.isDirectory(root)) continue;
            Path real=normalized.toRealPath();
            if(real.startsWith(root.toRealPath())) return new RevisionStore(real);
        }
        throw new IOException("Git history requires a managed import or an approved local source root.");
    }

    private byte[] run(String input,int limit,String... args) throws IOException {
        var command=new ArrayList<>(List.of("git","--no-pager","--no-replace-objects",
                "-c","core.fsmonitor=false","-c","log.showSignature=false"));
        command.addAll(List.of(args));
        var builder=new ProcessBuilder(command).directory(root.toFile()).redirectError(ProcessBuilder.Redirect.DISCARD);
        builder.environment().putAll(Map.of("GIT_NO_LAZY_FETCH","1","GIT_TERMINAL_PROMPT","0","GIT_OPTIONAL_LOCKS","0"));
        var process=builder.start();
        try(var workers=Executors.newVirtualThreadPerTaskExecutor()) {
            var read=workers.submit(()->{
                try(var stream=process.getInputStream()) {
                    byte[] bytes=stream.readNBytes(limit+1);
                    if(bytes.length>limit) throw new IOException("Git result exceeded analysis bounds.");
                    return bytes;
                }
            });
            var write=workers.submit(()->{
                try(var out=process.getOutputStream()){out.write(input.getBytes(UTF_8));}
                return true;
            });
            try {
                if(!process.waitFor(40,SECONDS)) throw new IOException("Git timed out. Try a smaller repository.");
                byte[] bytes=read.get(3,SECONDS);
                write.get(3,SECONDS);
                if(process.exitValue()!=0) throw new IOException("Git history unavailable. Check local history and repository access.");
                return bytes;
            } catch(InterruptedException ex) {
                Thread.currentThread().interrupt();
                throw new IOException("Git interrupted.");
            } catch(ExecutionException | TimeoutException ex) {
                throw new IOException("Cannot read Git objects within the size or time limit.");
            } finally { if(process.isAlive()) process.destroyForcibly(); }
        }
    }
    private String git(String... args) throws IOException {
        return new String(run("",8*1024*1024,args),UTF_8);
    }
    public String verify(String id) throws IOException {
        if(id==null || !id.matches("[a-f0-9]{40}([a-f0-9]{24})?") || !git("cat-file","-t",id).trim().equals("commit"))
            throw new IOException("Select a full commit hash available locally.");
        return id;
    }

    public History history(String tip,int offset) throws IOException {
        if(offset<0 || offset>10000) throw new IOException("History page outside the supported range.");
        var branches=new ArrayList<Branch>();
        for(String row:git("for-each-ref","--format=%(refname) %(objectname)","refs/heads","refs/remotes").lines().toList()) {
            String[] parts=row.split(" ",2);
            if(!parts[0].endsWith("/HEAD")) branches.add(new Branch(parts[0].substring(5),parts[1]));
        }
        String start=tip==null?git("rev-parse","--verify","HEAD").trim():verify(tip);
        var commits=new ArrayList<Commit>();
        String log=git("log","--no-notes","--no-show-signature","--format=%H%x00%an%x00%aI%x00%s","--skip="+offset,"-51",start,"--");
        for(String line:log.lines().toList()) {
            String[] parts=line.split("\0",-1);
            if(parts.length==4) commits.add(new Commit(parts[0],parts[1],parts[2],parts[3]));
        }
        return new History(branches,commits.stream().limit(50).toList(),
                git("rev-parse","--is-shallow-repository").trim().equals("true"),commits.size()>50);
    }

    public List<FileChange> diff(String base,String target) throws IOException {
        String[] rows=git("diff-tree","-r","-z","--no-commit-id","--no-ext-diff","--no-textconv",
                "--name-status","-M50%","-l500",verify(base),verify(target),"--").split("\0");
        var files=new ArrayList<FileChange>();
        for(int i=0;i<rows.length && !rows[i].isEmpty();) {
            String status=rows[i++],file=rows[i++];
            files.add(new FileChange(status,status.equals("A")?"":file,
                    status.equals("D")?"":status.startsWith("R")?rows[i++]:file));
        }
        return files;
    }

    public Material extract(String hash,Path destination) throws IOException {
        var files=new LinkedHashMap<String,String>();
        var skipped=new ArrayList<String>();
        long total=0;
        for(String item:git("ls-tree","-rzl",verify(hash)).split("\0")) {
            if(item.isEmpty()) continue;
            int tab=item.indexOf('\t');
            String path=item.substring(tab+1);
            if(!path.matches("(.*/)?([^/]+[.]java|application[.](ya?ml|properties)|bootstrap[.](ya?ml|properties)|pom[.]xml|build[.]gradle([.]kts)?)")) continue;
            String[] meta=item.substring(0,tab).split(" +");
            if(!meta[0].startsWith("100") || path.contains("\\") || path.contains(":") ||
                    path.startsWith("/") || path.contains("\uFFFD") ||
                    Arrays.stream(path.split("/")).anyMatch(p->p.startsWith(".") || p.endsWith(" ") || p.endsWith("."))) {
                skipped.add(path); continue;
            }
            long size=Long.parseLong(meta[3]);
            if(size>1024*1024) { skipped.add(path); continue; }
            total+=size;
            if(total>32L*1024*1024 || files.size()>=6000) throw new IOException("Revision exceeds 6000 source files or 32 MiB.");
            files.put(path,meta[2]);
        }
        if(files.isEmpty()) return new Material(0,0,skipped);
        var data=new ByteArrayInputStream(run(String.join("\n",files.values())+"\n",34*1024*1024,"cat-file","--batch"));
        for(var entry:files.entrySet()) {
            var header=new StringBuilder();
            int c;
            while((c=data.read())!=-1 && c!='\n') header.append((char)c);
            if(!header.toString().startsWith(entry.getValue()+" blob ")) throw new IOException("Missing source blob.");
            int size=Integer.parseInt(header.toString().split(" ")[2]);
            Path file=destination.resolve(entry.getKey()).normalize();
            if(!file.startsWith(destination)) throw new IOException("Invalid source path.");
            Files.createDirectories(file.getParent());
            byte[] content=data.readNBytes(size);
            if(content.length!=size || data.read()!='\n') throw new IOException("Incomplete source blob.");
            Files.write(file,content,StandardOpenOption.CREATE_NEW);
        }
        return new Material(files.size(),total,skipped);
    }
}
