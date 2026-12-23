/**
 * Profile & Account Settings Screen
 * Edit name, email, target role, and home city in Pakistan; switch theme;
 * clear workspace data; delete the account; or sign out.
 */

import React, { useState } from 'react';
import { Camera, Loader2, LogOut, MapPin, Moon, RotateCcw, Save, Sun, Trash2 } from 'lucide-react';
import { UserProfile } from '../types';
import { PAKISTAN_CITIES } from '../shared/pakistan';

interface ProfileScreenProps {
  user: UserProfile;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onUpdateUser: (updated: UserProfile) => void;
  onResetWorkspace: () => void;
  onDeleteAccount?: () => void;
  onSignOut: () => void;
  /** Optional (v1.4.0): 'demo' disables picture upload honestly. */
  authMode?: string;
  onToast?: (type: 'success' | 'warning' | 'info', text: string) => void;
}

export function ProfileScreen({
  user,
  darkMode,
  onToggleDarkMode,
  onUpdateUser,
  onResetWorkspace,
  onDeleteAccount,
  onSignOut,
  authMode,
  onToast,
}: ProfileScreenProps) {
  const isDemo = authMode === 'demo';
  const [draft, setDraft] = useState<UserProfile>(user);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState('');
  const [pictureBusy, setPictureBusy] = useState(false);
  const [pictureError, setPictureError] = useState('');
  const [skillsText, setSkillsText] = useState((user.skills ?? []).join(', '));
  const [certsText, setCertsText] = useState((user.certifications ?? []).join(', '));
  const [interestsText, setInterestsText] = useState((user.careerInterests ?? []).join(', '));
  const splitList = (v: string) => v.split(',').map((s) => s.trim()).filter(Boolean);

  const handlePicture = async (file: File | undefined) => {
    if (!file || isDemo) return;
    setPictureError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setPictureError('Please choose a PNG, JPEG or WebP image.'); return;
    }
    if (file.size > 1.5 * 1024 * 1024) { setPictureError('Image is larger than 1.5 MB. Please choose a smaller picture.'); return; }
    if (file.size === 0) { setPictureError('That file appears to be empty.'); return; }
    setPictureBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('read failed'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/profile/picture', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ dataUrl, image: dataUrl }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setPictureError(data.error || 'Picture upload failed. Please try again.'); return; }
      const avatarUrl = data.avatarUrl || data.url || data.user?.avatarUrl || dataUrl;
      const updated = { ...draft, avatarUrl };
      setDraft(updated); setAvatarFailed(false);
      onUpdateUser(updated);
      onToast?.('success', 'Profile picture updated.');
    } catch { setPictureError('Could not upload the picture. Check the server is running and try again.'); }
    finally { setPictureBusy(false); }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (draft.name.trim().length < 2 || !draft.email.includes('@')) {
      setError('Please provide a valid full name and email address.');
      return;
    }
    setError('');
    onUpdateUser({ ...draft, skills: splitList(skillsText), certifications: splitList(certsText), careerInterests: splitList(interestsText) });
  };

  // Keep whatever location is already saved selectable, even if it is not
  // one of the standard Pakistani cities (e.g. older or demo data).
  const locationOptions = PAKISTAN_CITIES.includes(draft.location) || !draft.location
    ? PAKISTAN_CITIES
    : [draft.location, ...PAKISTAN_CITIES];

  return (
    <div className="mx-auto max-w-3xl space-y-6 animate-fade-up">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          Profile &amp; Preferences
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Your details are used on your CV and to match jobs near your city in Pakistan
          or remote roles.
        </p>
      </div>

      <form onSubmit={handleSave} noValidate className="card space-y-6 p-7 sm:p-8">
        <div className="flex items-center gap-4 border-b border-slate-100 pb-6 dark:border-slate-800">
          {draft.avatarUrl && !avatarFailed ? (
            <img
              src={draft.avatarUrl}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="h-16 w-16 rounded-full border border-slate-200 object-cover dark:border-slate-700"
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-violet-700 font-display text-xl font-bold text-white dark:bg-violet-600"
            >
              {(draft.name.trim().charAt(0) || '?').toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate font-display text-lg font-bold text-slate-900 dark:text-white">
              {draft.name || 'Your name'}
            </p>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 sm:text-sm dark:text-slate-400">
              {draft.headline && <span>{draft.headline}</span>}
              {draft.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                  {draft.location}
                </span>
              )}
            </p>
            <div className="mt-2.5">
              <label htmlFor="prof-picture" className={`btn-secondary px-3.5 py-2 text-xs ${isDemo || pictureBusy ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
                {pictureBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Camera className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{pictureBusy ? 'Uploading…' : draft.avatarUrl ? 'Change profile picture' : 'Add profile picture'}</span>
              </label>
              <input id="prof-picture" type="file" accept="image/png,image/jpeg,image/webp" className="sr-only"
                disabled={isDemo || pictureBusy}
                onChange={(e) => { void handlePicture(e.target.files?.[0]); e.target.value = ''; }} />
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                {isDemo
                  ? 'Picture upload is unavailable in demo mode (fictional profile, no server account).'
                  : 'PNG, JPEG or WebP, up to 1.5 MB. Shown on your profile only.'}
              </p>
              {pictureError && <p role="alert" className="error-banner mt-2">{pictureError}</p>}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="prof-name" className="field-label">
              Full name
            </label>
            <input
              id="prof-name"
              type="text"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="e.g., Ahmed Khan"
              autoComplete="name"
              required
              className="input-field mt-1.5"
            />
          </div>

          <div>
            <label htmlFor="prof-email" className="field-label">
              Email address
            </label>
            <input
              id="prof-email"
              type="email"
              value={draft.email}
              onChange={(e) => setDraft({ ...draft, email: e.target.value })}
              placeholder="you@example.com"
              autoComplete="email"
              required
              className="input-field mt-1.5"
            />
          </div>

          <div>
            <label htmlFor="prof-headline" className="field-label">
              Target role / headline
            </label>
            <input
              id="prof-headline"
              type="text"
              value={draft.headline}
              onChange={(e) => setDraft({ ...draft, headline: e.target.value })}
              placeholder="e.g., Junior Frontend Developer"
              className="input-field mt-1.5"
            />
          </div>

          <div>
            <label htmlFor="prof-location" className="field-label">
              City in Pakistan
            </label>
            <select
              id="prof-location"
              value={draft.location}
              onChange={(e) => setDraft({ ...draft, location: e.target.value })}
              aria-describedby="prof-location-hint"
              className="input-field mt-1.5"
            >
              <option value="">Select your city…</option>
              {locationOptions.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
              <option value="Remote - Pakistan">Remote - Pakistan</option>
            </select>
            <p id="prof-location-hint" className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Used to prioritise jobs near you. Remote roles are always included.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-6 sm:grid-cols-2 dark:border-slate-800">
          <div>
            <label htmlFor="prof-phone" className="field-label">Phone (optional)</label>
            <input id="prof-phone" type="tel" value={draft.phone ?? ''} autoComplete="tel"
              onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
              placeholder="e.g., 0300 1234567" className="input-field mt-1.5" />
          </div>
          <div>
            <label htmlFor="prof-education" className="field-label">Education</label>
            <input id="prof-education" type="text" value={draft.education ?? ''}
              onChange={(e) => setDraft({ ...draft, education: e.target.value })}
              placeholder="e.g., BS Computer Science, University of the Punjab (2026)" className="input-field mt-1.5" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="prof-experience" className="field-label">Experience</label>
            <textarea id="prof-experience" rows={3} value={draft.experience ?? ''}
              onChange={(e) => setDraft({ ...draft, experience: e.target.value })}
              placeholder="e.g., Frontend intern at a Lahore software house (3 months); final-year project in React"
              className="input-field mt-1.5" />
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">Only add experience you really have — Pathway never invents qualifications.</p>
          </div>
          <div>
            <label htmlFor="prof-skills" className="field-label">Skills (comma separated)</label>
            <input id="prof-skills" type="text" value={skillsText} onChange={(e) => setSkillsText(e.target.value)}
              placeholder="React, TypeScript, SQL" className="input-field mt-1.5" />
          </div>
          <div>
            <label htmlFor="prof-certs" className="field-label">Certifications (comma separated)</label>
            <input id="prof-certs" type="text" value={certsText} onChange={(e) => setCertsText(e.target.value)}
              placeholder="e.g., Google Data Analytics Certificate" className="input-field mt-1.5" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="prof-interests" className="field-label">Career interests (comma separated)</label>
            <input id="prof-interests" type="text" value={interestsText} onChange={(e) => setInterestsText(e.target.value)}
              placeholder="e.g., Web development, Remote work, Product startups" className="input-field mt-1.5" />
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300"
          >
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5 dark:border-slate-800">
          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-pressed={darkMode}
            className="btn-secondary px-4 py-2.5"
          >
            {darkMode ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            <span>Switch to {darkMode ? 'light mode' : 'dark mode'}</span>
          </button>

          <button type="submit" className="btn-primary px-5 py-2.5">
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>Save changes</span>
          </button>
        </div>
      </form>

      {/* Account actions */}
      <div className="card flex flex-col justify-between gap-4 p-7 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Account &amp; data
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm dark:text-slate-400">
            Clear your saved workspace data, delete your account, or sign out.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="btn-secondary px-4 py-2.5 text-xs sm:text-sm"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Clear workspace data</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  onResetWorkspace();
                  setConfirmReset(false);
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-amber-700 sm:text-sm"
              >
                Confirm: clear my data
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="btn-secondary px-4 py-2.5 text-xs sm:text-sm"
              >
                Cancel
              </button>
            </>
          )}

          {onDeleteAccount && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Delete your account and all saved Pathway data? This cannot be undone.')) {
                  onDeleteAccount();
                }
              }}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-300 bg-white px-4 py-2.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-50 sm:text-sm dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-950/50"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Delete account &amp; data</span>
            </button>
          )}

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 sm:text-sm dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Log out</span>
          </button>
        </div>
      </div>
    </div>
  );
}
