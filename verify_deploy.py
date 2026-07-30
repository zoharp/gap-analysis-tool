"""Verify a `vercel --prod` deploy of the Gap Scanner actually reached the
production domain. Called by deploy.bat around the deploy step -- do not run
this standalone unless you know what you're doing.

Two modes:

    python verify_deploy.py --snapshot
        Prints the JS bundle name production is serving right now (or the word
        UNKNOWN). deploy.bat captures this *before* deploying.

    python verify_deploy.py --before <bundle-name>
        Waits for production to serve a different bundle than that one, then
        checks the API routes and the social card. Exit code 0 = verified
        deploy. Non-zero = the deploy did not land; deploy.bat must NOT report
        success in that case.

Both modes take an optional `--url <base>` to check a specific deployment
instead of letting the script work out the production URL.

Why the bundle name: Vite fingerprints the entry chunk with a content hash, so
"/assets/index-DvQ39A2I.js" changing is proof the CDN is serving new code and
not a cached old build. A push or a green build alone does not prove that.

Which host gets checked: the custom domain if it resolves, otherwise the latest
production deployment URL from the Vercel CLI. The custom domain is not wired up
yet, so do not hardcode it as the only target.
"""

import http.client
import json
import os
import re
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

CUSTOM_DOMAIN = "https://gapscanner.orcanos.com"
DIST_INDEX = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dist", "index.html")
PROJECT_DIR = os.path.dirname(os.path.abspath(__file__))

POLL_SECONDS = 6
MAX_WAIT_FOR_LIVE = 300          # how long to wait for the new bundle to be served

BUNDLE_RE = re.compile(r"/assets/index-[A-Za-z0-9_\-]+\.js")

# Routes that must exist in production. A GET is rejected by design, so 405 is
# the healthy answer -- it proves the function is deployed without spending an
# Anthropic call. 404 means the route is missing.
API_ROUTES = ["/api/report", "/api/lead", "/api/enrich"]


