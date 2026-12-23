# Pathway — AI-Powered Career Development Platform

Version 1.5.0

BS Computer Science Final Year Project. Pathway helps students, fresh graduates and job seekers prepare a CV, analyse it with AI, discover **real** job listings, see an explainable match score, practise voice-based mock interviews, and review evaluation reports.

## Features

- Email/password registration, login, logout and account/data deletion
- SQLite-backed per-user persistence (profile, CV builder, enhanced CV, preferences, saved jobs, interview reports, activities, notifications)
- CV upload with real text extraction: PDF (`pdfjs-dist`), DOCX (`mammoth`), TXT/MD; legacy `.doc` is rejected with a clear message
- AI CV enhancement/analysis through server-side Google Gemini (key never reaches the browser)
- 5-step CV builder with templates and PDF export
- Real job discovery from public providers **Arbeitnow** and **Remotive**, with original listing/apply links and source attribution
- Deterministic, explainable job-match score with matched/missing skills and breakdown
- Saved jobs and application-stage tracking
- Realistic mock interview in a calm **voice-conversation room** (no video call, **no camera is used**): choose a round (**HR**, **Technical**, **Behavioural** or **Full**), difficulty (**Easy / Normal / Hard** — different thinking time, hints and follow-up strictness) and length (**Short** 5, **Standard** 7 or **Long** 10 questions). A named AI practice interviewer persona (for example an HR Manager or Technical Lead) greets you, explains the format, reacts to what you actually said, asks follow-ups when an answer is vague, and closes politely. Questions are grounded in the selected job's real description/skills and your own CV; HR rounds include Pakistan-specific topics such as salary expectation in **monthly PKR**, notice period and relocation within Pakistan
- **Adaptive counter-questioning:** the interviewer does not read a stored question list. With Gemini connected, every next turn is generated from your last answer, earlier answers, your CV and the selected job: it reacts to a concrete detail you mentioned, then either counter-questions a vague/unsupported claim (example, your own role, result, technical trade-off, or a contradiction) or bridges naturally to the next topic using something you said. Maximum two counter-questions per topic, then it moves on. Counter-questions are labelled **“Follow-up based on your answer”** in the room and transcript
- Answer by microphone (browser speech recognition, with server transcription when available) or by typing; the interviewer speaks with text-to-speech or a browser voice. If AI is unavailable, a clearly labelled **offline practice mode** runs locally: it cannot truly understand answers, but its follow-ups reference skills/projects/keywords detected in your last answer instead of only asking stored questions
- Evidence-based interview report: every feedback point quotes or paraphrases your actual answer and names the rubric criterion affected; skipped or under-15-word answers are marked **“Insufficient evidence”** and are not guessed at. **Practice readiness** is a transparent formula (below), never a hiring or passing probability. PDF export included
- Explicit demo mode with fictional sample data, stored only in the browser and clearly labelled

## Mock interview: real feedback, no fake scores

- **Evidence rule:** AI evaluation must quote or closely paraphrase your words for every score and feedback point. Sample answers are stronger versions of *your own* answer, labelled as a suggested structure — employers, projects and metrics are never invented.
- **Rubric:** relevance, clarity, structure (STAR), **delivery confidence (measured)** and use of examples. Delivery confidence uses only measured pace, filler-word count and completion — never emotion, accent or body language. Scale anchors: 0–39 insufficient/weak, 40–59 developing, 60–74 adequate, 75–89 strong, 90–100 excellent.
- **Practice readiness formula:** `80% × mean per-question rubric score + 20% × measured delivery component` (pace, filler rate, answer-length balance and completion). The overall score is the mean per-question score. Neither number predicts hiring or passing.
- **Measured speech analytics:** word count from the transcript; `WPM = total words ÷ (measured speaking seconds ÷ 60)`; filler words counted in the transcript; length is Too Short under 25 words / Too Long over 240; completion counts answered vs skipped. Pause time appears only if the recorder actually measured it. Recognition errors, accent and microphone quality can change the transcript, so these metrics measure the transcript, not your voice.
- **If AI feedback is unavailable:** the report is **measured analytics only** — transcript, completion, pace and filler counts, with **no score, no readiness percentage and no sample answers**. The banner now states the specific reason category — API key missing/placeholder, key invalid, quota/rate limit, model unavailable, or network problem — with the exact next step. A **Retry AI evaluation** button re-scores the exact stored answers later (fix `.env`, restart the server first). Score history only plots real AI-evaluated sessions; demo reports are labelled and excluded
- **AI status before you start:** the interview setup screen shows whether Gemini is connected, the key is missing, or AI is unavailable, so you know whether you will get adaptive AI counter-questions or offline practice. “Connected” means a non-placeholder key is present on the server; Google may still reject it or quota may be exhausted, which is then reported by category
- **Privacy:** no camera is used. Microphone audio is transcribed in the browser where supported; if server transcription is used, the short audio clip is sent to the Pathway server and on to Google Gemini for transcription. Typed answers never leave the device except as part of AI interview/evaluation requests. The interviewer is an AI practice persona, not a real human, and its voice is synthetic; accent recognition quality varies.

