/**
 * Demo data for Pathway. IMPORTANT: DEMO_* / INITIAL_* values below are
 * fictional, Pakistan-based sample content (demo person "Ayesha Khan" in
 * Lahore, fictional demo companies/university, monthly PKR preferences)
 * and must only load after the explicit "Continue with Demo Data" action,
 * which shows the demo banner. A real new user starts from EMPTY_*.
 * Jobs are never sampled here: normal job results come from real providers,
 * so INITIAL_SAVED_JOBS is intentionally empty.
 */

import {
  ActivityItem,
  CVBuilderData,
  EnhancedCVResult,
  InterviewMode,
  InterviewPhase,
  InterviewReport,
  InterviewTurnRecord,
  JobPreferences,
  NotificationItem,
  SavedJob,
  UserProfile,
} from '../types';
import {
  buildLocalNextTurn as buildSharedLocalNextTurn,
  buildOpeningGreeting as buildSharedOpeningGreeting,
  getInterviewerRole,
  type LocalNextTurnResult,
} from '../shared/interview';

/** Adaptive counter-question helpers, re-exported for legacy import paths. */
export {
  analyzeAnswerSignals,
  buildCounterQuestion,
  buildOfflineCounterQuestion,
  coveredTopicsFromHistory,
  decideCounterQuestion,
  deriveTopic,
  extractAnswerKeywords,
  getCoveredTopics,
  getFollowUpDepth,
  getProbedTopics,
} from '../shared/interview';
export type {
  AnswerSignals,
  CounterQuestionCategory,
  CounterQuestionDecision,
  CounterQuestionReason,
  LocalNextTurnResult,
} from '../shared/interview';

export const HERO_IMAGE_PATH = '/src/assets/images/hero_career_workspace_1793275763979.jpg';
export const AVATAR_IMAGE_PATH = '/src/assets/images/avatar_user_profile_1793275763349.jpg';

export const DEFAULT_USER: UserProfile = {
  name: 'Ayesha Khan (Demo)',
  email: 'ayesha.demo@example.pk',
  headline: 'Frontend Developer',
  location: 'Lahore, Pakistan',
  avatarUrl: AVATAR_IMAGE_PATH,
};

export const SAMPLE_RAW_CV = `Ayesha Khan (Demo)
ayesha.demo@example.pk | +92 300 0000000 | Lahore, Pakistan | linkedin.com/in/ayesha-demo | github.com/ayesha-demo

Summary
Frontend developer with 3 years of experience building web apps in React and JavaScript. Responsible for dashboard UI, bug fixes, and working with product teams.

Experience
Frontend Engineer — DemoSoft Lahore, fictional demo company (2023 – Present)
- Worked on customer analytics dashboard using React and TypeScript.
- Helped reduce page load times and fixed mobile layout issues.
- Collaborated with product managers and designers on new features.

Web Developer — PixelWorks Demo Studio, fictional demo company (2021 – 2023)
- Built responsive websites for 12+ small business clients.
- Maintained shared CSS components and improved form conversion.

Projects
PulseBoard UI Kit — Lead Frontend Developer (React, TypeScript, Tailwind CSS)
- Open-source library of 24 keyboard-accessible dashboard components. github.com/ayesha-demo/pulseboard

Education
BS Computer Science — Lahore Demo Institute of Technology, fictional demo university (2017 – 2021)
- Final-year project on accessible dashboard design.

Certifications
React Fundamentals (demo course) — Demo Learning Platform, fictional (2024)

Skills
React, JavaScript, TypeScript, HTML, CSS, Tailwind CSS, Git, UI Design Basics

Languages: English, Urdu`;

