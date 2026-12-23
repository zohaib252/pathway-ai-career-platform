/**
 * Shared TypeScript interfaces for the Pathway Career Development Platform.
 * Keeping all data structures in one well-commented file helps beginners
 * trace how data moves between the UI, voice recorder, and backend API.
 */

export type ScreenId =
  | 'landing'
  | 'dashboard'
  | 'job-title'
  | 'cv'
  | 'preferences'
  | 'jobs'
  | 'saved-jobs'
  | 'interview'
  | 'report'
  | 'profile'
  | 'analyzer'
  | 'salary'
  | 'reports'
  | 'settings';

export type SavedJobStage = 'Saved' | 'Applied' | 'Interview' | 'Offer';

export type CVTemplateId = 'modern' | 'minimal' | 'executive' | 'technical' | 'graduate';

export type InterviewMode = 'Easy' | 'Normal' | 'Hard';

/**
 * Structured AI error contract returned by the server:
 * `{ error, code, aiStatus, action, fallback }`. The UI always shows the
 * specific reason + action instead of a generic "AI unavailable".
 */
export type AiErrorCode =
  | 'AI_KEY_MISSING'
  | 'AI_KEY_INVALID'
  | 'AI_QUOTA'
  | 'AI_MODEL_UNAVAILABLE'
  | 'AI_NETWORK'
  | 'AI_UNKNOWN';

/** Normalised AI error, safe to store on a saved report (all JSON values). */
export interface AiErrorInfo {
  code: AiErrorCode;
  /** Human-readable reason from the server `error` field. */
  message: string;
  /** What the user should do next, from the server `action` field. */
  action: string;
  /** Server-reported AI status, e.g. 'configured' | 'missing'. */
  aiStatus?: string;
  /** Whether an offline/measured fallback was used instead. */
  fallback?: boolean;
  /** ISO timestamp of when this error was recorded (for stored reports). */
  at?: string;
}

/** GET /api/health contract. */
export interface AiHealth {
  ok: boolean;
  aiConfigured: boolean;
  aiStatus: 'configured' | 'missing';
}

export type InterviewOrbState = 'idle' | 'speaking' | 'listening' | 'thinking';

export type InterviewPhase =
  | 'greeting'
  | 'intro'
  | 'cv-deep-dive'
  | 'technical'
  | 'behavioral'
  | 'situational'
  | 'candidate-questions'
  | 'closing';

/** Which kind of interview round the candidate is practising. */
export type InterviewRound = 'HR' | 'Technical' | 'Behavioural' | 'Full';

/** Session length; maps to 5 / 7 / 10 planned questions (see shared/interview). */
export type InterviewLength = 'Short' | 'Standard' | 'Long';

/** One planned question slot in an interview (greeting/closing excluded). */
export interface InterviewPlanItem {
  phase: InterviewPhase;
  label: string;
}

/** Candidate's chosen interview setup. questionCount excludes greeting/closing. */
export interface InterviewConfig {
  round: InterviewRound;
  length: InterviewLength;
  mode: InterviewMode;
  questionCount: number;
}

export interface VoicePersonaOption {
  id: string;
  label: string;
  gender: 'female' | 'male';
  accent: 'PK' | 'UK';
  geminiVoice: 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
  langPrefix: string;
  pitch: number;
  rate: number;
}

export interface UserProfile {
  name: string;
  email: string;
  headline: string;
  location: string;
  avatarUrl: string;
  phone?: string;
  education?: string;
  experience?: string;
  skills?: string[];
  certifications?: string[];
  careerInterests?: string[];
}

export interface CVBuilderData {
  personal: {
    fullName: string;
    email: string;
    phone: string;
    location: string;
    website: string;
    linkedin?: string;
    github?: string;
    summary: string;
  };
  education: Array<{
    id: string;
    school: string;
    degree: string;
    year: string;
    field?: string;
    achievements?: string;
  }>;
  skills: string[];
  experience: Array<{
    id: string;
    company: string;
    role: string;
    period: string;
    highlights: string;
  }>;
  projects: Array<{
    id: string;
    name: string;
    techStack: string;
    outcome: string;
    role?: string;
    link?: string;
  }>;
  certifications?: Array<{ id: string; name: string; issuer: string; year: string }>;
  additional?: { courses: string; awards: string; publications: string; volunteer: string; languages: string; softSkills: string };
  sectionOrder?: string[];
}
export interface SavedCVVersion {
  id: string; name: string; targetRole: string; templateId: CVTemplateId;
  builderData: CVBuilderData; createdAt: string; updatedAt: string;
}

export interface EnhancedCVResult {
  score: number;
  candidateName: string;
  contactLine: string;
  originalText: string;
  enhancedSummary: string;
  enhancedExperience: string[];
  enhancedSkills: string[];
  missingKeywords: string[];
  suggestions: Array<{
    category: string;
    issue: string;
    fix: string;
  }>;
  updatedAt: string;
  analysisSource?: 'ai' | 'demo' | 'empty';
}

export interface JobPreferences {
  employmentType: 'Full-time' | 'Part-time' | 'Internship';
  /** Expected minimum salary, MONTHLY PKR (not annual, not USD). */
  minSalary: number;
  /** Expected maximum/target salary, MONTHLY PKR. */
  maxSalary: number;
  /** Preferred location, e.g. "Lahore, Pakistan" or "Remote - Pakistan". */
  location: string;
  remoteMode: 'Remote' | 'Hybrid' | 'On-site';
  experienceLevel?: string;
  industry?: string;
  countries?: string[];
  skills?: string[];
}

