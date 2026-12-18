"""Браузерная QA-проверка отчёта NovaSkill через Playwright 1.63.0 + chrome-headless-shell.

Запуск:
  uv run --with playwright==1.63.0 python3 qa/check.py [URL] [--screenshots DIR]
"""

import argparse
import functools
import http.server
import os
import pathlib
import re
import threading
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

WIDTHS = (320, 360, 390, 680, 768, 1024, 1440)
BANNED_TEXT_PATTERNS = [
    r"\bChatGPT\b",
    r"\bне\s+просто\b",
    r",\s+а\s+не\s+",
    r"\bне\s+только\b.{0,80}\bно\s+и\b",
    r"\bважно\s+отметить\b",
    r"\bстоит\s+отметить\b",
    r"\bбесшовн\w*",
    r"\bсинерг\w*",
    r"\bреволюционн\w*",
    r"\bфундаментальн\w*",
    r"—",
]


def find_headless_shell() -> str | None:
    env_bin = os.environ.get("CHROME_EXECUTABLE")
    if env_bin and pathlib.Path(env_bin).is_file():
        return env_bin
    cache_root = pathlib.Path.home() / ".cache" / "puppeteer" / "chrome-headless-shell"
    if cache_root.exists():
        matches = sorted(cache_root.rglob("chrome-headless-shell"))
        for candidate in reversed(matches):
            if candidate.is_file() and os.access(candidate, os.X_OK):
                return str(candidate)
    return None


def launch_chromium(pw):
    exe = find_headless_shell()
    if exe:
        return pw.chromium.launch(executable_path=exe, headless=True)
    return pw.chromium.launch(headless=True)


STRICT_CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self'; "
    "img-src 'self'; font-src 'self'; object-src 'none'; "
    "base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Content-Security-Policy", STRICT_CSP)
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def log_message(self, format, *args):
        pass


class HighBacklogHTTPServer(http.server.ThreadingHTTPServer):
    request_queue_size = 64
    allow_reuse_address = True


def start_local_server(root_dir: pathlib.Path):
    handler = functools.partial(QuietHandler, directory=str(root_dir))
    server = HighBacklogHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, f"http://127.0.0.1:{port}/index.html"


def check_static_source_hygiene(root_dir: pathlib.Path) -> None:
    html = (root_dir / "index.html").read_text(encoding="utf-8")
    assert "{{" not in html and "}}" not in html, "Template placeholder found in index.html"
    assert not re.search(r"\bdata:[a-z]+/", html, re.I), "data: URI found in index.html"
    assert "<!--consent-->" not in html, "Unexpected <!--consent--> marker found"
    assert not re.search(r"<script(?![^>]*\bsrc=)[^>]*>", html, re.I), "Inline <script> violates strict CSP"
    assert not re.search(r'\sstyle="', html, re.I), "Inline style attribute found in index.html"

    for js_file in sorted((root_dir / "js").glob("*.js")):
        src = js_file.read_text(encoding="utf-8")
        assert "{{" not in src and "}}" not in src, f"Placeholder in {js_file.name}"
        assert "innerHTML" not in src, f"innerHTML found in {js_file.name}"
        assert "eval(" not in src, f"eval() found in {js_file.name}"
        assert "ChatGPT" not in src, f"Forbidden ChatGPT string in {js_file.name}"


