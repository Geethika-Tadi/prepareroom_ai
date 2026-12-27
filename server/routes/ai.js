import { Router } from "express";
import multer from "multer";
import pdf from "pdf-parse/lib/pdf-parse.js";
import { requireAuth, wrap } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    const ok =
      file.mimetype === "application/pdf" ||
      file.mimetype.startsWith("text/") ||
      /\.(pdf|txt|md)$/i.test(file.originalname || "");
    if (!ok) return cb(Object.assign(new Error("Upload a PDF, .txt, or .md file"), { status: 400 }));
    cb(null, true);
  },
});

export function hasGeminiKey() {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  return Boolean(key && !key.toLowerCase().startsWith("your-"));
}

async function callGemini(prompt, jsonMode, { fast = false } = {}) {
  const preferred = (process.env.GEMINI_MODEL || "gemini-3.1-flash-lite").trim();
  const candidates = [...new Set([preferred, "gemini-3.1-flash-lite", "gemini-flash-lite-latest", "gemini-3.5-flash-lite"])];

  let lastStatus = 502;
  let lastDetail = "";

  for (const model of candidates) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const generationConfig = jsonMode
      ? { responseMimeType: "application/json", temperature: fast ? 0.5 : 0.7 }
      : { temperature: 0.7 };

    if (fast) {
      generationConfig.maxOutputTokens = 700;
    }
    if (model.includes("3.1")) {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), fast ? 9000 : 18000);
    try {
      const r = await fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY.trim() },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig,
        }),
      });
      if (r.ok) {
        const data = await r.json();
        return (data.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "").trim();
      }
      lastStatus = r.status;
      lastDetail = await r.text();
      console.error(`Gemini error (${model}):`, r.status, lastDetail);
      if (![404, 429, 500, 502, 503, 504].includes(r.status)) break;
    } catch (err) {
      lastStatus = 504;
      lastDetail = err.message;
      console.error(`Gemini timeout/network (${model}):`, err.message);
    } finally {
      clearTimeout(timer);
    }
  }

  const e = new Error(
    lastStatus === 429
      ? "Gemini API rate limit reached. Wait a few seconds and try again."
      : "The AI service timed out or is temporarily busy. Please try again."
  );
  e.status = 502;
  throw e;
}

async function geminiJson(prompt, opts) {
  const text = await callGemini(prompt, true, opts);
  try {
    return JSON.parse(text.replace(/```json|```/g, "").trim());
  } catch {
    const e = new Error("The AI returned an unreadable answer. Please try again.");
    e.status = 502;
    throw e;
  }
}

async function geminiText(prompt, opts) {
  return callGemini(prompt, false, opts);
}

function extractSkills(resume) {
  const known = [
    "React", "Node.js", "Express", "MongoDB", "JavaScript", "TypeScript", "Python",
    "Java", "C++", "SQL", "PostgreSQL", "MySQL", "Redis", "Docker", "Kubernetes",
    "AWS", "REST API", "GraphQL", "Next.js", "Tailwind", "Git", "CI/CD", "HTML", "CSS",
    "Machine Learning", "Data Structures", "Algorithms", "JWT", "Spring Boot", "Microservices",
  ];
  const lower = (resume || "").toLowerCase();
  return known.filter((k) => lower.includes(k.toLowerCase()));
}

