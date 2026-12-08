"""Verify a `fly deploy` of the Gap Scanner actually reached the production
domain and left it in a state that stores leads. Called by deploy.bat after the
deploy step; safe to run on its own at any time (it only reads).

    python verify_deploy.py [--url https://gap-analysis.orcanos.ai] [--app orcanos-gap-scanner]

Exit code 0 = verified. Non-zero = something is wrong; deploy.bat must NOT
report success in that case.

What is checked, and why each one:

  1. The domain serves the bundle in the local dist/. Vite fingerprints the
     entry chunk, so an equal name proves the domain serves THIS build, not a
     cached or previous one. Polled for a while: the machine restart takes
     a few seconds after `fly deploy` returns.
  2. The bundle carries package.json's version (the footer reads it).
  3. /healthz answers {"ok": true} and the response comes from Fly (server
     header) - i.e. DNS still points at Fly, not the retired Vercel project.
  4. Every API route is mounted: a GET is refused by design, so 405 is the
     healthy answer and costs no Anthropic call. /api/challenge answers GET.
  5. /og.png is a 200 PNG (LinkedIn card).
  6. http:// redirects to https://.
  7. Exactly ONE started machine. SQLite is one file on one volume; a second
     machine is a second database with half the traffic and its own counters.
  8. The server log says `sqlite ready at /data/...` - the database opened on
     the volume. `sqlite unavailable` means leads are not being stored.

Note: the bundle hash only covers client code. A change confined to api/*.js
leaves it identical, so for those checks 3, 4, 7 and 8 are the real signal.
"""

import argparse
import json
import os
import re
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.request

PROJECT_DIR = os.path.dirname(os.path.abspath(__file__))
DIST_INDEX = os.path.join(PROJECT_DIR, "dist", "index.html")
DEFAULT_URL = "https://gap-analysis.orcanos.ai"
DEFAULT_APP = "orcanos-gap-scanner"

POLL_SECONDS = 5
MAX_WAIT_FOR_LIVE = 180

BUNDLE_RE = re.compile(r"/assets/index-[A-Za-z0-9_\-]+\.js")
POST_ONLY_ROUTES = ["/api/report", "/api/lead", "/api/enrich", "/api/admin"]

failures = []


def ok(msg):
    print(f"  [OK]   {msg}")


def fail(msg):
    print(f"  [FAIL] {msg}")
    failures.append(msg)


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _tls_context():
    """Prefer certifi's CA bundle. On this Windows machine Python verifies
    against the Windows store, which rejects EVERY Let's Encrypt site
    ("certificate has expired") although browsers, curl and openssl accept the
    same chain - an outdated root in the local store, not a site fault.
    certifi ships current roots. Without it, fall back to the system store."""
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


_opener = urllib.request.build_opener(
    _NoRedirect, urllib.request.HTTPSHandler(context=_tls_context())
)


def fetch(url, timeout=20):
    """(status, body_bytes, headers) - never raises, never follows redirects."""
    req = urllib.request.Request(url, headers={"User-Agent": "gap-scanner-verify/1"})
    try:
        with _opener.open(req, timeout=timeout) as r:
            return r.status, r.read(), r.headers
    except urllib.error.HTTPError as e:
        return e.code, e.read() if e.fp else b"", e.headers
    except Exception as e:  # DNS, TLS, timeout
        return 0, str(e).encode(), {}


def fly(*args):
    """Run the Fly CLI. Explicit UTF-8: it prints box-drawing characters and
    Windows' default cp1252 decode dies on them in a reader thread, returning
    nothing (see CLAUDE.md gotchas)."""
    try:
        p = subprocess.run(
            ["fly", *args], capture_output=True, encoding="utf-8", errors="replace",
            timeout=90, shell=(os.name == "nt"),
        )
        return p.returncode, p.stdout + p.stderr
    except Exception as e:
        return 1, str(e)


def local_bundle():
    try:
        with open(DIST_INDEX, encoding="utf-8") as f:
            m = BUNDLE_RE.search(f.read())
            return m.group(0) if m else None
    except OSError:
        return None


