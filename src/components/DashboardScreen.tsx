/**
 * Screen 2: Dashboard
 * One clear next step at the top, honest progress and empty states
 * (a brand-new user sees guidance, never invented activity), saved jobs
 * with their PKR salary string, and past interview scores.
 */

import {
  ArrowRight,
  Award,
  Banknote,
  Briefcase,
  Compass,
  FileCheck2,
  FileSearch,
  FileText,
  History,
  Mic,
  Send,
  Settings as SettingsIcon,
  TrendingUp,
  UserRound,
} from 'lucide-react';
import { ActivityItem, InterviewReport, JobListing, SavedJob, ScreenId, UserProfile } from '../types';
import { CAREER_FLOW_STEPS, ProgressStepper } from './ProgressStepper';
import { ScoreHistoryChart } from './ScoreHistoryChart';

interface DashboardScreenProps {
  userName: string;
  targetJobTitle: string;
  cvsCreatedCount: number;
  jobsAppliedCount: number;
  interviewsDoneCount: number;
  averageScore: number;
  cvScore: number;
  missingKeywordsCount: number;
  savedJobs: SavedJob[];
  reports: InterviewReport[];
  activities: ActivityItem[];
  completedSteps: Record<string, boolean>;
  nextStepScreen: ScreenId;
  nextStepLabel: string;
  onStartInterviewForJob: (job: SavedJob) => void;
  onNavigate: (screen: ScreenId) => void;
  /** Optional (v1.4.0): enables real profile-completion from actual fields. */
  user?: UserProfile;
  /** Optional (v1.4.0): real matched jobs; empty/undefined shows an honest empty state. */
  recommendedJobs?: JobListing[];
}

