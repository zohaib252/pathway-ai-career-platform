import test from 'node:test';
import assert from 'node:assert/strict';

import {
  analyzeCVText,
  categorizeSkills,
  composeApprovedCVText,
  CV_SCORING_RUBRIC,
  DEFAULT_CV_SECTION_ORDER,
  matchCVToJobDescription,
  normalizeBuilderData,
  normalizeCVSectionOrder,
} from '../src/shared/cvAnalysis';
import { buildBuilderCVSections, buildEnhancedCVSections, CV_TEMPLATE_STYLES } from '../src/utils/pdfExport';
import { EMPTY_CV_BUILDER, INITIAL_CV_BUILDER, SAMPLE_RAW_CV } from '../src/data/initialData';
import type { CVBuilderData } from '../src/types';

const STRONG_CV = `Ayesha Khan
ayesha@example.pk | +92 300 1234567 | Lahore, Pakistan | linkedin.com/in/ayesha | github.com/ayesha

Summary
Frontend Developer based in Lahore with 3 years of experience building React and TypeScript web applications for product teams. Focused on accessible interfaces, performance and clean component design.

Skills
React, TypeScript, JavaScript, HTML, CSS, Tailwind CSS, Git, REST APIs, Accessibility

Experience
Frontend Engineer at DemoSoft Lahore (2023 - Present)
- Built analytics dashboards in React and TypeScript for 18000 weekly users.
- Reduced page load time by 38% through code splitting and memoization.
- Delivered 28 accessible UI components with the design team.
- Improved mobile form completion for 12 client websites.

Projects
PulseBoard UI Kit - Lead Developer (React, TypeScript, Tailwind CSS)
- Open-source library of 24 keyboard-accessible dashboard components. github.com/ayesha/pulseboard

Education
BS Computer Science - University of the Punjab, Lahore (2017 - 2021)
- Final-year project on accessible dashboard design.

Certifications
React Fundamentals - Coursera (2024)`;

const WEAK_CV = `john
worked on websites helped team responsible for stuff teh teh recieve`;

test('scoring rubric is documented and sums to 100', () => {
  assert.equal(CV_SCORING_RUBRIC.reduce((sum, r) => sum + r.max, 0), 100);
  assert.deepEqual(
    CV_SCORING_RUBRIC.map((r) => r.id),
    ['contact', 'summary', 'education', 'experience', 'skills', 'projects', 'certifications', 'formatting', 'grammar', 'ats']
  );
  for (const item of CV_SCORING_RUBRIC) assert.ok(item.description.length > 20);
});

test('analysis is deterministic and section-wise', () => {
  const a = analyzeCVText(STRONG_CV, { targetRole: 'Frontend Developer' });
  const b = analyzeCVText(STRONG_CV, { targetRole: 'Frontend Developer' });
  assert.deepEqual(a, b);
  assert.equal(a.sections.length, 10);
  assert.equal(a.score, a.sections.reduce((sum, s) => sum + s.score, 0));
  assert.ok(a.score >= 75, `strong CV should score high, got ${a.score}`);
  const byId = Object.fromEntries(a.sections.map((s) => [s.id, s]));
  assert.equal(byId.contact.score, 10);
  assert.ok(byId.skills.score >= 12);
  assert.ok(byId.experience.score >= 16);
  assert.ok(byId.certifications.score > 0);
  assert.ok(a.strengths.length > 0);
  assert.ok(a.detectedSkills.includes('react'));
});

test('weak CV scores low with concrete weaknesses and missing items', () => {
  const result = analyzeCVText(WEAK_CV, { targetRole: 'Frontend Developer' });
  assert.ok(result.score < 35, `weak CV should score low, got ${result.score}`);
  assert.ok(result.missing.some((m) => /email/i.test(m)));
  assert.ok(result.missing.some((m) => /summary/i.test(m)));
  assert.ok(result.weaknesses.some((w) => /repeated|spelling|weak/i.test(w)));
  const strong = analyzeCVText(STRONG_CV);
  assert.ok(strong.score > result.score + 40);
});

test('empty text invents nothing and scores near zero', () => {
  const result = analyzeCVText('');
  assert.ok(result.score <= 6); // grammar baseline only; no content points
  assert.equal(result.detectedSkills.length, 0);
  assert.equal(result.strengths.filter((s) => /found|present|detected/i.test(s)).length, 0);
});

test('role match reports matched and missing core skills honestly', () => {
  const result = analyzeCVText(STRONG_CV, { targetRole: 'Frontend Developer' });
  assert.ok(result.roleMatch);
  assert.ok(result.roleMatch!.matchedSkills.includes('react'));
  assert.ok(result.roleMatch!.score !== null && result.roleMatch!.score >= 80);
  const backend = analyzeCVText(STRONG_CV, { targetRole: 'Backend Developer' });
  assert.ok(backend.roleMatch!.missingSkills.includes('express'));
});

