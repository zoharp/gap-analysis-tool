import Icon from "../components/Icon.jsx";

// One line each. The old version was four paragraphs of body copy that nobody
// read on the way to a button they had already decided to press.
const FEATURES = [
  {
    icon: "target",
    title: "Objective score",
    body: "Fixed weightings, so it is comparable over time.",
  },
  {
    icon: "docSearch",
    title: "Potential audit findings",
    body: "Each gap mapped to the ISO, FDA or MDR clause it sits under.",
  },
  {
    icon: "stopwatch",
    title: "90 seconds",
    body: "Fifteen questions, most a single tap. No typing, no uploads.",
  },
  {
    icon: "memo",
    title: "Executive-ready report",
    body: "Prioritised findings you can forward as they are.",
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
            <Icon name="bolt" /> Free · No call required · No credit card
          </div>
          <h1>
            How audit-ready are you, <span className="accent">really?</span>
          </h1>
          <p className="lead">
            Fifteen questions about how your quality system actually works today -
            not how the SOP says it works. You get a scored gap analysis mapped
            to the clauses an auditor would cite.
          </p>
          <div className="hero-cta">
            <button className="btn btn-primary btn-lg" onClick={onStart}>
              Start the assessment →
            </button>
            <span className="muted">About 90 seconds</span>
          </div>

          <div className="hero-meta">
            <span className="hero-meta-item">
              <b>15</b> questions
            </span>
            <span className="hero-meta-item">
              <b>0</b> documents to upload
            </span>
            <span className="hero-meta-item">
              <b>18</b> quality domains scored
            </span>
            {/* "No gate on the report" tested badly - nobody outside marketing
                reads "gate" as "sign-up wall". */}
            <span className="hero-meta-item">
              <b>No</b> sign-up to see your score
            </span>
          </div>
        </div>
      </section>

      <section className="wrap feature-row">
        {FEATURES.map((f) => (
          <div className="feature" key={f.title}>
            <span className="feature-icon" aria-hidden="true">
              <Icon name={f.icon} className="ic-tile" />
            </span>
            <div>
              <h3>{f.title}</h3>
              <p>{f.body}</p>
            </div>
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
            The most expensive moment to find them. This takes 90 seconds.
          </p>
          <button className="btn btn-primary btn-lg" onClick={onStart}>
            Score my quality system →
          </button>
        </div>
      </section>
    </>
  );
}
