"""Optional Playwright checks for the workbench. Pass a URL ending in /."""
import csv
import math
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


def table(page, selector):
    metadata, *lines = download(page, selector).decode().splitlines()
    assert metadata.startswith("# ")
    return list(csv.DictReader(lines))


def check_field_fit(page):
    """Use a homogeneous earth so both positive and negative errors are known."""
    page.select_option("#ves-layers", "2")
    fields = page.locator("#layer-editor .number")
    expect(fields).to_have_count(3)
    for field, value in zip(fields.all(), ["100", "8.123", "100"], strict=True):
        field.fill(value)
    page.select_option("#ves-preset", "custom")
    page.fill("#field-input", "1,10,1\n2,100,2\n10,1000,0")
    page.click("#apply-field")
    expect(page.locator("#field-error")).to_contain_text("Line 3")
    expect(page.locator("#run-inversion")).to_be_disabled()
    page.fill("#field-input", "1,10,1\n2,100,2\n10,1000,4")
    page.click("#apply-field")
    expected = math.sqrt((1 + 1 / 16) / (1 + 1 / 4 + 1 / 16))
    expect(page.locator("#ves-rms")).to_have_text(f"{expected:.4f}")
    rows = table(page, "#ves-csv")
    assert [float(r["log10_residual"]) for r in rows] == [1, 0, -1]
    assert [float(r["uncertainty_pct"]) for r in rows] == [1, 2, 4]
    y = [float(dot.get_attribute("cy")) for dot in page.locator("#residual-plot circle").all()]
    assert len(y) == 3 and y[0] < y[1] < y[2]
    assert math.isclose(y[0] + y[2], 2 * y[1])
    assert b"Signed VES residuals" in download(page, '#residuals button:has-text("SVG")')
    assert download(page, '#residuals button:has-text("PNG")').startswith(b"\x89PNG")
    page.select_option("#ves-loss", "huber")
    expect(page.locator("#huber-score")).to_have_text(f"{expected * math.sqrt(0.0975):.4f}")
    expect(page.locator("#ves-rms")).to_have_text(f"{expected:.4f}")
    holds = page.locator(".hold input")
    for checkbox in holds.all():
        checkbox.check()
    expect(page.locator("#run-inversion")).to_be_disabled()
    holds.first.uncheck()
    page.click("#run-inversion")
    expect(page.locator("#ves-status")).to_contain_text("iterations")
    assert float(page.inner_text("#huber-score")) < expected * math.sqrt(0.0975)
    assert b"h_m=[8.123]" in download(page, "#ves-csv")
    displayed = fields.nth(1).input_value()
    assert displayed == "8.123", f"Held thickness displayed as {displayed} m, CSV preserves 8.123 m"
    reopen_model(page)
    page.click("#inversion-mode")
    expect(holds.nth(1)).to_be_checked()
    expect(fields.nth(1)).to_have_value("8.123")
    check_layout(page)


def check_array_response(page):
    """Compare actual exported predictions with independent two-layer images."""
    page.select_option("#ves-layers", "2")
    page.locator("#layer-editor .number").nth(0).fill("100")
    page.locator("#layer-editor .number").nth(2).fill("450")
    for array, spacing in [("schlumberger", "AB_half_m"), ("wenner", "wenner_a_m")]:
        page.select_option("#ves-array", array)
        rows = table(page, "#ves-csv")
        assert len(rows) == 33
        for row in rows:
            a = float(row[spacing])
            response = 1
            for m in range(1, 101):
                z = 2 * m * 9 / a
                kernel = (1 + z * z) ** -1.5
                if array == "wenner":
                    kernel = 2 * (1 / math.hypot(1, z) - 1 / math.hypot(2, z))
                response += 2 * (350 / 550) ** m * kernel
            assert math.isclose(float(row["predicted_ohm_m"]), 100 * response, rel_tol=0.0005)


def check_spread(page):
    """Exercise both first-arrival branches and a crossover tie at 400 m."""
    if page.evaluate("navigator.maxTouchPoints"):
        page.tap("#tab-seismic")
    else:
        page.click("#tab-seismic")
    fields = page.locator("#seismic-inputs .number")
    expect(fields).to_have_count(4)
    for field, value in zip(fields.all(), ["1500", "2500", "100", "600"], strict=True):
        field.fill(value)
    for count in [6, 12, 24, 36, 48]:
        page.select_option("#receiver-count", str(count))
        expect(page.locator("#ray-section .receiver")).to_have_count(count)
        expect(page.locator("#travel-plot .receiver")).to_have_count(count)
        expect(page.locator("#receiver-coverage")).to_contain_text(f"{count // 3} of {count}")
        assert len(table(page, "#seismic-csv")) == count
    expect(page.locator("#receiver-spacing")).to_contain_text("12.5 m")
    page.click("#pick-editor summary")
    page.fill("#pick-input", "75,47\n600,-1")
    page.click("#apply-picks")
    expect(page.locator("#pick-error")).to_contain_text("Line 2")
    page.fill("#pick-input", "75,47\n600,350.6666666666667")
    page.click("#apply-picks")
    expect(page.locator("#pick-summary")).to_contain_text("RMS 3.536 ms")
    expect(page.locator("#travel-plot .pick")).to_have_count(2)
    early, late = table(page, "#pick-csv")
    assert math.isclose(float(early["residual_ms"]), 3)
    assert math.isclose(float(late["residual_ms"]), -4)
    fields.nth(1).fill("1000")
    expect(page.locator("#receiver-coverage")).to_contain_text("No head-wave")
    assert float(table(page, "#pick-csv")[1]["predicted_ms"]) == 400
    page.click("#clear-picks")
    expect(page.locator("#travel-plot .pick")).to_have_count(0)
    check_layout(page)


def check_ves(page):
    page.select_option("#ves-array", "wenner")
    page.select_option("#ves-loss", "huber")
    page.select_option("#ves-starts", "4")
    page.locator(".hold input").nth(1).check()
    page.click("#sensitivity summary")
    initial_curve = page.locator("#sensitivity-plot path.predicted").get_attribute("d")
    page.select_option("#sensitivity-parameter", "3")
    assert page.locator("#sensitivity-plot path.predicted").get_attribute("d") != initial_curve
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
    if page.evaluate("navigator.maxTouchPoints"):
        page.tap("#tab-seismic")
    else:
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
            for check in (check_array_response, check_spread, check_ves, check_seismic, check_field_fit):
                response = page.goto(url)
                if response is None:
                    page.reload()
                else:
                    assert response.ok, response.status
                try:
                    check(page)
                except Exception as error:
                    if os.getenv("GITHUB_ACTIONS"):
                        print(f"::error::{width}px {check.__name__} failed. {str(error).splitlines()[0]}")
                    raise
                print(f"{width}px {check.__name__} passed", flush=True)
            assert not errors, errors
            print(f"Workbench checks passed at {width}px")
            context.close()
        browser.close()


if __name__ == "__main__":
    run(sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3000/")
