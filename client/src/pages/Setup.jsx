import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../AuthContext.jsx";
import { Icon } from "../components/Icons.jsx";
import ResumeModal from "../components/ResumeModal.jsx";

const COMPANIES = ["Google", "Amazon", "Microsoft", "Flipkart", "TCS", "Infosys", "Razorpay", "Startup"];
const ROLES = [
  "MERN Stack Developer",
  "Full Stack Engineer",
  "Frontend Developer",
  "Backend Engineer",
  "Software Engineer",
];

export default function Setup() {
  const nav = useNavigate();
  const { user, saveProfile } = useAuth();
  const { aiMode } = useOutletContext() || {};
  const [f, setF] = useState(() => ({
    company: user?.targetCompany || "",
    role: user?.targetRole || "",
    experience: "Fresher (student)",
    focus: "mixed",
    count: 6,
    timeLimit: 0,
    lang: "en-IN",
    resume: user?.savedResume || "",
    jobDescription: "",
  }));
  const [fileName, setFileName] = useState(user?.savedResumeName || "");
  const [msg, setMsg] = useState("");
  const [isErr, setIsErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [scanErr, setScanErr] = useState("");
  const [showResumeModal, setShowResumeModal] = useState(false);
  const scanTimerRef = useRef(null);
  const scanSeqRef = useRef(0);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    if (!user?.savedResume) return;
    setF((p) => (p.resume ? p : { ...p, resume: user.savedResume, company: p.company || user.targetCompany || "", role: p.role || user.targetRole || "" }));
    setFileName((fn) => fn || user.savedResumeName || "");
  }, [user?.savedResume, user?.savedResumeName, user?.targetCompany, user?.targetRole]);

  const runAtsScan = useCallback(async (payload) => {
    const resumeText = (payload.resume || "").trim();
    if (resumeText.length < 20) return;
    const seq = ++scanSeqRef.current;
    setScanErr("");
    setScanning(true);
    try {
      const res = await api("/ai/resume-scan", {
        method: "POST",
        body: {
          role: payload.role,
          company: payload.company,
          experience: payload.experience,
          resume: resumeText,
          jobDescription: payload.jobDescription,
        },
      });
      if (seq === scanSeqRef.current) {
        setScanResult(res);
      }
    } catch (ex) {
      if (seq === scanSeqRef.current) {
        setScanErr(ex.message);
      }
    }
    if (seq === scanSeqRef.current) {
      setScanning(false);
    }
  }, []);

  /* Auto-run ATS Score Checker whenever resume + company/role change */
  useEffect(() => {
    if (f.resume.trim().length < 20) {
      setScanResult(null);
      return;
    }
    if (scanTimerRef.current) clearTimeout(scanTimerRef.current);
    scanTimerRef.current = setTimeout(() => {
      runAtsScan(f);
    }, 650);
    return () => clearTimeout(scanTimerRef.current);
  }, [f.resume, f.company, f.role, f.experience, runAtsScan]);

  const upload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setFileName(file.name);
    setIsErr(false);
    setMsg("Extracting text from your resume & checking ATS score…");
    try {
      const form = new FormData();
      form.append("file", file);
      const d = await api("/ai/resume", { method: "POST", form });
      const nextState = { ...f, resume: d.text };
      setF(nextState);
      await saveProfile({ savedResume: d.text, savedResumeName: file.name }).catch(() => {});
      setMsg("Resume loaded & saved! Check your live ATS Score on the right.");
      runAtsScan(nextState);
    } catch (ex) {
      setIsErr(true);
      setMsg(ex.message);
    }
  };

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    setIsErr(false);
    try {
      await saveProfile({
        savedResume: f.resume,
        savedResumeName: fileName || "Saved Resume",
        targetRole: f.role,
        targetCompany: f.company,
      });
      setMsg("Resume & target preferences saved to your profile!");
    } catch (ex) {
      setIsErr(true);
      setMsg(ex.message);
    }
    setSavingProfile(false);
  };

  const start = async (e) => {
    e.preventDefault();
    setBusy(true);
    setIsErr(false);
    setMsg("Preparing company-aligned & resume-based interview questions…");
    try {
      const d = await api("/ai/questions", { method: "POST", body: f });
      nav("/interview", {
        state: {
          questions: d.questions,
          role: f.role,
          company: f.company,
          experience: f.experience,
          focus: f.focus,
          timeLimit: Number(f.timeLimit) || 0,
          lang: f.lang,
          aiMode: d.mode || aiMode,
        },
      });
    } catch (ex) {
      setIsErr(true);
      setMsg(ex.message);
      setBusy(false);
    }
  };

  const scoreVal = scanResult?.matchScore ?? 0;
  const scoreTone = scoreVal >= 75 ? "ok" : scoreVal >= 55 ? "acc" : "warn";
  const scoreLabel = scoreVal >= 80 ? "Strong ATS Match" : scoreVal >= 60 ? "Good Match" : "Needs More Keywords";

  return (
    <div className="grid-2">
      <form className="card" onSubmit={start}>
        <div className="between" style={{ marginBottom: 8 }}>
          <div>
            <h2>Configure Your Mock Interview</h2>
            <div className="mute xs">Tailored to your resume, target company, and speaking mode</div>
          </div>
          {aiMode === "local" && <span className="tag acc">Local AI Ready</span>}
          {aiMode === "gemini" && <span className="tag ok">Gemini AI Active</span>}
        </div>

        <label htmlFor="company">Target company (ATS score &amp; previous interview patterns)</label>
        <input
          id="company"
          value={f.company}
          onChange={set("company")}
          placeholder="e.g. Amazon, Google, TCS, Flipkart, Razorpay…"
        />
        <div className="flex-wrap" style={{ marginTop: 8 }}>
          {COMPANIES.map((c) => (
            <button
              key={c}
              type="button"
              className={`chip-btn${f.company === c ? " active" : ""}`}
              onClick={() => setF((p) => ({ ...p, company: c }))}
            >
              {c}
            </button>
          ))}
        </div>

        <label htmlFor="role">Job role</label>
        <input
          id="role"
          value={f.role}
          onChange={set("role")}
          placeholder="e.g. MERN Stack Developer"
          required
        />
        <div className="flex-wrap" style={{ marginTop: 8 }}>
          {ROLES.map((r) => (
            <button
              key={r}
              type="button"
              className={`chip-btn${f.role === r ? " active" : ""}`}
              onClick={() => setF((p) => ({ ...p, role: r }))}
            >
              {r}
            </button>
          ))}
        </div>

        <div className="row">
          <div>
            <label htmlFor="exp">Experience level</label>
            <select id="exp" value={f.experience} onChange={set("experience")}>
              <option>Fresher (student)</option>
              <option>0–1 years</option>
              <option>1–3 years</option>
              <option>3+ years</option>
            </select>
          </div>
          <div>
            <label htmlFor="focus">Round focus</label>
            <select id="focus" value={f.focus} onChange={set("focus")}>
              <option value="mixed">Mixed (Tech + Company + HR)</option>
              <option value="technical">Technical &amp; Resume Deep-Dive</option>
              <option value="hr">HR &amp; Behavioural (STAR)</option>
            </select>
          </div>
        </div>

        <div className="row">
          <div>
            <label htmlFor="count">Number of questions</label>
            <select id="count" value={f.count} onChange={set("count")}>
              {[3, 5, 6, 8, 10].map((n) => (
                <option key={n} value={n}>{n} questions</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="timeLimit">Timed answer mode</label>
            <select id="timeLimit" value={f.timeLimit} onChange={set("timeLimit")}>
              <option value={0}>Untimed (Practice pace)</option>
              <option value={60}>60s per answer (Rapid)</option>
              <option value={90}>90s per answer (Standard)</option>
              <option value={120}>120s per answer (Deep-dive)</option>
            </select>
          </div>
        </div>

        <label htmlFor="lang">Voice recognition accent</label>
        <select id="lang" value={f.lang} onChange={set("lang")}>
          <option value="en-IN">English (India)</option>
          <option value="en-US">English (US)</option>
          <option value="en-GB">English (UK)</option>
        </select>

        <label>Resume (PDF, .txt, or .md — auto-calculates ATS score)</label>
        <label className="upload-box" htmlFor="file" style={{ margin: 0, cursor: "pointer" }}>
          <div className="flex-wrap">
            <Icon name="upload" size={18} />
            <span>{fileName ? `Loaded: ${fileName}` : "Click to upload your resume"}</span>
          </div>
          <span className="tag acc">Max 5 MB</span>
          <input id="file" type="file" accept=".pdf,.txt,.md" onChange={upload} />
        </label>

        <div className="between" style={{ marginTop: 12, marginBottom: 6 }}>
          <label htmlFor="resume-text" style={{ margin: 0 }}>Resume text (auto-filled or paste directly)</label>
          <div className="flex-wrap">
            {user?.savedResume && f.resume !== user.savedResume && (
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  setF((p) => ({ ...p, resume: user.savedResume }));
                  setFileName(user.savedResumeName || "Saved Resume");
                }}
              >
                Use Saved Resume
              </button>
            )}
            <button
              type="button"
              className="btn sm"
              onClick={() => setShowResumeModal(true)}
              disabled={f.resume.trim().length < 10}
              title="Open PDF preview popup to edit, save, or download your resume"
            >
              View PDF / Edit
            </button>
            <button
              type="button"
              className="btn sm"
              onClick={handleSaveProfile}
              disabled={savingProfile || f.resume.trim().length < 20}
              title="Save this resume & role to your account so it auto-loads next time"
            >
              {savingProfile ? "Saving…" : "Save to Profile"}
            </button>
          </div>
        </div>
        <textarea
          id="resume-text"
          value={f.resume}
          onChange={set("resume")}
          placeholder="Paste your skills, projects, and experience here to see your live ATS score for the selected company…"
        />

        <label htmlFor="jd">Job description highlights (optional — boosts ATS accuracy)</label>
        <textarea
          id="jd"
          style={{ minHeight: 72 }}
          value={f.jobDescription}
          onChange={set("jobDescription")}
          placeholder="Paste key requirements from the job posting (optional)…"
        />

        {msg && <p className={isErr ? "bad" : "mute"}>{msg}</p>}

        <button className="btn pri" disabled={busy} style={{ width: "100%", marginTop: 10 }}>
          <Icon name="video" size={17} />
          {busy ? "Generating Interview Room…" : "Enter Live Mock Interview"}
        </button>
      </form>

      <aside className="stack">
        {/* Prominent Auto-Updating Company ATS Score Checker Card */}
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="between" style={{ marginBottom: 10 }}>
            <div>
              <h3 style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <Icon name="award" size={18} /> Company ATS Score Checker
              </h3>
              <div className="mute xs">
                {f.company || f.role
                  ? `Scoring resume for ${f.company || "General"}${f.role ? ` • ${f.role}` : ""}`
                  : "Upload resume & pick a company to see your ATS marks"}
              </div>
            </div>
            <button
              type="button"
              className="btn sm"
              onClick={() => runAtsScan(f)}
              disabled={scanning || f.resume.trim().length < 20}
            >
              <Icon name="refresh" size={14} />
              {scanning ? "Scoring…" : "Check ATS"}
            </button>
          </div>

          {f.resume.trim().length < 20 ? (
            <div className="note-box" style={{ margin: 0 }}>
              Upload your PDF/TXT resume or paste your resume text on the left — your <strong>ATS Score (/100)</strong> for the selected company will appear here automatically!
            </div>
          ) : scanning && !scanResult ? (
            <div className="note-box" style={{ margin: 0 }}>
              Calculating ATS score for {f.company || f.role || "your target role"}…
            </div>
          ) : scanErr ? (
            <p className="bad xs" style={{ margin: 0 }}>{scanErr}</p>
          ) : scanResult ? (
            <div className="stack-sm">
              <div className="between">
                <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                  <span style={{ fontSize: 34, fontWeight: 800, fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
                    {scoreVal}
                  </span>
                  <span className="mute">/ 100 ATS Marks</span>
                </div>
                <span className={`tag ${scoreTone}`}>{scanning ? "Updating…" : scoreLabel}</span>
              </div>

              <div className="bar" style={{ margin: "2px 0 6px" }}>
                <i style={{ width: `${scoreVal}%` }} />
              </div>

              {scanResult.summary && <p className="xs" style={{ margin: "2px 0" }}>{scanResult.summary}</p>}

              {scanResult.matchedSkills?.length > 0 && (
                <div>
                  <div className="mute xs" style={{ marginBottom: 4 }}>Matched Keywords</div>
                  <div className="flex-wrap">
                    {scanResult.matchedSkills.map((s) => (
                      <span key={s} className="tag ok">✓ {s}</span>
                    ))}
                  </div>
                </div>
              )}

              {scanResult.missingSkills?.length > 0 && (
                <div>
                  <div className="mute xs" style={{ marginBottom: 4 }}>Missing / Add for {f.company || "Role"}</div>
                  <div className="flex-wrap">
                    {scanResult.missingSkills.map((s) => (
                      <span key={s} className="tag warn">+ {s}</span>
                    ))}
                  </div>
                </div>
              )}

              {scanResult.tips?.length > 0 && (
                <div className="note-box" style={{ marginTop: 4 }}>
                  <strong className="xs">How to boost your ATS score:</strong>
                  <ul className="xs" style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                    {scanResult.tips.map((t, idx) => <li key={idx}>{t}</li>)}
                  </ul>
                </div>
              )}
            </div>
          ) : null}
        </div>

        <div className="card" style={{ marginBottom: 0 }}>
          <h3 style={{ marginBottom: 8 }}>What Happens Next</h3>
          <div className="stack-sm">
            <div className="feature-item">
              <div className="feature-ico"><Icon name="building" size={17} /></div>
              <div>
                <strong>1. Company, Resume &amp; Follow-Up Questions</strong>
                <div className="mute xs">
                  {f.company
                    ? `Mixes ${f.company} patterns with your resume, plus live AI cross-questions after your answers.`
                    : "Combines role fundamentals, resume deep-dives, and live AI cross-questions."}
                </div>
              </div>
            </div>
            <div className="feature-item">
              <div className="feature-ico"><Icon name="video" size={17} /></div>
              <div>
                <strong>2. Live Camera Recording + Fluency</strong>
                <div className="mute xs">
                  Records your video answer (downloadable), highlights filler words, and scores your speaking pace (WPM).
                </div>
              </div>
            </div>
            <div className="feature-item">
              <div className="feature-ico"><Icon name="award" size={17} /></div>
              <div>
                <strong>3. Retry Mode + Ideal Answer</strong>
                <div className="mute xs">
                  Study the AI model answer, click Retry This Question to beat your score, or save to Study Notes.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="card" style={{ marginBottom: 0 }}>
          <h3 style={{ marginBottom: 6 }}>Want Revision Notes First?</h3>
          <p className="mute xs" style={{ marginTop: 0 }}>
            Generate an instant AI cheat sheet for {f.role || "your role"}
            {f.company ? ` at ${f.company}` : ""} or any project before starting.
          </p>
          <Link
            className="btn sm"
            to="/notes"
            state={{ role: f.role, company: f.company }}
          >
            <Icon name="notes" size={15} /> Open AI Study Notes
          </Link>
        </div>
      </aside>

      <ResumeModal
        open={showResumeModal}
        onClose={() => setShowResumeModal(false)}
        initialText={f.resume}
        initialName={fileName || "Resume.pdf"}
        onSaved={async (payload) => {
          await saveProfile(payload);
          setF((p) => ({ ...p, resume: payload.savedResume }));
          setFileName(payload.savedResumeName);
        }}
      />
    </div>
  );
}
