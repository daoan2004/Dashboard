import test from 'node:test';
import assert from 'node:assert/strict';
import {buildReport,normalize} from '../analytics.mjs';

for(const platform of ['Meta','TikTok']) {
  test(`${platform}: drilldown sums reconcile and ratios use platform cost`,()=>{
    const r=buildReport({platform}),d=r.platformDetail;
    assert.ok(d.campaigns.length>0);assert.ok(d.ads.length>0);
    const sum=rows=>rows.reduce((n,r)=>n+r.real,0);
    assert.ok(Math.abs(sum(d.campaigns)-d.paidTotal.real)<.01);
    assert.ok(Math.abs(sum(d.adsets)-d.paidTotal.real)<.01);
    assert.ok(Math.abs(sum(d.ads)-d.paidTotal.real)<.01);
    assert.ok(d.ads.every(a=>d.adsets.some(s=>s.id===a.adset&&s.campaign===a.campaign)));
    assert.ok(Math.abs(d.paidTotal.cpc-d.paidTotal.spend/d.paidTotal.clk)<.001);
    assert.ok(d.accountRows.every(a=>a.name.startsWith(platform==='Meta'?'META':'TIKTOK')));
    const bod=buildReport({platform,role:'bod'}).platformDetail;
    assert.deepEqual(bod.campaigns,[]);assert.deepEqual(bod.adsets,[]);assert.deepEqual(bod.ads,[]);
    assert.deepEqual(bod.posts,[]);assert.deepEqual(bod.accountRows,[]);
  });
  test(`${platform}: product and stream filters scope every detail table`,()=>{
    const r=buildReport({platform,product:'B',stream:'Social'}),d=r.platformDetail;
    assert.ok(d.campaigns.every(c=>c.product==='Sản phẩm B'&&c.stream==='Social'));
    assert.ok(d.channels.every(c=>c.product==='Sản phẩm B'&&c.stream==='Social'));
    assert.ok(d.posts.every(c=>c.product==='Sản phẩm B'&&c.stream==='Social'));
    assert.ok(d.accountRows.every(c=>c.stream==='Social'));
  });
}
test('personnel scopes prevent campaign leakage across platforms',()=>{
  const mb=buildReport({platform:'Meta',role:'mb'}).platformDetail;
  assert.ok(mb.campaigns.every(c=>c.owner==='Hùng'));
  const tiktok=buildReport({platform:'TikTok',role:'mb'}).platformDetail;
  assert.deepEqual(tiktok.campaigns,[]);assert.deepEqual(tiktok.channels,[]);assert.deepEqual(tiktok.posts,[]);
  assert.throws(()=>normalize({platform:'unknown'}));
});
