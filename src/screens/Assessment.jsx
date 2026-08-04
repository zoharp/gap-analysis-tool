import { useCallback, useEffect, useMemo, useState } from "react";
import Icon from "../components/Icon.jsx";
import { questionsFor } from "../data/questions.js";

export default function Assessment({ profile, answers, setAnswers, onDone, onBack }) {
  const questions = useMemo(() => questionsFor(profile), [profile]);
  const [idx, setIdx] = useState(() => {
    const first = questions.findIndex((q) => !answers[q.id]);
    return first === -1 ? 0 : first;
  });

  const q = questions[idx];
  const isLast = idx === questions.length - 1;

  const choose = useCallback(
    (optionId) => {
      setAnswers({ ...answers, [q.id]: optionId });
      // Small pause so the selection is visibly registered before moving on.
      window.setTimeout(() => {
        if (isLast) onDone();
        else setIdx((i) => Math.min(questions.length - 1, i + 1));
      }, 190);
    },
    [answers, q, isLast, onDone, questions.length, setAnswers],
  );

  // Keyboard: 1–9 to answer, arrows to move.
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= q.options.length) {
        e.preventDefault();
        choose(q.options[n - 1].id);
      } else if (e.key === "ArrowLeft" && idx > 0) {
        setIdx((i) => i - 1);
      } else if (e.key === "ArrowRight" && answers[q.id] && !isLast) {
        setIdx((i) => i + 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [q, idx, answers, isLast, choose]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [idx]);

  if (!q) return null;

  const answeredAll = questions.every((x) => answers[x.id]);

  return (
    <div className="wrap-narrow sec">
      <div className="spread" style={{ marginBottom: 24 }}>
        <span className="eyebrow" style={{ margin: 0 }}>
          Step 2 of 3 · Assessment
        </span>
        <span className="muted num">
          {idx + 1} / {questions.length}
        </span>
      </div>

      <div className="assess-head">
        <div className="assess-icon" aria-hidden="true">
          <Icon name={q.icon} />
        </div>
        <div>
          <div className="assess-domain">{q.domain}</div>
          <div className="assess-clause">{q.clause}</div>
        </div>
      </div>

      <h2 className="assess-q">{q.q}</h2>
      <p className="assess-help">{q.help}</p>

      <div
        className={q.layout === "compact" ? "opts opts-compact" : "opts"}
        role="radiogroup"
        aria-label={q.q}
      >
        {q.options.map((o, i) => {
          const on = answers[q.id] === o.id;
          return (
            <button
              key={o.id}
              className={on ? "opt on" : "opt"}
              role="radio"
              aria-checked={on}
              onClick={() => choose(o.id)}
            >
              <span className="opt-key" aria-hidden="true">
                {on ? "✓" : i + 1}
              </span>
              <span className="opt-label">{o.label}</span>
            </button>
          );
        })}
      </div>

      <div className="nav-row no-print">
        <button
          className="btn btn-ghost"
          onClick={() => (idx === 0 ? onBack() : setIdx((i) => i - 1))}
        >
          ← Back
        </button>
        <div className="row">
          <span className="tiny kbd-hint" style={{ marginRight: 4 }}>
            Press 1-{q.options.length}
          </span>
          {answeredAll && (
            <button className="btn btn-primary" onClick={onDone}>
              See my results →
            </button>
          )}
        </div>
      </div>

      <p className="tiny" style={{ marginTop: 26 }}>
        Answer honestly - the report is only as useful as the input, and nothing
        here is shared until you choose to share it.
      </p>
    </div>
  );
}
