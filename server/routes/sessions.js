import { Router } from "express";
import mongoose from "mongoose";
import Session from "../models/Session.js";
import { requireAuth, wrap } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

router.get("/", wrap(async (req, res) => {
  res.json(await Session.find({ user: req.userId }).sort({ createdAt: -1 }));
}));

router.post("/", wrap(async (req, res) => {
  const { role, company = "General", experience, focus = "mixed", results } = req.body;
  if (!Array.isArray(results) || !results.length) return res.status(400).json({ message: "Nothing to save" });
  const sanitized = results.map((r) => ({
    q: String(r.q || ""),
    type: String(r.type || "Technical"),
    hint: String(r.hint || ""),
    a: String(r.a || ""),
    code: String(r.code || "").slice(0, 8000),
    codeLang: String(r.codeLang || "").slice(0, 30),
    score: Math.max(0, Math.min(10, Number(r.score) || 0)),
    strengths: String(r.strengths || ""),
    improve: String(r.improve || ""),
    ideal: String(r.ideal || ""),
    topics: String(r.topics || ""),
    secs: Math.max(0, Number(r.secs) || 0),
    wpm: Math.max(0, Number(r.wpm) || 0),
    fillerCount: Math.max(0, Number(r.fillerCount) || 0),
    fluencyScore: Math.max(0, Math.min(10, Number(r.fluencyScore) || 0)),
    fluencyFeedback: String(r.fluencyFeedback || ""),
  }));
  const avg = sanitized.reduce((s, r) => s + r.score, 0) / sanitized.length;
  const fluencyItems = sanitized.filter((r) => r.fluencyScore > 0);
  const avgFluency = fluencyItems.length
    ? fluencyItems.reduce((s, r) => s + r.fluencyScore, 0) / fluencyItems.length
    : 0;
  const session = await Session.create({
    user: req.userId,
    role: String(role || "Interview").trim(),
    company: String(company || "General").trim() || "General",
    experience: String(experience || "").trim(),
    focus: String(focus || "mixed").trim(),
    avg: +avg.toFixed(1),
    avgFluency: +avgFluency.toFixed(1),
    results: sanitized,
  });
  res.status(201).json(session);
}));

router.delete("/:id", wrap(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ message: "Invalid session ID" });
  }
  await Session.deleteOne({ _id: req.params.id, user: req.userId });
  res.json({ ok: true });
}));

export default router;
