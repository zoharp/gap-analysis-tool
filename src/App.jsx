import { useEffect, useMemo, useState } from "react";
import Header from "./components/Header.jsx";
import Landing from "./screens/Landing.jsx";
import Profile from "./screens/Profile.jsx";
import Assessment from "./screens/Assessment.jsx";
import Results from "./screens/Results.jsx";
import { PROFILE_QUESTIONS, profileIsComplete } from "./data/profile.js";
import { questionsFor } from "./data/questions.js";
import { decodeState } from "./lib/scoring.js";
import { clear, load, save } from "./lib/storage.js";

export default function App() {
  const [step, setStep] = useState(0); // 0 landing, 1 profile, 2 assessment, 3 results
  const [profile, setProfile] = useState({});
  const [answers, setAnswers] = useState({});
  const [booted, setBooted] = useState(false);

  // Boot: a #r=… share link wins over saved local progress.
  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash;
      if (!hash.startsWith("#r=")) return false;
      const shared = decodeState(hash.slice(3));
      if (!shared || !profileIsComplete(shared.profile)) return false;
      setProfile(shared.profile);
      setAnswers(shared.answers ?? {});
      setStep(3);
      return true;
    };

    if (!applyHash()) {
      const saved = load();
      if (saved?.profile && saved.step > 0) {
        setProfile(saved.profile);
        setAnswers(saved.answers ?? {});
        setStep(saved.step);
      }
    }
    setBooted(true);

    // Pasting a share link into an already-open tab is a same-document
    // navigation, so React never remounts. Pick it up explicitly.
    window.addEventListener("hashchange", applyHash);
    return () => window.removeEventListener("hashchange", applyHash);
  }, []);

  useEffect(() => {
    if (booted && step > 0) save({ step, profile, answers });
  }, [booted, step, profile, answers]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [step]);

  const progress = useMemo(() => {
    if (step === 0) return 0;
    if (step === 1) {
      const done = PROFILE_QUESTIONS.filter((q) => profile[q.id]).length;
      return (done / PROFILE_QUESTIONS.length) * 0.33;
    }
    if (step === 2) {
      const qs = questionsFor(profile);
      const done = qs.filter((q) => answers[q.id]).length;
      return 0.33 + (qs.length ? done / qs.length : 0) * 0.62;
    }
    return 1;
  }, [step, profile, answers]);

  function restart() {
    clear();
    if (window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    setProfile({});
    setAnswers({});
    setStep(0);
  }

  return (
    <>
      <Header step={step} progress={progress} onHome={restart} />

      {step === 0 && <Landing onStart={() => setStep(1)} />}

      {step === 1 && (
        <Profile
          profile={profile}
          setProfile={setProfile}
          onNext={() => setStep(2)}
          onBack={() => setStep(0)}
        />
      )}

      {step === 2 && (
        <Assessment
          profile={profile}
          answers={answers}
          setAnswers={setAnswers}
          onDone={() => setStep(3)}
          onBack={() => setStep(1)}
        />
      )}

      {step === 3 && (
        <Results profile={profile} answers={answers} onRestart={restart} />
      )}
    </>
  );
}