export function DashboardScreen({
  userName,
  targetJobTitle,
  cvsCreatedCount,
  jobsAppliedCount,
  interviewsDoneCount,
  averageScore,
  cvScore,
  missingKeywordsCount,
  savedJobs,
  reports,
  activities,
  completedSteps,
  nextStepScreen,
  nextStepLabel,
  onStartInterviewForJob,
  onNavigate,
  user,
  recommendedJobs,
}: DashboardScreenProps) {
  // Profile completion from actual filled fields only — never estimated.
  const profileFields: Array<{ label: string; filled: boolean; screen: ScreenId }> = user
    ? [
        { label: 'Name', filled: Boolean(user.name?.trim()), screen: 'profile' },
        { label: 'Email', filled: Boolean(user.email?.trim()), screen: 'profile' },
        { label: 'Target role', filled: Boolean(targetJobTitle?.trim() || user.headline?.trim()), screen: 'job-title' },
        { label: 'Location', filled: Boolean(user.location?.trim()), screen: 'profile' },
        { label: 'Phone', filled: Boolean(user.phone?.trim()), screen: 'profile' },
        { label: 'Profile picture', filled: Boolean(user.avatarUrl?.trim()), screen: 'profile' },
        { label: 'Education', filled: Boolean(user.education?.trim()), screen: 'profile' },
        { label: 'Experience', filled: Boolean(user.experience?.trim()), screen: 'profile' },
        { label: 'Skills', filled: Boolean(user.skills?.length), screen: 'profile' },
        { label: 'Career interests', filled: Boolean(user.careerInterests?.length), screen: 'profile' },
        { label: 'CV created', filled: cvsCreatedCount > 0, screen: 'cv' },
      ]
    : [
        { label: 'Target role', filled: Boolean(targetJobTitle?.trim()), screen: 'job-title' },
        { label: 'CV created', filled: cvsCreatedCount > 0, screen: 'cv' },
        { label: 'Job saved', filled: savedJobs.length > 0, screen: 'jobs' },
        { label: 'Mock interview done', filled: reports.length > 0, screen: 'interview' },
      ];
  const profileDone = profileFields.filter((f) => f.filled).length;
  const profilePct = Math.round((profileDone / profileFields.length) * 100);
  const profileMissing = profileFields.filter((f) => !f.filled);
  const shortcuts: Array<{ label: string; detail: string; icon: typeof Banknote; screen: ScreenId }> = [
    { label: 'Salary Insights', detail: 'Real disclosed pay for your role', icon: Banknote, screen: 'salary' },
    { label: 'Interview Reports', detail: reports.length ? `${reports.length} saved report${reports.length === 1 ? '' : 's'} to review or compare` : 'Your reports will appear here', icon: FileText, screen: 'reports' },
    { label: 'CV Analyser', detail: 'Score and improve your CV', icon: FileSearch, screen: 'analyzer' },
    { label: 'Settings', detail: 'Password, data export, theme', icon: SettingsIcon, screen: 'settings' },
  ];
  const firstName = userName.split(' ')[0] || 'there';
  const doneCount = CAREER_FLOW_STEPS.filter((s) => completedSteps[s.id]).length;
  const isNewUser =
    cvsCreatedCount === 0 &&
    savedJobs.length === 0 &&
    reports.length === 0 &&
    activities.length === 0;

  // Context-aware suggestions, based only on the user's real data.
  const recommendations: Array<{
    title: string;
    detail: string;
    cta: string;
    screen: ScreenId;
  }> = [];

  if (missingKeywordsCount > 0) {
    recommendations.push({
      title: `Add ${missingKeywordsCount} missing keyword${missingKeywordsCount === 1 ? '' : 's'} to your CV`,
      detail: `Your CV currently scores ${cvScore}% for ${targetJobTitle || 'your target role'}. Adding the missing skills — only where they honestly apply to you — makes your CV clearer for recruiters.`,
      cta: 'Review CV keywords',
      screen: 'cv',
    });
  } else if (cvsCreatedCount === 0) {
    recommendations.push({
      title: 'Create or upload your CV',
      detail:
        'Your CV is the starting point for job matching and interview questions. Build one from a template or upload your existing CV.',
      cta: 'Start my CV',
      screen: 'cv',
    });
  }

  const interviewStageJob = savedJobs.find((j) => j.stage === 'Interview') || savedJobs[0];
  if (interviewStageJob) {
    recommendations.push({
      title: `Practise an interview for ${interviewStageJob.company}`,
      detail: `Rehearse spoken answers tailored to ${interviewStageJob.title} before you speak to the real interviewer.`,
      cta: 'Start mock interview',
      screen: 'interview',
    });
  } else if (interviewsDoneCount === 0) {
    recommendations.push({
      title: 'Try your first voice mock interview',
      detail:
        'Answer questions for your target role out loud and get a feedback report showing your strengths and what to improve.',
      cta: 'Start mock interview',
      screen: 'interview',
    });
  }

  recommendations.push({
    title: savedJobs.length === 0 ? 'Find your first jobs to save' : 'Find more jobs to apply to',
    detail:
      'Browse real Arbeitnow and Remotive listings by Pakistani city or remote work, with salaries in PKR per month where the listing provides pay.',
    cta: 'Search jobs',
    screen: 'jobs',
  });

  const stats = [
    {
      label: 'CV Score',
      icon: FileCheck2,
      value: cvScore > 0 ? `${cvScore}%` : '—',
      detail:
        cvsCreatedCount === 0
          ? 'No CV yet — create or upload one'
          : `${cvsCreatedCount} CV version${cvsCreatedCount === 1 ? '' : 's'} · ${missingKeywordsCount} missing keyword${missingKeywordsCount === 1 ? '' : 's'}`,
    },
    {
      label: 'Jobs Applied',
      icon: Send,
      value: String(jobsAppliedCount),
      detail:
        savedJobs.length === 0
          ? 'No jobs saved yet'
          : `${savedJobs.length} job${savedJobs.length === 1 ? '' : 's'} tracked in your pipeline`,
    },
    {
      label: 'Mock Interviews Done',
      icon: Mic,
      value: String(interviewsDoneCount),
      detail:
        interviewsDoneCount === 0
          ? 'No practice sessions yet'
          : 'Saved practice sessions with reports',
    },
    {
      label: 'Average Interview Score',
      icon: Award,
      value: averageScore > 0 ? `${averageScore}%` : '—',
      detail:
        averageScore > 0
          ? 'Across your saved interview reports'
          : 'Complete a mock interview to see this',
    },
  ];

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Greeting + single clear next step */}
      <section className="overflow-hidden rounded-xl bg-[#0B1026] p-6 text-white shadow-[0_12px_32px_rgb(11_16_38/0.28)] sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
              {targetJobTitle ? `Target role · ${targetJobTitle}` : 'Target role not selected yet'}
            </p>
            <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
              {isNewUser ? `Welcome, ${firstName}` : `Welcome back, ${firstName}`}
            </h1>
            <p className="max-w-xl text-sm text-slate-300 sm:text-base">
              {isNewUser
                ? 'Let’s set up your workspace step by step: your target role, your CV, real jobs in PKR, and interview practice.'
                : `You have completed ${doneCount} of ${CAREER_FLOW_STEPS.length} steps. Your CV, applications, and interview practice are all here.`}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate(nextStepScreen)}
            className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-amber-400 px-5 py-3 text-sm font-bold text-[#0B1026] shadow-sm transition-colors hover:bg-amber-300"
          >
            <span>
              {isNewUser ? 'Start here' : 'Continue'}: {nextStepLabel}
            </span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Progress Stepper */}
      <ProgressStepper
        currentScreen="dashboard"
        completedSteps={completedSteps}
        onNavigate={onNavigate}
      />

      {/* Key stats — honest zeroes and dashes, nothing invented */}
      <section
        aria-label="Your progress so far"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {stats.map((stat) => (
          <div key={stat.label} className="card p-6">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                {stat.label}
              </span>
              <span className="icon-badge h-9 w-9 rounded-lg">
                <stat.icon className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-3 font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
              {stat.value}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{stat.detail}</p>
          </div>
        ))}
      </section>

      {/* Profile completion (actual fields) + shortcuts */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="card space-y-3 p-6 sm:p-7 lg:col-span-5">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-slate-900 dark:text-white">
            <UserRound className="h-4.5 w-4.5 text-violet-700 dark:text-violet-400" aria-hidden="true" />
            Profile completion
          </h2>
          <p className="font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
            {profilePct}<span className="text-lg text-slate-400">%</span>
            <span className="ml-2 align-middle text-xs font-medium text-slate-500 dark:text-slate-400">
              {profileDone} of {profileFields.length} items filled
            </span>
          </p>
          <div className="progress-track" role="progressbar" aria-valuenow={profilePct} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completion">
            <div className="progress-fill" style={{ width: `${profilePct}%` }} />
          </div>
          {profileMissing.length > 0 ? (
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Still missing: {profileMissing.map((f) => f.label).join(', ')}.{' '}
              <button type="button" onClick={() => onNavigate(profileMissing[0].screen)} className="btn-link">
                Add {profileMissing[0].label.toLowerCase()}
              </button>
            </p>
          ) : (
            <p className="text-xs text-violet-700 dark:text-violet-400">Everything is filled in — nice work.</p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-4 lg:col-span-7">
          {shortcuts.map((s) => (
            <button key={s.screen} type="button" onClick={() => onNavigate(s.screen)}
              className="card card-hover p-5 text-left">
              <span className="icon-badge h-9 w-9 rounded-lg"><s.icon className="h-4.5 w-4.5" aria-hidden="true" /></span>
              <span className="mt-3 block font-display text-sm font-semibold text-slate-900 dark:text-white">{s.label}</span>
              <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{s.detail}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Recommended jobs — only real listings passed in; honest empty state */}
      <section className="card p-6 sm:p-7" aria-label="Recommended jobs">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-slate-900 dark:text-white">
            <Briefcase className="h-4.5 w-4.5 text-violet-700 dark:text-violet-400" aria-hidden="true" />
            Recommended for {targetJobTitle || 'your target role'}
          </h2>
          <button type="button" onClick={() => onNavigate('jobs')} className="btn-link">Search all jobs</button>
        </div>
        {!recommendedJobs || recommendedJobs.length === 0 ? (
          <div className="empty-state mt-4">
            <p className="font-medium text-slate-700 dark:text-slate-300">No recommendations to show yet</p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed">
              Recommendations appear only from real provider listings matched to your role and
              preferences — Pathway does not invent jobs. Run a job search to load real matches.
            </p>
            <button type="button" onClick={() => onNavigate('jobs')} className="btn-primary mt-4 px-4 py-2.5">Find real jobs</button>
          </div>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
            {recommendedJobs.slice(0, 4).map((job) => (
              <li key={job.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{job.title}</p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {job.company} · {job.location} · {job.source}
                    {job.match ? ` · Match ${job.match.score}/100` : ''}
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-violet-700 dark:text-violet-400">
                    {job.salaryDisclosed && job.minMonthlyPkr != null ? job.salaryRange : 'Salary not disclosed'}
                  </p>
                </div>
                <button type="button" onClick={() => onNavigate('jobs')} className="btn-secondary shrink-0 px-3 py-1.5 text-xs">View in Jobs</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Past scores + suggested next steps */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="card space-y-4 p-6 sm:p-7 lg:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-slate-900 dark:text-white">
              <TrendingUp className="h-4.5 w-4.5 text-violet-700 dark:text-violet-400" aria-hidden="true" />
              Past Interview Scores
            </h2>
            {reports.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="btn-link"
              >
                Open full reports
              </button>
            )}
          </div>
          {reports.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 px-5 py-10 text-center dark:border-slate-700">
              <Mic className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
                No interview scores yet
              </p>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Complete your first voice mock interview and your scores will appear here,
                so you can watch your progress over time.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('interview')}
                className="btn-primary mt-4 px-4 py-2.5"
              >
                Start a mock interview
              </button>
            </div>
          ) : (
            <ScoreHistoryChart reports={reports} compact />
          )}
        </div>

        <div className="card space-y-4 p-6 sm:p-7 lg:col-span-5">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-slate-900 dark:text-white">
            <Compass className="h-4.5 w-4.5 text-violet-700 dark:text-violet-400" aria-hidden="true" />
            Suggested Next Steps
          </h2>

          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {recommendations.slice(0, 3).map((rec) => (
              <li key={rec.title} className="space-y-1.5 py-3.5 first:pt-0 last:pb-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">{rec.title}</p>
                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {rec.detail}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate(rec.screen)}
                  className="btn-link"
                >
                  <span>{rec.cta}</span>
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Saved jobs + recent activity */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="card p-6 sm:p-7 lg:col-span-6">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-slate-900 dark:text-white">
              <Briefcase className="h-4.5 w-4.5 text-violet-700 dark:text-violet-400" aria-hidden="true" />
              Saved Jobs
            </h2>
            {savedJobs.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('saved-jobs')}
                className="btn-link"
              >
                Manage all ({savedJobs.length})
              </button>
            )}
          </div>

          {savedJobs.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No saved jobs yet
              </p>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                When you find a listing you like — in Karachi, Lahore, Islamabad, another
                Pakistani city, or remote — save it here to track your application.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('jobs')}
                className="btn-primary mt-4 px-4 py-2.5"
              >
                Browse real jobs
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {savedJobs.slice(0, 4).map((job) => (
                <li key={job.id} className="flex items-center justify-between gap-3 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {job.title}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {job.company}
                      {job.location ? ` · ${job.location}` : ''} · {job.stage}
                    </p>
                    {job.salaryRange && (
                      <p className="mt-0.5 text-xs font-semibold text-violet-700 dark:text-violet-400">
                        {job.salaryRange}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartInterviewForJob(job)}
                    aria-label={`Practise a mock interview for ${job.title} at ${job.company}`}
                    className="btn-secondary shrink-0 px-3 py-1.5 text-xs"
                  >
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Practice</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card p-6 sm:p-7 lg:col-span-6">
          <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-slate-900 dark:text-white">
              <History className="h-4.5 w-4.5 text-violet-700 dark:text-violet-400" aria-hidden="true" />
              Recent Activity
            </h2>
          </div>

          {activities.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Nothing here yet — and that is fine
              </p>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                As you build your CV, save jobs, and practise interviews, your real
                activity will be listed here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {activities.slice(0, 5).map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col justify-between gap-2 py-3.5 sm:flex-row sm:items-center"
                >
                  <div className="space-y-0.5">
                    <button
                      type="button"
                      onClick={() => onNavigate(item.targetScreen)}
                      className="text-left text-sm font-semibold text-slate-900 transition-colors hover:text-violet-700 dark:text-slate-100 dark:hover:text-violet-400"
                    >
                      {item.title}
                    </button>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{item.detail}</p>
                  </div>
                  <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-slate-400">
                    {item.timestamp}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
