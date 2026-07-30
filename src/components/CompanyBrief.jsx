import Icon from "./Icon.jsx";
import Markdown from "./Markdown.jsx";

/**
 * The side panel showing what we read off the prospect's website. Doubles as
 * proof of work — it is the moment the tool stops feeling like a form.
 */
export default function CompanyBrief({ state, brief, onRetry }) {
  if (state === "idle") {
    return (
      <aside className="brief brief-empty" aria-live="polite">
        <div className="brief-empty-icon" aria-hidden="true">
          <Icon name="globe" />
        </div>
        <h3 className="h3">Company brief</h3>
        <p className="tiny">
          Add your website above and we will read it before you start. You will
          get a short regulatory brief here, and the questions that follow get
          pre-filled from what we find - so there is less for you to answer.
        </p>
      </aside>
    );
  }

  if (state === "loading") {
    return (
      <aside className="brief" aria-live="polite" aria-busy="true">
        <div className="brief-head">
          <span className="spinner" />
          <span className="sec-title" style={{ margin: 0 }}>
            Reading your website…
          </span>
        </div>
        <div className="skel skel-line" style={{ width: "40%" }} />
        <div className="skel skel-line" />
        <div className="skel skel-line" style={{ width: "88%" }} />
        <div className="skel skel-line" style={{ width: "62%" }} />
        <div className="skel skel-line" style={{ width: "35%", marginTop: 18 }} />
        <div className="skel skel-line" />
        <div className="skel skel-line" style={{ width: "76%" }} />
        <p className="tiny" style={{ marginTop: 16 }}>
          Fetching your homepage and a couple of product pages. This takes a few
          seconds - you can start filling in the form meanwhile.
        </p>
      </aside>
    );
  }

  if (state === "failed") {
    return (
      <aside className="brief" aria-live="polite">
        <div className="brief-head">
          <Icon name="risk" className="ic-lg" />
          <span className="sec-title" style={{ margin: 0 }}>
            Could not read that site
          </span>
        </div>
        <p className="tiny" style={{ marginBottom: 14 }}>
          {brief?.reason ||
            "We could not read that website. It may block automated readers or render entirely in the browser."}
        </p>
        <p className="tiny" style={{ marginBottom: 14 }}>
          No problem - this step is optional. Carry on and answer the questions
          yourself; the assessment is exactly as accurate either way.
        </p>
        {onRetry && (
          <button className="btn btn-ghost" onClick={onRetry} style={{ fontSize: 13 }}>
            Try again
          </button>
        )}
      </aside>
    );
  }

  // state === "ready"
  const conf = brief?.confidence ?? "low";
  const confTone =
    conf === "high" ? "tone-green" : conf === "medium" ? "tone-blue" : "tone-amber";

  return (
    <aside className="brief" aria-live="polite">
      <div className="brief-head">
        <Icon name="globe" className="ic-lg" />
        <span className="sec-title" style={{ margin: 0 }}>
          {brief.company || brief.host}
        </span>
        <span className={`band ${confTone} brief-conf`}>{conf} confidence</span>
      </div>

      <div className="brief-body">
        <Markdown text={brief.markdown} />
      </div>

      {brief.pagesRead?.length > 0 && (
        <details className="brief-sources">
          <summary className="tiny">
            Read {brief.pagesRead.length} page
            {brief.pagesRead.length === 1 ? "" : "s"} from your site
          </summary>
          <ul className="brief-source-list">
            {brief.pagesRead.map((u) => (
              <li key={u} className="tiny">
                {u.replace(/^https?:\/\//, "")}
              </li>
            ))}
          </ul>
        </details>
      )}

      <p className="tiny brief-caveat">
        Generated from your public website, so treat it as a starting point
        rather than fact - anything we got wrong is yours to correct as you go.
      </p>
    </aside>
  );
}