export const INITIAL_ENHANCED_CV: EnhancedCVResult = {
  score: 88,
  candidateName: 'Ayesha Khan (Demo)',
  contactLine: 'ayesha.demo@example.pk · +92 300 0000000 · Lahore, Pakistan · github.com/ayesha-demo',
  originalText: SAMPLE_RAW_CV,
  enhancedSummary:
    'Frontend Developer based in Lahore, Pakistan with 3+ years of experience architecting accessible, high-throughput React and TypeScript SaaS interfaces. Proven track record of cutting core dashboard load latency by 38% and shipping reusable design-system primitives.',
  enhancedExperience: [
    'Architected modular React 19 + TypeScript analytics views at DemoSoft Lahore (fictional demo company) serving 18,000+ weekly active B2B users.',
    'Reduced initial dashboard Largest Contentful Paint (LCP) by 38% via route code-splitting, virtualized tables, and memoized chart selectors.',
    'Partnered with product design to ship 28 WCAG AA accessible UI components, reducing feature delivery cycle time by 25%.',
    'Delivered 12+ responsive web applications at PixelWorks Demo Studio (fictional demo company), lifting mobile lead-form completion rates from 2.9% to 4.6%.',
  ],
  enhancedSkills: [
    'React',
    'TypeScript',
    'Tailwind CSS',
    'Next.js & Vite',
    'Web Accessibility (WCAG AA)',
    'Performance Optimization',
    'REST & GraphQL APIs',
    'Design Systems',
  ],
  missingKeywords: [
    'Playwright / Automated E2E Testing',
    'CI/CD Pipelines (GitHub Actions)',
    'State Machines / Caching (TanStack Query)',
    'Core Web Vitals Telemetry',
  ],
  suggestions: [
    {
      category: 'Quantified Impact',
      issue: 'Original bullets used passive phrases like "Worked on" and "Helped reduce" without numbers.',
      fix: 'Replaced passive phrasing with strong action verbs ("Architected", "Reduced") and concrete metrics.',
    },
    {
      category: 'Missing Target-Job Keywords',
      issue: 'Lacked testing and CI/CD keywords commonly screened for Senior/Mid Frontend roles.',
      fix: 'Highlighted missing technical keywords above so you can weave authentic testing experience into your bullets.',
    },
    {
      category: 'ATS Role Alignment',
      issue: 'Generic summary missed modern SaaS keywords like accessibility and design systems.',
      fix: 'Tailored the opening summary directly to Frontend Developer hiring rubrics in Pakistan.',
    },
  ],
  updatedAt: 'Demo data',
  analysisSource: 'demo',
};

export const INITIAL_CV_BUILDER: CVBuilderData = {
  personal: {
    fullName: 'Ayesha Khan (Demo)',
    email: 'ayesha.demo@example.pk',
    phone: '+92 300 0000000',
    location: 'Lahore, Pakistan',
    website: 'ayesha-demo.example.pk',
    linkedin: 'linkedin.com/in/ayesha-demo',
    github: 'github.com/ayesha-demo',
    summary:
      'Product-focused Frontend Developer with 3+ years of experience crafting clean, accessible React and TypeScript web applications that turn complex workflows into intuitive user experiences.',
  },
  education: [
    {
      id: 'edu-1',
      school: 'Lahore Demo Institute of Technology (fictional demo university)',
      degree: 'BS',
      field: 'Computer Science',
      year: '2017 – 2021',
      achievements: 'Final-year project on accessible dashboard design (demo).',
    },
  ],
  skills: ['React', 'TypeScript', 'Tailwind CSS', 'JavaScript (ES2023)', 'REST APIs', 'Accessibility', 'UI Design Basics', 'Git'],
  experience: [
    {
      id: 'exp-1',
      company: 'DemoSoft Lahore (fictional demo company)',
      role: 'Frontend Engineer',
      period: '2023 – Present',
      highlights:
        'Built real-time reporting dashboards in React and TypeScript for 18k+ weekly users.\nCut bundle size by 34% and improved Lighthouse accessibility score to 98.\nCollaborated closely with design and backend teams across bi-weekly product releases.',
    },
    {
      id: 'exp-2',
      company: 'PixelWorks Demo Studio (fictional demo company)',
      role: 'Web Developer',
      period: '2021 – 2023',
      highlights:
        'Developed 12+ responsive marketing sites and client portals with semantic HTML, CSS, and JS.\nStandardized form validation patterns that increased customer inquiry submissions by 40%.',
    },
  ],
  projects: [
    {
      id: 'proj-1',
      name: 'PulseBoard UI Kit',
      techStack: 'React, TypeScript, Tailwind CSS',
      outcome: 'Open-source library of 24 keyboard-accessible dashboard components with 650+ GitHub stars.',
      role: 'Lead Frontend Developer',
      link: 'github.com/ayesha-demo/pulseboard',
    },
  ],
  certifications: [
    {
      id: 'cert-1',
      name: 'React Fundamentals (demo course)',
      issuer: 'Demo Learning Platform (fictional)',
      year: '2024',
    },
  ],
  additional: {
    courses: 'Web Accessibility Basics (demo course)',
    awards: '',
    publications: '',
    volunteer: 'Mentored junior students in a demo coding club (fictional).',
    languages: 'English, Urdu',
    softSkills: 'Communication, Teamwork, Mentoring',
  },
  sectionOrder: ['summary', 'skills', 'experience', 'projects', 'education', 'certifications', 'additional'],
};

