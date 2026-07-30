import { useEffect, useMemo, useRef } from "react";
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

  const answeredCount = PROFILE_QUESTIONS.filter((q) =>
    q.multi ? asArray(profile[q.id]).length > 0 : Boolean(profile[q.id]),
  ).length;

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

  return (
    <div className="wrap sec">
      <div className="eyebrow">Step 2 of 4 · Your product</div>
      <h2 style={{ marginBottom: 10 }}>What are we assessing?</h2>
      <p className="lead" style={{ marginBottom: 22, maxWidth: "58ch" }}>
        Your answers decide which regulations we hold you to and which parts of
        the assessment are relevant - so nobody gets asked about post-market
        vigilance while they are still in feasibility.
      </p>

      {anyPrefilled && (
        <div className="notice" role="status">
          <Icon name="spark" className="ic-lg" />
          <div>
            <b>We pre-filled some answers from your website.</b> They are marked{" "}
            <span className="prefill-tag prefill-tag-inline">suggested</span> -
            check each one and click a different option if we got it wrong.
          </div>
        </div>
      )}

      <div className="split">
        <div className="split-main">
          {PROFILE_QUESTIONS.map((q, qi) => {
            const suggestion = suggested?.[q.id];
            return (
              <div
                className="q-block"
                key={q.id}
                ref={(el) => {
                  refs.current[q.id] = el;
                }}
              >
                <div className="q-head">
                  <div className="q-label">
                    <span className="num q-num">{String(qi + 1).padStart(2, "0")}</span>
                    {q.label}
                    {q.multi && <span className="field-optional">pick all that apply</span>}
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
                Based on your answers, we will assess you against
              </div>
              <div className="row" style={{ marginBottom: 12 }}>
                {derived.regs.map((id) => (
                  <span className="chip chip-accent" key={id}>
                    {REGULATIONS[id].label}
                  </span>
                ))}
              </div>
              <p className="tiny">
                That works out to{" "}
                <b style={{ color: "var(--text-2)" }}>{derived.count} questions</b> in
                the next step, one click each. Domains that do not apply to you
                have already been removed.
              </p>
            </div>
          )}

          <div className="nav-row no-print">
            <button className="btn btn-ghost" onClick={onBack}>
              ← Back
            </button>
            <button className="btn btn-primary" disabled={!complete} onClick={onNext}>
              {complete
                ? "Start the assessment →"
                : `${PROFILE_QUESTIONS.length - answeredCount} to go`}
            </button>
          </div>
        </div>

        <div className="split-side">
          <CompanyBrief state={briefState} brief={brief} />
        </div>
      </div>
    </div>
  );
}