const COMPANY_PROFILES = {
  google: {
    label: "Google",
    patterns: [
      { q: "Design a URL shortener or rate limiter that handles millions of requests per minute. How would you handle collisions, caching, and scaling?", type: "Previous Pattern", hint: "Google System & Scale Thinking" },
      { q: "Tell me about a time you solved an ambiguous technical problem without clear instructions. How did you break it down?", type: "Behavioural", hint: "Google 'Googleyness' & Ambiguity" },
      { q: "How do you analyze time and space complexity when choosing between a hash map, trie, or balanced tree in a real service?", type: "Technical", hint: "Google Core CS Fundamentals" },
    ],
  },
  amazon: {
    label: "Amazon",
    patterns: [
      { q: "Tell me about a time you took ownership of a broken process or production issue outside your assigned scope. What was the measurable impact?", type: "Behavioural", hint: "Amazon Leadership Principle: Ownership" },
      { q: "Tell me about a time you had to disagree with a teammate or manager, commit to a decision, or deliver under a tight deadline.", type: "Behavioural", hint: "Amazon LP: Have Backbone; Disagree and Commit" },
      { q: "How would you design a resilient order-processing API so duplicate retries from mobile clients never create duplicate orders?", type: "Previous Pattern", hint: "Amazon Backend & Idempotency Pattern" },
    ],
  },
  microsoft: {
    label: "Microsoft",
    patterns: [
      { q: "Walk me through how you would debug a memory leak or slow API response in a multi-user web application.", type: "Previous Pattern", hint: "Microsoft Diagnostics & Engineering" },
      { q: "How do you design APIs and components for long-term maintainability and backward compatibility?", type: "Technical", hint: "Microsoft Architecture Pattern" },
      { q: "Describe a situation where you learned from a mistake or code review feedback and improved your team's workflow.", type: "Behavioural", hint: "Microsoft Growth Mindset" },
    ],
  },
  flipkart: {
    label: "Flipkart",
    patterns: [
      { q: "How would you handle flash-sale inventory updates when thousands of users try to buy the last item simultaneously?", type: "Previous Pattern", hint: "Flipkart Concurrency & E-Commerce Pattern" },
      { q: "Explain how you structure state management, caching, and pagination for a fast product catalog UI.", type: "Technical", hint: "Flipkart Frontend & Performance" },
    ],
  },
  tcs: {
    label: "TCS",
    patterns: [
      { q: "Explain the complete architecture of your main project in your resume — frontend, backend, database schema, and how requests flow end-to-end.", type: "Previous Pattern", hint: "TCS Technical + Project Round" },
      { q: "What are the core OOP principles (encapsulation, inheritance, polymorphism, abstraction) and where did you apply them in real code?", type: "Technical", hint: "TCS Core Fundamentals" },
      { q: "Why do you want to join TCS, and how do you adapt when asked to work on a new technology stack?", type: "Behavioural", hint: "TCS HR Round Pattern" },
    ],
  },
  infosys: {
    label: "Infosys",
    patterns: [
      { q: "Explain SQL vs NoSQL databases and why you chose the database in your project.", type: "Previous Pattern", hint: "Infosys Technical Interview Pattern" },
      { q: "Walk through a challenging bug you fixed recently and the exact steps you took to verify the fix.", type: "Technical", hint: "Infosys Problem Solving" },
      { q: "How do you collaborate in a team when requirements change halfway through a sprint or college project?", type: "Behavioural", hint: "Infosys HR & Adaptability" },
    ],
  },
  razorpay: {
    label: "Razorpay",
    patterns: [
      { q: "How do webhooks, retries, and signature verification work in a payment or third-party integration flow?", type: "Previous Pattern", hint: "Razorpay FinTech Pattern" },
      { q: "What security checks do you implement to protect REST APIs against CSRF, XSS, injection, and token replay?", type: "Technical", hint: "Razorpay Security Deep-Dive" },
    ],
  },
};

function findCompanyProfile(company) {
  const clean = (company || "").trim().toLowerCase();
  if (!clean) return null;
  for (const key of Object.keys(COMPANY_PROFILES)) {
    if (clean.includes(key)) return COMPANY_PROFILES[key];
  }
  return null;
}

