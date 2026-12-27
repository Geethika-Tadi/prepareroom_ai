import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { app } from "../server.js";

let server;
let baseUrl;
let prevGeminiKey;

test.before(async () => {
  prevGeminiKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "your-gemini-api-key"; // Force fast deterministic local mode for unit/integration tests
  process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-key-for-ci";

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}/api`;
      resolve();
    });
  });
});

test.after(async () => {
  process.env.GEMINI_API_KEY = prevGeminiKey;
  if (server) await new Promise((resolve) => server.close(resolve));
});

test("GET /api/health returns service metadata", async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.aiMode, "local");
});

test("Protected routes reject requests without Bearer token", async () => {
  const res = await fetch(`${baseUrl}/sessions`);
  assert.equal(res.status, 401);
});

test("Invalid ObjectId returns 400 cleanly", async () => {
  const token = jwt.sign({ id: new mongoose.Types.ObjectId().toString() }, process.env.JWT_SECRET);
  const res = await fetch(`${baseUrl}/sessions/invalid-id`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 400);
});

test("AI endpoints: questions, resume-scan, evaluate, followup, notes, chat work end-to-end", async () => {
  const token = jwt.sign({ id: new mongoose.Types.ObjectId().toString() }, process.env.JWT_SECRET);
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  const scanRes = await fetch(`${baseUrl}/ai/resume-scan`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      role: "MERN Stack Developer",
      company: "Amazon",
      resume: "Built a React, Node.js, Express, and MongoDB application that cut latency by 40%.",
    }),
  });
  assert.equal(scanRes.status, 200);
  const scan = await scanRes.json();
  assert.ok(scan.matchScore >= 35 && scan.matchScore <= 100);
  assert.ok(Array.isArray(scan.matchedSkills) && scan.matchedSkills.includes("React"));

  const qRes = await fetch(`${baseUrl}/ai/questions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      role: "MERN Stack Developer",
      company: "Amazon",
      count: 4,
      resume: "Built REST APIs with Express, MongoDB, and React.",
    }),
  });
  assert.equal(qRes.status, 200);
  const qData = await qRes.json();
  assert.equal(qData.questions.length, 4);

  const evalRes = await fetch(`${baseUrl}/ai/evaluate`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      role: "MERN Stack Developer",
      company: "Amazon",
      experience: "Fresher",
      question: qData.questions[0].q,
      answer: "Um, I basically built a React and Node.js e-commerce project that handled 500 users and improved load speed by 30%.",
      secs: 18,
    }),
  });
  assert.equal(evalRes.status, 200);
  const ev = await evalRes.json();
  assert.ok(ev.score >= 0 && ev.score <= 10);
  assert.ok(ev.fluencyScore >= 0 && ev.fluencyScore <= 10);
  assert.equal(ev.fillerCount, 2);

  const codeEvalRes = await fetch(`${baseUrl}/ai/evaluate`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      role: "MERN Stack Developer",
      experience: "Fresher",
      question: "Write a rate limiter middleware.",
      answer: "",
      codeLang: "javascript",
      code: "function rateLimit(max) { const hits = new Map(); return (req, res, next) => next(); }",
      secs: 20,
    }),
  });
  assert.equal(codeEvalRes.status, 200);
  const codeEv = await codeEvalRes.json();
  assert.ok(codeEv.score >= 0 && codeEv.score <= 10);

  const followRes = await fetch(`${baseUrl}/ai/followup`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      role: "MERN Stack Developer",
      question: qData.questions[0].q,
      answer: "I used React and Redis caching to speed up API queries.",
    }),
  });
  assert.equal(followRes.status, 200);
  const follow = await followRes.json();
  assert.equal(follow.question.type, "Follow-up");
  assert.ok(follow.question.q.length > 10);

  const notesRes = await fetch(`${baseUrl}/ai/notes`, {
    method: "POST",
    headers,
    body: JSON.stringify({ topic: "E-Commerce App", noteType: "project", role: "MERN Stack Developer" }),
  });
  assert.equal(notesRes.status, 200);
  const note = await notesRes.json();
  assert.ok(note.text.includes("E-Commerce App"));

  const chatRes = await fetch(`${baseUrl}/ai/chat`, {
    method: "POST",
    headers,
    body: JSON.stringify({ message: "How do I explain JWT?" }),
  });
  assert.equal(chatRes.status, 200);
  const chat = await chatRes.json();
  assert.ok(chat.reply.length > 20);
});