export const INITIAL_PREFERENCES: JobPreferences = {
  employmentType: 'Full-time',
  // Monthly PKR (demo preference band for Lahore).
  minSalary: 60000,
  maxSalary: 150000,
  location: 'Lahore, Pakistan',
  remoteMode: 'Hybrid',
};

export const INITIAL_SAVED_JOBS: SavedJob[] = [];

/**
 * Ordered interview phases for the legacy Full-round flow.
 * Kept for backward compatibility; new code should use
 * getInterviewPlan(round, length) from src/shared/interview.
 */
export const INTERVIEW_PHASE_ORDER: Array<{
  phase: InterviewPhase;
  label: string;
}> = [
  { phase: 'greeting', label: 'Warm Greeting & Icebreaker' },
  { phase: 'intro', label: 'Tell Me About Yourself' },
  { phase: 'cv-deep-dive', label: 'CV & Experience Deep-Dive' },
  { phase: 'technical', label: 'Role-Specific Technical' },
  { phase: 'behavioral', label: 'Behavioral (STAR)' },
  { phase: 'situational', label: 'Situational Problem-Solving' },
  { phase: 'candidate-questions', label: 'Your Questions for Us' },
];

/**
 * Legacy wrapper kept for existing imports. Delegates to the shared
 * interview core (Full round, Standard length) so there is one
 * implementation of the greeting logic.
 */
export function buildOpeningGreeting(
  candidateName: string,
  interviewerFirstName: string,
  jobTitle: string,
  company: string,
  mode: InterviewMode
): { reaction: string; question: string } {
  return buildSharedOpeningGreeting({
    candidateName,
    interviewerName: interviewerFirstName,
    interviewerRole: getInterviewerRole('Full'),
    jobTitle,
    company,
    round: 'Full',
    mode,
    questionCount: 7,
  });
}

/**
 * Legacy wrapper kept for existing imports. Delegates to the shared
 * interview core using the legacy phase order as the plan (greeting
 * excluded), so follow-up and closing behaviour stay in one place.
 */
export function buildLocalNextTurn(params: {
  candidateName: string;
  jobTitle: string;
  company: string;
  mode: InterviewMode;
  cvSummary: string;
  history: InterviewTurnRecord[];
}): LocalNextTurnResult {
  return buildSharedLocalNextTurn({
    candidateName: params.candidateName,
    interviewerName: 'Interviewer',
    interviewerRole: getInterviewerRole('Full'),
    jobTitle: params.jobTitle,
    company: params.company,
    mode: params.mode,
    round: 'Full',
    cvSummary: params.cvSummary,
    plan: INTERVIEW_PHASE_ORDER.filter((item) => item.phase !== 'greeting'),
    history: params.history,
  });
}

/**
 * Seeded historical interview reports so users immediately see progress over time
 * on both the Dashboard and Final Report score history charts!
 */
