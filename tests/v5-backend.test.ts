import test from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_PATH = ':memory:';

const {
  percentile, summariseSalaries, summariseSalariesByLevel, convertFromPkr,
  convertToPkr, inferExperienceLevel, normalizeExperienceLevel,
  representativeMonthlyPkr,
} = await import('../src/shared/salary');
const { buildExternalJobSearchLinks, JOB_SOURCE_CATALOGUE, normalizeCountryName } =
  await import('../src/shared/jobSources');
const {
  createUser, getUserByEmail, createSession, getSessionUser, verifyPassword,
  createPasswordReset, consumePasswordReset, hashResetToken, resetTokenExpiry,
  isResetTokenExpired, PASSWORD_RESET_TTL_MS, parseProfilePictureDataUrl,
  saveProfilePicture, getProfilePicture, deleteProfilePicture,
  saveUserState, loadUserState, extractExtraState,
} = await import('../server/db');
const {
  normalizeRemoteOkJob, parseRemoteOkJobs, normalizeWeWorkRemotelyJob,
  parseWeWorkRemotelyRss, normalizeAdzunaJob, normalizeJoobleJob,
  normalizeUsaJobsJob, matchesJobFilters, applyJobFilters, detectJobCountry,
  isHttpsUrl, configuredSourceStatus,
} = await import('../server/jobs');

// --- Salary pure logic -----------------------------------------------------

test('percentile interpolates and handles small samples', () => {
  assert.equal(percentile([], 50), null);
  assert.equal(percentile([100], 50), 100);
  assert.equal(percentile([100, 200, 300, 400], 50), 250);
  assert.equal(percentile([400, 100, 300, 200], 25), 175);
  assert.equal(percentile([100, 200, 300], 0), 100);
  assert.equal(percentile([100, 200, 300], 100), 300);
});

test('summariseSalaries requires n>=3 and converts currency', () => {
  const small = summariseSalaries([100000, 200000], 'PKR');
  assert.equal(small.sampleSize, 2);
  assert.equal(small.insufficientData, true);
  assert.equal(small.median, null);
  assert.equal(small.range, null);

  const none = summariseSalaries([], 'USD');
  assert.equal(none.insufficientData, true);
  assert.equal(none.median, null);

  const ok = summariseSalaries([100000, 200000, 300000, 400000], 'PKR');
  assert.equal(ok.insufficientData, false);
  assert.equal(ok.median, 250000);
  assert.equal(ok.p25, 175000);
  assert.equal(ok.p75, 325000);
  assert.deepEqual(ok.range, { min: 100000, max: 400000 });

  const usd = summariseSalaries([280000, 560000, 840000], 'USD');
  assert.equal(usd.median, 2000); // 560000 PKR / 280 approx rate
  assert.equal(usd.medianMonthlyPkr, 560000);
});

test('currency conversion round-trips with documented approx rates', () => {
  assert.equal(convertFromPkr(280000, 'USD'), 1000);
  assert.equal(convertToPkr(1000, 'USD'), 280000);
  assert.equal(convertFromPkr(123456, 'PKR'), 123456);
  assert.equal(convertFromPkr(76000, 'AED'), 1000);
});

test('level buckets need n>=2 per level, else null', () => {
  const byLevel = summariseSalariesByLevel([
    { monthlyPkr: 100000, level: 'entry' },
    { monthlyPkr: 140000, level: 'entry' },
    { monthlyPkr: 300000, level: 'mid' },
    { monthlyPkr: 500000, level: 'senior' },
    { monthlyPkr: 700000, level: 'senior' },
    { monthlyPkr: 999999, level: null },
  ], 'PKR');
  assert.equal(byLevel.entry?.median, 120000);
  assert.equal(byLevel.entry?.sampleSize, 2);
  assert.equal(byLevel.mid, null); // only one mid salary
  assert.equal(byLevel.senior?.median, 600000);
});

test('experience level inference never guesses mid by default', () => {
  assert.equal(inferExperienceLevel('Senior Frontend Engineer'), 'senior');
  assert.equal(inferExperienceLevel('Junior Developer'), 'entry');
  assert.equal(inferExperienceLevel('Software Intern'), 'entry');
  assert.equal(inferExperienceLevel('Frontend Engineer'), null);
  assert.equal(inferExperienceLevel('Developer, 5+ years'), 'senior');
  assert.equal(normalizeExperienceLevel('Mid-level'), 'mid');
  assert.equal(normalizeExperienceLevel(''), null);
  assert.equal(representativeMonthlyPkr(100000, 200000), 150000);
  assert.equal(representativeMonthlyPkr(100000, null), 100000);
  assert.equal(representativeMonthlyPkr(null, null), null);
});

