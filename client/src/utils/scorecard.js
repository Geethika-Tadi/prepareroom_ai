function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function downloadOrPrintScorecard({ candidateName = "Candidate", company = "General", role = "Interview", experience = "", avg = 0, avgFluency = 0, avgWpm = 0, createdAt = new Date(), results = [] }) {
  const dateLabel = new Date(createdAt).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  const rowsHtml = results
    .map(
      (r, idx) => `
      <div class="q-card">
        <div class="q-head">
          <strong>Q${idx + 1}: ${escapeHtml(r.q)}</strong>
          <span class="pill">Content ${r.score ?? 0}/10 ${r.fluencyScore ? `• Fluency ${r.fluencyScore}/10` : ""} ${r.wpm ? `• ${r.wpm} WPM` : ""}</span>
        </div>
        ${r.a ? `<p><strong>Your Answer:</strong> ${escapeHtml(r.a)}</p>` : ""}
        ${r.code ? `<pre class="code">${escapeHtml(r.code)}</pre>` : ""}
        ${r.fluencyFeedback ? `<p><strong>Delivery &amp; Fluency:</strong> ${escapeHtml(r.fluencyFeedback)}</p>` : ""}
        ${r.strengths ? `<p class="good"><strong>Strengths:</strong> ${escapeHtml(r.strengths)}</p>` : ""}
        ${r.improve ? `<p class="warn"><strong>To Improve:</strong> ${escapeHtml(r.improve)}</p>` : ""}
        ${r.ideal ? `<div class="ideal"><strong>Model Answer:</strong><br/>${escapeHtml(r.ideal)}</div>` : ""}
      </div>`
    )
    .join("");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>PrepRoom AI Scorecard — ${escapeHtml(role)}</title>
<style>
  body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0f172a; margin: 32px; line-height: 1.5; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #4f46e5; padding-bottom: 14px; margin-bottom: 20px; }
  h1 { margin: 0 0 4px; font-size: 24px; color: #1e1b4b; }
  .meta { color: #475569; font-size: 13px; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 22px; }
  .kpi { border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px; background: #f8fafc; }
  .kpi span { display: block; font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; }
  .kpi strong { font-size: 22px; color: #4f46e5; }
  .q-card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; margin-bottom: 14px; page-break-inside: avoid; }
  .q-head { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
  .pill { font-size: 12px; background: #eef2ff; color: #3730a3; padding: 2px 9px; border-radius: 99px; white-space: nowrap; height: fit-content; }
  .good { color: #047857; }
  .warn { color: #b45309; }
  .ideal { background: #f8fafc; border-left: 3px solid #4f46e5; padding: 8px 12px; margin-top: 8px; font-size: 13.5px; }
  pre.code { background: #0f172a; color: #e2e8f0; padding: 10px; border-radius: 8px; font-size: 12px; overflow-x: auto; }
  @media print { body { margin: 16px; } }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1>PrepRoom AI — Interview Scorecard</h1>
      <div class="meta">Candidate: <strong>${escapeHtml(candidateName)}</strong> • Role: <strong>${escapeHtml(role)}</strong>${company && company !== "General" ? ` • Company: <strong>${escapeHtml(company)}</strong>` : ""}${experience ? ` • ${escapeHtml(experience)}` : ""}</div>
    </div>
    <div class="meta">${escapeHtml(dateLabel)}</div>
  </div>
  <div class="kpis">
    <div class="kpi"><span>Content Average</span><strong>${Number(avg || 0).toFixed(1)} / 10</strong></div>
    <div class="kpi"><span>Fluency Average</span><strong>${avgFluency ? Number(avgFluency).toFixed(1) + " / 10" : "—"}</strong></div>
    <div class="kpi"><span>Avg Pace</span><strong>${avgWpm ? `${avgWpm} WPM` : "—"}</strong></div>
    <div class="kpi"><span>Questions</span><strong>${results.length}</strong></div>
  </div>
  ${rowsHtml}
</body>
</html>`;

  const win = window.open("", "_blank", "width=920,height=740");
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
    a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    a.download = `preproom-scorecard-${role.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.html`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
}
