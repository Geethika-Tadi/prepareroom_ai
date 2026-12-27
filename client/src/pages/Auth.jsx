import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext.jsx";
import { useTheme } from "../ThemeContext.jsx";
import { Icon } from "../components/Icons.jsx";

export default function Auth({ mode }) {
  const isSignup = mode === "signup";
  const { user, login, signup } = useAuth();
  const { theme, setTheme, themes } = useTheme();
  const nav = useNavigate();
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      if (isSignup) await signup(f.name, f.email, f.password);
      else await login(f.email, f.password);
      nav("/");
    } catch (ex) {
      setErr(ex.message);
    }
    setBusy(false);
  };

  return (
    <div className="auth-page">
      <section className="auth-hero">
        <div className="between">
          <div className="brand">
            <span className="brand-mark">
              <Icon name="mic" size={18} />
            </span>
            <span className="brand-text">
              PrepRoom <span className="brand-badge">AI Studio</span>
            </span>
          </div>
          <div className="theme-pills" role="group" aria-label="Color theme">
            {themes.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`theme-pill${theme === t.id ? " active" : ""}`}
                onClick={() => setTheme(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <h1>
          Crack interviews with a <span className="gradient-text">real AI camera coach</span>
        </h1>
        <p className="mute" style={{ fontSize: 16 }}>
          Upload your resume, pick your target company &amp; role, practise on live video, and get instant feedback on both technical accuracy and speaking fluency.
        </p>

        <div className="feature-list">
          <div className="feature-item">
            <div className="feature-ico"><Icon name="building" size={18} /></div>
            <div>
              <strong>Company &amp; Resume-Tailored Questions</strong>
              <div className="mute xs">Previous company patterns + deep-dive questions generated straight from your projects.</div>
            </div>
          </div>
          <div className="feature-item">
            <div className="feature-ico"><Icon name="video" size={18} /></div>
            <div>
              <strong>Live Cam Recording &amp; Fluency Coach</strong>
              <div className="mute xs">Measures speaking pace (WPM), filler words, and lets you replay your video answer.</div>
            </div>
          </div>
          <div className="feature-item">
            <div className="feature-ico"><Icon name="notes" size={18} /></div>
            <div>
              <strong>AI Role &amp; Project Notes + Doubt Chatbot</strong>
              <div className="mute xs">Generate instant revision cheat sheets and clear any interview doubt 24/7.</div>
            </div>
          </div>
        </div>
      </section>

      <form className="card" onSubmit={submit}>
        <h2 style={{ fontSize: 22, marginBottom: 4 }}>{isSignup ? "Create your PrepRoom account" : "Welcome back"}</h2>
        <p className="mute" style={{ marginTop: 0 }}>
          {isSignup ? "Start practicing real mock interviews in under a minute." : "Log in to continue your interview prep."}
        </p>

        {isSignup && (
          <>
            <label htmlFor="name">Full name</label>
            <input id="name" placeholder="e.g. Sai Kiran" value={f.name} onChange={set("name")} required />
          </>
        )}

        <label htmlFor="email">Email address</label>
        <input id="email" type="email" placeholder="you@example.com" value={f.email} onChange={set("email")} required />

        <label htmlFor="pw">Password</label>
        <input id="pw" type="password" placeholder="6+ characters" minLength={6} value={f.password} onChange={set("password")} required />

        {err && <p className="bad" style={{ marginBottom: 4 }}>{err}</p>}

        <button className="btn pri" disabled={busy} style={{ width: "100%", marginTop: 16 }}>
          {busy ? "Please wait…" : isSignup ? "Create free account" : "Log in to Studio"}
          {!busy && <Icon name="arrowRight" size={16} />}
        </button>

        <p className="mute" style={{ textAlign: "center", marginTop: 16, marginBottom: 0 }}>
          {isSignup ? (
            <>Already have an account? <Link to="/login">Log in</Link></>
          ) : (
            <>New to PrepRoom? <Link to="/signup">Create an account</Link></>
          )}
        </p>
      </form>
    </div>
  );
}
