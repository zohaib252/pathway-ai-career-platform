# Pathway Implementation Notes

Version 1.4.0 (mock interview v4: adaptive counter-questioning + AI diagnosis).

These notes describe the implemented system so FYP documentation, diagrams and viva answers match the code. The earlier Phase 1 Word document described a proposed FastAPI/PostgreSQL architecture; it still needs revision to this actual Express/SQLite implementation.

## Architecture

```text
Browser (React + Vite)
  |  HTTPS/HTTP, httpOnly session cookie
  v
Express server (server.ts)
  |-- Auth + state APIs --------> SQLite (node:sqlite, data/pathway.sqlite)
  |-- Job matching API ----------> Arbeitnow API + Remotive API (cached 30 min)
  |-- AI APIs -------------------> Google Gemini (server-side key only)
  `-- Production static files ---> dist/ (built frontend)
```

Key decisions:

- **Express + TypeScript** keeps frontend and backend in one language and reuses the existing prototype.
- **SQLite via `node:sqlite`** avoids native npm compilation on the student's machine. It requires Node 22.5+; Node 24 is recommended. For multi-server production, PostgreSQL would be the next step.
- **Passwords** are hashed with Node `crypto.scrypt` and a per-user salt. Session tokens are random, stored only as SHA-256 hashes in the database, and sent in an httpOnly `SameSite=Lax` cookie (`Secure` in production).
- **Jobs are never AI-generated.** Gemini is used only for CV/interview language tasks.
- **Demo mode** is explicit, fictional, labelled and browser-local. Real accounts never receive demo data by default.

## API endpoints

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/api/health` | No | Service and AI-configuration status |
| POST | `/api/auth/register` | No | Create account, set session cookie |
| POST | `/api/auth/login` | No | Log in, set session cookie |
| POST | `/api/auth/logout` | Cookie | Delete session, clear cookie |
| GET | `/api/auth/me` | Yes | Current user |
| GET | `/api/state` | Yes | Load the logged-in user's saved state |
| PUT | `/api/state` | Yes | Save profile/CV/preferences/saved jobs/reports/etc. |
| DELETE | `/api/account` | Yes | Delete account and all owned data (cascade) |
| POST | `/api/jobs/match` | No* | Real Arbeitnow/Remotive listings + match scores |
| POST | `/api/cv/enhance` | No* | Gemini CV analysis/enhancement |
| POST | `/api/interview/transcribe` | No* | Gemini audio transcription (mime allowlist, size/base64 validation, honest 503) |
| POST | `/api/interview/tts` | No* | Gemini text-to-speech (server-side spoken-text cleaning incl. PKR expansion, 900-char bound, voice allowlist) |
| POST | `/api/interview/next-turn` | No* | Gemini interviewer turn/follow-up (round/plan/job/CV grounded, bounded + sanitised) |
| POST | `/api/interview/evaluate` | No* | Gemini evidence-based evaluation (quotes candidate, insufficient-evidence rule, clamped output) |

\* AI/job endpoints are rate-limited but not login-gated so demo mode can be explored. A public deployment should consider login-gating AI endpoints to protect API quota.

## Database schema

SQLite tables (all user-owned rows reference `users(id)` with `ON DELETE CASCADE`):

- `users(id, name, email UNIQUE, password_hash, created_at)`
- `sessions(token_hash PK, user_id FK, expires_at, created_at)`
- `profiles(user_id PK/FK, payload_json, updated_at)`
- `resumes(user_id PK/FK, builder_json, enhanced_json, target_job_title, cvs_created_count, updated_at)`
- `job_preferences(user_id PK/FK, payload_json, updated_at)`
- `saved_jobs(user_id FK, job_id, payload_json, updated_at, PK(user_id, job_id))`
- `interview_reports(user_id FK, report_id, payload_json, created_at, PK(user_id, report_id))`
- `activities(user_id FK, item_id, payload_json, PK(user_id, item_id))`
- `notifications(user_id FK, item_id, payload_json, PK(user_id, item_id))`
- `workflow_state(user_id PK/FK, completed_steps_json, updated_at)`

Complex UI objects are stored as JSON payloads inside typed relational tables. Ownership is enforced because every state query is scoped by the session user's ID; clients cannot request another user's rows.

## CV parsing

- PDF: `pdfjs-dist` extracts text page by page in the browser.
- DOCX: `mammoth` extracts raw text from the ZIP/XML document.
- TXT/MD: read directly.
- Legacy `.doc`: rejected with instructions to save as DOCX/PDF.
- Validation: extension, 5 MB limit, empty-file check, and basic file-signature checks (`%PDF` for PDF, ZIP `PK` for DOCX).
- Extracted text is shown in an editable textarea for review before AI analysis.
- Extraction failure shows an error and manual-paste guidance. Sample CV text is never substituted.

## Job discovery and matching

Providers:

- Arbeitnow public job-board API: no key, original Arbeitnow listing URL, source attribution, mostly Europe/English-speaking coverage, salary usually absent.
- Remotive public remote-jobs API: no key, remote only, original Remotive URL, source attribution required, listings may be delayed.

