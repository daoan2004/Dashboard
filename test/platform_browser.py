"""Run against local static preview or POC_BASE_URL after npm run build."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
screenshots=root/'screenshots'
screenshots.mkdir(exist_ok=True)
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',headless=True)
    page=browser.new_page(viewport={'width':1440,'height':1100})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(os.environ.get('POC_BASE_URL','http://127.0.0.1:3081/dist/'),wait_until='networkidle')
    page.locator('#kpis .kpi').first.wait_for()
    for platform in ['facebook','tiktok']:
        page.locator(f'nav [data-view={platform}]').click()
        page.locator(f'.platform-hero.{platform}').wait_for()
        assert page.locator('.platform-kpis .kpi').count()==4
        assert page.locator('[data-drill]').count()>0
        page.screenshot(path=str(screenshots/f'poc-{platform}.png'),full_page=True)
        page.locator('[data-drill]').first.click()
        assert page.locator('[data-ptab=adsets]').get_attribute('aria-selected')=='true'
        assert page.locator('[data-reset-campaign]').count()==1
        page.locator('[data-drill]').first.click()
        assert page.locator('[data-ptab=ads]').get_attribute('aria-selected')=='true'
        assert page.locator('.platform-table tbody tr').count()==2
        assert page.locator('[data-reset-adset]').count()==1
        page.locator('[data-sort=real]').click()
        assert page.locator('th[aria-sort=descending]').count()==1
        with page.expect_download() as downloaded:
            page.locator('[data-platform-csv]').click()
        assert downloaded.value.suggested_filename.endswith('.csv')
        page.locator('.platform-search input').fill('no-results-xyz')
        assert page.locator('.platform-table tbody td.empty').is_visible()
        page.locator('.platform-search input').fill('')
        for tab in ['accounts','channels','posts']:
            page.locator(f'[data-ptab={tab}]').click()
            assert page.locator('.platform-table table').is_visible()
    page.locator('#role-trigger').click()
    page.locator('#role-menu [role=option]').nth(1).click()
    page.locator('[data-ptab=products]').wait_for()
    assert page.locator('[data-ptab=campaigns]').count()==0
    assert page.locator('[data-drill]').count()==0
    page.locator('#role-trigger').click()
    page.locator('#role-menu [role=option]').nth(2).click()
    page.locator('[data-ptab=campaigns]').wait_for()
    assert page.locator('[data-drill]').count()==0
    page.locator('#role-trigger').click()
    page.locator('#role-menu [role=option]').first.click()
    page.wait_for_function("document.querySelectorAll('[data-drill]').length>0")
    page.locator('#product-trigger').click()
    page.locator('#product-menu [role=option]').nth(1).click()
    page.locator('#filters button[type=submit]').click()
    page.wait_for_function("document.querySelector('.platform-table tbody td.empty')!==null")
    page.locator('nav [data-view=facebook]').click()
    page.locator('.platform-hero.facebook').wait_for()
    assert page.locator('[data-drill]').count()>0
    page.set_viewport_size({'width':390,'height':844})
    page.screenshot(path=str(screenshots/'poc-facebook-mobile.png'),full_page=True)
    assert not page.evaluate('document.documentElement.scrollWidth>innerWidth')
    page.locator('nav [data-view=overview]').click()
    page.wait_for_function("document.querySelector('#view-overview').hidden===false && !document.querySelector('#export').disabled")
    assert not errors,errors
    direct=browser.new_page()
    direct.on('pageerror',lambda e:errors.append(str(e)))
    direct.goto(os.environ.get('POC_BASE_URL','http://127.0.0.1:3081/dist/').split('#')[0]+'#tiktok',wait_until='networkidle')
    direct.locator('.platform-hero.tiktok').wait_for()
    assert direct.locator('[data-drill]').count()>0
    assert not errors,errors
    print('Platform browser PASS: Facebook/TikTok, drilldown, sort, search, CSV, roles, filters and mobile.')
    browser.close()
