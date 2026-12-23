/**
 * Settings (v1.5.0): theme, change password, export my data, delete account.
 * Demo mode is honest: account actions are disabled with an explanation,
 * because the demo profile is fictional and has no server account.
 */
import React, { useState } from 'react';
import { Download, KeyRound, Loader2, LogOut, Moon, ShieldCheck, Sun, Trash2 } from 'lucide-react';
import { UserProfile } from '../types';

export interface SettingsScreenProps {
  user: UserProfile;
  authMode: string;
  onToast: (type: 'success' | 'warning' | 'info', text: string) => void;
  onLogout: () => void;
  onDeleteAccount: () => void;
  darkMode: boolean;
  onToggleDark: () => void;
}

export const PATHWAY_VERSION = 'v1.5.0';

export function SettingsScreen({ user, authMode, onToast, onLogout, onDeleteAccount, darkMode, onToggleDark }: SettingsScreenProps) {
  const isDemo = authMode === 'demo';
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteText, setDeleteText] = useState('');

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemo) return;
    if (!currentPassword) { setPwError('Enter your current password.'); return; }
    if (newPassword.length < 8) { setPwError('New password must be at least 8 characters.'); return; }
    if (newPassword !== confirmPassword) { setPwError('New password and confirmation do not match.'); return; }
    if (newPassword === currentPassword) { setPwError('New password must be different from your current password.'); return; }
    setPwError(''); setPwBusy(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setPwError(data.error || 'Could not change your password. Check your current password and try again.'); return; }
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
      onToast('success', 'Password changed. Use your new password next time you log in.');
    } catch { setPwError('Could not reach the Pathway server. Please try again.'); }
    finally { setPwBusy(false); }
  };

  const handleExport = async () => {
    if (isDemo) return;
    setExportBusy(true);
    try {
      const res = await fetch('/api/account/export', { credentials: 'same-origin' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        onToast('warning', data.error || 'Export failed. Please log in again and retry.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `pathway-my-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      onToast('success', 'Your Pathway data export has downloaded as JSON.');
    } catch { onToast('warning', 'Could not reach the Pathway server for the export.'); }
    finally { setExportBusy(false); }
  };

  const demoNote = isDemo
    ? 'Unavailable in demo mode: the demo profile is fictional, has no server account or password, and its sample data is stored only in this browser. Create a real account to use this.'
    : undefined;

  return (
    <div className="mx-auto max-w-3xl space-y-6 animate-fade-up">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">Settings</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {user.name} · {user.email} · Pathway {PATHWAY_VERSION}
          {isDemo ? ' · Demo mode (fictional profile)' : ''}
        </p>
      </div>

      <section className="card flex flex-wrap items-center justify-between gap-4 p-6 sm:p-7" aria-label="Appearance">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Appearance</h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">Currently using {darkMode ? 'dark' : 'light'} mode.</p>
        </div>
        <button type="button" onClick={onToggleDark} aria-pressed={darkMode} className="btn-secondary px-4 py-2.5">
          {darkMode ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          <span>Switch to {darkMode ? 'light' : 'dark'} mode</span>
        </button>
      </section>

      <section className="card space-y-4 p-6 sm:p-7" aria-label="Change password">
        <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
          <KeyRound className="h-4.5 w-4.5 text-violet-700 dark:text-violet-400" aria-hidden="true" /> Change password
        </h2>
        {demoNote && <p className="text-sm text-slate-500 dark:text-slate-400">{demoNote}</p>}
        <form onSubmit={handleChangePassword} noValidate className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="set-current-pw" className="field-label">Current password</label>
              <input id="set-current-pw" type="password" autoComplete="current-password" disabled={isDemo}
                value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="input-field mt-1.5 disabled:opacity-50" />
            </div>
            <div>
              <label htmlFor="set-new-pw" className="field-label">New password</label>
              <input id="set-new-pw" type="password" autoComplete="new-password" disabled={isDemo}
                value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="At least 8 characters" className="input-field mt-1.5 disabled:opacity-50" />
            </div>
            <div>
              <label htmlFor="set-confirm-pw" className="field-label">Confirm new password</label>
              <input id="set-confirm-pw" type="password" autoComplete="new-password" disabled={isDemo}
                value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="input-field mt-1.5 disabled:opacity-50" />
            </div>
          </div>
          {pwError && <p role="alert" className="error-banner">{pwError}</p>}
          <button type="submit" disabled={isDemo || pwBusy} className="btn-primary px-5 py-2.5">
            {pwBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{pwBusy ? 'Changing…' : 'Change password'}</span>
          </button>
        </form>
      </section>

      <section className="card space-y-4 p-6 sm:p-7" aria-label="Your data and privacy">
        <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
          <ShieldCheck className="h-4.5 w-4.5 text-violet-700 dark:text-violet-400" aria-hidden="true" /> Your data &amp; privacy
        </h2>
        <div className="space-y-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          <p>Pathway stores your profile, target role, CV drafts, job preferences, saved jobs and interview reports in your account so you can continue on any device. Your password is never stored in plain text.</p>
          <p>Job listings come from external providers (Arbeitnow, Remotive) and link to the original posting. Interview feedback is generated from your actual answers; when AI is unavailable you get measured analytics only, with no invented score.</p>
          <p>You can download everything Pathway holds about you, or delete your account and its saved data permanently. Deletion cannot be undone.</p>
          {demoNote && <p>{demoNote}</p>}
        </div>
        <button type="button" onClick={handleExport} disabled={isDemo || exportBusy} className="btn-secondary px-5 py-2.5">
          {exportBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
          <span>{exportBusy ? 'Preparing export…' : 'Export my data (JSON)'}</span>
        </button>
      </section>

      <section className="card space-y-4 border-rose-200 p-6 sm:p-7 dark:border-rose-900" aria-label="Account actions">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Account</h2>
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={onLogout} className="btn-secondary px-4 py-2.5">
            <LogOut className="h-4 w-4" aria-hidden="true" /><span>Log out</span>
          </button>
          {!confirmDelete ? (
            <button type="button" disabled={isDemo} onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-300 bg-white px-4 py-2.5 text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300">
              <Trash2 className="h-4 w-4" aria-hidden="true" /><span>Delete account &amp; data</span>
            </button>
          ) : null}
        </div>
        {isDemo && <p className="text-sm text-slate-500 dark:text-slate-400">{demoNote} Use Log out to leave the demo.</p>}
        {confirmDelete && !isDemo && (
          <div className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-900 dark:bg-rose-950/40">
            <p className="text-sm font-medium text-rose-900 dark:text-rose-200">
              This permanently deletes your account, CVs, saved jobs and interview reports. Type <strong>DELETE</strong> to confirm.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label="Type DELETE to confirm account deletion" value={deleteText}
                onChange={(e) => setDeleteText(e.target.value)} placeholder="DELETE" className="input-field max-w-44" />
              <button type="button" disabled={deleteText.trim() !== 'DELETE'}
                onClick={() => { setConfirmDelete(false); setDeleteText(''); onDeleteAccount(); }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50">
                <Trash2 className="h-4 w-4" aria-hidden="true" /> Permanently delete
              </button>
              <button type="button" onClick={() => { setConfirmDelete(false); setDeleteText(''); }} className="btn-secondary px-4 py-2.5">Cancel</button>
            </div>
          </div>
        )}
        <p className="text-xs text-slate-400">Pathway {PATHWAY_VERSION}</p>
      </section>
    </div>
  );
}
