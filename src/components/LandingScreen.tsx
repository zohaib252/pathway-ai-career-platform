/**
 * Screen 1: Landing & Login / Sign Up
 * Pakistan-focused value proposition for students and fresh graduates:
 * CV building/analysis, real job listings with PKR salaries, and voice
 * mock interviews with feedback reports. No invented statistics,
 * testimonials, or company logos — the demo profile is explicitly
 * labelled fictional and kept separate from real account sign-in.
 */

import React, { useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  FileText,
  MapPin,
  Mic,
  Moon,
  PlayCircle,
  Route,
  Sun,
} from 'lucide-react';
import { HERO_IMAGE_PATH } from '../data/initialData';

interface LandingScreenProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onAuthenticate: (payload: { name: string; email: string; isNewUser: boolean; isDemo?: boolean }) => void;
}

const CITIES = [
  'Karachi',
  'Lahore',
  'Islamabad',
  'Rawalpindi',
  'Faisalabad',
  'Multan',
  'Peshawar',
  'Quetta',
  'Hyderabad',
  'Remote',
];

const HOW_IT_WORKS = [
  {
    step: '1',
    title: 'Build or upload your CV',
    detail:
      'Start from a clean template or upload your existing CV (PDF/DOCX) and get a score with specific, honest suggestions to improve it.',
  },
  {
    step: '2',
    title: 'Find real jobs, salaries in PKR',
    detail:
      'Browse real listings from Arbeitnow and Remotive, matched to your target role and city. Where a listing includes pay, it is shown in PKR per month.',
  },
  {
    step: '3',
    title: 'Practise a voice mock interview',
    detail:
      'Answer role-specific questions out loud, just like a real interview, with your answers captured in the browser.',
  },
  {
    step: '4',
    title: 'Get a feedback report',
    detail:
      'See what you did well, where you can improve, and example stronger answers — then practise again before the real interview.',
  },
];

const FEATURES = [
  {
    icon: FileText,
    title: 'CV Builder & Analyser',
    detail:
      'Build a clean CV from scratch or upload the one you already have. Pathway scores it against your target role and shows exactly which skills and keywords are missing.',
    points: 'Side-by-side improvements · Missing-keyword check · PDF export',
  },
  {
    icon: Briefcase,
    title: 'Real Jobs in PKR',
    detail:
      'Real listings from Arbeitnow and Remotive with links to the original posting — no invented vacancies. Filter by city, remote work, and salary in PKR per month, then track every application.',
    points: 'Original source links · PKR/month salaries · Application tracker',
  },
  {
    icon: Mic,
    title: 'Voice Mock Interviews',
    detail:
      'Practise speaking your answers aloud in a calm, focused room. Questions are tailored to the role you are targeting, and every session ends with a clear feedback report.',
    points: 'Role-specific questions · Spoken answers · Feedback report',
  },
];

