import { Router } from "express";
import mongoose from "mongoose";
import Note from "../models/Note.js";
import { requireAuth, wrap } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

router.get("/", wrap(async (req, res) => {
  res.json(await Note.find({ user: req.userId }).sort({ createdAt: -1 }));
}));

router.post("/", wrap(async (req, res) => {
  const text = (req.body.text || "").trim();
  const title = (req.body.title || "").trim().slice(0, 160);
  const category = (req.body.category || "General").trim().slice(0, 40) || "General";
  if (!text) return res.status(400).json({ message: "Write something first" });
  if (text.length > 12000) return res.status(400).json({ message: "Note must be 12,000 characters or fewer" });
  res.status(201).json(await Note.create({ user: req.userId, title, category, text }));
}));

router.delete("/:id", wrap(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ message: "Invalid note ID" });
  }
  await Note.deleteOne({ _id: req.params.id, user: req.userId });
  res.json({ ok: true });
}));

export default router;
