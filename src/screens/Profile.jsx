import { useEffect, useMemo, useRef } from "react";
import {
  PROFILE_QUESTIONS,
  derivedRegulations,
  REGULATIONS,
  profileIsComplete,
} from "../data/profile.js";
import { questionsFor } from "../data/questions.js";

export default function Profile({ profile, setProfile, onNext, onBack }) {
  const refs = useRef({});
  const complete = profileIsComplete(profile);

  // Auto-advance the page down to the next unanswered question. Keeps the whole
  // step feeling like one continuous motion rather than a form to fill in.
  const answeredCount = PROFILE_QUESTIONS.filter((q) => profile[q.id]).length;
  useEffect(() => {
    const next = PROFILE_QUESTIONS.find((q) => !profile[q.id]);
    if (next && answeredCount > 0) {
      refs.current[next.id]?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [answeredCount]); // eslint-disable-line react-hooks/exhaustive-deps

  const derived = useMemo(() => {
    if (!profile.product || !profile.stage) return null;
    return {
      regs: derivedRegulations(profile),
      count: questionsFor(profile).length,
    };
  }, [profile]);

  return (
    <div className="wrap sec">
      <div className="eyebrow">Step 1 of 3 · Profile</div>
      <h2 style={{ marginBottom: 10 }}>Tell us what we are assessing</h2>
      <p className="lead" style={{ marginBottom: 34, maxWidth: "56ch" }}>
        Five clicks. Your answers decide which regulations we hold you to and
        which parts of the assessment are relevant — so nobody gets asked about
        post-market vigilance while they are still in feasibility.
      </p>

      {PROFILE_QUESTIONS.map((q, qi) => (
        <div
          className="q-block"
          key={q.id}
          ref={(el) => {
            refs.current[q.id] = el;
          }}
        >
          <div className="q-head">
            <div className="q-label">
              <span className="num" style={{ color: "var(--text-3)", marginRight: 8 }}>
                {String(qi + 1).padStart(2, "0")}
              </span>
              {q.label}
            </div>
            <div className="q-hint">{q.hint}</div>
          </div>
          <div className="choices" role="group" aria-label={q.label}>
            {q.options.map((o) => {
              const on = profile[q.id] === o.id;
              return (
                <button
                  key={o.id}
                  className={on ? "choice on" : "choice"}
                  aria-pressed={on}
                  onClick={() => setProfile({ ...profile, [q.id]: o.id })}
                >
                  <span className="choice-icon" aria-hidden="true">
                    {o.icon}
                  </span>
                  <span className="choice-label">{o.label}</span>
                  <span className="choice-sub">{o.sub}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}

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
            That works out to <b style={{ color: "var(--text-2)" }}>{derived.count} questions</b> in
            the next step. Domains that do not apply to you have already been
            removed.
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
            : `${PROFILE_QUESTIONS.length - answeredCount} left`}
        </button>
      </div>
    </div>
  );
}