def fetch(url, method="GET", timeout=20):
    """Return (status, body_text, headers) without raising on 4xx/5xx."""
    req = urllib.request.Request(url, method=method, headers={"User-Agent": "gap-scanner-deploy-check"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", "replace"), dict(resp.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace"), dict(e.headers)
    except (urllib.error.URLError, http.client.HTTPException, OSError, TimeoutError):
        return None, "", {}


def host_resolves(url):
    host = urllib.parse.urlparse(url).hostname
    try:
        socket.getaddrinfo(host, 443)
        return True
    except OSError:
        return False


def vercel_prod_url():
    """Latest READY production deployment URL according to the Vercel CLI."""
    try:
        r = subprocess.run(
            "vercel ls --environment production --status READY -F json --yes",
            capture_output=True, text=True, shell=True, cwd=PROJECT_DIR, timeout=90,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    out = r.stdout or ""
    # The CLI has changed this payload shape before, so try JSON first and fall
    # back to scraping the first deployment host out of the raw output.
    try:
        data = json.loads(out)
        items = data.get("deployments") if isinstance(data, dict) else data
        if isinstance(items, list) and items:
            url = items[0].get("url") if isinstance(items[0], dict) else None
            if url:
                return url if url.startswith("http") else "https://" + url
    except (json.JSONDecodeError, AttributeError, TypeError):
        pass
    match = re.search(r"https://[A-Za-z0-9._\-]+\.vercel\.app", out)
    return match.group(0) if match else None


_base = None


def prod_base(explicit=None):
    """Resolved once per run: the host to verify against, or None."""
    global _base
    if _base:
        return _base
    _base = (explicit or "").rstrip("/") or None
    if not _base and host_resolves(CUSTOM_DOMAIN):
        _base = CUSTOM_DOMAIN
    if not _base:
        _base = vercel_prod_url()
    return _base


def live_bundle(explicit=None):
    """The entry bundle production is currently serving, or None."""
    base = prod_base(explicit)
    if not base:
        return None
    status, body, _ = fetch(base + "/?deploycheck=1")
    if status != 200:
        return None
    match = BUNDLE_RE.search(body)
    return match.group(0) if match else None


def local_bundle():
    """The entry bundle the local `npm run build` produced, or None."""
    try:
        with open(DIST_INDEX, "r", encoding="utf-8") as fh:
            match = BUNDLE_RE.search(fh.read())
            return match.group(0) if match else None
    except OSError:
        return None


def snapshot(explicit=None):
    print(live_bundle(explicit) or "UNKNOWN")
    return 0


def verify(before, explicit=None):
    base = prod_base(explicit)
    if not base:
        print("\n*** WARNING: could not work out which URL to verify. ***")
        print(f"*** {CUSTOM_DOMAIN} does not resolve and the Vercel CLI ***")
        print("*** reported no ready production deployment. ***")
        print("*** Check `vercel ls` and Vercel -> Settings -> Domains, ***")
        print("*** or re-run with:  python verify_deploy.py --url <url> ***")
        return 1

    print(f"\n=== Verifying deploy at {base} ===")
    if not explicit and base != CUSTOM_DOMAIN:
        print(f"(note: {CUSTOM_DOMAIN} is not resolving - checking the Vercel URL instead)")
    expected = local_bundle()

    # Tolerate a mangled `before` value: cmd/shell quoting can prefix it with a
    # path, so keep only the bundle part if one is in there.
    if before:
        match = BUNDLE_RE.search(before)
        if match:
            before = match.group(0)
    print(f"Bundle before deploy: {before or 'UNKNOWN'}")
    print(f"Bundle built locally: {expected or 'UNKNOWN (dist/ missing - run npm run build)'}")

    print(f"Waiting up to {MAX_WAIT_FOR_LIVE}s for production to serve the new build...")
    waited = 0
    current = None
    ok = False
    while waited < MAX_WAIT_FOR_LIVE:
        current = live_bundle()
        if current:
            # Either it matches what we just built, or it simply changed --
            # both mean new code is live. The hash can legitimately differ from
            # the local one because Vercel runs its own build.
            if (expected and current == expected) or (before and before != "UNKNOWN" and current != before):
                ok = True
                break
        time.sleep(POLL_SECONDS)
        waited += POLL_SECONDS
        print(f"  ...serving {current or 'no response'} ({waited}s)")

    if not current:
        print("\n*** WARNING: production did not answer at all. ***")
        print(f"*** {base} is down or the domain is not pointed at this project. ***")
        print("*** Check Vercel -> Deployments and Vercel -> Settings -> Domains. ***")
        return 1

    if not ok:
        if before and current == before:
            print("\n*** WARNING: production is still serving the same bundle. ***")
            print("*** The deploy did not land, or it built the same source. ***")
            print("*** If you deployed with no code change this is expected. ***")
        else:
            print("\n*** NOTE: live bundle does not match the local build. ***")
            print("*** Vercel builds independently, so a different hash is not ***")
            print("*** proof of failure -- but confirm the deployment in Vercel. ***")
        print(f"*** Live: {current} ***")
        return 1

    if before and current == before:
        # Same hash as before the deploy, but it matches what we just built, so
        # production is serving this source. Only the client bundle is hashed --
        # api/*.js runs as functions and is not covered by it, so a change only
        # under api/ looks identical here. The `vercel --prod` exit code is what
        # covers that side.
        print(f"Bundle unchanged but matches the local build: {current}")
        print("(client code is in sync; api/ changes are covered by the deploy step, not this hash)")
    else:
        print(f"New build is live: {current}")

    # --- Serverless routes must exist -------------------------------------
    failures = []
    for route in API_ROUTES:
        status, _, _ = fetch(base + route)
        if status == 404 or status is None:
            failures.append(f"{route} -> {status} (route missing)")
            print(f"  [FAIL] {route} -> {status}")
        else:
            print(f"  [OK]   {route} -> {status} (expected 405 for GET)")

    # --- Social card ------------------------------------------------------
    status, _, headers = fetch(base + "/og.png")
    ctype = (headers.get("Content-Type") or "").lower()
    if status == 200 and "image/png" in ctype:
        print("  [OK]   /og.png -> 200 image/png")
    else:
        failures.append(f"/og.png -> {status} {ctype}")
        print(f"  [FAIL] /og.png -> {status} {ctype}")

    if failures:
        print("\n*** DEPLOY IS LIVE BUT SOME CHECKS FAILED: ***")
        for f in failures:
            print(f"***   {f} ***")
        return 1

    print("\n=== Deploy verified: new bundle live, API routes and social card OK. ===")
    print("Note: ANTHROPIC_API_KEY is not checked here (that would spend a real")
    print("report). If /api/report errors in production, confirm the key is set")
    print("in Vercel -> Settings -> Environment Variables.")
    return 0


def main():
    args = sys.argv[1:]
    before = None
    explicit = None
    want_snapshot = False

    i = 0
    while i < len(args):
        a = args[i]
        if a == "--snapshot":
            want_snapshot = True
        elif a == "--before" and i + 1 < len(args):
            i += 1
            before = args[i].strip() or None
        elif a == "--url" and i + 1 < len(args):
            i += 1
            explicit = args[i].strip() or None
        i += 1

    if before == "UNKNOWN":
        before = None

    if want_snapshot:
        return snapshot(explicit)
    return verify(before, explicit)


if __name__ == "__main__":
    sys.exit(main())
