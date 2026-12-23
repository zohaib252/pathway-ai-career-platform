/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pathway — Career Development Platform
 * Main application shell connecting all 9 screens, responsive Left Sidebar / Mobile Bottom Bar,
 * Top Bar, Progress Stepper, authenticated SQLite-backed persistence (demo mode is local-only and labelled), real job providers, and server-side Gemini AI endpoints.
 */

import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  FileText,
  Search as SearchIcon,
  BookmarkCheck,
  Mic,
  BarChart3,
  User as UserIcon,
  Bell,
  Sun,
  Moon,
  ScanSearch,
  Wallet,
  History,
  Settings as SettingsIcon,
} from 'lucide-react';
import {
  ActivityItem,
  AiErrorInfo,
  AnswerRubricScores,
  CVBuilderData,
  EnhancedCVResult,
  InterviewMode,
  InterviewReport,
  InterviewRound,
  InterviewTurnRecord,
  JobListing,
  JobPreferences,
  NotificationItem,
  SavedJob,
  SavedJobStage,
  SavedCVVersion,
  ScreenId,
  ToastMessage,
  UserProfile,
} from './types';
import {
  DEFAULT_USER,
  EMPTY_CV_BUILDER,
  EMPTY_ENHANCED_CV,
  EMPTY_PREFERENCES,
  EMPTY_USER,
  INITIAL_ACTIVITIES,
  INITIAL_CV_BUILDER,
  INITIAL_ENHANCED_CV,
  INITIAL_NOTIFICATIONS,
  INITIAL_PREFERENCES,
  INITIAL_REPORTS,
  INITIAL_SAVED_JOBS,
} from './data/initialData';
import {
  aggregatePracticeReadiness,
  aggregateRubric,
  buildAnalyticsOnlyReport,
  clampScore,
  computeMeasuredAnalytics,
  isInsufficientEvidence,
  readinessLabelFor,
  RUBRIC_AXES,
  wordCountOf,
} from './utils/reportAnalytics';
import { formatPkrMonthly } from './shared/pakistan';
import { describeAiError, networkAiError, parseAiError, readJsonWithAiError } from './utils/aiErrors';
import { ToastContainer } from './components/ToastContainer';
import { ProgressStepper } from './components/ProgressStepper';
import { LandingScreen } from './components/LandingScreen';
import { DashboardScreen } from './components/DashboardScreen';
import { JobTitleScreen } from './components/JobTitleScreen';
import { CVScreen } from './components/CVScreen';
import { PreferencesScreen } from './components/PreferencesScreen';
import { JobsScreen } from './components/JobsScreen';
import { SavedJobsScreen } from './components/SavedJobsScreen';
import { MockInterviewScreen } from './components/MockInterviewScreen';
import { ReportScreen } from './components/ReportScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { SalaryInsightsScreen } from './components/SalaryInsightsScreen';
import { SettingsScreen, PATHWAY_VERSION } from './components/SettingsScreen';
import { ReportsHistoryScreen } from './components/ReportsHistoryScreen';

const STORAGE_KEY = 'pathway_demo_state_v4';

interface NavItem {
  id: ScreenId;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SIDEBAR_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Home', icon: LayoutDashboard },
  { id: 'cv', label: 'My CV', mobileLabel: 'CV', icon: FileText },
  { id: 'analyzer', label: 'AI CV Analyzer', mobileLabel: 'Analyzer', icon: ScanSearch },
  { id: 'jobs', label: 'Find Jobs', mobileLabel: 'Jobs', icon: SearchIcon },
  { id: 'salary', label: 'Salary Insights', mobileLabel: 'Salary', icon: Wallet },
  { id: 'saved-jobs', label: 'Saved Jobs', mobileLabel: 'Saved', icon: BookmarkCheck },
  { id: 'interview', label: 'AI Mock Interview', mobileLabel: 'Interview', icon: Mic },
  { id: 'reports', label: 'Interview Reports', mobileLabel: 'Reports', icon: History },
  { id: 'profile', label: 'Profile', mobileLabel: 'Profile', icon: UserIcon },
  { id: 'settings', label: 'Settings', mobileLabel: 'Settings', icon: SettingsIcon },
];

const FLOW_STEP_SCREENS: ScreenId[] = [
  'job-title',
  'cv',
  'preferences',
  'jobs',
  'interview',
  'report',
];

interface InterviewContext {
  jobTitle: string;
  company: string;
  jobDescription: string;
  jobSkills: string[];
  location: string;
  salaryRange: string;
}

const EMPTY_INTERVIEW_CONTEXT: InterviewContext = {
  jobTitle: '', company: '', jobDescription: '', jobSkills: [], location: '', salaryRange: '',
};

function contextFromJob(job: JobListing | SavedJob): InterviewContext {
  return {
    jobTitle: job.title || '',
    company: job.company || '',
    jobDescription: (job.description || job.summary || '').slice(0, 4000),
    jobSkills: Array.isArray(job.keySkills) ? job.keySkills.slice(0, 30) : [],
    location: job.location || '',
    salaryRange: job.salaryRange || '',
  };
}

export function roundLabel(round?: InterviewRound | string): string {
  if (!round) return 'Mock interview';
  return round === 'Full' ? 'Full mock interview' : `${round} round`;
}

