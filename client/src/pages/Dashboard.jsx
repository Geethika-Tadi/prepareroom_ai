import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../AuthContext.jsx";
import { Icon } from "../components/Icons.jsx";
import { downloadOrPrintScorecard } from "../utils/scorecard.js";

function computeStreak(sessions) {
  if (!sessions?.length) return 0;
  const dayKey = (d) => {
    const dt = new Date(d);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  };
  const days = new Set(sessions.map((s) => dayKey(s.createdAt)));
  const today = new Date();
  let cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!days.has(dayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!days.has(dayKey(cursor))) return 0;
  }
  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function TrendChart({ sessions }) {
  const recent = [...sessions].slice(0, 8).reverse();
  if (!recent.length) return null;

  const w = 640;
  const h = 130;
  const padX = 28;
  const padY = 16;
  const usableW = w - padX * 2;
  const usableH = h - padY * 2;

  const toPoints = (getter) =>
    recent
      .map((s, idx) => {
        const x = recent.length === 1 ? w / 2 : padX + (idx / (recent.length - 1)) * usableW;
        const val = Math.max(0, Math.min(10, getter(s)));
        const y = padY + usableH - (val / 10) * usableH;
        return { x, y, val, label: s.company && s.company !== "General" ? s.company : s.role };
      });

  const contentPts = toPoints((s) => s.avg || 0);
  const fluencyPts = toPoints((s) => s.avgFluency || s.avg || 0);
  const poly = (pts) => pts.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <div className="card">
      <div className="between" style={{ marginBottom: 12 }}>
        <div>
          <h3>Performance &amp; Fluency Trend</h3>
          <div className="mute xs">Last {recent.length} saved mock interview{recent.length > 1 ? "s" : ""}</div>
        </div>
        <div className="flex-wrap">
          <span className="tag acc">Content (/10)</span>
          <span className="tag ok">Fluency (/10)</span>
        </div>
      </div>

      <svg className="chart-svg" viewBox={`0 0 ${w} ${h + 24}`} role="img" aria-label="Interview score trend">
        {[2, 5, 8, 10].map((tick) => {
          const y = padY + usableH - (tick / 10) * usableH;
          return (
            <g key={tick}>
              <line x1={padX} y1={y} x2={w - padX} y2={y} stroke="var(--line)" strokeDasharray="4 4" />
              <text x={4} y={y + 4} fill="var(--mute)" fontSize="10">{tick}</text>
            </g>
          );
        })}

        {recent.length > 1 && (
          <>
            <polyline fill="none" stroke="var(--ok)" strokeWidth="2.5" strokeDasharray="5 4" points={poly(fluencyPts)} />
            <polyline fill="none" stroke="var(--acc)" strokeWidth="3" points={poly(contentPts)} />
          </>
        )}

        {contentPts.map((p, i) => (
          <g key={i}>
            <circle cx={fluencyPts[i].x} cy={fluencyPts[i].y} r="4.5" fill="var(--ok)" />
            <circle cx={p.x} cy={p.y} r="5.5" fill="var(--acc)" stroke="var(--card-solid)" strokeWidth="2" />
            <text x={p.x} y={h + 16} textAnchor="middle" fill="var(--mute)" fontSize="10">
              {(p.label || "").slice(0, 10)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export default function Dashboard() {
  const { user, saveProfile } = useAuth();
  const { openChat } = useOutletContext() || {};
  const [sessions, setSessions] = useState(null);
  const [search, setSearch] = useState("");
  const [showResume, setShowResume] = useState(false);
  const [resumeDraft, setResumeDraft] = useState("");
  const [resumeMsg, setResumeMsg] = useState("");
  const [savingResume, setSavingResume] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    api("/sessions").then(setSessions).catch((e) => setErr(e.message));
  }, []);

  const del = async (id) => {
    if (!window.confirm("Delete this session?")) return;
    setErr("");
    try {
      await api(`/sessions/${id}`, { method: "DELETE" });
      setSessions((s) => s.filter((x) => x._id !== id));
    } catch (e) {
      setErr(e.message);
    }
  };

  if (!sessions) return err ? <p className="bad">{err}</p> : <p className="mute">Loading dashboard…</p>;

  const best = sessions.length ? Math.max(...sessions.map((s) => s.avg || 0)) : 0;
  const fluencyList = sessions.filter((s) => s.avgFluency > 0);
  const meanFluency = fluencyList.length
    ? fluencyList.reduce((a, s) => a + s.avgFluency, 0) / fluencyList.length
    : 0;
  const totalQuestions = sessions.reduce((a, s) => a + (s.results?.length || 0), 0);
  const streak = computeStreak(sessions);

  const topicMap = new Map();
  for (const s of sessions) {
    for (const r of s.results || []) {
      const score = Number(r.score) || 0;
      const items = String(r.topics || "")
        .split(",")
        .map((t) => t.trim())
        .filter((t) => t.length > 1);
      for (const topic of items) {
        const key = topic.toLowerCase();
        const cur = topicMap.get(key) || { label: topic, sum: 0, count: 0, lowCount: 0 };
        cur.sum += score;
        cur.count += 1;
        if (score < 7) cur.lowCount += 1;
        topicMap.set(key, cur);
      }
    }
  }
  const focusTopics = [...topicMap.values()]
    .map((t) => ({ ...t, avg: t.sum / t.count }))
    .sort((a, b) => b.lowCount - a.lowCount || a.avg - b.avg)
    .slice(0, 6);

  const toggleResumeViewer = () => {
    if (!showResume) {
      setResumeDraft(user?.savedResume || "");
      setResumeMsg("");
    }
    setShowResume((v) => !v);
  };

  const handleResumeSave = async () => {
    setSavingResume(true);
    setResumeMsg("");
    try {
      await saveProfile({
        savedResume: resumeDraft,
        savedResumeName: user?.savedResumeName || "Saved Resume",
      });
      setResumeMsg("Saved! Your updated resume will auto-load for ATS checks & interviews.");
    } catch (e) {
      setResumeMsg(e.message);
    }
    setSavingResume(false);
  };

  const handleResumeFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setResumeMsg("Extracting text from new resume…");
    try {
      const form = new FormData();
      form.append("file", file);
      const d = await api("/ai/resume", { method: "POST", form });
      setResumeDraft(d.text);
      await saveProfile({ savedResume: d.text, savedResumeName: file.name });
      setResumeMsg(`Updated profile resume to ${file.name}!`);
    } catch (ex) {
      setResumeMsg(ex.message);
    }
  };

  const q = search.trim().toLowerCase();
  const visibleSessions = sessions.filter(
    (s) =>
      !q ||
      (s.role || "").toLowerCase().includes(q) ||
      (s.company || "").toLowerCase().includes(q) ||
      (s.results || []).some((r) => (r.topics || "").toLowerCase().includes(q))
  );

  return (
    <>
      <section className="hero-card">
        <div>
          <div className="flex-wrap" style={{ marginBottom: 8 }}>
            <span className="tag acc">
              <Icon name="sparkles" size={12} /> Ready to practice, {user?.name?.split(" ")[0]}?
            </span>
            <span className={`tag ${streak > 0 ? "ok" : ""}`}>
              🔥 {streak} day{streak === 1 ? "" : "s"} practice streak
            </span>
            {user?.savedResume && (
              <button
                type="button"
                className="tag ok"
                style={{ cursor: "pointer" }}
                onClick={toggleResumeViewer}
                title="Click to view or edit your saved resume"
              >
                ✓ {user.savedResumeName || "Resume saved"} • {showResume ? "Hide" : "View / Edit"}
              </button>
            )}
          </div>
          <h1>Your AI Interview Studio</h1>
          <p className="mute" style={{ margin: 0, maxWidth: 560 }}>
            Run a realistic camera mock interview tailored to your resume &amp; target company, generate instant role/project study sheets, or ask the AI Doubt Solver anytime.
          </p>
        </div>
        <div className="hero-actions">
          <Link className="btn pri" to="/setup">
            <Icon name="video" size={17} /> Start Real Mock Interview
          </Link>
          <Link className="btn" to="/notes">
            <Icon name="notes" size={17} /> AI Study Notes
          </Link>
          {openChat && (
            <button type="button" className="btn" onClick={openChat}>
              <Icon name="chat" size={17} /> Ask Doubt Solver
            </button>
          )}
        </div>
      </section>

      {showResume && (
        <div className="card">
          <div className="between" style={{ marginBottom: 10 }}>
            <div>
              <h3>Saved Profile Resume {user?.savedResumeName ? `(${user.savedResumeName})` : ""}</h3>
              <div className="mute xs">This is the resume text used for ATS Score Checks and AI interview questions</div>
            </div>
            <div className="flex-wrap">
              <label className="btn sm" style={{ margin: 0, cursor: "pointer" }}>
                <Icon name="upload" size={14} /> Replace File
                <input type="file" accept=".pdf,.txt,.md" onChange={handleResumeFileUpload} style={{ display: "none" }} />
              </label>
              <Link className="btn pri sm" to="/setup">
                <Icon name="award" size={14} /> Check ATS Score
              </Link>
              <button type="button" className="icon-btn" onClick={() => setShowResume(false)} aria-label="Close resume viewer">
                <Icon name="x" size={16} />
              </button>
            </div>
          </div>

          <textarea
            value={resumeDraft}
            onChange={(e) => setResumeDraft(e.target.value)}
            style={{ minHeight: 190 }}
          />

          <div className="between" style={{ marginTop: 10 }}>
            <span className="mute xs">{resumeMsg || `${resumeDraft.length} characters`}</span>
            <button type="button" className="btn pri sm" onClick={handleResumeSave} disabled={savingResume || !resumeDraft.trim()}>
              {savingResume ? "Saving…" : "Save Resume Changes"}
            </button>
          </div>
        </div>
      )}

      {err && <p className="bad">{err}</p>}

      <div className="stats-grid">
        <div className="kpi-card">
          <div className="kpi-top"><span>Saved Sessions</span><Icon name="video" size={16} /></div>
          <div className="kpi-val">{sessions.length}</div>
          <div className="kpi-sub">Completed mock rounds</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Best Content Score</span><Icon name="award" size={16} /></div>
          <div className="kpi-val">{best.toFixed(1)}<span className="mute xs"> / 10</span></div>
          <div className="kpi-sub">Technical &amp; depth accuracy</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Avg Speaking Fluency</span><Icon name="mic" size={16} /></div>
          <div className="kpi-val">{meanFluency ? meanFluency.toFixed(1) : "—"}<span className="mute xs">{meanFluency ? " / 10" : ""}</span></div>
          <div className="kpi-sub">Pace &amp; filler-free clarity</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Questions Answered</span><Icon name="sparkles" size={16} /></div>
          <div className="kpi-val">{totalQuestions}</div>
          <div className="kpi-sub">Evaluated with model answers</div>
        </div>
      </div>

      <TrendChart sessions={sessions} />

      {focusTopics.length > 0 && (
        <div className="card">
          <div className="between" style={{ marginBottom: 10 }}>
            <div>
              <h3>Focus Areas to Revise</h3>
              <div className="mute xs">Topics from your mock answers — click any topic to generate AI study notes</div>
            </div>
            <Link className="btn sm" to="/setup">Practice Again</Link>
          </div>
          <div className="flex-wrap">
            {focusTopics.map((t) => (
              <Link
                key={t.label}
                to="/notes"
                state={{ topic: t.label }}
                className={`tag ${t.avg < 7 ? "warn" : "acc"}`}
                title={`Average score: ${t.avg.toFixed(1)}/10 (${t.count}x) — Click for AI study notes`}
              >
                <Icon name="notes" size={12} />
                {t.label} • {t.avg.toFixed(1)}/10
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="card">
        <div className="between" style={{ marginBottom: 14 }}>
          <div>
            <h2>Saved Interview Sessions</h2>
            <div className="mute xs">Review your scores, speaking pace, and ideal answers</div>
          </div>
          <div className="flex-wrap">
            {sessions.length > 0 && (
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by company, role, topic…"
                style={{ width: 220, padding: "7px 11px", fontSize: 13 }}
              />
            )}
            <Link className="btn pri sm" to="/setup">
              <Icon name="video" size={15} /> New Interview
            </Link>
          </div>
        </div>

        {!sessions.length ? (
          <div style={{ textAlign: "center", padding: "28px 12px" }}>
            <p className="mute" style={{ marginBottom: 12 }}>
              No saved sessions yet. Launch your first mock interview to see your scores, speaking fluency, and progress chart here.
            </p>
            <Link className="btn pri" to="/setup">Set Up First Interview</Link>
          </div>
        ) : !visibleSessions.length ? (
          <p className="mute">No saved sessions match "{search}".</p>
        ) : (
          visibleSessions.map((s) => (
            <details key={s._id} className="session-item">
              <summary>
                <div className="flex-wrap">
                  {s.company && s.company !== "General" && <span className="tag acc">{s.company}</span>}
                  <span>{s.role}</span>
                  {s.experience && <span className="mute xs">({s.experience})</span>}
                </div>
                <div className="flex-wrap">
                  <span className="tag ok">Content {s.avg}/10</span>
                  {s.avgFluency > 0 && <span className="tag">Fluency {s.avgFluency}/10</span>}
                  <span className="mute xs">{new Date(s.createdAt).toLocaleDateString()}</span>
                </div>
              </summary>

              <div className="stack" style={{ marginTop: 14 }}>
                {s.results.map((r, i) => (
                  <div key={i} className="card" style={{ marginBottom: 0, padding: 14 }}>
                    <div className="between">
                      <strong>Q{i + 1}: {r.q}</strong>
                      <div className="flex-wrap">
                        <span className="tag ok">Score {r.score}/10</span>
                        {r.wpm > 0 && <span className="tag">{r.wpm} WPM</span>}
                        {typeof r.fillerCount === "number" && r.wpm > 0 && (
                          <span className="tag">{r.fillerCount} fillers</span>
                        )}
                      </div>
                    </div>
                    {r.a && <p className="mute" style={{ margin: "8px 0 4px" }}><strong>Your answer:</strong> {r.a}</p>}
                    {r.fluencyFeedback && <p className="xs" style={{ margin: "4px 0" }}><strong>Delivery:</strong> {r.fluencyFeedback}</p>}
                    {r.topics && <div className="mute xs">Revise: {r.topics}</div>}
                    <div className="note-box">{r.ideal}</div>
                  </div>
                ))}

                <div className="flex-wrap">
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => {
                      const wpmList = (s.results || []).filter((r) => r.wpm > 0);
                      const avgWpm = wpmList.length
                        ? Math.round(wpmList.reduce((sum, r) => sum + r.wpm, 0) / wpmList.length)
                        : 0;
                      downloadOrPrintScorecard({
                        candidateName: user?.name || "Candidate",
                        company: s.company,
                        role: s.role,
                        experience: s.experience,
                        avg: s.avg,
                        avgFluency: s.avgFluency,
                        avgWpm,
                        createdAt: s.createdAt,
                        results: s.results || [],
                      });
                    }}
                  >
                    <Icon name="download" size={14} /> Download Scorecard (PDF)
                  </button>
                  <button className="btn danger sm" onClick={() => del(s._id)}>
                    <Icon name="trash" size={14} /> Delete session
                  </button>
                </div>
              </div>
            </details>
          ))
        )}
      </div>
    </>
  );
}
