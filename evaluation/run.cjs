// Run from the project root after packaging the trusted ImpactGraph backend.
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const root=process.cwd(),manifest=require('./manifest.json');
const dir=fs.mkdtempSync(p.join(root,'.git','ivc-run-'));
console.log('Run directory',p.basename(dir));
const read=f=>fs.readFileSync(p.join(dir,f),'utf8');
const write=(f,data)=>fs.writeFileSync(p.join(dir,f),data);
const execute=(bin,args)=>execFileSync(bin,args,{cwd:dir,timeout:300000,stdio:'inherit',
 env:{...process.env,TEMP:dir,TMP:dir,JAVA_TOOL_OPTIONS:'-XX:-UsePerfData -Djava.io.tmpdir="'+dir+'"'}});
const hashes=require('./fixture.cjs')(dir);
assert.deepEqual(hashes,manifest.revisions,'source revisions differ from frozen manifest');
const jar=p.resolve(process.argv[2]||'backend/target/backend-0.0.1-SNAPSHOT.jar');
if(!jar.startsWith(root+p.sep))throw Error('Use the local ImpactGraph package');
const home=process.env.JAVA_HOME;
const exe=name=>home?p.join(home,'bin',name+(process.platform==='win32'?'.exe':'')):name;
execute(exe('jar'),['xf',jar,'BOOT-INF/classes','BOOT-INF/lib']);
const cp=['probe','BOOT-INF/classes','BOOT-INF/lib/*'].join(p.delimiter);
const cls='com.impactgraph.backend.changes.Probe';
const javac=(out,files)=>execute(exe('javac'),['-proc:none','-encoding','UTF-8','-cp',cp,'-d',out,...files]);
const java=(path,name,args)=>execute(exe('java'),['-Xmx768m','-cp',path,cls+name,...args]);
javac('probe',[p.join(__dirname,'Probe.java')]);
const argsFor=(repo,pairs,ids)=>[repo,...Object.entries(pairs).flatMap(([k,[a,b]])=>[k,ids[a],ids[b]])];
const first=argsFor('specimen',manifest.pairs,hashes);
java(cp,'',first);
const names=Object.keys(manifest.pairs).concat(Object.values(hashes),'negative');
const load=key=>JSON.parse(read(key+'.json'));
const initial=Object.fromEntries(names.map(k=>[k,load(k)]));
java(cp,'',first);
for(const k of names)assert.deepEqual(load(k),initial[k],'fresh process drift '+k);

// Timing hooks on disposable copies. All scored data came from the unmodified jar.
function instrument(file,changes){
 let src=fs.readFileSync(p.join(root,'backend/src/main/java/com/impactgraph/backend/changes',file),'utf8').replaceAll('\r\n','\n');
 for(const [anchor,value] of changes){
  assert.equal(src.split(anchor).length,2,anchor);
  src=src.replace(anchor,value);
 }
 write(file,src);
}
instrument('RevisionGraph.java',[
 ['result.parse(dir,store.extract(hash,dir));','long x=System.nanoTime();var mat=store.extract(hash,dir);Probe.extraction+=System.nanoTime()-x;result.parse(dir,mat);'],
 ['var result=parser.parse(path);','long tick=System.nanoTime();var result=parser.parse(path);Probe.parsing+=System.nanoTime()-tick;'],
 ['testIndex.scan(this,entry','long tick=System.nanoTime();testIndex.scan(this,entry'],
 ['owners.getOrDefault(mod,""));\n        }\n        coverage=', 'owners.getOrDefault(mod,""));Probe.discovery+=System.nanoTime()-tick;\n        }\n        coverage=']
]);
instrument('ChangeAnalysis.java',[
 ['private void propagate(RevisionGraph graph,String id,Change change) {',
 'private void propagate(RevisionGraph g,String n,Change c){long tick=System.nanoTime();try{timed(g,n,c);}finally{Probe.propagation+=System.nanoTime()-tick;}} private void timed(RevisionGraph graph,String id,Change change){']
]);
javac('timed',['RevisionGraph.java','ChangeAnalysis.java']);
java('timed'+p.delimiter+cp,'$Timings',['specimen',hashes.base,hashes.mixed]);
assert.deepEqual(load('mixed'),load('timed-result'));
write('hardware.json',JSON.stringify({model:os.cpus()[0].model,ram:os.totalmem(),arch:os.arch(),node:process.version}));
if(process.argv[3]){
 const real=fs.realpathSync(process.argv[3]);
 if(!real.startsWith(root+p.sep))throw Error('Public mirror must be under the checkout');
 java(cp,'',[real,'petclinic','1d76b00d683e86b62867a6bf59530f8ab301244f','e8b747ab522721076cacb5cf688eb8a54ba8c5c9']);
}
require('./score.cjs').save(dir);
