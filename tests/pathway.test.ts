import test from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_PATH = ':memory:';

const { calculateJobMatch, dedupeJobs, extractSkillsFromText, normalizeSkill, normalizeSkills, scoreLocationWorkMode } =
  await import('../src/shared/jobMatching');
const {
  APPROX_USD_PKR_RATE, APPROX_EUR_PKR_RATE, PAKISTAN_CITIES, LOCATION_OPTIONS,
  formatPkrMonthly, formatPkrShort, convertAnnualToMonthlyPkr, parseSalaryToMonthlyPkr,
  isPakistanLocation, isRemotePakistanOrWorldwide,
} = await import('../src/shared/pakistan');
const { EMPTY_PREFERENCES, INITIAL_PREFERENCES, INITIAL_SAVED_JOBS, DEFAULT_USER, INITIAL_REPORTS, INITIAL_ACTIVITIES } =
  await import('../src/data/initialData');
const { validateCVFileMeta, hasExpectedSignature } = await import('../src/utils/pdfExport');
const { hashPassword, verifyPassword, createUser, getUserByEmail, createSession, getSessionUser, saveUserState, loadUserState } =
  await import('../server/db');
const { normalizeArbeitnowJob, normalizeRemotiveJob, pakistanLocationTier, normalizeEmploymentType } =
  await import('../server/jobs');

test('skill normalisation handles synonyms', () => {
  assert.equal(normalizeSkill('React.js'), 'react');
  assert.equal(normalizeSkill('JS'), 'javascript');
  assert.deepEqual(normalizeSkills(['React.js', 'react', 'TypeScript']), ['react', 'typescript']);
});

test('skill extraction finds known skills in job text', () => {
  const skills = extractSkillsFromText('We need React, TypeScript and REST APIs with Git.');
  assert.ok(skills.includes('react'));
  assert.ok(skills.includes('typescript'));
  assert.ok(skills.includes('rest apis'));
});

test('match score is deterministic with matched/missing skills', () => {
  const input = {
    userSkills: ['React.js', 'TypeScript'],
    targetJobTitle: 'Frontend Engineer',
    preferredLocation: 'Anywhere',
    preferredWorkMode: 'Remote',
    preferredEmploymentType: 'Full-time',
    job: {
      title: 'Frontend Engineer', location: 'Remote', workMode: 'Remote',
      employmentType: 'Full-time', keySkills: ['React', 'TypeScript', 'Docker'],
    },
  };
  const a = calculateJobMatch(input);
  const b = calculateJobMatch(input);
  assert.deepEqual(a, b);
  assert.deepEqual(a.matchedSkills.sort(), ['react', 'typescript']);
  assert.deepEqual(a.missingSkills, ['docker']);
  assert.equal(a.breakdown.requiredSkills, 33);
  assert.ok(a.score > 50 && a.score <= 100);
});

test('dedupe removes duplicate provider and fuzzy jobs', () => {
  const jobs = [
    { id: 'a:1', title: 'Dev', company: 'Acme', location: 'Remote' },
    { id: 'a:1', title: 'Dev', company: 'Acme', location: 'Remote' },
    { id: 'b:2', title: 'Dev', company: 'Acme', location: 'Remote' },
    { id: 'b:3', title: 'Designer', company: 'Acme', location: 'Remote' },
  ];
  assert.equal(dedupeJobs(jobs).length, 2);
});

test('CV file validation rejects doc, oversize and empty files', () => {
  assert.match(validateCVFileMeta('cv.doc', 1000) || '', /not supported/);
  assert.match(validateCVFileMeta('cv.pdf', 6 * 1024 * 1024) || '', /5 MB/);
  assert.match(validateCVFileMeta('cv.pdf', 0) || '', /empty/);
  assert.equal(validateCVFileMeta('cv.docx', 1000), null);
  assert.equal(hasExpectedSignature('cv.pdf', new TextEncoder().encode('%PDF-1.7')), true);
  assert.equal(hasExpectedSignature('cv.pdf', new TextEncoder().encode('not pdf')), false);
  assert.equal(hasExpectedSignature('cv.docx', new Uint8Array([0x50, 0x4b, 3, 4])), true);
});

test('password hashing and session lookup work', () => {
  const hash = hashPassword('correct horse battery');
  assert.ok(hash.startsWith('scrypt:'));
  assert.equal(verifyPassword('correct horse battery', hash), true);
  assert.equal(verifyPassword('wrong password', hash), false);
  const user = createUser('Test User', 'test@example.com', 'password-123');
  assert.equal(getUserByEmail('TEST@example.com')?.id, user.id);
  const token = createSession(user.id);
  assert.equal(getSessionUser(token)?.email, 'test@example.com');
  assert.equal(getSessionUser('bad-token'), null);
});

test('per-user state saves and loads from SQLite', () => {
  const user = getUserByEmail('test@example.com')!;
  saveUserState(user.id, {
    user: { name: 'Test User', email: 'test@example.com', headline: 'Dev', location: 'Remote', avatarUrl: '' },
    targetJobTitle: 'Frontend Engineer',
    builderData: { skills: ['React'] },
    enhancedCV: { score: 80 },
    preferences: { location: 'Anywhere' },
    savedJobs: [{ id: 'arbeitnow:x', title: 'Dev' }],
    reports: [{ id: 'rep-1', overallScore: 82 }],
    activities: [], notifications: [], completedSteps: { cv: true }, cvsCreatedCount: 1,
  });
  const loaded = loadUserState(user.id);
  assert.equal(loaded.targetJobTitle, 'Frontend Engineer');
  assert.equal(loaded.savedJobs[0].id, 'arbeitnow:x');
  assert.equal(loaded.reports[0].overallScore, 82);
});