def run_qa(url: str, screenshots_dir: pathlib.Path | None) -> None:
    host = urlsplit(url).netloc

    if screenshots_dir is not None:
        screenshots_dir.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as pw:
        browser = launch_chromium(pw)
        try:
            # 1. Primary desktop run (1440x900)
            ctx = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
            ctx.grant_permissions(["clipboard-read", "clipboard-write"])
            page = ctx.new_page()

            problems: list[str] = []
            external_requests: list[str] = []

            page.on("pageerror", lambda exc: problems.append(f"pageerror: {exc}"))
            page.on(
                "console",
                lambda msg: problems.append(f"console.error: {msg.text}") if msg.type == "error" else None,
            )
            page.on(
                "response",
                lambda res: problems.append(f"HTTP {res.status} {res.url}") if res.status >= 400 else None,
            )
            page.on("requestfailed", lambda req: problems.append(f"requestfailed: {req.failure} {req.url}"))
            page.on(
                "request",
                lambda req: external_requests.append(req.url)
                if urlsplit(req.url).scheme in ("http", "https") and urlsplit(req.url).netloc != host
                else None,
            )
            page.add_init_script(
                "document.addEventListener('securitypolicyviolation', (e) => {"
                "  window.__cspViolations = (window.__cspViolations || []).concat(e.violatedDirective + ':' + e.blockedURI);"
                "});"
            )

            resp = page.goto(url, wait_until="networkidle")
            assert resp is not None and resp.ok, f"HTTP failure for {url}"
            page.evaluate("document.fonts.ready")
            page.wait_for_timeout(150)

            assert not external_requests, f"External requests detected: {external_requests}"
            expect(page.locator("h1")).to_have_count(1)
            expect(page.locator("meta[name=robots]")).to_have_attribute("content", "noindex, nofollow, noarchive")
            expect(page.locator("meta[name=referrer]")).to_have_attribute("content", "no-referrer")

            # Verify all 3 self-hosted font families loaded
            loaded_fonts = set(
                page.evaluate("() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family)")
            )
            for fam in ("PT Serif", "PT Sans", "JetBrains Mono"):
                assert any(fam in f for f in loaded_fonts), f"Font {fam} not loaded: {loaded_fonts}"

            # Verify hero image loaded at native 1344x756
            hero_img = page.evaluate(
                """() => {
                  const im = document.querySelector('.hero-visual-img');
                  return {complete: im.complete, nw: im.naturalWidth, nh: im.naturalHeight, w: im.getAttribute('width'), h: im.getAttribute('height')};
                }"""
            )
            assert hero_img["complete"] and hero_img["nw"] == 1344 and hero_img["nh"] == 756, hero_img
            assert hero_img["w"] == "1344" and hero_img["h"] == "756", hero_img

            # Verify all internal anchors resolve
            for href in page.locator("a[href^='#']").evaluate_all("(els) => els.map(e => e.getAttribute('href'))"):
                assert href and len(href) > 1, f"Empty anchor href: {href}"
                expect(page.locator(href)).to_have_count(1)

            # Check wording in the page, dialog and collapsed <details>
            all_text = page.evaluate(
                "() => document.body.innerText + '\\n' + (document.getElementById('verdict-dialog')?.textContent || '') + '\\n' + (document.querySelector('.assumptions-box')?.textContent || '')"
            )
            for pat in BANNED_TEXT_PATTERNS:
                m = re.search(pat, all_text, re.IGNORECASE)
                assert m is None, f"Banned text pattern matched ({pat}): {m.group(0)!r}"

            # Verify polish facts: Table 3 completeness, 8,0:1 ratio wording, and 17-28 peak formula
            expect(page.locator(".peak-band")).to_contain_text("соотношение 8,0:1")
            assert "доля 8,0:1" not in all_text, "Stale 'доля 8,0:1' wording still present"
            expect(page.locator("#story-paradox")).to_contain_text("12 менеджеров")
            expect(page.locator("#story-paradox")).to_contain_text("118 сообщений/день на менеджера")
            expect(page.locator("#story-paradox")).to_contain_text("1\u00A0086 сообщений в день")
            assumptions_text = page.locator(".assumptions-box").text_content() or ""
            assert "48 × 420 / 176 / 7" in assumptions_text and "7 × 690 / 176" in assumptions_text, assumptions_text

            # Capture desktop hero screenshot
            if screenshots_dir is not None:
                page.screenshot(path=str(screenshots_dir / "desktop-hero.png"))

            # Interactive #1: Period switcher (June / July / August) + Zero-CLS height check
            flow_panel = page.locator("#flow .panel").first
            h_before = flow_panel.bounding_box()["height"]

            page.locator('[data-period-btn="june"]').click()
            expect(page.locator("#kpi-warm-val")).to_have_text("92")
            expect(page.locator("#kpi-hot-val")).to_have_text("9")
            expect(page.locator("#kpi-ratio-val")).to_have_text("10,2")
            expect(page.locator("#period-live-status")).to_have_text(
                "Июнь: 92 тёплых контакта и 9 горячих заявок в день."
            )
            expect(page.locator('[data-period-btn="june"]')).to_have_attribute("aria-pressed", "true")
            assert abs(flow_panel.bounding_box()["height"] - h_before) <= 1.0, "Height shift on period switch (June)"

            page.locator('[data-period-btn="july"]').click()
            expect(page.locator("#kpi-warm-val")).to_have_text("127")
            expect(page.locator("#kpi-hot-val")).to_have_text("14")
            expect(page.locator("#kpi-ratio-val")).to_have_text("9,1")
            expect(page.locator("#kpi-warm-delta")).to_have_text("+38% к июню")
            expect(page.locator("#kpi-hot-delta")).to_have_text("+56% к июню")
            expect(page.locator("#period-live-status")).to_have_text(
                "Июль: 127 тёплых контактов и 14 горячих заявок в день."
            )
            assert abs(flow_panel.bounding_box()["height"] - h_before) <= 1.0, "Height shift on period switch (July)"

            # Keyboard ArrowRight on segmented period switcher moves July -> August
            page.locator('[data-period-btn="july"]').focus()
            page.keyboard.press("ArrowRight")
            expect(page.locator('[data-period-btn="august"]')).to_have_attribute("aria-pressed", "true")
            expect(page.locator("#kpi-warm-val")).to_have_text("176")
            expect(page.locator("#period-live-status")).to_have_text(
                "Август: 176 тёплых контактов и 18 горячих заявок в день."
            )

            # Click SVG month group back to June then August (verify no UA focus ring on mouse click)
            page.locator('[data-chart-period="june"]').click()
            expect(page.locator("#kpi-warm-val")).to_have_text("92")
            page.locator('[data-chart-period="august"]').click()
            expect(page.locator("#kpi-warm-val")).to_have_text("176")
            expect(page.locator("#kpi-hot-val")).to_have_text("18")
            expect(page.locator("#kpi-ratio-val")).to_have_text("9,8")
            expect(page.locator("#kpi-warm-delta")).to_have_text("+91% к июню (+39% к июлю)")
            chart_click_outline = page.evaluate(
                "() => getComputedStyle(document.querySelector('[data-chart-period=\"august\"]')).outlineStyle"
            )
            assert chart_click_outline == "none", f"SVG chart click left UA focus ring: {chart_click_outline}"

            # Keyboard Tab onto SVG month group must display rounded petrol focus-visible stroke
            page.locator('[data-period-btn="august"]').focus()
            page.keyboard.press("Tab")
            chart_kb_focus = page.evaluate(
                """() => {
                  const g = document.activeElement;
                  const bg = g?.querySelector('.chart-month-bg');
                  return {
                    period: g?.getAttribute('data-chart-period'),
                    fv: Boolean(g?.matches(':focus-visible')),
                    stroke: bg ? getComputedStyle(bg).stroke : null,
                  };
                }"""
            )
            assert (
                chart_kb_focus["period"] == "june"
                and chart_kb_focus["fv"]
                and chart_kb_focus["stroke"] == "rgb(15, 92, 102)"
            ), f"SVG chart keyboard focus-visible missing: {chart_kb_focus}"
            page.locator('[data-chart-period="august"]').click()

            if screenshots_dir is not None:
                page.evaluate("() => window.scrollTo(0, document.getElementById('flow').offsetTop - 60)")
                page.wait_for_timeout(120)
                page.screenshot(path=str(screenshots_dir / "desktop-flow.png"))

            # Scrollytelling check: bidirectional readingLine scroll (01 -> 02 -> 03 -> 01 -> 03)
            def scroll_to_chapter(chapter_id: str) -> None:
                page.evaluate(
                    """(cid) => {
                      const el = document.getElementById(cid);
                      const docTop = el.getBoundingClientRect().top + window.scrollY;
                      window.scrollTo(0, Math.max(0, docTop - 140));
                    }""",
                    chapter_id,
                )
                page.wait_for_timeout(160)

            scroll_to_chapter("story-sla")
            expect(page.locator('[data-story-scene="sla"]')).to_have_attribute("aria-hidden", "false")
            expect(page.locator('.story-tab[href="#story-sla"]')).to_have_attribute("aria-current", "step")

            scroll_to_chapter("story-paradox")
            expect(page.locator('[data-story-scene="paradox"]')).to_have_attribute("aria-hidden", "false")
            expect(page.locator('.story-tab[href="#story-paradox"]')).to_have_attribute("aria-current", "step")

            # Scroll back up to verify bidirectional reset to chapter 01
            scroll_to_chapter("story-evening")
            expect(page.locator('[data-story-scene="evening"]')).to_have_attribute("aria-hidden", "false")
            expect(page.locator('.story-tab[href="#story-evening"]')).to_have_attribute("aria-current", "step")

            # Click step pill to switch to chapter 03 for screenshot
            page.locator('.story-tab[href="#story-paradox"]').click()
            page.wait_for_timeout(180)
            expect(page.locator('[data-story-scene="paradox"]')).to_have_attribute("aria-hidden", "false")
            expect(page.locator('.story-tab[href="#story-paradox"]')).to_have_attribute("aria-current", "step")

            # Verify story backdrop image loaded too (may be lazy-loaded on first scroll into #outsource)
            page.wait_for_function(
                "() => { const im = document.querySelector('.story-backdrop-img'); return im && im.complete && im.naturalWidth > 0; }",
                timeout=5000,
            )
            story_img = page.evaluate(
                """() => {
                  const im = document.querySelector('.story-backdrop-img');
                  return {complete: im.complete, nw: im.naturalWidth, nh: im.naturalHeight};
                }"""
            )
            assert story_img["complete"] and story_img["nw"] == 1344 and story_img["nh"] == 756, story_img

            # Scroll to #outsource top and select step 03 for clean full sticky split-screen capture
            page.evaluate("() => window.scrollTo(0, document.getElementById('outsource').offsetTop - 60)")
            page.wait_for_timeout(120)
            page.locator('.story-tab[href="#story-paradox"]').evaluate("el => el.click()")
            page.wait_for_timeout(160)
            if screenshots_dir is not None:
                page.screenshot(path=str(screenshots_dir / "desktop-story.png"))

            # Interactive #2: Funnel toggle (Warm / Hot) + Zero-CLS height check
            funnel_panel = page.locator("#funnel .funnel-summary-stack")
            fh_before = funnel_panel.bounding_box()["height"]

            page.locator('[data-funnel-btn="hot"]').click()
            expect(page.locator("#funnel-svg")).to_have_attribute("data-series", "hot")
            expect(page.locator("#funnel-live-status")).to_have_text(
                "Горячие заявки: 82 диалога, 61 заказ, 43 полные оплаты из 100."
            )
            expect(page.locator("#funnel-svg-desc")).to_have_text(
                "Горячие заявки: 43% полных оплат за 14 дней (≈ 7,7 оплаты/день в августе). Три ступени: 82 диалога, 61 заказ, 43 полные оплаты из 100."
            )
            expect(page.locator('[data-funnel-val="dialog"]')).to_have_text("82")
            expect(page.locator('[data-funnel-val="order"]')).to_have_text("61")
            expect(page.locator('[data-funnel-val="paid"]')).to_have_text("43")
            expect(page.locator("#funnel-cr-val")).to_have_text("43%")
            expect(page.locator("#funnel-cr-val")).to_have_class(re.compile(r"\bis-copper\b"))
            expect(page.locator("#funnel-aug-payments")).to_have_text("≈ 7,7")
            hot_ratio = page.evaluate(
                "() => document.querySelector('[data-funnel-bar=\"paid\"]').getBoundingClientRect().width / document.querySelector('[data-funnel-bar=\"base\"]').getBoundingClientRect().width"
            )
            assert abs(hot_ratio - 0.43) < 0.03, f"Hot paid funnel bar width ratio mismatch: {hot_ratio}"
            assert abs(funnel_panel.bounding_box()["height"] - fh_before) <= 1.0, "Height shift on funnel switch"

            page.locator('[data-funnel-btn="warm"]').click()
            expect(page.locator("#funnel-live-status")).to_have_text(
                "Тёплые контакты: 64 диалога, 18 заказов, 7 полных оплат из 100."
            )
            expect(page.locator("#funnel-svg-desc")).to_have_text(
                "Тёплые контакты: 7% полных оплат за 14 дней (≈ 12,3 оплаты/день в августе). Три ступени: 64 диалога, 18 заказов, 7 полных оплат из 100."
            )
            expect(page.locator('[data-funnel-val="paid"]')).to_have_text("7")
            expect(page.locator("#funnel-cr-val")).to_have_text("7%")
            expect(page.locator("#funnel-cr-val")).to_have_class(re.compile(r"\bis-petrol\b"))
            expect(page.locator("#funnel-aug-payments")).to_have_text("≈ 12,3")
            warm_ratio = page.evaluate(
                "() => document.querySelector('[data-funnel-bar=\"paid\"]').getBoundingClientRect().width / document.querySelector('[data-funnel-bar=\"base\"]').getBoundingClientRect().width"
            )
            assert abs(warm_ratio - 0.07) < 0.02, f"Warm paid funnel bar width ratio mismatch: {warm_ratio}"

            # Interactive #3: Staffing calculator (slider, stepper, presets, 5/2 vs 6/1)
            page.locator("#staffing").scroll_into_view_if_needed()
            page.wait_for_timeout(120)

            page.locator("#shift-slider").fill("4")
            page.locator("#shift-slider").dispatch_event("input")
            expect(page.locator("#shift-slider")).to_have_attribute(
                "aria-valuetext", "4 менеджера в смене, статус Дефицит"
            )

            page.locator("#shift-slider").fill("6")
            page.locator("#shift-slider").dispatch_event("input")
            expect(page.locator("#calc-status-badge")).to_have_text("Дефицит")
            expect(page.locator("#calc-hours-val")).to_have_text("8,00 ч")
            expect(page.locator("#calc-load-pct")).to_have_text("114%")
            expect(page.locator("#staffing-svg")).to_have_attribute("data-status", "deficit")

            page.locator("#shift-inc").click()
            expect(page.locator("#calc-status-badge")).to_have_text("Баланс")
            expect(page.locator("#calc-hours-val")).to_have_text("6,86 ч")
            expect(page.locator("#calc-load-pct")).to_have_text("98%")
            expect(page.locator("#calc-scenario-base")).to_have_text("10 чел.")
            expect(page.locator("#calc-scenario-reserve")).to_have_text("12 чел.")

            page.locator('[data-shift-preset="9"]').click()
            expect(page.locator("#calc-status-badge")).to_have_text("Резерв")
            expect(page.locator("#calc-hours-val")).to_have_text("5,33 ч")
            expect(page.locator("#staffing-svg")).to_have_attribute("data-status", "reserve")

            page.locator('[data-schedule-btn="61"]').click()
            expect(page.locator("#calc-norm-base")).to_have_text("8 чел. (9 при смене 7)")
            expect(page.locator("#calc-norm-reserve")).to_have_text("10 чел.")

            # Reset to default balance 7 on 5/2 for clean screenshot
            page.locator('[data-schedule-btn="52"]').click()
            page.locator('[data-shift-preset="7"]').click()
            page.wait_for_timeout(120)

            if screenshots_dir is not None:
                page.evaluate("() => window.scrollTo(0, document.getElementById('funnel').offsetTop - 70)")
                page.wait_for_timeout(100)
                page.screenshot(path=str(screenshots_dir / "desktop-funnel-calc.png"))
                page.evaluate("() => window.scrollTo(0, document.getElementById('staffing').offsetTop - 60)")
                page.wait_for_timeout(100)
                page.screenshot(path=str(screenshots_dir / "desktop-staffing.png"))

            # Desktop sticky Curtain Footer anchor & focus-not-obscured check
            page.evaluate("() => window.scrollTo(0, 0)")
            page.wait_for_timeout(80)
            page.locator('.topbar-nav a[href="#verdict"]').click()
            page.wait_for_timeout(200)
            curtain_revealed = page.evaluate(
                """() => {
                  const btn = document.querySelector('#verdict [data-open-verdict]');
                  const r = btn.getBoundingClientRect();
                  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                  return hit === btn || (hit && btn.contains(hit));
                }"""
            )
            assert curtain_revealed, "Clicking #verdict in topbar left footer CTA obscured by .main-sheet"

            # Keyboard focus into #verdict from mid-page must also uncover footer CTA
            page.evaluate("() => window.scrollTo(0, 1200)")
            page.wait_for_timeout(80)
            page.locator('#verdict [data-open-verdict]').focus()
            page.wait_for_timeout(120)
            focus_revealed = page.evaluate(
                """() => {
                  const btn = document.querySelector('#verdict [data-open-verdict]');
                  const r = btn.getBoundingClientRect();
                  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                  return hit === btn || (hit && btn.contains(hit));
                }"""
            )
            assert focus_revealed, "Focusing #verdict CTA from mid-page left it obscured under .main-sheet"

            if screenshots_dir is not None:
                page.screenshot(path=str(screenshots_dir / "desktop-footer.png"))

            # Interactive #4: Native <dialog> open, copy-to-clipboard, Escape + backdrop close + focus return
            footer_cta = page.locator("#verdict [data-open-verdict]")
            footer_cta.focus()
            footer_cta.click()
            dialog = page.locator("#verdict-dialog")
            expect(dialog).to_be_visible()
            assert page.evaluate("() => document.getElementById('verdict-dialog').open === true")

            if screenshots_dir is not None:
                page.screenshot(path=str(screenshots_dir / "desktop-dialog.png"))

            page.locator("#copy-verdict-btn").click()
            expect(page.locator("#copy-verdict-status")).to_contain_text("скопирован")
            copied = page.evaluate("() => navigator.clipboard.readText()")
            assert "48 ч/день" in copied and "10 человек в базе" in copied and "ChatGPT" not in copied, copied

            page.keyboard.press("Escape")
            expect(dialog).to_be_hidden()
            assert page.evaluate("() => document.activeElement === document.querySelector('#verdict [data-open-verdict]')"), (
                "Focus did not return to dialog opener on Escape"
            )

            # Verify drag-selecting text inside dialog and releasing outside does NOT close dialog
            footer_cta.click()
            expect(dialog).to_be_visible()
            summary_box = page.locator("#verdict-summary-text").bounding_box()
            page.mouse.move(summary_box["x"] + 20, summary_box["y"] + 20)
            page.mouse.down()
            page.mouse.move(12, 12)
            page.mouse.up()
            expect(dialog).to_be_visible()

            # Verify direct backdrop click closes dialog
            page.mouse.click(12, 12)
            expect(dialog).to_be_hidden()

            # Verify clipboard rejection fallback reveals #copy-fallback-box
            page.evaluate(
                """() => {
                  Object.defineProperty(navigator, 'clipboard', {
                    value: { writeText: () => Promise.reject(new Error('denied')) },
                    configurable: true,
                  });
                }"""
            )
            footer_cta.click()
            page.locator("#copy-verdict-btn").click()
            expect(page.locator("#copy-fallback-box")).to_be_visible()
            assert len(page.locator("#copy-fallback-text").input_value()) > 100
            page.keyboard.press("Escape")
            expect(dialog).to_be_hidden()

            # Verify strict CSP recorded zero violations
            csp_violations = page.evaluate("() => window.__cspViolations || []")
            assert not csp_violations, f"CSP violations detected: {csp_violations}"

            # Verify @media print light-paper contrast (no dark box under dark text)
            page.emulate_media(media="print")
            page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
            page.wait_for_timeout(100)
            print_audit = page.evaluate(
                """() => ({
                  matchPrint: window.matchMedia('print').matches,
                  boxFill: getComputedStyle(document.querySelector('.svg-dark-box')).fill,
                  leadColor: getComputedStyle(document.querySelector('.section-dark .section-lead')).color,
                  stageOverflow: getComputedStyle(document.querySelector('.story-stage')).overflow,
                  stageRadius: getComputedStyle(document.querySelector('.story-stage')).borderTopLeftRadius,
                  sceneCountVisible: [...document.querySelectorAll('.story-scene')].filter(el => parseFloat(getComputedStyle(el).opacity) >= 0.99).length,
                })"""
            )
            assert print_audit["matchPrint"], f"Print media emulation inactive: {print_audit}"
            assert print_audit["boxFill"] == "rgb(245, 246, 244)", f"Print dark box not inverted: {print_audit}"
            assert print_audit["leadColor"] == "rgb(63, 76, 91)", f"Print dark section lead stayed pale: {print_audit}"
            assert print_audit["stageOverflow"] == "visible" and print_audit["stageRadius"] == "0px", (
                f"Print story-stage still clips rounded scene borders: {print_audit}"
            )
            assert print_audit["sceneCountVisible"] == 3, f"Print did not reveal all 3 story scenes: {print_audit}"
            page.emulate_media(media="screen")
            page.wait_for_timeout(50)

            # 2. Responsive sweep across 7 widths + touch target checks
            for w in WIDTHS:
                page.set_viewport_size({"width": w, "height": 800})
                page.wait_for_timeout(60)
                sw = page.evaluate("document.documentElement.scrollWidth")
                assert sw <= w, f"Horizontal overflow at {w}px: scrollWidth={sw}"

            # Check minimum 44px touch targets on primary interactive elements at 360px
            page.set_viewport_size({"width": 360, "height": 800})
            page.evaluate("() => window.scrollTo(0, 0)")
            page.wait_for_timeout(100)
            tiny_controls = page.evaluate(
                """() => {
                  const sels = ['.btn', '.segmented-btn', '.stepper-btn', '.preset-btn', '.story-tab'];
                  const bad = [];
                  for (const sel of sels) {
                    for (const el of document.querySelectorAll(sel)) {
                      const r = el.getBoundingClientRect();
                      if (r.width > 0 && r.height > 0 && r.height < 43.5) {
                        bad.push({sel, text: el.textContent.trim(), h: r.height});
                      }
                    }
                  }
                  return bad;
                }"""
            )
            assert not tiny_controls, f"Touch targets < 44px: {tiny_controls}"

            if screenshots_dir is not None:
                page.screenshot(path=str(screenshots_dir / "mobile-360-top.png"))
                page.screenshot(path=str(screenshots_dir / "mobile-360-full.png"), full_page=True)

            assert not problems, f"Browser/network issues: {problems}"
            ctx.close()

            # 3. URL state: valid deep-link restoration + malicious query injection neutralization
            inj_ctx = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
            inj_page = inj_ctx.new_page()
            inj_errors: list[str] = []
            inj_page.on("pageerror", lambda exc: inj_errors.append(str(exc)))
            inj_page.on("console", lambda m: inj_errors.append(m.text) if m.type == "error" else None)

            valid_deep = f"{url}?period=june&funnel=hot&shift=9&schedule=61"
            assert inj_page.goto(valid_deep, wait_until="networkidle").ok
            expect(inj_page.locator("#kpi-warm-val")).to_have_text("92")
            expect(inj_page.locator("#funnel-cr-val")).to_have_text("43%")
            expect(inj_page.locator("#calc-shift-count")).to_have_text("9")
            expect(inj_page.locator("#calc-status-badge")).to_have_text("Резерв")
            expect(inj_page.locator('[data-schedule-btn="61"]')).to_have_attribute("aria-pressed", "true")

            malicious_url = (
                f"{url}?period=%3Cscript%3Ealert(1)%3C/script%3E&funnel=toString&shift=999&schedule=__proto__&x=1"
            )
            assert inj_page.goto(malicious_url, wait_until="networkidle").ok
            expect(inj_page.locator("#kpi-warm-val")).to_have_text("176")
            expect(inj_page.locator("#funnel-cr-val")).to_have_text("7%")
            expect(inj_page.locator("#calc-shift-count")).to_have_text("7")
            expect(inj_page.locator("#calc-status-badge")).to_have_text("Баланс")
            sanitized_search = inj_page.evaluate("window.location.search")
            assert sanitized_search == "?period=august&funnel=warm&shift=7&schedule=52", sanitized_search
            assert not inj_errors, f"Errors on URL query tests: {inj_errors}"
            inj_ctx.close()

            # 4. JS-disabled progressive enhancement verification (all 3 story charts + #verdict anchor!)
            nojs_ctx = browser.new_context(
                java_script_enabled=False,
                viewport={"width": 1440, "height": 900},
                reduced_motion="reduce",
            )
            nojs_page = nojs_ctx.new_page()
            assert nojs_page.goto(url, wait_until="load").ok
            for heading_id in (
                "#hero-heading",
                "#flow-heading",
                "#outsource-heading",
                "#funnel-heading",
                "#staffing-heading",
                "#verdict-heading",
            ):
                loc = nojs_page.locator(heading_id)
                expect(loc).to_be_visible()
                opacity = float(loc.evaluate("el => getComputedStyle(el).opacity"))
                assert opacity >= 0.99, f"Heading {heading_id} faded out without JS: {opacity}"
            visible_scenes = nojs_page.evaluate(
                "() => [...document.querySelectorAll('.story-scene')].filter(s => parseFloat(getComputedStyle(s).opacity) >= 0.99 && s.getBoundingClientRect().height > 100).length"
            )
            assert visible_scenes == 3, f"Expected all 3 story charts visible without JS, got {visible_scenes}"
            assert nojs_page.evaluate("document.documentElement.scrollWidth <= 1440")
            assert nojs_page.locator('.hero-actions [data-open-verdict]').get_attribute("href") == "#verdict"
            nojs_page.locator('.hero-actions [data-open-verdict]').click()
            nojs_page.wait_for_timeout(120)
            nojs_verdict_reached = nojs_page.evaluate(
                """() => {
                  const v = document.getElementById('verdict');
                  const ms = document.querySelector('.main-sheet');
                  const vr = v.getBoundingClientRect();
                  const mr = ms.getBoundingClientRect();
                  return window.scrollY > 2000 && vr.top >= mr.bottom - 2 && vr.top < window.innerHeight;
                }"""
            )
            assert nojs_verdict_reached, "JS-off Hero CTA #verdict did not scroll cleanly to #verdict"
            nojs_page.set_viewport_size({"width": 360, "height": 800})
            assert nojs_page.evaluate("document.documentElement.scrollWidth <= 360")
            nojs_ctx.close()

            # 5. Normal-motion IntersectionObserver reveal check (no stuck hidden headings)
            motion_ctx = browser.new_context(
                viewport={"width": 1440, "height": 900}, reduced_motion="no-preference"
            )
            motion_page = motion_ctx.new_page()
            assert motion_page.goto(url, wait_until="networkidle").ok
            for sec_id in ("flow", "outsource", "funnel", "staffing", "verdict"):
                motion_page.locator(f"#{sec_id}").scroll_into_view_if_needed()
                motion_page.wait_for_timeout(120)
            motion_page.wait_for_timeout(750)
            stuck = motion_page.evaluate(
                """() => {
                  const out = [];
                  for (const el of document.querySelectorAll('[data-reveal]')) {
                    if (!el.classList.contains('is-revealed')) out.push(el.textContent.trim().slice(0, 40));
                    for (const sp of el.querySelectorAll('.mask-line > span')) {
                      if (parseFloat(getComputedStyle(sp).opacity) < 0.99) {
                        out.push('faded:' + sp.textContent.trim().slice(0, 40));
                      }
                    }
                  }
                  return out;
                }"""
            )
            assert not stuck, f"Reveal headings stuck hidden under normal motion: {stuck}"
            motion_ctx.close()

            print(
                f"QA PASS ({url}): 0 errors, 0 external requests, 3 fonts loaded, 2 WebP 1344x756, "
                f"4 interactives + scrollytelling + Zero-CLS + clipboard + Escape focus restore, "
                f"7 widths (320-1440px), malicious query neutralized, JS-off readable, normal-motion reveals verified."
            )
        finally:
            browser.close()


def main():
    parser = argparse.ArgumentParser(description="Playwright QA check for NovaSkill report")
    parser.add_argument("url", nargs="?", default=None, help="Target URL (default: ephemeral local HTTP server)")
    parser.add_argument("--screenshots", type=pathlib.Path, default=None, help="Directory to save QA screenshots")
    args = parser.parse_args()

    repo_root = pathlib.Path(__file__).resolve().parent.parent
    check_static_source_hygiene(repo_root)

    if args.url:
        run_qa(args.url, args.screenshots)
        return

    server, local_url = start_local_server(repo_root)
    try:
        run_qa(local_url, args.screenshots)
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