// --- Password reset ----------------------------------------------------------

test('reset token: hash stored, 30m expiry, single-use, sessions deleted', () => {
  const user = createUser('Reset User', 'reset@example.com', 'old-password-1');
  const session = createSession(user.id);
  assert.equal(getSessionUser(session)?.id, user.id);

  const now = new Date('2026-12-20T10:00:00.000Z');
  const { token, expiresAt } = createPasswordReset(user.id, now);
  assert.ok(token.length >= 32);
  assert.equal(expiresAt, new Date(now.getTime() + PASSWORD_RESET_TTL_MS).toISOString());
  assert.equal(resetTokenExpiry(now), expiresAt);
  assert.notEqual(hashResetToken(token), token);
  assert.equal(isResetTokenExpired(expiresAt, now), false);
  assert.equal(isResetTokenExpired(expiresAt, new Date(now.getTime() + PASSWORD_RESET_TTL_MS + 1)), true);

  // Wrong token does nothing.
  assert.equal(consumePasswordReset('not-the-token', 'new-password-1', now), null);
  // Expired token is rejected.
  const later = new Date(now.getTime() + PASSWORD_RESET_TTL_MS + 1000);
  assert.equal(consumePasswordReset(token, 'new-password-1', later), null);

  // Fresh token works exactly once and kills sessions.
  const second = createPasswordReset(user.id, now);
  const done = consumePasswordReset(second.token, 'new-password-1', now);
  assert.equal(done?.id, user.id);
  assert.equal(verifyPassword('new-password-1', getUserByEmail('reset@example.com')!.passwordHash), true);
  assert.equal(getSessionUser(session), null);
  assert.equal(consumePasswordReset(second.token, 'another-password-1', now), null);
});

test('new reset token invalidates the previous one', () => {
  const user = getUserByEmail('reset@example.com')!;
  const first = createPasswordReset(user.id);
  const second = createPasswordReset(user.id);
  assert.equal(consumePasswordReset(first.token, 'password-12345'), null);
  assert.equal(consumePasswordReset(second.token, 'password-12345')?.id, user.id);
});

// --- Profile picture + generic state ----------------------------------------

const PNG_1PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';

test('profile picture validation checks signature, type and size', () => {
  const ok = parseProfilePictureDataUrl(PNG_1PX);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.mimeType, 'image/png');

  // Declared PNG but bytes are not a PNG.
  const fake = parseProfilePictureDataUrl(
    `data:image/png;base64,${Buffer.from('hello world, not an image').toString('base64')}`,
  );
  assert.equal(fake.ok, false);
  // Unsupported type.
  assert.equal(parseProfilePictureDataUrl('data:image/gif;base64,R0lGODlhAQABAAAAACw=').ok, false);
  assert.equal(parseProfilePictureDataUrl('not a data url').ok, false);
  // Oversize (> 1.5 MB) even with a real PNG signature.
  const big = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(1_600_000),
  ]);
  assert.equal(parseProfilePictureDataUrl(`data:image/png;base64,${big.toString('base64')}`).ok, false);
  // JPEG + WebP signatures.
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
  assert.equal(parseProfilePictureDataUrl(`data:image/jpeg;base64,${jpeg.toString('base64')}`).ok, true);
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]);
  assert.equal(parseProfilePictureDataUrl(`data:image/webp;base64,${webp.toString('base64')}`).ok, true);
});

test('profile picture saves, loads and deletes', () => {
  const user = getUserByEmail('reset@example.com')!;
  const parsed = parseProfilePictureDataUrl(PNG_1PX);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  saveProfilePicture(user.id, parsed.mimeType, parsed.data);
  const loaded = getProfilePicture(user.id);
  assert.equal(loaded?.mimeType, 'image/png');
  assert.ok(loaded && loaded.data.length > 0);
  deleteProfilePicture(user.id);
  assert.equal(getProfilePicture(user.id), null);
});

