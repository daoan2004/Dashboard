"""Optional: python test/browser_smoke.py (requires Playwright and Edge)."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
screenshots = root / 'screenshots'
screenshots.mkdir(exist_ok=True)
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, channel="msedge")
    page = browser.new_page(viewport={"width": 1440, "height": 1100}, device_scale_factor=1)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(os.environ.get('POC_BASE_URL', 'http://127.0.0.1:3081/dist/'), wait_until="networkidle")
    page.locator("#kpis .kpi").first.wait_for()
    assert page.locator("#kpis .kpi").count() == 4
    page.screenshot(path=str(screenshots / "poc-desktop.png"), full_page=True)
    page.locator("#top-insights [data-evidence]").first.click()
    assert page.locator("#top-0").is_visible()
    assert page.locator("[data-view=assistant]").count() == 0
    page.locator("nav [data-view=finance]").click()
    assert page.locator("#finance-kpis .kpi").count() == 4
    assert page.locator("#account-rows tr").count() > 0
    page.screenshot(path=str(screenshots / "poc-finance.png"), full_page=True)
    page.locator("#stream-trigger").click()
    assert page.locator("#stream-trigger").get_attribute("aria-expanded") == "true"
    page.locator("#stream-trigger").press("ArrowDown")
    page.locator("#stream-trigger").press("Enter")
    assert page.locator("#stream").input_value() == "Ads"
    assert page.locator("#stream-menu").is_hidden()
    page.locator("#stream-trigger").click()
    page.locator("#stream-trigger").press("Home")
    page.locator("#stream-trigger").press("Enter")
    page.locator("#product-trigger").click()
    page.locator("#product-menu [role=option]").nth(1).click()
    page.locator('#filters button[type="submit"]').click()
    page.wait_for_function("document.querySelector('#products').children.length === 1")
    assert page.locator("#products .product-row").count() == 1
    page.locator("#role-trigger").click()
    page.locator("#role-menu [role=option]").nth(1).click()
    page.wait_for_function("document.querySelector('#period-label').textContent.includes('BOD')")
    page.locator("nav [data-view=funnels]").click()
    assert page.locator("#funnel-rows tr").count() == 1
    assert page.locator("#funnel-rows td").first.get_attribute("colspan") == "7"
    page.locator("#role-trigger").click()
    page.locator("#role-menu [role=option]").nth(2).click()
    page.wait_for_function("document.querySelector('#period-label').textContent.includes('Media Buyer')")
    assert page.locator("#stream").is_disabled()
    assert page.locator("#stream-trigger").is_disabled()
    assert page.locator("#stream").input_value() == "Ads"
    page.set_viewport_size({"width": 390, "height": 844})
    page.locator("nav [data-view=overview]").click()
    page.screenshot(path=str(screenshots / "poc-mobile.png"), full_page=True)
    assert not page.evaluate("document.documentElement.scrollWidth > innerWidth"), "Mobile layout overflows"
    page.locator("#product-trigger").click()
    menu = page.locator("#product-menu").bounding_box()
    assert menu['x'] >= 0 and menu['x'] + menu['width'] <= 390
    page.locator("#product-trigger").press("Escape")
    assert page.locator("#product-menu").is_hidden()
    page.locator('#role-trigger').click()
    page.locator('#role-menu [role=option]').first.click()
    page.wait_for_function("!document.querySelector('#export').hidden && !document.querySelector('#export').disabled")
    with page.expect_download() as download:
        page.locator("#export").click()
    assert download.value.suggested_filename.endswith(".txt")
    assert not errors, errors
    print("Browser smoke PASS: overview, evidence, finance, filters, BOD, Media Buyer, mobile, export; no JS errors.")
    browser.close()