/** Rich CV context from the candidate's own enhanced CV and/or builder data. */
function buildCvSummary(enhancedCV: EnhancedCVResult, builderData: CVBuilderData): string {
  const parts: string[] = [];
  const hasEnhanced = Boolean(
    enhancedCV.enhancedSummary?.trim() || enhancedCV.enhancedSkills?.length || enhancedCV.enhancedExperience?.length
  );
  if (hasEnhanced) {
    if (enhancedCV.enhancedSummary?.trim()) parts.push(`Summary: ${enhancedCV.enhancedSummary.trim()}`);
    if (enhancedCV.enhancedSkills?.length) parts.push(`Skills: ${enhancedCV.enhancedSkills.join(', ')}`);
    if (enhancedCV.enhancedExperience?.length) parts.push(`Experience highlights: ${enhancedCV.enhancedExperience.join(' ')}`);
  } else {
    if (builderData.personal.summary?.trim()) parts.push(`Summary: ${builderData.personal.summary.trim()}`);
    if (builderData.skills?.length) parts.push(`Skills: ${builderData.skills.join(', ')}`);
    const experience = (builderData.experience || []).filter((e) => e.role.trim() || e.company.trim());
    if (experience.length) {
      parts.push(
        'Experience: ' +
          experience.map((e) => `${e.role}${e.company ? ` at ${e.company}` : ''}${e.highlights ? ` — ${e.highlights.replace(/\s+/g, ' ').trim()}` : ''}`).join(' | ')
      );
    }
  }
  const projects = (builderData.projects || []).filter((p) => p.name.trim());
  if (projects.length) {
    parts.push(
      'Projects: ' +
        projects.map((p) => `${p.name}${p.techStack ? ` (${p.techStack})` : ''}${p.outcome ? ` — ${p.outcome}` : ''}`).join(' | ')
    );
  }
  if (hasEnhanced && builderData.skills?.length) {
    const extra = builderData.skills.filter(
      (s) => !enhancedCV.enhancedSkills.some((es) => es.toLowerCase() === s.toLowerCase())
    );
    if (extra.length) parts.push(`Additional builder skills: ${extra.join(', ')}`);
  }
  return parts.join('\n').slice(0, 3000);
}

