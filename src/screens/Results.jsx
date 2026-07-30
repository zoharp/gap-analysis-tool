import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "../components/Icon.jsx";
import ScoreRing from "../components/ScoreRing.jsx";
import Markdown from "../components/Markdown.jsx";
import { computeResults, encodeState } from "../lib/scoring.js";
import { BENCHMARK_SOURCE } from "../data/benchmarks.js";
import { SIZE_META } from "../data/profile.js";
import { streamReport } from "../lib/api.js";
import { riskColor } from "../lib/tokens.js";

const DEMO_URL = "https://www.orcanos.com/schedule-demo";

export default function Results({
  profile,
  answers,
  lead,
  brief,
  onCaptureLead,
  onRestart,
}) {
  const sizeMeta = SIZE_META[profile.size] ?? SIZE_META.s3;
  const [rate, setRate] = useState(sizeMeta.defaultRate);

  const r = useMemo(() => computeResults(profile, answers, rate), [profile, answers, rate]);

  const [report, setReport] = useState("");
  const [reportState, setReportState] = useState("idle"); // idle|streaming|done|error
  const [reportError, setReportError] = useState("");
  const [copied, setCopied] = useState(false);
  const abortRef = useRef(null);
  const startedRef = useRef(false);

  const shareUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}${window.location.pathname}#r=${encodeState(profile, answers)}`;
  }, [profile, answers]);

  // The lead was already captured at step 1, so there is nothing to gate: start
  // writing the report the moment the results screen mounts. Re-post the lead
  // with the score attached so the CRM record is complete.
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    onCaptureLead?.({
      stage: "completed",
      score: r.overall,
      band: r.band.label,
      auditRisk: r.auditRisk,
      annualCost: r.effort.annualCost,
      profile,
      answers,
      weakest: r.weakest.map((d) => d.domain),
      shareUrl,
    });

    const ctl = new AbortController();
    abortRef.current = ctl;
    setReportState("streaming");

    streamReport(
      {
        profile,
        answers,
        hourlyRate: rate,
        lead: { company: lead?.company ?? "", name: lead?.name ?? "" },
        // Rate-limiting only: /api/report counts reports per email domain and
        // never lets this value near the prompt. Absent on a share link, which
        // is why that quota is optional server-side.
        email: lead?.email ?? "",
        brief: brief?.ok ? brief.markdown : "",
      },
      setReport,
      ctl.signal,
    )
      .then(() => setReportState("done"))
      .catch((err) => {
        if (err.name === "AbortError") return;
        setReportError(err.message);
        setReportState("error");
      });

    return () => {
      ctl.abort();
      // Release the guard so a remount can restart. Without this, React's
      // StrictMode mount → unmount → remount cycle aborts the only request and
      // then refuses to start another, so no report ever arrives in dev.
      startedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function copyLink() {
    navigator.clipboard?.writeText(shareUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    });
  }

  return (
    <div className="wrap sec">
      <div className="eyebrow">Step 4 of 4 · Your result</div>
      <h2 style={{ marginBottom: 6 }}>
        {lead?.company ? `${lead.company} - ` : ""}compliance readiness
      </h2>
      <p className="muted" style={{ marginBottom: 24 }}>
        {r.summary.product} · {r.summary.stage} · {r.summary.size}
      </p>

      {/* ── Headline score ─────────────────────────────────────────────────── */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="score-panel">
          <ScoreRing score={r.overall} tone={r.band.tone} />
          <div>
            <span className={`band tone-${r.band.tone}`}>{r.band.label}</span>
            <p className="lead" style={{ marginBottom: 14 }}>
              {r.band.verdict}
            </p>
            <div className="row">
              {r.regulations.map((reg) => (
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
            <span className="bench-peer" style={{ left: `${r.benchmark}%` }} aria-hidden="true" />
            <span className="bench-you" style={{ left: `${r.overall}%` }} aria-hidden="true" />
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
            {BENCHMARK_SOURCE} for a {r.summary.size?.toLowerCase()} company at the
            “{r.summary.stage?.toLowerCase()}” stage. Indicative, not a statistical
            benchmark.
          </p>
        </div>
      </div>

      {/* ── Tiles ──────────────────────────────────────────────────────────── */}
      <div className="tiles" style={{ marginBottom: 14 }}>
        <div className="tile">
          <div className="tile-label">Audit risk</div>
          <div
            className="tile-value"
            style={{
              color:
                r.auditRisk >= 7 ? "var(--red)" : r.auditRisk >= 4 ? "var(--amber)" : "var(--green)",
            }}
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
            {r.weakest[0]?.domain ?? "-"}
          </div>
          <div className="tile-note">{r.weakest[0]?.pct ?? 0}% maturity</div>
        </div>
        <div className="tile">
          <div className="tile-label">Systems in use</div>
          <div className="tile-value">{r.fragmentation.count}</div>
          <div className="tile-note">
            {r.fragmentation.verdict === "fragmented"
              ? "evidence split across tools"
              : r.fragmentation.verdict === "single-system"
                ? "one dedicated platform"
                : "for the whole quality system"}
          </div>
        </div>
      </div>

      {r.fragmentation.verdict === "fragmented" && !r.fragmentation.hasEqms && (
        <div className="notice notice-warn" style={{ marginBottom: 14 }}>
          <Icon name="risk" className="ic-lg" />
          <div>
            <b>
              Your quality system spans {r.fragmentation.count} separate tools, none
              of them purpose-built.
            </b>{" "}
            That is a finding in its own right: no single system holds the whole
            evidence trail, so every audit question becomes a reconciliation
            exercise across tools that were never designed to agree with each other.
          </div>
        </div>
      )}

      {/* ── Domain breakdown ───────────────────────────────────────────────── */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="sec-title">Where the risk sits - weakest first</div>
        {r.sortedDomains.map((d) => (
          <div className="dom" key={d.id}>
            <div className="dom-top">
              <Icon name={d.icon} className="ic-dom" />
              <span className="dom-name">{d.domain}</span>
              <span className="dom-pct" style={{ color: riskColor(d.pct) }}>
                {d.pct}%
              </span>
            </div>
            <div className="dom-track">
              <div
                className="dom-fill"
                style={{ width: `${Math.max(d.pct, 2)}%`, background: riskColor(d.pct) }}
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

      {/* ── Cost model ─────────────────────────────────────────────────────── */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="sec-title">What the manual work is costing you</div>
        <div className="cost-head">
          <span className="cost-big">${r.effort.annualCost.toLocaleString()}</span>
          <span className="muted">per year in quality administration</span>
        </div>
        <p className="tiny" style={{ maxWidth: "62ch" }}>
          Derived from your answers, not from a form you filled in:{" "}
          <b style={{ color: "var(--text-2)" }}>{r.effort.hoursPerWeek} hrs/week</b> × 46
          working weeks × ${r.effort.rate}/hr blended. Domains you scored well on
          contribute nothing - only the gaps generate effort.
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

      {/* ── Quick wins ─────────────────────────────────────────────────────── */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="sec-title">Do these three things first - no budget required</div>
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

      {/* ── Written assessment ─────────────────────────────────────────────── */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="spread" style={{ marginBottom: 18 }}>
          <div className="row">
            <Icon name="memo" className="ic-sec" />
            <span className="sec-title" style={{ margin: 0 }}>
              Auditor's assessment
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
              unaffected - they are calculated locally and do not depend on this
              step.
            </p>
          </>
        ) : (
          <>
            <Markdown text={report} streaming={reportState === "streaming"} />
            {!report && reportState === "streaming" && (
              <p className="muted">Reading your answers…</p>
            )}
          </>
        )}
      </div>

      {/* ── CTA ────────────────────────────────────────────────────────────── */}
      <div className="cta" style={{ marginBottom: 20 }}>
        <h3 className="h3" style={{ marginBottom: 8 }}>
          Want to see what closing these gaps looks like?
        </h3>
        <p
          className="lead"
          style={{ fontSize: 14.5, maxWidth: "50ch", margin: "0 auto 18px" }}
        >
          Bring this report to a 30-minute walkthrough. We will work through your
          three weakest domains specifically.
        </p>
        <a className="btn btn-primary btn-lg" href={DEMO_URL} target="_blank" rel="noopener">
          Schedule a demo →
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
