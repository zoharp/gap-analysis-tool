const FEATURES = [
  {
    icon: "\u{1F3AF}",
    title: "A score, not a sales pitch",
    body: "Every answer carries a fixed maturity weighting. The result is the same whoever runs it, and it is comparable over time.",
  },
  {
    icon: "\u{1F50E}",
    title: "The findings an auditor would raise",
    body: "Each gap is mapped to the clause it sits under — ISO 13485 §4.2.4, 21 CFR 820.100, MDR Annex II — and what you would be asked to produce.",
  },
  {
    icon: "\u{23F1}\u{FE0F}",
    title: "Ninety seconds, all clicks",
    body: "Eleven questions, no typing, no document uploads. Skip nothing and you are done before your coffee cools.",
  },
  {
    icon: "\u{1F4C4}",
    title: "A memo you can forward",
    body: "You get a written assessment addressed to a VP of Quality, not a lead-gen brochure. Print it, send it, take it into a board meeting.",
  },
];

const REGS = [
  "ISO 13485:2016",
  "FDA 21 CFR 820 / QMSR",
  "EU MDR 2017/745",
  "ISO 14971:2019",
  "IEC 62304",
  "EU IVDR",
  "21 CFR 210/211",
];

export default function Landing({ onStart }) {
  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div className="hero-badge">
            <span aria-hidden="true">⚡</span> Free · No call required · No credit card
          </div>
          <h1>
            How audit-ready are you, <span className="accent">really?</span>
          </h1>
          <p className="lead">
            Answer eleven questions about how your quality system actually works
            today — not how the SOP says it works — and get a scored gap
            analysis with the specific findings an auditor would raise, mapped
            to the clauses they sit under.
          </p>
          <div className="hero-cta">
            <button className="btn btn-primary btn-lg" onClick={onStart}>
              Start the assessment →
            </button>
            <span className="muted">Takes about 90 seconds</span>
          </div>

          <div className="hero-meta">
            <span className="hero-meta-item">
              <b>11</b> questions
            </span>
            <span className="hero-meta-item">
              <b>0</b> documents to upload
            </span>
            <span className="hero-meta-item">
              <b>13</b> quality domains scored
            </span>
            <span className="hero-meta-item">
              Score shown <b>before</b> any email
            </span>
          </div>
        </div>
      </section>

      <section className="wrap feature-grid">
        {FEATURES.map((f) => (
          <div className="feature" key={f.title}>
            <span className="feature-icon" aria-hidden="true">
              {f.icon}
            </span>
            <h3>{f.title}</h3>
            <p>{f.body}</p>
          </div>
        ))}
      </section>

      <section className="wrap">
        <div className="sec-title">Assessed against</div>
        <div className="reg-strip">
          {REGS.map((r) => (
            <span className="chip" key={r}>
              {r}
            </span>
          ))}
        </div>
      </section>

      <section className="wrap">
        <div className="cta">
          <h2 style={{ marginBottom: 10 }}>
            Most companies discover their gaps during the audit.
          </h2>
          <p className="lead" style={{ maxWidth: "52ch", margin: "0 auto 22px" }}>
            That is the most expensive moment to find them. This takes ninety
            seconds and costs nothing.
          </p>
          <button className="btn btn-primary btn-lg" onClick={onStart}>
            Score my quality system →
          </button>
        </div>
      </section>

      <footer className="foot wrap">
        <p className="tiny">
          Orcanos Gap Scanner. This assessment is a self-reported maturity
          indicator, not a regulatory audit, certification, or legal advice.
          Findings reflect the answers given and should be verified against your
          actual records.
        </p>
      </footer>
    </>
  );
}