function generateLocalQuestions({ role, company, experience, focus, count, resume, jobDescription }) {
  const skills = extractSkills(`${resume} ${jobDescription}`);
  const roleLabel = role.trim();
  const companyLabel = (company || "").trim();
  const hasResume = resume.trim().length > 20;
  const profile = findCompanyProfile(companyLabel);

  const intro = {
    q: companyLabel
      ? `Tell me about yourself, your proudest project, and why you're excited to interview for ${roleLabel} at ${companyLabel}.`
      : `Tell me about yourself and what draws you to this ${roleLabel} role (${experience}).`,
    type: "Behavioural",
    hint: "Warm-up Introduction",
  };

  const companyPool = profile
    ? profile.patterns
    : companyLabel
    ? [
        {
          q: `In a typical ${companyLabel} interview for ${roleLabel}, you're asked to justify architectural choices. Walk me through a project you built and why you chose its stack.`,
          type: "Previous Pattern",
          hint: `${companyLabel} Role Alignment`,
        },
        {
          q: `How would you scale and secure a core ${roleLabel} feature at ${companyLabel} if traffic grew 10x overnight?`,
          type: "Previous Pattern",
          hint: `${companyLabel} Scale & Reliability`,
        },
      ]
    : [];

  const techPool = [
    {
      q: `Walk me through the end-to-end architecture you would design for a production-ready ${roleLabel} application.`,
      type: "Technical",
      hint: "System & Architecture",
    },
    {
      q: `Explain how asynchronous programming, promises/async-await, and proper error boundaries work in your primary stack.`,
      type: "Technical",
      hint: "Async & Error Handling",
    },
    {
      q: `How do you design a REST API so it is secure, well-validated, and handles authentication cleanly?`,
      type: "Technical",
      hint: "API & Auth Design",
    },
    {
      q: `Describe a performance bottleneck (slow query, re-renders, or large payload) and how you would profile and fix it.`,
      type: "Technical",
      hint: "Performance Optimization",
    },
    {
      q: `How do you model database relationships and decide between indexing, embedding, or separate collections/tables?`,
      type: "Technical",
      hint: "Database Modeling",
    },
    {
      q: `How do you debug an issue that happens in production for only a subset of users?`,
      type: "Technical",
      hint: "Production Debugging",
    },
  ];

  const hrPool = [
    {
      q: `Describe a tough technical setback or bug that delayed your work. What went wrong, and how did you recover?`,
      type: "Behavioural",
      hint: "STAR Storytelling",
    },
    {
      q: `Tell me about a time you received critical feedback or disagreed with a teammate. How did you handle it?`,
      type: "Behavioural",
      hint: "Collaboration & Ownership",
    },
    {
      q: `How do you prioritize tasks when multiple deadlines compete for your attention?`,
      type: "Behavioural",
      hint: "Time Management",
    },
    {
      q: `Give an example of learning an unfamiliar technology quickly to ship a feature on time.`,
      type: "Behavioural",
      hint: "Fast Learning",
    },
  ];

  const resumePool = [];
  if (hasResume) {
    if (skills.length >= 2) {
      resumePool.push({
        q: `Your resume lists ${skills[0]} and ${skills[1]}. Walk me through a concrete feature where you combined them and one trade-off you made.`,
        type: "Resume",
        hint: `Resume Skill: ${skills[0]} + ${skills[1]}`,
      });
    } else if (skills.length === 1) {
      resumePool.push({
        q: `I see ${skills[0]} on your resume. What is the trickiest problem you solved using ${skills[0]}?`,
        type: "Resume",
        hint: `Resume Skill: ${skills[0]}`,
      });
    }
    resumePool.push({
      q: `Pick the strongest project on your resume and explain its data flow, edge cases you handled, and what you would improve today.`,
      type: "Resume",
      hint: "Resume Project Deep-Dive",
    });
    if (skills.length >= 3) {
      resumePool.push({
        q: `How did you test, monitor, or deploy the work involving ${skills[2]} mentioned on your resume?`,
        type: "Resume",
        hint: `Resume Verification: ${skills[2]}`,
      });
    }
  }

  const ordered = [intro];
  if (focus === "technical") {
    ordered.push(...resumePool.slice(0, 2), ...companyPool.filter((q) => q.type !== "Behavioural"), ...techPool, ...hrPool);
  } else if (focus === "hr") {
    ordered.push(...companyPool.filter((q) => q.type === "Behavioural"), ...hrPool, ...resumePool.slice(0, 1), ...techPool);
  } else {
    let c = 0;
    let r = 0;
    let t = 0;
    let h = 0;
    while (ordered.length < count) {
      if (r < resumePool.length && ordered.length % 3 === 1) ordered.push(resumePool[r++]);
      else if (c < companyPool.length && ordered.length % 2 === 0) ordered.push(companyPool[c++]);
      else if (t < techPool.length && (ordered.length % 2 === 1 || h >= hrPool.length)) ordered.push(techPool[t++]);
      else if (h < hrPool.length) ordered.push(hrPool[h++]);
      else if (c < companyPool.length) ordered.push(companyPool[c++]);
      else if (r < resumePool.length) ordered.push(resumePool[r++]);
      else break;
    }
  }

  return ordered.slice(0, count);
}

function analyzeFluency(answer, secs, clientFluency) {
  const words = answer.trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const durationSecs = Math.max(5, Number(secs) || Number(clientFluency?.secs) || Math.round(wordCount / 2));
  const computedWpm = clientFluency?.wpm > 0 ? Math.round(clientFluency.wpm) : Math.round((wordCount / durationSecs) * 60);

  const fillerRegex = /\b(um+|uh+|er+|ah+|like|basically|actually|literally|you know|sort of|kind of)\b/gi;
  const fillerMatches = answer.match(fillerRegex) || [];
  const fillerCount = typeof clientFluency?.fillerCount === "number" ? clientFluency.fillerCount : fillerMatches.length;

  let fluencyScore = 8;
  if (computedWpm < 75) fluencyScore -= 2;
  else if (computedWpm < 100) fluencyScore -= 1;
  else if (computedWpm > 185) fluencyScore -= 1;

  if (fillerCount >= 5) fluencyScore -= 2;
  else if (fillerCount >= 2) fluencyScore -= 1;

  if (wordCount < 18) fluencyScore -= 2;
  else if (wordCount >= 40 && fillerCount <= 1 && computedWpm >= 105 && computedWpm <= 165) fluencyScore += 1;

  fluencyScore = Math.max(2, Math.min(10, Math.round(fluencyScore)));

  const parts = [];
  if (computedWpm >= 105 && computedWpm <= 160) {
    parts.push(`Steady conversational pace (~${computedWpm} WPM).`);
  } else if (computedWpm < 105) {
    parts.push(`Slightly slow pace (~${computedWpm} WPM) — try speaking with a bit more momentum.`);
  } else {
    parts.push(`Fast delivery (~${computedWpm} WPM) — add brief 1-second pauses between key points.`);
  }
  if (fillerCount === 0) {
    parts.push("Zero filler words detected.");
  } else if (fillerCount <= 2) {
    parts.push(`Low filler usage (${fillerCount} filler word${fillerCount > 1 ? "s" : ""}).`);
  } else {
    parts.push(`Detected ${fillerCount} filler words (e.g., 'um', 'like', 'basically') — pause silently instead.`);
  }

  return {
    wpm: computedWpm,
    fillerCount,
    fluencyScore,
    fluencyFeedback: parts.join(" "),
  };
}