## Tech stack

- Frontend: React 19, TypeScript, Vite, Tailwind CSS 4
- Backend: Express (TypeScript)
- Database: SQLite through Node's built-in `node:sqlite` (Node 22.5+; developed/tested on Node 24)
- AI: Google Gemini API, server-side only
- Jobs: Arbeitnow and Remotive public APIs, fetched and cached server-side
- Tests: Node test runner with `tsx`

## Setup

Requirements: Node.js 22.5 or newer (Node 24 recommended) and npm.

```bash
npm ci
cp .env.example .env
```

Edit `.env` and add your own Gemini API key:

```text
GEMINI_API_KEY=your_key_here
PORT=3000
DATABASE_PATH=./data/pathway.sqlite
```

Never commit `.env`. Without `GEMINI_API_KEY`, the app still runs: authentication, database, CV builder, real jobs and matching work, while AI endpoints return a structured honest error (for example `AI_KEY_MISSING`) with the fix steps. After editing `.env` you must restart the server (`Ctrl+C`, then `npm run dev`) — a running server does not re-read `.env`.

## Run

Development (frontend + API on one port):

```bash
npm run dev
```

Then open `http://localhost:3000`.

Production:

```bash
npm run build
npm start
```

`npm run build` builds the frontend into `dist/` and bundles the server into `dist-server/server.js`. `npm start` serves both.

## Test and typecheck

```bash
npm run lint
npm test
```

## Demo mode

“Continue with Demo Data” loads fictional Pakistan-based sample content (Ayesha Khan, Lahore) so screens can be explored without an account. Demo data is labelled in the UI, stored only in browser `localStorage`, and is never mixed into a real account. Job results in demo mode still come from the real providers; no sample jobs are generated.

## Job data sources and limitations

- **Arbeitnow** (`https://www.arbeitnow.com/api/job-board-api`): free public API, no key. Coverage is strongest for Europe/Germany and English-speaking roles. Salary is usually not provided.
- **Remotive** (`https://remotive.com/api/remote-jobs`): free public API, no key. Remote jobs only, listings may be delayed, and Remotive requires attribution and linking back to the original Remotive URL. Pathway names Remotive as the source and links to the original listing.
- Results are cached server-side for 30 minutes to respect provider guidance.
- Coverage for Pakistan on-site roles is limited by these providers. If providers are unavailable, Pathway shows an honest error and **does not** invent or sample jobs.
- Commercial/public deployment should re-check each provider's current terms.

## Pakistan locations and PKR salary

- Job preferences use Pakistan cities (Karachi, Lahore, Islamabad, Rawalpindi, Faisalabad, Multan, Peshawar, Quetta and more), plus **Remote - Pakistan** and **Remote - Worldwide**.
- Expected salary is **monthly PKR** (for example `PKR 80,000 / month`), with a sensible fresh-graduate range in the preferences screen.
- Arbeitnow/Remotive listings often have no salary, or salary in USD/EUR. Pathway never invents a salary: missing salary shows **“Salary not disclosed”**. When a provider salary exists in USD/EUR, the card shows an **approximate monthly PKR conversion** using fixed planning rates in `src/shared/pakistan.ts` (USD 1 ≈ PKR 280, EUR 1 ≈ PKR 305) and labels it approximate with the original amount. These rates are not live exchange rates and must be updated manually.
- Current providers have limited Pakistan on-site coverage. Selecting a Pakistan city prioritises any Pakistan listings, then remote roles open to Pakistan/worldwide, and the jobs screen says honestly when few local listings are available instead of filling the list with fake local jobs.

## Match score

The score is deterministic and explainable (no AI-generated score):

| Component | Weight |
|---|---:|
| Required-skill match | 50 |
| Title-skill overlap | 15 |
| Job-title relevance | 15 |
| Location / work-mode fit | 10 |
| Employment-type fit | 10 |

