import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "../components/Icon.jsx";
import ScoreRing from "../components/ScoreRing.jsx";
import Markdown from "../components/Markdown.jsx";
import { computeResults, encodeState } from "../lib/scoring.js";
import { BANDS, BENCHMARK_SOURCE } from "../data/benchmarks.js";
import { SIZE_META } from "../data/profile.js";
import { streamReport } from "../lib/api.js";
import { riskColor } from "../lib/tokens.js";

const DEMO_BASE = "https://www.orcanos.com/schedule-demo";

/**
 * Every link out of this tool carries attribution, so a booking that started
 * here is recognisable on the far side. `utm_campaign=gap_analysis` is the
 * handle to filter on; `utm_content` names which of the two buttons was
 * clicked, since one sits under the quick wins and the other at the foot of the
 * page and they convert very differently.
 */
function demoUrl(placement) {
  const params = new URLSearchParams({
    utm_source: "gap_scanner",
    utm_medium: "referral",
    utm_campaign: "gap_analysis",
    utm_content: placement,
  });
  return `${DEMO_BASE}?${params}`;
}

/**
 * A percentage on a bar tells you nothing until it has a word next to it. Same
 * thresholds as the score bands, so the domain rows and the headline score can
 * never disagree about what "60" means.
 */
function severity(pct) {
  if (pct < 40) return { label: "Critical", tone: "red" };
  if (pct < 60) return { label: "High", tone: "amber" };
  if (pct < 80) return { label: "Medium", tone: "blue" };
  return { label: "Low", tone: "green" };
}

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
  // Thirteen domain rows is a wall. The weakest six are the ones that matter;
  // the rest are one click away and all of them still print.
  const [allDomains, setAllDomains] = useState(false);
  const abortRef = useRef(null);
  const startedRef = useRef(false);

  // "idle" is the pre-mount state and lasts milliseconds, but it is still a
  // state in which no memo exists. An error is not pending: everything on the
  // page is local (rule 2), so a failed memo should not block the PDF.
  const reportPending = reportState === "idle" || reportState === "streaming";

  const shareUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}${window.location.pathname}#r=${encodeState(profile, answers)}`;
  }, [profile, answers]);

  // Everything the destination needs to complete the record. Held in one place
  // because it is posted twice: once when this screen mounts, and again if the
  // prospect clicks through to book. The second post must carry it all - the
  // Supabase upsert writes every column it is given, so omitting these would
  // blank the score on the row we already wrote.
  const leadSnapshot = useMemo(
    () => ({
      stage: "completed",
      score: r.overall,
      band: r.band.label,
      auditRisk: r.auditRisk,
      annualCost: r.effort.annualCost,
      profile,
      answers,
      weakest: r.weakest.map((d) => d.domain),
      shareUrl,
    }),
    [r, profile, answers, shareUrl],
  );

  /**
   * A demo click is the strongest buying signal this tool produces, so it goes
   * on the record rather than only into web analytics - the UTMs tell you a
   * booking came from here, this tells you *who* clicked even if they never
   * book. Fire-and-forget: the link opens in a new tab, so this page stays
   * alive and the post completes. It must never delay or block the navigation.
   */
  function trackDemoClick(placement) {
    onCaptureLead?.({
      ...leadSnapshot,
      demoClicked: true,
      demoClickedAt: new Date().toISOString(),
      demoPlacement: placement,
    });
  }

  // The lead was already captured at step 1, so there is nothing to gate: start
  // writing the report the moment the results screen mounts. Re-post the lead
  // with the score attached so the CRM record is complete.
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    // captureLead returns the session id it posted under, minting one if this
    // is somehow the first post. /api/report needs it to file the finished memo
    // against this same record — without it the memo is generated, read once
    // and lost.
    const sessionId = onCaptureLead?.(leadSnapshot) ?? "";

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
        // Storage only: which lead record the finished memo belongs to. Like
        // `email` it is an id, never prompt input. Empty on a share link, where
        // there is no lead row to file anything against.
        sessionId: lead?.email ? sessionId : "",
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

        {/* What the number means. A bare 53/100 was being read as a percentage
            of nothing in particular. */}
        <div className="scale" aria-hidden="true">
          {BANDS.map((b) => (
            <div
              className={`scale-seg tone-${b.tone}${b.id === r.band.id ? " on" : ""}`}
              key={b.id}
            >
              <span className="scale-name">{b.label}</span>
              <span className="scale-range num">
                {b.min}-{b.max}
              </span>
            </div>
          ))}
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

      {/* ── Quick wins ─────────────────────────────────────────────────────────
          Moved directly under the score: this is the section people came for,
          and it used to sit below two long cards they had to scroll past. */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="sec-title">Quick wins you can start today</div>
        {r.weakest.map((d, i) => (
          <div className="action" key={d.id}>
            <span className="action-n">{i + 1}</span>
            <div className="action-body">
              <h4>{d.domain}</h4>
              <p>{d.remediation}</p>
            </div>
          </div>
        ))}
        <div className="inline-cta no-print">
          <span className="tiny">Want these worked through with you?</span>
          <a
            className="btn btn-primary"
            href={demoUrl("quick_wins")}
            target="_blank"
            rel="noopener"
            onClick={() => trackDemoClick("quick_wins")}
          >
            Book a 30-minute walkthrough →
          </a>
        </div>
      </div>

      {/* ── Domain breakdown ───────────────────────────────────────────────── */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="sec-title">Highest risk areas</div>
        {r.sortedDomains.map((d, i) => (
          <div
            className={`dom${!allDomains && i >= 6 ? " dom-hidden" : ""}`}
            key={d.id}
          >
            <div className="dom-top">
              <Icon name={d.icon} className="ic-dom" />
              <span className="dom-name">{d.domain}</span>
              <span className={`sev tone-${severity(d.pct).tone}`}>
                {severity(d.pct).label}
              </span>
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
        {r.sortedDomains.length > 6 && (
          <button
            className="btn btn-ghost dom-more no-print"
            onClick={() => setAllDomains((v) => !v)}
          >
            {allDomains
              ? "Show the six weakest only"
              : `Show all ${r.sortedDomains.length} areas →`}
          </button>
        )}
      </div>

      {/* ── Cost model ─────────────────────────────────────────────────────── */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="sec-title">Estimated cost of manual quality work</div>
        <div className="cost-head">
          <span className="cost-big">${r.effort.annualCost.toLocaleString()}</span>
          <span className="muted">per year in quality administration</span>
        </div>

        {/* The arithmetic stays on screen rather than behind a disclosure. A
            number this size reads as invented without it, and a collapsed
            <details> does not render its body in print - so the PDF, which is
            the copy that gets forwarded, would have shown the figure with no
            working at all. */}
        <p className="tiny" style={{ maxWidth: "62ch" }}>
          <b style={{ color: "var(--text-2)" }}>{r.effort.hoursPerWeek} hrs/week</b> ×
          46 working weeks × ${r.effort.rate}/hr blended. The hours come from your
          answers - only the gaps generate effort.
        </p>

        {r.effort.lines.length > 0 && (
          <div className="row" style={{ marginTop: 12 }}>
            {r.effort.lines.slice(0, 5).map((l) => (
              <span className="chip" key={l.domain}>
                {l.domain} · <b className="num">{l.hours}h</b>
              </span>
            ))}
          </div>
        )}

        {/* Benchmark lives here rather than beside the score: it is context for
            the numbers, not the headline. */}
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

      {/* ── Written assessment ─────────────────────────────────────────────── */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="spread" style={{ marginBottom: 18 }}>
          <div className="row">
            <Icon name="memo" className="ic-sec" />
            <span className="sec-title" style={{ margin: 0 }}>
              Executive summary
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
        <a
          className="btn btn-primary btn-lg"
          href={demoUrl("footer_cta")}
          target="_blank"
          rel="noopener"
          onClick={() => trackDemoClick("footer_cta")}
        >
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
          {/* Printing mid-stream captures a half-written memo, and the reader
              has no way to tell that is what happened — the PDF just ends. The
              score, domains and quick wins are all rendered by now, so the only
              thing being waited on is the memo. */}
          <button
            className="btn btn-ghost"
            onClick={() => window.print()}
            disabled={reportPending}
            aria-busy={reportPending}
          >
            {reportPending ? "Generating…" : "Print / save PDF"}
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