export const INITIAL_REPORTS: InterviewReport[] = [
  {
    id: 'rep-seed-3',
    jobTitle: 'Frontend Developer',
    company: 'DemoSoft Lahore (fictional demo company)',
    mode: 'Normal',
    createdAt: 'Oct 28, 2026',
    timestampMs: 1793180000000,
    overallScore: 85,
    practiceReadinessScore: 84,
    evaluationSource: 'demo',
    readinessLabel: 'Strong Readiness',
    overallSummary:
      'You communicated complex frontend architecture trade-offs with calm structure, natural pacing (136 WPM), and concrete metrics. Tightening the closing result on cross-functional disagreement stories will push you into top-decile readiness.',
    rubric: {
      relevance: 89,
      clarity: 86,
      structure: 83,
      confidence: 84,
      examples: 85,
    },
    speechSummary: {
      averageWpm: 136,
      totalFillerWords: 2,
      topFillers: ['um (2×)'],
      deliveryAdvice:
        'Great conversational cadence at 136 WPM with minimal filler words. Keep pausing briefly before stating key metrics.',
    },
    strengths: [
      'Quantified real business and performance metrics (38% LCP reduction) naturally.',
      'Clear, methodical explanation of browser profiling and component memoization.',
      'Composed 136 WPM speaking tempo with very low filler-word usage.',
    ],
    weaknesses: [
      'Behavioral disagreement story spent slightly too long on setup before explaining your resolution.',
      'Could tie your closing candidate question more directly to the demo payments dashboard.',
    ],
    questionFeedback: [
      {
        phaseLabel: 'Tell Me About Yourself',
        question:
          'Could you tell me a bit about yourself and what led you toward pursuing this Frontend Developer role?',
        userAnswer:
          'Over the past three years at DemoSoft Lahore and PixelWorks Demo Studio (fictional demo companies), I have focused on turning dense analytics workflows into fast, keyboard-accessible React and TypeScript interfaces for 18,000 weekly users.',
        score: 88,
        rubric: { relevance: 90, clarity: 89, structure: 86, confidence: 88, examples: 86 },
        wpm: 134,
        fillerCount: 0,
        lengthStatus: 'Balanced',
        feedback: 'Strong concise hook connecting past scope directly to the target seat.',
        sampleStrongAnswer:
          'I am a Frontend Developer in Lahore with 3+ years building high-volume React & TypeScript web apps. Most recently at DemoSoft Lahore (a fictional demo company), I led UI performance and accessibility across an 18k-user dashboard, cutting LCP by 38%.',
      },
      {
        phaseLabel: 'CV & Experience Deep-Dive',
        question:
          'Which recent project on your CV are you most proud of, and what concrete impact did your work have?',
        userAnswer:
          'At DemoSoft Lahore (fictional demo company) our reporting table lagged with 10,000 rows. I profiled re-renders, introduced row virtualization and memoized selectors, and cut load time by 38%.',
        score: 91,
        rubric: { relevance: 94, clarity: 90, structure: 89, confidence: 90, examples: 92 },
        wpm: 140,
        fillerCount: 1,
        lengthStatus: 'Balanced',
        feedback: 'Crisp problem framing, clear personal ownership, and memorable numbers.',
        sampleStrongAnswer:
          'When enterprise accounts hit 10k-row lag in our main analytics view, I profiled flamegraphs, implemented virtualized rows + selector memoization, and cut LCP by 38%—eliminating support escalations on large exports.',
      },
      {
        phaseLabel: 'Behavioral (STAR)',
        question:
          'Tell me about a time you disagreed with a teammate or PM on how a feature should be built.',
        userAnswer:
          'Um, a stakeholder wanted three modal popups during onboarding. I proposed an inline progress checklist instead so new users could explore immediately without friction.',
        score: 77,
        rubric: { relevance: 83, clarity: 79, structure: 74, confidence: 75, examples: 76 },
        wpm: 133,
        fillerCount: 1,
        lengthStatus: 'Balanced',
        feedback: 'Great product instinct! Add how you validated the alternative with a quick metric or A/B readout.',
        sampleStrongAnswer:
          'When three onboarding modals were proposed, I worried about drop-off. I prototyped a non-blocking inline checklist in 30 minutes, aligned with our PM on activation rate as the shared metric, and lifted first-day completion by 19%.',
      },
    ],
    improvementTips: [
      'Keep initial context setup under 25 seconds so 70% of your answer highlights your actions and outcome.',
      'Close every behavioral STAR story with one concrete before-and-after metric.',
      'Prepare two tailored questions about team engineering rituals for the closing phase.',
      'Try one session in Hard Mode to practice handling rapid follow-up probes.',
    ],
  },
  {
    id: 'rep-seed-2',
    jobTitle: 'Senior Frontend Developer',
    company: 'DataBridge Demo, Karachi (fictional demo company)',
    mode: 'Normal',
    createdAt: 'Oct 23, 2026',
    timestampMs: 1792750000000,
    overallScore: 76,
    practiceReadinessScore: 74,
    evaluationSource: 'demo',
    readinessLabel: 'Good Foundation',
    overallSummary:
      'Solid technical accuracy on React state architecture, though rapid speaking speed (168 WPM) and 5 filler words slightly softened executive presence.',
    rubric: {
      relevance: 82,
      clarity: 74,
      structure: 75,
      confidence: 72,
      examples: 77,
    },
    speechSummary: {
      averageWpm: 168,
      totalFillerWords: 5,
      topFillers: ['like (3×)', 'um (2×)'],
      deliveryAdvice: 'Slow down slightly when explaining technical trade-offs to avoid rushing key points.',
    },
    strengths: [
      'Deep familiarity with design-system tokens and keyboard accessibility.',
      'Honest reflection on past architecture trade-offs.',
    ],
    weaknesses: [
      'Spoke at 168 WPM during technical questions.',
      'Used 5 filler words when transitioning between points.',
    ],
    questionFeedback: [
      {
        phaseLabel: 'Role-Specific Technical',
        question: 'How do you keep complex workspace interfaces responsive at 60fps?',
        userAnswer:
          'I isolate frequently updating state closer to leaf components, profile commits in React DevTools, and animate transform/opacity instead of layout properties.',
        score: 79,
        rubric: { relevance: 84, clarity: 76, structure: 78, confidence: 75, examples: 80 },
        wpm: 168,
        fillerCount: 3,
        lengthStatus: 'Balanced',
        feedback: 'Spot-on technical primitives; add one real production example where you applied this.',
        sampleStrongAnswer:
          'To sustain 60fps, I colocate ephemeral drag/hover state, virtualize long lists, and stick to compositor-only animations. At DemoSoft Lahore, isolating filter state eliminated a 180ms input delay.',
      },
    ],
    improvementTips: [
      'Pause for one breath after hearing the question before speaking.',
      'Pair every architectural principle with a short real-world example.',
    ],
  },
  {
    id: 'rep-seed-1',
    jobTitle: 'Frontend Developer',
    company: 'CloudNest Demo, Islamabad (fictional demo company)',
    mode: 'Easy',
    createdAt: 'Oct 17, 2026',
    timestampMs: 1792230000000,
    overallScore: 68,
    practiceReadinessScore: 65,
    evaluationSource: 'demo',
    readinessLabel: 'Developing Readiness',
    overallSummary:
      'Friendly first warm-up session! Your enthusiasm came through clearly, and expanding short answers with quantified STAR outcomes raised your subsequent sessions significantly.',
    rubric: {
      relevance: 74,
      clarity: 70,
      structure: 65,
      confidence: 66,
      examples: 64,
    },
    speechSummary: {
      averageWpm: 148,
      totalFillerWords: 7,
      topFillers: ['um (4×)', 'basically (3×)'],
      deliveryAdvice: 'Replace "basically" and "um" with brief deliberate pauses.',
    },
    strengths: ['Warm rapport during greeting and intro.', 'Clear passion for developer tools and UX.'],
    weaknesses: ['Two answers were under 25 words and missed concrete examples.'],
    questionFeedback: [
      {
        phaseLabel: 'CV & Experience Deep-Dive',
        question: 'Tell me about a dashboard feature you built recently.',
        userAnswer: 'I built the main analytics charts and filter bar in React for our customers.',
        score: 65,
        rubric: { relevance: 72, clarity: 70, structure: 62, confidence: 66, examples: 55 },
        wpm: 148,
        fillerCount: 2,
        lengthStatus: 'Too Short',
        feedback: 'Too brief—expand on the user problem, technical challenge, and measurable outcome.',
        sampleStrongAnswer:
          'I designed and built a custom React + TypeScript filterable chart suite for 18k users, reducing report export steps from 5 clicks to 1.',
      },
    ],
    improvementTips: ['Aim for 60–90 seconds (110–180 words) on project deep-dive prompts.'],
  },
];

