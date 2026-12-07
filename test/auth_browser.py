"""Isolated end-to-end account and permission test. No real users are created."""
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
screenshots=root/'screenshots';screenshots.mkdir(exist_ok=True)
setup_key='browser-only-test-setup-key-at-least-32-chars'
admin_password='Admin-browser-password-12345'
temporary='Temporary-buyer-password-12345'
permanent='Permanent-buyer-password-98765'
node_script=r'''
import {createServer} from './server.mjs';
import {UserStore} from './auth/store.mjs';
let base;
const server=createServer({auth:{base:()=>base,bootstrapKey:'browser-only-test-setup-key-at-least-32-chars',store:new UserStore(null)}});
server.listen(0,'127.0.0.1',()=>{base='http://127.0.0.1:'+server.address().port;console.log(base);});
'''
process=subprocess.Popen(['node','--input-type=module','-e',node_script],cwd=root,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
try:
    base=process.stdout.readline().strip();assert base.startswith('http://127.0.0.1:')
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        admin_context=browser.new_context(viewport={'width':1440,'height':1000})
        page=admin_context.new_page();errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base,wait_until='networkidle')
        page.locator('#setup-form').wait_for()
        page.screenshot(path=str(screenshots/'login-setup.png'),full_page=True)
        for field,value in [('name','Workspace Admin'),('email','admin@browser.test'),('password',admin_password),('setupKey',setup_key)]:
            page.locator(f'#setup-form [name={field}]').fill(value)
        page.locator('#setup-form button').click()
        page.locator('#kpis .kpi').first.wait_for()
        assert page.locator('#role-trigger').is_disabled()
        page.locator('nav [data-view=users]').click()
        page.locator('[data-user-form]').wait_for()
        page.locator('[data-user-form] [name=name]').fill('Buyer Test')
        page.locator('[data-user-form] [name=email]').fill('buyer@browser.test')
        page.locator('#user-role-trigger').click()
        page.locator('#user-role-menu [role=option]').nth(2).click()
        page.locator('[data-user-form] [name=password]').fill(temporary)
        page.locator('[data-scope=products] [value=A]').check()
        page.locator('[data-scope=accounts] [value=META-ADS-01]').check()
        page.locator('[data-user-form] button[type=submit]').click()
        page.wait_for_function("document.querySelector('[data-user-rows]').textContent.includes('buyer@browser.test')")
        assert page.locator('[data-user-message]').is_visible()
        page.screenshot(path=str(screenshots/'users-permissions.png'),full_page=True)

        buyer_context=browser.new_context(viewport={'width':1280,'height':950})
        buyer=buyer_context.new_page();buyer.on('pageerror',lambda e:errors.append(str(e)))
        buyer.goto(base+'/login.html',wait_until='networkidle')
        buyer.locator('#login-form [name=email]').fill('buyer@browser.test')
        buyer.locator('#login-form [name=password]').fill(temporary)
        buyer.locator('#login-form button').click()
        buyer.locator('#password-form').wait_for()
        buyer.locator('#password-form [name=currentPassword]').fill(temporary)
        buyer.locator('#password-form [name=newPassword]').fill(permanent)
        buyer.locator('#password-form [name=confirmPassword]').fill(permanent)
        buyer.locator('#password-form button[type=submit]').click()
        buyer.locator('#login-form').wait_for()
        buyer.locator('#login-form [name=email]').fill('buyer@browser.test')
        buyer.locator('#login-form [name=password]').fill(permanent)
        buyer.locator('#login-form button').click()
        buyer.locator('#kpis .kpi').first.wait_for()
        assert buyer.locator('#role-trigger').is_disabled()
        assert buyer.locator('nav [data-view=users]').is_hidden()
        assert buyer.locator('nav [data-view=actions]').is_hidden()
        assert buyer.locator('#connections-link').is_hidden()
        assert buyer.locator('#export').is_hidden()
        assert buyer.locator('#product option').count()==2
        forged=buyer_context.request.get(base+'/api/report?role=admin&platform=Meta')
        assert forged.status==200 and forged.json()['scope']['role']=='mb'
        assert buyer_context.request.get(base+'/api/report?product=B').status==403
        assert buyer_context.request.get(base+'/api/users').status==403
        assert buyer_context.request.get(base+'/api/connections/status').status==403
        buyer.locator('nav [data-view=facebook]').click()
        buyer.locator('#fb-filters').wait_for()
        assert buyer.locator('#fb-export').is_hidden()
        assert buyer.locator('[data-fb-tab=pages]').count()==0
        buyer.locator('#facebook-source-demo').click()
        buyer.locator('.platform-hero.facebook').wait_for()
        assert buyer.locator('[data-ptab=channels]').count()==0
        assert buyer.locator('[data-ptab=posts]').count()==0
        assert buyer.locator('[data-platform-csv]').is_hidden()
        buyer.set_viewport_size({'width':390,'height':844})
        assert not buyer.evaluate('document.documentElement.scrollWidth>innerWidth')
        buyer.screenshot(path=str(screenshots/'buyer-access-mobile.png'),full_page=True)

        page.locator('[data-user-rows] tr').filter(has_text='buyer@browser.test').locator('[data-edit-user]').click()
        page.locator('[data-user-form] [name=enabled]').uncheck()
        page.locator('[data-user-form] button[type=submit]').click()
        page.wait_for_function("document.querySelector('[data-user-rows]').textContent.includes('Đã khóa')")
        buyer.locator('#filters button[type=submit]').click()
        buyer.locator('#login-form').wait_for()
        assert not errors,errors
        print('Auth browser PASS: setup, create member, password change, forced role, scopes, restricted UI/API, disable/revoke and mobile.')
        browser.close()
finally:
    process.terminate();process.wait(timeout=10)
