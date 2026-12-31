// Windows only, disposable local PostgreSQL. No external database argument.
const fs=require('node:fs'),p=require('node:path'),cp=require('node:child_process');
const assert=require('node:assert/strict'),net=require('node:net'),crypto=require('node:crypto');
if(process.platform!=='win32')throw Error('Windows PostgreSQL validation');
const root=process.cwd(),run=fs.realpathSync(process.argv[2]);
assert.ok(run.startsWith(p.resolve('.git','ivc-run-')));
const repo=p.join(run,'specimen'),jar=fs.realpathSync(process.argv[3]||'backend/target/backend-0.0.1-SNAPSHOT.jar');
assert.ok(jar.startsWith(root+p.sep));
const dir=fs.mkdtempSync(p.join(run,'pg-'));
const bin=process.env.IVC_PGBIN||'C:/Program Files/PostgreSQL/17/bin';
const secret=crypto.randomBytes(32).toString('hex');
const local={...process.env,TEMP:dir,TMP:dir,JAVA_TOOL_OPTIONS:'-XX:-UsePerfData -Djava.io.tmpdir="'+dir+'"'};
const options={cwd:dir,windowsHide:true,timeout:90000,encoding:'utf8',env:local};
let port,app,up=false;
function pg(tool,args,input){
 const x=cp.spawnSync(p.join(bin,tool+'.exe'),args,{...options,input,stdio:tool==='pg_ctl'?'ignore':'pipe',env:{...local,PGPASSWORD:secret}});
 if(x.status!==0)throw Error(tool+' failed on isolated cluster');
 return (x.stdout||'').trim();
}
const sql=q=>pg('psql',['-XAt','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p',String(port),'-U','testuser','-d','postgres'],q);
function check(){assert.equal(fs.realpathSync(sql('show data_directory;')),fs.realpathSync(p.join(dir,'cluster')))}
async function start(){
 pg('pg_ctl',['-D','cluster','-l','private.log','-o','-h 127.0.0.1 -p '+port,'-w','start']);
 up=true;check();
 app=cp.spawn(p.join(process.env.JAVA_HOME,'bin','java.exe'),['-jar',jar,'--server.address=127.0.0.1','--server.port=0','--spring.jpa.hibernate.ddl-auto=update'],
 {cwd:dir,windowsHide:true,env:{...local,SPRING_DATASOURCE_URL:'jdbc:postgresql://127.0.0.1:'+port+'/postgres',
 SPRING_DATASOURCE_USERNAME:'testuser',SPRING_DATASOURCE_PASSWORD:secret,IMPACTGRAPH_HISTORY_ROOTS:repo}});
 let log='';app.stdout.on('data',d=>log=(log+d).slice(-12000));app.stderr.resume();
 for(let i=0;i<240&&app.exitCode===null;i++){
  await new Promise(r=>setTimeout(r,500));
  const ready=log.match(/Tomcat started on port (\d+)/);
  if(ready)return 'http://127.0.0.1:'+ready[1]+'/api/projects';
 }
 throw Error('isolated startup failed');
}
function stop(){
 if(app&&app.exitCode===null)app.kill();
 if(up){pg('pg_ctl',['-D','cluster','-m','fast','-w','stop']);up=false}
}
async function main(){
 const sock=net.createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));
 port=sock.address().port;await new Promise(r=>sock.close(r));
 const pipe='\\\\.\\pipe\\ivc-'+crypto.randomUUID(),writer=net.createServer(c=>c.end(secret+'\n'));
 await new Promise(r=>writer.listen(pipe,r));
 try{await new Promise((resolve,reject)=>cp.execFile(p.join(bin,'initdb.exe'),
 ['-D','cluster','-U','testuser','--auth=scram-sha-256','--pwfile='+pipe,'--encoding=UTF8','--locale=C'],
 options,err=>err?reject(Error('isolated initialization failed')):resolve()))}finally{writer.close()}
 let url=await start();
 async function api(path,body){
  const r=await fetch(url+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},
   signal:AbortSignal.timeout(200000),body:body&&JSON.stringify(body)});
  assert.equal(r.status,path===''?201:200);return r.json();
 }
 const create=async label=>(await api('',{projectName:label,projectPath:repo,language:'Java'})).id;
 const one=await create('Controlled'),two=await create('Legacy adapter');
 assert.ok(Number.isInteger(one)&&Number.isInteger(two)&&one!==two);
 const m=require('./manifest.json'),pairs=Object.values(m.pairs).map(([x,y])=>({base:m.revisions[x],target:m.revisions[y]}));
 const compare=(id,pair)=>api('/'+id+'/changes/compare',pair);
 const tests=(id,pair)=>api('/'+id+'/changes/tests?'+new URLSearchParams(pair));
 const digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
 const observations=[],elapsed=[];
 for(const pair of pairs){
  const start=performance.now(),result=await compare(one,pair);
  elapsed.push(performance.now()-start);
  observations.push([digest(result.risk),digest(await tests(one,pair))]);
  const raw=structuredClone(result);delete raw.risk;delete raw.evidenceVersion;
  for(const item of raw.impacts)for(const e of item.evidence)delete e.reason;
  check();
  assert.ok([pair.base,pair.target].every(x=>/^[a-f0-9]{40}$/.test(x)));
  const value=Buffer.from(JSON.stringify(raw)).toString('base64');
  sql("INSERT INTO impactgraph_comparisons(project_id,base_hash,target_hash,analyzer_version,report) VALUES ("+
   two+",'"+pair.base+"','"+pair.target+"',3,convert_from(decode('"+value+"','base64'),'UTF8'));");
 }
 const snapshot=()=>sql("select count(*),md5(string_agg(report,'' order by project_id,base_hash,target_hash)) from impactgraph_comparisons;");
 const before=snapshot();assert.match(before,/^10[|]/);
 const saved=[];
 for(let i=0;i<23;i++){
  const t=performance.now(),result=await compare(one,pairs[1]);saved.push(performance.now()-t);
  assert.equal(digest(result.risk),observations[1][0]);
 }
 stop();url=await start();
 for(const id of [one,two])for(const [i,pair] of pairs.entries()){
  assert.deepEqual([digest((await compare(id,pair)).risk),digest(await tests(id,pair))],observations[i]);
 }
 const after=snapshot();assert.equal(after,before);
 fs.writeFileSync(p.join(run,'postgres.json'),JSON.stringify({before,after,elapsed,saved,observations},null,2)+'\n');
 console.log('PASS five typed and five legacy-format round trips',after);
}
main().finally(stop).catch(err=>{console.error(String(err.message).replaceAll(secret,'[redacted]').slice(0,220));process.exitCode=1});
