#!/usr/bin/env python3
"""Optional desktop browser smoke test for Sol.

Requires Playwright and an installed Chrome/Chromium. Starts its own local HTTP
server. This is development evidence only; it does not verify iPhone 6 / Safari
12 or production hosting.
"""
import json
import os
import pathlib
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = pathlib.Path(__file__).resolve().parents[1]

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    print("browser-smoke.py: SKIP (Playwright is not installed)")
    sys.exit(0)


class QuietHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, *args):
        pass


def chrome_path():
    candidates = [
        os.environ.get("CHROME_PATH"),
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
    ]
    for candidate in candidates:
        if candidate and pathlib.Path(candidate).is_file():
            return candidate
    return None


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base = "http://127.0.0.1:" + str(server.server_address[1]) + "/"
    errors = []

    try:
        with sync_playwright() as playwright:
            launch = {"headless": True}
            executable = chrome_path()
            if executable:
                launch["executable_path"] = executable
            browser = playwright.chromium.launch(**launch)
            context = browser.new_context(viewport={"width": 1100, "height": 950},
                                          accept_downloads=True, locale="en-US")
            page = context.new_page()
            page.on("console", lambda message: errors.append("console: " + message.text)
                    if message.type == "error" else None)
            page.on("pageerror", lambda error: errors.append("pageerror: " + str(error)))

            page.goto(base, wait_until="networkidle")
            page.wait_for_selector("#shadow-svg rect", timeout=10000)
            page.wait_for_timeout(300)
            assert "Sol" in page.title()
            assert page.eval_on_selector("#shadow-svg", "node => node.children.length") > 5

            page.click("#open-time")
            page.wait_for_timeout(150)
            page.eval_on_selector("#time-range", "node => { node.value = 720; node.dispatchEvent(new Event('input', {bubbles: true})); }")
            page.wait_for_timeout(200)
            assert page.inner_text("#shadow-length") not in ("", "—")
            assert "12:00" in page.inner_text("#date-time-label")
            page.click("#dialog-close")

            page.select_option("#language", "pt-PT")
            page.wait_for_timeout(250)
            assert "Planificador" in page.title()
            page.select_option("#language", "en")
            page.wait_for_timeout(250)

            page.click("#open-time")
            page.wait_for_timeout(150)
            page.eval_on_selector("#time-range", "node => { node.value = 480; node.dispatchEvent(new Event('input', {bubbles: true})); }")
            page.wait_for_timeout(200)
            assert page.inner_text("#shadow-length") not in ("", "—")
            assert "08:00" in page.inner_text("#date-time-label")
            page.click("#dialog-close")

            page.click("#tab-timeline")
            assert page.eval_on_selector_all("#timeline-bar .timeline-seg", "nodes => nodes.length") >= 1
            assert page.eval_on_selector_all("#event-list > div", "nodes => nodes.length") >= 8
            page.click("#tab-table")
            assert page.eval_on_selector_all("#events-body > div", "nodes => nodes.length") >= 8
            page.click("#table-hourly-tab")
            page.wait_for_timeout(150)
            assert page.eval_on_selector_all("#hourly-body tr", "nodes => nodes.length") == 6
            page.click("#hour-periods button[data-start='12']")
            page.wait_for_timeout(150)
            assert page.inner_text("#hourly-body tr:first-child td:first-child") == "12:00"
            page.click("#table-events-tab")
            page.click("#tab-shadow")

            page.click("#save-reading")
            fields = page.query_selector_all("#dialog-body input, #dialog-body textarea")
            fields[0].fill("Smoke reading")
            fields[1].fill("Automated note")
            page.click("#dialog-actions button:last-child")
            page.wait_for_timeout(250)
            page.click("#open-readings")
            page.wait_for_timeout(150)
            assert page.eval_on_selector_all("#readings-list li", "nodes => nodes.length") == 1

            page.click("#readings-list li button")
            page.wait_for_timeout(150)
            page.click("#dialog-actions button:last-child")
            page.wait_for_timeout(250)
            assert page.eval_on_selector_all("#readings-list li", "nodes => nodes.length") == 0
            page.click("#notice .notice-action")
            page.wait_for_timeout(250)
            assert page.eval_on_selector_all("#readings-list li", "nodes => nodes.length") == 1
            page.click("#dialog-close")

            page.click("#open-location")
            page.click("#save-place")
            page.fill("#dialog-body input", "Smoke place")
            page.click("#dialog-actions button:last-child")
            page.wait_for_timeout(250)
            assert page.eval_on_selector_all("#saved-places option", "nodes => nodes.length") == 2
            page.click("#dialog-close")

            page.click("#settings")
            page.wait_for_timeout(250)
            with page.expect_download() as download_info:
                page.click("#settings-export")
            backup_path = download_info.value.path()
            backup = json.loads(pathlib.Path(backup_path).read_text(encoding="utf-8"))
            assert backup["app"] == "basecentral-sol"
            assert backup["schema"] == 1
            assert len(backup["locations"]) == 1
            assert len(backup["readings"]) == 1
            page.click("#dialog-close")

            with page.expect_download() as png_info:
                page.click("#export-png")
            assert png_info.value.suggested_filename.endswith(".png")
            with page.expect_download() as pdf_info:
                page.click("#export-pdf")
            assert pdf_info.value.suggested_filename.endswith(".pdf")
            with open(pdf_info.value.path(), "rb") as pdf:
                assert pdf.read(5) == b"%PDF-"

            page.click("#share")
            page.wait_for_timeout(200)
            share_url = page.input_value("#dialog-body input[readonly]")
            assert share_url.startswith(base) and "#s=" in share_url
            page.click("#dialog-close")
            page.goto(share_url, wait_until="networkidle")
            page.wait_for_timeout(600)
            assert page.inner_text("#place-name") != ""

            page.click("#open-location")
            page.click("#open-map")
            page.wait_for_selector(".leaflet-container", timeout=10000)
            assert page.eval_on_selector_all(".leaflet-container", "nodes => nodes.length") == 1
            page.click("#dialog-close")
            page.wait_for_timeout(200)

            other = context.new_page()
            other.on("pageerror", lambda error: errors.append("pageerror: " + str(error)))
            other.goto(base, wait_until="networkidle")
            other.wait_for_timeout(700)
            page.click("#open-location")
            page.click("#save-place")
            page.fill("#dialog-body input", "Conflict place")
            page.click("#dialog-actions button:last-child")
            page.wait_for_timeout(500)
            page.click("#dialog-close")
            assert other.is_visible("#error-box")
            assert other.inner_text("#save-status") == "Not saved"
            assert other.eval_on_selector_all("#error-actions button", "nodes => nodes.length") >= 3
            other.click("#error-actions button:nth-child(2)")
            other.wait_for_timeout(400)
            other.click("#open-location")
            other.wait_for_timeout(200)
            assert "Conflict place" in other.eval_on_selector_all("#saved-places option", "nodes => nodes.map(n => n.textContent)")
            other.close()

            context.set_offline(True)
            page.click("#open-location")
            page.click("#open-search")
            page.wait_for_timeout(200)
            page.fill("#dialog-body input[type=search]", "Lisbon")
            page.click("#dialog-body button.pwa-control-primary")
            page.wait_for_timeout(250)
            assert "connection" in page.inner_text("#dialog-body p.helper").lower() or \
                "ligação" in page.inner_text("#dialog-body p.helper").lower()
            page.click("#dialog-close")
            context.set_offline(False)

            for width, height in ((320, 568), (375, 667), (667, 375), (768, 1024), (1100, 950)):
                page.set_viewport_size({"width": width, "height": height})
                page.wait_for_timeout(150)
                inner_width = page.evaluate("window.innerWidth")
                inner_height = page.evaluate("window.innerHeight")
                for view in ("shadow", "path", "timeline", "table"):
                    page.click("#tab-" + view)
                    page.wait_for_timeout(100)
                    scroll_width = page.evaluate("document.documentElement.scrollWidth")
                    scroll_height = page.evaluate("document.documentElement.scrollHeight")
                    assert scroll_width <= inner_width + 1, (width, height, view, scroll_width, inner_width)
                    assert scroll_height <= inner_height + 1, (width, height, view, scroll_height, inner_height)
                page.click("#table-hourly-tab")
                page.wait_for_timeout(100)
                scroll_width = page.evaluate("document.documentElement.scrollWidth")
                scroll_height = page.evaluate("document.documentElement.scrollHeight")
                assert scroll_width <= inner_width + 1, (width, height, "hourly", scroll_width, inner_width)
                assert scroll_height <= inner_height + 1, (width, height, "hourly", scroll_height, inner_height)
                page.click("#table-events-tab")
                page.click("#tab-shadow")
                assert page.is_visible("#shadow-svg")

            context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()

    if errors:
        print("browser-smoke.py: console/page errors:")
        for error in errors:
            print("  " + error)
        sys.exit(1)

    print("browser-smoke.py: all desktop browser smoke checks passed")


if __name__ == "__main__":
    main()
