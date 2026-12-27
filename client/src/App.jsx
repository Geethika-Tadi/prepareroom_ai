import { useEffect, useState } from "react";
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext.jsx";
import { useTheme } from "./ThemeContext.jsx";
import { api } from "./api.js";
import { Icon } from "./components/Icons.jsx";
import MentorChat from "./components/MentorChat.jsx";
import Auth from "./pages/Auth.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Setup from "./pages/Setup.jsx";
import Interview from "./pages/Interview.jsx";
import Notes from "./pages/Notes.jsx";

function Layout() {
  const { user, loading, logout } = useAuth();
  const { theme, setTheme, themes } = useTheme();
  const location = useLocation();
  const [chatOpen, setChatOpen] = useState(false);
  const [aiMode, setAiMode] = useState(null);

  useEffect(() => {
    api("/health")
      .then((d) => setAiMode(d.aiMode || null))
      .catch(() => {});
  }, []);

  if (loading) {
    return (
      <div className="main-wrap" style={{ textAlign: "center", paddingTop: 80 }}>
        <p className="mute">Loading PrepRoom Studio…</p>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;

  const chatContext = {
    role: location.state?.role || "",
    company: location.state?.company || "",
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand">
            <span className="brand-mark">
              <Icon name="mic" size={18} />
            </span>
            <span className="brand-text">
              PrepRoom <span className="brand-badge">AI</span>
            </span>
          </Link>

          <nav className="nav-links" aria-label="Main navigation">
            <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
              <Icon name="dashboard" size={16} /> Dashboard
            </NavLink>
            <NavLink to="/setup" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
              <Icon name="video" size={16} /> Mock Interview
            </NavLink>
            <NavLink to="/notes" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
              <Icon name="notes" size={16} /> Study Notes
            </NavLink>
          </nav>

          <div className="topbar-actions">
            {aiMode && (
              <span className={`tag ${aiMode === "gemini" ? "ok" : "acc"}`} title="Active AI engine">
                <Icon name="sparkles" size={12} />
                {aiMode === "gemini" ? "Gemini AI" : "Local AI"}
              </span>
            )}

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

            <button type="button" className="btn sm" onClick={() => setChatOpen((o) => !o)}>
              <Icon name="chat" size={15} /> Ask AI
            </button>

            <button type="button" className="btn sm" onClick={logout} title="Log out">
              <Icon name="logout" size={15} /> {user.name.split(" ")[0]}
            </button>
          </div>
        </div>
      </header>

      <main className="main-wrap">
        <Outlet context={{ openChat: () => setChatOpen(true), aiMode }} />
      </main>

      <MentorChat
        open={chatOpen}
        onOpen={() => setChatOpen(true)}
        onClose={() => setChatOpen(false)}
        context={chatContext}
        hideFab={location.pathname === "/interview"}
      />
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Auth mode="login" />} />
      <Route path="/signup" element={<Auth mode="signup" />} />
      <Route element={<Layout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/setup" element={<Setup />} />
        <Route path="/interview" element={<Interview />} />
        <Route path="/notes" element={<Notes />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