export const INITIAL_ACTIVITIES: ActivityItem[] = [
  {
    id: 'act-1',
    title: 'Completed HR Voice Interview for DemoSoft Lahore (Normal Mode, demo)',
    detail: 'Overall score 85/100 · 84% practice readiness score · 136 WPM',
    timestamp: 'Yesterday · 4:15 PM',
    targetScreen: 'report',
  },
  {
    id: 'act-2',
    title: 'Marked Senior Frontend Developer as Applied (demo)',
    detail: 'DataBridge Demo (fictional) · Karachi, Pakistan · PKR 120,000 / month (demo)',
    timestamp: 'Oct 28 · 11:20 AM',
    targetScreen: 'saved-jobs',
  },
  {
    id: 'act-3',
    title: 'Enhanced CV & Audited Missing Keywords',
    detail: 'ATS alignment score improved to 88/100',
    timestamp: 'Oct 27 · 2:05 PM',
    targetScreen: 'cv',
  },
];

export const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-1',
    title: 'Interview Readiness Up +19%',
    message: 'Your passing readiness climbed from 65% to 84% across 3 sessions.',
    timeAgo: '2h ago',
    read: false,
    targetScreen: 'report',
  },
  {
    id: 'notif-2',
    title: '4 Missing CV Keywords Identified',
    message: 'Review Playwright, CI/CD, and TanStack Query suggestions on your CV.',
    timeAgo: '5h ago',
    read: false,
    targetScreen: 'cv',
  },
  {
    id: 'notif-3',
    title: 'DemoSoft Lahore Interview Stage Active (demo)',
    message: 'Run a Hard Mode HR mock interview before your upcoming round.',
    timeAgo: '1d ago',
    read: true,
    targetScreen: 'interview',
  },
];


