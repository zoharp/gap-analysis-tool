# Orcanos Gap Scanner — Developer Documentation

> Complete reference for continuing development in Claude Code, VS Code, or any React environment.  
> Last updated: March 2026

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Architecture](#2-architecture)
3. [File Structure](#3-file-structure)
4. [Screen Flow](#4-screen-flow)
5. [Data Model](#5-data-model)
6. [State Management](#6-state-management)
7. [AI Integration](#7-ai-integration)
8. [Components Reference](#8-components-reference)
9. [Session Management](#9-session-management)
10. [Theming & Styling](#10-theming--styling)
11. [Known Limitations & TODOs](#11-known-limitations--todos)
12. [Setting Up Locally (VS Code)](#12-setting-up-locally-vs-code)
13. [Publishing to Production](#13-publishing-to-production)
14. [Supabase Integration Guide](#14-supabase-integration-guide)
15. [Backend Proxy for API Key Security](#15-backend-proxy-for-api-key-security)
16. [Roadmap & Planned Features](#16-roadmap--planned-features)
17. [Prompt Engineering Reference](#17-prompt-engineering-reference)

---

## 1. Project Overview

**What it is:** A pre-sales compliance gap analysis tool for Orcanos. Used by sales reps or prospects to self-assess their current QMS/ALM/PMS maturity before engaging with Orcanos.

**Who uses it:** Orcanos sales team (internally) or prospects via a shared link + access code.

**Business goal:** Surface compliance gaps, quantify pain in dollars, generate an AI-written auditor-style report that creates urgency to purchase Orcanos.

**Tech stack:**
- React 18 (single file, no router)
- Anthropic Claude API (`claude-sonnet-4-20250514`)
- Vite (recommended build tool)
- No CSS framework — all inline styles
- No database yet (in-memory sessions; Supabase planned)

---

## 2. Architecture

```
orcanos-full.jsx  (single file, ~1300 lines)
│
├── CONSTANTS & THEME       (C, T, H1, Sub, W)
├── SESSION STORE           (in-memory object, swap for Supabase)
├── DATA DEFINITIONS        (MODULES, REGULATIONS, QMS/ALM/PMS sections)
├── API FUNCTIONS           (callClaude, getAIPains, analyzeURL, analyzeDocList,
│                            genModuleSummary, generateReport)
├── RENDERERS               (boldify, StyledTable, parsePipeTable, Md)
├── UI PRIMITIVES           (Chip, Field, StepLabel, Spinner, UploadZone, QBlock)
├── SaveBanner              (sticky bottom bar on all assessment screens)
└── App()                   (main component — all screens rendered here)
    ├── Home screen         (session list + new/resume)
    ├── Screen 0: Setup     (module + regulation selection)
    ├── Screen 1: Company   (profile + manual hours)
    ├── Screen 2: Uploads   (URL + doc lists)
    ├── Screen 3: Assessment (tabbed QMS/ALM/PMS questions)
    └── Screen 4: Report    (rubrics + summaries + AI report)
```

### Key design decisions

- **Single file** — intentional for portability and demo use. Split into components when adding to Orcanos proper.
- **Inline styles** — no CSS file dependency. Easier to embed. Use Tailwind or CSS modules when refactoring.
- **Global cost counters** — `totalTokens` and `totalCost` are module-level `let` variables (not React state) to avoid re-render overhead during API calls. Synced to display state after each call.
- **Static + AI hybrid challenges** — most common answers have pre-written `followups` arrays (zero API cost). AI is only called when no static followups exist.

---

## 3. File Structure

### Current (single file)
```
src/
└── App.jsx          ← entire app (orcanos-full.jsx renamed)
```

### Recommended split for production
```
src/
├── App.jsx                    ← routing / top-level state
├── constants/
│   ├── theme.js               ← C, T, H1, Sub, W
│   ├── modules.js             ← MODULES, REGULATIONS, STAGES
│   └── sections/
│       ├── qms.js             ← QMS_SECTIONS
│       ├── alm.js             ← ALM_SECTIONS
│       └── pms.js             ← PMS_SECTIONS
├── api/
│   ├── claude.js              ← callClaude, cost tracking
│   ├── analysis.js            ← analyzeURL, analyzeDocList
│   └── report.js              ← genModuleSummary, generateReport
├── components/
│   ├── primitives/
│   │   ├── Chip.jsx
│   │   ├── Field.jsx
│   │   ├── Spinner.jsx
│   │   └── UploadZone.jsx
│   ├── QBlock.jsx             ← question + challenge panel
│   ├── SaveBanner.jsx
│   ├── StyledTable.jsx
│   └── Md.jsx                 ← markdown renderer
├── screens/
│   ├── Home.jsx
│   ├── Setup.jsx
│   ├── Company.jsx
│   ├── Uploads.jsx
│   ├── Assessment.jsx
│   └── Report.jsx
└── session/
    └── store.js               ← in-memory or Supabase adapter
```

---

## 4. Screen Flow

```
[Home]
  ├── "New Assessment" → generates access code → [Screen 0]
  └── "Resume by Code" or click saved session → restores state → [Screen N]

[Screen 0: Setup]
  Select modules (QMS / ALM / PMS) + regulations
  → [Screen 1]

[Screen 1: Company Profile]
  Name, size, stage, locations, certs, audit history, audit dates
  Optional: manual hours per process area (→ annual cost calculation)
  → [Screen 2]

[Screen 2: Uploads]
  - Company URL → analyzeURL() → fills uploadInsights.url
  - QMS doc list (file) → analyzeDocList() → fills uploadInsights.qms
  - DHF doc list (file) → analyzeDocList() → fills uploadInsights.dhf
  - Other docs (multi-file, stored but not analyzed yet)
  "Skip →" bypasses analysis
  → [Screen 3]

[Screen 3: Assessment]
  Module tabs (QMS | ALM | PMS)
  Section pills within each tab
  Per question:
    - Answer chips (select one)
    - On selection: show static followups OR call getAIPains()
    - Confirm applicable challenges (checkboxes)
    - Add custom challenges (text input)
  Section criticality rating (1–5)
  Navigation: ← Prev | Next Section → | Next Module → | ⚡ Generate Report →
  → [Screen 4]

[Screen 4: Report]
  - Section rubric cards (color-coded risk per section)
  - Thermal module summary cards (progress bar, section pills, AI summary)
  - AI Executive Assessment (full markdown report)
  - Show/hide prompt toggle
  Actions: ← Revise | 💾 Save | 🖨 Print | Book Orcanos Demo →
```

---

## 5. Data Model

### Module definition
```js
{ id: "qms", label: "QMS", full: "Quality Management System", icon: "🏛", color: "#4f8ef7" }
```

### Section definition
```js
{
  id: "doc_ctrl",
  label: "Document Control",
  icon: "📄",
  orcanos: "Document Management",   // maps to Orcanos product module name
  questions: [ ...Question ]
}
```

### Question definition
```js
{
  id: "storage",
  q: "Where are documents stored?",
  options: ["Network drive", "SharePoint", "Google Drive", "Dedicated DMS", "Paper binders", "No system"],
  followups: {
    // key = answer option, value = array of pain strings
    "Network drive": ["Anyone can overwrite files", "No approval trail", ...],
    "SharePoint": [...]
    // answers without a key here → AI generates pains instead
  }
}
```

### Answer state
```js
answers: {
  "doc_ctrl_storage": "SharePoint",
  "doc_ctrl_revisions": "File renaming (v2, FINAL)",
  // key format: `${sectionId}_${questionId}`
}
```

### Challenge state
```js
confirmedChallenges: {
  "doc_ctrl_storage": ["static_0", "static_2", "ai_1", "custom_0"]
  // id format:
  //   static_N  → from question.followups[answer][N]
  //   ai_N      → from aiPains[key][N]
  //   custom_N  → from customChallenges[key][N]
}

customChallenges: {
  "doc_ctrl_storage": ["Our QA team manually distributes PDFs by email"]
}

aiPains: {
  "doc_ctrl_storage": ["Audit trail incomplete", ...]  // returned by getAIPains()
}
```

### Company profile
```js
company: {
  name: "Acme Medical",
  size: "50–200 employees",
  stage: "Manufacturing",
  locations: "Tel Aviv, Boston",
  years: "3–7 years",
  certs: "ISO 9001, CE Mark",
  lastAudit: "2024-11-01",    // ISO date string from date picker
  nextAudit: "2025-05-01",
  hadAuditNC: "Minor NC"
}
```

### Upload insights (AI-generated)
```js
uploadInsights: {
  url: {
    description: "Acme Medical develops Class II cardiac monitoring devices.",
    industry: "Medical Devices",
    regulations: ["ISO 13485", "FDA 21 CFR 820", "EU MDR"],
    size: "50–200",
    maturity: "growing",
    risks: ["Post-market surveillance gaps", "DHF completeness", "Software change control"]
  },
  qms: {
    present: ["SOP-001 Document Control", "SOP-014 CAPA", ...],
    missing: ["Risk Management Procedure (ISO 14971)", "Supplier Qualification SOP", ...],
    namingQuality: "fair",
    maturity: "medium",
    notes: "Good CAPA coverage but no risk procedure found"
  },
  dhf: { ... same structure ... }
}
```

### Hours data (for cost calculation)
```js
hoursData: {
  doc_approval: "4",
  doc_search: "2",
  capa_admin: "3",
  audit_prep: "8",
  training_admin: "2",
  report_gen: "2",
  traceability: "3",
  calibration: "1"
}
// Annual cost = sum(hrs) * 52 * $50
```

### Criticality ratings
```js
criticalityRatings: {
  "doc_ctrl": 4,      // 1–5 scale, set by salesperson per section
  "change_ctrl": 5,
  "capa": 3
}
// Color coding: >=4 = red, ==3 = yellow, <=2 = blue/accent
```

---

## 6. State Management

All state lives in the `App()` component. No Redux or Zustand — useState only.

### Complete state list

| State var | Type | Purpose |
|---|---|---|
| `appMode` | `"home" \| "new"` | Which view to show |
| `sessions` | `object` | Copy of SESSION_STORE for render |
| `sessionCode` | `string` | Current session's access code |
| `codeInput` | `string` | Input field for resume-by-code |
| `codeError` | `string` | Error message for bad code |
| `lastSaved` | `ISO string` | Timestamp of last save |
| `screen` | `0–4` | Current screen |
| `selectedModules` | `string[]` | e.g. `["qms", "alm"]` |
| `selectedRegs` | `string[]` | e.g. `["iso13485", "fda820"]` |
| `company` | `object` | Company profile fields |
| `answers` | `object` | `{sectionId_questionId: answer}` |
| `aiPains` | `object` | `{key: string[]}` AI-generated pains |
| `loadingAI` | `object` | `{key: boolean}` loading per question |
| `confirmedChallenges` | `object` | `{key: id[]}` selected challenge IDs |
| `customChallenges` | `object` | `{key: string[]}` user-written challenges |
| `hoursData` | `object` | `{processId: hoursString}` |
| `criticalityRatings` | `object` | `{sectionId: 1–5}` |
| `activeTab` | `string` | Current module tab (e.g. `"qms"`) |
| `activeSec` | `number` | Current section index within tab |
| `uploads` | `object` | `{qms, dhf, url, other[]}` File refs |
| `uploadInsights` | `object` | AI analysis of uploads |
| `analyzingUploads` | `boolean` | Loading state for upload analysis |
| `reportText` | `string` | Full AI report (markdown) |
| `moduleSummaries` | `object` | `{modId: string}` 2-sentence summaries |
| `generating` | `boolean` | Report generation in progress |
| `displayCost` | `number` | Synced copy of totalCost for render |
| `showPrompt` | `boolean` | Toggle prompt viewer |
| `lastPrompt` | `string` | The exact prompt sent for the report |

### getStateSnapshot() / restoreState()
Used for save/resume. Captures all assessment state into a plain object, and restores it. Does NOT capture `loadingAI`, `analyzingUploads`, or UI ephemeral state.

---

## 7. AI Integration

### Model
`claude-sonnet-4-20250514` — fast, capable, cost-effective for this use case.

### callClaude(prompt, maxTokens)
Base function. Hits `/v1/messages` directly from the browser (no backend proxy in current version — **must add proxy before public deployment**, see Section 15).

**Cost tracking:**
```js
let totalTokens = 0;  // module-level (not React state)
let totalCost = 0;
// Input: $0.000003/token, Output: $0.000015/token
```
After each call, `displayCost` state is updated via `setDisplayCost(+totalCost.toFixed(4))`.

### getAIPains(answer, sectionLabel, regs)
Called only when `question.followups[answer]` is undefined.  
Returns: `string[]` — 4 pain points in first-person QA manager voice.  
Fallback: hardcoded generic pains on JSON parse failure.

### analyzeURL(url)
Claude uses its training knowledge of the company.  
**Important:** This does NOT actually browse the web. Claude knows about publicly known companies from training data. For unknown/private companies, results will be generic.  
Returns: `{description, industry, regulations[], size, maturity, risks[]}` or `null`.

### analyzeDocList(content, type)
Reads file content (text/CSV/Excel exported as text).  
Returns: `{present[], missing[], namingQuality, maturity, notes}` or `null`.

### genModuleSummary(modId, answers, sections)
2-sentence summary per module for the report page cards.  
Called once per selected module during report generation.

### generateReport(state)
Main report generation. Returns `{ prompt, response }`.  
The prompt is exposed via the "Show AI Prompt" toggle on the report screen.

**Report sections prompted:**
1. Executive Summary
2. Critical Gaps by Module (with regulation clause refs)
3. Readiness for Next Audit (markdown pipe table → renders as StyledTable)
4. How Critical is eQMS (1–10 honest rating)
5. Pain Quantification (uses annual cost figure)
6. Quick Wins — Next 30 Days
7. Orcanos Module Fit (pipe table: Gap | Module | What It Solves)
8. Urgency Signal (1 bold sentence)

### Typical cost per full session
| Action | Est. tokens | Est. cost |
|---|---|---|
| AI pains per unanswered question | ~200 | $0.003 |
| URL analysis | ~400 | $0.006 |
| Doc list analysis (×2) | ~600 each | $0.018 |
| Module summaries (×3) | ~300 each | $0.013 |
| Full report generation | ~2500 | $0.037 |
| **Typical full session** | **~5000** | **~$0.07** |

---

## 8. Components Reference

### `<Chip>`
Selectable pill button. Used everywhere for option selection.
```jsx
<Chip active={selected} color="#4f8ef7" onClick={handleClick} small>Label</Chip>
```
Props: `children`, `active` (bool), `color` (hex), `onClick`, `small` (bool)

### `<Field>`
Label + input wrapper.
```jsx
<Field label="Company Name"><input .../></Field>
```

### `<Spinner>`
Animated loading spinner.
```jsx
<Spinner color={C.accent} size={11} />
```

### `<UploadZone>`
Dashed-border file upload area. Supports single and multi-file.
```jsx
<UploadZone
  label="QMS Document List"
  desc="Upload your document list..."
  onFile={f => setFile(f)}        // single file
  onFiles={fs => setFiles(fs)}    // multi file
  file={currentFile}              // File object or string for display
  multi={false}
/>
```

### `<QBlock>`
Full question block including answer chips + challenge confirmation panel.
```jsx
<QBlock
  sec={sectionObj}
  q={questionObj}
  answer={answers[key]}
  onAnswer={opt => handleAnswer(sec.id, q.id, opt)}
  aiPainsData={aiPains[key]}
  loadingAI={loadingAI[key]}
  confirmedIds={confirmedChallenges[key]}
  onToggle={id => toggleChallenge(key, id)}
  customList={customChallenges[key]}
  onAddCustom={text => addCustom(key, text)}
  onRemoveCustom={id => removeCustom(key, id)}
/>
```

### `<SaveBanner>`
Sticky bottom bar shown on all assessment screens.
```jsx
<SaveBanner code={sessionCode} onSave={handleSave} onStop={handleStop} lastSaved={lastSaved} />
```

### `<Md>`
Markdown renderer. Handles: `#`, `##`, `###`, bullet lists, `**bold**`, emoji traffic lights (🔴🟡🟢), and **pipe tables**.

**Pipe table detection:** Scans line-by-line for contiguous blocks where lines start with `|`. Feeds them into `parsePipeTable()` → `<StyledTable>`.

### `<StyledTable>`
Renders parsed table data. Status column (🔴/🟡/🟢) gets colored background. First column is bold white. Alternating row backgrounds.

### `boldify(str)`
Utility. Converts `**text**` → `<strong>` HTML string. Used inside `dangerouslySetInnerHTML`.

---

## 9. Session Management

### Current implementation (in-memory)
```js
const SESSION_STORE = {};  // plain JS object, lives until page refresh

function saveSession(code, data) { SESSION_STORE[code] = { ...data, savedAt, code }; }
function loadSessions() { return { ...SESSION_STORE }; }
function deleteSession(code) { delete SESSION_STORE[code]; }
```

**Limitation:** Sessions are lost on page refresh. Access codes cannot be shared across devices.

### To upgrade to localStorage (single device persistence)
Replace the three functions:
```js
const STORAGE_KEY = "orcanos_sessions";

function loadSessions() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); }
  catch { return {}; }
}
function saveSession(code, data) {
  const all = loadSessions();
  all[code] = { ...data, savedAt: new Date().toISOString(), code };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}
function deleteSession(code) {
  const all = loadSessions();
  delete all[code];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}
```
> ⚠️ Do NOT use localStorage inside Claude.ai artifacts — it will crash. Only use in your own deployed app.

### To upgrade to Supabase (cross-device, shareable codes)
See Section 14.

---

## 10. Theming & Styling

### Color palette (`C` object)
```js
const C = {
  bg: "#05070f",          // page background
  surface: "#0b0f1d",     // card background
  surface2: "#0f1526",    // slightly lighter surface
  border: "#1e2847",      // card borders

  text: "#e8edf8",        // primary text (high contrast)
  textSub: "#a0b4d0",     // secondary text
  textDim: "#6a80a8",     // labels, hints

  accent: "#4f8ef7",      // primary blue (QMS color)
  accentDim: "#1a3a7a",   // dark blue for borders/backgrounds

  green: "#34d399",       greenDim: "#0a2a1e",
  yellow: "#fbbf24",      yellowDim: "#2a1800",
  red: "#f87171",         redDim: "#2a0808",
  purple: "#a78bfa",      // ALM module color
  cyan: "#22d3ee",        // PMS module color / built-in badge
};
```

### Module colors
- QMS: `#4f8ef7` (blue)
- ALM: `#a78bfa` (purple)
- PMS: `#22d3ee` (cyan)

### Challenge source colors
- Built-in (static): `C.cyan` `#22d3ee`
- AI-generated: `C.purple` `#a78bfa`
- Custom (user-added): `C.yellow` `#fbbf24`

### Typography
Font: `'DM Sans', 'Segoe UI', sans-serif`  
Loaded via Google Fonts in `index.html`:
```html
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700;800&display=swap" rel="stylesheet">
```

---

## 11. Known Limitations & TODOs

### Functional gaps
- [ ] **Sessions not cross-device** — need Supabase (see Section 14)
- [ ] **URL analysis uses training data only** — no live web browsing; unknown companies get generic results
- [ ] **File uploads not parsed for binary formats** — only reads plain text/CSV; Excel `.xlsx` files need SheetJS parser
- [ ] **Other documents uploaded but not analyzed** — multi-file upload stores files in state but no AI analysis is triggered
- [ ] **No PDF export** — `window.print()` works but produces inconsistent results; use a proper PDF library
- [ ] **API key exposed in frontend** — must add backend proxy before public deployment (see Section 15)
- [ ] **No CRM integration** — save-to-HubSpot / Salesforce not yet built
- [ ] **No recording upload** — planned feature to analyze sales call transcripts

### Code quality
- [ ] Single file should be split into components for maintainability
- [ ] Global `totalTokens`/`totalCost` variables are not thread-safe for concurrent sessions
- [ ] `useEffect` imported but not used (removed in latest version)
- [ ] `hrs` variable computed in both Company screen and Report screen — extract to a helper

### UX gaps
- [ ] No confirmation before deleting a session
- [ ] No way to edit a saved session's company name from the Home screen
- [ ] No "share report" link (would need backend)
- [ ] Print/export formatting not styled for paper

---

## 12. Setting Up Locally (VS Code)

### Prerequisites
- Node.js 18+
- npm 9+
- An Anthropic API key (`sk-ant-...`)

### Step 1: Create Vite project
```bash
npm create vite@latest orcanos-gap-scanner -- --template react
cd orcanos-gap-scanner
npm install
```

### Step 2: Replace App.jsx
```bash
# Copy orcanos-full.jsx into the project
cp /path/to/orcanos-full.jsx src/App.jsx
```

Delete `src/App.css` content (or leave empty). Clear `src/index.css`.

### Step 3: Add environment variable
Create `.env` in project root:
```env
VITE_ANTHROPIC_API_KEY=sk-ant-your-key-here
```

### Step 4: Update API call to use env variable
In `src/App.jsx`, find `callClaude` and update the headers:
```js
async function callClaude(prompt, maxTokens=800) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": import.meta.env.VITE_ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: maxTokens,
      messages: [{ role: "user", content: prompt }]
    }),
  });
  // ... rest unchanged
}
```

### Step 5: Add Google Font to index.html
In `index.html`, inside `<head>`:
```html
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400;0,9..40,500;0,9..40,700;0,9..40,800&display=swap" rel="stylesheet" />
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #05070f; }
</style>
```

### Step 6: Also enable localStorage (optional, single-device persistence)
Replace the in-memory session functions with the localStorage version from Section 9.

### Step 7: Run locally
```bash
npm run dev
# Opens at http://localhost:5173
```

### Step 8: Push to GitHub
```bash
git init
echo "node_modules\n.env\ndist" > .gitignore
git add .
git commit -m "Initial commit — Orcanos Gap Scanner"
```

Create a new repo on GitHub (github.com/new), then:
```bash
git remote add origin https://github.com/YOUR_ORG/orcanos-gap-scanner.git
git branch -M main
git push -u origin main
```

---

## 13. Publishing to Production

### Option A — Vercel (recommended, free tier available)

```bash
npm install -g vercel
vercel
```

Follow prompts. When asked for build settings, Vite auto-detects correctly.

**Add environment variable in Vercel dashboard:**
Project → Settings → Environment Variables → Add:
- Key: `VITE_ANTHROPIC_API_KEY`
- Value: `sk-ant-...`
- Environments: Production, Preview, Development

Redeploy after adding the variable:
```bash
vercel --prod
```

Your app is live at `https://orcanos-gap-scanner.vercel.app`

> ⚠️ **Security warning:** `VITE_` variables are embedded in the client bundle and visible to anyone. For internal use this is acceptable. For public-facing deployment, use the backend proxy (Section 15).

---

### Option B — Netlify

```bash
npm run build
```

Drag the `dist/` folder to [netlify.com/drop](https://app.netlify.com/drop).

Add env variable: Site settings → Environment variables → `VITE_ANTHROPIC_API_KEY`.

Trigger a new deploy after adding.

---

### Option C — Self-hosted (nginx)

```bash
npm run build
# Output is in dist/
```

Copy `dist/` to your web server. Add nginx config:
```nginx
server {
  listen 80;
  server_name gapscanner.orcanos.com;
  root /var/www/orcanos-gap-scanner/dist;
  index index.html;
  location / { try_files $uri $uri/ /index.html; }
}
```

For HTTPS, use Certbot:
```bash
certbot --nginx -d gapscanner.orcanos.com
```

Since this is a SPA with no sensitive server-side env vars in production HTML, you must use the backend proxy (Section 15) on self-hosted.

---

### Custom domain on Vercel
1. Vercel dashboard → Project → Settings → Domains → Add domain
2. Add `gapscanner.orcanos.com` (or whatever subdomain you choose)
3. Vercel gives you DNS records to add at your domain registrar
4. HTTPS is automatic

---

## 14. Supabase Integration Guide

Replace the in-memory session store with Supabase for cross-device, shareable sessions.

### Step 1: Create Supabase project
Go to [supabase.com](https://supabase.com) → New project.

### Step 2: Create the sessions table
```sql
create table gap_sessions (
  code        text primary key,
  company_name text,
  data        jsonb not null,
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);

-- Allow anonymous read/write (for now — add auth later)
alter table gap_sessions enable row level security;
create policy "Public access" on gap_sessions for all using (true);
```

### Step 3: Install Supabase client
```bash
npm install @supabase/supabase-js
```

### Step 4: Create session store module
Replace `session/store.js` (or the in-memory functions in App.jsx):

```js
// src/session/store.js
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

export async function loadSessions() {
  const { data, error } = await supabase
    .from('gap_sessions')
    .select('*')
    .order('updated_at', { ascending: false });
  if (error) return {};
  return Object.fromEntries(data.map(row => [row.code, { ...row.data, code: row.code, savedAt: row.updated_at }]));
}

export async function saveSession(code, sessionData) {
  const { error } = await supabase.from('gap_sessions').upsert({
    code,
    company_name: sessionData.company?.name || '',
    data: sessionData,
    updated_at: new Date().toISOString(),
  });
  if (error) console.error('Save failed:', error);
}

export async function deleteSession(code) {
  await supabase.from('gap_sessions').delete().eq('code', code);
}
```

### Step 5: Add to .env
```env
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
```

### Step 6: Make App functions async
The in-memory functions are synchronous. Supabase is async. Update `App.jsx`:

```js
// In handleSave:
async function handleSave() {
  const code = sessionCode || genCode();
  if (!sessionCode) setSessionCode(code);
  await saveSession(code, getStateSnapshot());
  setSessions(await loadSessions());
  setLastSaved(new Date().toISOString());
}

// In resumeByCode:
async function resumeByCode(code) {
  const all = await loadSessions();
  const s = all[code];
  if (!s) { setCodeError("No session found."); return; }
  // ...rest unchanged
}
```

---

## 15. Backend Proxy for API Key Security

For any public-facing deployment, the Anthropic API key must not be in the frontend bundle.

### Express proxy (Node.js)

```bash
npm install express cors dotenv
```

```js
// server.js
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch'); // npm install node-fetch@2

const app = express();
app.use(cors({ origin: process.env.ALLOWED_ORIGIN || '*' }));
app.use(express.json({ limit: '1mb' }));

app.post('/api/claude', async (req, res) => {
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(req.body),
    });
    const data = await response.json();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(3001, () => console.log('Proxy running on :3001'));
```

### Update callClaude in App.jsx
```js
async function callClaude(prompt, maxTokens=800) {
  const res = await fetch("/api/claude", {  // ← proxy endpoint
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: maxTokens,
      messages: [{ role: "user", content: prompt }]
    }),
  });
  // ...rest unchanged
}
```

### Vite proxy config (dev only)
In `vite.config.js`:
```js
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api/claude': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      }
    }
  }
});
```

### Deploy proxy to Railway (free tier)
```bash
# From project root (where server.js lives)
npm install -g @railway/cli
railway login
railway init
railway up
```
Set env vars in Railway dashboard: `ANTHROPIC_API_KEY`, `ALLOWED_ORIGIN`.

Update your Vite build to point to the Railway URL in production.

---

## 16. Roadmap & Planned Features

### High priority (next sprint)
- [ ] **Supabase sessions** — cross-device save/resume, real shareable codes
- [ ] **Backend proxy** — secure API key, required before public URL
- [ ] **PDF export** — proper styled report using `@react-pdf/renderer` or `puppeteer`
- [ ] **Other documents analysis** — parse uploaded SOPs/procedures with Claude, extract relevant answers

### Medium priority
- [ ] **HubSpot integration** — save prospect + report as a deal/note via HubSpot API
- [ ] **Salesforce integration** — same, for Salesforce CRM
- [ ] **Excel file parsing** — use SheetJS to read `.xlsx` doc lists instead of requiring CSV/text export
- [ ] **Salesperson briefing card** — after report, generate a 1-page "prep card" for the demo call
- [ ] **Benchmark comparison** — "Companies your size in medtech average X — you're at Y"
- [ ] **Recording upload** — upload sales call transcript (txt/vtt), Claude extracts answers automatically

### Lower priority / future
- [ ] **Multi-user / team mode** — multiple reps can work the same assessment
- [ ] **Jira integration** — detect if prospect uses Jira, pre-fill relevant answers
- [ ] **EUDAMED / FDA lookup** — auto-populate company info from public registries
- [ ] **Email report** — send PDF to prospect automatically
- [ ] **Embed in Orcanos** — integrate as a module in the main Orcanos app (Supabase already in use)
- [ ] **Analytics dashboard** — aggregate data across all assessments to spot patterns

---

## 17. Prompt Engineering Reference

### getAIPains prompt pattern
```
A company uses "{answer}" for {sectionLabel}. Regulations: {regs}.
List 4 specific pains they face RIGHT NOW. First-person QA manager voice, max 12 words each.
Return ONLY a JSON array of 4 strings. No markdown.
```
**Key techniques:** First-person voice creates emotionally resonant pains. JSON-only forces parseable output. "RIGHT NOW" prevents generic future-tense answers.

### analyzeURL prompt pattern
```
You are a compliance research assistant. Based on your knowledge of this company URL: {url}
Provide: description (1 sentence), industry, likely applicable regulations..., estimated employee count, compliance maturity (startup/growing/mature), top 3 compliance risks.
Return ONLY JSON: {description,industry,regulations:[],size,maturity,risks:[]}. No markdown.
```
**Key technique:** Framing as "based on your knowledge" sets correct expectation that this is training-data-based, not live browsing.

### generateReport prompt pattern
```
You are a senior quality auditor and just completed a gap analysis for {company}.

COMPANY PROFILE: ...
ASSESSMENT ANSWERS WITH CONFIRMED PAINS: ...
MANUAL LABOUR COST: X hrs/week → $Y/year
SECTION CRITICALITY: ...

## Executive Summary        ← exact section structure enforced
## Critical Gaps by Module  ← with regulation clause refs
## Readiness for Next Audit ← pipe table format specified explicitly
## How Critical is eQMS?    ← 1–10 honest rating
## Pain Quantification      ← uses the $Y figure
## Quick Wins               ← actionable, pre-purchase
## Orcanos Module Fit       ← pipe table format specified explicitly
## Urgency Signal           ← 1 bold sentence
```
**Key techniques:**
- "Senior quality auditor" persona drives specific, credible language
- "Just completed" creates present-tense specificity
- Exact section headers in the prompt = Claude follows them exactly
- Pipe table format specified explicitly to ensure renderable output
- Cost figure included in prompt so Claude references actual numbers
- "Be honest, not a sales pitch" for the eQMS rating prevents inflated scores

### Improving report quality
To get better reports, expand the company profile section:
- Add product category (Class II device, SaMD, automotive Tier 1, etc.)
- Add headcount in quality department specifically
- Add number of active products / device families
- Add geographic markets (US only, EU+US, global)
- Add regulatory submission history (510k cleared, CE marked, etc.)

---

## Appendix: QMS Sections Reference

| Section | ID | Questions | Orcanos Module |
|---|---|---|---|
| Document Control | `doc_ctrl` | 6 | Document Management |
| Change Control | `change_ctrl` | 4 | Change Management |
| Training | `training` | 3 | Training Management |
| CAPA | `capa` | 4 | CAPA Management |
| NCR | `ncr` | 3 | Nonconformance Management |
| Audit Management | `audit_mgmt` | 4 | Audit Management |
| Supplier Management | `supplier` | 3 | Supplier Management |
| Calibration | `calibration` | 3 | Calibration Management |
| Incoming Inspection | `incoming` | 3 | Incoming Inspection |

## Appendix: ALM Sections Reference

| Section | ID | Questions | Orcanos Module |
|---|---|---|---|
| Requirements Management | `requirements` | 4 | Requirements Management |
| Risk Management | `risk_mgmt` | 3 | Risk Management |
| V&V Management | `testing` | 3 | Test Management |
| Design History File | `dhf` | 2 | DHF Management |

## Appendix: PMS Sections Reference

| Section | ID | Questions | Orcanos Module |
|---|---|---|---|
| Complaint Handling | `complaints` | 3 | Complaint Management |
| PMS Plan & Reporting | `pms_plan` | 2 | PMS Reporting |
| Vigilance | `vigilance` | 2 | Vigilance Management |

---

*End of documentation. File: `orcanos-full.jsx` (~1300 lines). For questions, continue in Claude Code with this document open.*
