import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReport, normalize } from '../analytics.mjs';
import { createServer } from '../server.mjs';
import {memoryAuth,bootstrap,headersFor} from '../test-support/auth.mjs';

test('product and stream filters reconcile exactly to company totals', () => {
  const report=buildReport();
  const sum=report.products.reduce((s,p)=>s+p.real,0);
  assert.ok(Math.abs(sum-report.total.real)<0.01);
  for(const product of ['A','B','C']) {
    const part=buildReport({product,stream:'Ads'});
    assert.ok(part.funnels.every(f=>f.product==='Sản phẩm '+product&&f.stream==='Ads'));
    assert.ok(Math.abs(part.total.real-part.funnels.reduce((s,f)=>s+f.real,0))<.01);
  }
});
test('mixed result types have no combined CPR; CAC is ratio of sums',()=>{
  const r=buildReport();
  assert.ok(Object.keys(r.total.resultsByType).length>1);
  assert.equal(r.total.cpr,null);
  assert.equal(r.total.cac,r.total.real/r.total.clo);
});
test('role scopes apply to analytics',()=>{
  const r=buildReport({role:'mb',stream:'Social'});
  assert.equal(r.scope.stream,'Ads');
  assert.ok(r.accounts.every(a=>a.owner==='Hùng'));
  const bod=buildReport({role:'bod'});
  assert.deepEqual(bod.funnels,[]);assert.deepEqual(bod.accounts,[]);
  assert.ok(!JSON.stringify(bod).includes('F01'));
});
test('dates reject invalid input and never compare an incomplete previous period',()=>{
  assert.throws(()=>normalize({start:'2026-11-31'}));
  assert.throws(()=>normalize({start:'2026-11-20',end:'2026-11-01'}));
  assert.throws(()=>normalize({start:'2026-07-01'}));
  assert.equal(buildReport({start:'2026-08-01',end:'2026-08-20'}).previous,null);
  assert.equal(buildReport().scope.comparison.start,'2026-10-02');
});
test('reconciled metrics exclude unreported months and signals include evidence',()=>{
  const november=buildReport();
  assert.equal(november.total.revRec,0);assert.equal(november.total.roasRec,null);
  const old=buildReport({start:'2026-10-01',end:'2026-10-31'});
  assert.ok(old.total.revRec>0);
  assert.ok(november.insights.some(i=>i.id.startsWith('test-')));
  assert.ok(november.insights.every(i=>i.evidence&&i.action));
});
test('HTTP serves dashboard, filters reports, and has no chat endpoint',async()=>{
  let base;const server=createServer({auth:memoryAuth(()=>base)});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  base='http://127.0.0.1:'+server.address().port;
  try {
    assert.equal((await fetch(base,{redirect:'manual'})).status,303);
    assert.equal((await fetch(base+'/api/report')).status,401);
    const admin=await bootstrap(base),headers=headersFor(admin,base);
    const html=await (await fetch(base,{headers})).text();
    assert.ok(html.includes('view-finance'));assert.ok(!html.includes('view-assistant'));
    const meta=await (await fetch(base+'/api/meta',{headers})).json();assert.ok(!('aiMode' in meta));
    const forcedRole=await(await fetch(base+'/api/report?role=unknown',{headers})).json();assert.equal(forcedRole.scope.role,'admin');
    const report=await (await fetch(base+'/api/report?product=A',{headers})).json();assert.equal(report.products.length,1);
    assert.equal((await fetch(base+'/api/chat',{method:'POST',body:'{}'})).status,404);
    assert.equal((await fetch(base+'/demo',{headers})).status,200);
  } finally {await new Promise(resolve=>server.close(resolve));}
});
