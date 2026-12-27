import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import rateLimit from "express-rate-limit";
import authRoutes from "./routes/auth.js";
import aiRoutes, { hasGeminiKey } from "./routes/ai.js";
import sessionRoutes from "./routes/sessions.js";
import noteRoutes from "./routes/notes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, ".env") });

export const app = express();
const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
if (process.env.RENDER_EXTERNAL_URL) {
  allowedOrigins.push(process.env.RENDER_EXTERNAL_URL.trim());
}
if (allowedOrigins.includes("http://localhost:5173") && !allowedOrigins.includes("http://127.0.0.1:5173")) {
  allowedOrigins.push("http://127.0.0.1:5173");
}

app.use(
  cors((req, cb) => {
    const origin = req.header("Origin");
    if (!origin) return cb(null, { origin: true });
    let sameHost = false;
    try {
      sameHost = new URL(origin).host === req.get("host");
    } catch {}
    if (sameHost || allowedOrigins.includes(origin)) {
      return cb(null, { origin: true });
    }
    const err = new Error("Not allowed by CORS");
    err.status = 403;
    return cb(err);
  })
);
app.use(express.json({ limit: "1mb" }));

app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, max: 50 }));
app.use("/api/ai", rateLimit({ windowMs: 60 * 1000, max: 60 }));

app.get("/api/health", (_req, res) =>
  res.json({
    ok: true,
    db: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
    aiMode: hasGeminiKey() ? "gemini" : "local",
  })
);
app.use("/api/auth", authRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/sessions", sessionRoutes);
app.use("/api/notes", noteRoutes);

app.use("/api", (_req, res) => res.status(404).json({ message: "API route not found" }));

const clientDist = path.resolve(__dirname, "../client/dist");
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

app.use((err, _req, res, _next) => {
  console.error(err);
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ message: "File is too large. Upload a PDF or text file under 5 MB." });
  }
  if (err.name === "CastError") {
    return res.status(400).json({ message: "Invalid ID format" });
  }
  if (err.name === "ValidationError") {
    return res.status(400).json({ message: err.message });
  }
  if (err.code === 11000) {
    return res.status(409).json({ message: "An account with this email already exists" });
  }
  res.status(err.status || 500).json({ message: err.message || "Server error" });
});

const PORT = process.env.PORT || 5000;
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  mongoose
    .connect(process.env.MONGO_URI)
    .then(() => {
      app.listen(PORT, () => {
        console.log(`MongoDB connected (${mongoose.connection.name})`);
        console.log(`API running on http://localhost:${PORT} (AI mode: ${hasGeminiKey() ? "gemini" : "local"})`);
      });
    })
    .catch((e) => {
      console.error("MongoDB connection failed:", e.message);
      process.exit(1);
    });
}