Skills are normalised with synonyms (for example `React.js` → `react`, `JS` → `javascript`). Each job card shows matched skills, missing skills and the breakdown.

## AI and speech limitations

- Gemini features need a valid API key and are subject to Google quotas/limits; free access is not unlimited.
- AI CV suggestions are instructed not to invent employers, degrees, qualifications or metrics, but the user must still review output before using it.
- Interview scores are practice estimates. They do not predict hiring outcomes.
- The mock interviewer is an AI practice persona with a synthetic voice, not a real human interviewer; it is instructed never to claim otherwise or to invent company facts (salary bands, benefits, team details).
- Browser speech recognition quality depends on browser, microphone, accent and network. Server transcription (audio sent to the server/Gemini) and text input are fallbacks.
- Without a Gemini key or quota, interviews run in labelled offline practice mode and reports are measured-analytics-only until AI evaluation is retried.
- Scanned/image-only PDF CVs have no extractable text; Pathway reports this and asks the user to paste CV text manually.

## Project structure

```text
server.ts                 Express API (auth, state, jobs, Gemini endpoints)
server/db.ts              SQLite schema, password hashing, sessions, per-user state
server/jobs.ts            Arbeitnow/Remotive providers, normalisation, cache, filtering
src/App.tsx               App shell, session restore, persistence, workflow
src/components/           Screens (landing, dashboard, CV, jobs, interview, report, profile)
src/shared/jobMatching.ts Deterministic matching engine (shared + tested)
src/shared/interview.ts   Interview rounds/plans/difficulty/local practice engine (shared + tested)
src/utils/reportAnalytics.ts Measured analytics, readiness formula, analytics-only reports (tested)
src/utils/pdfExport.ts    PDF export + PDF/DOCX/TXT extraction
src/data/initialData.ts   Explicit demo data + empty new-user state
tests/pathway.test.ts     Automated tests
docs/IMPLEMENTATION_NOTES.md
```

See `docs/IMPLEMENTATION_NOTES.md` for API endpoints, database schema and implemented-vs-proposed scope.


## v6 (v1.5.0) premium redesign

- Visibly new design: deep ink-navy (#0B1026) sidebar/header/footer, warm ivory (#FAF7F2) background, vivid violet (#6D28D9) primary, amber (#F59E0B) accent. Emerald/teal palette removed from app chrome.
- New typography (Sora display + Inter body), tighter radius, warm borders, flat surfaces (decorative gradients removed).
- All v5 functionality unchanged; no new dependencies.

## v5 (v1.4.0) additions

- Navigation: Dashboard, My CV, AI CV Analyzer, Find Jobs, Salary Insights, Saved Jobs, AI Mock Interview, Interview Reports, Profile, Settings. Visible version marker **v1.4.0**.
- Forgot/reset password: hashed single-use 30-minute tokens. Email delivery is **not configured**; the UI says so honestly. For local development only, set `PASSWORD_RESET_DEV_MODE=true` in `.env` to receive the token in the response — never enable this in production.
- Profile picture upload (PNG/JPEG/WebP, max 1.5 MB, owner-only serving), education/experience/skills/certifications/career interests.
- CV builder: 6 steps, 5 templates, section reorder, multiple saved CV versions per role, AI suggestions applied only after explicit approval. Analyzer: deterministic 10-section rubric, ATS/structure/writing checks, paste-a-job-description matching.
- Jobs: Arbeitnow, Remotive, RemoteOK and We Work Remotely integrated; Adzuna/Jooble/USAJOBS activate only with optional env keys below; LinkedIn/Indeed/Glassdoor/Google Jobs/Wellfound/Rozee.pk/Mustakbil/BrightSpyre are clearly labelled external search links, not integrations.
- Salary Insights: derived only from real listings with disclosed salaries; insufficient-data state instead of invented figures; approximate currency conversion documented in `src/shared/salary.ts`.
- Settings: change password, export my data (JSON), delete account, theme. Interview Reports: history, compare two, delete, download PDF.
- Full audit: `docs/MASTER_AUDIT_AND_ROADMAP.md`.

### Optional environment variables

```text
ADZUNA_APP_ID=        # free developer key; trial/licence terms apply; no Pakistan board
ADZUNA_APP_KEY=
JOOBLE_API_KEY=       # free key by form; strict quota reported
USAJOBS_API_KEY=      # free key by form; US federal jobs only
USAJOBS_EMAIL=        # registered email sent as User-Agent
PASSWORD_RESET_DEV_MODE=false
```

Without these keys the app works with the four integrated public sources; key-required sources report `key-required` honestly.
