import http from 'node:http';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildReport, metadata } from './analytics.mjs';
import { createConnectionRouter } from './connectors/router.mjs';

const root = new URL('./', import.meta.url);
const send = (res, status, value) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
};
export function createServer(options = {}) {
  const connections=createConnectionRouter(options.connections);
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if(await connections(req,res,url))return;
      if (req.method === 'GET' && url.pathname === '/api/meta') return send(res, 200, metadata());
      if (req.method === 'GET' && url.pathname === '/api/report') {
        return send(res, 200, buildReport(Object.fromEntries(url.searchParams)));
      }
      const files = { '/': ['public/index.html', 'text/html'], '/app.js': ['public/app.js', 'text/javascript'],
        '/data-client.js': ['public/data-client.js', 'text/javascript'],
        '/select-menu.js': ['public/select-menu.js', 'text/javascript'],
        '/platform-workspace.js': ['public/platform-workspace.js', 'text/javascript'],
        '/platform.css': ['public/platform.css', 'text/css'],
        '/connections': ['public/connections.html', 'text/html'],
        '/connections.html': ['public/connections.html', 'text/html'],
        '/connections.js': ['public/connections.js', 'text/javascript'],
        '/connections.css': ['public/connections.css', 'text/css'],
        '/style.css': ['public/style.css', 'text/css'], '/demo': ['Dasella-Dashboard-MKT-demo (2).html', 'text/html'] };
      if (req.method === 'GET' && files[url.pathname]) {
        const [path, type] = files[url.pathname];
        res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff' });
        res.end(await fs.readFile(new URL(path, root)));
        return;
      }
      send(res, 404, { error: 'Không tìm thấy' });
    } catch (error) {
      send(res, 400, { error: error instanceof SyntaxError ? 'JSON không hợp lệ' : error.message });
    }
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3080);
  createServer().listen(port, process.env.HOST||'127.0.0.1', () => console.log(`Dasella Dashboard POC: http://127.0.0.1:${port}`));
}
