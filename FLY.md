# Running on Fly.io

The app is one Node process (`server.js`) serving the built UI and the `/api`
routes, with every lead, memo, PDF and rate-limit counter in one SQLite file on
a Fly volume. No Supabase, no Vercel.

## What is running

| | |
|---|---|
| Public URL | https://gap-analysis.orcanos.ai |
| Fly app | `orcanos-gap-scanner` (org `personal`) — also https://orcanos-gap-scanner.fly.dev |
| Region | `fra` (Frankfurt) |
| Machines | **exactly one**, always on, `shared-cpu-1x` / 512 MB |
| Volume | `gap_data`, 1 GB, encrypted, mounted at `/data`, 5 daily snapshots |
| Database | `/data/gap-scanner.db` (`SQLITE_PATH` in `fly.toml`) |
| Certificate | Let's Encrypt, issued and renewed by Fly |
| DNS | GoDaddy (`orcanos.ai`): `gap-analysis` A `66.241.125.70`, AAAA `2a09:8280:1::243:8991:0` |
| Secrets | `ANTHROPIC_API_KEY`, `ADMIN_PASSWORD`, `LEAD_WEBHOOK_URL`, `LEAD_WEBHOOK_TOKEN` |
| Health check | `GET /healthz` every 30s |

## Everyday operations

```bash
deploy.bat                                     # build, commit, push, fly deploy, verify live (Windows)
fly deploy                                     # deploy only (restarts the machine: a few seconds down)
python verify_deploy.py                        # check production any time (read-only)
fly logs                                       # live server log
fly status                                     # machine state and health
fly secrets set NAME=value                     # change a secret (restarts, no redeploy)
fly ssh console                                # shell on the machine
```

`verify_deploy.py` is what proves a deploy landed: same bundle as the local
build, Fly answering, routes mounted, one machine, database on the volume. The
full list is in § Deploying in `CLAUDE.md`.

## Backups

Fly snapshots the volume daily and keeps 5. Take your own copy too, before any
risky change and now and then:

```bash
fly ssh sftp get /data/gap-scanner.db ./backup-YYYY-MM-DD.db
```

The copy is a few hundred KB. Keep it out of the repo — it holds prospects'
names and emails (`*.db` is gitignored).

## Restoring

From your own copy (the same procedure as the original data upload):

```bash
fly ssh sftp put ./backup-YYYY-MM-DD.db /data/import.db
fly ssh console -C "sh -c 'mv -f /data/import.db /data/gap-scanner.db && rm -f /data/gap-scanner.db-wal /data/gap-scanner.db-shm'"
fly apps restart orcanos-gap-scanner
```

Upload under a temporary name and swap, never `put` straight over the live
file: the running process has it open. The `-wal`/`-shm` files belong to the
*old* database and must go with it, or SQLite replays them onto the restored
one. Any lead written between the swap and the restart (seconds) is lost.

From a Fly snapshot: `fly volumes snapshots list <volume-id>`, then
`fly volumes create gap_data --snapshot-id <id> --region fra`, and move the
machine onto the new volume. Rarely worth it over your own copy.

## Rolling back a bad deploy

```bash
fly releases                                    # find the last good version
fly deploy --image registry.fly.io/orcanos-gap-scanner:<that release's tag>
```

The database is not touched by a rollback. The schema is add-only
(`api/_db.js` only ever adds columns), so older code runs fine against a newer
file.

## Rules that matter

- **One machine, always.** SQLite is a file on one volume. A second machine is
  a second database with its own rate-limit counters, each seeing half the
  traffic, and volumes do not replicate. `fly.toml` sets
  `min_machines_running = 1` and `auto_stop_machines = "off"`. Never
  `fly scale count 2`.
- **The file must live under `/data`.** Anywhere else is the container's disk
  and is wiped on every deploy.
- **Never deploy to Vercel.** `vercel --prod` would deploy a build that stores
  no leads. `deploy.bat` only ever targets Fly.
- **The client IP comes from `Fly-Client-IP`**, which the caller cannot forge;
  `X-Forwarded-For` is only the fallback (`clientIp()` in `api/_guard.js`).

## Setting it up from scratch

Only needed for a new app (e.g. a second region or a rebuild):

```bash
fly apps create <name> --org personal          # fly.toml already exists; set `app` in it
fly volumes create gap_data --size 1 --region fra --yes
grep -E '^(ANTHROPIC_API_KEY|ADMIN_PASSWORD|LEAD_WEBHOOK_URL|LEAD_WEBHOOK_TOKEN)=' .env | fly secrets import --stage
fly deploy --ha=false                          # --ha=false = one machine, not the default two
fly certs add <domain>                         # then set the A / AAAA records it prints
```

## Cutover record (2026-12-07 → 08)

1. v3.1.19 replaced Supabase with SQLite (`api/_db.js`) and Vercel with
   `server.js`; tested locally end to end.
2. App, volume and secrets created; first `fly deploy` healthy on
   `orcanos-gap-scanner.fly.dev`.
3. `npm run import:supabase` copied all **13** leads (3 with stored PDFs,
   original dates kept) into `data/gap-scanner.db`; checkpointed, integrity
   check `ok`, uploaded and swapped in as above. Admin showed 13 leads and a PDF
   opened intact.
4. Certificate requested; GoDaddy `gap-analysis` record changed from a CNAME to
   `cname.vercel-dns.com` to the Fly A/AAAA; certificate issued.
5. Verified on the real domain: served by Fly, bundle hash equal to the local
   build, API routes mounted, `http` → `https`. A 14th lead had already arrived
   through Fly. Supabase still held exactly 13 — nothing was lost in the switch.

6. v3.1.21 (2026-12-08): `deploy.bat` and `verify_deploy.py` rewritten for Fly.

Left to do: delete the Vercel project, cancel Supabase.
