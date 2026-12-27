import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { Icon } from "./Icons.jsx";

const STARTER_PROMPTS = [
  "How do I explain my project in 60 seconds?",
  "Tips to stop saying 'um' and speak fluently?",
  "Explain JWT vs Session cookies simply",
  "How do I answer 'Tell me about yourself'?",
];

export default function MentorChat({ open, onClose, onOpen, context = {}, hideFab = false }) {
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      text: "Hi! I'm your **PrepRoom AI Doubt Solver**. Ask me anything — how to explain your resume projects, company interview patterns, technical concepts, or speaking fluency tips.",
    },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open]);

  const ask = async (promptText) => {
    const q = (promptText ?? input).trim();
    if (!q || busy) return;
    if (promptText === undefined) setInput("");

    const nextHistory = [...messages, { role: "user", text: q }];
    setMessages(nextHistory);
    setBusy(true);
    try {
      const data = await api("/ai/chat", {
        method: "POST",
        body: { message: q, history: nextHistory.slice(-6), context },
      });
      setMessages((m) => [...m, { role: "assistant", text: data.reply }]);
    } catch (ex) {
      setMessages((m) => [...m, { role: "assistant", text: `Error: ${ex.message}` }]);
    }
    setBusy(false);
  };

  const renderInline = (text) =>
    text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g).map((seg, j) => {
      if (seg.startsWith("**") && seg.endsWith("**")) return <strong key={j}>{seg.slice(2, -2)}</strong>;
      if (seg.startsWith("`") && seg.endsWith("`")) return <code key={j}>{seg.slice(1, -1)}</code>;
      if (seg.startsWith("*") && seg.endsWith("*") && seg.length > 2) return <em key={j}>{seg.slice(1, -1)}</em>;
      return seg;
    });

  const renderText = (txt) => {
    return txt.split("\n").map((line, idx) => {
      const trimmed = line.trim();
      if (trimmed.startsWith("> ")) {
        return (
          <div key={idx} className="chat-quote">
            {renderInline(trimmed.slice(2))}
          </div>
        );
      }
      if (/^(\*|-)\s+/.test(trimmed)) {
        return (
          <div key={idx} className="chat-bullet">
            <span>•</span>
            <span>{renderInline(trimmed.replace(/^(\*|-)\s+/, ""))}</span>
          </div>
        );
      }
      return (
        <div key={idx} className="chat-line" style={{ minHeight: trimmed ? "auto" : 6 }}>
          {renderInline(line)}
        </div>
      );
    });
  };

  return (
    <>
      {!open && !hideFab && (
        <button className="chat-fab" onClick={onOpen} title="Ask AI Doubt Solver">
          <Icon name="chat" size={20} />
          <span>AI Doubt Solver</span>
        </button>
      )}

      {open && (
        <aside className="chat-drawer" aria-label="PrepRoom AI Doubt Solver">
          <div className="chat-head">
            <div className="chat-head-title">
              <div className="chat-avatar">
                <Icon name="sparkles" size={16} />
              </div>
              <div>
                <strong>AI Doubt Solver</strong>
                <div className="mute xs">Instant help for concepts, projects &amp; HR</div>
              </div>
            </div>
            <button className="icon-btn" onClick={onClose} aria-label="Close chat">
              <Icon name="x" size={18} />
            </button>
          </div>

          <div className="chat-body">
            {messages.map((m, idx) => (
              <div key={idx} className={`chat-bubble ${m.role}`}>
                {renderText(m.text)}
              </div>
            ))}
            {busy && (
              <div className="chat-bubble assistant typing">
                <span className="dot" />
                <span className="dot" />
                <span className="dot" />
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div className="chat-suggestions">
            {STARTER_PROMPTS.map((p) => (
              <button key={p} type="button" className="chip-btn" onClick={() => ask(p)} disabled={busy}>
                {p}
              </button>
            ))}
          </div>

          <form
            className="chat-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              ask();
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask any interview or project doubt…"
              disabled={busy}
            />
            <button className="btn pri icon-only" type="submit" disabled={busy || !input.trim()} aria-label="Send message">
              <Icon name="send" size={16} />
            </button>
          </form>
        </aside>
      )}
    </>
  );
}