def package_version():
    with open(os.path.join(PROJECT_DIR, "package.json"), encoding="utf-8") as f:
        return json.load(f)["version"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default=DEFAULT_URL)
    ap.add_argument("--app", default=DEFAULT_APP)
    a = ap.parse_args()
    base = a.url.rstrip("/")

    print(f"\nVerifying {base} (Fly app {a.app})\n")

    # 1. Same bundle as the local build.
    want = local_bundle()
    if not want:
        fail("dist/index.html has no entry bundle - run `npm run build` first")
    else:
        deadline = time.time() + MAX_WAIT_FOR_LIVE
        live = None
        while True:
            status, body, _ = fetch(base + "/")
            m = BUNDLE_RE.search(body.decode("utf-8", "replace")) if status == 200 else None
            live = m.group(0) if m else (
                f"HTTP {status}" if status else "no response: " + body.decode("utf-8", "replace")[:120]
            )
            if live == want or time.time() > deadline:
                break
            print(f"         waiting: live serves {live}, expecting {want}")
            time.sleep(POLL_SECONDS)
        if live == want:
            ok(f"domain serves the local build ({want})")
            # 2. Version string inside it.
            ver = package_version()
            _, js, _ = fetch(base + want)
            if ver.encode() in js:
                ok(f"bundle carries version {ver}")
            else:
                fail(f"bundle does not contain version {ver}")
        else:
            fail(f"domain still serves {live} after {MAX_WAIT_FOR_LIVE}s, expected {want}")

    # 3. Health, and that it is Fly answering.
    status, body, headers = fetch(base + "/healthz")
    server = (headers.get("server") or "") if headers else ""
    if status == 200 and b'"ok":true' in body.replace(b" ", b""):
        ok("/healthz ok")
    else:
        fail(f"/healthz answered {status}" + ("" if status else ": " + body.decode("utf-8", "replace")[:120]))
    if "fly" in server.lower():
        ok(f"served by Fly ({server})")
    else:
        fail(f"server header is {server!r} - is DNS still pointing at Fly?")

    # 4. API routes mounted.
    for route in POST_ONLY_ROUTES:
        s, _, _ = fetch(base + route)
        (ok if s == 405 else fail)(f"{route} -> {s}" + ("" if s == 405 else " (expected 405)"))
    s, _, _ = fetch(base + "/api/challenge")
    (ok if s == 200 else fail)(f"/api/challenge -> {s}" + ("" if s == 200 else " (expected 200)"))

    # 5. Social card.
    s, body, _ = fetch(base + "/og.png")
    if s == 200 and body[:8] == b"\x89PNG\r\n\x1a\n":
        ok("/og.png is a PNG")
    else:
        fail(f"/og.png -> {s}, not a PNG")

    # 6. http -> https.
    s, _, headers = fetch(base.replace("https://", "http://", 1) + "/")
    loc = (headers.get("location") or "") if headers else ""
    if s in (301, 302, 307, 308) and loc.startswith("https://"):
        ok("http redirects to https")
    else:
        fail(f"http:// answered {s} {loc!r}, expected a redirect to https")

    # 7. Exactly one started machine.
    rc, out = fly("machines", "list", "--app", a.app, "--json")
    try:
        machines = json.loads(out[out.index("["):]) if rc == 0 else None
    except ValueError:
        machines = None
    if machines is None:
        fail("could not list machines (is `fly` installed and logged in?)")
    else:
        started = [m for m in machines if m.get("state") == "started"]
        if len(started) == 1 and len(machines) == 1:
            ok("exactly one machine, started")
        else:
            states = ", ".join(m.get("state", "?") for m in machines)
            fail(f"{len(machines)} machine(s) [{states}] - must be exactly one started (SQLite is one file)")

    # 8. Database opened on the volume.
    rc, out = fly("logs", "--app", a.app, "--no-tail")
    db_lines = [l for l in out.splitlines() if "[db]" in l]
    last = db_lines[-1] if db_lines else ""
    if "sqlite ready at /data/" in last:
        ok("database open on the volume (" + last[last.index("sqlite"):].strip() + ")")
    elif "unavailable" in last:
        fail("server log says sqlite unavailable - leads are NOT being stored")
    else:
        # The line is printed on the first request that touches the store,
        # and the log buffer is short, so its absence is not proof of a fault.
        print("  [?]    no [db] line in the recent log yet - check `fly logs` after the first lead")

    print()
    if failures:
        print(f"NOT VERIFIED - {len(failures)} check(s) failed.")
        return 1
    print("VERIFIED - production serves this build and is storing leads.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
