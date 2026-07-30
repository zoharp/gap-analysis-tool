import { useEffect, useRef, useState } from "react";
import CompanyBrief from "../components/CompanyBrief.jsx";
import Icon from "../components/Icon.jsx";
import { enrichCompany } from "../lib/api.js";
import { PRIVACY_URL, TERMS_URL } from "../data/legal.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const URL_RE = /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/.*)?$/i;

/**
 * Step 1 — who we are talking to. Four fields, one of them optional.
 *
 * The website field is doing real work: on blur we read the site, show a brief
 * beside the form, and use what we learn to pre-fill both this form and the
 * profile questions that follow. That trades a moment of waiting for noticeably
 * less typing later.
 */
export default function Intro({
  lead,
  setLead,
  brief,
  setBrief,
  briefState,
  setBriefState,
  onSuggestions,
  onNext,
  onBack,
}) {
  const [errors, setErrors] = useState({});
  const [prefilled, setPrefilled] = useState({});
  // Honeypot value. Deliberately NOT part of `lead`: it must never be persisted
  // or resumed, and it is only ever read once, on submit.
  const [hp, setHp] = useState("");
  const abortRef = useRef(null);
  const lastLookedUp = useRef("");

  useEffect(() => () => abortRef.current?.abort(), []);

  async function lookup(rawUrl) {
    const url = (rawUrl ?? lead.url).trim();
    if (!url || !URL_RE.test(url)) return;
    if (url === lastLookedUp.current && briefState === "ready") return;

    lastLookedUp.current = url;
    abortRef.current?.abort();
    const ctl = new AbortController();
    abortRef.current = ctl;

    setBriefState("loading");
    setErrors((e) => ({ ...e, url: "" }));

    const result = await enrichCompany(url, ctl.signal).catch((err) => {
      if (err.name === "AbortError") return null;
      return { ok: false, reason: "We could not reach that website." };
    });
    if (!result) return; // aborted - a newer lookup is running

    if (!result.ok) {
      setBrief(result);
      setBriefState("failed");
      return;
    }

    setBrief(result);
    setBriefState("ready");

    // Fill blanks only. Never overwrite something the user already typed.
    const filled = {};
    setLead((prev) => {
      const next = { ...prev };
      if (!prev.company.trim() && result.company) {
        next.company = result.company;
        filled.company = true;
      }
      if (!prev.name.trim() && result.contactName) {
        next.name = result.contactName;
        filled.name = true;
      }
      return next;
    });
    setPrefilled(filled);

    if (result.suggested) onSuggestions(result.suggested, result.company);
  }

  function submit(e) {
    e.preventDefault();
    const next = {};
    if (!lead.name.trim()) next.name = "Please tell us your name.";
    if (!lead.company.trim()) next.company = "Please tell us your company.";
    if (!EMAIL_RE.test(lead.email.trim())) next.email = "Enter a valid work email address.";
    if (lead.url.trim() && !URL_RE.test(lead.url.trim()))
      next.url = "That does not look like a website address.";
    if (lead.consent !== true)
      next.consent = "Please accept the terms to continue.";
    setErrors(next);
    if (Object.keys(next).length) return;
    onNext({ hp });
  }

  /** Ticking records the moment of acceptance; unticking withdraws it. */
  function toggleConsent(checked) {
    setLead({
      ...lead,
      consent: checked,
      consentAt: checked ? new Date().toISOString() : "",
    });
    if (checked && errors.consent) setErrors((p) => ({ ...p, consent: "" }));
  }

  const field = (id, label, props = {}) => (
    <label className="field">
      <span className="field-label">
        {label}
        {prefilled[id] && (
          <span className="prefill-tag" title="Filled in from your website">
            from your site
          </span>
        )}
      </span>
      <input
        id={id}
        value={lead[id]}
        onChange={(e) => {
          setLead({ ...lead, [id]: e.target.value });
          if (prefilled[id]) setPrefilled((p) => ({ ...p, [id]: false }));
          if (errors[id]) setErrors((p) => ({ ...p, [id]: "" }));
        }}
        aria-invalid={Boolean(errors[id])}
        {...props}
      />
      {errors[id] && <span className="err">{errors[id]}</span>}
    </label>
  );

  return (
    <div className="wrap sec">
      <div className="eyebrow">Step 1 of 4 · Your details</div>
      <h2 style={{ marginBottom: 10 }}>Who are we assessing?</h2>
      <p className="lead" style={{ marginBottom: 30, maxWidth: "58ch" }}>
        So we can address the report to you and tailor it to your product. Four
        fields, one of them optional - then it is all clicking from here.
      </p>

      <div className="split">
        <form className="split-main" onSubmit={submit} noValidate>
          <div className="card">
            {/* Website first on purpose: the lookup takes a few seconds, so it
                runs in the background while the remaining fields are typed, and
                it can pre-fill company and name before they get there. */}
            <label className="field">
              <span className="field-label">
                Company website
                <span className="field-optional">optional - but do add it</span>
              </span>
              <div className="url-row">
                <input
                  id="url"
                  type="text"
                  inputMode="url"
                  autoComplete="url"
                  placeholder="acmemedical.com"
                  value={lead.url}
                  onChange={(e) => {
                    setLead({ ...lead, url: e.target.value });
                    if (errors.url) setErrors((p) => ({ ...p, url: "" }));
                  }}
                  onBlur={(e) => lookup(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      lookup(e.target.value);
                    }
                  }}
                  aria-invalid={Boolean(errors.url)}
                  aria-describedby="url-hint"
                />
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => lookup()}
                  disabled={briefState === "loading" || !lead.url.trim()}
                >
                  {briefState === "loading" ? <span className="spinner" /> : "Read site"}
                </button>
              </div>
              {errors.url && <span className="err">{errors.url}</span>}
              <span className="tiny hint-strong" id="url-hint">
                <Icon name="bulb" /> Add this and your assessment gets noticeably
                more accurate - we read your site, work out which regulations
                apply to your product, and pre-fill the next step so you have
                less to answer.
              </span>
            </label>

            <div className="field-sep" />

            {field("name", "Your name", {
              type: "text",
              autoComplete: "name",
              placeholder: "Dana Levi",
            })}
            {field("company", "Company", {
              type: "text",
              autoComplete: "organization",
              placeholder: "Acme Medical",
            })}
            {field("email", "Work email", {
              type: "email",
              autoComplete: "email",
              placeholder: "dana@acmemedical.com",
            })}

            {/* Honeypot. Off-screen and out of the tab order, so a human never
                meets it and a form-filling bot cannot resist it. The name must
                not collide with a real field - `website` used to serve this
                purpose and quietly binned every lead that supplied a URL. */}
            <input
              className="hp"
              type="text"
              name="fax"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              value={hp}
              onChange={(e) => setHp(e.target.value)}
            />

            <div className="field-sep" />

            {/* Consent. The wording is mirrored in src/data/legal.js as
                CONSENT_TEXT and stamped with CONSENT_VERSION on the stored
                lead, so we can always say what this person was shown. Change
                one and you change both. */}
            <label
              className={`consent${errors.consent ? " consent-bad" : ""}`}
              htmlFor="consent"
            >
              <input
                id="consent"
                type="checkbox"
                required
                checked={lead.consent === true}
                onChange={(e) => toggleConsent(e.target.checked)}
                aria-invalid={Boolean(errors.consent)}
                aria-describedby="consent-text"
              />
              <span className="consent-text" id="consent-text">
                I have read and accept the Orcanos{" "}
                <a href={TERMS_URL} target="_blank" rel="noreferrer">
                  Terms of Use
                </a>{" "}
                and{" "}
                <a href={PRIVACY_URL} target="_blank" rel="noreferrer">
                  Privacy Policy
                </a>
                , and I consent to Orcanos storing these answers and contacting
                me about this assessment. I understand the Gap Scanner is a
                self-reported maturity indicator, not a regulatory audit,
                certification, or legal advice, and that no reliance may be
                placed on its output for any regulatory submission or compliance
                decision.
              </span>
            </label>
            {errors.consent && <span className="err">{errors.consent}</span>}
          </div>

          <div className="nav-row">
            <button type="button" className="btn btn-ghost" onClick={onBack}>
              ← Back
            </button>
            <button className="btn btn-primary" type="submit">
              {briefState === "ready" ? "Continue - mostly pre-filled →" : "Continue →"}
            </button>
          </div>

          <p className="tiny" style={{ marginTop: 18 }}>
            We will email you the assessment and may follow up once. No list, no
            drip sequence, and we never share your details.
          </p>
        </form>

        <div className="split-side">
          <CompanyBrief state={briefState} brief={brief} onRetry={() => lookup()} />
        </div>
      </div>
    </div>
  );
}
