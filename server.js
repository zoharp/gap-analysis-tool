// ─────────────────────────────────────────────────────────────────────────────
// The production server: one Node process that serves the built UI (dist/) and
// the /api routes. Replaces Vercel, because the lead store is now a SQLite file
// and a file needs a long-lived process on a disk that persists (a Fly volume).
//
//   npm run build && npm start        → http://localhost:3000
//
// The handlers in api/*.js are unchanged Vercel-style functions. This file gives
// them the two conveniences Vercel used to: `req.body` (JSON parsed when the
// content type says so) and `res.status(n).json(obj)`. Files starting with "_"
// are helpers, never routes — the same convention Vercel used.
//
// The security headers mirror what vercel.json set.
// ─────────────────────────────────────────────────────────────────────────────

import { createServer } from "node:http";
import { existsSync, readFileSync, readdirSync, statSync, createReadStream } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const DIST = resolve(ROOT, "dist");
const PORT = Number(process.env.PORT) || 3000;
const MAX_BODY = 1024 * 1024; // a lead with its company brief is a few KB

// .env for local runs. On Fly, secrets arrive as real env vars and win.
loadDotEnv(resolve(ROOT, ".env"));

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), interest-cohort=()",
};

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
};

// ── Routes ──────────────────────────────────────────────────────────────────

const routes = {};
for (const f of readdirSync(resolve(ROOT, "api"))) {
  if (!f.endsWith(".js") || f.startsWith("_")) continue;
  const mod = await import(pathToFileURL(resolve(ROOT, "api", f)).href);
  routes[f.slice(0, -3)] = mod.default;
}

function decorate(res) {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (obj) => {
    if (!res.headersSent) res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(obj));
    return res;
  };
}

function readBody(req) {
  return new Promise((ok, fail) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        fail(Object.assign(new Error("body too large"), { code: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => ok(Buffer.concat(chunks).toString("utf8")));
    req.on("error", fail);
  });
}

async function handleApi(req, res, name) {
  const handler = routes[name];
  if (!handler) return res.status(404).json({ error: "Not found" });

  if (req.method !== "GET" && req.method !== "HEAD") {
    let raw;
    try {
      raw = await readBody(req);
    } catch (err) {
      return res.status(err.code === 413 ? 413 : 400).json({ error: "Bad request body." });
    }
    // Vercel's rule: parse JSON when the content type says so, otherwise hand
    // over the string. Every handler already re-parses a string body itself.
    const type = String(req.headers["content-type"] || "");
    req.body = raw;
    if (raw && type.includes("application/json")) {
      try {
        req.body = JSON.parse(raw);
      } catch {
        /* leave the string; the handler answers 400 */
      }
    }
  }

  try {
    await handler(req, res);
  } catch (err) {
    console.error(`[server] /api/${name} threw:`, err?.stack || err);
    if (!res.headersSent) res.status(500).json({ error: "Internal error" });
    else if (!res.writableEnded) res.end();
  }
}

// ── Static ──────────────────────────────────────────────────────────────────

function serveStatic(req, res, pathname) {
  let rel;
  try {
    rel = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, "");
  } catch {
    rel = "";
  }
  let file = join(DIST, rel);
  // Never serve outside dist/, whatever "../" the path tries.
  if (!file.startsWith(DIST + sep)) file = join(DIST, "index.html");
  if (!existsSync(file) || statSync(file).isDirectory()) {
    // The app is a single page; anything unknown gets the shell.
    file = join(DIST, "index.html");
    if (!existsSync(file)) {
      res.statusCode = 503;
      return res.end("dist/ is missing - run `npm run build` first.");
    }
  }

  const ext = extname(file).toLowerCase();
  res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
  if (rel.startsWith("assets/")) {
    // Vite fingerprints everything under assets/, so it can be cached forever.
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  } else if (rel === "og.png") {
    res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=604800");
  } else {
    res.setHeader("Cache-Control", "no-cache");
  }
  if (req.method === "HEAD") return res.end();
  createReadStream(file).pipe(res);
}

// ── Server ──────────────────────────────────────────────────────────────────

const server = createServer(async (req, res) => {
  decorate(res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);

  const { pathname } = new URL(req.url, "http://x");
  if (pathname === "/healthz") return res.status(200).json({ ok: true });

  const api = pathname.match(/^\/api\/([a-z0-9-]+)\/?$/i);
  if (api) return handleApi(req, res, api[1]);
  if (pathname.startsWith("/api/")) return res.status(404).json({ error: "Not found" });

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.statusCode = 405;
    return res.end();
  }
  serveStatic(req, res, pathname);
});

// The report streams for ~40s; keep idle sockets from being cut mid-memo.
server.requestTimeout = 120_000;
server.listen(PORT, () => console.log(`[server] listening on http://localhost:${PORT}`));

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => server.close(() => process.exit(0)));
}

// ── .env loader (no dependency) ─────────────────────────────────────────────

function loadDotEnv(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}