function evaluateLocalAnswer({ role, company, question, answer, secs, fluency }) {
  const clean = answer.trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const lower = clean.toLowerCase();

  let score = 4;
  if (wordCount >= 20) score += 1;
  if (wordCount >= 45) score += 1;
  if (wordCount >= 80) score += 1;

  const hasExample = /(for example|project|built|implemented|when i|in my|we used|at my|designed)/i.test(clean);
  const hasStructure = /(first|second|finally|because|therefore|result|impact|trade-?off|however|then)/i.test(clean);
  const hasMetrics = /\b\d+(%|ms|s|x|k| users| requests)?\b/i.test(clean);

  if (hasExample) score += 1;
  if (hasStructure) score += 1;
  if (hasMetrics) score += 1;

  const stopWords = new Set(["about", "would", "could", "their", "there", "which", "where", "explain", "describe", "tell", "your", "with", "that", "this", "from", "have", "what", "when", "does", "into"]);
  const qKeywords = question
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 4 && !stopWords.has(w));
  const matched = qKeywords.filter((k) => lower.includes(k));
  if (qKeywords.length > 0 && matched.length === 0) score -= 1;

  score = Math.max(2, Math.min(10, score));

  const strengthsParts = [];
  if (wordCount >= 35) strengthsParts.push("You gave a solid, well-developed explanation rather than a surface-level answer.");
  else strengthsParts.push("You answered directly and stayed focused.");
  if (hasExample) strengthsParts.push("Grounding your point with a real project or concrete example adds strong credibility.");
  if (hasStructure) strengthsParts.push("Your reasoning flowed logically from cause to outcome.");

  const improveParts = [];
  if (wordCount < 35) improveParts.push("Expand your answer to 4–6 sentences covering the why, how, and measurable result.");
  if (!hasExample) improveParts.push("Include one concrete project example or production scenario to prove hands-on experience.");
  if (!hasMetrics) improveParts.push("Add specific numbers or impact (e.g., latency reduced by 40%, handles 1k users, zero downtime).");
  if (!improveParts.length) improveParts.push("Lead with your crisp 1-sentence conclusion first, then walk into the supporting details.");

  const isBehavioural = /(tell me about|time you|disagreed|prioritize|challenge|yourself|ownership|mistake)/i.test(question);
  const target = company ? `${role} at ${company}` : role;
  const ideal = isBehavioural
    ? `Start with brief context (Situation) and your exact ownership (Task). Explain the concrete steps you took (Action), including why you picked that approach over alternatives. Finish with a measurable impact (Result) and what you learned that translates directly to a ${target} role. Keeping it crisp at 60–90 seconds makes your story memorable.`
    : `Open with a direct one-sentence answer or definition. Next, walk through the core architecture or mechanism step by step. Highlight one practical trade-off, edge case, or security/scaling consideration expected for a ${target} role. Close with a quick real example from your own project work.`;

  const topicGuesses = matched.length
    ? matched.slice(0, 3).map((w) => w[0].toUpperCase() + w.slice(1)).join(", ")
    : isBehavioural
    ? "STAR method, Impact metrics, Ownership storytelling"
    : "Core fundamentals, System trade-offs, Edge cases";

  return {
    score,
    strengths: strengthsParts.slice(0, 2).join(" "),
    improve: improveParts.slice(0, 2).join(" "),
    ideal,
    topics: topicGuesses,
    ...analyzeFluency(answer, secs, fluency),
  };
}