Server behaviour:

1. Fetch both providers server-side with a 12-second timeout.
2. Normalise into one `JobListing` shape with provider ID, source, posted date and original apply URL.
3. Deduplicate by provider ID and title/company/location.
4. Cache the combined feed for 30 minutes.
5. Filter/rank by target title, work mode, employment type, location and salary where provider data allows.
6. If both providers fail, return HTTP 502 with an honest error. No sample/generated jobs.

Matching weights: required skills 50, title-skill overlap 15, title relevance 15, location/work mode 10, employment type 10. Skill synonyms are normalised in `src/shared/jobMatching.ts`, which is covered by unit tests.

## Pakistan / PKR handling

- `src/shared/pakistan.ts` holds the curated Pakistan city list, location options, PKR formatting and approximate conversion rates (USD 1 ≈ PKR 280, EUR 1 ≈ PKR 305). Rates are static planning approximations, labelled "approx." in the UI, not live FX rates.
- `JobPreferences.minSalary/maxSalary` are monthly PKR. `JobListing.minMonthlyPkr` is the approximate monthly PKR minimum when a provider discloses salary, otherwise `null` with `salaryDisclosed: false` and display text "Salary not disclosed".
- Provider salary parsing handles annual/monthly/hourly USD/EUR amounts where present. No salary is ever invented.
- Location ranking prioritises Pakistan city matches, then remote roles, then other listings. Provider coverage for Pakistan on-site roles remains limited; the UI states this instead of generating local listings.


## Mock interview (v4, version 1.3.0)

Experience: a calm **voice-conversation room** — setup screen, then a spoken
conversation with a named AI practice interviewer persona. There is **no video
call and no camera is used** (`Permissions-Policy: microphone=(self), camera=()`).
The interviewer never claims to be a real human and never invents company facts.

- **Rounds:** HR (motivation, salary expectation in monthly PKR, notice period,
  relocation/commute within Pakistan), Technical (practical questions and
  debugging grounded in the job skills/description), Behavioural (STAR, own
  role and result), Full (realistic mix). Interviewer role follows the round
  (HR Manager / Technical Lead / Hiring Manager).
- **Difficulty:** Easy (more thinking time, hints, gentle follow-ups), Normal
  (balanced), Hard (less thinking time, no hints, probing follow-ups on vague
  claims, trade-offs and edge cases). See `getDifficultyConfig` in
  `src/shared/interview.ts`.
- **Lengths:** Short = 5, Standard = 7, Long = 10 planned questions (greeting
  and closing excluded); every plan ends with candidate-questions, then a
  closing turn that thanks the candidate and says the report is next.
- **Grounding:** starting from a dashboard/saved job passes the real job
  description, key skills, location and salary range into the interview;
  otherwise the target role and preferences are used. The CV summary combines
  the enhanced CV with builder summary/skills/projects. Candidate location and
  expected salary (monthly PKR, from preferences) are available to HR questions.
- **Voice:** interviewer speech via Gemini TTS (server-cleaned spoken text:
  markdown/symbols stripped, “PKR 150,000” spoken as “150,000 Pakistani
  rupees”) or browser voices. Candidate answers via browser speech recognition,
  server transcription when used (short audio clip sent to the server and
  Gemini — see privacy note in README), or typing. Silence prompts and hints
  follow difficulty.
- **Adaptive counter-questioning (v4):** with Gemini, `/api/interview/next-turn`
  receives full history (with `topic`/`isCounterQuestion`), covered topics,
  per-topic counter depth, job description/skills, CV summary, round and
  difficulty. The phase plan is goals, not a script: the model must react to a
  concrete detail in the last answer, then counter-question vague/short/
  no-example/unsupported/contradictory answers or bridge using a mentioned
  detail. Server enforces max 2 counter-questions per topic, sanitises spoken
  text, and returns `isCounterQuestion`, `topic` and `counterReason`; the UI
  badges these “Follow-up based on your answer”. Decision logic is mirrored
  and unit-tested in `src/shared/interview.ts` (`analyzeAnswerSignals`,
  `decideCounterQuestion`, `extractAnswerKeywords`).
- **Offline practice mode:** without Gemini, `buildLocalNextTurn` runs locally
  and the UI labels it offline practice. It cannot truly understand answers;
  its counter-questions reference skills/projects/keywords extracted from the
  last answer (depth-capped, repeat-avoiding). It never invents company facts;
  candidate questions it cannot answer are answered honestly (“not available
  in this practice session”).
- **AI diagnosis (v4):** `server/aiErrors.ts` classifies failures into
  `AI_KEY_MISSING` / `AI_KEY_INVALID` / `AI_QUOTA` / `AI_MODEL_UNAVAILABLE` /
  `AI_NETWORK` / `AI_UNKNOWN` with a user-friendly message and next action.
  Placeholder keys count as missing. No key or raw upstream detail reaches the
  browser or logs. `GET /api/health` returns only
  `{ok, aiConfigured, aiStatus}`. The lobby shows AI status before starting;
  report banners show the specific reason and Retry re-evaluates the same
  transcript after the user fixes `.env` and restarts the server.

