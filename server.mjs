import http from 'node:http';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildReport, metadata,authorizationCatalog } from './analytics.mjs';
import { createConnectionRouter } from './connectors/router.mjs';
import {createAuthService,AuthError} from './auth/service.mjs';
import {ROLE_POLICY,permissionsFor,projectReport,allows} from './auth/policy.mjs';
import {createFacebookService} from './facebook/service.mjs';

const root = new URL('./', import.meta.url);
const send = (res, status, value) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
};
export function createServer(options = {}) {
  let facebook;
  const catalog=()=>{const base=authorizationCatalog(),live=facebook?.catalog();return {...base,accounts:[...base.accounts,...live?.accounts||[]],channels:[...base.channels,...live?.channels||[]]};};
  const auth=createAuthService({base:()=>options.connections?.config?.base||process.env.PUBLIC_BASE_URL||`http://127.0.0.1:${process.env.PORT||3080}`,catalog,...options.auth});
  const connections=createConnectionRouter({...options.connections,authorize:req=>auth.requirePermission(req,'manageConnections'),csrf:req=>auth.csrf(req)});
  facebook=createFacebookService({auth,connections,products:()=>metadata().products,...options.facebook});
  facebook.ready.catch(()=>{});
  const server=http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      await facebook.ready;
      if(await auth.handle(req,res,url))return;
      if(await connections(req,res,url))return;
      if(await facebook.handle(req,res,url))return;
      if (req.method === 'GET' && url.pathname === '/api/meta') {
        const user=await auth.principal(req),permissions=permissionsFor(user.role),meta=metadata();
        return send(res,200,{...meta,products:meta.products.filter(p=>allows(user.products,p.id)),roles:{[user.role]:{label:permissions.label,stream:permissions.stream}},auth:{mode:'session',user:{id:user.id,name:user.name,email:user.email,role:user.role}},permissions});
      }
      if (req.method === 'GET' && url.pathname === '/api/report') {
        const user=await auth.principal(req),policy=ROLE_POLICY[user.role],input=Object.fromEntries(url.searchParams);
        const view=input.view||(input.platform&&input.platform!=='all'?(input.platform==='Meta'?'facebook':'tiktok'):'overview');
        if(!policy.views.includes(view)||user.role==='sale'||(input.platform&&input.platform!=='all'&&!policy.views.includes('facebook')))throw new AuthError(403,'FORBIDDEN','Bạn không được xem báo cáo này.');
        if(input.product&&input.product!=='all'&&!allows(user.products,input.product))throw new AuthError(403,'PRODUCT_FORBIDDEN','Sản phẩm nằm ngoài phạm vi được giao.');
        return send(res,200,projectReport(buildReport(input,{...user,roleLabel:policy.label}),user.role));
      }
      if(req.method==='GET'&&['/','/demo'].includes(url.pathname)){
        try{const user=await auth.principal(req);if(url.pathname==='/demo'&&user.role!=='admin')throw new AuthError(403,'FORBIDDEN','Chỉ Admin được mở demo gốc trên backend.');}
        catch(error){if(error.status===401||error.code==='PASSWORD_CHANGE_REQUIRED'){res.writeHead(303,{Location:'/login.html','Cache-Control':'no-store'});res.end();return;}throw error;}
      }
      const files = { '/': ['public/index.html', 'text/html'], '/app.js': ['public/app.js', 'text/javascript'],
        '/data-client.js': ['public/data-client.js', 'text/javascript'],
        '/select-menu.js': ['public/select-menu.js', 'text/javascript'],
        '/select-menu.css': ['public/select-menu.css', 'text/css'],
        '/platform-workspace.js': ['public/platform-workspace.js', 'text/javascript'],
        '/platform.css': ['public/platform.css', 'text/css'],
        '/facebook-workspace.js':['public/facebook-workspace.js','text/javascript'],
        '/facebook.css':['public/facebook.css','text/css'],
        '/facebook-setup.html':['public/facebook-setup.html','text/html'],
        '/connections': ['public/connections.html', 'text/html'],
        '/connections.html': ['public/connections.html', 'text/html'],
        '/connections.js': ['public/connections.js', 'text/javascript'],
        '/connections.css': ['public/connections.css', 'text/css'],
        '/login.html': ['public/login.html','text/html'],
        '/login.js': ['public/login.js','text/javascript'],
        '/login.css': ['public/login.css','text/css'],
        '/auth-client.js': ['public/auth-client.js','text/javascript'],
        '/user-management.js': ['public/user-management.js','text/javascript'],
        '/role-policy.js': ['auth/policy.mjs','text/javascript'],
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
      send(res,error instanceof AuthError?error.status:400,{error:{code:error.code||'REQUEST_FAILED',message:error instanceof SyntaxError?'JSON không hợp lệ':error.message}});
    }
  });
  server.on('close',()=>facebook.stop());
  return Object.assign(server,{facebook});
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3080);
  createServer().listen(port, process.env.HOST||'127.0.0.1', () => console.log(`Dasella Dashboard POC: http://127.0.0.1:${port}`));
}