test('job provider normalisers keep original apply URLs and attribution', () => {
  const a = normalizeArbeitnowJob({
    slug: 'frontend-dev-1', company_name: 'Acme', title: 'Frontend Developer',
    description: '<p>React and TypeScript role</p>', remote: true,
    url: 'https://www.arbeitnow.com/jobs/acme/frontend-dev-1', tags: ['React'],
    job_types: ['Full-time'], location: 'Berlin', created_at: Math.floor(Date.now() / 1000),
  });
  assert.equal(a?.source, 'Arbeitnow');
  assert.equal(a?.providerId, 'frontend-dev-1');
  assert.match(a?.applyUrl || '', /arbeitnow\.com/);
  assert.ok(a?.keySkills.includes('react'));
  assert.equal(a?.minMonthlyPkr, null);
  assert.equal(a?.salaryDisclosed, false);
  assert.equal(a?.salaryRange, 'Salary not disclosed');

  const r = normalizeRemotiveJob({
    id: 42, company_name: 'RemoteCo', title: 'Backend Engineer',
    description: '<p>Node and PostgreSQL</p>', candidate_required_location: 'Worldwide',
    job_type: 'full_time', salary: '$80k - $100k', publication_date: new Date().toISOString(),
    url: 'https://remotive.com/remote-jobs/backend-42', tags: ['Node'],
  });
  assert.equal(r?.source, 'Remotive');
  assert.equal(r?.providerId, '42');
  // $80k/year at the documented approximate rate -> monthly PKR.
  assert.equal(r?.minMonthlyPkr, convertAnnualToMonthlyPkr(80000, 'USD'));
  assert.equal(r?.salaryDisclosed, true);
  assert.match(r?.salaryRange || '', /approx\. PKR [\d,]+ \/ month/);
  assert.match(r?.salaryRange || '', /\$80k/);
  assert.match(r?.applyUrl || '', /remotive\.com/);
});

