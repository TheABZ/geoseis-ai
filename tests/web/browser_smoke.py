"""Optional Playwright checks for the workbench. Pass a URL ending in /."""
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def download(page, selector):
    with page.expect_download() as event:
        page.locator(selector).click()
    return Path(event.value.path()).read_bytes()


def check_layout(page):
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    for chart in page.locator(".chart-host svg.plot-svg:visible").all():
        assert chart.evaluate("""svg => {
            const box = svg.getBoundingClientRect()
            return !svg.outerHTML.includes('NaN') && [...svg.querySelectorAll('text')].every(t => {
                const r = t.getBoundingClientRect()
                return r.left >= box.left-1 && r.right <= box.right+1 &&
                    r.bottom <= box.bottom+1 && r.top >= box.top-1
            })
        }"""), chart.get_attribute("aria-label")


def reopen_model(page):
    page.click("#copy-model")
    link = page.evaluate("navigator.clipboard.readText()")
    page.goto(link)
    return link


def check_ves(page):
    page.select_option("#ves-array", "wenner")
    page.select_option("#ves-loss", "huber")
    page.select_option("#ves-starts", "4")
    page.locator(".hold input").nth(1).check()
    page.click("#sensitivity summary")
    page.select_option("#sensitivity-parameter", "3")
    expect(page.locator("#sensitivity-plot circle")).to_have_count(33)
    expect(page.locator("#ves-plot")).to_contain_text("Wenner")
    initial = float(page.inner_text("#huber-score"))
    page.click("#run-inversion")
    expect(page.locator("#fit-list button")).to_have_count(4, timeout=20000)
    assert float(page.inner_text("#huber-score")) < initial
    for button in page.locator("#fit-list button").all():
        button.click()
        expect(page.locator("#layer-editor .number").nth(1)).to_have_value("9")
        expect(button).to_have_attribute("aria-pressed", "true")
        expect(page.locator("#ves-history")).to_contain_text("Huber")
    check_layout(page)
    assert b"Wenner spacing" in download(page, '#sensitivity button:has-text("SVG")')
    assert download(page, '#sensitivity button:has-text("PNG")').startswith(b"\x89PNG")
    assert b"Huber score" in download(page, "#ves-csv")
    reopen_model(page)
    for name, value in [("loss", "huber"), ("starts", "4"), ("array", "wenner")]:
        expect(page.locator("#ves-" + name)).to_have_value(value)
    page.select_option("#ves-preset", "custom")
    page.fill("#field-input", "a,observed,uncertainty_pct\n1,100,2\n3,80,3\n50,90,4\n100,700,2")
    page.click("#apply-field")
    assert b"wenner_a_m" in download(page, "#ves-csv")
    page.select_option("#ves-loss", "squared")
    expect(page.locator("#fit-list button")).to_have_count(0)


def check_seismic(page):
    page.click("#tab-seismic")
    page.fill("#shot-list", "-200, 0, 3200")
    page.click("#apply-shots")
    page.select_option("#active-shot", "3200")
    page.select_option("#receiver-select", "0")
    expect(page.locator("#ray-section .head")).to_have_count(1)
    assert "3,200" in page.locator("#ray-section .source").get_attribute("aria-label")
    assert len(download(page, "#seismic-csv").splitlines()) == 74
    page.click("#pick-editor summary")
    page.fill("#pick-input", "shot_m,receiver_m,first_arrival_ms\n0,3200,1700\n3200,0,1701\n102.125,200,50")
    page.click("#apply-picks")
    page.select_option("#active-shot", "3200")
    expect(page.locator("#travel-plot .pick")).to_have_count(1)
    rows = download(page, "#pick-csv")
    assert b"102.125,200,97.875,50" in rows and b"3200,0,3200,1701" in rows
    check_layout(page)
    page.select_option("#active-shot", "-200")
    expect(page.locator("#pick-note")).to_contain_text("No picks")
    assert "102.125" not in reopen_model(page)
    expect(page.locator("#active-shot")).to_have_value("-200")
    expect(page.locator("#active-shot option")).to_have_count(3)
    expect(page.locator("#travel-plot .pick")).to_have_count(0)
    check_layout(page)


def run(url):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        width_setting = os.getenv("VIEWPORT_WIDTH")
        for width in ([int(width_setting)] if width_setting else [1440, 390, 320]):
            context = browser.new_context(
                viewport={"width": width, "height": 890},
                has_touch=width < 500, is_mobile=width < 500,
                permissions=["clipboard-read", "clipboard-write"],
            )
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(url)
            check_ves(page)
            check_seismic(page)
            assert not errors, errors
            print(f"Workbench checks passed at {width}px")
            context.close()
        browser.close()


if __name__ == "__main__":
    run(sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3000/")