test('job description matching: matched items are in CV, missing are gaps', () => {
  const jd = `We need a Frontend Developer with React, TypeScript, Docker and Kubernetes.
  React and TypeScript experience is required. Docker experience is required.
  You will build dashboards and dashboards for analytics customers.`;
  const match = matchCVToJobDescription(STRONG_CV, jd);
  assert.ok(match.matchedSkills.includes('react'));
  assert.ok(match.matchedSkills.includes('typescript'));
  assert.ok(match.missingSkills.includes('docker'));
  assert.ok(match.missingSkills.includes('kubernetes'));
  assert.ok(match.score !== null && match.score > 0 && match.score < 100);
  for (const skill of match.matchedSkills) {
    assert.ok(STRONG_CV.toLowerCase().includes(skill.split(' ')[0]), `${skill} must be in CV`);
  }
  // Deterministic
  assert.deepEqual(match, matchCVToJobDescription(STRONG_CV, jd));
  // No JD -> no score invented
  assert.equal(matchCVToJobDescription(STRONG_CV, '').score, null);
  // JD with nothing recognisable -> no score invented
  assert.equal(matchCVToJobDescription(STRONG_CV, 'hello there friend').score, null);
});

test('analysis integrates job-description match when provided', () => {
  const result = analyzeCVText(STRONG_CV, {
    targetRole: 'Frontend Developer',
    jobDescription: 'React TypeScript Docker Docker React required required',
  });
  assert.ok(result.jobMatch);
  assert.ok(result.jobMatch!.missingSkills.includes('docker'));
});

test('approved-only composition never inserts unapproved or missing content', () => {
  const original = 'My real CV text with React experience.';
  // Nothing approved -> exactly the original
  assert.equal(composeApprovedCVText({ originalText: original }), original);
  const composed = composeApprovedCVText({
    candidateName: 'Ayesha Khan',
    contactLine: 'ayesha@example.pk',
    originalText: original,
    approvedSummary: 'Approved summary line.',
    approvedBullets: ['Approved bullet.'],
    approvedSkills: ['React'],
  });
  assert.ok(composed.includes('Approved summary line.'));
  assert.ok(composed.includes('Approved bullet.'));
  assert.ok(composed.includes(original));
  assert.ok(!composed.toLowerCase().includes('docker')); // missing keyword never inserted
});

test('section order normalisation keeps known ids and appends missing', () => {
  assert.deepEqual(normalizeCVSectionOrder(['education', 'summary', 'bogus', 'education']),
    ['education', 'summary', 'skills', 'experience', 'projects', 'certifications', 'additional']);
  assert.deepEqual(normalizeCVSectionOrder(undefined), [...DEFAULT_CV_SECTION_ORDER]);
  assert.deepEqual(normalizeCVSectionOrder([]), [...DEFAULT_CV_SECTION_ORDER]);
});

test('normalizeBuilderData fills v5 defaults for legacy saved data', () => {
  const legacy = {
    personal: { fullName: 'Old User', email: 'old@example.pk', phone: '', location: '', website: '', summary: '' },
    education: [{ id: 'e1', school: 'Uni', degree: 'BS', year: '2020' }],
    skills: ['React'],
    experience: [],
    projects: [{ id: 'p1', name: 'Proj', techStack: 'React', outcome: 'Built it' }],
  } as unknown as CVBuilderData;
  const normalized = normalizeBuilderData(legacy);
  assert.equal(normalized.personal.linkedin, '');
  assert.equal(normalized.personal.github, '');
  assert.equal(normalized.education[0].field, '');
  assert.equal(normalized.projects[0].role, '');
  assert.deepEqual(normalized.certifications, []);
  assert.equal(normalized.additional?.softSkills, '');
  assert.deepEqual(normalized.sectionOrder, [...DEFAULT_CV_SECTION_ORDER]);
  // Existing content preserved exactly
  assert.equal(normalized.personal.fullName, 'Old User');
  assert.deepEqual(normalized.skills, ['React']);
});

test('skills categorise into technical vs tools', () => {
  const { technical, tools } = categorizeSkills(['React', 'Git', 'TypeScript', 'Docker', 'Figma']);
  assert.deepEqual(technical, ['React', 'TypeScript']);
  assert.deepEqual(tools, ['Git', 'Docker', 'Figma']);
});

