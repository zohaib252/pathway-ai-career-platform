# Pathway — Master Audit and Roadmap (v5 / v1.4.0)

Date: 20 December 2026. Basis: v4 archive/codebase audited against the Master Development Prompt, then gaps implemented in phases. Streamlit AI Resume Analyzer and MARK LIV/LV were **not in the archive**, so they could not be inspected or reused; no compatibility is claimed.

## Stack decision (deviation from prompt, justified)

Prompt proposed React/Next + FastAPI + PostgreSQL/MySQL. Existing working stack kept: **React 19 + Vite + TypeScript + Tailwind 4, Express, SQLite (`node:sqlite`), server-side Gemini**. Reasons: working tested code, one language frontend/backend (viva-friendly), no native DB dependency, SQLite adequate for single-server FYP. Migration path: Express service boundaries (`server/db.ts`, `server/jobs.ts`, `server/salary.ts`, `server/aiErrors.ts`) map to FastAPI routers; SQLite tables map to PostgreSQL with JSON payloads normalised into relational tables; API contracts stay REST/JSON.

## Phase 1 audit — gap table (v4 state → v5 action)

| Area | v4 | Evidence | v5 |
|---|---|---|---|
| Auth register/login/logout/hash/session | Implemented | `server.ts`, `server/db.ts` scrypt+httpOnly | Kept |
| Forgot/reset password | Missing | no routes | Implemented: hashed single-use 30-min tokens; email not configured honestly; dev token only with `PASSWORD_RESET_DEV_MODE=true` |
| Profile picture, education/experience/skills/certifications/interests | Partial | `UserProfile` basic | Implemented upload validated ≤1.5MB owner-only serving; extended profile fields |
| Dashboard real stats | Partial | props-driven | Profile completion from actual fields, recommended real jobs or empty state, shortcuts |
| Career role/preferences | Partial | title+PK prefs | Categories/search/custom; experience, industry, countries, skills |
| CV builder | Partial | 5 steps, 3 templates | 6 steps, 5 templates, reorder, multiple versions, approval-gated AI |
| CV analyzer | Partial | AI score/suggestions | Deterministic 10-section rubric (100), ATS/structure/writing checks, JD paste matching |
| Jobs | Partial | Arbeitnow+Remotive | +RemoteOK, We Work Remotely RSS; Adzuna/Jooble/USAJOBS key-optional; external links for others; country/city/level/source/date/company/keyword filters |
| Salary Insights | Missing | — | New module, real disclosed-salary derivation only, insufficient-data honesty |
| Mock interview counter-question | Implemented | v4 | Preserved |
| Interview history compare/delete/download | Partial | report list/PDF | Dedicated history, compare two, delete, download |
| Settings/export | Missing | profile delete only | Settings: password change, JSON export, delete, theme, version |
| Design system | Partial | emerald theme | Skeleton/empty/error/animation utilities, nav per prompt, v1.4.0 marker |

## Phase 2 architecture

```text
src/components/  screens (landing, dashboard, CV, analyzer via CV, jobs, salary,
                 saved, interview, reports history, report, profile, settings)
src/shared/      jobMatching, pakistan, interview, salary, jobSources, cvAnalysis
src/utils/       pdfExport/extraction, voice, speech/report analytics, aiErrors
server.ts        Express routes: auth, state, account, picture, CV AI, jobs,
                 salary, interview transcribe/TTS/next-turn/evaluate
server/db.ts     SQLite: users, sessions, password_resets, profile_pictures,
                 profiles, resumes, job_preferences, saved_jobs,
                 interview_reports, activities, notifications,
                 workflow_state, app_state (generic future fields e.g. cvVersions)
server/jobs.ts   providers + normalisation + filters + cache
server/salary.ts salary derivation from real disclosed listings
server/aiErrors.ts structured AI error categories
```

API plan implemented: `/api/health`, `/api/auth/{register,login,logout,me,forgot-password,reset-password,change-password}`, `/api/state`, `/api/account`, `/api/account/export`, `/api/profile/picture`, `/api/cv/enhance`, `/api/jobs/match`, `/api/jobs/sources`, `/api/salary/insights`, `/api/interview/{transcribe,tts,next-turn,evaluate}`.

## Job sources — honest status

| Source | Status | Notes |
|---|---|---|
| Arbeitnow | Integrated | Public API, no key, Europe-strong, salary usually absent |
| Remotive | Integrated | Public API, no key, remote only, attribution + original link |
| RemoteOK | Integrated | Public JSON, no key, link back + source named, USD/year salary when >0 |
| We Work Remotely | Integrated | Public RSS, attribution, no structured salary |
| Adzuna | Key-required | `ADZUNA_APP_ID`/`ADZUNA_APP_KEY`; free developer key, trial/licence terms; no Pakistan board; predicted salaries treated as not disclosed |
| Jooble | Key-required | `JOOBLE_API_KEY`; free key by form, strict lifetime quota reported |
| USAJOBS | Key-required | `USAJOBS_API_KEY`+`USAJOBS_EMAIL`; free, US federal only |
| LinkedIn, Indeed, Glassdoor, Google Jobs, Wellfound, Rozee.pk, Mustakbil, BrightSpyre | External-link only | No permitted public API used; official search links labelled “Search on X (external)”, never claimed integrated, never scraped |

## Salary honesty method

Estimates derive only from real retrieved listings with disclosed salaries. Median/p25/p75/range require n≥3; level buckets require n≥2; otherwise `insufficientData` with sample size, sources, retrieval time, factors and disclaimer. Currency conversion uses documented approximate PKR-per-unit planning rates, not live FX. No market statistic is fabricated.

## Implemented / partial / proposed

Implemented: auth+reset(dev/email-honest), profile+picture, dashboard, preferences, 6-step CV builder/5 templates/versions/reorder/approval, deterministic analyzer+JD match, multi-source jobs+filters+external links, salary insights, counter-question interview, history compare/delete/download, settings/export/delete, tests.
Partial: email delivery for reset (no mail service configured), Pakistan on-site job coverage (provider-limited), salary samples often small, AI quality depends on user's Gemini key/quota/network, UI not screenshot-verified in build environment.
Proposed: real email provider, PostgreSQL/FastAPI migration if supervisor requires, employer accounts, admin panel, live FX, licensed job/salary datasets.

## Roadmap next

1. Supervisor confirmation of stack deviation. 2. Configure email provider for reset. 3. Optional Adzuna/Jooble/USAJOBS keys. 4. Visual QA on student machine + viva test script. 5. Phase 1 documentation revision to actual stack. 6. Deployment hardening (HTTPS, backups, rate-limit store) if public.