export function LandingScreen({
  darkMode,
  onToggleDarkMode,
  onAuthenticate,
}: LandingScreenProps) {
  const [authMode, setAuthMode] = useState<'login' | 'signup' | 'forgot' | 'reset'>('signup');
  const [resetToken, setResetToken] = useState('');
  const [devResetToken, setDevResetToken] = useState('');
  const [resetNotice, setResetNotice] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const scrollToAuth = (mode: 'login' | 'signup') => {
    setAuthMode(mode);
    setFormError('');
    document.getElementById('auth-section')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (authMode === 'signup' && fullName.trim().length < 2) { setFormError('Please enter your full name (at least 2 characters).'); return; }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) { setFormError('Please enter a valid email address (for example, ahmed@example.com).'); return; }
    if (password.length < 8) { setFormError('Password must be at least 8 characters long.'); return; }
    setIsSubmitting(true);
    try {
      const res = await fetch(authMode === 'signup' ? '/api/auth/register' : '/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ name: fullName.trim(), email: email.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setFormError(data.error || 'Authentication failed. Please try again.'); return; }
      onAuthenticate({ name: data.user?.name || fullName.trim(), email: data.user?.email || email.trim(), isNewUser: authMode === 'signup', isDemo: false });
    } catch { setFormError('Could not reach the server. Please make sure the Pathway server is running and try again.'); }
    finally { setIsSubmitting(false); }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault(); setFormError(''); setResetNotice(''); setDevResetToken('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setFormError('Please enter the email address you signed up with.'); return; }
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/auth/forgot-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ email: email.trim() }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setFormError(data.error || 'Could not start password reset. Please try again.'); return; }
      if (typeof data.resetToken === 'string' && data.resetToken) {
        // Dev mode only: the server returned the token because email is not
        // configured. It is shown once, here, and never stored.
        setDevResetToken(data.resetToken);
        setResetNotice('Email delivery is not configured on this server (development mode), so your one-time reset token is shown below instead of being emailed. In production this token would only arrive by email.');
      } else if (data.emailConfigured === false || data.emailSent === false) {
        setResetNotice(data.message || 'Email delivery is not configured on this server yet, so a reset link cannot be emailed right now. Please contact the Pathway administrator, or try again once email is set up. No token was created for display.');
      } else {
        setResetNotice(data.message || 'If an account exists for that email, password reset instructions have been sent. Check your inbox (and spam folder), then enter the token below.');
      }
    } catch { setFormError('Could not reach the server. Please make sure the Pathway server is running and try again.'); }
    finally { setIsSubmitting(false); }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault(); setFormError('');
    if (!resetToken.trim()) { setFormError('Please paste the reset token from your email (or the development token shown above).'); return; }
    if (newPassword.length < 8) { setFormError('New password must be at least 8 characters long.'); return; }
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/auth/reset-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ email: email.trim(), token: resetToken.trim(), password: newPassword, newPassword }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setFormError(data.error || 'Reset failed — the token may be expired or already used. Request a new one.'); return; }
      setPassword(''); setNewPassword(''); setResetToken(''); setDevResetToken('');
      setAuthMode('login');
      setResetNotice('Password reset successfully. Log in with your new password.');
    } catch { setFormError('Could not reach the server. Please make sure the Pathway server is running and try again.'); }
    finally { setIsSubmitting(false); }
  };

  const handleDemoStart = () => {
    onAuthenticate({ name: 'Ayesha Khan (Demo)', email: 'ayesha.demo@example.pk', isNewUser: false, isDemo: true });
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#171321] transition-colors dark:bg-[#0B1026] dark:text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-[#0B1026]/97 text-slate-200 shadow-[0_4px_24px_rgb(11_16_38/0.25)] backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <a href="#top" className="flex shrink-0 items-center gap-2.5" aria-label="Pathway Pakistan — home">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-400 text-[#0B1026]">
              <Route className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="leading-tight">
              <span className="block font-display text-lg font-bold tracking-tight text-white">
                Pathway
              </span>
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-amber-300">
                Pakistan
              </span>
            </span>
          </a>

          <nav
            aria-label="Landing navigation"
            className="hidden items-center gap-7 text-sm font-medium text-slate-300 md:flex"
          >
            <a href="#how-it-works" className="whitespace-nowrap transition-colors hover:text-amber-300 hover:underline hover:underline-offset-4">
              How it works
            </a>
            <a href="#features" className="whitespace-nowrap transition-colors hover:text-amber-300 hover:underline hover:underline-offset-4">
              Features
            </a>
            <button
              type="button"
              onClick={() => scrollToAuth('login')}
              className="whitespace-nowrap transition-colors hover:text-amber-300 hover:underline hover:underline-offset-4"
            >
              Log in
            </button>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/20 bg-white/5 text-slate-200 transition-colors hover:bg-white/15"
            >
              {darkMode ? <Sun className="h-4.5 w-4.5" aria-hidden="true" /> : <Moon className="h-4.5 w-4.5" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() => scrollToAuth('signup')}
              className="btn-primary px-4 py-2.5"
            >
              Create free account
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-7xl space-y-20 px-4 py-10 sm:px-6 lg:py-16">
        {/* Hero */}
        <section className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-stretch">
          <div className="flex flex-col justify-center space-y-6 lg:col-span-7">
            <p className="eyebrow self-start">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              For students &amp; fresh graduates in Pakistan
            </p>

            <h1
              className="font-display text-4xl font-bold leading-[1.12] tracking-tight text-slate-900 sm:text-5xl dark:text-white"
              style={{ textWrap: 'balance' }}
            >
              Build your CV, find real jobs, and practise interviews —{' '}
              <span className="text-violet-700 dark:text-violet-400">in one place.</span>
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
              Pathway helps you go from final-year student or fresh graduate to confident
              applicant: improve your CV, discover real job listings with salaries shown in
              PKR per month, and rehearse voice mock interviews before the real thing.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => scrollToAuth('signup')}
                className="btn-primary px-6 py-3.5 text-base"
              >
                <span>Create free account</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => scrollToAuth('login')}
                className="btn-secondary px-6 py-3.5 text-base"
              >
                I already have an account
              </button>
            </div>

            {/* City coverage — honest, no invented numbers */}
            <div className="space-y-2.5 border-t border-slate-200 pt-6 dark:border-slate-800">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Search jobs by city, or work remotely
              </p>
              <ul className="flex flex-wrap gap-2" aria-label="Cities you can search in">
                {CITIES.map((city) => (
                  <li key={city} className="chip">
                    {city === 'Remote' ? null : <MapPin className="h-3 w-3 text-violet-600 dark:text-violet-400" aria-hidden="true" />}
                    {city}
                  </li>
                ))}
              </ul>
              <p className="max-w-2xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Listings come from Arbeitnow and Remotive and link back to the original
                posting. Most are remote or international roles, so on-site coverage inside
                Pakistan is limited — Pathway shows you exactly what each listing says,
                including salary in PKR per month where the source provides it.
              </p>
            </div>
          </div>

          <div className="flex lg:col-span-5">
            <div className="relative min-h-[300px] w-full overflow-hidden rounded-xl border-2 border-[#0B1026] bg-violet-50 shadow-[8px_8px_0_#F59E0B] dark:border-white/15 dark:bg-slate-900">
              {!heroImgFailed ? (
                <img
                  src={HERO_IMAGE_PATH}
                  alt="A candidate preparing for a career interview at a desk"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-[#0B1026] p-8 text-center">
                  <Route className="mb-3 h-12 w-12 text-violet-300" aria-hidden="true" />
                  <p className="font-display text-lg font-semibold text-white">
                    Pathway Pakistan
                  </p>
                  <p className="mt-1 text-sm text-violet-100">
                    CV · Jobs in PKR · Mock Interviews · Reports
                  </p>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent p-6 text-white">
                <p className="text-xs font-semibold text-violet-300">
                  CV → Jobs in PKR → Mock Interview → Report
                </p>
                <p className="mt-1 text-sm font-medium text-white/95">
                  One workspace for your CV, your applications, and your interview practice.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* How it works — 4 steps */}
        <section id="how-it-works" className="scroll-mt-24 space-y-8">
          <div className="max-w-2xl space-y-2">
            <h2
              className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white"
              style={{ textWrap: 'balance' }}
            >
              How Pathway works
            </h2>
            <p className="text-slate-600 dark:text-slate-400">
              Four clear steps, in order. Each step uses what you did in the previous one,
              so your CV, job search, and interview practice stay aligned.
            </p>
          </div>

          <ol className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {HOW_IT_WORKS.map((item) => (
              <li key={item.step} className="card relative p-6">
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-700 font-display text-sm font-bold text-white dark:bg-violet-600"
                >
                  {item.step}
                </span>
                <h3 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {item.detail}
                </p>
              </li>
            ))}
          </ol>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-24 space-y-8">
          <div className="max-w-2xl space-y-2">
            <h2
              className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white"
              style={{ textWrap: 'balance' }}
            >
              Three tools for your first job search
            </h2>
            <p className="text-slate-600 dark:text-slate-400">
              Everything is built around your target role — whether that is a software,
              design, data, or business position in Pakistan or a remote role abroad.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {FEATURES.map((feature) => (
              <article
                key={feature.title}
                className="card group p-7 transition-transform duration-150 hover:-translate-y-0.5"
              >
                <div className="icon-badge">
                  <feature.icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mt-5 font-display text-lg font-semibold text-slate-900 dark:text-white">
                  {feature.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {feature.detail}
                </p>
                <p className="mt-4 border-t border-slate-100 pt-4 text-xs font-medium text-violet-800 dark:border-slate-800 dark:text-violet-300">
                  {feature.points}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* Auth + demo */}
        <section
          id="auth-section"
          className="grid scroll-mt-24 grid-cols-1 gap-10 pt-2 lg:grid-cols-12 lg:items-start"
        >
          <div className="space-y-6 lg:col-span-6">
            <h2
              className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white"
              style={{ textWrap: 'balance' }}
            >
              Create your free account, or log in
            </h2>
            <p className="leading-relaxed text-slate-600 dark:text-slate-400">
              Your target role, CV drafts, saved jobs, and interview reports are kept in
              your own workspace, so you can pick up where you left off on any device.
            </p>

            <ul className="space-y-3.5 text-sm text-slate-700 dark:text-slate-300">
              {[
                'Your own CV versions, saved jobs, and interview reports — saved to your account',
                'Job salaries shown in PKR per month wherever the listing provides pay',
                'Honest guidance: real listings only, with links to the original posting',
              ].map((line) => (
                <li key={line} className="flex items-start gap-3">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>

            {/* Demo — clearly separated from real accounts */}
            <div className="rounded-xl border border-dashed border-amber-400/70 bg-amber-50/70 p-5 dark:border-amber-500/40 dark:bg-amber-950/20">
              <p className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                <PlayCircle className="h-4.5 w-4.5 text-violet-700 dark:text-violet-400" aria-hidden="true" />
                Just looking around?
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Explore Pathway with a fictional demo profile (Ayesha Khan, Lahore) and sample data.
                Nothing in the demo is a real person or a real application, and it does not
                create an account.
              </p>
              <button
                type="button"
                onClick={handleDemoStart}
                className="btn-secondary mt-4 px-4 py-2.5"
              >
                Explore the fictional demo
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="card border-t-4 border-t-violet-700 p-7 shadow-[0_16px_40px_rgb(76_29_149/0.12)] sm:p-8">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {authMode === 'signup' ? 'Create your account' : authMode === 'login' ? 'Welcome back' : authMode === 'forgot' ? 'Forgot your password?' : 'Set a new password'}
              </h3>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {authMode === 'signup'
                  ? 'Free to start. You will choose your target job title next.'
                  : authMode === 'login'
                  ? 'Log in to continue your CV, jobs, and interview practice.'
                  : authMode === 'forgot'
                  ? 'Enter your account email and we will send reset instructions if email is configured.'
                  : 'Paste your reset token and choose a new password.'}
              </p>

              {(authMode === 'forgot' || authMode === 'reset') ? (
                <div className="mt-6 space-y-4">
                  {resetNotice && <p role="status" className="success-banner">{resetNotice}</p>}
                  {devResetToken && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-900 dark:bg-amber-950/50">
                      <p className="text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">Development-mode reset token (shown once)</p>
                      <p className="mt-1 break-all font-mono text-xs text-amber-900 dark:text-amber-200">{devResetToken}</p>
                      <button type="button" onClick={() => { setResetToken(devResetToken); setAuthMode('reset'); setFormError(''); }} className="btn-link mt-2">Use this token to set a new password</button>
                    </div>
                  )}
                  {authMode === 'forgot' ? (
                    <form onSubmit={handleForgot} noValidate className="space-y-4">
                      <div>
                        <label htmlFor="forgot-email" className="field-label">Account email</label>
                        <input id="forgot-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required className="input-field mt-1.5" />
                      </div>
                      {formError && <p role="alert" className="error-banner">{formError}</p>}
                      <button type="submit" disabled={isSubmitting} className="btn-primary w-full py-3">{isSubmitting ? 'Please wait…' : 'Send reset instructions'}</button>
                      <button type="button" onClick={() => { setAuthMode('reset'); setFormError(''); }} className="btn-link">I already have a reset token</button>
                    </form>
                  ) : (
                    <form onSubmit={handleReset} noValidate className="space-y-4">
                      <div>
                        <label htmlFor="reset-email" className="field-label">Account email</label>
                        <input id="reset-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" className="input-field mt-1.5" />
                      </div>
                      <div>
                        <label htmlFor="reset-token" className="field-label">Reset token</label>
                        <input id="reset-token" type="text" value={resetToken} onChange={(e) => setResetToken(e.target.value)} placeholder="Paste the token from your email" autoComplete="one-time-code" required className="input-field mt-1.5 font-mono text-xs" />
                      </div>
                      <div>
                        <label htmlFor="reset-new-password" className="field-label">New password</label>
                        <input id="reset-new-password" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="At least 8 characters" autoComplete="new-password" required className="input-field mt-1.5" />
                      </div>
                      {formError && <p role="alert" className="error-banner">{formError}</p>}
                      <button type="submit" disabled={isSubmitting} className="btn-primary w-full py-3">{isSubmitting ? 'Please wait…' : 'Set new password'}</button>
                    </form>
                  )}
                  <button type="button" onClick={() => { setAuthMode('login'); setFormError(''); }} className="btn-link">Back to log in</button>
                </div>
              ) : (<>
              {/* Segmented Sign Up / Log In switch */}
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'signup'}
                  onClick={() => { setAuthMode('signup'); setFormError(''); }}
                  className={`rounded-lg py-2 text-sm font-semibold transition-colors ${
                    authMode === 'signup'
                      ? 'bg-white text-violet-800 shadow-sm dark:bg-slate-950 dark:text-violet-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  Create Account
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'login'}
                  onClick={() => { setAuthMode('login'); setFormError(''); }}
                  className={`rounded-lg py-2 text-sm font-semibold transition-colors ${
                    authMode === 'login'
                      ? 'bg-white text-violet-800 shadow-sm dark:bg-slate-950 dark:text-violet-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  Log In
                </button>
              </div>

              <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
                {authMode === 'signup' && (
                  <div>
                    <label htmlFor="auth-name" className="field-label">
                      Full name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g., Ahmed Khan"
                      autoComplete="name"
                      required
                      aria-invalid={formError ? true : undefined}
                      aria-describedby={formError ? 'auth-error' : undefined}
                      className="input-field mt-1.5"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="auth-email" className="field-label">
                    Email address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                    aria-invalid={formError ? true : undefined}
                    aria-describedby={formError ? 'auth-error' : undefined}
                    className="input-field mt-1.5"
                  />
                </div>

                <div>
                  <label htmlFor="auth-password" className="field-label">
                    Password
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                    required
                    aria-invalid={formError ? true : undefined}
                    aria-describedby={formError ? 'auth-error' : 'auth-password-hint'}
                    className="input-field mt-1.5"
                  />
                  {!formError && authMode === 'signup' && (
                    <p id="auth-password-hint" className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                      Use at least 8 characters.
                    </p>
                  )}
                </div>

                {formError && (
                  <p
                    id="auth-error"
                    role="alert"
                    className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300"
                  >
                    {formError}
                  </p>
                )}

                {authMode === 'login' && (
                  <div className="text-right">
                    <button type="button" onClick={() => { setAuthMode('forgot'); setFormError(''); setResetNotice(''); }} className="btn-link">Forgot password?</button>
                  </div>
                )}
                {resetNotice && authMode === 'login' && <p role="status" className="success-banner">{resetNotice}</p>}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="btn-primary w-full py-3"
                >
                  {isSubmitting
                    ? 'Please wait…'
                    : authMode === 'signup'
                    ? 'Create account & start'
                    : 'Log in to my workspace'}
                </button>
              </form>
              </>)}
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[#0B1026] py-8 text-slate-300">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 text-xs text-slate-500 sm:flex-row sm:px-6 dark:text-slate-400">
          <p className="font-semibold text-amber-300">
            Pathway Pakistan · v1.5.0
          </p>
          <p className="text-center sm:text-right">
            CVs, real jobs with PKR salaries, and interview practice for students and
            fresh graduates. Listings via Arbeitnow &amp; Remotive.
          </p>
        </div>
      </footer>
    </div>
  );
}