function generateLocalNotes({ topic, role, company, noteType, details }) {
  const cleanTopic = topic.trim();
  const roleCtx = role?.trim() || "Software Developer";
  const compCtx = company?.trim() ? ` for ${company.trim()}` : "";

  if (noteType === "project") {
    return `# Project Revision Sheet: ${cleanTopic}
Target Role: ${roleCtx}${compCtx}

## 1. 60-Second Elevator Pitch (Say this first)
- Problem: State clearly what pain point "${cleanTopic}" solves and who uses it.
- Stack & Role: Explain your exact end-to-end ownership (${details ? details.slice(0, 180) : "frontend UI, backend REST APIs, database modeling, and deployment"}).
- Impact: Highlight performance, security, or usability wins you measured.

## 2. Technical Deep-Dive Talking Points
- Architecture Flow: Client request -> validation/auth middleware -> business logic -> database query -> structured JSON response.
- Security & Reliability: Input validation, password hashing / token verification, rate limiting, and graceful error handling.
- Trade-offs Made: Be ready to explain *why* you chose your database schema, state management, or API design over alternatives.

## 3. Likely Interviewer Follow-up Questions
1. "What was the hardest bug you hit in ${cleanTopic}, and how did you debug it?"
2. "If traffic increased 10x tomorrow, which part of ${cleanTopic} would bottleneck first and how would you scale it?"
3. "What would you rebuild differently if you started ${cleanTopic} today?"

## 4. Quick Checklist Before Interview
- [ ] Practice explaining the architecture diagram aloud in under 90 seconds.
- [ ] Know every dependency in package.json and why it is there.
- [ ] Prepare 1 measurable metric or before/after improvement.`;
  }

  if (noteType === "company") {
    return `# Company Prep Cheat Sheet: ${cleanTopic}
Role Focus: ${roleCtx}

## 1. What ${cleanTopic} Typically Evaluates
- Problem Clarity: Asking clarifying questions before jumping straight into code or architecture.
- Role Fundamentals: Writing clean, edge-case-safe code and explaining time/space or API trade-offs.
- Ownership & Culture Fit: Clear STAR-format stories showing initiative, collaboration, and learning from setbacks.

## 2. High-Probability Interview Patterns
- Round 1 (Screening / Resume): 60-sec intro + deep dive into 1–2 flagship projects on your resume.
- Round 2 (Technical Core): Practical debugging, API/DB design, data structures, and async edge cases for ${roleCtx}.
- Round 3 (Hiring Manager / HR): Motivation for ${cleanTopic}, conflict resolution, and deadline prioritization.

## 3. Smart Questions You Should Ask the Interviewer
- "What does success look like in the first 90 days for a ${roleCtx} on this team?"
- "What is the biggest technical challenge the team is tackling this quarter?"

## 4. Final 10-Minute Warm-up
- Speak slowly, pause instead of using filler words, and always end project answers with the result/impact.`;
  }

  return `# Role Study Notes: ${cleanTopic}${compCtx}
${details ? `Focus Context: ${details.slice(0, 200)}\n` : ""}
## 1. Core Pillars to Master for ${cleanTopic}
- Fundamentals: Data structures, async execution, memory/network behavior, and clean modular code.
- Backend & Data: RESTful design, HTTP status codes, authentication (JWT/sessions), schema design, and indexing.
- Frontend & UX: Component state lifecycle, rendering optimization, accessible forms, and error/loading states.

## 2. High-Frequency Interview Questions & Frameworks
- "Walk me through how an authenticated request travels from browser to database and back."
  -> Cover HTTPS/CORS, Authorization header, middleware token verification, DB query, and error handling.
- "How do you make an application faster and more reliable?"
  -> Cover pagination, caching, indexing, debouncing, payload sizing, and monitoring logs.

## 3. Rapid Revision Checklist
- [ ] Prepare 2 crisp STAR stories (1 technical win, 1 conflict/mistake & recovery).
- [ ] Be ready to whiteboard or walk through your top resume project end-to-end.
- [ ] Keep answers structured: Conclusion first -> How it works -> Trade-off -> Example.`;
}

