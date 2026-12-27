import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { api } from "../api.js";
import { Icon } from "../components/Icons.jsx";

const NOTE_TYPES = [
  { id: "role", label: "Role Prep", category: "Role Prep", placeholder: "e.g. MERN Stack Developer, Backend Engineer" },
  { id: "project", label: "Project Deep-Dive", category: "Project", placeholder: "e.g. E-Commerce JWT App, Real-Time Chat App" },
  { id: "company", label: "Company Cheat Sheet", category: "Company", placeholder: "e.g. Amazon, Google, TCS, Flipkart" },
];

const CATEGORIES = ["All", "Role Prep", "Project", "Company", "Feedback", "General"];

export default function Notes() {
  const { state } = useLocation();
  const [notes, setNotes] = useState(null);
  const [err, setErr] = useState("");

  // AI Generator state
  const [noteType, setNoteType] = useState("role");
  const [topic, setTopic] = useState(state?.topic || state?.role || "");
  const [roleCtx, setRoleCtx] = useState(state?.role || "");
  const [companyCtx, setCompanyCtx] = useState(state?.company || "");
  const [details, setDetails] = useState("");
  const [generating, setGenerating] = useState(false);

  // Manual note & filters
  const [manualTitle, setManualTitle] = useState("");
  const [manualText, setManualText] = useState("");
  const [filterCat, setFilterCat] = useState("All");
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState(null);

  useEffect(() => {
    api("/notes").then(setNotes).catch((e) => setErr(e.message));
  }, []);

  const currentTypeObj = NOTE_TYPES.find((t) => t.id === noteType) || NOTE_TYPES[0];

  const generateAiNotes = async (e) => {
    e.preventDefault();
    if (!topic.trim()) return;
    setErr("");
    setGenerating(true);
    try {
      const gen = await api("/ai/notes", {
        method: "POST",
        body: { topic, role: roleCtx, company: companyCtx, noteType, details },
      });
      const saved = await api("/notes", {
        method: "POST",
        body: {
          title: `${currentTypeObj.label}: ${gen.title || topic}`,
          category: currentTypeObj.category,
          text: gen.text,
        },
      });
      setNotes((prev) => [saved, ...(prev || [])]);
      setTopic("");
      setDetails("");
      setFilterCat("All");
    } catch (ex) {
      setErr(ex.message);
    }
    setGenerating(false);
  };

  const addManual = async () => {
    if (!manualText.trim()) return;
    setErr("");
    try {
      const n = await api("/notes", {
        method: "POST",
        body: { title: manualTitle.trim() || "Quick Study Note", category: "General", text: manualText },
      });
      setNotes([n, ...notes]);
      setManualTitle("");
      setManualText("");
    } catch (ex) {
      setErr(ex.message);
    }
  };

  const del = async (id) => {
    setErr("");
    try {
      await api(`/notes/${id}`, { method: "DELETE" });
      setNotes(notes.filter((n) => n._id !== id));
    } catch (ex) {
      setErr(ex.message);
    }
  };

  const copyNote = async (n) => {
    try {
      await navigator.clipboard.writeText(n.text);
      setCopiedId(n._id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {}
  };

  const download = () => {
    const body = filteredNotes
      .map((n) => `${n.title ? n.title + "\n" : ""}[${n.category || "General"}] ${new Date(n.createdAt).toLocaleDateString()}\n\n${n.text}`)
      .join("\n\n========================================\n\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([body], { type: "text/markdown" }));
    a.download = "preproom-study-notes.md";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const filteredNotes = useMemo(() => {
    if (!notes) return [];
    return notes.filter((n) => {
      const catMatch = filterCat === "All" || (n.category || "General") === filterCat;
      const q = search.trim().toLowerCase();
      const textMatch =
        !q ||
        (n.title || "").toLowerCase().includes(q) ||
        (n.text || "").toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [notes, filterCat, search]);

  if (!notes) return err ? <p className="bad">{err}</p> : <p className="mute">Loading study notes…</p>;

  return (
    <div className="grid-2">
      {/* Left: AI Study Notes Generator + Manual Note */}
      <div className="stack">
        <form className="card" style={{ marginBottom: 0 }} onSubmit={generateAiNotes}>
          <div className="between" style={{ marginBottom: 8 }}>
            <div>
              <h2>AI Role &amp; Project Notes</h2>
              <div className="mute xs">Generate instant revision cheat sheets right here</div>
            </div>
            <span className="tag acc"><Icon name="sparkles" size={12} /> AI Notes</span>
          </div>

          <label>What do you want notes for?</label>
          <div className="flex-wrap" style={{ marginBottom: 6 }}>
            {NOTE_TYPES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`chip-btn${noteType === t.id ? " active" : ""}`}
                onClick={() => setNoteType(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          <label htmlFor="note-topic">
            {noteType === "project" ? "Project name" : noteType === "company" ? "Company name" : "Role or technical topic"}
          </label>
          <input
            id="note-topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder={currentTypeObj.placeholder}
            required
          />

          <div className="row">
            <div>
              <label htmlFor="note-role">Target role (optional)</label>
              <input
                id="note-role"
                value={roleCtx}
                onChange={(e) => setRoleCtx(e.target.value)}
                placeholder="e.g. MERN Stack Developer"
              />
            </div>
            <div>
              <label htmlFor="note-comp">Target company (optional)</label>
              <input
                id="note-comp"
                value={companyCtx}
                onChange={(e) => setCompanyCtx(e.target.value)}
                placeholder="e.g. Amazon"
              />
            </div>
          </div>

          <label htmlFor="note-details">Key stack / project details (optional)</label>
          <textarea
            id="note-details"
            style={{ minHeight: 75 }}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="e.g. Built with React, Express, MongoDB, JWT auth, Redis caching…"
          />

          <button className="btn pri" disabled={generating} style={{ width: "100%", marginTop: 10 }}>
            <Icon name="sparkles" size={16} />
            {generating ? "Generating Study Notes…" : `Generate ${currentTypeObj.label} Notes`}
          </button>
        </form>

        <div className="card" style={{ marginBottom: 0 }}>
          <h3 style={{ marginBottom: 6 }}>Write a Custom Note</h3>
          <label htmlFor="manual-title" style={{ marginTop: 6 }}>Title (optional)</label>
          <input
            id="manual-title"
            value={manualTitle}
            onChange={(e) => setManualTitle(e.target.value)}
            placeholder="e.g. System Design Formulas"
          />
          <label htmlFor="manual-text">Note content</label>
          <textarea
            id="manual-text"
            style={{ minHeight: 90 }}
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            placeholder="Jot down a concept, STAR story, or tip to revise…"
          />
          <button type="button" className="btn" onClick={addManual} style={{ marginTop: 8 }}>
            Add Custom Note
          </button>
        </div>
      </div>

      {/* Right: Saved Notes Library */}
      <div className="card" style={{ marginBottom: 0 }}>
        <div className="between" style={{ marginBottom: 12 }}>
          <div>
            <h2>Saved Study Notes ({filteredNotes.length})</h2>
            <div className="mute xs">Role guides, project sheets &amp; interview feedback</div>
          </div>
          <button className="btn sm" onClick={download} disabled={!filteredNotes.length}>
            <Icon name="download" size={15} /> Download .md
          </button>
        </div>

        {err && <p className="bad">{err}</p>}

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search notes by title, project, or keyword…"
          style={{ marginBottom: 10 }}
        />

        <div className="flex-wrap" style={{ marginBottom: 14 }}>
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              className={`chip-btn${filterCat === c ? " active" : ""}`}
              onClick={() => setFilterCat(c)}
            >
              {c}
            </button>
          ))}
        </div>

        {!filteredNotes.length ? (
          <p className="mute" style={{ textAlign: "center", padding: "24px 8px" }}>
            No notes match yet. Use the AI generator on the left to create instant notes for any role or project!
          </p>
        ) : (
          filteredNotes.map((n) => (
            <article key={n._id} className="note-card">
              <div className="between">
                <div className="flex-wrap">
                  <span className="tag acc">{n.category || "General"}</span>
                  <strong>{n.title || "Study Note"}</strong>
                </div>
                <div className="flex-wrap">
                  <span className="mute xs">{new Date(n.createdAt).toLocaleDateString()}</span>
                  <button type="button" className="btn sm" onClick={() => copyNote(n)}>
                    <Icon name={copiedId === n._id ? "check" : "copy"} size={13} />
                    {copiedId === n._id ? "Copied" : "Copy"}
                  </button>
                  <button type="button" className="btn danger sm" onClick={() => del(n._id)} aria-label="Delete note">
                    <Icon name="trash" size={13} />
                  </button>
                </div>
              </div>
              <div className="note-pre">{n.text}</div>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
