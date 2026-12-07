import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { buildReport } from '../analytics.mjs';

test('Pages build runs without Node APIs and matches server analytics', async () => {
  execFileSync(process.execPath, ['scripts/build-pages.mjs']);
  const html=await fs.readFile(new URL('../dist/index.html',import.meta.url),'utf8');
  assert.ok(html.includes('data-mode="static"'));
  assert.ok(html.includes('href="./demo.html"'));
  assert.ok(!/(src|href)="\//.test(html));
  const engine=await import('../dist/analytics.js');
  for (const filters of [{}, {product:'B'}, {role:'bod'}, {role:'mb',product:'A'}, {platform:'Meta'}, {platform:'TikTok',role:'bod'}, {start:'2026-10-01',end:'2026-10-31'}]) {
    assert.deepEqual(engine.buildReport(filters),buildReport(filters));
  }
  const files=await fs.readdir(new URL('../dist/',import.meta.url));
  assert.ok(!files.some(f=>f.includes('.env')||f==='server.mjs'));
  assert.ok(!files.some(f=>f.includes('vault')||f.includes('.enc')||f==='providers.mjs'));
  const connectionHTML=await fs.readFile(new URL('../dist/connections.html',import.meta.url),'utf8');
  assert.ok(connectionHTML.includes('data-mode="static"'));
  const loginHTML=await fs.readFile(new URL('../dist/login.html',import.meta.url),'utf8');
  assert.ok(loginHTML.includes('data-mode="static"'));
  assert.ok(files.includes('role-policy.js'));
  assert.ok(!files.some(f=>f==='users.json'||f==='service.mjs'||f==='store.mjs'||f==='.local-data'));
  assert.ok(files.includes('facebook-workspace.js')&&files.includes('facebook-setup.html'));
  assert.ok(!files.includes('facebook.json')&&!files.includes('graph.mjs')&&!files.includes('report.mjs'));
});
