import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../AuthContext.jsx";
import { Icon } from "../components/Icons.jsx";
import { downloadOrPrintScorecard } from "../utils/scorecard.js";

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const FILLER_RE = /\b(um+|uh+|er+|ah+|like|basically|actually|literally|you know|sort of|kind of)\b/gi;
const FILLER_SPLIT_RE = /(\b(?:um+|uh+|er+|ah+|like|basically|actually|literally|you know|sort of|kind of)\b)/gi;
const IS_FILLER_RE = /^(?:um+|uh+|er+|ah+|like|basically|actually|literally|you know|sort of|kind of)$/i;

function countFillers(text) {
  return (text.match(FILLER_RE) || []).length;
}

function HighlightedTranscript({ text }) {
  const parts = String(text || "").split(FILLER_SPLIT_RE);
  return (
    <span>
      {parts.map((part, idx) =>
        IS_FILLER_RE.test(part) ? (
          <span key={idx} className="filler-word" title="Filler word">
            {part}
          </span>
        ) : (
          part
        )
      )}
    </span>
  );
}

export default function Interview() {
  const { state } = useLocation();
  const { user } = useAuth();
  const nav = useNavigate();

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const recRef = useRef(null);
  const mediaRecRef = useRef(null);
  const chunksRef = useRef([]);
  const videoUrlsRef = useRef([]);
  const startRef = useRef(Date.now());
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);
  const silenceTimerRef = useRef(null);
  const handsFreeRef = useRef(false);
  const submitRef = useRef(null);
  const fbRef = useRef(null);
  const doneRef = useRef(false);

  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState("");
  const [code, setCode] = useState("");
  const [codeLang, setCodeLang] = useState("javascript");
  const [showCodePad, setShowCodePad] = useState(false);
  const [fb, setFb] = useState(null);
  const [prevAttempt, setPrevAttempt] = useState(null);
  const [showHint, setShowHint] = useState(false);
  const [results, setResults] = useState([]);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [noted, setNoted] = useState(false);
  const [msg, setMsg] = useState("");
  const [actionErr, setActionErr] = useState("");
  const [camMsg, setCamMsg] = useState("");
  const [hasVideo, setHasVideo] = useState(false);
  const [recording, setRecording] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakingAloud, setSpeakingAloud] = useState(false);
  const [autoRead, setAutoRead] = useState(true);
  const [handsFree, setHandsFree] = useState(false);
  const [autoSubmitPending, setAutoSubmitPending] = useState(false);
  const [lang, setLang] = useState(state?.lang || "en-IN");
  const [askingFollowup, setAskingFollowup] = useState(false);
  const [secs, setSecs] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [camCoach, setCamCoach] = useState({ lighting: "checking", framing: "checking" });

  const [questions, setQuestions] = useState(() => state?.questions || null);
  const hasQuestions = Boolean(questions?.length);
  const timeLimit = Number(state?.timeLimit) || 0;

  handsFreeRef.current = handsFree;
  fbRef.current = fb;
  doneRef.current = done;

  const liveMetrics = useMemo(() => {
    const words = answer.trim().split(/\s+/).filter(Boolean).length;
    const wpm = secs >= 3 && words > 0 ? Math.round((words / secs) * 60) : 0;
    const fillers = countFillers(answer);
    return { words, wpm, fillers };
  }, [answer, secs]);

  const clearSilenceTimer = () => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    setAutoSubmitPending(false);
  };

  const stopAudioMeter = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAudioLevel(0);
  };

  const startAudioMeter = (stream) => {
    if (!stream?.getAudioTracks()?.length) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      audioCtxRef.current = ctx;
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        setAudioLevel(Math.min(100, Math.round((avg / 90) * 100)));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {}
  };

  /* Camera & Mic setup + cleanup */
  useEffect(() => {
    if (!hasQuestions) return;
    let active = true;

    async function initMedia() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamMsg("Camera/mic not supported in this browser context. You can type or code your answers below.");
        return;
      }
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        if (!active) return s.getTracks().forEach((t) => t.stop());
        streamRef.current = s;
        setHasVideo(true);
        if (videoRef.current) videoRef.current.srcObject = s;
        startAudioMeter(s);
      } catch {
        try {
          const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          if (!active) return s.getTracks().forEach((t) => t.stop());
          streamRef.current = s;
          setHasVideo(true);
          if (videoRef.current) videoRef.current.srcObject = s;
          setCamMsg("Camera active (microphone blocked — allow mic for voice & video audio recording).");
        } catch {
          setCamMsg("Camera/mic access is unavailable or blocked. You can still type or code your answers.");
        }
      }
    }

    initMedia();

    return () => {
      active = false;
      clearSilenceTimer();
      stopAudioMeter();
      try {
        if (mediaRecRef.current && mediaRecRef.current.state !== "inactive") mediaRecRef.current.stop();
      } catch {}
      streamRef.current?.getTracks().forEach((t) => t.stop());
      recRef.current?.stop();
      window.speechSynthesis?.cancel();
      videoUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [hasQuestions]);

  /* Live On-Camera Lighting & Framing Coach */
  useEffect(() => {
    if (!hasVideo || done) return;
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 48;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    const interval = setInterval(() => {
      const vid = videoRef.current;
      if (!vid || vid.readyState < 2 || !ctx) return;
      try {
        ctx.drawImage(vid, 0, 0, 64, 48);
        const { data } = ctx.getImageData(0, 0, 64, 48);
        let sum = 0;
        let sqSum = 0;
        const pxCount = data.length / 4;
        for (let idx = 0; idx < data.length; idx += 4) {
          const luma = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
          sum += luma;
          sqSum += luma * luma;
        }
        const mean = sum / pxCount;
        const variance = Math.max(0, sqSum / pxCount - mean * mean);
        const stdDev = Math.sqrt(variance);
        setCamCoach({
          lighting: mean >= 60 ? "good" : "low",
          framing: stdDev >= 14 ? "good" : "covered",
        });
      } catch {}
    }, 1500);

    return () => clearInterval(interval);
  }, [hasVideo, done]);

  /* Timer */
  useEffect(() => {
    if (fb || done) return;
    startRef.current = Date.now();
    setSecs(0);
    const t = setInterval(() => setSecs(Math.floor((Date.now() - startRef.current) / 1000)), 500);
    return () => clearInterval(t);
  }, [i, fb, done]);

  const startMediaRecording = () => {
    const stream = streamRef.current;
    if (!stream || typeof MediaRecorder === "undefined") return;
    try {
      chunksRef.current = [];
      const mimeTypes = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
      const supported = mimeTypes.find((m) => MediaRecorder.isTypeSupported?.(m));
      const mr = supported ? new MediaRecorder(stream, { mimeType: supported }) : new MediaRecorder(stream);
      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.start(500);
      mediaRecRef.current = mr;
      setRecording(true);
    } catch {}
  };

  const stopMediaRecording = () =>
    new Promise((resolve) => {
      const mr = mediaRecRef.current;
      if (!mr || mr.state === "inactive") {
        setRecording(false);
        return resolve(null);
      }
      mr.onstop = () => {
        setRecording(false);
        if (!chunksRef.current.length) return resolve(null);
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || "video/webm" });
        const url = URL.createObjectURL(blob);
        videoUrlsRef.current.push(url);
        resolve(url);
      };
      try {
        mr.stop();
      } catch {
        setRecording(false);
        resolve(null);
      }
    });

  const startVoiceAndRecording = () => {
    setMsg("");
    clearSilenceTimer();
    if (hasVideo && !recording) startMediaRecording();

    if (!SR) {
      if (hasVideo) setMsg("Video recording started. Type your answer (voice auto-transcript needs Chrome/Edge).");
      else setMsg("Voice transcription needs Chrome or Edge. Type your answer below.");
      return;
    }
    if (listening) return;

    const r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.lang = lang;
    const base = answer ? answer + " " : "";
    let final = "";
    r.onresult = (e) => {
      let interim = "";
      for (let k = e.resultIndex; k < e.results.length; k++) {
        const t = e.results[k][0].transcript;
        if (e.results[k].isFinal) final += t + " ";
        else interim += t;
      }
      const nextText = base + final + interim;
      setAnswer(nextText);

      if (handsFreeRef.current && nextText.trim().length >= 12) {
        clearSilenceTimer();
        setAutoSubmitPending(true);
        silenceTimerRef.current = setTimeout(() => {
          setAutoSubmitPending(false);
          if (!fbRef.current && !doneRef.current) {
            submitRef.current?.(nextText);
          }
        }, 2800);
      }
    };
    r.onend = () => setListening(false);
    r.onerror = () => {
      setListening(false);
      clearSilenceTimer();
      setMsg("Microphone speech recognition paused — you can still type or record video.");
    };
    recRef.current = r;
    r.start();
    setListening(true);
  };

  const toggleRecordingAndMic = async () => {
    if (listening || recording) {
      clearSilenceTimer();
      recRef.current?.stop();
      setListening(false);
      await stopMediaRecording();
      return;
    }
    startVoiceAndRecording();
  };

  const speak = (text, { autoListenAfter = false } = {}) => {
    try {
      if (!window.speechSynthesis) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1;
      u.lang = lang;
      u.onstart = () => setSpeakingAloud(true);
      u.onend = () => {
        setSpeakingAloud(false);
        if (autoListenAfter && handsFreeRef.current && !fbRef.current && !doneRef.current) {
          startVoiceAndRecording();
        }
      };
      u.onerror = () => setSpeakingAloud(false);
      window.speechSynthesis.speak(u);
    } catch {}
  };

  /* Auto-read question aloud */
  const currentQText = questions?.[i]?.q;
  useEffect(() => {
    if (currentQText && !done && (autoRead || handsFree)) {
      speak(currentQText, { autoListenAfter: handsFree });
    }
  }, [i, currentQText, done, autoRead, handsFree]);

  if (!questions) return <Navigate to="/setup" replace />;

  const submit = async (overrideAnswer) => {
    const finalAnswer = typeof overrideAnswer === "string" ? overrideAnswer : answer;
    const hasCode = code.trim().length >= 10;
    if (finalAnswer.trim().length < 10 && !hasCode) {
      return setMsg("Give a fuller verbal/typed answer or write code in the Code Pad first.");
    }
    clearSilenceTimer();
    recRef.current?.stop();
    setListening(false);
    window.speechSynthesis?.cancel();
    setSpeakingAloud(false);

    const recordedVideoUrl = await stopMediaRecording();

    setBusy(true);
    setMsg("Analyzing your technical depth, code & speaking fluency…");
    try {
      const q = questions[i];
      const ev = await api("/ai/evaluate", {
        method: "POST",
        body: {
          role: state.role,
          company: state.company || "",
          experience: state.experience,
          question: q.q,
          answer: finalAnswer,
          code,
          codeLang,
          secs,
          fluency: { wpm: liveMetrics.wpm, fillerCount: liveMetrics.fillers, secs },
        },
      });
      const item = {
        q: q.q,
        type: q.type,
        hint: q.hint || "",
        a: finalAnswer,
        code,
        codeLang: code.trim() ? codeLang : "",
        secs,
        videoUrl: recordedVideoUrl,
        ...ev,
      };
      setResults((r) => {
        const updated = [...r];
        updated[i] = item;
        return updated;
      });
      setFb(item);
      setPrevAttempt(null);
      setShowHint(false);
      setMsg("");

      if (handsFreeRef.current) {
        speak(`Content score ${ev.score} out of 10. Fluency score ${ev.fluencyScore} out of 10. ${ev.improve}`);
      }
    } catch (ex) {
      setMsg(ex.message);
    }
    setBusy(false);
  };

  submitRef.current = submit;

  const retryQuestion = () => {
    clearSilenceTimer();
    setPrevAttempt(fb);
    setShowHint(false);
    setFb(null);
    setAnswer("");
    setNoted(false);
    setMsg("");
    setActionErr("");
    startRef.current = Date.now();
    setSecs(0);
  };

  const askFollowup = async () => {
    if (!fb || askingFollowup) return;
    setActionErr("");
    setAskingFollowup(true);
    try {
      const res = await api("/ai/followup", {
        method: "POST",
        body: {
          role: state.role,
          company: state.company || "",
          experience: state.experience,
          question: fb.q,
          answer: fb.a,
          code: fb.code || "",
          codeLang: fb.codeLang || "javascript",
        },
      });
      if (res?.question?.q) {
        setQuestions((prev) => {
          const copy = [...prev];
          copy.splice(i + 1, 0, res.question);
          return copy;
        });
        setFb(null);
        setPrevAttempt(null);
        setShowHint(false);
        setAnswer("");
        setCode("");
        setNoted(false);
        setI(i + 1);
      }
    } catch (ex) {
      setActionErr(ex.message);
    }
    setAskingFollowup(false);
  };

  const next = () => {
    clearSilenceTimer();
    setFb(null);
    setPrevAttempt(null);
    setShowHint(false);
    setAnswer("");
    setCode("");
    setNoted(false);
    setActionErr("");
    if (i + 1 < questions.length) {
      setI(i + 1);
    } else {
      stopAudioMeter();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      setDone(true);
    }
  };

  const addNote = async (r) => {
    setActionErr("");
    try {
      await api("/notes", {
        method: "POST",
        body: {
          title: r.q.slice(0, 90),
          category: "Feedback",
          text: `Question: ${r.q}\nRevise Topics: ${r.topics}\n\nModel Answer:\n${r.ideal}\n\nDelivery Feedback: ${r.fluencyFeedback || ""}`,
        },
      });
      setNoted(true);
    } catch (ex) {
      setActionErr(ex.message);
    }
  };

  const save = async () => {
    setActionErr("");
    setSaving(true);
    try {
      const payloadResults = results.map(({ videoUrl, ...rest }) => rest);
      await api("/sessions", {
        method: "POST",
        body: {
          role: state.role,
          company: state.company || "General",
          experience: state.experience,
          focus: state.focus || "mixed",
          results: payloadResults,
        },
      });
      setSaved(true);
      setTimeout(() => nav("/"), 800);
    } catch (ex) {
      setActionErr(ex.message);
      setSaving(false);
    }
  };

  /* Final Summary Screen */
  if (done) {
    const avg = results.length ? results.reduce((s, r) => s + r.score, 0) / results.length : 0;
    const avgFluency = results.length
      ? results.reduce((s, r) => s + (r.fluencyScore || r.score), 0) / results.length
      : 0;
    const avgWpm = results.length
      ? Math.round(results.reduce((s, r) => s + (r.wpm || 0), 0) / results.length)
      : 0;

    return (
      <div className="card">
        <div className="between" style={{ marginBottom: 14 }}>
          <div>
            <span className="tag ok" style={{ marginBottom: 6 }}>Session Complete</span>
            <h2>
              {state.company ? `${state.company} — ` : ""}
              {state.role}
            </h2>
          </div>
          <div className="flex-wrap">
            <button
              type="button"
              className="btn"
              onClick={() =>
                downloadOrPrintScorecard({
                  candidateName: user?.name || "Candidate",
                  company: state.company || "General",
                  role: state.role,
                  experience: state.experience,
                  avg,
                  avgFluency,
                  avgWpm,
                  results,
                })
              }
            >
              <Icon name="download" size={16} /> Download Scorecard (PDF)
            </button>
            <button className="btn pri" onClick={save} disabled={saved || saving}>
              <Icon name="check" size={16} />
              {saved ? "Saved to Dashboard!" : saving ? "Saving…" : "Save Session"}
            </button>
            <button className="btn" onClick={() => nav("/setup")}>New Interview</button>
            <button className="btn" onClick={() => nav("/")}>Discard</button>
          </div>
        </div>

        <div className="feedback-scores">
          <div className="kpi-card">
            <div className="kpi-top"><span>Content Average</span></div>
            <div className="kpi-val">{avg.toFixed(1)}<span className="mute xs"> / 10</span></div>
          </div>
          <div className="kpi-card">
            <div className="kpi-top"><span>Fluency Average</span></div>
            <div className="kpi-val">{avgFluency.toFixed(1)}<span className="mute xs"> / 10</span></div>
          </div>
          <div className="kpi-card">
            <div className="kpi-top"><span>Avg Pace</span></div>
            <div className="kpi-val">{avgWpm}<span className="mute xs"> WPM</span></div>
          </div>
          <div className="kpi-card">
            <div className="kpi-top"><span>Questions</span></div>
            <div className="kpi-val">{results.length}</div>
          </div>
        </div>

        {actionErr && <p className="bad">{actionErr}</p>}

        <div className="stack">
          {results.map((r, k) => (
            <details key={k} className="session-item" open={k === 0}>
              <summary>
                <span>Q{k + 1}: {r.q}</span>
                <div className="flex-wrap">
                  <span className="tag ok">Content {r.score}/10</span>
                  <span className="tag acc">Fluency {r.fluencyScore}/10</span>
                  <span className="tag">{r.wpm} WPM</span>
                </div>
              </summary>
              <div className="stack-sm" style={{ marginTop: 12 }}>
                {r.videoUrl && (
                  <div>
                    <div className="mute xs" style={{ marginBottom: 4 }}>Recorded Camera Replay</div>
                    <video className="playback-video" controls playsInline src={r.videoUrl} />
                  </div>
                )}
                {r.a && <p style={{ margin: "4px 0" }}><strong>Your answer:</strong> {r.a}</p>}
                {r.code && (
                  <pre className="note-box mono" style={{ overflowX: "auto" }}>{r.code}</pre>
                )}
                <p className="mute xs" style={{ margin: 0 }}><strong>Delivery:</strong> {r.fluencyFeedback}</p>
                <p className="bad xs" style={{ margin: 0 }}><strong>Improve:</strong> {r.improve}</p>
                <div className="note-box">{r.ideal}</div>
              </div>
            </details>
          ))}
        </div>
      </div>
    );
  }

  const q = questions[i];
  const progressPct = ((i + (fb ? 1 : 0)) / questions.length) * 100;
  const remaining = timeLimit > 0 ? Math.max(0, timeLimit - secs) : 0;
  const displaySecs = timeLimit > 0 ? remaining : secs;
  const timeLow = timeLimit > 0 && remaining <= 15;

  return (
    <div className="stack">
      <div className="interview-grid">
        {/* Left: Live Studio Cam & Delivery Metrics */}
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="between" style={{ marginBottom: 10 }}>
            <div className="flex-wrap">
              {state.company && <span className="tag acc">{state.company}</span>}
              <span className="tag">{state.role}</span>
            </div>
            <span className="mute mono xs">
              Q {i + 1} / {questions.length}
            </span>
          </div>

          <div className="cam-frame">
            <video ref={videoRef} className="mirrored" autoPlay muted playsInline />
            <div className="cam-overlay-top">
              <span className="rec-pill">
                <span className={`rec-dot${recording ? "" : " idle"}`} />
                {recording ? "REC • LIVE" : hasVideo ? "CAM READY" : "TEXT / CODE MODE"}
              </span>
              <span className="rec-pill mono" style={timeLow ? { background: "rgba(220, 38, 38, 0.88)" } : undefined}>
                {timeLimit > 0 ? "LEFT " : ""}
                {Math.floor(displaySecs / 60)}:{String(displaySecs % 60).padStart(2, "0")}
              </span>
            </div>
            {hasVideo && (
              <div className="audio-meter" title="Live microphone voice level">
                <div className="audio-meter-fill" style={{ width: `${audioLevel}%` }} />
              </div>
            )}
          </div>

          {hasVideo && (
            <div className="flex-wrap" style={{ marginTop: 10 }}>
              <span className={`tag ${camCoach.lighting === "good" ? "ok" : camCoach.lighting === "low" ? "warn" : ""}`}>
                {camCoach.lighting === "good" ? "✓ Good Lighting" : camCoach.lighting === "low" ? "⚠ Low Lighting" : "Checking light…"}
              </span>
              <span className={`tag ${camCoach.framing === "good" ? "ok" : camCoach.framing === "covered" ? "warn" : ""}`}>
                {camCoach.framing === "good" ? "✓ Framing Clear" : camCoach.framing === "covered" ? "⚠ Check Camera Angle" : "Checking frame…"}
              </span>
              {recording && (
                <span className={`tag ${audioLevel >= 4 ? "ok" : "warn"}`}>
                  {audioLevel >= 4 ? "✓ Mic Clear" : "Speak louder"}
                </span>
              )}
            </div>
          )}

          {camMsg && <p className="mute xs" style={{ marginTop: 10, marginBottom: 0 }}>{camMsg}</p>}

          <div className="live-metrics">
            <div className="mini-metric">
              <strong>{liveMetrics.words}</strong>
              <span>Words</span>
            </div>
            <div className="mini-metric">
              <strong>{liveMetrics.wpm || "—"}</strong>
              <span>Live WPM</span>
            </div>
            <div className="mini-metric">
              <strong className={liveMetrics.fillers > 2 ? "warn" : ""}>{liveMetrics.fillers}</strong>
              <span>Filler Words</span>
            </div>
          </div>

          <div className="bar" title="Interview progress">
            <i style={{ width: `${progressPct}%` }} />
          </div>
          <div className="between mute xs">
            <span>Target speaking pace: 110–150 WPM</span>
            <span>{Math.round(progressPct)}% complete</span>
          </div>
        </div>

        {/* Right: AI Interviewer Prompt & Answer Controls */}
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="interviewer-head">
            <div className="flex-wrap">
              <div className={`ai-orb${speakingAloud ? " speaking" : ""}`}>
                <Icon name="sparkles" size={18} />
              </div>
              <div>
                <strong>AI Interviewer</strong>
                <div className="mute xs">
                  {speakingAloud ? "Speaking question…" : handsFree ? "Hands-Free Call active" : "Listening to your answer"}
                </div>
              </div>
            </div>
            <div className="flex-wrap">
              <select
                aria-label="Speech accent"
                value={lang}
                onChange={(e) => setLang(e.target.value)}
                style={{ width: "auto", padding: "5px 9px", fontSize: 12 }}
              >
                <option value="en-IN">en-IN</option>
                <option value="en-US">en-US</option>
                <option value="en-GB">en-GB</option>
              </select>
              <button type="button" className="btn sm" onClick={() => speak(q.q)}>
                <Icon name="volume" size={14} /> Read Aloud
              </button>
              <button
                type="button"
                className={`chip-btn${autoRead ? " active" : ""}`}
                onClick={() => setAutoRead((a) => !a)}
              >
                Auto-read: {autoRead ? "On" : "Off"}
              </button>
              <button
                type="button"
                className={`chip-btn${handsFree ? " active" : ""}`}
                onClick={() => {
                  const nextVal = !handsFree;
                  setHandsFree(nextVal);
                  if (!nextVal) clearSilenceTimer();
                }}
                title="Automatically records after the question is read and auto-submits after a 2.8s speaking pause"
              >
                Hands-Free: {handsFree ? "On" : "Off"}
              </button>
            </div>
          </div>

          <div className="flex-wrap">
            <span className="tag acc">{q.type}</span>
            {q.hint && <span className="tag">{q.hint}</span>}
          </div>

          <div className="question-text">{q.q}</div>

          {!fb && prevAttempt && (
            <div className="note-box" style={{ marginBottom: 12 }}>
              <div className="between">
                <span className="xs">
                  <strong>Retry Mode</strong> — Previous: Content {prevAttempt.score}/10 • Fluency {prevAttempt.fluencyScore}/10
                </span>
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => setShowHint((h) => !h)}
                >
                  {showHint ? "Hide Model Answer" : "View Model Answer Hint"}
                </button>
              </div>
              <div className="mute xs" style={{ marginTop: 4 }}>
                <strong>Focus on:</strong> {prevAttempt.improve}
              </div>
              {showHint && (
                <div className="xs" style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--line)" }}>
                  <strong>Model Answer Reference:</strong>
                  <div style={{ marginTop: 4 }}>{prevAttempt.ideal}</div>
                </div>
              )}
            </div>
          )}

          <div className="flex-wrap" style={{ marginBottom: 10 }}>
            <button
              type="button"
              className={`btn ${listening || recording ? "danger" : "pri"}`}
              onClick={toggleRecordingAndMic}
              disabled={!!fb || busy}
            >
              <Icon name={listening || recording ? "stop" : "mic"} size={16} />
              {listening || recording ? "Stop Cam & Mic Recording" : "Record Cam & Speak Answer"}
            </button>
            <button
              type="button"
              className={`btn ${showCodePad ? "pri" : ""}`}
              onClick={() => setShowCodePad((s) => !s)}
              disabled={!!fb || busy}
            >
              <Icon name="code" size={16} />
              {showCodePad ? "Hide Code Pad" : "Open Code Pad"}
            </button>
          </div>

          {autoSubmitPending && (
            <div className="between note-box" style={{ marginBottom: 10, padding: "8px 12px" }}>
              <span className="xs">Pause detected — auto-submitting in ~3s…</span>
              <button type="button" className="chip-btn" onClick={clearSilenceTimer}>
                Keep Speaking
              </button>
            </div>
          )}

          <label htmlFor="answer-box" style={{ marginTop: 4 }}>Your answer transcript (live speech or typed)</label>
          <textarea
            id="answer-box"
            style={{ minHeight: showCodePad ? 95 : 150 }}
            value={answer}
            onChange={(e) => {
              clearSilenceTimer();
              setAnswer(e.target.value);
            }}
            disabled={!!fb || busy}
            placeholder="Click 'Record Cam & Speak Answer' to answer on camera, or type your explanation here…"
          />

          {showCodePad && (
            <div className="code-pad">
              <div className="code-pad-head">
                <span>Code / Whiteboard Pad (evaluated with your answer)</span>
                <div className="flex-wrap">
                  <select
                    aria-label="Code language"
                    value={codeLang}
                    onChange={(e) => setCodeLang(e.target.value)}
                    disabled={!!fb || busy}
                    style={{ width: "auto", padding: "3px 8px", fontSize: 12 }}
                  >
                    <option value="javascript">JavaScript</option>
                    <option value="python">Python</option>
                    <option value="java">Java</option>
                    <option value="cpp">C++</option>
                    <option value="sql">SQL</option>
                  </select>
                  {code && !fb && (
                    <button type="button" className="chip-btn" onClick={() => setCode("")}>
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <textarea
                aria-label="Code editor"
                value={code}
                disabled={!!fb || busy}
                onChange={(e) => setCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Tab") {
                    e.preventDefault();
                    const { selectionStart, selectionEnd } = e.target;
                    const updated = code.slice(0, selectionStart) + "  " + code.slice(selectionEnd);
                    setCode(updated);
                    requestAnimationFrame(() => {
                      e.target.selectionStart = e.target.selectionEnd = selectionStart + 2;
                    });
                  }
                }}
                placeholder={`// Write your ${codeLang} solution or pseudocode here (Tab inserts 2 spaces)…`}
              />
            </div>
          )}

          {timeLimit > 0 && remaining === 0 && !fb && (
            <p className="warn xs" style={{ marginTop: 6, marginBottom: 4 }}>
              Time limit reached — finish your closing sentence and submit!
            </p>
          )}
          {msg && <p className="mute" style={{ marginBottom: 6 }}>{msg}</p>}

          {!fb && (
            <div className="between" style={{ marginTop: 10 }}>
              <span className="mute xs">Avoid filler words like "um", "like", "basically"</span>
              <button className="btn pri" onClick={() => submit()} disabled={busy}>
                {busy ? "Evaluating Answer…" : "Submit & Analyze Fluency"}
                {!busy && <Icon name="arrowRight" size={16} />}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Feedback & Video Playback Panel */}
      {fb && (
        <div className="card">
          <div className="between">
            <div>
              <span className="tag ok" style={{ marginBottom: 4 }}>AI Evaluation &amp; Fluency Report</span>
              <h2>Question {i + 1} Feedback</h2>
            </div>
            <div className="flex-wrap">
              <button className="btn" onClick={retryQuestion} disabled={askingFollowup}>
                <Icon name="refresh" size={15} />
                Retry This Question
              </button>
              <button className="btn" onClick={askFollowup} disabled={askingFollowup}>
                <Icon name="sparkles" size={15} />
                {askingFollowup ? "Generating Follow-up…" : "Ask AI Follow-up"}
              </button>
              <button className="btn" onClick={() => addNote(fb)} disabled={noted}>
                <Icon name={noted ? "check" : "notes"} size={15} />
                {noted ? "Saved to Study Notes" : "Save to Study Notes"}
              </button>
              <button className="btn pri" onClick={next} disabled={askingFollowup}>
                {i + 1 < questions.length ? "Next Question" : "Finish Interview"}
                <Icon name="arrowRight" size={16} />
              </button>
            </div>
          </div>

          <div className="feedback-scores">
            <div className="kpi-card">
              <div className="kpi-top"><span>Content Score</span></div>
              <div className="kpi-val">{fb.score}<span className="mute xs"> / 10</span></div>
            </div>
            <div className="kpi-card">
              <div className="kpi-top"><span>Fluency Score</span></div>
              <div className="kpi-val">{fb.fluencyScore}<span className="mute xs"> / 10</span></div>
            </div>
            <div className="kpi-card">
              <div className="kpi-top"><span>Speaking Pace</span></div>
              <div className="kpi-val">{fb.wpm}<span className="mute xs"> WPM</span></div>
            </div>
            <div className="kpi-card">
              <div className="kpi-top"><span>Filler Words</span></div>
              <div className="kpi-val">{fb.fillerCount}</div>
            </div>
          </div>

          {fb.videoUrl && (
            <div style={{ marginBottom: 14 }}>
              <div className="between" style={{ marginBottom: 6 }}>
                <label style={{ margin: 0 }}>Watch Your Recorded Camera Answer</label>
                <a className="btn sm" href={fb.videoUrl} download={`preproom-q${i + 1}.webm`}>
                  <Icon name="download" size={14} /> Download Clip
                </a>
              </div>
              <video className="playback-video" controls playsInline src={fb.videoUrl} />
            </div>
          )}

          <div className="pace-gauge" style={{ marginBottom: 12 }}>
            <div className={`pace-zone${fb.wpm > 0 && fb.wpm < 100 ? " active-warn" : ""}`}>
              Too Slow (&lt;100 WPM)
            </div>
            <div className={`pace-zone${fb.wpm >= 100 && fb.wpm <= 160 ? " active-ok" : ""}`}>
              Ideal Zone (100–160 WPM)
            </div>
            <div className={`pace-zone${fb.wpm > 160 ? " active-warn" : ""}`}>
              Too Fast (&gt;160 WPM)
            </div>
          </div>

          {fb.a && (
            <div className="note-box" style={{ marginBottom: 12 }}>
              <div className="mute xs" style={{ marginBottom: 4 }}>
                Your Spoken Transcript (filler words highlighted)
              </div>
              <HighlightedTranscript text={fb.a} />
            </div>
          )}

          {fb.code && (
            <div style={{ marginBottom: 12 }}>
              <div className="mute xs" style={{ marginBottom: 4 }}>Submitted Code ({fb.codeLang})</div>
              <pre className="note-box mono" style={{ overflowX: "auto" }}>{fb.code}</pre>
            </div>
          )}

          <div className="stack-sm">
            {fb.fluencyFeedback && (
              <p style={{ margin: "4px 0" }}>
                <strong>Delivery &amp; Fluency:</strong> {fb.fluencyFeedback}
              </p>
            )}
            <p className="good" style={{ margin: "4px 0" }}>
              <strong>What worked:</strong> {fb.strengths}
            </p>
            <p className="bad" style={{ margin: "4px 0" }}>
              <strong>To improve:</strong> {fb.improve}
            </p>
            <div>
              <span className="mute xs">Model Answer</span>
              <div className="note-box">{fb.ideal}</div>
            </div>
            <p className="mute xs" style={{ margin: 0 }}>
              <strong>Topics to revise:</strong> {fb.topics}
            </p>
          </div>

          {actionErr && <p className="bad">{actionErr}</p>}
        </div>
      )}
    </div>
  );
}
