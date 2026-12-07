"""Isolated Facebook workflow with a fake upstream; never reads live credentials."""
import json
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
(root/'screenshots').mkdir(exist_ok=True)
script=r'''
import {createServer} from './server.mjs';
import {FacebookStore} from './facebook/store.mjs';
import {UserStore} from './auth/store.mjs';
import {configFromEnv} from './connectors/security.mjs';
const config=configFromEnv({META_ACCESS_TOKEN:'FAKE-TOKEN-FOR-TEST-ONLY'});
const graph={discover:async()=>({accounts:[{id:'100',name:'Live Meta Account',currency:'VND'}],pages:[{id:'200',name:'Live Facebook Page'}],warnings:[]}),account:async(token,id,start,end)=>({account:{id,name:'Live Meta Account',currency:'VND',timezone:'Asia/Ho_Chi_Minh'},campaigns:[{id:'101',name:'Live Campaign',status:'ACTIVE'}],adsets:[{id:'102',name:'Live Adset',campaignId:'101'}],ads:[{id:'103',name:'Live Ad',campaignId:'101',adsetId:'102',creativeId:'104'}],rows:[{accountId:id,date:start,campaignId:'101',adsetId:'102',adId:'103',publisher:'facebook',spend:150000,impressions:1000,clicks:30,linkClicks:20,actions:{lead:5},actionValues:{purchase:500000}}]}),page:async(token,id,start,end)=>({profile:{id,name:'Live Facebook Page',followers:1200,followersAsOf:new Date().toISOString()},metrics:[{date:start,metric:'page_media_view',value:300},{date:start,metric:'page_follows',value:1200}],posts:[{id:'200_201',pageId:id,date:start,message:'Live Facebook Post',insights:{post_media_view:100},retrievedAt:new Date().toISOString()}],warnings:[]})};
const server=createServer({auth:{store:new UserStore(null),base:()=>config.base,bootstrapKey:'BROWSER-TEST-ONLY-SETUP-KEY-123456789'},connections:{config,vault:{get:async()=>null}},facebook:{store:new FacebookStore(null),graph}});
server.listen(0,'127.0.0.1',()=>{config.base='http://127.0.0.1:'+server.address().port;console.log(config.base);});
'''
server=subprocess.Popen(['node','--input-type=module','-e',script],cwd=root,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
try:
    base=server.stdout.readline().strip()
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1440,'height':1100})
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base+'/login.html',wait_until='networkidle')
        for name,value in {'name':'Facebook Admin','email':'fb@browser.test','password':'Browser-test-password-12345','setupKey':'BROWSER-TEST-ONLY-SETUP-KEY-123456789'}.items():
            page.locator(f'#setup-form [name={name}]').fill(value)
        page.locator('#setup-form button').click()
        page.locator('#kpis .kpi').first.wait_for()
        page.locator('nav [data-view=facebook]').click()
        page.locator('#fb-connection').wait_for()
        assert page.locator('#filters').is_hidden()
        assert page.locator('#view-platform').is_hidden()
        page.locator('#fb-admin summary').click()
        page.locator('#fb-discover').click()
        page.wait_for_function("document.querySelector('#fb-map-id').options.length===1")
        def choose(id,value):
            page.locator('#'+id).evaluate('(el,v)=>{el.value=v;el.dispatchEvent(new Event("change",{bubbles:true}));}',value)
        choose('fb-map-product','A')
        page.locator('#fb-map-taxRate').fill('0')
        page.locator('#fb-map-feeRate').fill('0')
        page.locator('#fb-map-resultAction').fill('lead')
        page.locator('#fb-mapping-form button[type=submit],#fb-mapping-form button.btn.primary').click()
        page.wait_for_function("document.querySelector('#fb-mapping-list').textContent.includes('100')")
        choose('fb-map-kind','page')
        choose('fb-map-product','B')
        page.locator('#fb-mapping-form button.btn.primary').click()
        page.wait_for_function("document.querySelector('#fb-mapping-list').textContent.includes('200')")
        page.locator('#fb-sync').click()
        page.wait_for_function("document.querySelector('#fb-table').textContent.includes('Live Campaign')")
        assert '150.000' in page.locator('#fb-kpis').inner_text()
        page.locator('[data-fb-drill]').first.click()
        assert page.locator('[data-fb-tab=adsets]').get_attribute('aria-selected')=='true'
        page.locator('[data-fb-drill]').first.click()
        assert page.locator('#fb-table').inner_text().find('Live Ad')>=0
        with page.expect_download() as download:
            page.locator('#fb-export').click()
        assert download.value.suggested_filename.startswith('Facebook-ads-')
        sample={'rows':[{'kind':'ad','id':'103','date':page.locator('#fb-start').input_value(),'currency':'VND','internalResults':10,'qualified':6,'closed':2,'revenue':300000,'reconciledRevenue':None}]}
        page.locator('#fb-import-file').set_input_files({'name':'crm.json','mimeType':'application/json','buffer':json.dumps(sample).encode()})
        page.locator('#fb-import-form button.btn.primary').click()
        page.wait_for_function("document.querySelector('#fb-message').textContent.includes('1 dòng')")
        assert '300.000 VND' in page.locator('#fb-table').inner_text()
        page.locator('[data-fb-tab=posts]').click()
        assert 'Live Facebook Post' in page.locator('#fb-table').inner_text()
        page.locator('[data-fb-tab=pages]').click()
        assert '1.200' in page.locator('#fb-table').inner_text()
        page.locator('[data-fb-tab=content]').click()
        page.locator('#fb-content-title').fill('Upcoming content idea')
        page.locator('#fb-content-form button[type=submit]').click()
        page.wait_for_function("document.querySelector('#fb-table').textContent.includes('Upcoming content idea')")
        page.locator('[data-fb-content]').click()
        choose('fb-content-status','review')
        page.locator('#fb-content-form button[type=submit]').click()
        page.wait_for_function("document.querySelector('#fb-table').textContent.includes('Chờ duyệt')")
        page.locator('[data-fb-tab=trend]').click()
        assert page.locator('#fb-trend-chart svg').count()==1
        page.locator('[data-fb-tab=pages]').click()
        page.locator('#fb-admin summary').click()
        page.screenshot(path=str(root/'screenshots/facebook-live.png'),full_page=True)
        page.locator('nav [data-view=overview]').click()
        assert page.locator('#view-facebook-live').is_hidden()
        assert page.locator('#filters').is_visible()
        page.locator('nav [data-view=facebook]').click()
        page.locator('#facebook-source-demo').click()
        page.locator('.platform-hero.facebook').wait_for()
        assert page.locator('#view-facebook-live').is_hidden()
        page.locator('#facebook-source-live').click()
        page.locator('#fb-filters').wait_for()
        page.set_viewport_size({'width':390,'height':844})
        assert not page.evaluate('document.documentElement.scrollWidth>innerWidth')
        page.screenshot(path=str(root/'screenshots/facebook-live-mobile.png'),full_page=True)
        assert not errors,errors
        browser.close()
    print('Facebook browser PASS: real source, discovery, mapping, sync, drilldown, CSV, CRM, Page/posts, source switch and mobile.')
finally:
    server.terminate()
    server.wait(timeout=10)
