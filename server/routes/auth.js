import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { requireAuth, wrap } from "../middleware/auth.js";

const router = Router();
const sign = (id) => jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: "7d" });
const pub = (u) => ({
  id: u._id,
  name: u.name,
  email: u.email,
  savedResume: u.savedResume || "",
  savedResumeName: u.savedResumeName || "",
  targetRole: u.targetRole || "",
  targetCompany: u.targetCompany || "",
});
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

router.post("/signup", wrap(async (req, res) => {
  const { name, email, password } = req.body;
  if (!name?.trim() || !emailOk(email || "") || (password || "").length < 6)
    return res.status(400).json({ message: "Enter your name, a valid email and a password of 6+ characters" });
  if (await User.findOne({ email: email.toLowerCase() }))
    return res.status(409).json({ message: "An account with this email already exists" });
  const user = await User.create({ name, email, password: await bcrypt.hash(password, 10) });
  res.status(201).json({ token: sign(user._id), user: pub(user) });
}));

router.post("/login", wrap(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email: (email || "").toLowerCase() });
  if (!user || !(await bcrypt.compare(password || "", user.password)))
    return res.status(401).json({ message: "Email or password is incorrect" });
  res.json({ token: sign(user._id), user: pub(user) });
}));

router.get("/me", requireAuth, wrap(async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) return res.status(401).json({ message: "Account not found" });
  res.json({ user: pub(user) });
}));

router.put("/profile", requireAuth, wrap(async (req, res) => {
  const { savedResume, savedResumeName, targetRole, targetCompany } = req.body;
  const update = {};
  if (typeof savedResume === "string") update.savedResume = savedResume.trim().slice(0, 12000);
  if (typeof savedResumeName === "string") update.savedResumeName = savedResumeName.trim().slice(0, 160);
  if (typeof targetRole === "string") update.targetRole = targetRole.trim().slice(0, 120);
  if (typeof targetCompany === "string") update.targetCompany = targetCompany.trim().slice(0, 120);
  const user = await User.findByIdAndUpdate(req.userId, update, { new: true });
  if (!user) return res.status(401).json({ message: "Account not found" });
  res.json({ user: pub(user) });
}));

export default router;
