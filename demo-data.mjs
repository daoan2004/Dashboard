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
  entries:ENTRIES.map(e=>({funnel:e.funnel.id,prod:e.prod,stream:e.stream,owner:e.owner,
    account:e.acc?.name||null, daily:Object.fromEntries(FIELDS.map(k=>[k,Array.from(e.a[k])]))})),
  accounts: ACCOUNTS.map(a=>({name:a.name,owner:a.owner,stream:a.stream,pay:a.pay,status:a.status,threshold:a.thr||0,
    spend:Array.from(ACCD[a.name].sp),balance:Array.from(ACCD[a.name].bal),debt:Array.from(ACCD[a.name].debt)}))
})`, sandbox));
