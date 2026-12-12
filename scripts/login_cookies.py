"""Open Chrome login windows; save storage_state once the session cookie appears (no Enter needed).
usage: scripts/login_cookies.py chatgpt:chatgpt claude:gh_claude_01   (engine:output-name)"""
# export_cookies.py와 같지만 Enter 없이 세션 쿠키가 생기면 저장하고, 계정 여러 개를 한 번에 연다. 출력: data/cookies/<name>.json
import json, sys, tempfile, time
from pathlib import Path
from playwright.sync_api import sync_playwright

ENGINES = {
    "chatgpt": ("https://chatgpt.com/auth/login", ("chatgpt.com", "openai.com"), "__Secure-next-auth.session-token"),
    "claude": ("https://claude.ai/login", ("claude.ai", "anthropic.com"), "sessionKey"),
}
OUT = Path(__file__).resolve().parent.parent / "data" / "cookies"
OUT.mkdir(exist_ok=True, mode=0o700)


def keep(c, domains):
    host = c["domain"].lstrip(".")
    return any(host == d or host.endswith("." + d) for d in domains)


with sync_playwright() as pw:
    open_ = {}
    for spec in sys.argv[1:]:
        engine, name = spec.split(":")
        url, domains, marker = ENGINES[engine]
        ctx = pw.chromium.launch_persistent_context(
            tempfile.mkdtemp(prefix=f"login-{name}-"), channel="chrome", headless=False,
            viewport={"width": 1280, "height": 900}, args=["--disable-blink-features=AutomationControlled"],
            ignore_default_args=["--enable-automation"])
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(url)
        open_[name] = (ctx, domains, marker, None)
        print(f"[{name}] window open: log in", flush=True)
    deadline = time.time() + 30 * 60
    while open_ and time.time() < deadline:
        time.sleep(3)
        for name, (ctx, domains, marker, seen) in list(open_.items()):
            try:
                has = any(c["name"] == marker or c["name"].startswith(marker + ".") for c in ctx.cookies())
            except Exception:
                print(f"[{name}] window closed before login", flush=True); del open_[name]; continue
            if has and seen is None:
                open_[name] = (ctx, domains, marker, time.time())  # let the app finish setting cookies
            elif has and time.time() - seen > 15:
                state = ctx.storage_state()
                state["cookies"] = [c for c in state["cookies"] if keep(c, domains)]
                state["origins"] = [o for o in state.get("origins", []) if any(d in o["origin"] for d in domains)]
                p = OUT / f"{name}.json"
                p.write_text(json.dumps(state, ensure_ascii=False)); p.chmod(0o600)
                print(f"[{name}] saved {p} ({len(state['cookies'])} cookies)", flush=True)
                ctx.close(); del open_[name]
    for name in open_:
        print(f"[{name}] timed out", flush=True)
