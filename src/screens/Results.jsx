import { useEffect, useMemo, useRef, useState } from "react";
import ScoreRing from "../components/ScoreRing.jsx";
import Markdown from "../components/Markdown.jsx";
import { computeResults, encodeState } from "../lib/scoring.js";
import { BENCHMARK_SOURCE } from "../data/benchmarks.js";
import { SIZE_META } from "../data/profile.js";
import { streamReport, submitLead } from "../lib/api.js";

const DEMO_URL = "https://www.orcanos.com/request-a-demo/";

const toneOf = (pct) =>
  pct <= 25 ? "red" : pct <= 50 ? "amber" : pct <= 75 ? "blue" : "green";
const colorOf = (pct) =>
  ({ red: "#f87171", amber: "#fbbf24", blue: "#4f8ef7", green: "#34d399" })[
    toneOf(pct)
  ];

export default function Results({ profile, answers, onRestart }) {
  const sizeMeta = SIZE_META[profile.size] ?? SIZE_META.s3;
  const [rate, setRate] = useState(sizeMeta.defaultRate);

  const r = useMemo(
    () => computeResults(profile, answers, rate),
    [profile, answers, rate],
  );

  const [lead, setLead] = useState({
    name: "",
    email: "",
    company: "",
    website: "", // honeypot
  });
  const [gateState, setGateState] = useState("closed"); // closed | sending | open
  const [gateError, setGateError] = useState("");
  const [report, setReport] = useState("");
  const [reportState, setReportState] = useState("idle"); // idle | streaming | done | error
  const [reportError, setReportError] = useState("");
  const [copied, setCopied] = useState(false);
  const abortRef = useRef(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const shareUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}${window.location.pathname}#r=${encodeState(profile, answers)}`;
  }, [profile, answers]);

  async function unlock(e) {
    e.preventDefault();
    setGateError("");
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(lead.email.trim())) {
      setGateError("Enter a valid work email address.");
      return;
    }
    setGateState("sending");

    try {
      await submitLead({
        ...lead,
        score: r.overall,
        band: r.band.label,
        auditRisk: r.auditRisk,
        annualCost: r.effort.annualCost,
        profile,
        answers,
        weakest: r.weakest.map((d) => d.domain),
        shareUrl,
        source: typeof document !== "undefined" ? document.referrer : "",
      });
    } catch (err) {
      // A CRM outage must not cost the user their report — log and continue.
      console.warn("lead capture failed:", err.message);
    }

    setGateState("open");
    setReportState("streaming");
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      await streamReport(
        { profile, answers, hourlyRate: rate, lead },
        setReport,
        ctrl.signal,
      );
      setReportState("done");
    } catch (err) {
      if (err.name === "AbortError") return;
      setReportError(err.message);
      setReportState("error");
    }
  }

  function copyLink() {
    navigator.clipboard?.writeText(shareUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    });
  }

  const bandTone = `tone-${r.band.tone}`;

  return (
    <div className="wrap sec">
      {/* ── Headline score ───────────────────────────────────────────────── */}
      <div className="eyebrow">Step 3 of 3 · Your result</div>
      <h2 style={{ marginBottom: 24 }}>Compliance readiness assessment</h2>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="score-panel">
          <ScoreRing score={r.overall} tone={r.band.tone} />
          <div>
            <span className={`band ${bandTone}`}>{r.band.label}</span>
            <p className="lead" style={{ marginBottom: 14 }}>
              {r.band.verdict}
            </p>
            <div className="row">
              {r.regulations.slice(0, 5).map((reg) => (
                <span className="chip" key={reg.id}>
                  {reg.label}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="bench">
          <div className="spread">
            <span className="sec-title" style={{ margin: 0 }}>
              Against comparable companies
            </span>
            <span
              className="num"
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: r.vsBenchmark >= 0 ? "var(--green)" : "var(--amber)",
              }}
            >
              {r.vsBenchmark >= 0 ? "+" : ""}
              {r.vsBenchmark} pts
            </span>
          </div>
          <div className="bench-track">
            <span
              className="bench-peer"
              style={{ left: `${r.benchmark}%` }}
              aria-hidden="true"
            />
            <span
              className="bench-you"
              style={{ left: `${r.overall}%` }}
              aria-hidden="true"
            />
          </div>
          <div className="bench-legend">
            <span>
              You · <b style={{ color: "var(--text)" }}>{r.overall}</b>
            </span>
            <span>
              Typical · <b style={{ color: "var(--text-2)" }}>{r.benchmark}</b>
            </span>
          </div>
          <p className="tiny" style={{ marginTop: 8 }}>
            {BENCHMARK_SOURCE} for a {r.summary.size?.toLowerCase()} company at
            the “{r.summary.stage?.toLowerCase()}” stage. Indicative, not a
            statistical benchmark.
          </p>
        </div>
      </div>

      {/* ── Tiles ────────────────────────────────────────────────────────── */}
      <div className="tiles" style={{ marginBottom: 14 }}>
        <div className="tile">
          <div className="tile-label">Audit risk</div>
          <div
            className="tile-value"
            style={{ color: r.auditRisk >= 7 ? "var(--red)" : r.auditRisk >= 4 ? "var(--amber)" : "var(--green)" }}
          >
            {r.auditRisk}/10
          </div>
          <div className="tile-note">{r.summary.deadline}</div>
        </div>
        <div className="tile">
          <div className="tile-label">Manual effort</div>
          <div className="tile-value">{r.effort.hoursPerWeek}</div>
          <div className="tile-note">hours per week on quality admin</div>
        </div>
        <div className="tile">
          <div className="tile-label">Weakest area</div>
          <div className="tile-value" style={{ fontSize: 17, lineHeight: 1.3 }}>
            {r.weakest[0]?.domain ?? "—"}
          </div>
          <div className="tile-note">{r.weakest[0]?.pct ?? 0}% maturity</div>
        </div>
        <div className="tile">
          <div className="tile-label">Domains scored</div>
          <div className="tile-value">{r.answeredCount}</div>
          <div className="tile-note">against {r.regulations.length} regulations</div>
        </div>
      </div>

      {/* ── Domain breakdown ─────────────────────────────────────────────── */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="sec-title">Where the risk sits — weakest first</div>
        {r.sortedDomains.map((d) => (
          <div className="dom" key={d.id}>
            <div className="dom-top">
              <span aria-hidden="true">{d.icon}</span>
              <span className="dom-name">{d.domain}</span>
              <span className="dom-pct" style={{ color: colorOf(d.pct) }}>
                {d.pct}%
              </span>
            </div>
            <div className="dom-track">
              <div
                className="dom-fill"
                style={{ width: `${Math.max(d.pct, 2)}%`, background: colorOf(d.pct) }}
              />
            </div>
            <div className="dom-answer">
              You said: <b>{d.answer}</b>
            </div>
            <div className="dom-pain">{d.pain}</div>
            <div className="dom-clause">Clause exposure · {d.clause}</div>
          </div>
        ))}
      </div>

      {/* ── Cost model ───────────────────────────────────────────────────── */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="sec-title">What the manual work is costing you</div>
        <div className="cost-head">
          <span className="cost-big">${r.effort.annualCost.toLocaleString()}</span>
          <span className="muted">per year in quality administration</span>
        </div>
        <p className="tiny" style={{ maxWidth: "62ch" }}>
          Derived from your answers, not from a form you filled in:{" "}
          <b style={{ color: "var(--text-2)" }}>{r.effort.hoursPerWeek} hrs/week</b> ×
          46 working weeks × ${r.effort.rate}/hr blended. Domains you scored well
          on contribute nothing — only the gaps generate effort.
        </p>

        {r.effort.lines.length > 0 && (
          <div className="row" style={{ marginTop: 14 }}>
            {r.effort.lines.slice(0, 5).map((l) => (
              <span className="chip" key={l.domain}>
                {l.domain} · <b className="num">{l.hours}h</b>
              </span>
            ))}
          </div>
        )}

        <div className="slider-row no-print">
          <label className="tiny" htmlFor="rate" style={{ whiteSpace: "nowrap" }}>
            Blended hourly rate
          </label>
          <input
            id="rate"
            type="range"
            min="30"
            max="150"
            step="5"
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
          />
          <span className="num" style={{ fontWeight: 700, minWidth: 52 }}>
            ${rate}/hr
          </span>
        </div>
      </div>

      {/* ── Quick wins ───────────────────────────────────────────────────── */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="sec-title">Do these three things first — no budget required</div>
        {r.weakest.map((d, i) => (
          <div className="action" key={d.id}>
            <span className="action-n">{i + 1}</span>
            <div className="action-body">
              <h4>{d.domain}</h4>
              <p>{d.remediation}</p>
            </div>
          </div>
        ))}
      </div>

      {/* ── Gate / report ────────────────────────────────────────────────── */}
      {gateState !== "open" ? (
        <div className="gate no-print" style={{ marginBottom: 14 }}>
          <h3 className="h3" style={{ marginBottom: 8 }}>
            Get the full written assessment
          </h3>
          <p className="lead" style={{ fontSize: 14.5, marginBottom: 20, maxWidth: "58ch" }}>
            An auditor-style memo built from your answers: what an auditor opens
            with, a readiness table by area, the real cost of staying manual, and
            an honest rating of how much you actually need a dedicated eQMS.
            Written for a VP of Quality, not a marketing funnel.
          </p>

          <form onSubmit={unlock}>
            <div className="field-grid">
              <label className="field">
                <span className="field-label">Your name</span>
                <input
                  type="text"
                  autoComplete="name"
                  value={lead.name}
                  onChange={(e) => setLead({ ...lead, name: e.target.value })}
                  placeholder="Dana Levi"
                />
              </label>
              <label className="field">
                <span className="field-label">Company</span>
                <input
                  type="text"
                  autoComplete="organization"
                  value={lead.company}
                  onChange={(e) => setLead({ ...lead, company: e.target.value })}
                  placeholder="Acme Medical"
                />
              </label>
            </div>
            <label className="field">
              <span className="field-label">Work email *</span>
              <input
                type="email"
                required
                autoComplete="email"
                value={lead.email}
                onChange={(e) => setLead({ ...lead, email: e.target.value })}
                placeholder="dana@acmemedical.com"
              />
            </label>

            {/* Honeypot — hidden from humans, irresistible to bots. */}
            <input
              className="hp"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              value={lead.website}
              onChange={(e) => setLead({ ...lead, website: e.target.value })}
            />

            {gateError && <div className="err">{gateError}</div>}

            <button
              className="btn btn-primary btn-block btn-lg"
              style={{ marginTop: 8 }}
              disabled={gateState === "sending"}
            >
              {gateState === "sending" ? (
                <>
                  <span className="spinner" /> Preparing your assessment…
                </>
              ) : (
                "Generate my written assessment →"
              )}
            </button>
            <p className="tiny" style={{ marginTop: 12 }}>
              We will email you the assessment and may follow up once. No list,
              no drip sequence. Your score above is yours either way.
            </p>
          </form>
        </div>
      ) : (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="spread" style={{ marginBottom: 18 }}>
            <div className="row">
              <span className="logo-mark" aria-hidden="true">
                ⚡
              </span>
              <span className="sec-title" style={{ margin: 0 }}>
                Auditor's assessment
                {lead.company ? ` — ${lead.company}` : ""}
              </span>
            </div>
            {reportState === "streaming" && (
              <span className="row muted" style={{ fontSize: 12 }}>
                <span className="spinner" /> writing…
              </span>
            )}
          </div>

          {reportState === "error" ? (
            <>
              <p className="err">{reportError}</p>
              <p className="tiny" style={{ marginTop: 8 }}>
                Your score, findings and quick wins above are complete and
                unaffected — they are calculated locally and do not depend on
                this step.
              </p>
            </>
          ) : (
            <Markdown text={report} streaming={reportState === "streaming"} />
          )}

          {!report && reportState === "streaming" && (
            <p className="muted">Reading your answers…</p>
          )}
        </div>
      )}

      {/* ── Actions ──────────────────────────────────────────────────────── */}
      <div className="cta" style={{ marginBottom: 20 }}>
        <h3 className="h3" style={{ marginBottom: 8 }}>
          Want to see what closing these gaps looks like?
        </h3>
        <p className="lead" style={{ fontSize: 14.5, maxWidth: "50ch", margin: "0 auto 18px" }}>
          Bring this report to a 30-minute walkthrough. We will work through your
          three weakest domains specifically.
        </p>
        <a className="btn btn-primary btn-lg" href={DEMO_URL} target="_blank" rel="noopener">
          Book a walkthrough →
        </a>
      </div>

      <div className="nav-row no-print">
        <button className="btn btn-ghost" onClick={onRestart}>
          ← Start over
        </button>
        <div className="row">
          <button className="btn btn-ghost" onClick={copyLink}>
            {copied ? "✓ Link copied" : "Copy share link"}
          </button>
          <button className="btn btn-ghost" onClick={() => window.print()}>
            Print / save PDF
          </button>
        </div>
      </div>

      <p className="tiny" style={{ marginTop: 26 }}>
        This assessment is a self-reported maturity indicator, not a regulatory
        audit, certification, or legal advice. Scores and cost estimates are
        derived from the answers given and should be verified against your actual
        records before any decision is taken on them.
      </p>
    </div>
  );
}
