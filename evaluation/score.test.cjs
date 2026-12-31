const test=require('node:test'),assert=require('node:assert/strict');
const {metric,distances,agreement}=require('./score.cjs');
const m=require('./manifest.json');
test('set scoring deduplicates repeated evidence and separates both errors',()=>{
 const r=metric(['a','b','a'],['a','c','a']);
 assert.deepEqual([r.tp,r.fp,r.fn,r.f1],[1,1,1,0.5]);
 assert.deepEqual(r.missing,['b']);assert.deepEqual(r.extra,['c']);
});
test('empty denominators never imply perfect precision',()=>{
 assert.equal(metric([],[]).precision,null);assert.equal(metric([],[]).recall,null);
 assert.equal(metric(['x'],[]).f1,0);assert.equal(metric([],[]).f1,null);
});
test('unranked baseline follows consumer direction through diamond and cycle',()=>{
 const edges=['b a','c a','d b','d c','b d','z q'];
 assert.deepEqual(distances(edges,'a'),{b:1,c:1,d:2});
 assert.deepEqual(distances(edges,'a',true),{b:1,c:1});
});
test('reference ties are ignored and missing items earn no pair credit',()=>{
 const a=agreement([['A','B'],['C'],['D']],['B','C','A']);
 assert.deepEqual([a.correct,a.missing,a.pairs,a.overlap],[1,3,5,1]);
});
test('review reference is internally consistent with authored production paths',()=>{
 const paths=[...Object.values(m.edges).flat(),...m.extraPath];
 for(const [name,expected] of Object.entries(m.impacts))assert.deepEqual(distances(paths,name),expected);
 assert.equal(new Set(Object.values(m.revisions)).size,4);
});
test('test gold and unscored sets do not overlap',()=>{
 const t=m.tests,x=[...t.direct,...t.indirect,...t.controls,...t.unscored];
 assert.equal(x.length,new Set(x).size);
 assert.ok(x.every(n=>t.present.includes(n)&&!t.excluded.includes(n)));
});
