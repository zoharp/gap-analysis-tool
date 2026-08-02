# Saving leads to a Google Sheet

The simplest destination this project supports. No database, no service account,
no OAuth, no npm package, and **no change to the app** — `api/lead.js` already
POSTs every lead as JSON to whatever is in `LEAD_WEBHOOK_URL`. This folder is the
thing that receives it.

Roughly ten minutes, all of it in the browser.

**The live sheet:**
<https://docs.google.com/spreadsheets/d/1-qNjFiDtLinDdMt0KCO85iJuuMSL_iz3CTmIs7bKHAA/edit>

---

## Setup

**1. Create the sheet.** A blank Google Sheet. Name it whatever you like; the
script writes to a tab called `Leads` and creates it if it is missing. Do not
add headers by hand — the script writes them on the first lead so they cannot
drift from the column list.

**2. Open the script editor.** In the sheet: **Extensions → Apps Script**. Delete
the `function myFunction() {}` stub and paste the whole of `Code.gs` from this
folder.

**3. Set a token.** At the top of the script, put a long random string in
`SHARED_TOKEN`:

```js
var SHARED_TOKEN = "8f3c1a9e77b24d6e";
```

The deployment URL has to be public (step 4), so this is the only thing standing
between your sheet and anyone who ever sees that URL. Generate one with
`node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`.

**Do not skip this and do not leave it empty.** An empty `SHARED_TOKEN` makes the
script refuse every request rather than accept every request — if leads are not
arriving and Executions shows `SHARED_TOKEN is not set`, this line is why. It
fails closed on purpose: pasting a newer `Code.gs` over a working deployment
resets this line back to empty, which has already happened once here, and an open
endpoint that looks healthy is worse than a closed one that obviously is not.

To rotate it later: change it here, redeploy the script (step 4's note about
**Manage deployments**), and update `LEAD_WEBHOOK_TOKEN` on Vercel. Leads posted
in between are rejected, so do the two together.

**4. Deploy it.** **Deploy → New deployment → Type: Web app**, then:

| Field | Value |
|---|---|
| Execute as | **Me** |
| Who has access | **Anyone** |

**"Anyone" is not optional.** "Anyone with a Google account" makes Google answer
the POST with a `200` login page instead of running the script, so `api/lead.js`
sees a success and every lead is silently dropped. This is the one setting that
fails quietly.

Google will ask you to authorise the script and show an "unverified app" warning
on the way. It is your own script in your own sheet — **Advanced → Go to
(project name)**.

Copy the **Web app URL**. It ends in `/exec`.

**5. Point the app at it.** Vercel → the project → **Settings → Environment
Variables**. Add, for Production (and Preview if you want test data separated
into a second sheet):

```
LEAD_WEBHOOK_URL   = https://script.google.com/macros/s/AKfy…/exec
LEAD_WEBHOOK_TOKEN = 8f3c1a9e77b24d6e
```

Two separate variables on purpose. The token travels in the POST **body**, not on
the end of the URL, so the URL on its own is useless to anyone who ever sees it.
`?token=` on the URL still works if something can only send you a URL, but do not
use it here.

**6. Redeploy.** Env vars are read at build time, so `vercel --prod` (or
`deploy.bat`) once more, then run one assessment end to end and watch the row
appear.

---

## What you get

One row per assessment, in this order:

`receivedAt`, `stage`, `email`, `name`, `company`, `role`, `website`, `score`,
`band`, `auditRisk`, `annualCost`, `weakest`, `briefConfidence`, `consent`,
`consentAt`, `consentVersion`, `shareUrl`, `source`, `sessionId`, `profile`,
`answers`, `companyBrief`, `demoClicked`, `demoClickedAt`, `demoPlacement`

`demoClicked` is `yes` or empty — the row's owner clicked through to book a demo
from the results screen. **Filter on it.** It is the strongest buying signal the
tool produces, and unlike a booking it is captured even when they never complete
the form on the other side. `demoPlacement` says which of the two buttons:
`quick_wins` or `footer_cta`.

Existing sheets keep working — the three columns are appended at the end, so the
header row gains them on the next lead and older rows simply leave them blank.

