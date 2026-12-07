"""Browser verification with isolated fake provider credentials; no external API calls."""
from pathlib import Path
import json
import subprocess
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
key='browser-test-admin-key-only-32-characters-long'
node_script=r'''
import {createServer} from './server.mjs';
import {configFromEnv} from './connectors/security.mjs';
import {UserStore} from './auth/store.mjs';
const config=configFromEnv({CONNECTOR_ADMIN_KEY:'browser-test-admin-key-only-32-characters-long',META_APP_ID:'100',META_APP_SECRET:'test',TIKTOK_APP_ID:'200',TIKTOK_APP_SECRET:'test'});
const records={meta:{accessToken:'MOCK-META-TOKEN'},tiktok:{accessToken:'MOCK-TIKTOK-TOKEN'}};
const vault={get:async key=>records[key],update:async(key,value)=>{records[key]=value;},key(){}};
const client={accounts:async()=>({rows:[{id:'123',name:'Browser fixture'}]}),read:async(provider,resource)=>({rows:resource==='accounts'?[{id:'123',name:'Browser fixture',currency:'VND',timezone:'Asia/Ho_Chi_Minh'}]:[{id:'456',name:'Read-only campaign'}]})};
const server=createServer({auth:{base:()=>config.base,bootstrapKey:'browser-test-admin-key-only-32-characters-long',store:new UserStore(null)},connections:{config,vault,client}});
server.listen(0,'127.0.0.1',()=>{config.base='http://127.0.0.1:'+server.address().port;console.log(config.base);});
'''
server=subprocess.Popen(['node','--input-type=module','-e',node_script],cwd=root,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
try:
    base=server.stdout.readline().strip()
    assert base.startswith('http://127.0.0.1:')
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1366,'height':1000})
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base+'/login.html',wait_until='networkidle')
        page.locator('#setup-form').wait_for()
        page.locator('#setup-form [name=name]').fill('Browser Admin')
        page.locator('#setup-form [name=email]').fill('admin@browser.test')
        page.locator('#setup-form [name=password]').fill('Browser-test-password-12345')
        page.locator('#setup-form [name=setupKey]').fill(key)
        page.locator('#setup-form button').click()
        page.locator('#kpis .kpi').first.wait_for()
        page.goto(base+'/connections.html',wait_until='networkidle')
        page.locator('#connection-workspace').wait_for()
        assert page.locator('#provider-cards .provider-card').count()==2
        assert page.locator('#explorer-form .select-trigger').count()==3
        assert page.locator('#live-level-trigger').is_disabled()
        page.locator('#live-resource-trigger').click()
        assert page.locator('#live-resource-menu [aria-selected=true]').count()==1
        page.screenshot(path=str(root/'screenshots'/'connections-dropdown.png'),full_page=True,animations='disabled')
        page.locator('#live-resource-menu [role=option]').nth(4).click()
        assert page.locator('#live-level-trigger').is_enabled()
        page.locator('#live-resource-trigger').click()
        page.locator('#live-resource-trigger').press('Home')
        page.locator('#live-resource-trigger').press('Enter')
        assert page.locator('#live-resource').input_value()=='accounts'
        assert page.locator('#live-level-trigger').is_disabled()
        assert any(c['httpOnly'] for c in page.context.cookies() if c['name']=='dasella_session')
        page.locator('[data-test=meta]').click()
        page.wait_for_function("document.querySelector('#connection-message').classList.contains('success')")
        page.locator('#live-read').click()
        page.locator('#account-suggestions button').wait_for()
        result=json.loads(page.locator('#live-result').inner_text())
        assert result['dataMode']=='live'
        page.locator('#account-suggestions button').click()
        assert page.locator('#live-account').input_value()=='123'
        assert page.locator('#live-resource').input_value()=='campaigns'
        assert page.locator('#live-resource-trigger').inner_text().strip()=='Chiến dịch'
        page.locator('#live-read').click()
        page.wait_for_function("document.querySelector('#live-result').textContent.includes('Read-only campaign')")
        assert 'MOCK-META-TOKEN' not in page.locator('body').inner_text()
        assert key not in page.locator('body').inner_text()
        page.set_viewport_size({'width':390,'height':844})
        assert not page.evaluate('document.documentElement.scrollWidth>innerWidth')
        page.locator('#connection-logout').click()
        page.locator('#login-form').wait_for()
        assert 'Read-only campaign' not in page.locator('body').inner_text()
        static=browser.new_page()
        static_calls=[]
        static.on('request',lambda r:static_calls.append(r.url) if '/api/connections/' in r.url else None)
        # Serve the built HTML at an isolated same-origin route; no private API requests.
        html=(root/'dist'/'connections.html').read_text(encoding='utf-8')
        static.route(base+'/static-connections.html',lambda route:route.fulfill(status=200,content_type='text/html',body=html))
        static.goto(base+'/static-connections.html',wait_until='networkidle')
        static.wait_for_function('document.querySelector("#static-guide").hidden===false')
        assert not static_calls,static_calls
        assert not errors,errors
        print('Connections browser PASS: login, HttpOnly cookie, status, test API, explorer, logout, mobile and static mode.')
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