function answerSnippet(answer: string, max = 180): string {
  const clean = answer.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max).trimEnd()}…` : clean;
}

/**
 * Grounded fallback sample structure: built only from the candidate's own
 * words, with placeholders where their answer had no usable content.
 * No invented achievements, employers or metrics.
 */
function groundedSampleFallback(turn: InterviewTurnRecord): string {
  if (turn.skipped || wordCountOf(turn.answer) < 15) {
    return 'Suggested structure (fill with your own real example): “In [your project or role], the situation was [problem]. My own task was [your responsibility]. I [specific action you took], and the result was [actual outcome you can evidence].”';
  }
  return `Suggested stronger structure using your own words: open with your main point, keep your evidence — “${answerSnippet(turn.answer, 220)}” — then make your own role explicit (“My specific contribution was …”) and close with the actual result from that experience. Do not add metrics you cannot evidence.`;
}

function sanitizeRubricClient(input: any, cap: number): AnswerRubricScores {
  const out = {} as AnswerRubricScores;
  for (const axis of RUBRIC_AXES) out[axis] = Math.min(clampScore(input?.[axis], 0), cap);
  return out;
}

function cleanStringArray(input: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
    .slice(0, maxItems)
    .map((x) => x.trim().slice(0, maxLen));
}

export default function App() {
  const loadSaved = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };

  const persisted = loadSaved();

  const [darkMode, setDarkMode] = useState<boolean>(() => Boolean(persisted?.darkMode));
  const [screen, setScreen] = useState<ScreenId>('landing');
  const [user, setUser] = useState<UserProfile>(EMPTY_USER);
  const [targetJobTitle, setTargetJobTitle] = useState<string>('');
  const [enhancedCV, setEnhancedCV] = useState<EnhancedCVResult>(EMPTY_ENHANCED_CV);
  const [builderData, setBuilderData] = useState<CVBuilderData>(EMPTY_CV_BUILDER);
  const [preferences, setPreferences] = useState<JobPreferences>(EMPTY_PREFERENCES);
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [savedJobs, setSavedJobs] = useState<SavedJob[]>([]);
  const [interviewContext, setInterviewContext] = useState<InterviewContext>(EMPTY_INTERVIEW_CONTEXT);
  const [reports, setReports] = useState<InterviewReport[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [completedSteps, setCompletedSteps] = useState<Record<string, boolean>>({
    'job-title': false, cv: false, preferences: false, jobs: false, interview: false, report: false,
  });
  const [cvsCreatedCount, setCvsCreatedCount] = useState<number>(0);
  const [cvVersions, setCvVersions] = useState<SavedCVVersion[]>([]);
  const [activeReportId, setActiveReportId] = useState<string | undefined>(undefined);
  const [authMode, setAuthMode] = useState<'checking' | 'anonymous' | 'user' | 'demo'>('checking');
  const [jobsError, setJobsError] = useState('');
  const [stateReady, setStateReady] = useState(false);

  const [isLoadingJobs, setIsLoadingJobs] = useState(false);
  const [isEvaluatingInterview, setIsEvaluatingInterview] = useState(false);
  const [isRetryingEvaluation, setIsRetryingEvaluation] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  const applyState = (state: any, fallbackName = '', fallbackEmail = '') => {
    if (!state) return;
    if (state.user) setUser({ ...EMPTY_USER, ...state.user });
    else if (fallbackName || fallbackEmail) setUser({ ...EMPTY_USER, name: fallbackName, email: fallbackEmail });
    setTargetJobTitle(state.targetJobTitle || '');
    setEnhancedCV(state.enhancedCV && Object.keys(state.enhancedCV).length ? state.enhancedCV : EMPTY_ENHANCED_CV);
    setBuilderData(state.builderData && Object.keys(state.builderData).length ? state.builderData : {
      ...EMPTY_CV_BUILDER,
      personal: { ...EMPTY_CV_BUILDER.personal, fullName: fallbackName, email: fallbackEmail },
    });
    setPreferences(state.preferences && Object.keys(state.preferences).length ? state.preferences : EMPTY_PREFERENCES);
    setSavedJobs(Array.isArray(state.savedJobs) ? state.savedJobs : []);
    setReports(Array.isArray(state.reports) ? state.reports : []);
    setActivities(Array.isArray(state.activities) ? state.activities : []);
    setNotifications(Array.isArray(state.notifications) ? state.notifications : []);
    if (state.completedSteps) setCompletedSteps(state.completedSteps);
    setCvsCreatedCount(Number(state.cvsCreatedCount || 0));
    setCvVersions(Array.isArray(state.cvVersions) ? state.cvVersions : []);
  };

  // Restore a real server session on load. Demo data never auto-loads.
  useEffect(() => {
    (async () => {
      try {
        const me = await fetch('/api/auth/me', { credentials: 'same-origin' });
        if (me.ok) {
          const data = await me.json();
          const stateRes = await fetch('/api/state', { credentials: 'same-origin' });
          const stateData = stateRes.ok ? await stateRes.json() : {};
          if (stateData.state) applyState(stateData.state, data.user.name, data.user.email);
          else applyState({}, data.user.name, data.user.email);
          setAuthMode('user');
          setScreen(stateData.state?.targetJobTitle ? 'dashboard' : 'job-title');
        } else {
          setAuthMode('anonymous');
        }
      } catch {
        setAuthMode('anonymous');
      } finally {
        setStateReady(true);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!stateReady || authMode === 'checking' || authMode === 'anonymous' || screen === 'landing') return;
    const payload = {
      darkMode, screen, user, targetJobTitle, enhancedCV, builderData, preferences,
      savedJobs, reports, activities, notifications, completedSteps, cvsCreatedCount, cvVersions,
    };
    if (authMode === 'demo') {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(payload)); } catch {}
      return;
    }
    const timer = window.setTimeout(() => {
      void fetch('/api/state', {
        method: 'PUT', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: payload }),
      }).catch(() => {});
    }, 600);
    return () => window.clearTimeout(timer);
  }, [stateReady, authMode, darkMode, screen, user, targetJobTitle, enhancedCV, builderData, preferences, savedJobs, reports, activities, notifications, completedSteps, cvsCreatedCount, cvVersions]);

  const addToast = (type: 'success' | 'warning' | 'info', text: string) => {
    const id = `toast-${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  const logActivity = (title: string, detail: string, targetScreen: ScreenId) => {
    setActivities((prev) => [
      {
        id: `act-${Date.now()}`,
        title,
        detail,
        timestamp: 'Just now',
        targetScreen,
      },
      ...prev,
    ]);
  };

  const getNextFlowStep = (): { screen: ScreenId; label: string } => {
    const map: Array<{ id: ScreenId; label: string }> = [
      { id: 'job-title', label: 'Job Title' },
      { id: 'cv', label: 'My CV' },
      { id: 'preferences', label: 'Job Preferences' },
      { id: 'jobs', label: 'Matched Jobs' },
      { id: 'interview', label: 'Mock Interview' },
      { id: 'report', label: 'Final Report' },
    ];
    const next = map.find((s) => !completedSteps[s.id]);
    return next ? { screen: next.id, label: next.label } : { screen: 'interview', label: 'Mock Interview' };
  };

  const handleAuthenticate = async ({
    name, email, isNewUser, isDemo,
  }: { name: string; email: string; isNewUser: boolean; isDemo?: boolean }) => {
    setJobs([]); setJobsError('');
    if (isDemo) {
      setAuthMode('demo');
      const savedDemo = loadSaved();
      if (savedDemo?.user?.email === 'ayesha.demo@example.pk') {
        applyState(savedDemo, name, email);
        setJobs([]);
      } else {
        setUser(DEFAULT_USER);
        setTargetJobTitle('Frontend Developer');
        setEnhancedCV(INITIAL_ENHANCED_CV);
        setBuilderData(INITIAL_CV_BUILDER);
        setPreferences(INITIAL_PREFERENCES);
        setSavedJobs(INITIAL_SAVED_JOBS);
        setReports(INITIAL_REPORTS);
        setActivities(INITIAL_ACTIVITIES);
        setNotifications(INITIAL_NOTIFICATIONS);
        setCompletedSteps({ 'job-title': true, cv: true, preferences: false, jobs: false, interview: false, report: false });
        setCvsCreatedCount(2);
      }
      setScreen('dashboard');
      addToast('info', 'Demo mode: fictional sample data, stored only in this browser.');
      return;
    }
    setAuthMode('user');
    try {
      const stateRes = await fetch('/api/state', { credentials: 'same-origin' });
      const stateData = stateRes.ok ? await stateRes.json() : {};
      if (stateData.state) applyState(stateData.state, name, email);
      else applyState({}, name, email);
    } catch {
      applyState({}, name, email);
    }
    setScreen(isNewUser ? 'job-title' : 'dashboard');
    addToast('success', `Signed in as ${name}.`);
  };

  const fetchMatchedJobs = async (role: string, prefs: JobPreferences) => {
    setIsLoadingJobs(true);
    setJobsError('');
    try {
      const skills = [...new Set([...(builderData.skills || []), ...(enhancedCV.enhancedSkills || [])])];
      const res = await fetch('/api/jobs/match', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobTitle: role, employmentType: prefs.employmentType,
          minSalary: prefs.minSalary, maxSalary: prefs.maxSalary,
          location: prefs.location, remoteMode: prefs.remoteMode, skills, country: prefs.countries?.[0] || '', level: prefs.experienceLevel || '', keywords: prefs.industry || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Real job providers are unavailable right now.');
      setJobs(Array.isArray(data.jobs) ? data.jobs : []);
      if (Array.isArray(data.providerErrors) && data.providerErrors.length) {
        addToast('warning', `Some job providers were unavailable: ${data.providerErrors.join('; ')}`);
      }
      if (!data.jobs?.length) addToast('info', 'No real listings matched these preferences. Try a broader title or location.');
    } catch (err) {
      setJobs([]);
      const message = err instanceof Error ? err.message : 'Real job providers are unavailable right now.';
      setJobsError(message);
      addToast('warning', message);
    } finally {
      setIsLoadingJobs(false);
    }
  };

  interface EvaluationRequest {
    mode: InterviewMode;
    round?: InterviewRound;
    interviewerName?: string;
    interviewerRole?: string;
    turns: InterviewTurnRecord[];
    context: InterviewContext;
    cvSummary: string;
    candidateLocation: string;
    salaryExpectationPkr?: number;
    reportId?: string;
    createdAt?: string;
    timestampMs?: number;
  }

  /**
   * Evidence-based AI evaluation. On failure returns the structured AI error
   * (specific code/reason/action) alongside a null report — the caller then
   * stores an analytics-only report with NO scores (never a fake local
   * estimate) and keeps the error on it so the banner can explain exactly
   * what went wrong. Scores are aggregated transparently here: overall is
   * the mean per-question score; practice readiness is 80% that mean plus
   * 20% measured delivery (pace/fillers/length/completion). It is not a
   * hiring or passing probability.
   */
  const runAiEvaluation = async (
    req: EvaluationRequest
  ): Promise<{ report: InterviewReport | null; error: AiErrorInfo | null }> => {
    const { turns, context } = req;
    const analytics = computeMeasuredAnalytics(turns);
    const todayFormatted =
      req.createdAt ||
      new Date().toLocaleDateString('en-GB', { month: 'short', day: 'numeric', year: 'numeric' });
    try {
      const res = await fetch('/api/interview/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobTitle: context.jobTitle,
          company: context.company,
          mode: req.mode,
          round: req.round,
          interviewerName: req.interviewerName,
          interviewerRole: req.interviewerRole,
          jobDescription: context.jobDescription,
          jobSkills: context.jobSkills,
          cvSummary: req.cvSummary,
          candidateLocation: req.candidateLocation,
          salaryExpectationPkr: req.salaryExpectationPkr,
          location: context.location,
          salaryRange: context.salaryRange,
          turns: turns.map((t) => ({
            phaseLabel: t.phaseLabel,
            question: t.question,
            answer: t.answer,
            skipped: t.skipped,
            isFollowUp: t.isFollowUp,
            topic: t.topic,
            isCounterQuestion: t.isCounterQuestion,
            counterReason: t.counterReason,
            wpm: t.delivery.wpm,
            fillerCount: t.delivery.fillerCount,
            lengthStatus: t.delivery.lengthStatus,
            wordCount: t.delivery.wordCount,
            durationSec: t.delivery.durationSec,
            pauseSec: t.delivery.pauseSec,
          })),
        }),
      });
      const { data: rawData, aiError } = await readJsonWithAiError(
        res,
        'AI evaluation failed on the server.'
      );
      const data = rawData as Record<string, any>;
      if (!res.ok) return { report: null, error: aiError };
      if (!Array.isArray(data.questionFeedback)) {
        return {
          report: null,
          error:
            aiError ||
            parseAiError(
              {},
              'The AI evaluation response did not include per-question feedback, so no score was assigned.'
            ),
        };
      }

      const mergedFeedback = turns.map((turn, idx) => {
        const aiItem = data.questionFeedback[idx] || {};
        const insufficient = isInsufficientEvidence(turn.answer, turn.skipped);
        const cap = turn.skipped ? 0 : insufficient ? 39 : 100;
        const evidence =
          typeof aiItem.evidence === 'string' && aiItem.evidence.trim()
            ? aiItem.evidence.trim().slice(0, 400)
            : turn.skipped
              ? ''
              : answerSnippet(turn.answer, 240);
        let feedback =
          typeof aiItem.feedback === 'string' && aiItem.feedback.trim()
            ? aiItem.feedback.trim().slice(0, 1200)
            : insufficient
              ? ''
              : `Measured delivery: ${turn.delivery.wordCount} words, ${turn.delivery.wpm > 0 ? `${turn.delivery.wpm} WPM` : 'pace not measured'}, ${turn.delivery.fillerCount} filler word(s). Content feedback was not returned for this answer, so no judgement is claimed beyond the score.`;
        if (insufficient && !/^insufficient evidence/i.test(feedback)) {
          feedback =
            `Insufficient evidence — ${turn.skipped ? 'this question was skipped' : `only ${wordCountOf(turn.answer)} words were given`}, so it cannot be scored fairly. ${feedback}`.trim();
        }
        return {
          phaseLabel: turn.phaseLabel,
          question: turn.question,
          userAnswer: turn.skipped ? '(Skipped)' : turn.answer,
          score: Math.min(clampScore(aiItem.score, 0), cap),
          rubric: sanitizeRubricClient(aiItem.rubric, cap),
          wpm: turn.delivery.wpm,
          fillerCount: turn.delivery.fillerCount,
          lengthStatus: turn.delivery.lengthStatus,
          feedback,
          sampleStrongAnswer:
            typeof aiItem.sampleStrongAnswer === 'string' && aiItem.sampleStrongAnswer.trim()
              ? aiItem.sampleStrongAnswer.trim().slice(0, 2000)
              : groundedSampleFallback(turn),
          evidence,
          topic: turn.topic,
          isCounterQuestion: turn.isCounterQuestion,
        };
      });

      const { readiness, rubricMean, deliveryComponent } = aggregatePracticeReadiness(
        mergedFeedback.map((q) => q.score),
        analytics
      );
      const overallScore = rubricMean;
      const strengths = cleanStringArray(data.strengths, 6, 400);
      const weaknesses = cleanStringArray(data.weaknesses, 6, 400);
      const improvementTips = cleanStringArray(data.improvementTips, 8, 400);

      const report: InterviewReport = {
        id: req.reportId || `rep-${Date.now()}`,
        jobTitle: context.jobTitle,
        company: context.company,
        mode: req.mode,
        round: req.round,
        interviewerName: req.interviewerName,
        interviewerRole: req.interviewerRole,
        createdAt: todayFormatted,
        timestampMs: req.timestampMs || Date.now(),
        overallScore,
        practiceReadinessScore: readiness,
        evaluationSource: 'ai',
        readinessLabel:
          typeof data.readinessLabel === 'string' && data.readinessLabel.trim()
            ? data.readinessLabel.trim().slice(0, 60)
            : readinessLabelFor(readiness),
        overallSummary:
          typeof data.overallSummary === 'string' && data.overallSummary.trim()
            ? data.overallSummary.trim().slice(0, 1500)
            : `AI evaluation of your ${roundLabel(req.round)} for ${context.jobTitle} at ${context.company}. Overall ${overallScore}/100 is the mean of the per-question scores below; practice readiness ${readiness}% = 80% of that mean plus 20% measured delivery (${deliveryComponent}/100).`,
        rubric: aggregateRubric(mergedFeedback.map((q) => q.rubric)),
        speechSummary: {
          averageWpm: analytics.averageWpm,
          totalFillerWords: analytics.totalFillerWords,
          topFillers: analytics.topFillers,
          deliveryAdvice: analytics.deliveryAdvice,
        },
        strengths: strengths.length
          ? strengths
          : [`Answered ${analytics.answeredCount} of ${analytics.totalQuestions} questions; see per-question evidence below.`],
        weaknesses: weaknesses.length
          ? weaknesses
          : analytics.insufficientCount > 0
            ? [`${analytics.insufficientCount} answer(s) had insufficient evidence (skipped or under 15 words).`]
            : ['See the per-question feedback below for the specific criteria to improve.'],
        questionFeedback: mergedFeedback,
        improvementTips: improvementTips.length
          ? improvementTips
          : ['Re-practise the lowest-scored answers using the evidence notes above, keeping examples from your own experience.'],
        turns,
      };
      // Keep the evaluation context so a later retry assesses the same material.
      report.evaluationContext = {
        context: req.context,
        cvSummary: req.cvSummary,
        candidateLocation: req.candidateLocation,
        salaryExpectationPkr: req.salaryExpectationPkr,
      };
      return { report, error: null };
    } catch {
      return {
        report: null,
        error: networkAiError(
          'Could not reach the Pathway server to run AI evaluation, so no score was assigned.'
        ),
      };
    }
  };

  const effectiveInterviewContext = (): InterviewContext => ({
    jobTitle: interviewContext.jobTitle || targetJobTitle || 'your target role',
    company: interviewContext.company || 'the hiring team',
    jobDescription: interviewContext.jobDescription || '',
    jobSkills: interviewContext.jobSkills || [],
    location: interviewContext.location || preferences.location || '',
    salaryRange:
      interviewContext.salaryRange ||
      `${formatPkrMonthly(preferences.minSalary)} – ${formatPkrMonthly(preferences.maxSalary)}`,
  });

  const handleFinishInterview = async ({
    mode,
    round,
    interviewerName,
    interviewerRole,
    turns,
  }: {
    mode: InterviewMode;
    round?: InterviewRound;
    interviewerName?: string;
    interviewerRole?: string;
    turns: InterviewTurnRecord[];
  }) => {
    setCompletedSteps((prev) => ({ ...prev, interview: true, report: true }));
    setScreen('report');
    setIsEvaluatingInterview(true);

    const context = effectiveInterviewContext();
    const cvSummary = buildCvSummary(enhancedCV, builderData);
    const candidateLocation = user.location || preferences.location || '';
    const salaryExpectationPkr = preferences.minSalary > 0 ? preferences.minSalary : undefined;
    const todayFormatted = new Date().toLocaleDateString('en-GB', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

    const { report: aiReport, error: evaluationError } = await runAiEvaluation({
      mode, round, interviewerName, interviewerRole, turns, context, cvSummary,
      candidateLocation, salaryExpectationPkr,
    });

    if (aiReport) {
      setReports((prev) => [aiReport, ...prev]);
      logActivity(
        `Completed ${roundLabel(round)} for ${context.company} (${mode})`,
        `Overall score: ${aiReport.overallScore}/100 · Practice readiness: ${aiReport.practiceReadinessScore}% (80% answer rubric + 20% measured delivery)`,
        'report'
      );
      addToast('success', `Evaluation complete — ${aiReport.overallScore}/100 overall, based on your actual answers.`);
      setIsEvaluatingInterview(false);
      return;
    }

    // AI evaluation failed: analytics-only report. No scores, no sample
    // answers, no invented strengths — transcript + measured metrics only,
    // with the specific structured error stored for the banner and retry.
    const analyticsReport = buildAnalyticsOnlyReport({
      id: `rep-${Date.now()}`,
      jobTitle: context.jobTitle,
      company: context.company,
      mode,
      round,
      interviewerName,
      interviewerRole,
      createdAt: todayFormatted,
      timestampMs: Date.now(),
      turns,
      evaluationError: evaluationError || undefined,
    });
    analyticsReport.evaluationContext = { context, cvSummary, candidateLocation, salaryExpectationPkr };
    setReports((prev) => [analyticsReport, ...prev]);
    const reason = evaluationError
      ? describeAiError(evaluationError)
      : 'AI feedback unavailable for an unknown reason.';
    logActivity(
      `Completed ${roundLabel(round)} for ${context.company} (${mode})`,
      `${reason} Measured analytics only, no score assigned. Retry AI evaluation from the report.`,
      'report'
    );
    addToast('warning', `${reason} Your report shows measured analytics only, with no score assigned.`);
    setIsEvaluatingInterview(false);
  };

  /** Re-run AI evaluation on a stored analytics-only report's exact turns. */
  const handleRetryEvaluation = async (report: InterviewReport) => {
    if (!report.turns?.length || isRetryingEvaluation) return;
    setIsRetryingEvaluation(true);
    const stored = report.evaluationContext || {};
    const fallbackContext = effectiveInterviewContext();
    const context: InterviewContext = {
      jobTitle: stored.context?.jobTitle || report.jobTitle,
      company: stored.context?.company || report.company,
      jobDescription: stored.context?.jobDescription ?? fallbackContext.jobDescription,
      jobSkills: stored.context?.jobSkills?.length
        ? stored.context.jobSkills
        : fallbackContext.jobSkills,
      location: stored.context?.location ?? fallbackContext.location,
      salaryRange: stored.context?.salaryRange ?? fallbackContext.salaryRange,
    };
    const { report: aiReport, error: evaluationError } = await runAiEvaluation({
      mode: report.mode,
      round: report.round,
      interviewerName: report.interviewerName,
      interviewerRole: report.interviewerRole,
      turns: report.turns,
      context,
      cvSummary: stored.cvSummary || buildCvSummary(enhancedCV, builderData),
      candidateLocation: stored.candidateLocation || user.location || preferences.location || '',
      salaryExpectationPkr: stored.salaryExpectationPkr,
      reportId: report.id,
      createdAt: report.createdAt,
      timestampMs: report.timestampMs,
    });
    setIsRetryingEvaluation(false);
    if (!aiReport) {
      // Keep the analytics-only report, but refresh its stored error so the
      // banner shows the newest specific reason + action.
      if (evaluationError) {
        setReports((prev) =>
          prev.map((r) => (r.id === report.id ? { ...r, evaluationError } : r))
        );
      }
      addToast(
        'warning',
        evaluationError
          ? `${describeAiError(evaluationError)} Your measured analytics report is unchanged and no score was assigned.`
          : 'AI evaluation failed for an unknown reason. Your measured analytics report is unchanged and no score was assigned.'
      );
      return;
    }
    setReports((prev) => prev.map((r) => (r.id === report.id ? aiReport : r)));
    logActivity(
      `AI evaluation completed for ${report.company}`,
      `Overall score: ${aiReport.overallScore}/100 · Practice readiness: ${aiReport.practiceReadinessScore}%`,
      'report'
    );
    addToast('success', `AI evaluation complete — ${aiReport.overallScore}/100 overall, based on your stored answers.`);
  };

  if (screen === 'landing') {
    return (
      <>
        <LandingScreen
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onAuthenticate={handleAuthenticate}
        />
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  const jobsAppliedCount = savedJobs.filter(
    (j) => j.stage === 'Applied' || j.stage === 'Interview' || j.stage === 'Offer'
  ).length;
  const interviewsDoneCount = reports.length;
  // Only genuinely scored sessions count: analytics-only (AI unavailable) and
  // demo reports never contribute a score.
  const scoredReports = reports.filter(
    (r) => r.evaluationSource === 'ai' || r.evaluationSource === undefined
  );
  const averageScore =
    scoredReports.length > 0
      ? Math.round(scoredReports.reduce((acc, r) => acc + r.overallScore, 0) / scoredReports.length)
      : 0;
  const unreadNotifsCount = notifications.filter((n) => !n.read).length;
  const nextStep = getNextFlowStep();

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#171321] flex flex-col lg:flex-row transition-colors dark:bg-[#0B1026] dark:text-slate-100">
      {/* Desktop Left Sidebar */}
      <aside
        aria-label="Primary sidebar navigation"
        className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between bg-[#0B1026] p-5 text-slate-200 shadow-[4px_0_24px_rgb(11_16_38/0.18)]"
      >
        <div className="space-y-7">
          <div className="flex items-center justify-between px-2">
            <button
              type="button"
              onClick={() => setScreen('dashboard')}
              className="flex items-center gap-2.5 font-display text-xl font-bold tracking-tight text-white"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-400 text-sm font-extrabold text-[#0B1026]">P</span>
              <span>Pathway<span className="block text-[10px] font-semibold uppercase tracking-widest text-amber-300">Pakistan Careers · v1.5.0</span></span>
            </button>
          </div>

          <nav className="space-y-1">
            {SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive =
                screen === item.id ||
                (item.id === 'jobs' && (screen === 'job-title' || screen === 'preferences'));

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScreen(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                    isActive
                      ? 'bg-violet-600 text-white font-semibold shadow-[0_4px_14px_rgb(109_40_217/0.45)]'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'saved-jobs' && savedJobs.length > 0 && (
                    <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-xs text-amber-300 tabular-nums">
                      {savedJobs.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/5 p-4 space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
            Active Target Role
          </p>
          <p className="text-xs font-semibold text-white truncate">
            {targetJobTitle || 'No target role yet'}
          </p>
          <p className="text-[11px] text-slate-300">
            {preferences.location} · {formatPkrMonthly(preferences.minSalary)} – {formatPkrMonthly(preferences.maxSalary)}
          </p>
          <button
            type="button"
            onClick={() => setScreen('job-title')}
            className="text-xs font-semibold text-amber-300 hover:underline"
          >
            Change Role
          </button>
        </div>
      </aside>

      {/* Right Workspace Column */}
      <div className="flex flex-1 flex-col min-w-0 pb-20 lg:pb-0">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#E8E1D5] bg-[#FFFCF7]/95 backdrop-blur-xs px-4 sm:px-8 py-3 dark:border-white/10 dark:bg-[#141B3D]/95">
          <div className="flex items-center gap-4 flex-1 max-w-lg">
            <button
              type="button"
              onClick={() => setScreen('dashboard')}
              className="lg:hidden font-display text-lg font-bold tracking-tight text-slate-900 shrink-0 dark:text-white"
            >
              Pathway
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (globalSearch.trim()) {
                  setScreen('jobs');
                }
              }}
              className="relative flex-1"
            >
              <SearchIcon
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search jobs, companies, skills in Pakistan or remote..."
                aria-label="Global job search"
                className="w-full rounded-lg border border-[#E0D7C8] bg-[#FAF7F2] pl-10 pr-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-600 focus:bg-white focus:ring-2 focus:ring-violet-600/20 transition-colors dark:border-white/15 dark:bg-[#0B1026] dark:text-white"
              />
            </form>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              title={darkMode ? 'Light mode' : 'Dark mode'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-expanded={notifOpen}
                aria-label={`Notifications (${unreadNotifsCount} unread)`}
                className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifsCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-violet-600 px-1 text-[10px] font-bold text-white tabular-nums">
                    {unreadNotifsCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl z-40 dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                    <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                      Notifications
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
                      }
                      className="text-xs font-medium text-violet-700 hover:underline dark:text-violet-300"
                    >
                      Mark all read
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">No notifications yet. Updates about your CV, jobs and interviews will appear here.</p>
                  ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                    {notifications.map((n) => (
                      <li key={n.id} className="py-3">
                        <button
                          type="button"
                          onClick={() => {
                            setNotifications((prev) =>
                              prev.map((item) =>
                                item.id === n.id ? { ...item, read: true } : item
                              )
                            );
                            setNotifOpen(false);
                            setScreen(n.targetScreen);
                          }}
                          className="w-full text-left space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs font-semibold ${
                                n.read
                                  ? 'text-slate-600 dark:text-slate-400'
                                  : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {n.title}
                            </span>
                            <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                              {n.timeAgo}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {n.message}
                          </p>
                        </button>
                      </li>
                    ))}
                  </ul>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setNotifOpen(false);
                setScreen('profile');
              }}
              aria-label={`Open profile for ${user.name}`}
              className="flex items-center gap-2.5 rounded-xl border border-slate-200 p-1 pr-3 hover:bg-slate-50 transition-colors dark:border-slate-800 dark:hover:bg-slate-800"
            >
              {user.avatarUrl ? <img src={user.avatarUrl} alt="" className="h-8 w-8 rounded-lg object-cover" /> : <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-600 text-xs font-bold text-white">{(user.name || 'U').charAt(0).toUpperCase()}</span>}
              <span className="hidden sm:inline text-xs font-semibold text-slate-800 max-w-[110px] truncate dark:text-slate-200">
                {user.name}
              </span>
            </button>
          </div>
        </header>

        {authMode === 'demo' && (
          <div className="bg-amber-100 px-4 py-2 text-center text-xs font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            Demo mode — fictional sample data stored only in this browser. Job results still come from real providers.
          </div>
        )}
        <main
          onClick={() => {
            if (notifOpen) setNotifOpen(false);
          }}
          className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-8 py-6 sm:py-8 space-y-6"
        >
          {FLOW_STEP_SCREENS.includes(screen) && (
            <ProgressStepper
              currentScreen={screen}
              completedSteps={completedSteps}
              onNavigate={(target) => setScreen(target)}
            />
          )}

          {screen === 'dashboard' && (
            <DashboardScreen
              user={user}
              recommendedJobs={jobs.slice(0, 4)}
              userName={user.name}
              targetJobTitle={targetJobTitle}
              cvsCreatedCount={cvsCreatedCount}
              jobsAppliedCount={jobsAppliedCount}
              interviewsDoneCount={interviewsDoneCount}
              averageScore={averageScore}
              cvScore={enhancedCV.score}
              missingKeywordsCount={enhancedCV.missingKeywords?.length || 0}
              savedJobs={savedJobs}
              reports={reports}
              activities={activities}
              completedSteps={completedSteps}
              nextStepScreen={nextStep.screen}
              nextStepLabel={nextStep.label}
              onStartInterviewForJob={(job) => {
                setInterviewContext(contextFromJob(job));
                setScreen('interview');
              }}
              onNavigate={setScreen}
            />
          )}

          {screen === 'job-title' && (
            <JobTitleScreen
              jobTitle={targetJobTitle}
              onSaveAndNext={(newTitle) => {
                setTargetJobTitle(newTitle);
                setUser((prev) => ({ ...prev, headline: newTitle }));
                setInterviewContext((prev) => ({ ...prev, jobTitle: newTitle }));
                setCompletedSteps((prev) => ({ ...prev, 'job-title': true }));
                logActivity(`Set Target Role to ${newTitle}`, 'Step 1 completed', 'cv');
                addToast('success', `Target role updated to "${newTitle}".`);
                setScreen('cv');
              }}
            />
          )}

          {(screen === 'cv' || screen === 'analyzer') && (
            <CVScreen
              targetJobTitle={targetJobTitle}
              enhancedCV={enhancedCV}
              onUpdateEnhancedCV={(res) => {
                setEnhancedCV(res);
                setCvsCreatedCount((c) => c + 1);
                setCompletedSteps((prev) => ({ ...prev, cv: true }));
                logActivity(
                  `Enhanced CV for ${targetJobTitle}`,
                  `ATS alignment score: ${res.score}/100`,
                  'cv'
                );
              }}
              builderData={builderData}
              onUpdateBuilderData={(data) => {
                setBuilderData(data);
                setCompletedSteps((prev) => ({ ...prev, cv: true }));
              }}
              onContinueToPreferences={() => {
                setCompletedSteps((prev) => ({ ...prev, cv: true }));
                setScreen('preferences');
              }}
              cvVersions={cvVersions}
              onSaveCVVersion={(version: SavedCVVersion) => setCvVersions((prev) => {
                const exists = prev.some((v) => v.id === version.id);
                return exists ? prev.map((v) => (v.id === version.id ? version : v)) : [version, ...prev];
              })}
              onDeleteCVVersion={(id: string) => setCvVersions((prev) => prev.filter((v) => v.id !== id))}
              onToast={addToast}
            />
          )}

          {screen === 'preferences' && (
            <PreferencesScreen
              targetJobTitle={targetJobTitle}
              preferences={preferences}
              onSaveAndSearchJobs={(prefs) => {
                setPreferences(prefs);
                setCompletedSteps((prev) => ({ ...prev, preferences: true, jobs: true }));
                logActivity(
                  `Updated Job Preferences`,
                  `${prefs.employmentType} · ${prefs.remoteMode} · ${prefs.location} · ${formatPkrMonthly(prefs.minSalary)} – ${formatPkrMonthly(prefs.maxSalary)}`,
                  'jobs'
                );
                setScreen('jobs');
                void fetchMatchedJobs(targetJobTitle, prefs);
              }}
            />
          )}

          {screen === 'jobs' && (
            <JobsScreen
              targetJobTitle={targetJobTitle}
              preferences={preferences}
              jobs={jobs}
              savedJobs={savedJobs}
              isLoading={isLoadingJobs}
              jobsError={jobsError}
              globalSearchQuery={globalSearch}
              onRefreshJobs={() => void fetchMatchedJobs(targetJobTitle, preferences)}
              onSetJobStage={(job, stage) => {
                setSavedJobs((prev) => {
                  const exists = prev.find(
                    (s) => s.id === job.id || (s.company === job.company && s.title === job.title)
                  );
                  const now = new Date().toISOString();
                  if (exists) {
                    return prev.map((s) => (s.id === exists.id ? { ...s, stage, appliedAt: stage === 'Applied' && !s.appliedAt ? now : s.appliedAt, stageHistory: [...(s.stageHistory || []), { stage, at: now }] } : s));
                  }
                  return [{ ...job, stage, savedAt: now, appliedAt: stage === 'Applied' ? now : undefined, stageHistory: [{ stage, at: now }] }, ...prev];
                });
                setCompletedSteps((prev) => ({ ...prev, jobs: true }));
                logActivity(
                  `Updated ${job.title} to ${stage}`,
                  `${job.company} · ${job.source}`,
                  'saved-jobs'
                );
                addToast('success', `"${job.title}" saved under ${stage}.`);
              }}
              onNavigate={setScreen}
            />
          )}

          {screen === 'saved-jobs' && (
            <SavedJobsScreen
              savedJobs={savedJobs}
              onChangeStage={(jobId: string, nextStage: SavedJobStage) => {
                const now = new Date().toISOString();
                setSavedJobs((prev) =>
                  prev.map((j) => (j.id === jobId ? { ...j, stage: nextStage, appliedAt: nextStage === 'Applied' && !j.appliedAt ? now : j.appliedAt, stageHistory: [...(j.stageHistory || []), { stage: nextStage, at: now }] } : j))
                );
                addToast('info', `Moved application to ${nextStage}.`);
              }}
              onRemoveSavedJob={(jobId: string) => {
                setSavedJobs((prev) => prev.filter((j) => j.id !== jobId));
                addToast('info', 'Removed job from tracker.');
              }}
              onStartInterviewForJob={(job: SavedJob) => {
                setInterviewContext(contextFromJob(job));
                setScreen('interview');
                addToast('info', `Mock interview setup for ${job.company} — choose the round, difficulty and length.`);
              }}
              onNavigate={setScreen}
            />
          )}

          {screen === 'interview' && (
            <MockInterviewScreen
              candidateName={user.name}
              candidateLocation={user.location || preferences.location || undefined}
              jobTitle={interviewContext.jobTitle || targetJobTitle || 'your target role'}
              company={interviewContext.company || 'the hiring team'}
              jobDescription={interviewContext.jobDescription || undefined}
              jobSkills={interviewContext.jobSkills.length ? interviewContext.jobSkills : undefined}
              salaryExpectationPkr={preferences.minSalary > 0 ? preferences.minSalary : undefined}
              cvSummary={buildCvSummary(enhancedCV, builderData)}
              onFinishInterview={(payload) => {
                void handleFinishInterview(payload).finally(() => setIsEvaluatingInterview(false));
              }}
              onToast={addToast}
            />
          )}

          {screen === 'report' && (
            <ReportScreen
              reports={reports}
              activeReportId={activeReportId}
              onDeleteReport={(id: string) => { setReports((prev) => prev.filter((r) => r.id !== id)); addToast('info', 'Interview report deleted.'); }}
              isEvaluating={isEvaluatingInterview}
              isRetryingEvaluation={isRetryingEvaluation}
              onRetryEvaluation={(report) => void handleRetryEvaluation(report)}
              onNavigate={setScreen}
              onToast={addToast}
            />
          )}


          {screen === 'salary' && (
            <SalaryInsightsScreen
              targetJobTitle={targetJobTitle}
              preferences={preferences}
              skills={[...(builderData.skills || []), ...(enhancedCV.enhancedSkills || []), ...(user.skills || [])]}
              onToast={addToast}
            />
          )}

          {screen === 'reports' && (
            <ReportsHistoryScreen
              reports={reports}
              onOpenReport={(report) => { setActiveReportId(report.id); setScreen('report'); }}
              onDeleteReport={(id) => { setReports((prev) => prev.filter((r) => r.id !== id)); addToast('info', 'Interview report deleted.'); }}
              onNavigate={setScreen}
            />
          )}

          {screen === 'settings' && (
            <SettingsScreen
              user={user}
              authMode={authMode}
              onToast={addToast}
              darkMode={darkMode}
              onToggleDark={() => setDarkMode((d) => !d)}
              onLogout={async () => {
                if (authMode === 'user') await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
                setAuthMode('anonymous'); setScreen('landing'); addToast('info', 'Signed out.');
              }}
              onDeleteAccount={async () => {
                if (authMode === 'demo') { localStorage.removeItem(STORAGE_KEY); setAuthMode('anonymous'); setScreen('landing'); return; }
                const res = await fetch('/api/account', { method: 'DELETE', credentials: 'same-origin' });
                if (res.ok) { setAuthMode('anonymous'); setScreen('landing'); addToast('success', 'Account and saved data deleted.'); }
                else addToast('warning', 'Could not delete account. Please try again.');
              }}
            />
          )}

          {screen === 'profile' && (
            <ProfileScreen
              user={user}
              authMode={authMode}
              onToast={addToast}
              darkMode={darkMode}
              onToggleDarkMode={() => setDarkMode((d) => !d)}
              onUpdateUser={(updated) => {
                setUser(updated);
                setTargetJobTitle(updated.headline);
                addToast('success', 'Profile settings saved.');
              }}
              onResetWorkspace={() => {
                if (authMode === 'demo') {
                  localStorage.removeItem(STORAGE_KEY);
                  setUser(DEFAULT_USER); setTargetJobTitle('Frontend Developer');
                  setEnhancedCV(INITIAL_ENHANCED_CV); setBuilderData(INITIAL_CV_BUILDER);
                  setPreferences(INITIAL_PREFERENCES); setJobs([]); setSavedJobs(INITIAL_SAVED_JOBS);
                  setReports(INITIAL_REPORTS); setActivities(INITIAL_ACTIVITIES);
                  setNotifications(INITIAL_NOTIFICATIONS); setCvsCreatedCount(2);
                  addToast('info', 'Demo workspace reset to fictional sample data.');
                } else {
                  setEnhancedCV(EMPTY_ENHANCED_CV); setBuilderData({ ...EMPTY_CV_BUILDER, personal: { ...EMPTY_CV_BUILDER.personal, fullName: user.name, email: user.email } });
                  setPreferences(EMPTY_PREFERENCES); setJobs([]); setSavedJobs([]); setReports([]);
                  setActivities([]); setNotifications([]); setCvsCreatedCount(0);
                  addToast('info', 'Workspace data cleared. Your account remains active.');
                }
              }}
              onDeleteAccount={async () => {
                if (authMode === 'demo') { localStorage.removeItem(STORAGE_KEY); setAuthMode('anonymous'); setScreen('landing'); return; }
                const res = await fetch('/api/account', { method: 'DELETE', credentials: 'same-origin' });
                if (res.ok) { setAuthMode('anonymous'); setScreen('landing'); addToast('success', 'Account and saved data deleted.'); }
                else addToast('warning', 'Could not delete account. Please try again.');
              }}
              onSignOut={async () => {
                if (authMode === 'user') await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
                setAuthMode('anonymous');
                setScreen('landing');
                addToast('info', 'Signed out.');
              }}
            />
          )}
          <footer className="pt-4 text-center text-[11px] text-slate-400">Pathway {PATHWAY_VERSION} · AI practice estimates only — never a hiring guarantee.</footer>
        </main>
      </div>

      {/* Mobile Collapsible Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex lg:hidden items-center justify-around bg-[#0B1026]/97 backdrop-blur-xs px-1 py-1.5 text-slate-300"
      >
        {SIDEBAR_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            screen === item.id ||
            (item.id === 'jobs' && (screen === 'job-title' || screen === 'preferences'));

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setScreen(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center rounded-lg px-2 py-1 min-w-[44px] min-h-[44px] text-[10px] font-medium transition-colors ${
                isActive
                  ? 'bg-violet-600 text-white font-semibold'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="mt-0.5 truncate max-w-[52px]">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