function generateLocalChatReply(message, context) {
  const m = message.toLowerCase();
  const role = context?.role || "your target role";
  const company = context?.company ? ` at ${context.company}` : "";

  if (/(intro|introduce|about yourself|tell me about yourself)/i.test(m)) {
    return `Here is a crisp 4-part formula for **"Tell me about yourself"** (aim for 60 seconds):\n\n1. **Present:** Who you are and your core stack (e.g., *"I'm a ${role} specializing in React, Node.js, and MongoDB."*)\n2. **Proof (Project):** Mention 1 standout project and its impact (*"Recently I built an app with JWT auth and optimized queries to cut response time."*)\n3. **Strength:** One engineering habit you pride yourself on (clean APIs, debugging, fast learning).\n4. **Future:** Why ${role}${company} excites you right now.\n\nWant me to polish your draft if you paste it here?`;
  }
  if (/(fluency|stutter|nervous|confidence|filler|speak|fast|um|uh)/i.test(m)) {
    return `To boost your **camera fluency & confidence**:\n\n- **Target 115–145 WPM:** Slightly slower than excited conversation sounds calm and senior.\n- **Replace fillers with 1-second silence:** Instead of *"um"* or *"basically"*, pause and breathe — it actually makes you sound thoughtful.\n- **Look at the camera lens** when delivering your opening sentence and final takeaway.\n- **Use the PrepRoom Live Cam:** Record 60-second answers and watch your playback right after to spot pacing habits.`;
  }
  if (/(project|resume|explain)/i.test(m)) {
    return `Explain any **resume project** using the **P-A-C-I** pattern:\n\n- **P — Problem:** What real problem did it solve?\n- **A — Architecture:** Frontend -> Backend -> Database -> Auth/AI in 2 sentences.\n- **C — Challenge:** The hardest bug or performance bottleneck you fixed.\n- **I — Impact:** Users, speed improvement, or lessons learned.\n\nTip: You can also open **Prep Notes -> Generate AI Study Notes -> Project** to create a full Q&A cheat sheet for any project!`;
  }
  if (/(jwt|auth|token|session|cookie)/i.test(m)) {
    return `**JWT vs Session Auth (Interview-Ready Summary):**\n\n- **Session-based:** Server stores session ID in memory/Redis and sends an HttpOnly cookie. Easy to revoke immediately, requires server/shared store lookup.\n- **JWT (Stateless):** Server signs a token (header.payload.signature) with a secret. Any server can verify it without a DB hit, great for distributed APIs, though revocation requires short expiry + refresh tokens or a blocklist.\n- **Security must-mentions:** Always hash passwords with \`bcrypt\`, verify signatures server-side, and use HTTPS + HttpOnly cookies or careful token storage.`;
  }
  if (/(star|behaviour|behavioral|hr|weakness|strength)/i.test(m)) {
    return `For any **HR / Behavioural** question, stick to **STAR**:\n\n- **S (Situation):** 1 sentence of context.\n- **T (Task):** What *you* were responsible for.\n- **A (Action):** 2–3 sentences on what *you* specifically did (use "I", not just "we").\n- **R (Result):** Quantify the outcome or state what changed afterward.\n\nKeep each story around 60–90 seconds.`;
  }
  return `Great question! Here is how to approach **"${message.trim()}"** for ${role}${company}:\n\n1. **Start with a clear 1-sentence direct answer** before diving into details.\n2. **Connect it to real code or a project** you have built — interviewers trust concrete examples far more than textbook definitions.\n3. **Mention one trade-off or edge case** (e.g., performance, security, or error handling).\n\nIf you'd like, ask me to:\n- Write a **sample 60-second answer** for this exact question,\n- Quiz you with **previous company interview questions**, or\n- Break down a **project or concept** step by step!`;
}

router.post("/resume", upload.single("file"), wrap(async (req, res) => {
  if (!req.file) return res.status(400).json({ message: "Choose a PDF or text file" });
  const isPdf = req.file.mimetype === "application/pdf" || /\.pdf$/i.test(req.file.originalname);
  let text = "";
  try {
    text = isPdf ? (await pdf(req.file.buffer)).text : req.file.buffer.toString("utf8");
  } catch {
    return res.status(400).json({ message: "Could not read that file. Try a text-based PDF or .txt file." });
  }
  const cleaned = text.replace(/\s+\n/g, "\n").trim().slice(0, 12000);
  if (!cleaned) return res.status(400).json({ message: "No readable text found in that file." });
  res.json({ text: cleaned });
}));

router.post("/questions", wrap(async (req, res) => {
  const { role, company = "", experience = "Fresher", focus = "mixed", count = 6, resume = "", jobDescription = "" } = req.body;
  if (!role?.trim()) return res.status(400).json({ message: "Enter a job role" });
  const n = Math.min(Math.max(parseInt(count) || 6, 3), 12);

  if (!hasGeminiKey()) {
    const questions = generateLocalQuestions({ role, company, experience, focus, count: n, resume, jobDescription });
    return res.json({ questions, mode: "local" });
  }

  const out = await geminiJson(`You are an expert technical & HR interviewer conducting a realistic mock interview.
Target Company: ${company || "Top Tech / Product Company"}
Job Role: ${role}
Experience Level: ${experience}
Focus: ${focus} (mixed = technical + company previous patterns + HR + resume deep dive)
Job Description: ${jobDescription.slice(0, 2000) || "(none provided)"}
Candidate Resume:
${resume.slice(0, 6000) || "(none provided)"}

Write ${n} realistic interview questions in natural interview order, starting with an approachable intro.
- Include previous interview style questions typical for ${company || role}.
- If resume is provided, ask specific questions on its projects, architecture, and skills.
Reply ONLY with JSON: {"questions":[{"q":"...","type":"Technical|Behavioural|Resume|Previous Pattern","hint":"2-4 word topic tag"}]}`);
  const questions = (out.questions || []).slice(0, n);
  if (!questions.length) return res.status(502).json({ message: "No questions were generated. Try again." });
  res.json({ questions, mode: "gemini" });
}));

