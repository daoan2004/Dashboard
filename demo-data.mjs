import fs from 'node:fs';
import vm from 'node:vm';

// Reuse the original demo's deterministic dataset without executing its UI.
const html = fs.readFileSync(new URL('./Dasella-Dashboard-MKT-demo (2).html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const boundary = script.indexOf("document.getElementById('scrim').onclick");
if (boundary < 0) throw new Error('Không tìm thấy ranh giới dữ liệu demo');
const sandbox = { localStorage: { getItem: () => null }, document: { addEventListener() {} } };
vm.createContext(sandbox);
vm.runInContext(script.slice(0, boundary), sandbox, { timeout: 5000 });
export const data = JSON.parse(vm.runInContext(`JSON.stringify({
  products: PRODUCTS, types: TYPES, end: TI, base: BASE, recEnd: REC_END,
  funnels: FUNNELS.map(f=>({id:f.id,name:f.name,type:f.type,stream:f.stream,prod:f.prod,
    test:f.testI,end:f.endI,status:f.status,criteria:f.crit,owner:CAMPS.find(c=>c.funnel===f)?.owner||'Leader MKT'})),
  campaigns:CAMPS.map(c=>({id:c.id,name:c.name,funnel:c.funnel.id,account:c.acc.name,owner:c.owner,budget:c.budget})),
  adsets:ADSETS.map(s=>({id:s.id,name:s.name,campaign:s.camp.id,placement:s.place,bid:s.bid})),
  ads:ADS.map(a=>({id:a.id,name:a.name,campaign:a.camp.id,adset:a.adset.id,creative:a.creative.id,format:a.creative.format})),
  channels:CHANNELS.map(c=>({...c,platform:c.platform==='Facebook'?'Meta':c.platform,health:Object.fromEntries(Object.entries(CHF[c.id]).map(([k,v])=>[k,Array.from(v)]))})),
  posts:POSTS.map(p=>({id:p.id,day:p.i,channel:p.ch.id,product:p.ch.prod,platform:p.ch.platform==='Facebook'?'Meta':p.ch.platform,
    stream:p.ch.stream,owner:p.owner,title:p.title,format:p.format,status:p.st,creative:p.cr.id,boosted:p.boosted,
    views:p.views,engagement:p.eng,clicks:p.clk})),
  entries:ENTRIES.map(e=>({funnel:e.funnel.id,prod:e.prod,stream:e.stream,owner:e.owner,platform:e.platform,kind:e.kind,
    campaign:e.camp?.id||null,adset:e.adset?.id||null,ad:e.ad?.id||null,channel:e.ch||null,
    account:e.acc?.name||null, daily:Object.fromEntries(FIELDS.map(k=>[k,Array.from(e.a[k])]))})),
  accounts: ACCOUNTS.map(a=>({name:a.name,owner:a.owner,platform:a.platform,stream:a.stream,pay:a.pay,status:a.status,threshold:a.thr||0,
    spend:Array.from(ACCD[a.name].sp),balance:Array.from(ACCD[a.name].bal),debt:Array.from(ACCD[a.name].debt)}))
})`, sandbox));
