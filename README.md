# PrepRoom AI – Mock Interview, Fluency Coach & Study Notes (MERN)

Practise real camera mock interviews tailored to your **resume and target company**, measure **speaking fluency (WPM & filler words)**, ask **AI follow-up cross-questions**, generate **role/project study notes**, and clear doubts anytime with the **AI Doubt Solver**.

**Stack:** MongoDB, Express, React (Vite), Node.js, Google Gemini API.

## Features
- **Auth, Saved Resume Profile & Themeable Studio UI:** JWT signup/login with saved resume/role profile (`PUT /api/auth/profile`) and **Midnight**, **Daylight**, and **Studio** live themes.
- **Resume ATS Match & Company Setup:** Upload PDF/TXT/MD resumes (auto-saved to your profile), run a pre-interview **Resume Match Scan**, select target companies (`Google`, `Amazon`, `Microsoft`, `Flipkart`, `TCS`, `Infosys`, `Razorpay`), and choose **Timed Mode** (`60s` / `90s` / `120s`) + voice accent (`en-IN` / `en-US` / `en-GB`).
- **Live Camera Studio, Code Pad & Hands-Free Call Mode:** Records webcam video+audio with downloadable replay, live lighting/framing/mic coach, **Code / Whiteboard Pad** (JS/Python/Java/C++/SQL), **Hands-Free Call** auto-listen & pause-submit mode, **WPM pace gauge**, highlighted filler words (`um`, `like`, `basically`), **Retry This Question** with Model Answer Hint, and **Ask AI Follow-up** cross-questioning.
- **Smart Dashboard & PDF Scorecard:** Daily Practice Streak, Content & Fluency KPIs, SVG Performance & Fluency Trend chart, **Focus Areas to Revise** radar, searchable session history, and 1-click **Download Scorecard (PDF)**.
- **AI Study Notes & Doubt Solver Chatbot:** Generate Role Prep, Project Deep-Dive, and Company Cheat Sheets in Markdown, plus a floating 24/7 AI Mentor chat drawer.

## Quick Start (One Command)
1. Copy `server/.env.example` to `server/.env` and configure `MONGO_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, and `GEMINI_MODEL=gemini-3.1-flash-lite` (works out of the box in Local AI mode even without a Gemini key).
2. Install dependencies:
   ```bash
   cd server && npm install
   cd ../client && npm install
   ```
3. Run **both** backend and frontend from the root `preproom/` folder:
   ```bash
   npm run dev
   ```
   Open **http://localhost:5173** in Chrome or Edge.

## Run Tests
```bash
npm test
```

## Deploy Live on Render (Single Live URL from GitHub)
This repository includes a [`render.yaml`](render.yaml) Blueprint and serves both the React frontend (`client/dist`) and Express API from one Web Service so you get a single `https://` live link (camera & mic work automatically on HTTPS).

1. Push this repo to GitHub (`.env` is gitignored so your local keys are never uploaded).
2. In **Render** → **New +** → **Blueprint** (or **Web Service**) → connect your GitHub repo:
   - **Build Command:** `npm run render-build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
3. Add Environment Variables in Render:
   - `MONGO_URI` — your MongoDB Atlas connection string
   - `JWT_SECRET` — any long random string (auto-generated if using `render.yaml`)
   - `GEMINI_API_KEY` — your Google AI Studio Gemini key *(optional; works in Local AI fallback mode if omitted)*
   - `GEMINI_MODEL` — `gemini-3.1-flash-lite`

## API
| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | DB & active AI mode status |
| POST | `/api/auth/signup`, `/login` | Create account, log in |
| GET | `/api/auth/me` | Current user |
| POST | `/api/ai/resume` | Extract text from PDF/TXT/MD resume |
| POST | `/api/ai/resume-scan` | ATS match score, matched/missing skills & tips |
| POST | `/api/ai/questions` | Generate company & resume-aligned questions |
| POST | `/api/ai/evaluate` | Score answer content, fluency (WPM/fillers) & ideal answer |
| POST | `/api/ai/followup` | Generate live interviewer follow-up question |
| POST | `/api/ai/notes` | Generate role, project, or company study notes |
| POST | `/api/ai/chat` | AI Doubt Solver chat mentor |
| GET/POST/DELETE | `/api/sessions` | Saved interview sessions |
| GET/POST/DELETE | `/api/notes` | Prep & AI study notes |