router.post("/evaluate", wrap(async (req, res) => {
  const { role, company = "", experience, question, answer = "", code = "", codeLang = "javascript", secs = 0, fluency = null } = req.body;
  const hasAnswer = typeof answer === "string" && answer.trim().length >= 5;
  const hasCode = typeof code === "string" && code.trim().length >= 10;
  if (!question || (!hasAnswer && !hasCode))
    return res.status(400).json({ message: "Write, speak, or code a fuller answer first" });

  const combinedForEval = hasAnswer ? answer : `Code solution (${codeLang}):\n${code}`;
  const delivery = analyzeFluency(combinedForEval, secs, fluency);

  if (!hasGeminiKey()) {
    const evaluation = evaluateLocalAnswer({ role: role || "Developer", company, experience, question, answer: combinedForEval, secs, fluency });
    if (hasCode) {
      evaluation.score = Math.min(10, evaluation.score + 1);
      evaluation.strengths = `${evaluation.strengths} Including ${codeLang} code made your technical explanation concrete.`;
    }
    return res.json({ ...evaluation, ...delivery, mode: "local" });
  }

  const codeBlock = hasCode ? `\nCandidate Code (${codeLang}):\n${code.slice(0, 4000)}` : "";
  const out = await geminiJson(`Evaluate this mock interview answer for ${role}${company ? ` at ${company}` : ""} (${experience}).
Question: ${question}
Answer transcript: ${(answer || "(no verbal transcript)").slice(0, 4000)}${codeBlock}
Delivery metrics: ${delivery.wpm} WPM, ${delivery.fillerCount} filler words, ${secs}s duration.
${hasCode ? "Also check the code for correctness, edge cases, and time/space complexity." : ""}
Reply ONLY with JSON: {"score": integer 0-10, "strengths": "1-2 sentences", "improve": "1-2 concrete suggestions", "ideal": "a model answer in 3-4 sentences", "topics": "2-3 topics to revise, comma separated"}`, { fast: true });
  res.json({
    score: Math.max(0, Math.min(10, Math.round(Number(out.score) || 0))),
    strengths: String(out.strengths || ""),
    improve: String(out.improve || ""),
    ideal: String(out.ideal || ""),
    topics: String(out.topics || ""),
    ...delivery,
    mode: "gemini",
  });
}));

router.post("/notes", wrap(async (req, res) => {
  const { topic, role = "", company = "", noteType = "role", details = "" } = req.body;
  if (!topic?.trim()) return res.status(400).json({ message: "Enter a role, project, or company topic first" });

  if (!hasGeminiKey()) {
    const text = generateLocalNotes({ topic, role, company, noteType, details });
    return res.json({ title: topic.trim(), text, mode: "local" });
  }

  const text = await geminiText(`Create crisp, high-impact interview preparation study notes in Markdown.
Type: ${noteType} (role / project / company)
Topic: ${topic}
Target Role: ${role || "General"}
Target Company: ${company || "Any"}
Extra context: ${details.slice(0, 2000) || "(none)"}

Include:
1. Quick Overview / 60-second talking summary
2. Key Technical Concepts or Architecture Points
3. 3 Expected Interview Questions with brief winning answer outlines
4. Quick Revision Checklist`);
  res.json({ title: topic.trim(), text, mode: "gemini" });
}));

router.post("/chat", wrap(async (req, res) => {
  const { message, history = [], context = {} } = req.body;
  if (!message?.trim()) return res.status(400).json({ message: "Type a question first" });

  if (!hasGeminiKey()) {
    return res.json({ reply: generateLocalChatReply(message, context), mode: "local" });
  }

  const histText = (Array.isArray(history) ? history : [])
    .slice(-6)
    .map((m) => `${m.role === "user" ? "Candidate" : "Mentor"}: ${String(m.text || "").slice(0, 500)}`)
    .join("\n");

  const reply = await geminiText(`You are PrepRoom AI Mentor, a warm, concise interview coach helping a candidate prepare.
Candidate context: Role=${context.role || "Not specified"}, Company=${context.company || "Not specified"}.
Recent conversation:
${histText || "(new chat)"}

Candidate question: ${message.slice(0, 1500)}
Answer clearly in practical, interview-ready bullets or short paragraphs.`, { fast: true });
  res.json({ reply, mode: "gemini" });
}));

