// After-the-fact diagnostic only. Never pool with manifest v1.
// Rebuild the base specimen in a NEW scratch repo, then isolate a receiver rename.
const path=require('node:path'),fs=require('node:fs'),{execFileSync}=require('node:child_process');
module.exports=function control(root){
 const repo=path.join(root,'control');fs.mkdirSync(repo);
 const env={...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:path.join(root,'empty-config'),
 GIT_AUTHOR_NAME:'Evaluation',GIT_COMMITTER_NAME:'Evaluation',GIT_AUTHOR_EMAIL:'fixture@example.invalid',
 GIT_COMMITTER_EMAIL:'fixture@example.invalid',GIT_AUTHOR_DATE:'2001-01-01T12:00:00+0000',
 GIT_COMMITTER_DATE:'2001-01-01T12:00:00+0000'};
 const git=(...args)=>execFileSync('git',['-c','core.autocrlf=false','-c','core.hooksPath=unused',...args],
 {cwd:repo,timeout:20000,env,encoding:'utf8'}).trim();
 git('init','-q','--object-format=sha1','-b','main');
 const base=require('./manifest.json').revisions.base;
 // Only fetch the known, locally generated fixture, with no dependency on any network.
 git('fetch','-q','--no-tags',path.join(root,'specimen'),base);
 git('switch','-q','-c','experiment',base);
 const file=path.join(repo,'buyer/src/main/java/buyer/Clients.java');
 fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace(/\brest\b/g,'restTemplate'));
 function save(msg){git('add','--','.');git('commit','-qm',msg);return git('rev-parse','HEAD')}
 const conventional=save('receiver control');
 const atlas=path.join(repo,'atlas/src/main/java/atlas');
 fs.writeFileSync(path.join(atlas,'Additional.java'),'package atlas; class Additional {} class UsesAdditional { Additional a; }\n');
 const added=save('additional nodes');
 return {conventional,added};
};
