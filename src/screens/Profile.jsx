import { useEffect, useMemo, useRef, useState } from "react";
import CompanyBrief from "../components/CompanyBrief.jsx";
import Icon from "../components/Icon.jsx";
import {
  PROFILE_QUESTIONS,
  REGULATIONS,
  asArray,
  derivedRegulations,
  profileIsComplete,
} from "../data/profile.js";
import { questionsFor } from "../data/questions.js";

export default function Profile({
  profile,
  setProfile,
  suggested,
  clearSuggestion,
  brief,
  briefState,
  onNext,
  onBack,
}) {
  const refs = useRef({});
  const complete = profileIsComplete(profile);
  /**
   * The brief has already done its job by the time we get here: it was read on
   * the details step and its findings are on screen as `suggested` marks. So it
   * starts collapsed to a single line and the questions get the full column —
   * it is reference material now, not the thing being looked at.
   */
  const [briefOpen, setBriefOpen] = useState(false);

  const isAnswered = (q) =>
    q.multi ? asArray(profile[q.id]).length > 0 : Boolean(profile[q.id]);
  const answeredCount = PROFILE_QUESTIONS.filter(isAnswered).length;

  /**
   * Progressive disclosure: show everything answered so far plus the next one.
   * Five question blocks and 24 choices on screen at once was the single biggest
   * complaint about this step - it made a 30-second task look like a form.
   * Answered questions stay visible so any of them can still be changed.
   */
  const visible = useMemo(() => {
    const firstUnanswered = PROFILE_QUESTIONS.findIndex((q) => !isAnswered(q));
    if (firstUnanswered === -1) return PROFILE_QUESTIONS;
    return PROFILE_QUESTIONS.slice(0, firstUnanswered + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  // Scroll to the next unanswered question so the step feels like one motion.
  useEffect(() => {
    const next = PROFILE_QUESTIONS.find((q) =>
      q.multi ? asArray(profile[q.id]).length === 0 : !profile[q.id],
    );
    if (next && answeredCount > 0) {
      refs.current[next.id]?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [answeredCount]); // eslint-disable-line react-hooks/exhaustive-deps

  const derived = useMemo(() => {
    if (!profile.product || !profile.stage) return null;
    return { regs: derivedRegulations(profile), count: questionsFor(profile).length };
  }, [profile]);

  function pick(q, optionId) {
    if (q.multi) {
      const current = asArray(profile[q.id]);
      const next = current.includes(optionId)
        ? current.filter((x) => x !== optionId)
        : [...current, optionId];
      setProfile({ ...profile, [q.id]: next });
    } else {
      setProfile({ ...profile, [q.id]: optionId });
    }
    if (suggested?.[q.id]) clearSuggestion(q.id);
  }

  const isOn = (q, optionId) =>
    q.multi ? asArray(profile[q.id]).includes(optionId) : profile[q.id] === optionId;

  const anyPrefilled = Object.keys(suggested ?? {}).length > 0;

  const briefSummary =
    briefState === "loading"
      ? { title: "Reading your website…", sub: "This carries on while you answer." }
      : briefState === "failed"
        ? {
            title: "We couldn't read your website",
            sub: "The assessment is exactly as accurate without it.",
          }
        : {
            title: brief?.company || brief?.host || "Your company brief",
            // The panel's own header is hidden inside the strip, so the
            // confidence rides on this line rather than being said twice. As
            // text and not a pill: a pill plus the label plus the caret is more
            // than one line holds on a phone.
            sub: `What we read from your website${
              brief?.confidence ? ` · ${brief.confidence} confidence` : ""
            }`,
          };

  return (
    <div className="wrap sec">
      <div className="eyebrow">
        Step 2 of 4 · Your product
        <span className="step-count num">
          {answeredCount}/{PROFILE_QUESTIONS.length}
        </span>
      </div>
      <h2 style={{ marginBottom: 10 }}>Tell us about your product</h2>
      <p className="lead" style={{ marginBottom: 22, maxWidth: "52ch" }}>
        Five clicks. This tailors the assessment to your product, stage and size.
      </p>

      {anyPrefilled && (
        <div className="notice notice-col" role="status">
          <Icon name="spark" className="ic-lg" />
          <div>
            <b>Some answers are pre-filled from your website.</b> They are marked{" "}
            <span className="prefill-tag prefill-tag-inline">suggested</span> -
            click a different option if we got one wrong.
          </div>
        </div>
      )}

      {/* Collapsed by default, and it takes no column when it is closed — on this
          step the questions are the task and the brief is something to check. */}
      {briefState !== "idle" && (
        <div className={`brief-collapse${briefOpen ? " on" : ""}`}>
          <button
            type="button"
            className="brief-toggle"
            aria-expanded={briefOpen}
            aria-controls="company-brief"
            onClick={() => setBriefOpen((open) => !open)}
          >
            {briefState === "loading" ? (
              <span className="spinner" />
            ) : (
              <Icon name="globe" className="ic-lg" />
            )}
            <span className="brief-toggle-text">
              <b>{briefSummary.title}</b>
              <span className="brief-toggle-sub">{briefSummary.sub}</span>
            </span>
            <span className="brief-toggle-cta">{briefOpen ? "Hide" : "View"}</span>
            <span className="brief-caret" aria-hidden="true" />
          </button>
          {briefOpen && (
            <div id="company-brief">
              <CompanyBrief state={briefState} brief={brief} />
            </div>
          )}
        </div>
      )}

      <div className="split split-solo">
        <div className="split-main">
          {visible.map((q, qi) => {
            const suggestion = suggested?.[q.id];
            return (
              <div
                className={`q-block${q.multi ? " q-block-multi" : ""}`}
                key={q.id}
                ref={(el) => {
                  refs.current[q.id] = el;
                }}
              >
                <div className="q-head">
                  <div className="q-label">
                    <span className="num q-num">{String(qi + 1).padStart(2, "0")}</span>
                    {q.label}
                    {/* A multi-select looks identical to a single-select until
                        you have already got it wrong, so say so loudly. */}
                    {q.multi && <span className="multi-tag">Select all that apply</span>}
                  </div>
                  <div className="q-hint">{q.hint}</div>
                </div>

                <div
                  className="choices"
                  role={q.multi ? "group" : "radiogroup"}
                  aria-label={q.label}
                >
                  {q.options.map((o) => {
                    const on = isOn(q, o.id);
                    const isSuggested = suggestion === o.id && !on;
                    return (
                      <button
                        key={o.id}
                        type="button"
                        className={`choice${on ? " on" : ""}${isSuggested ? " suggested" : ""}`}
                        aria-pressed={on}
                        onClick={() => pick(q, o.id)}
                      >
                        {q.multi && (
                          <span className="tick" aria-hidden="true">
                            {on ? "✓" : ""}
                          </span>
                        )}
                        <span className="choice-icon" aria-hidden="true">
                          <Icon name={o.icon} />
                        </span>
                        <span className="choice-label">{o.label}</span>
                        <span className="choice-sub">{o.sub}</span>
                        {isSuggested && <span className="prefill-tag">suggested</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {derived && (
            <div className="card" style={{ marginBottom: 22 }}>
              <div className="sec-title" style={{ marginBottom: 10 }}>
                We will assess you against
              </div>
              <div className="row" style={{ marginBottom: 12 }}>
                {derived.regs.map((id) => (
                  <span className="chip chip-accent" key={id}>
                    {REGULATIONS[id].label}
                  </span>
                ))}
              </div>
              <p className="tiny">
                <b style={{ color: "var(--text-2)" }}>{derived.count} questions</b> next,
                one click each. Domains that do not apply have been removed.
              </p>
            </div>
          )}

          <div className="nav-row no-print">
            <button className="btn btn-ghost" onClick={onBack}>
              ← Back
            </button>
            <button className="btn btn-primary" disabled={!complete} onClick={onNext}>
              {complete ? "Start the assessment →" : "Continue →"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