test('unknown top-level state fields survive save/load (cvVersions etc.)', () => {
  const user = createUser('State User', 'state@example.com', 'password-123');
  saveUserState(user.id, {
    user: { name: 'State User', email: 'state@example.com', headline: '', location: '', avatarUrl: '' },
    targetJobTitle: 'Frontend Engineer',
    builderData: { skills: ['React'] },
    enhancedCV: null,
    preferences: {},
    savedJobs: [], reports: [], activities: [], notifications: [],
    completedSteps: {}, cvsCreatedCount: 2,
    cvVersions: [{ id: 'cv-1', name: 'V1' }],
    analyzerHistory: [{ id: 'a-1', score: 70 }],
    settings: { theme: 'dark' },
  });
  const loaded = loadUserState(user.id);
  assert.equal(loaded.targetJobTitle, 'Frontend Engineer');
  assert.deepEqual(loaded.cvVersions, [{ id: 'cv-1', name: 'V1' }]);
  assert.deepEqual(loaded.analyzerHistory, [{ id: 'a-1', score: 70 }]);
  assert.deepEqual(loaded.settings, { theme: 'dark' });
  assert.deepEqual(
    Object.keys(extractExtraState({ user: {}, cvVersions: [], x: 1 })).sort(),
    ['cvVersions', 'x'],
  );
});

// --- Provider normalisers ------------------------------------------------------

test('RemoteOK: terms element skipped, USD/year salary, link-back URL', () => {
  const jobs = parseRemoteOkJobs([
    { legal: 'Terms: link back to RemoteOK', last_updated: 123 },
    {
      id: '12345', slug: 'remote-senior-react-dev', position: 'Senior React Developer',
      company: 'RemoteCo', location: 'Worldwide', description: '<p>React and TypeScript</p>',
      tags: ['react', 'typescript'], date: '2026-12-18T00:00:00.000Z',
      url: 'https://remoteok.com/remote-jobs/remote-senior-react-dev-12345',
      salary_min: 60000, salary_max: 90000,
    },
    {
      id: '999', position: 'Backend Developer', company: 'NoPayCo', location: '',
      description: 'Node role', tags: [], url: 'https://remoteok.com/remote-jobs/x-999',
      salary_min: 0, salary_max: 0,
    },
  ]);
  assert.equal(jobs.length, 2);
  assert.equal(jobs[0].source, 'RemoteOK');
  assert.equal(jobs[0].level, 'senior');
  assert.equal(jobs[0].salaryDisclosed, true);
  assert.equal(jobs[0].minMonthlyPkr, 1400000); // 60000*280/12
  assert.equal(jobs[0].maxMonthlyPkr, 2100000);
  assert.match(jobs[0].applyUrl, /remoteok\.com/);
  assert.equal(jobs[1].salaryDisclosed, false);
  assert.equal(jobs[1].salaryRange, 'Salary not disclosed');
  assert.equal(normalizeRemoteOkJob({ position: 'X' }), null);
});

