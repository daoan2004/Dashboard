import fs from 'node:fs/promises';
import { data } from '../demo-data.mjs';

const root = new URL('../', import.meta.url);
const out = new URL('dist/', root);
await fs.mkdir(out, { recursive: true });
for (const name of ['app.js', 'style.css', 'data-client.js', 'select-menu.js','select-menu.css','platform-workspace.js','platform.css','connections.js','connections.css','login.js','login.css','auth-client.js','user-management.js','facebook-workspace.js','facebook.css','facebook-setup.html']) {
  await fs.copyFile(new URL('public/' + name, root), new URL(name, out));
}
const html = (await fs.readFile(new URL('public/index.html', root), 'utf8'))
  .replace('<html lang="vi">', '<html lang="vi" data-mode="static">')
  .replace('href="./demo"', 'href="./demo.html"');
await fs.writeFile(new URL('index.html', out), html);
const connections=(await fs.readFile(new URL('public/connections.html',root),'utf8')).replace('<html lang="vi">','<html lang="vi" data-mode="static">');
await fs.writeFile(new URL('connections.html',out),connections);
const login=(await fs.readFile(new URL('public/login.html',root),'utf8')).replace('<html lang="vi">','<html lang="vi" data-mode="static">');
await fs.writeFile(new URL('login.html',out),login);
await fs.copyFile(new URL('auth/policy.mjs',root),new URL('role-policy.js',out));
await fs.copyFile(new URL('Dasella-Dashboard-MKT-demo (2).html', root), new URL('demo.html', out));
const analytics = (await fs.readFile(new URL('analytics.mjs', root), 'utf8'))
  .replace("from './demo-data.mjs'", "from './demo-data.js'");
await fs.writeFile(new URL('analytics.js', out), analytics);
await fs.writeFile(new URL('demo-data.js', out), 'export const data = ' + JSON.stringify(data) + ';\n');
await fs.writeFile(new URL('.nojekyll', out), '');
console.log('Static POC built in dist/ (no server, API keys or .env files).');