test('Pakistan helpers: cities, location options and PKR formatting', () => {
  assert.ok(PAKISTAN_CITIES.length >= 40);
  for (const city of ['Lahore', 'Karachi', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta']) {
    assert.ok(PAKISTAN_CITIES.includes(city), city);
  }
  assert.equal(LOCATION_OPTIONS[0], 'Remote - Pakistan');
  assert.equal(LOCATION_OPTIONS[1], 'Remote - Worldwide');
  assert.ok(LOCATION_OPTIONS.includes('Lahore, Pakistan'));
  assert.equal(formatPkrMonthly(150000), 'PKR 150,000 / month');
  assert.equal(formatPkrShort(80000), 'Rs 80k');
  assert.equal(formatPkrShort(150000), 'Rs 150k');
  assert.equal(isPakistanLocation('Lahore, Pakistan'), true);
  assert.equal(isPakistanLocation('Karachi'), true);
  assert.equal(isPakistanLocation('Berlin, Germany'), false);
  assert.equal(isRemotePakistanOrWorldwide('Worldwide', 'Remote'), true);
  assert.equal(isRemotePakistanOrWorldwide('Pakistan', 'Remote'), true);
  assert.equal(isRemotePakistanOrWorldwide('USA only', 'Remote'), false);
});

test('PKR conversion uses documented approximate rates', () => {
  assert.equal(APPROX_USD_PKR_RATE, 280);
  assert.equal(APPROX_EUR_PKR_RATE, 305);
  // $80,000/year -> 80000*280/12 = 1,866,667 PKR/month (rounded).
  assert.equal(convertAnnualToMonthlyPkr(80000, 'USD'), 1866667);
  assert.equal(convertAnnualToMonthlyPkr(60000, 'EUR'), Math.round(60000 * 305 / 12));
  assert.equal(convertAnnualToMonthlyPkr(1800000, 'PKR'), 150000);
});

test('salary parsing handles USD/EUR annual, monthly, hourly and PKR', () => {
  assert.equal(parseSalaryToMonthlyPkr('$80k - $100k').minMonthlyPkr, 1866667);
  assert.equal(parseSalaryToMonthlyPkr('€60,000 per year').minMonthlyPkr, Math.round(60000 * 305 / 12));
  assert.equal(parseSalaryToMonthlyPkr('$5,000 per month').minMonthlyPkr, 5000 * 280);
  assert.equal(parseSalaryToMonthlyPkr('$50/hour').minMonthlyPkr, Math.round(50 * 280 * 40 * 52 / 12));
  const pkr = parseSalaryToMonthlyPkr('PKR 150,000 per month');
  assert.equal(pkr.minMonthlyPkr, 150000);
  assert.equal(pkr.salaryRange, 'PKR 150,000 / month');
  assert.equal(parseSalaryToMonthlyPkr('Rs 120k/month').minMonthlyPkr, 120000);
  assert.equal(parseSalaryToMonthlyPkr('PKR 100,000 - 150,000 per month').maxMonthlyPkr, 150000);
});

test('undisclosed salary is honest, never invented', () => {
  for (const raw of ['', 'Salary not listed', 'Competitive', 'Negotiable', null, undefined]) {
    const parsed = parseSalaryToMonthlyPkr(raw as any);
    assert.equal(parsed.minMonthlyPkr, null);
    assert.equal(parsed.salaryDisclosed, false);
    assert.equal(parsed.salaryRange, 'Salary not disclosed');
  }
});

test('Pakistan location scoring order: city > remote-PK/worldwide > other remote > mismatch', () => {
  const pref = 'Lahore, Pakistan';
  const sameCity = scoreLocationWorkMode(pref, 'Hybrid', 'Lahore, Pakistan', 'Hybrid');
  const remotePk = scoreLocationWorkMode(pref, 'Hybrid', 'Pakistan', 'Remote');
  const remoteWorldwide = scoreLocationWorkMode(pref, 'Hybrid', 'Worldwide', 'Remote');
  const otherCity = scoreLocationWorkMode(pref, 'Hybrid', 'Karachi, Pakistan', 'On-site');
  const otherRemote = scoreLocationWorkMode(pref, 'Hybrid', 'USA only', 'Remote');
  const mismatch = scoreLocationWorkMode(pref, 'Hybrid', 'Berlin, Germany', 'On-site');
  assert.equal(sameCity, 10);
  assert.ok(remotePk >= 9 && remoteWorldwide >= 9);
  assert.ok(sameCity > remotePk && remotePk > otherRemote && otherRemote > mismatch);
  assert.ok(otherCity > otherRemote);
  assert.equal(scoreLocationWorkMode('Remote - Pakistan', 'Remote', 'Pakistan', 'Remote'), 10);
  assert.equal(scoreLocationWorkMode('Remote - Worldwide', 'Remote', 'Worldwide', 'Remote'), 10);
});

test('matching rewards Pakistan city and Internship type', () => {
  const base = {
    userSkills: ['React'], targetJobTitle: 'Frontend Developer Intern',
    preferredLocation: 'Lahore, Pakistan', preferredWorkMode: 'Hybrid',
    preferredEmploymentType: 'Internship',
  };
  const local = calculateJobMatch({ ...base, job: {
    title: 'Frontend Developer Intern', location: 'Lahore, Pakistan', workMode: 'Hybrid',
    employmentType: 'Internship', keySkills: ['React'],
  }});
  const foreign = calculateJobMatch({ ...base, job: {
    title: 'Frontend Developer Intern', location: 'Berlin, Germany', workMode: 'On-site',
    employmentType: 'Full-time', keySkills: ['React'],
  }});
  assert.equal(local.breakdown.locationWorkMode, 10);
  assert.equal(local.breakdown.employmentType, 10);
  assert.ok(local.score > foreign.score);
});

test('provider normalisers: EUR salary, Pakistan tier, internship type', () => {
  const eur = normalizeRemotiveJob({
    id: 7, company_name: 'EuroCo', title: 'React Developer', description: '<p>React</p>',
    candidate_required_location: 'Worldwide', job_type: 'internship',
    salary: '€36,000 per year', publication_date: new Date().toISOString(),
    url: 'https://remotive.com/remote-jobs/react-7', tags: ['React'],
  });
  assert.equal(eur?.employmentType, 'Internship');
  assert.equal(eur?.minMonthlyPkr, Math.round(36000 * 305 / 12));
  assert.equal(normalizeEmploymentType(['full_time', 'internship']), 'Full-time, Internship');
  assert.equal(pakistanLocationTier({ location: 'Lahore, Pakistan', workMode: 'Hybrid' }), 0);
  assert.equal(pakistanLocationTier({ location: 'Worldwide', workMode: 'Remote' }), 1);
  assert.equal(pakistanLocationTier({ location: 'USA only', workMode: 'Remote' }), 2);
  assert.equal(pakistanLocationTier({ location: 'Berlin', workMode: 'On-site / Hybrid' }), 3);
  const pk = normalizeArbeitnowJob({
    slug: 'lahore-dev', company_name: 'LocalCo', title: 'Frontend Developer',
    description: '<p>React role in Lahore</p>', remote: false,
    url: 'https://www.arbeitnow.com/jobs/localco/lahore-dev', tags: ['React'],
    job_types: ['Internship'], location: 'Lahore, Pakistan',
    created_at: Math.floor(Date.now() / 1000),
  });
  assert.equal(pk?.employmentType, 'Internship');
  assert.equal(pakistanLocationTier(pk!), 0);
});

test('default and demo preferences are monthly PKR, Lahore, Hybrid', () => {
  assert.deepEqual(EMPTY_PREFERENCES, {
    employmentType: 'Full-time', minSalary: 60000, maxSalary: 150000,
    location: 'Lahore, Pakistan', remoteMode: 'Hybrid',
  });
  assert.equal(INITIAL_PREFERENCES.minSalary, 60000);
  assert.equal(INITIAL_PREFERENCES.maxSalary, 150000);
  assert.equal(INITIAL_PREFERENCES.location, 'Lahore, Pakistan');
  assert.deepEqual(INITIAL_SAVED_JOBS, []);
  assert.match(DEFAULT_USER.name, /Ayesha Khan/);
  assert.equal(DEFAULT_USER.location, 'Lahore, Pakistan');
  const demoText = JSON.stringify({ DEFAULT_USER, INITIAL_REPORTS, INITIAL_ACTIVITIES });
  for (const banned of ['Priya', 'San Francisco', 'Stripe', 'Vercel', 'Figma', 'Gusto', 'Notion']) {
    assert.ok(!demoText.includes(banned), banned);
  }
});

/* ------------------------------------------------------------------ */
/* Mock interview v3: shared logic + real measured analytics          */
/* ------------------------------------------------------------------ */

const {
  INTERVIEW_ROUNDS, INTERVIEW_LENGTHS, getInterviewerRole, getInterviewPlan,
  getDifficultyConfig, cleanSpokenText, buildOpeningGreeting, shouldAskFollowUp,
  getSilencePrompt, buildLocalNextTurn,
  analyzeAnswerSignals, decideCounterQuestion, extractAnswerKeywords,
  buildCounterQuestion, deriveTopic, getCoveredTopics, getFollowUpDepth,
} = await import('../src/shared/interview');
const { analyzeAnswerDelivery } = await import('../src/utils/speechAnalytics');
const {
  aggregatePracticeReadiness, buildAnalyticsOnlyReport, computeMeasuredAnalytics,
  deliveryComponentScore, isInsufficientEvidence,
} = await import('../src/utils/reportAnalytics');

const detailedAnswer =
  'In my final year project I built a React dashboard for tracking applications and I was ' +
  'responsible for the frontend structure, the API integration and the testing. For example, ' +
  'when the list became slow I profiled the rendering, memoised the heavy components and the ' +
  'result was a noticeably smoother page that my team could demo with confidence to our supervisor.';

function makeTurn(phase: string, answer: string, overrides: any = {}): any {
  const words = answer.trim() ? answer.trim().split(/\s+/).length : 0;
  return {
    id: `turn-${phase}-${Math.random()}`,
    phase,
    phaseLabel: phase,
    isFollowUp: false,
    question: `Question about ${phase}?`,
    answer,
    skipped: false,
    delivery: {
      wordCount: words,
      durationSec: 60,
      wpm: words,
      paceLabel: 'Ideal Pace',
      lengthStatus: words < 25 ? 'Too Short' : words > 240 ? 'Too Long' : 'Balanced',
      fillerCount: 0,
      fillerWordsFound: [],
    },
    ...overrides,
  };
}

test('interview plans: counts per length and always end with candidate questions', () => {
  const expected: Record<string, number> = { Short: 5, Standard: 7, Long: 10 };
  for (const round of INTERVIEW_ROUNDS) {
    for (const length of INTERVIEW_LENGTHS) {
      const plan = getInterviewPlan(round.id, length.id);
      assert.equal(plan.length, expected[length.id], `${round.id}/${length.id}`);
      assert.equal(plan.length, length.questionCount);
      assert.equal(plan[plan.length - 1].phase, 'candidate-questions');
      assert.ok(plan.every((item) => item.label.length > 0));
      assert.ok(!plan.some((item) => item.phase === 'greeting' || item.phase === 'closing'));
    }
  }
  assert.equal(getInterviewerRole('HR'), 'HR Manager');
  assert.equal(getInterviewerRole('Technical'), 'Technical Lead');
});

test('cleanSpokenText strips markdown and expands PKR for speech', () => {
  const cleaned = cleanSpokenText('**Tell me** about PKR 150,000/month and your `React` work');
  assert.ok(!cleaned.includes('*') && !cleaned.includes('`'));
  assert.match(cleaned, /Pakistani rupees 150,000 per month/);
  assert.match(cleaned, /Tell me about/);
});

test('shouldAskFollowUp: short answers probe, detailed answers move on, Hard probes more', () => {
  assert.equal(shouldAskFollowUp({ mode: 'Normal', phase: 'technical', answer: 'I used React.', skipped: false, isFollowUp: false }), true);
  assert.equal(shouldAskFollowUp({ mode: 'Normal', phase: 'technical', answer: detailedAnswer, skipped: false, isFollowUp: false }), false);
  // Hard probes a behavioural answer with no own action/result even when it is not tiny.
  const vagueBehavioural =
    'Teamwork is very important in any workplace and communication matters a lot when people have ' +
    'different opinions about design choices and deadlines and priorities and responsibilities in a group setting overall.';
  assert.equal(shouldAskFollowUp({ mode: 'Hard', phase: 'behavioral', answer: vagueBehavioural, skipped: false, isFollowUp: false }), true);
  // Never follow up on skipped answers, existing follow-ups, or candidate questions.
  assert.equal(shouldAskFollowUp({ mode: 'Hard', phase: 'technical', answer: '', skipped: true, isFollowUp: false }), false);
  assert.equal(shouldAskFollowUp({ mode: 'Hard', phase: 'technical', answer: 'short', skipped: false, isFollowUp: true }), false);
  assert.equal(shouldAskFollowUp({ mode: 'Hard', phase: 'candidate-questions', answer: 'short', skipped: false, isFollowUp: false }), false);
});

test('silence prompt only after a long pause and only once', () => {
  assert.equal(getSilencePrompt(5, false), null);
  assert.match(getSilencePrompt(30, false) || '', /Take your time/);
  assert.equal(getSilencePrompt(30, true), null);
});

test('difficulty config really differs between Easy, Normal and Hard', () => {
  const easy = getDifficultyConfig('Easy');
  const normal = getDifficultyConfig('Normal');
  const hard = getDifficultyConfig('Hard');
  assert.ok(easy.thinkingSeconds > normal.thinkingSeconds);
  assert.ok(normal.thinkingSeconds > hard.thinkingSeconds);
  assert.equal(easy.hintsAllowed, true);
  assert.equal(hard.hintsAllowed, false);
  assert.equal(easy.followUpStrictness, 'gentle');
  assert.equal(hard.followUpStrictness, 'probing');
});

test('opening greeting names candidate, interviewer, role and format', () => {
  const greeting = buildOpeningGreeting({
    candidateName: 'Zohaib Ahmed',
    interviewerName: 'Mahnoor',
    interviewerRole: 'HR Manager',
    jobTitle: 'Frontend Developer',
    company: 'ExampleCo',
    round: 'HR',
    mode: 'Normal',
    questionCount: 7,
  });
  const text = `${greeting.reaction} ${greeting.question}`;
  assert.match(text, /Zohaib/);
  assert.match(text, /Mahnoor/);
  assert.match(text, /HR Manager/);
  assert.match(text, /7 questions/);
  assert.match(text, /feedback report/);
});

test('local next turn: technical question uses the real job skill', () => {
  const plan = getInterviewPlan('Technical', 'Standard');
  const history = [
    makeTurn('greeting', 'I am doing well today, thank you for asking, and I have been building a small portfolio site this week.'),
    makeTurn('intro', detailedAnswer),
    makeTurn('cv-deep-dive', detailedAnswer),
  ];
  const turn = buildLocalNextTurn({
    candidateName: 'Zohaib Ahmed', interviewerName: 'Ali', interviewerRole: 'Technical Lead',
    jobTitle: 'Frontend Developer', company: 'ExampleCo', mode: 'Normal', round: 'Technical',
    cvSummary: 'Skills: React, TypeScript', jobSkills: ['React', 'TypeScript'],
    plan, history,
  });
  assert.equal(turn.nextPhase, 'technical');
  assert.match(turn.question, /React/);
  assert.equal(turn.shouldEnd, false);
});

test('local next turn: HR plan reaches a PKR salary question', () => {
  const plan = getInterviewPlan('HR', 'Standard');
  const history = [
    makeTurn('greeting', 'I am doing well today, thank you, and I am based in Lahore at the moment.'),
    makeTurn('intro', detailedAnswer),
    makeTurn('cv-deep-dive', detailedAnswer),
    makeTurn('behavioral', detailedAnswer),
    makeTurn('behavioral', detailedAnswer),
    makeTurn('situational', detailedAnswer),
  ];
  const turn = buildLocalNextTurn({
    candidateName: 'Zohaib Ahmed', interviewerName: 'Mahnoor', interviewerRole: 'HR Manager',
    jobTitle: 'Frontend Developer', company: 'ExampleCo', mode: 'Normal', round: 'HR',
    cvSummary: 'Skills: React', candidateLocation: 'Lahore, Pakistan',
    salaryExpectationPkr: 120000, plan, history,
  });
  assert.match(turn.question, /PKR 120,000 per month/);
  assert.match(turn.question, /notice period/i);
});

test('local next turn: closing after candidate questions ends with report next', () => {
  const plan = getInterviewPlan('Full', 'Short');
  const history = [
    makeTurn('greeting', 'Doing well, thank you.'),
    makeTurn('intro', detailedAnswer),
    makeTurn('cv-deep-dive', detailedAnswer),
    makeTurn('technical', detailedAnswer),
    makeTurn('behavioral', detailedAnswer),
    makeTurn('candidate-questions', 'What does the team structure look like?'),
  ];
  const turn = buildLocalNextTurn({
    candidateName: 'Zohaib Ahmed', interviewerName: 'Mahnoor', interviewerRole: 'Hiring Manager',
    jobTitle: 'Frontend Developer', company: 'ExampleCo', mode: 'Normal', round: 'Full',
    cvSummary: 'Skills: React', plan, history,
  });
  assert.equal(turn.shouldEnd, true);
  assert.equal(turn.nextPhase, 'closing');
  assert.match(turn.question, /feedback report/);
  // Honest about unknown company details instead of inventing them.
  assert.match(turn.reaction, /do not have verified details|will not guess/i);
});

test('speech analytics: WPM and filler words are measured from transcript + duration', () => {
  const thirtyWords = Array.from({ length: 30 }, (_, i) => `word${i}`).join(' ');
  const delivery = analyzeAnswerDelivery(thirtyWords, 15);
  assert.equal(delivery.wordCount, 30);
  assert.equal(delivery.wpm, 120); // 30 words / (15s / 60)
  const fillery = analyzeAnswerDelivery('Um, I uh built the page and like tested it basically twice', 20);
  assert.ok(fillery.fillerCount >= 3);
  assert.ok(fillery.fillerWordsFound.some((f) => f.startsWith('um')));
});

test('measured analytics: totals, completion and pause only when measured', () => {
  const turns = [
    makeTurn('intro', Array.from({ length: 60 }, () => 'word').join(' ')),
    makeTurn('technical', '', { skipped: true }),
  ];
  turns[0].delivery.durationSec = 30;
  turns[0].delivery.fillerCount = 2;
  turns[0].delivery.fillerWordsFound = ['um (2)'];
  const analytics = computeMeasuredAnalytics(turns);
  assert.equal(analytics.answeredCount, 1);
  assert.equal(analytics.skippedCount, 1);
  assert.equal(analytics.totalWords, 60);
  assert.equal(analytics.averageWpm, 120); // 60 / (30/60)
  assert.equal(analytics.totalFillerWords, 2);
  assert.equal(analytics.totalPauseSec, null); // never estimated
  turns[0].delivery.pauseSec = 4.5;
  assert.equal(computeMeasuredAnalytics(turns).totalPauseSec, 4.5);
});

test('practice readiness aggregation is the documented 80/20 formula', () => {
  const turns = [
    makeTurn('intro', Array.from({ length: 60 }, () => 'word').join(' ')),
    makeTurn('technical', Array.from({ length: 60 }, () => 'word').join(' ')),
  ];
  for (const t of turns) t.delivery.durationSec = 30; // 120 WPM, balanced, no fillers
  const analytics = computeMeasuredAnalytics(turns);
  assert.equal(deliveryComponentScore(analytics), 100);
  const result = aggregatePracticeReadiness([80, 60], analytics);
  assert.equal(result.rubricMean, 70);
  assert.equal(result.readiness, 76); // 0.8*70 + 0.2*100
});

test('insufficient evidence: skipped and under-15-word answers are not scored', () => {
  assert.equal(isInsufficientEvidence('', true), true);
  assert.equal(isInsufficientEvidence('I used React once.', false), true);
  assert.equal(isInsufficientEvidence(detailedAnswer, false), false);
});

test('analytics-only report: no fake scores, no sample answers, factual observations', () => {
  const turns = [
    makeTurn('intro', detailedAnswer),
    makeTurn('technical', '', { skipped: true }),
    makeTurn('behavioral', 'It was fine.'),
  ];
  const report = buildAnalyticsOnlyReport({
    id: 'rep-test', jobTitle: 'Frontend Developer', company: 'ExampleCo',
    mode: 'Normal', round: 'HR', interviewerName: 'Mahnoor', interviewerRole: 'HR Manager',
    createdAt: '19 Dec 2026', timestampMs: 1, turns,
  });
  assert.equal(report.evaluationSource, 'local-estimate');
  assert.match(report.readinessLabel, /Not scored/);
  assert.equal(report.overallScore, 0);
  assert.equal(report.practiceReadinessScore, 0);
  assert.ok(report.questionFeedback.every((q) => q.score === 0 && q.sampleStrongAnswer === ''));
  assert.match(report.questionFeedback[1].feedback, /Insufficient evidence/);
  assert.match(report.questionFeedback[2].feedback, /Insufficient evidence/);
  assert.match(report.strengths.join(' '), /Answered 2 of 3/);
  assert.equal(report.turns?.length, 3); // kept for retry AI evaluation
  assert.match(report.overallSummary, /measured analytics only/);
});

/* ------------------------------------------------------------------ */
/* Adaptive counter-questioning                                       */
/* ------------------------------------------------------------------ */

const vagueNodeAnswer =
  'I generally worked on various things with Node.js and stuff, helping out with ' +
  'different things and so on, and usually I would sort of handle whatever was ' +
  'needed across the team in different areas over a long period of time overall.';

function localTurn(history: any[], overrides: any = {}): any {
  return buildLocalNextTurn({
    candidateName: 'Zohaib Ahmed', interviewerName: 'Ali', interviewerRole: 'Technical Lead',
    jobTitle: 'Frontend Developer', company: 'ExampleCo', mode: 'Normal', round: 'Technical',
    cvSummary: 'Skills: React, TypeScript, Node.js', jobSkills: ['React', 'TypeScript'],
    plan: getInterviewPlan('Technical', 'Standard'), history, ...overrides,
  });
}

test('extractAnswerKeywords finds skills, technologies and project names mentioned', () => {
  const keywords = extractAnswerKeywords(
    'I built the backend with Node.js and Express, and the frontend in React for my project called Pathway Platform.'
  );
  assert.ok(keywords.includes('Node.js'));
  assert.ok(keywords.includes('Express'));
  assert.ok(keywords.includes('React'));
  assert.ok(keywords.includes('Pathway Platform'));
  // Caller-supplied known skills and CamelCase project names are found too.
  assert.ok(extractAnswerKeywords('I used Apollo Client daily.', ['Apollo Client']).includes('Apollo Client'));
  assert.ok(extractAnswerKeywords('We shipped PulseBoard for our class demo.').includes('PulseBoard'));
  assert.deepEqual(extractAnswerKeywords(''), []);
});

test('analyzeAnswerSignals: vague, short, strong, unsupported and candidate question', () => {
  const vague = analyzeAnswerSignals(vagueNodeAnswer, { mode: 'Normal', phase: 'technical' });
  assert.equal(vague.isVague, true);
  assert.equal(vague.hasExample, false);
  assert.ok(vague.keywords.includes('Node.js'));
  assert.ok(vague.mentionedSkills.includes('Node.js'));

  const short = analyzeAnswerSignals('I used React.', { mode: 'Normal' });
  assert.equal(short.isShort, true);
  assert.equal(short.wordCount, 3);

  const strong = analyzeAnswerSignals(detailedAnswer, { mode: 'Normal', phase: 'technical' });
  assert.equal(strong.isStrong, true);
  assert.equal(strong.isVague, false);
  assert.equal(strong.hasExample, true);
  assert.equal(strong.hasOwnRole, true);
  assert.equal(strong.hasResult, true);
  assert.ok(strong.keywords.includes('React'));

  const unsupported = analyzeAnswerSignals(
    'I am an expert in React and I always deliver excellent work with strong knowledge of ' +
    'frontend development and I am very good at building interfaces for users in many ' +
    'different situations across different kinds of products and teams in general.',
    { mode: 'Normal', phase: 'technical' }
  );
  assert.equal(unsupported.unsupportedClaim, true);
  assert.equal(unsupported.hasExample, false);

  const asking = analyzeAnswerSignals('What does the team structure look like here?');
  assert.equal(asking.asksQuestion, true);
  assert.equal(asking.candidateQuestion, true);
});

test('decideCounterQuestion: vague and short answers counter, skipped moves on', () => {
  const vague = decideCounterQuestion({
    answer: vagueNodeAnswer, mode: 'Normal', round: 'Technical', phase: 'technical',
  });
  assert.equal(vague.shouldCounter, true);
  assert.equal(vague.reason, 'vague-answer');
  assert.equal(vague.category, 'vague-answer');
  assert.equal(vague.topic, 'Node.js');

  const short = decideCounterQuestion({
    answer: 'I used React.', mode: 'Normal', phase: 'technical',
  });
  assert.equal(short.shouldCounter, true);
  assert.equal(short.reason, 'short-answer');
  assert.equal(short.topic, 'React');

  const skipped = decideCounterQuestion({
    answer: '', skipped: true, mode: 'Hard', phase: 'technical',
  });
  assert.equal(skipped.shouldCounter, false);
  assert.equal(skipped.reason, 'skipped');
  assert.equal(skipped.action, 'move-on');
});

test('decideCounterQuestion: strong answer bridges on Easy, probes deeper on Hard/Technical', () => {
  const easy = decideCounterQuestion({
    answer: detailedAnswer, mode: 'Easy', round: 'Full', phase: 'technical',
  });
  assert.equal(easy.shouldCounter, false);
  assert.equal(easy.reason, 'bridge');

  const hard = decideCounterQuestion({
    answer: detailedAnswer, mode: 'Hard', round: 'Technical', phase: 'technical',
  });
  assert.equal(hard.shouldCounter, true);
  assert.equal(hard.reason, 'deeper-probe');
  assert.equal(hard.topic, 'React');

  const normalTechnical = decideCounterQuestion({
    answer: detailedAnswer, mode: 'Normal', round: 'Technical', phase: 'technical',
  });
  assert.equal(normalTechnical.shouldCounter, true);
  assert.equal(normalTechnical.reason, 'deeper-probe');

  const normalFull = decideCounterQuestion({
    answer: detailedAnswer, mode: 'Normal', round: 'Full', phase: 'technical',
  });
  assert.equal(normalFull.shouldCounter, false);
  assert.equal(normalFull.reason, 'bridge');
});

test('decideCounterQuestion: depth cap 2, candidate question, covered topic', () => {
  const second = decideCounterQuestion({
    answer: vagueNodeAnswer, mode: 'Normal', phase: 'technical', followUpDepth: 1,
  });
  assert.equal(second.shouldCounter, true);
  assert.equal(second.depth, 1);

  const capped = decideCounterQuestion({
    answer: vagueNodeAnswer, mode: 'Normal', phase: 'technical', followUpDepth: 2,
  });
  assert.equal(capped.shouldCounter, false);
  assert.equal(capped.reason, 'depth-cap');
  assert.equal(capped.maxDepth, 2);

  const asking = decideCounterQuestion({
    answer: 'What does the team structure look like, and how are code reviews handled here?',
    mode: 'Normal', phase: 'intro',
  });
  assert.equal(asking.shouldCounter, false);
  assert.equal(asking.reason, 'candidate-question');
  assert.equal(asking.action, 'answer-then-continue');

  // A topic already probed in an earlier chain is not probed deeper again.
  const covered = decideCounterQuestion({
    answer: detailedAnswer, mode: 'Hard', round: 'Technical', phase: 'technical',
    coveredTopics: ['React'],
  });
  assert.equal(covered.shouldCounter, false);
  assert.equal(covered.reason, 'bridge');
});

test('decideCounterQuestion: missing own role and missing result in behavioural answers', () => {
  const noRole = decideCounterQuestion({
    answer:
      'For example, when our team faced a tight deadline during the final release week, we ' +
      'reorganised the remaining work, we communicated every morning, and the result was ' +
      'that we delivered on time and received positive feedback from our supervisor.',
    mode: 'Normal', round: 'Behavioural', phase: 'behavioral',
  });
  assert.equal(noRole.shouldCounter, true);
  assert.equal(noRole.reason, 'missing-own-role');

  const noResult = decideCounterQuestion({
    answer:
      'For example, when a teammate disagreed with my design approach during our project, ' +
      'I spoke with them privately, I proposed a small prototype, and I organised a short ' +
      'session where we compared both options against the requirements we had agreed.',
    mode: 'Normal', round: 'Behavioural', phase: 'behavioral',
  });
  assert.equal(noResult.shouldCounter, true);
  assert.equal(noResult.reason, 'missing-result');
});

test('topic helpers: deriveTopic and covered topics from follow-up history', () => {
  assert.equal(deriveTopic({ phase: 'technical', answer: vagueNodeAnswer }), 'Node.js');
  assert.equal(deriveTopic('technical'), 'technical-skills');
  const history = [
    makeTurn('technical', vagueNodeAnswer),
    makeTurn('technical', vagueNodeAnswer, {
      isFollowUp: true,
      question: 'You mentioned Node.js. Can you give one real example?',
    }),
  ];
  assert.ok(getCoveredTopics(history).includes('Node.js'));
  assert.equal(getFollowUpDepth(history, 'technical'), 1);
});

test('offline counter-question references the keyword from the answer (Node.js)', () => {
  const turn = localTurn([
    makeTurn('greeting', 'I am doing well today, thank you.'),
    makeTurn('technical', vagueNodeAnswer),
  ]);
  assert.equal(turn.isCounterQuestion, true);
  assert.equal(turn.isFollowUp, true);
  assert.equal(turn.counterReason, 'vague-answer');
  assert.equal(turn.topic, 'Node.js');
  assert.match(turn.question, /Node\.js/);
  assert.match(turn.question, /real example|specifics|personally/);
});

test('offline counter-question references a project name from the answer', () => {
  const turn = localTurn([
    makeTurn('greeting', 'I am doing well today, thank you.'),
    makeTurn('cv-deep-dive',
      'For Pathway Platform I generally worked on various things and stuff, helping out ' +
      'with different things and so on, and usually I would sort of handle whatever was ' +
      'needed across the team in different areas over a long period of time overall.'),
  ]);
  assert.equal(turn.isCounterQuestion, true);
  assert.equal(turn.topic, 'Pathway Platform');
  assert.match(turn.question, /Pathway Platform/);
});

test('offline counter chain: second counter changes angle, depth cap moves on', () => {
  const main = makeTurn('technical', vagueNodeAnswer);
  const first = localTurn([makeTurn('greeting', 'Doing well, thank you.'), main]);
  assert.equal(first.isCounterQuestion, true);

  const counterAnswer = makeTurn('technical', vagueNodeAnswer, {
    isFollowUp: true, question: first.question,
  });
  const second = localTurn([makeTurn('greeting', 'Doing well, thank you.'), main, counterAnswer]);
  assert.equal(second.isCounterQuestion, true);
  assert.equal(second.followUpDepth, 1);
  assert.notEqual(second.question, first.question); // repeat avoidance
  assert.match(second.question, /Node\.js/);

  const secondAnswer = makeTurn('technical', vagueNodeAnswer, {
    isFollowUp: true, question: second.question,
  });
  const capped = localTurn([
    makeTurn('greeting', 'Doing well, thank you.'), main, counterAnswer, secondAnswer,
  ]);
  assert.equal(capped.isCounterQuestion, false);
  assert.equal(capped.isFollowUp, false);
  assert.equal(capped.counterReason, 'depth-cap');
  assert.match(capped.reaction, /enough detail|move on/);
});

test('offline next turn: skipped answer moves on gently without a counter', () => {
  const turn = localTurn([
    makeTurn('greeting', 'Doing well, thank you.'),
    makeTurn('technical', '', { skipped: true }),
  ]);
  assert.equal(turn.isCounterQuestion, false);
  assert.equal(turn.counterReason, 'skipped');
  assert.match(turn.reaction, /No problem|move on/);
});

test('offline next turn: candidate question is answered honestly, then continues', () => {
  const turn = localTurn(
    [
      makeTurn('greeting', 'Doing well, thank you.'),
      makeTurn('intro', 'What does the team structure look like at ExampleCo?'),
    ],
    { round: 'Full', plan: getInterviewPlan('Full', 'Standard') }
  );
  assert.equal(turn.isCounterQuestion, false);
  assert.equal(turn.counterReason, 'candidate-question');
  assert.match(turn.reaction, /do not have verified details|will not guess/);
  assert.equal(turn.nextPhase, 'cv-deep-dive'); // continues with the plan
});

test('offline next turn: Hard probes a strong answer deeper, Easy bridges with the detail', () => {
  const history = [
    makeTurn('greeting', 'Doing well, thank you.'),
    makeTurn('technical', detailedAnswer),
  ];
  const hard = localTurn(history, { mode: 'Hard' });
  assert.equal(hard.isCounterQuestion, true);
  assert.equal(hard.counterReason, 'deeper-probe');
  assert.match(hard.question, /React/);
  assert.match(hard.question, /deeper|trade-off/);

  const easy = localTurn(history, { mode: 'Easy' });
  assert.equal(easy.isCounterQuestion, false);
  assert.equal(easy.counterReason, 'bridge');
  assert.match(easy.reaction, /React/); // bridge references the mentioned detail
});

test('buildCounterQuestion varies wording and avoids repeating asked questions', () => {
  const first = buildCounterQuestion({
    reason: 'no-example', phase: 'technical', mode: 'Normal', round: 'Technical',
    topic: 'Node.js', depth: 0, history: [],
  });
  assert.match(first, /Node\.js/);
  const rotated = buildCounterQuestion({
    reason: 'no-example', phase: 'technical', mode: 'Normal', round: 'Technical',
    topic: 'Node.js', depth: 0,
    history: [makeTurn('technical', vagueNodeAnswer, { isFollowUp: true, question: first })],
  });
  assert.notEqual(rotated, first);
});

const { classifyAiError, isPlaceholderGeminiApiKey, geminiKeyStatus, missingAiKeyError } =
  await import('../server/aiErrors');

test('AI error classification: missing, invalid, quota, model, network, unknown', () => {
  assert.equal(missingAiKeyError().code, 'AI_KEY_MISSING');
  assert.equal(classifyAiError({ status: 400, message: 'API key not valid. Please pass a valid API key.' }).code, 'AI_KEY_INVALID');
  assert.equal(classifyAiError({ status: 403, message: 'Permission denied' }).code, 'AI_KEY_INVALID');
  assert.equal(classifyAiError({ status: 429, message: 'RESOURCE_EXHAUSTED quota' }).code, 'AI_QUOTA');
  assert.equal(classifyAiError({ status: 404, message: 'model not found' }).code, 'AI_MODEL_UNAVAILABLE');
  assert.equal(classifyAiError(new Error('fetch failed ENOTFOUND generativelanguage.googleapis.com')).code, 'AI_NETWORK');
  assert.equal(classifyAiError({ status: 400, message: 'Invalid JSON payload' }).code, 'AI_UNKNOWN');
  // No raw upstream detail or key in user-facing body
  const info = classifyAiError({ status: 403, message: 'key AIzaSECRET leaked upstream detail' });
  assert.ok(!info.error.includes('AIzaSECRET'));
  assert.ok(!info.action.includes('AIzaSECRET'));
});

test('placeholder Gemini keys count as missing', () => {
  for (const v of ['', '  ', 'MY_GEMINI_API_KEY', 'your_gemini_api_key_here', 'placeholder', undefined, null]) {
    assert.equal(isPlaceholderGeminiApiKey(v), true, String(v));
    assert.equal(geminiKeyStatus(v), 'missing');
  }
  assert.equal(geminiKeyStatus('real-looking-key-value-1234567890'), 'configured');
});