test('We Work Remotely RSS: Company: Title, region/country/type/skills', () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <item>
      <title><![CDATA[Acme Inc: Senior Frontend Engineer]]></title>
      <link>https://weworkremotely.com/remote-jobs/acme-senior-frontend</link>
      <description><![CDATA[<p>Build React apps &amp; TypeScript</p>]]></description>
      <pubDate>Fri, 18 Dec 2026 10:00:00 GMT</pubDate>
      <region>Anywhere in the World</region>
      <country></country>
      <type>Full-Time</type>
      <skills>React, TypeScript</skills>
      <guid>https://weworkremotely.com/remote-jobs/acme-senior-frontend</guid>
    </item>
    <item>
      <title>Beta GmbH: Backend Developer</title>
      <link>https://weworkremotely.com/remote-jobs/beta-backend</link>
      <description>Node and PostgreSQL</description>
      <pubDate>Thu, 17 Dec 2026 10:00:00 GMT</pubDate>
      <region>Europe</region><country>Germany</country><type>Contract</type>
    </item>
  </channel></rss>`;
  const jobs = parseWeWorkRemotelyRss(xml);
  assert.equal(jobs.length, 2);
  assert.equal(jobs[0].company, 'Acme Inc');
  assert.equal(jobs[0].title, 'Senior Frontend Engineer');
  assert.equal(jobs[0].source, 'We Work Remotely');
  assert.equal(jobs[0].employmentType, 'Full-time');
  assert.equal(jobs[0].salaryDisclosed, false);
  assert.ok(jobs[0].keySkills.includes('react'));
  assert.equal(jobs[1].company, 'Beta GmbH');
  assert.equal(jobs[1].country, 'Germany');
  assert.equal(normalizeWeWorkRemotelyJob({ title: 'No link here' }), null);
});

test('Adzuna: disclosed vs predicted salary, country currency', () => {
  const disclosed = normalizeAdzunaJob({
    id: 'a1', title: 'Frontend Developer',
    company: { display_name: 'LondonCo' },
    location: { display_name: 'London, UK' },
    description: 'React role', created: '2026-12-18T00:00:00Z',
    redirect_url: 'https://www.adzuna.co.uk/jobs/details/a1',
    salary_min: 50000, salary_max: 70000, salary_is_predicted: 0,
    contract_time: 'full_time',
  }, { countryCode: 'gb' });
  assert.equal(disclosed?.source, 'Adzuna');
  assert.equal(disclosed?.country, 'United Kingdom');
  assert.equal(disclosed?.salaryDisclosed, true);
  assert.equal(disclosed?.minMonthlyPkr, Math.round(50000 * 355 / 12));

  const predicted = normalizeAdzunaJob({
    id: 'a2', title: 'Frontend Developer',
    company: { display_name: 'LondonCo' },
    location: { display_name: 'London, UK' },
    description: 'React role', created: '2026-12-18T00:00:00Z',
    redirect_url: 'https://www.adzuna.co.uk/jobs/details/a2',
    salary_min: 50000, salary_max: 70000, salary_is_predicted: 1,
  }, { countryCode: 'gb' });
  // Predicted = estimated by Adzuna, never shown as disclosed.
  assert.equal(predicted?.salaryDisclosed, false);
  assert.equal(predicted?.minMonthlyPkr, null);
});

test('Jooble and USAJOBS normalisers', () => {
  const jooble = normalizeJoobleJob({
    id: 7, title: 'React Developer', company: 'KarachiSoft',
    location: 'Karachi, Pakistan', snippet: 'React and JavaScript role',
    salary: 'PKR 150,000 per month', type: 'Full-time',
    link: 'https://jooble.org/jdp/7', updated: '2026-12-18T00:00:00Z',
  });
  assert.equal(jooble?.source, 'Jooble');
  assert.equal(jooble?.country, 'Pakistan');
  assert.equal(jooble?.minMonthlyPkr, 150000);

  const usa = normalizeUsaJobsJob({
    MatchedObjectDescriptor: {
      PositionID: 'US-1', PositionTitle: 'IT Specialist (Software)',
      OrganizationName: 'Department of Examples',
      PositionLocationDisplay: 'Washington, DC',
      PositionURI: 'https://www.usajobs.gov/job/US-1',
      PublicationStartDate: '2026-12-18T00:00:00Z',
      PositionRemuneration: [{
        MinimumRange: '80000', MaximumRange: '100000', RateIntervalCode: 'PA',
      }],
      PositionSchedule: [{ Name: 'Full-time' }],
      UserArea: { Details: { JobSummary: 'Build software with Python and SQL.' } },
    },
  });
  assert.equal(usa?.source, 'USAJOBS');
  assert.equal(usa?.country, 'United States');
  assert.equal(usa?.salaryDisclosed, true);
  assert.equal(usa?.minMonthlyPkr, Math.round(80000 * 280 / 12));
  assert.equal(usa?.employmentType, 'Full-time');
});

test('non-https apply URLs are rejected by normalisers', () => {
  assert.equal(isHttpsUrl('https://example.com/job'), true);
  assert.equal(isHttpsUrl('http://example.com/job'), false);
  assert.equal(normalizeJoobleJob({
    title: 'Dev', company: 'Co', link: 'http://insecure.example/job',
  }), null);
});

test('configuredSourceStatus reflects env keys without fetching', () => {
  const none = configuredSourceStatus({});
  assert.equal(none.find((s) => s.name === 'RemoteOK')?.status, 'integrated');
  assert.equal(none.find((s) => s.name === 'Adzuna')?.status, 'key-required');
  const some = configuredSourceStatus({ JOOBLE_API_KEY: 'x' });
  assert.equal(some.find((s) => s.name === 'Jooble')?.status, 'integrated');
  assert.equal(some.find((s) => s.name === 'USAJOBS')?.status, 'key-required');
});

// --- Filters + external links ---------------------------------------------------

const baseJob = {
  title: 'Senior React Developer', company: 'Acme', location: 'Lahore, Pakistan',
  workMode: 'On-site / Hybrid', source: 'Jooble', country: 'Pakistan',
  level: 'senior' as const, postedAt: new Date().toISOString(),
  keySkills: ['react', 'typescript'], summary: 'React role', description: 'TypeScript and React',
};
const remoteWorldwide = {
  ...baseJob, title: 'Frontend Engineer', company: 'RemoteCo',
  location: 'Worldwide', workMode: 'Remote', source: 'RemoteOK',
  country: 'Remote', level: '' as const,
};

test('job filters: country, city, level, source, company, keywords, recency', () => {
  assert.equal(matchesJobFilters(baseJob, { jobTitle: 'React', country: 'Pakistan' }), true);
  assert.equal(matchesJobFilters(remoteWorldwide, { jobTitle: 'React', country: 'Pakistan' }), true);
  assert.equal(matchesJobFilters(baseJob, { jobTitle: 'React', country: 'United Kingdom' }), false);
  assert.equal(matchesJobFilters(remoteWorldwide, { jobTitle: 'React', country: 'UK' }), true); // worldwide remote
  assert.equal(matchesJobFilters(baseJob, { jobTitle: 'React', country: 'Remote' }), false);
  assert.equal(matchesJobFilters(remoteWorldwide, { jobTitle: 'React', country: 'Remote' }), true);
  assert.equal(matchesJobFilters(baseJob, { jobTitle: 'React', city: 'Lahore' }), true);
  assert.equal(matchesJobFilters(baseJob, { jobTitle: 'React', city: 'Karachi' }), false);
  assert.equal(matchesJobFilters(baseJob, { jobTitle: 'React', level: 'Senior' }), true);
  assert.equal(matchesJobFilters(baseJob, { jobTitle: 'React', level: 'entry' }), false);
  assert.equal(matchesJobFilters(baseJob, { jobTitle: 'React', source: 'jooble' }), true);
  assert.equal(matchesJobFilters(baseJob, { jobTitle: 'React', source: 'RemoteOK' }), false);
  assert.equal(matchesJobFilters(baseJob, { jobTitle: 'React', company: 'acm' }), true);
  assert.equal(matchesJobFilters(baseJob, { jobTitle: 'React', keywords: 'react, typescript' }), true);
  assert.equal(matchesJobFilters(baseJob, { jobTitle: 'React', keywords: ['react', 'python'] }), false);
  const old = { ...baseJob, postedAt: new Date(Date.now() - 40 * 86400000).toISOString() };
  assert.equal(matchesJobFilters(old, { jobTitle: 'React', postedWithinDays: 7 }), false);
  assert.equal(matchesJobFilters(old, { jobTitle: 'React', postedWithinDays: 60 }), true);
  assert.equal(detectJobCountry('Dubai, UAE', 'On-site'), 'United Arab Emirates');
  assert.equal(normalizeCountryName('UAE'), 'United Arab Emirates');
  assert.equal(
    applyJobFilters([baseJob as any, remoteWorldwide as any], { jobTitle: 'x', country: 'Remote' }).length,
    1,
  );
});

test('external links: all eight boards, labelled external, query encoded', () => {
  const links = buildExternalJobSearchLinks({
    query: 'Frontend Developer', country: 'Pakistan', city: 'Lahore',
  });
  assert.deepEqual(links.map((l) => l.name), [
    'LinkedIn', 'Indeed', 'Glassdoor', 'Google Jobs',
    'Wellfound', 'Rozee.pk', 'Mustakbil', 'BrightSpyre',
  ]);
  for (const link of links) {
    assert.equal(link.external, true);
    assert.equal(link.kind, 'external-link');
    assert.match(link.url, /^https:\/\//);
    assert.match(link.label, /external/i);
  }
  assert.match(links[0].url, /linkedin\.com\/jobs\/search\/\?keywords=Frontend%20Developer/);
  assert.match(links[1].url, /pk\.indeed\.com/); // Pakistan Indeed domain
  assert.match(links[5].url, /rozee\.pk\/job\/jsearch\/q\/frontend-developer/);
  const uk = buildExternalJobSearchLinks({ query: 'Dev', country: 'UK' });
  assert.match(uk[1].url, /uk\.indeed\.com/);
});

test('source catalogue separates integrated, key-required and external', () => {
  const byKind = (kind: string) => JOB_SOURCE_CATALOGUE.filter((s) => s.kind === kind).map((s) => s.name);
  assert.deepEqual(byKind('integrated'), ['Arbeitnow', 'Remotive', 'RemoteOK', 'We Work Remotely']);
  assert.deepEqual(byKind('key-required'), ['Adzuna', 'Jooble', 'USAJOBS']);
  assert.equal(byKind('external-link').length, 8);
});
