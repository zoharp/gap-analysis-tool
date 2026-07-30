import OrcanosLogo from "./OrcanosLogo.jsx";

const STEPS = ["Details", "Product", "Assessment", "Results"];

export default function Header({ step, progress, onHome }) {
  return (
    <>
      <header className="hdr no-print">
        <div className="hdr-in">
          <button className="logo" onClick={onHome} aria-label="Orcanos Gap Scanner - start over">
            <OrcanosLogo className="logo-mark" height={19} />
            <span className="logo-rule" aria-hidden="true" />
            <span className="logo-sub">Gap Scanner</span>
          </button>

          {step > 0 && (
            <nav className="steps" aria-label="Progress">
              {STEPS.map((label, i) => {
                const n = i + 1;
                const cls = n === step ? "step on" : n < step ? "step done" : "step";
                return (
                  <span key={label} className={cls}>
                    <span className="step-dot" aria-hidden="true" />
                    {label}
                  </span>
                );
              })}
            </nav>
          )}
        </div>
      </header>
      {step > 0 && (
        <div className="bar no-print">
          <div
            className="bar-fill"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
      )}
    </>
  );
}
