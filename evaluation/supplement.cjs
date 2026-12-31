const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.resolve('.git','ivc-run-')))throw Error('Use a fresh evaluation output');
const ids=require('./control.cjs')(root);
assert.deepEqual(ids,{conventional:'522a32b5e78b9916d20a9a9afcd63e1fcf5d05e7',added:'03993e16608aaebfb46442c266a49c4ea3a075c0'});
const cp=['probe','BOOT-INF/classes','BOOT-INF/lib/*'].join(path.delimiter);
require('node:child_process').execFileSync('java',['-Xmx768m','-XX:-UsePerfData','-Djava.io.tmpdir='+root,'-cp',cp,
 'com.impactgraph.backend.changes.Probe','control','addition',ids.conventional,ids.added,'removal',ids.added,ids.conventional],
 {cwd:root,timeout:180000,stdio:'inherit'});
const load=k=>JSON.parse(fs.readFileSync(path.join(root,k+'.json')));
const reference={rest:'buyer::buyer.Legacy -> api:vendor GET /rate',addition:'CLASS_ADDED',removal:'CLASS_REMOVED',dependent:'atlas::atlas.UsesAdditional'};
const result={ids,reference,rest:load(ids.conventional).edges.filter(e=>e.kind==='RestTemplate')};
for(const k of ['addition','removal']){
 const r=load(k);
 result[k]={changes:r.changes,impacts:r.impacts};
}
fs.writeFileSync(path.join(root,'supplement.json'),JSON.stringify(result,null,2)+'\n');
