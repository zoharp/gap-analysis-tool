import { useCallback, useEffect, useMemo, useState } from "react";
import Header from "./components/Header.jsx";
import SiteFooter from "./components/SiteFooter.jsx";
import Landing from "./screens/Landing.jsx";
import Intro from "./screens/Intro.jsx";
import Profile from "./screens/Profile.jsx";
import Assessment from "./screens/Assessment.jsx";
import Results from "./screens/Results.jsx";
import Admin from "./screens/Admin.jsx";
import { CONSENT_VERSION } from "./data/legal.js";
import { PROFILE_QUESTIONS, asArray, profileIsComplete } from "./data/profile.js";
import { questionsFor } from "./data/questions.js";
import { decodeState } from "./lib/scoring.js";
import { submitLead } from "./lib/api.js";
import { warmCaptcha } from "./lib/captcha.js";
import { clear, load, save } from "./lib/storage.js";

// `consent` / `consentAt` are part of the lead because they are stored with it:
// what was agreed, and when. Nothing proceeds past step 1 without them.
const EMPTY_LEAD = {
  name: "",
  company: "",
  role: "",
  email: "",
  url: "",
  consent: false,
  consentAt: "",
};

// Steps: 0 landing · 1 details · 2 profile · 3 assessment · 4 results
export default function App() {
  const [step, setStep] = useState(0);
  const [lead, setLead] = useState(EMPTY_LEAD);
  const [profile, setProfile] = useState({});
  const [answers, setAnswers] = useState({});
  const [suggested, setSuggested] = useState({});
  const [brief, setBrief] = useState(null);
  const [briefState, setBriefState] = useState("idle"); // idle|loading|ready|failed
  const [sessionId, setSessionId] = useState("");
  const [booted, setBooted] = useState(false);
  // The internal records screen. Not a step in the flow and not linked from
  // anywhere — it is reachable by typing #admin and by nothing else. The actual
  // control is the password on /api/admin; this only keeps it off the page a
  // prospect is looking at.
  const [admin, setAdmin] = useState(
    () => typeof window !== "undefined" && window.location.hash === "#admin",
  );

  // The invisible spam check, started as early as there is a page. It takes a
  // few hundred milliseconds of arithmetic and every API call needs the answer,
  // so it runs on the landing screen and is long finished by the time anything
  // is posted — including on a share link, which reaches the report call within
  // a second of boot. It never throws and never blocks (src/lib/captcha.js).
  useEffect(() => {
    warmCaptcha();
  }, []);

  // ── Boot: a #r=… share link wins over saved local progress ────────────────
  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash;
      setAdmin(hash === "#admin");
      if (!hash.startsWith("#r=")) return false;
      const shared = decodeState(hash.slice(3));
      if (!shared || !profileIsComplete(shared.profile)) return false;
      setProfile(shared.profile);
      setAnswers(shared.answers ?? {});
      setStep(4);
      return true;
    };

    if (!applyHash()) {
      const saved = load();
      if (saved?.profile && saved.step > 0) {
        setLead({ ...EMPTY_LEAD, ...(saved.lead ?? {}) });
        setProfile(saved.profile);
        setAnswers(saved.answers ?? {});
        setSuggested(saved.suggested ?? {});
        setBrief(saved.brief ?? null);
        setBriefState(saved.brief?.ok ? "ready" : "idle");
        setSessionId(saved.sessionId ?? "");
        setStep(saved.step);
      }
    }
    setBooted(true);
    window.addEventListener("hashchange", applyHash);
    return () => window.removeEventListener("hashchange", applyHash);
  }, []);

  useEffect(() => {
    if (booted && step > 0) {
      save({ step, lead, profile, answers, suggested, brief, sessionId });
    }
  }, [booted, step, lead, profile, answers, suggested, brief, sessionId]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [step]);

  const progress = useMemo(() => {
    if (step === 0) return 0;
    if (step === 1) return 0.08;
    if (step === 2) {
      const done = PROFILE_QUESTIONS.filter((q) =>
        q.multi ? asArray(profile[q.id]).length > 0 : Boolean(profile[q.id]),
      ).length;
      return 0.2 + (done / PROFILE_QUESTIONS.length) * 0.2;
    }
    if (step === 3) {
      const qs = questionsFor(profile);
      const done = qs.filter((q) => answers[q.id]).length;
      return 0.4 + (qs.length ? done / qs.length : 0) * 0.55;
    }
    return 1;
  }, [step, profile, answers]);

  /** Website-derived profile guesses. Applied only where the user has not answered. */
  const applySuggestions = useCallback((s) => {
    const usable = Object.fromEntries(
      Object.entries(s ?? {}).filter(([, v]) => Boolean(v)),
    );
    if (!Object.keys(usable).length) return;
    setSuggested(usable);
    setProfile((prev) => {
      const next = { ...prev };
      for (const [key, value] of Object.entries(usable)) {
        const q = PROFILE_QUESTIONS.find((x) => x.id === key);
        if (!q) continue;
        const already = q.multi ? asArray(prev[key]).length > 0 : Boolean(prev[key]);
        if (already) continue;
        if (!q.options.some((o) => o.id === value)) continue;
        next[key] = q.multi ? [value] : value;
      }
      return next;
    });
  }, []);

  const clearSuggestion = useCallback((key) => {
    setSuggested((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  /**
   * The lead is captured as soon as the details step is submitted, so an
   * abandoned assessment is still a lead. It is sent again from the results
   * screen with the score attached; both posts carry the same sessionId so the
   * destination can treat them as one record.
   */
  const captureLead = useCallback(
    (extra = {}) => {
      let id = sessionId;
      if (!id) {
        id =
          globalThis.crypto?.randomUUID?.() ??
          `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
        setSessionId(id);
      }
      submitLead({
        sessionId: id,
        name: lead.name,
        company: lead.company,
        role: lead.role,
        email: lead.email,
        website: lead.url,
        companyBrief: brief?.ok ? brief.markdown : "",
        briefConfidence: brief?.ok ? brief.confidence : "",
        source: typeof document !== "undefined" ? document.referrer : "",
        // The server rejects a post without consent, so this travels on both
        // the "started" and the "completed" call.
        consent: lead.consent === true,
        consentAt: lead.consentAt || "",
        consentVersion: CONSENT_VERSION,
        ...extra,
      }).catch((err) => {
        // Never let a CRM outage interrupt the assessment.
        console.warn("lead capture failed:", err.message);
      });
      return id;
    },
    [lead, brief, sessionId],
  );

  function restart() {
    clear();
    if (window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    // replaceState fires no hashchange, so the listener that normally tracks
    // this will not run — leaving #admin would strand the header's Home button.
    setAdmin(false);
    setLead(EMPTY_LEAD);
    setProfile({});
    setAnswers({});
    setSuggested({});
    setBrief(null);
    setBriefState("idle");
    setSessionId("");
    setStep(0);
  }

  // The records screen replaces the whole flow rather than sitting inside it —
  // it is a different application that happens to share a bundle.
  if (admin) {
    return (
      <>
        <Header step={0} progress={0} onHome={restart} />
        <Admin />
        <SiteFooter />
      </>
    );
  }

  return (
    <>
      <Header step={step} progress={progress} onHome={restart} />

      {step === 0 && <Landing onStart={() => setStep(1)} />}

      {step === 1 && (
        <Intro
          lead={lead}
          setLead={setLead}
          brief={brief}
          setBrief={setBrief}
          briefState={briefState}
          setBriefState={setBriefState}
          onSuggestions={applySuggestions}
          onNext={({ hp } = {}) => {
            captureLead({ stage: "started", hp });
            setStep(2);
          }}
          onBack={() => setStep(0)}
        />
      )}

      {step === 2 && (
        <Profile
          profile={profile}
          setProfile={setProfile}
          suggested={suggested}
          clearSuggestion={clearSuggestion}
          brief={brief}
          briefState={briefState}
          onNext={() => setStep(3)}
          onBack={() => setStep(1)}
        />
      )}

      {step === 3 && (
        <Assessment
          profile={profile}
          answers={answers}
          setAnswers={setAnswers}
          onDone={() => setStep(4)}
          onBack={() => setStep(2)}
        />
      )}

      {step === 4 && (
        <Results
          profile={profile}
          answers={answers}
          lead={lead}
          brief={brief}
          onCaptureLead={captureLead}
          onRestart={restart}
        />
      )}

      <SiteFooter />
    </>
  );
}
