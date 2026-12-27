import { useEffect, useState } from "react";
import { api } from "../api.js";
import { Icon } from "./Icons.jsx";

const SECTION_RE =
  /^(summary|objective|profile|education|experience|work experience|projects|technical skills|skills|certifications|achievements|awards|publications|internships|extra-?curricular|languages|interests|declaration)\b:?$/i;

function isHeading(line) {
  const t = line.trim();
  if (!t || t.length > 48) return false;
  if (SECTION_RE.test(t)) return true;
  if (/^[A-Z][A-Z0-9\s/&+-]{2,36}:?$/.test(t) && /[A-Z]{3}/.test(t)) return true;
  return false;
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function exportResumeAsPdf(text, fileName) {
  const lines = String(text || "").split(/\r?\n/);
  const bodyHtml = lines
    .map((raw, idx) => {
      const t = raw.trim();
      if (!t) return `<div style="height:8px"></div>`;
      if (idx === 0 && !isHeading(t) && t.length <= 55) {
        return `<h1 class="name">${escapeHtml(t)}</h1>`;
      }
      if (idx === 1 && !isHeading(t) && /(@|http|linkedin|github|\+?\d{7,})/i.test(t)) {
        return `<div class="sub">${escapeHtml(t)}</div>`;
      }
      if (isHeading(t)) {
        return `<h2>${escapeHtml(t.replace(/:$/, ""))}</h2>`;
      }
      if (/^[•\-*]\s+/.test(t)) {
        return `<div class="bullet"><span>•</span><span>${escapeHtml(t.replace(/^[•\-*]\s+/, ""))}</span></div>`;
      }
      return `<p>${escapeHtml(t)}</p>`;
    })
    .join("");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(fileName || "Resume")}</title>
<style>
  @page { size: A4; margin: 16mm; }
  body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #111827; font-size: 13px; line-height: 1.5; margin: 0; }
  h1.name { font-size: 22px; margin: 0 0 4px; color: #0f172a; }
  .sub { font-size: 12px; color: #475569; border-bottom: 2px solid #4f46e5; padding-bottom: 10px; margin-bottom: 12px; }
  h2 { font-size: 12.5px; text-transform: uppercase; letter-spacing: 0.06em; color: #3730a3; border-bottom: 1px solid #cbd5e1; padding-bottom: 2px; margin: 14px 0 6px; }
  p { margin: 2px 0; }
  .bullet { display: flex; gap: 8px; margin: 2px 0 2px 8px; }
</style>
</head>
<body>${bodyHtml}</body>
</html>`;

  const win = window.open("", "_blank", "width=880,height=760");
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => {
      try {
        win.print();
      } catch {}
    }, 250);
  } else {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = `${(fileName || "resume").replace(/\.[^.]+$/, "")}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
}

export default function ResumeModal({ open, onClose, initialText = "", initialName = "Resume.pdf", onSaved, ctaLink }) {
  const [mode, setMode] = useState("pdf"); // 'pdf' | 'edit'
  const [draft, setDraft] = useState(initialText);
  const [nameDraft, setNameDraft] = useState(initialName);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [isErr, setIsErr] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(initialText || "");
      setNameDraft(initialName || "Resume.pdf");
      setMode("pdf");
      setMsg("");
      setIsErr(false);
    }
  }, [open, initialText, initialName]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSave = async () => {
    if (!draft.trim()) return;
    setBusy(true);
    setMsg("");
    setIsErr(false);
    try {
      await onSaved({ savedResume: draft, savedResumeName: nameDraft.trim() || "Resume.pdf" });
      setMsg("Saved! Your updated resume is stored in your profile.");
      setMode("pdf");
    } catch (ex) {
      setIsErr(true);
      setMsg(ex.message);
    }
    setBusy(false);
  };

  const handleReplaceFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setIsErr(false);
    setMsg("Reading uploaded resume…");
    try {
      const form = new FormData();
      form.append("file", file);
      const d = await api("/ai/resume", { method: "POST", form });
      setDraft(d.text);
      setNameDraft(file.name);
      await onSaved({ savedResume: d.text, savedResumeName: file.name });
      setMsg(`Loaded & saved ${file.name}!`);
      setMode("pdf");
    } catch (ex) {
      setIsErr(true);
      setMsg(ex.message);
    }
    setBusy(false);
  };

  const lines = String(draft || "").split(/\r?\n/);

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Resume PDF Preview and Editor">
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <strong style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Icon name="notes" size={17} /> {nameDraft || "Saved Resume"}
            </strong>
            <div className="mute xs">PDF Document Preview • Edit, Save &amp; Download PDF</div>
          </div>

          <div className="flex-wrap">
            <div className="theme-pills" role="group" aria-label="View mode">
              <button
                type="button"
                className={`theme-pill${mode === "pdf" ? " active" : ""}`}
                onClick={() => setMode("pdf")}
              >
                PDF Preview
              </button>
              <button
                type="button"
                className={`theme-pill${mode === "edit" ? " active" : ""}`}
                onClick={() => setMode("edit")}
              >
                Edit Resume
              </button>
            </div>

            <label className="btn sm" style={{ margin: 0, cursor: "pointer" }}>
              <Icon name="upload" size={14} /> Replace
              <input type="file" accept=".pdf,.txt,.md" onChange={handleReplaceFile} style={{ display: "none" }} />
            </label>

            <button
              type="button"
              className="btn sm"
              onClick={() => exportResumeAsPdf(draft, nameDraft)}
              disabled={!draft.trim()}
            >
              <Icon name="download" size={14} /> Download PDF
            </button>

            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close resume popup">
              <Icon name="x" size={18} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          {mode === "pdf" ? (
            <div className="pdf-paper">
              {!draft.trim() ? (
                <p style={{ color: "#64748b", textAlign: "center" }}>No resume text yet. Switch to Edit Resume or Replace File.</p>
              ) : (
                lines.map((raw, idx) => {
                  const t = raw.trim();
                  if (!t) return <div key={idx} style={{ height: 8 }} />;
                  if (idx === 0 && !isHeading(t) && t.length <= 55) {
                    return <div key={idx} className="pdf-paper-name">{t}</div>;
                  }
                  if (idx === 1 && !isHeading(t) && /(@|http|linkedin|github|\+?\d{7,})/i.test(t)) {
                    return <div key={idx} className="pdf-paper-sub">{t}</div>;
                  }
                  if (isHeading(t)) {
                    return <div key={idx} className="pdf-paper-heading">{t.replace(/:$/, "")}</div>;
                  }
                  if (/^[•\-*]\s+/.test(t)) {
                    return (
                      <div key={idx} className="pdf-paper-bullet">
                        <span>•</span>
                        <span>{t.replace(/^[•\-*]\s+/, "")}</span>
                      </div>
                    );
                  }
                  return <div key={idx} className="pdf-paper-line">{t}</div>;
                })
              )}
            </div>
          ) : (
            <div className="stack-sm">
              <label htmlFor="modal-resume-name" style={{ marginTop: 0 }}>Resume Title / File Name</label>
              <input
                id="modal-resume-name"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="e.g. Geethika_Resume.pdf"
              />
              <label htmlFor="modal-resume-text">Resume Content</label>
              <textarea
                id="modal-resume-text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                style={{ minHeight: 340, fontFamily: "'Inter', sans-serif", lineHeight: 1.6 }}
              />
            </div>
          )}
        </div>

        <div className="modal-foot">
          <span className={isErr ? "bad xs" : "mute xs"}>
            {msg || `${draft.length} characters`}
          </span>
          <div className="flex-wrap">
            {ctaLink}
            {mode === "edit" ? (
              <>
                <button type="button" className="btn sm" onClick={() => setMode("pdf")} disabled={busy}>
                  Preview PDF
                </button>
                <button type="button" className="btn pri sm" onClick={handleSave} disabled={busy || !draft.trim()}>
                  <Icon name="check" size={14} />
                  {busy ? "Saving…" : "Save Changes"}
                </button>
              </>
            ) : (
              <button type="button" className="btn pri sm" onClick={() => setMode("edit")}>
                Edit &amp; Save
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
