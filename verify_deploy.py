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

# Public domains to prefer, best first. gap-analysis.orcanos.ai is the one
# actually serving the project today; gapscanner.orcanos.com is what index.html
# advertises as canonical and og:url but does not resolve yet, so it is listed
# first and simply skipped until its DNS exists.
PUBLIC_DOMAINS = [
    "https://gapscanner.orcanos.com",
    "https://gap-analysis.orcanos.ai",
]
DIST_INDEX = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dist", "index.html")
PROJECT_DIR = os.path.dirname(os.path.abspath(__file__))

POLL_SECONDS = 6
MAX_WAIT_FOR_LIVE = 300          # how long to wait for the new bundle to be served

BUNDLE_RE = re.compile(r"/assets/index-[A-Za-z0-9_\-]+\.js")

# Routes that must exist in production. A GET is rejected by design, so 405 is
# the healthy answer -- it proves the function is deployed without spending an
# Anthropic call. 404 means the route is missing.
API_ROUTES = ["/api/report", "/api/lead", "/api/enrich"]


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Do not follow redirects.

    A deployment with Vercel Authentication enabled answers 302 to
    vercel.com/sso-api. Following that lands on a login page that returns 200
    with no bundle in it, which looks exactly like a broken deploy. Seeing the
    302 is what lets us name the real cause.
    """

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


_opener = urllib.request.build_opener(_NoRedirect)


def fetch(url, method="GET", timeout=20):
    """Return (status, body_text, headers) without raising and without redirecting."""
    req = urllib.request.Request(url, method=method, headers={"User-Agent": "gap-scanner-deploy-check"})
    try:
        with _opener.open(req, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", "replace"), dict(resp.headers)
    except urllib.error.HTTPError as e:
        try:
            body = e.read().decode("utf-8", "replace")
        except OSError:
            body = ""
        return e.code, body, dict(e.headers)
    except (urllib.error.URLError, http.client.HTTPException, OSError, TimeoutError):
        return None, "", {}


def is_protected(status, headers):
    """True if the response is Vercel's deployment-protection SSO gate."""
    if status in (401, 403):
        return True
    if status in (302, 307):
        return "vercel.com/sso" in (headers.get("Location") or "")
    return False


def host_resolves(url):
    host = urllib.parse.urlparse(url).hostname
    try:
        socket.getaddrinfo(host, 443)
        return True
    except OSError:
        return False


def vercel(cmd, timeout=90):
    """Run a Vercel CLI command in this project, returning stdout (never raises)."""
    try:
        r = subprocess.run(
            "vercel " + cmd,
            capture_output=True, text=True, shell=True, cwd=PROJECT_DIR, timeout=timeout,
            # The CLI prints box-drawing characters. Without this, Python decodes
            # its output as cp1252 on Windows and dies on the first one.
            encoding="utf-8", errors="replace",
        )
    except (OSError, subprocess.SubprocessError):
        return ""
    # The CLI writes progress to stderr and the payload to stdout, but `inspect`
    # puts everything on stderr, so both are needed.
    return (r.stdout or "") + "\n" + (r.stderr or "")


def latest_prod_deployment():
    """Hostname of the latest READY production deployment, or None."""
    out = vercel("ls --environment production --status READY -F json --yes")
    # The CLI has changed this payload shape before, so try JSON first and fall
    # back to scraping the first deployment host out of the raw output.
    try:
        data = json.loads(out.strip().split("\n")[0]) if out.strip().startswith("{") else json.loads(out)
        items = data.get("deployments") if isinstance(data, dict) else data
        if isinstance(items, list) and items and isinstance(items[0], dict):
            url = items[0].get("url")
            if url:
                return url if url.startswith("http") else "https://" + url
    except (json.JSONDecodeError, AttributeError, TypeError, IndexError):
        pass
    match = re.search(r"https?://[A-Za-z0-9._\-]+\.vercel\.app", out)
    if match:
        return match.group(0)
    match = re.search(r"\b[A-Za-z0-9._\-]+\.vercel\.app", out)
    return "https://" + match.group(0) if match else None


def aliases_of(deployment_url):
    """Alias URLs pointing at that deployment, shortest hostname first.

    The per-deployment URL is the one Vercel protects; its aliases are usually
    public, so they are the better verification target.
    """
    host = urllib.parse.urlparse(deployment_url).hostname or deployment_url
    out = vercel(f"inspect {host}")
    found = re.findall(r"https://[A-Za-z0-9._\-]+\.(?:vercel\.app|[A-Za-z]{2,})\b", out)
    seen, aliases = set(), []
    for url in found:
        h = urllib.parse.urlparse(url).hostname or ""
        if not h or h == host or h in seen or "vercel.com" in h:
            continue
        seen.add(h)
        aliases.append(url)
    return sorted(aliases, key=lambda u: len(u))


_base = None