### Real feedback and analytics — no fake scores

- **Evidence rule:** `/api/interview/evaluate` must quote or closely paraphrase
  the candidate's actual words (`evidence` per question) and name the rubric
  criterion affected. Strengths/weaknesses must cite transcript evidence.
  Sample answers are stronger versions of the candidate's own words, labelled
  as a suggested structure; no invented employers, projects or metrics.
- **Insufficient evidence:** skipped answers score 0 and answers under 15 words
  score at most 39, with feedback starting “Insufficient evidence”. Enforced in
  the prompt, again server-side when sanitising, and again in the client.
- **Rubric:** relevance, clarity, structure (STAR), **delivery confidence
  (measured)** — pace, filler count and completion only, never emotion/accent/
  body language — and use of examples. Anchors: 0–39 insufficient/weak,
  40–59 developing, 60–74 adequate, 75–89 strong, 90–100 excellent.
- **Transparent aggregation (client, `src/utils/reportAnalytics.ts`):**
  overall = mean per-question score; aggregate rubric = mean per-question
  rubric; **practice readiness = 80% × mean per-question score + 20% ×
  measured delivery component** (mean of measured pace, filler-rate,
  length-balance and completion sub-scores; pace excluded when unmeasured).
  The AI's own overall/readiness numbers are not trusted. Readiness is a
  practice estimate, never a hiring/passing probability.
- **Measured speech analytics:** word count from the transcript;
  `WPM = total words ÷ (measured seconds ÷ 60)`; filler count/list from the
  transcript; length Too Short <25 words, Too Long >240; completion =
  answered/total including skipped; pause time only when actually measured
  (`pauseSec`). Recognition/accent/microphone limits are stated in the report.
- **AI unavailable:** the stored report is **analytics-only** (transcript +
  measured metrics + factual observations). No score gauge, rubric scores,
  readiness percentage or sample answers are shown. Turns and evaluation
  context are stored on the report so **Retry AI evaluation** can score the
  exact same answers later; failure leaves the report unchanged. Score
  history and dashboard averages only include real AI-evaluated sessions;
  demo reports are labelled demo and excluded.
- **Validation:** next-turn/evaluate inputs are bounded (round allowlist, job
  description ≤4000 chars, skills ≤30, plan ≤12, history/turns ≤30 with
  per-field bounds, salary expectation bounded) and model output is
  sanitised/clamped before returning. Transcription validates mime type
  (allowlist), base64 shape and size, and returns an honest 503 when AI is
  not configured.

## Security measures

- Gemini key only in server environment; never in frontend code or bundle.
- scrypt password hashing, hashed session tokens, httpOnly cookie.
- Input validation and size bounds on auth, state, CV, audio, interview history and job-search inputs.
- In-memory rate limiting on auth, AI and job endpoints. Limitation: counters reset on restart and are per server instance.
- Security headers: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy: microphone=(self), camera=()` (voice interview only; no camera is used).
- API errors are sanitised for clients; detailed errors are logged server-side.
- `.env`, database files, `node_modules`, build output and logs are git-ignored and excluded from the delivery ZIP.

## Implemented vs proposed

Implemented:

- Authentication, sessions, account deletion
- SQLite per-user persistence
- CV builder, templates, PDF export
- PDF/DOCX/TXT/MD extraction with review/edit step
- Gemini CV enhancement, interview turns, transcription, TTS and evidence-based evaluation (with API key); labelled offline practice mode and analytics-only reports without it
- Mock interview rounds (HR/Technical/Behavioural/Full), difficulty and length plans, Pakistan/PKR HR questions, measured speech analytics and transparent readiness formula
- Real Arbeitnow/Remotive job discovery and explainable matching
- Saved-job tracking, reports/history, labelled demo mode
- Automated tests for matching, dedupe, file validation, password/session logic, SQLite state, provider normalisation, interview plans/difficulty/follow-ups/local turns, WPM/filler measurement, readiness aggregation and analytics-only reports

Partial / limitations:

- Job coverage depends on Arbeitnow/Remotive; Pakistan on-site coverage is limited and salary data is often missing.
- AI quality and availability depend on Gemini quota and network.
- Speech recognition depends on browser/microphone/accent; text fallback remains important. Server transcription sends the audio clip to the server/Gemini.
- The AI interviewer is a practice persona with a synthetic voice, not a human; AI feedback quality depends on transcript accuracy and Gemini quota.
- SQLite is suitable for FYP/demo and single-server use, not large multi-instance production.
- Email verification, password reset, admin panel and employer accounts are not implemented.
- The Phase 1 Word document still needs revision to match this stack and scope.


## v5 additions (v1.4.0)

See `docs/MASTER_AUDIT_AND_ROADMAP.md` for the full audit, stack-deviation justification, job-source status table and salary honesty method. New endpoints: forgot/reset/change password, account export, profile picture, jobs sources, salary insights. New tables: `password_resets`, `profile_pictures`, `app_state`. Implemented vs partial vs proposed is documented there; email delivery and Pakistan on-site coverage remain partial/provider-limited.