function analyzeResumeLocally({ role, company, resume, jobDescription }) {
  const roleKey = (role || "").toLowerCase();
  const jdSkills = extractSkills(jobDescription || "");
  const defaultStack = roleKey.includes("frontend")
    ? ["React", "JavaScript", "TypeScript", "HTML", "CSS", "REST API", "Git"]
    : roleKey.includes("backend")
    ? ["Node.js", "Express", "MongoDB", "SQL", "REST API", "JWT", "Redis", "Docker"]
    : ["React", "Node.js", "Express", "MongoDB", "JavaScript", "REST API", "JWT", "Git"];

  const targetSkills = [...new Set([...jdSkills, ...defaultStack])];
  const matchedSkills = extractSkills(resume);
  const missingSkills = targetSkills.filter((s) => !matchedSkills.some((m) => m.toLowerCase() === s.toLowerCase())).slice(0, 6);

  const overlapRatio = targetSkills.length
    ? matchedSkills.filter((m) => targetSkills.some((t) => t.toLowerCase() === m.toLowerCase())).length / targetSkills.length
    : 0.4;
  const hasMetrics = /\b\d+(%|ms|x|k| users| requests)\b/i.test(resume);
  const matchScore = Math.max(35, Math.min(96, Math.round(45 + overlapRatio * 40 + (hasMetrics ? 10 : 0))));

  const tips = [];
  if (!hasMetrics) tips.push("Add measurable impact numbers to project bullets (e.g., 'Reduced API response time by 40%').");
  if (missingSkills.length) tips.push(`Highlight experience or build a quick demo using ${missingSkills.slice(0, 3).join(", ")}.`);
  tips.push(`Tailor your top 2 project bullets directly to ${company || role || "your target role"} responsibilities.`);

  return {
    matchScore,
    matchedSkills: matchedSkills.slice(0, 10),
    missingSkills,
    tips: tips.slice(0, 3),
    summary: `Your resume shows ${matchedSkills.length} relevant technical skills${company ? ` for ${company}` : ""}.`,
  };
}

router.post("/resume-scan", wrap(async (req, res) => {
  const { role = "", company = "", experience = "Fresher", resume = "", jobDescription = "" } = req.body;
  if (resume.trim().length < 20) {
    return res.status(400).json({ message: "Upload or paste your resume first (at least a few lines)" });
  }
  const effectiveRole = role.trim() || (company.trim() ? `${company.trim()} Candidate` : "Software Developer");

  if (!hasGeminiKey()) {
    return res.json({
      ...analyzeResumeLocally({ role: effectiveRole, company, resume, jobDescription }),
      targetRole: effectiveRole,
      targetCompany: company.trim() || "General",
      mode: "local",
    });
  }

  const out = await geminiJson(`Analyze this candidate resume as an ATS & technical recruiter for ${effectiveRole}${company ? ` at ${company}` : ""} (${experience}).
Job Description: ${jobDescription.slice(0, 1500) || "(none provided)"}
Resume: ${resume.slice(0, 5000)}

Reply ONLY with JSON: {"matchScore": integer 0-100, "matchedSkills": ["skill1","skill2"], "missingSkills": ["skill1","skill2"], "tips": ["concrete resume improvement 1","tip 2","tip 3"], "summary": "1-2 sentence ATS assessment for ${company || effectiveRole}"}`, { fast: true });

  res.json({
    matchScore: Math.max(0, Math.min(100, Math.round(Number(out.matchScore) || 60))),
    matchedSkills: Array.isArray(out.matchedSkills) ? out.matchedSkills.slice(0, 12).map(String) : [],
    missingSkills: Array.isArray(out.missingSkills) ? out.missingSkills.slice(0, 8).map(String) : [],
    tips: Array.isArray(out.tips) ? out.tips.slice(0, 4).map(String) : [],
    summary: String(out.summary || ""),
    targetRole: effectiveRole,
    targetCompany: company.trim() || "General",
    mode: "gemini",
  });
}));

router.post("/followup", wrap(async (req, res) => {
  const { role = "Developer", company = "", experience = "Fresher", question = "", answer = "", code = "", codeLang = "javascript" } = req.body;
  if (!question.trim() || (answer.trim().length < 8 && code.trim().length < 10)) {
    return res.status(400).json({ message: "Answer the current question first before requesting a follow-up" });
  }

  if (!hasGeminiKey()) {
    const skills = extractSkills(`${answer} ${code}`);
    const focusSkill = skills[0] || "that approach";
    return res.json({
      question: {
        q: `Follow-up on your answer: You mentioned ${focusSkill}. What edge cases, failure modes, or scalability bottlenecks could happen there, and how would you handle them?`,
        type: "Follow-up",
        hint: "AI Cross-Question",
      },
      mode: "local",
    });
  }

  const codePart = code.trim() ? `\nCandidate Code (${codeLang}):\n${code.slice(0, 2000)}` : "";
  const out = await geminiJson(`You are a sharp technical interviewer${company ? ` at ${company}` : ""} interviewing a ${experience} candidate for ${role}.
Previous Question: ${question}
Candidate's Answer: ${answer.slice(0, 2500)}${codePart}

Ask ONE realistic, probing follow-up cross-question based directly on what the candidate just said or coded (digging into complexity, architecture choice, edge case, or trade-off).
Reply ONLY with JSON: {"q":"...","hint":"2-3 word topic tag"}`, { fast: true });

  if (!out.q) return res.status(502).json({ message: "Could not generate a follow-up question. Try again." });
  res.json({
    question: {
      q: String(out.q),
      type: "Follow-up",
      hint: String(out.hint || "Cross-Question"),
    },
    mode: "gemini",
  });
}));

export default router;