export interface JobListing {
  id: string;
  providerId?: string;
  postedAt?: string;
  description?: string;
  match?: {
    score: number;
    matchedSkills: string[];
    missingSkills: string[];
    breakdown: {
      requiredSkills: number;
      preferredSkills: number;
      titleRelevance: number;
      locationWorkMode: number;
      employmentType: number;
    };
  };
  company: string;
  title: string;
  location: string;
  workMode: string;
  employmentType: string;
  /** Display string, already PKR-formatted, e.g. "approx. PKR 1,866,667 / month (from $80k/year)" or "Salary not disclosed". */
  salaryRange: string;
  /** Disclosed minimum converted to approximate MONTHLY PKR; null when the provider did not disclose a salary. */
  minMonthlyPkr: number | null;
  /** False when the provider did not disclose a salary (never invented). */
  salaryDisclosed: boolean;
  source: string;
  postedAgo: string;
  summary: string;
  keySkills: string[];
  applyUrl: string;
  country?: string;
  level?: string;
  retrievedAt?: string;
}

export interface SavedJob extends JobListing {
  stage: SavedJobStage;
  savedAt: string;
  appliedAt?: string;
  stageHistory?: Array<{ stage: SavedJobStage; at: string }>;
}

/**
 * 5-dimension answer & interview scoring rubric.
 */
export interface AnswerRubricScores {
  relevance: number;
  clarity: number;
  structure: number;
  confidence: number;
  examples: number;
}

/**
 * Speech delivery metrics calculated from transcript + recording duration.
 */
export interface AnswerDeliveryMetrics {
  wordCount: number;
  durationSec: number;
  wpm: number;
  paceLabel: 'Too Slow' | 'Ideal Pace' | 'Slightly Fast' | 'Too Fast' | 'No Speech';
  lengthStatus: 'Too Short' | 'Balanced' | 'Too Long';
  fillerCount: number;
  fillerWordsFound: string[];
  /** Measured pause time in seconds, when actually recorded (never estimated). */
  pauseSec?: number;
}

/**
 * One completed exchange in a realistic multi-turn HR interview.
 */
export interface InterviewTurnRecord {
  id: string;
  phase: InterviewPhase;
  phaseLabel: string;
  isFollowUp: boolean;
  /** Topic this question probed (absent on older saved turns). */
  topic?: string;
  /** True when this was an adaptive counter-question based on the previous answer. */
  isCounterQuestion?: boolean;
  /** Why the counter-question was asked, when the server provided it. */
  counterReason?: string;
  interviewerReaction?: string;
  question: string;
  answer: string;
  skipped: boolean;
  delivery: AnswerDeliveryMetrics;
}

export interface InterviewReport {
  id: string;
  jobTitle: string;
  company: string;
  mode: InterviewMode;
  /** Round practised in this session (absent on older/demo reports). */
  round?: InterviewRound;
  /** Name of the AI practice interviewer persona used, e.g. "Mahnoor". */
  interviewerName?: string;
  /** Interviewer role for the round, e.g. "HR Manager". */
  interviewerRole?: string;
  createdAt: string;
  timestampMs: number;
  overallScore: number;
  practiceReadinessScore: number;
  evaluationSource?: 'ai' | 'local-estimate' | 'demo';
  /**
   * Why AI evaluation failed for an analytics-only report (specific code,
   * reason and action). Absent on AI-evaluated and older saved reports;
   * updated in place when a retry fails again.
   */
  evaluationError?: AiErrorInfo;
  /** Context snapshot kept so "Retry AI evaluation" assesses the same material. */
  evaluationContext?: {
    context?: {
      jobTitle?: string;
      company?: string;
      jobDescription?: string;
      jobSkills?: string[];
      location?: string;
      salaryRange?: string;
    };
    cvSummary?: string;
    candidateLocation?: string;
    salaryExpectationPkr?: number;
  };
  readinessLabel: string;
  overallSummary: string;
  rubric: AnswerRubricScores;
  speechSummary: {
    averageWpm: number;
    totalFillerWords: number;
    topFillers: string[];
    deliveryAdvice: string;
  };
  strengths: string[];
  weaknesses: string[];
  questionFeedback: Array<{
    phaseLabel: string;
    question: string;
    userAnswer: string;
    score: number;
    rubric: AnswerRubricScores;
    wpm: number;
    fillerCount: number;
    lengthStatus: string;
    feedback: string;
    sampleStrongAnswer: string;
    /** Evidence quoted/derived from the candidate's actual answer (no invented metrics). */
    evidence?: string;
    /** Topic probed by this question, when known. */
    topic?: string;
    /** True when this question was a counter-question based on the previous answer. */
    isCounterQuestion?: boolean;
  }>;
  improvementTips: string[];
  /** Actual recorded turns, kept so the candidate can retry/review real answers. */
  turns?: InterviewTurnRecord[];
}

export interface ActivityItem {
  id: string;
  title: string;
  detail: string;
  timestamp: string;
  targetScreen: ScreenId;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  timeAgo: string;
  read: boolean;
  targetScreen: ScreenId;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'warning' | 'info';
  text: string;
}