`profile` and `answers` are JSON blobs — they are the id-maps the report was
built from, kept so an old assessment can be re-scored or re-rendered later.
`shareUrl` reopens that prospect's results page.

### One row per prospect, not two

`api/lead.js` posts twice: `stage: "started"` the moment the details form is
submitted, and `stage: "completed"` at the results screen with the score
attached. Both carry the same `sessionId`, and the script updates the existing
row rather than appending a second one.

That is deliberate and it is the point of the lead flow: **a row sitting at
`started` is a real lead who abandoned the assessment.** Sort by `stage` to find
them.

Fields are merged, not replaced, so a later post can never blank something an
earlier one captured.

---

## Security

Who can see what, and why.

**The webhook URL never reaches a browser.** It is read from `process.env` inside
`api/lead.js`, which runs server-side on Vercel. It is not a `VITE_` variable, so
Vite cannot inline it into the bundle (rule 1 in `CLAUDE.md`). Nothing in `dist/`
mentions `script.google.com`. A prospect viewing source, or intercepting their
own traffic, sees a POST to `/api/lead` on our own domain and nothing else.

**It cannot be sniffed in transit.** Vercel → Apps Script is HTTPS, so URL, token
and lead body are all inside TLS. There is no browser involved in that hop and no
proxy to intercept it.

**The token is in the body, not the URL.** URLs leak in ways bodies do not: server
access logs, error reports, a screenshot of an env var, a pasted config. With the
token in the body, someone who obtains the `/exec` URL in full still cannot write
a row. Apps Script cannot read custom headers, so the body is the only remaining
option — the query-string form is supported but not used.

**A leaked `/exec` URL cannot read anything.** The script has no read path at all:
`doPost` only writes, and `doGet` is a health check that returns `{ok:false}`
without a valid token. There is no endpoint that returns rows, so the worst an
attacker with the URL *and* the token could do is append junk — visible,
correctable, and not a disclosure.

**Failures are no longer silent.** Apps Script always answers HTTP 200, so a bad
token used to look identical to success. `toWebhook` now reads the response body
and treats `{ok:false}` as a thrown failure, which lands in the Vercel function
log as `[lead] delivery failed: webhook rejected: …`.

**The one exposure I cannot fix from here: file sharing on the spreadsheet
itself.** That is a different thing from the deployment setting, and it is the
real risk. The sheet holds names, work emails, employer, their answers and their
consent records. If the file is shared "Anyone with the link", every one of those
is readable by anyone who gets the docs.google.com URL — and that URL is far more
likely to be pasted into a chat than the `/exec` one.

Set it to **Share → General access → Restricted**, then add the specific people
who need it. The web app keeps working regardless: it runs as *you*, so its
access to the sheet does not depend on how the file is shared.

---

## Limits, and when to stop using this

- **Failure detail is thin.** `api/lead.js` now catches an explicit `{ok:false}`
  and logs it, so a bad token or a rejected write does show up in the Vercel
  function log. Anything Google swallows before the script runs — an exhausted
  quota, a revoked authorisation — still looks like success. If rows stop
  appearing, the full story is in the script editor under **View → Executions**.
- **Quota.** Apps Script allows roughly 20,000 URL-fetch-free executions a day on
  a consumer account and 90 minutes of total runtime. A lead is milliseconds, so
  this is far above anything this tool will produce, but it is a real ceiling.
- **A sheet is not a CRM.** No dedupe across sessions (the same person assessing
  twice on different days is two rows, by design — each is a separate
  assessment), no access control finer than sharing the file, and consent data
  sitting in a file anyone with the link can read. Once this is carrying real
  volume, switch on Supabase — `supabase/schema.sql` is already written and
  `api/lead.js` already knows how to write to it. Both can run at once; they are
  independent destinations and neither blocks the other.
- **Personal data lives here.** Name, work email, company and their answers. See
  the file-sharing point under **Security** above, and remember `consentVersion`
  on each row is the only record of which wording that person actually agreed to.

## Adding a column later

Append the field name to the END of `COLUMNS` in `Code.gs` and add it to
`rowFrom()`. Inserting one in the middle shifts every existing row's data one
column across — the script writes by position, not by header name.