/** Empty starting state for a real registered user. */
export const EMPTY_USER: UserProfile = { name: '', email: '', headline: '', location: '', avatarUrl: '' };
export const EMPTY_ENHANCED_CV: EnhancedCVResult = {
  score: 0, candidateName: '', contactLine: '', originalText: '', enhancedSummary: '',
  enhancedExperience: [], enhancedSkills: [], missingKeywords: [], suggestions: [],
  updatedAt: 'Not analysed yet', analysisSource: 'empty',
};
export const EMPTY_CV_BUILDER: CVBuilderData = {
  personal: { fullName: '', email: '', phone: '', location: '', website: '', linkedin: '', github: '', summary: '' },
  education: [{ id: 'edu-1', school: '', degree: '', year: '', field: '', achievements: '' }],
  skills: [],
  experience: [{ id: 'exp-1', company: '', role: '', period: '', highlights: '' }],
  projects: [{ id: 'proj-1', name: '', techStack: '', outcome: '', role: '', link: '' }],
  certifications: [],
  additional: { courses: '', awards: '', publications: '', volunteer: '', languages: '', softSkills: '' },
  sectionOrder: ['summary', 'skills', 'experience', 'projects', 'education', 'certifications', 'additional'],
};
/** Default preferences for a real new user: monthly PKR, Lahore, Hybrid. */
export const EMPTY_PREFERENCES: JobPreferences = {
  employmentType: 'Full-time', minSalary: 60000, maxSalary: 150000, location: 'Lahore, Pakistan', remoteMode: 'Hybrid',
};
export const DEMO_USER = DEFAULT_USER;