test('builder PDF sections respect order and include new fields, omit empty', () => {
  const cv: CVBuilderData = {
    ...normalizeBuilderData(INITIAL_CV_BUILDER),
    sectionOrder: ['education', 'certifications', 'additional', 'summary', 'skills', 'experience', 'projects'],
  };
  const { title, subtitle, sections } = buildBuilderCVSections(cv, 'Frontend Developer');
  assert.ok(title.includes('Ayesha Khan'));
  assert.ok(subtitle.includes('linkedin.com/in/ayesha-demo'));
  assert.ok(subtitle.includes('github.com/ayesha-demo'));
  assert.deepEqual(sections.map((s) => s.heading), [
    'Education', 'Certifications', 'Additional Information', 'Professional Summary',
    'Skills', 'Experience', 'Projects',
  ]);
  const all = sections.flatMap((s) => s.lines).join('\n');
  assert.ok(all.includes('BS in Computer Science'));
  assert.ok(all.includes('Final-year project'));
  assert.ok(all.includes('React Fundamentals'));
  assert.ok(all.includes('Lead Frontend Developer'));
  assert.ok(all.includes('github.com/ayesha-demo/pulseboard'));
  assert.ok(all.includes('Soft skills: Communication'));
  assert.ok(all.includes('Languages: English, Urdu'));
  assert.ok(all.includes('Tools:'));
  assert.ok(!all.includes('Awards:')); // empty additional field omitted, not invented
  assert.ok(!all.includes('Publications:'));
});

test('empty builder produces no invented PDF sections', () => {
  const { sections, subtitle } = buildBuilderCVSections(EMPTY_CV_BUILDER, 'Frontend Developer');
  assert.deepEqual(sections, []);
  assert.equal(subtitle, '');
});

test('enhanced PDF sections omit empty fields', () => {
  const sections = buildEnhancedCVSections({
    score: 50, candidateName: 'X', contactLine: '', originalText: '',
    enhancedSummary: '', enhancedExperience: [], enhancedSkills: ['React'],
    missingKeywords: ['Docker'], suggestions: [], updatedAt: '', analysisSource: 'ai',
  });
  assert.deepEqual(sections.map((s) => s.heading), ['Aligned Skills']);
  assert.ok(!JSON.stringify(sections).includes('Docker'));
});

test('five templates are defined and visibly distinct in style', () => {
  const ids = Object.keys(CV_TEMPLATE_STYLES).sort();
  assert.deepEqual(ids, ['executive', 'graduate', 'minimal', 'modern', 'technical']);
  const signatures = new Set(Object.values(CV_TEMPLATE_STYLES).map((s) =>
    [s.font, s.headingColor, s.margin, s.centeredTitle, s.headingPrefix].join('|')));
  assert.equal(signatures.size, 5);
  assert.equal(CV_TEMPLATE_STYLES.technical.font, 'mono');
  assert.equal(CV_TEMPLATE_STYLES.executive.font, 'serif');
});

test('initial data: demo has new fields, empty defaults are blank', () => {
  assert.equal(INITIAL_CV_BUILDER.personal.linkedin, 'linkedin.com/in/ayesha-demo');
  assert.equal(INITIAL_CV_BUILDER.personal.github, 'github.com/ayesha-demo');
  assert.equal(INITIAL_CV_BUILDER.education[0].field, 'Computer Science');
  assert.ok(INITIAL_CV_BUILDER.education[0].achievements);
  assert.ok(INITIAL_CV_BUILDER.projects[0].role);
  assert.ok(INITIAL_CV_BUILDER.projects[0].link);
  assert.equal(INITIAL_CV_BUILDER.certifications?.length, 1);
  assert.ok(INITIAL_CV_BUILDER.additional?.languages.includes('Urdu'));
  assert.deepEqual(INITIAL_CV_BUILDER.sectionOrder, [...DEFAULT_CV_SECTION_ORDER]);
  assert.ok(SAMPLE_RAW_CV.includes('linkedin.com/in/ayesha-demo'));
  assert.ok(SAMPLE_RAW_CV.includes('Certifications'));

  assert.equal(EMPTY_CV_BUILDER.personal.linkedin, '');
  assert.equal(EMPTY_CV_BUILDER.personal.github, '');
  assert.deepEqual(EMPTY_CV_BUILDER.certifications, []);
  assert.equal(EMPTY_CV_BUILDER.additional?.courses, '');
  assert.deepEqual(EMPTY_CV_BUILDER.sectionOrder, [...DEFAULT_CV_SECTION_ORDER]);
  assert.equal(EMPTY_CV_BUILDER.projects[0].role, '');
  assert.equal(EMPTY_CV_BUILDER.education[0].field, '');
});

test('demo CV text analyses as a complete CV locally', () => {
  const result = analyzeCVText(SAMPLE_RAW_CV, { targetRole: 'Frontend Developer' });
  assert.ok(result.score >= 60, `demo CV score ${result.score}`);
  assert.ok(result.detectedSkills.includes('react'));
});