def prod_base(explicit=None, verbose=False):
    """Resolved once per run: a reachable host to verify against, or None.

    Order: --url, the custom domain, the deployment's aliases, then the
    deployment URL itself. Anything sitting behind deployment protection is
    skipped, because it can never be checked unauthenticated.
    """
    global _base
    if _base:
        return _base

    if explicit:
        _base = explicit.rstrip("/")
        return _base

    candidates = [d for d in PUBLIC_DOMAINS if host_resolves(d)]

    deployment = latest_prod_deployment()
    if deployment:
        candidates.extend(aliases_of(deployment))
        candidates.append(deployment.rstrip("/"))

    protected = []
    for url in candidates:
        status, _, headers = fetch(url + "/")
        if status == 200:
            _base = url.rstrip("/")
            return _base
        if is_protected(status, headers):
            protected.append(url)
        if verbose:
            print(f"  (skipping {url} -> {status}{' protected' if is_protected(status, headers) else ''})")

    if protected:
        print("\n*** Every candidate URL is behind Vercel deployment protection: ***")
        for url in protected:
            print(f"***   {url} ***")
        print("*** Turn it off in Vercel -> Settings -> Deployment Protection, ***")
        print("*** or verify a public alias with:  --url <alias> ***")

    return None


def live_state(explicit=None):
    """(bundle, status) for the host under verification."""
    base = prod_base(explicit)
    if not base:
        return None, None
    status, body, headers = fetch(base + "/?deploycheck=1")
    if status != 200:
        return None, f"HTTP {status}{' (protected)' if is_protected(status, headers) else ''}"
    match = BUNDLE_RE.search(body)
    return (match.group(0) if match else None), "HTTP 200 (no bundle found in HTML)"


def live_bundle(explicit=None):
    """The entry bundle production is currently serving, or None."""
    return live_state(explicit)[0]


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
        # prod_base has already explained a protection wall if that was the
        # cause; this covers "nothing reachable at all".
        print("\n*** WARNING: no reachable production URL to verify. ***")
        print(f"*** None of {', '.join(PUBLIC_DOMAINS)} answered, and no alias ***")
        print("*** of the latest production deployment answered 200 either. ***")
        print("*** Check `vercel ls` and Vercel -> Settings -> Domains, ***")
        print("*** or re-run with:  python verify_deploy.py --url <url> ***")
        return 1

    print(f"\n=== Verifying deploy at {base} ===")
    if not explicit and base not in PUBLIC_DOMAINS:
        print(f"(note: {PUBLIC_DOMAINS[0]} is not reachable - checking this URL instead)")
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
    why = None
    ok = False
    while waited < MAX_WAIT_FOR_LIVE:
        current, why = live_state(explicit)
        if current:
            # Either it matches what we just built, or it simply changed --
            # both mean new code is live. The hash can legitimately differ from
            # the local one because Vercel runs its own build.
            if (expected and current == expected) or (before and current != before):
                ok = True
                break
        time.sleep(POLL_SECONDS)
        waited += POLL_SECONDS
        print(f"  ...serving {current or why} ({waited}s)")

    if not current:
        print(f"\n*** WARNING: {base} is not serving the app. ***")
        print(f"*** Last response: {why} ***")
        if why and "protected" in why:
            print("*** That is Vercel deployment protection, not a failed deploy. ***")
            print("*** Turn it off in Vercel -> Settings -> Deployment Protection, ***")
            print("*** or point this at a public alias with:  --url <alias> ***")
        else:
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
        status, _, headers = fetch(base + route)
        if status == 404 or status is None:
            failures.append(f"{route} -> {status} (route missing)")
            print(f"  [FAIL] {route} -> {status}")
        elif is_protected(status, headers):
            # Protection answers before the function runs, so this proves
            # nothing either way -- do not count it as healthy.
            failures.append(f"{route} -> {status} (behind deployment protection, not verified)")
            print(f"  [??]   {route} -> {status} (deployment protection, cannot verify)")
        else:
            print(f"  [OK]   {route} -> {status} (expected 405 for GET)")

    # --- The spam check must be able to hand out a challenge ---------------
    # Unlike the three routes above, a GET here is the real thing: no browser
    # can post anywhere without one, so a 404 or a 500 takes the whole tool
    # down. It costs nothing to serve and spends no Anthropic call.
    status, body_txt, headers = fetch(base + "/api/challenge")
    if status == 200 and '"ok"' in (body_txt or ""):
        disabled = '"disabled"' in body_txt
        note = " (issuing, but NOT ENFORCED - no secret configured)" if disabled else ""
        print(f"  [OK]   /api/challenge -> 200{note}")
        if disabled:
            failures.append("/api/challenge -> 200 but the spam check is not enforced")
    elif is_protected(status, headers):
        failures.append(f"/api/challenge -> {status} (behind deployment protection, not verified)")
        print(f"  [??]   /api/challenge -> {status} (deployment protection, cannot verify)")
    else:
        failures.append(f"/api/challenge -> {status} (spam check cannot issue)")
        print(f"  [FAIL] /api/challenge -> {status}")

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
