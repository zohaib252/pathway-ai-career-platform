/**
 * Screen 4: CV Step (Step 2 of 6)
 * Two clear paths: (1) Upload an existing CV for deterministic local
 * section-wise analysis (src/shared/cvAnalysis) plus optional AI
 * suggestions that are applied only after per-item user approval, or
 * (2) Build a CV in 6 steps with 5 templates, reorderable sections,
 * saved versions per target role and a live preview.
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  Upload,
  FilePlus2,
  Download,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Trash2,
  RefreshCw,
  ShieldCheck,
  FileText,
  Copy,
  Sparkles,
  Loader2,
  X,
  ArrowUp,
  ArrowDown,
  Save,
  Layers,
  ListChecks,
} from 'lucide-react';
import { CVBuilderData, CVTemplateId, EnhancedCVResult, SavedCVVersion } from '../types';
import {
  CV_TEMPLATE_STYLES,
  downloadBuilderCVPdf,
  downloadEnhancedCVPdf,
  downloadSimplePdf,
  extractTextFromFile,
  validateCVUploadFile,
} from '../utils/pdfExport';
import {
  analyzeCVText,
  categorizeSkills,
  composeApprovedCVText,
  CV_SCORING_RUBRIC,
  CV_SECTION_LABELS,
  isToolSkill,
  normalizeBuilderData,
  normalizeCVSectionOrder,
  type CVAnalysisResult,
  type CVBuilderSectionId,
} from '../shared/cvAnalysis';

interface CVScreenProps {
  targetJobTitle: string;
  enhancedCV: EnhancedCVResult;
  onUpdateEnhancedCV: (result: EnhancedCVResult) => void;
  builderData: CVBuilderData;
  onUpdateBuilderData: (data: CVBuilderData) => void;
  onContinueToPreferences: () => void;
  onToast: (type: 'success' | 'warning' | 'info', text: string) => void;
  /** Optional persistence for named CV versions (App-owned). When absent,
   *  versions are kept in local component state for this session only. */
  cvVersions?: SavedCVVersion[];
  onSaveCVVersion?: (version: SavedCVVersion) => void;
  onDeleteCVVersion?: (id: string) => void;
}

const BUILDER_STEPS = ['Personal', 'Education', 'Experience', 'Skills', 'Projects', 'Certifications & Additional'] as const;

const TARGET_ROLES = [
  'Frontend Developer',
  'Backend Developer',
  'Full Stack Developer',
  'MERN Stack Developer',
  'React Native Developer',
  'Flutter Developer',
  'Data Analyst',
  'QA Engineer',
  'DevOps Engineer',
  'UI/UX Designer',
] as const;

const SKILL_SUGGESTIONS = [
  'React', 'TypeScript', 'JavaScript', 'Node.js', 'Express', 'MongoDB', 'MySQL',
  'PostgreSQL', 'Python', 'Django', 'Flutter', 'Dart', 'React Native', 'Firebase',
  'Git', 'GitHub', 'REST APIs', 'Tailwind CSS', 'Next.js', 'Laravel', 'PHP',
  'Java', 'C#', 'ASP.NET', 'Docker', 'AWS', 'Figma', 'Manual Testing',
  'Selenium', 'Postman', 'SQL', 'Power BI', 'Excel',
];

const inputCls =
  'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-600 focus:outline-none focus:ring-2 focus:ring-violet-600/25 dark:border-slate-700 dark:bg-slate-950 dark:text-white';
const labelCls = 'block text-xs font-semibold text-slate-700 dark:text-slate-300';
const cardCls =
  'rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900';

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function CVScreen({
  targetJobTitle,
  enhancedCV,
  onUpdateEnhancedCV,
  builderData: rawBuilderData,
  onUpdateBuilderData,
  onContinueToPreferences,
  onToast,
  cvVersions,
  onSaveCVVersion,
  onDeleteCVVersion,
}: CVScreenProps) {
  // Fill v5 fields for data saved by older versions; content is preserved.
  const builderData = useMemo(() => normalizeBuilderData(rawBuilderData), [rawBuilderData]);
  const [selectedMode, setSelectedMode] = useState<'choose' | 'upload' | 'create'>('choose');
  const [rawInputText, setRawInputText] = useState(enhancedCV.originalText || '');
  const [fileInfo, setFileInfo] = useState<{ name: string; size: number } | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [analyseError, setAnalyseError] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isEnhancing, setIsEnhancing] = useState(false);

  const initialRole = (TARGET_ROLES as readonly string[]).includes(targetJobTitle)
    ? targetJobTitle
    : 'custom';
  const [roleChoice, setRoleChoice] = useState<string>(initialRole);
  const [customRole, setCustomRole] = useState(initialRole === 'custom' ? targetJobTitle : '');
  const effectiveRole = roleChoice === 'custom' ? customRole.trim() : roleChoice;

  const [jobDescription, setJobDescription] = useState('');
  const [localAnalysis, setLocalAnalysis] = useState<CVAnalysisResult | null>(null);
  // AI enhance results land here first and are NEVER auto-applied: the user
  // accepts/rejects each item, then explicitly applies the approved ones.
  const [pendingEnhanced, setPendingEnhanced] = useState<EnhancedCVResult | null>(null);
  const [decisions, setDecisions] = useState<Record<string, 'accepted' | 'rejected'>>({});
  const [localVersions, setLocalVersions] = useState<SavedCVVersion[]>([]);
  const [versionName, setVersionName] = useState('');
  const [newTool, setNewTool] = useState('');
  const [newSoftSkill, setNewSoftSkill] = useState('');
  const [newLanguage, setNewLanguage] = useState('');
  const [customTools, setCustomTools] = useState<string[]>([]);
  const versions = cvVersions ?? localVersions;

  const [builderStep, setBuilderStep] = useState(0);
  const [templateId, setTemplateId] = useState<CVTemplateId>('modern');
  const [newSkill, setNewSkill] = useState('');
  const [builderError, setBuilderError] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const wordCount = useMemo(
    () => (rawInputText.trim() ? rawInputText.trim().split(/\s+/).length : 0),
    [rawInputText]
  );
  const canAnalyse =
    rawInputText.trim().length >= 30 && effectiveRole.length > 0 && !isEnhancing && !isExtracting;
  const hasResult = enhancedCV.analysisSource === 'ai' || enhancedCV.analysisSource === 'demo';

  const handleFileProcess = async (file: File) => {
    const validationErr = validateCVUploadFile(file);
    if (validationErr) {
      setUploadError(validationErr);
      onToast('warning', validationErr);
      return;
    }
    setUploadError('');
    setAnalyseError('');
    setIsExtracting(true);
    try {
      const extracted = await extractTextFromFile(file);
      setFileInfo({ name: file.name, size: file.size });
      setRawInputText(extracted);
      onToast('success', `Text extracted from "${file.name}". Review or edit it below, then click Analyse.`);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Could not extract text from this file. Please paste your CV text manually below.';
      setUploadError(message);
      onToast('warning', message);
    } finally {
      setIsExtracting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await handleFileProcess(file);
  };

  const handleEnhanceCV = async () => {
    if (!effectiveRole) {
      setAnalyseError('Choose a target role first so the analysis can check alignment for that role.');
      return;
    }
    if (rawInputText.trim().length < 30) {
      setAnalyseError('Add at least a few lines of CV text (upload a file or paste text) before analysing.');
      return;
    }
    setAnalyseError('');
    setIsEnhancing(true);
    try {
      const response = await fetch('/api/cv/enhance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText: rawInputText, targetJobTitle: effectiveRole }),
      });
      if (response.ok) {
        const data = await response.json();
        const updated: EnhancedCVResult = {
          score: Math.max(0, Math.min(100, Number(data.score) || 0)),
          candidateName: data.candidateName || builderData.personal.fullName || 'Candidate',
          contactLine:
            data.contactLine || `${builderData.personal.email} · ${builderData.personal.location}`,
          originalText: rawInputText,
          enhancedSummary: data.enhancedSummary || '',
          enhancedExperience: Array.isArray(data.enhancedExperience) ? data.enhancedExperience : [],
          enhancedSkills: Array.isArray(data.enhancedSkills) ? data.enhancedSkills : [],
          missingKeywords: Array.isArray(data.missingKeywords) ? data.missingKeywords : [],
          suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
          updatedAt: 'Just now',
          analysisSource: 'ai',
        };
        setPendingEnhanced(updated);
        setDecisions({});
        onToast('success', `AI suggestions ready for ${effectiveRole}. Review and accept/reject each item — nothing has been applied to your CV yet.`);
      } else {
        const data = await response.json().catch(() => ({}));
        const msg = data.error
          ? `${data.error}${data.action ? ` ${data.action}` : ''} No score was generated and your CV text is unchanged.`
          : 'AI CV analysis is unavailable right now, so no score was generated. Your CV text is unchanged — please try again later.';
        setLocalAnalysis(analyzeCVText(rawInputText, { targetRole: effectiveRole, jobDescription }));
        setAnalyseError(`${msg} A deterministic local analysis (no AI) is shown below instead.`);
        onToast('warning', msg);
      }
    } catch {
      const msg =
        'Could not reach the AI CV analysis service, so no AI score was generated. Your CV text is unchanged — check the server connection and try again.';
      setLocalAnalysis(analyzeCVText(rawInputText, { targetRole: effectiveRole, jobDescription }));
      setAnalyseError(`${msg} A deterministic local analysis (no AI) is shown below instead.`);
      onToast('warning', msg);
    } finally {
      setIsEnhancing(false);
    }
  };

  const enhancedPlainText = useMemo(() => {
    const lines = [
      enhancedCV.candidateName,
      enhancedCV.contactLine,
      '',
      'SUMMARY',
      enhancedCV.enhancedSummary,
      '',
      'SKILLS',
      enhancedCV.enhancedSkills.join(' · '),
      '',
      'EXPERIENCE HIGHLIGHTS',
      ...enhancedCV.enhancedExperience.map((b) => `- ${b}`),
    ];
    return lines.join('\n').trim();
  }, [enhancedCV]);

  const copyEnhanced = async () => {
    try {
      await navigator.clipboard.writeText(enhancedPlainText);
      onToast('success', 'Enhanced CV text copied — paste it into your document or application.');
    } catch {
      onToast('warning', 'Copy was blocked by the browser. Select the enhanced text and copy it manually.');
    }
  };

  // Strengths are derived only from fields the analysis actually returned.
  const strengths: string[] = [];
  if (hasResult) {
    if (enhancedCV.enhancedSkills.length > 0)
      strengths.push(
        `Relevant skills already present: ${enhancedCV.enhancedSkills.slice(0, 6).join(', ')}${enhancedCV.enhancedSkills.length > 6 ? '…' : ''}`
      );
    if (enhancedCV.enhancedSummary.trim())
      strengths.push('A professional summary could be built from your CV content for this role.');
    if (enhancedCV.enhancedExperience.length > 0)
      strengths.push(`${enhancedCV.enhancedExperience.length} experience highlight${enhancedCV.enhancedExperience.length === 1 ? '' : 's'} identified from your CV.`);
    if (enhancedCV.missingKeywords.length === 0)
      strengths.push('No major missing keywords were flagged for this target role.');
  }

  const groupedSuggestions = useMemo(() => {
    const groups = new Map<string, typeof enhancedCV.suggestions>();
    for (const sug of enhancedCV.suggestions) {
      const key = sug.category || 'General';
      groups.set(key, [...(groups.get(key) || []), sug]);
    }
    return [...groups.entries()];
  }, [enhancedCV.suggestions]);

  const scoreBand =
    enhancedCV.score >= 80
      ? 'Strong alignment — your CV already covers most keywords expected for this role.'
      : enhancedCV.score >= 60
        ? 'Moderate alignment — a solid base, with some role keywords still missing.'
        : enhancedCV.score >= 40
          ? 'Developing alignment — several important role keywords or sections need work.'
          : 'Low alignment for this role — use the missing keywords and suggestions below to strengthen it.';

  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (enhancedCV.score / 100) * circumference;

  // ---------- Builder helpers ----------
  const validatePersonal = (): string => {
    if (!builderData.personal.fullName.trim()) return 'Full name is required so it can appear on your CV.';
    if (!builderData.personal.email.trim()) return 'Email address is required so employers can contact you.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(builderData.personal.email.trim()))
      return 'That email address does not look valid — check it and try again.';
    const phone = builderData.personal.phone.trim();
    if (phone && !/^[+()\d][\d\s()-]{6,}$/.test(phone))
      return 'That phone number does not look valid — use a format like 03XX-XXXXXXX or +92 3XX XXXXXXX.';
    for (const [label, value] of [
      ['LinkedIn', builderData.personal.linkedin || ''],
      ['GitHub', builderData.personal.github || ''],
      ['Portfolio', builderData.personal.website],
    ] as const) {
      const v = value.trim();
      if (v && !v.includes('.')) return `That ${label} link does not look like a URL — e.g. ${label === 'LinkedIn' ? 'linkedin.com/in/your-name' : label === 'GitHub' ? 'github.com/your-username' : 'your-site.example.com'}.`;
    }
    return '';
  };

  const validateBuilderStep = (step: number): string => {
    if (step === 0) return validatePersonal();
    if (step === 1) {
      const partial = builderData.education.find(
        (e) => (e.school.trim() || e.degree.trim() || (e.field || '').trim()) && !(e.school.trim() && e.degree.trim())
      );
      if (partial) return 'Each education entry needs both the institution and the degree (or clear the entry).';
    }
    if (step === 2) {
      const partial = builderData.experience.find(
        (e) => (e.role.trim() || e.company.trim() || e.highlights.trim()) && !(e.role.trim() && e.company.trim())
      );
      if (partial) return 'Each experience entry needs both a job title and a company (or clear the entry). Internships and freelance work count.';
    }
    if (step === 3 && builderData.skills.length === 0)
      return 'Add at least one skill you genuinely have before continuing.';
    if (step === 4) {
      const partial = builderData.projects.find(
        (proj) => (proj.techStack.trim() || proj.outcome.trim() || (proj.link || '').trim()) && !proj.name.trim()
      );
      if (partial) return 'Each project needs a name (or clear the entry).';
      const badLink = builderData.projects.find((proj) => (proj.link || '').trim() && !(proj.link || '').includes('.'));
      if (badLink) return 'That project link does not look like a URL — e.g. github.com/your-username/project.';
    }
    if (step === 5) {
      const partial = (builderData.certifications || []).find(
        (c) => (c.issuer.trim() || c.year.trim()) && !c.name.trim()
      );
      if (partial) return 'Each certification needs a name (or clear the entry).';
    }
    return '';
  };

  const handleNextBuilderStep = () => {
    const err = validateBuilderStep(builderStep);
    if (err) {
      setBuilderError(err);
      return;
    }
    setBuilderError('');
    setBuilderStep((prev) => Math.min(BUILDER_STEPS.length - 1, prev + 1));
  };

  const addSkill = (skill?: string) => {
    const trimmed = (skill ?? newSkill).trim();
    if (!trimmed) return;
    if (builderData.skills.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      onToast('info', `"${trimmed}" is already in your skills list.`);
    } else {
      onUpdateBuilderData({ ...builderData, skills: [...builderData.skills, trimmed] });
    }
    setNewSkill('');
  };

  const downloadBuilder = () => {
    const err = validatePersonal();
    if (err) {
      setBuilderError(err);
      setBuilderStep(0);
      onToast('warning', err);
      return;
    }
    downloadBuilderCVPdf(builderData, effectiveRole || targetJobTitle, templateId);
    onToast('success', 'Your CV was downloaded as a PDF.');
  };


  // ---------- Local (deterministic) analysis ----------
  const runLocalAnalysis = () => {
    if (rawInputText.trim().length < 30) {
      setAnalyseError('Add at least a few lines of CV text (upload a file or paste text) before analysing.');
      return;
    }
    setAnalyseError('');
    const result = analyzeCVText(rawInputText, { targetRole: effectiveRole, jobDescription });
    setLocalAnalysis(result);
    onToast('success', `Local CV analysis complete: ${result.score}/100 (deterministic rubric, no AI used).`);
  };

  const downloadImprovedCV = () => {
    // Only user-approved AI items are included; with none approved this is
    // exactly the user's original text. Missing keywords are never inserted.
    const approved = enhancedCV.analysisSource === 'ai' ? enhancedCV : null;
    const text = composeApprovedCVText({
      candidateName: approved?.candidateName,
      contactLine: approved?.contactLine,
      originalText: rawInputText || enhancedCV.originalText,
      approvedSummary: approved?.enhancedSummary,
      approvedBullets: approved?.enhancedExperience,
      approvedSkills: approved?.enhancedSkills,
    });
    downloadSimplePdf(
      'Improved_CV.pdf',
      approved ? `${approved.candidateName} - ${effectiveRole || targetJobTitle}` : 'Your CV (original text)',
      approved ? approved.contactLine : 'Unchanged original CV text — no AI items were approved',
      [{ heading: approved ? 'Improved CV (approved items + original)' : 'CV', lines: text.split('\n') }],
      { template: templateId }
    );
    onToast('success', approved ? 'Improved CV downloaded — it contains only items you approved, plus your original text.' : 'CV downloaded as PDF (your original text, unchanged).');
  };

  // ---------- AI approval ----------
  const decide = (key: string, value: 'accepted' | 'rejected') =>
    setDecisions((prev) => ({ ...prev, [key]: value }));
  const acceptedCount = Object.values(decisions).filter((d) => d === 'accepted').length;

  const applyApproved = () => {
    if (!pendingEnhanced) return;
    if (acceptedCount === 0) {
      onToast('warning', 'Accept at least one AI item first, or discard the suggestions. Nothing is applied automatically.');
      return;
    }
    const approved: EnhancedCVResult = {
      ...pendingEnhanced,
      enhancedSummary: decisions.summary === 'accepted' ? pendingEnhanced.enhancedSummary : '',
      enhancedExperience: pendingEnhanced.enhancedExperience.filter((_, i) => decisions[`bullet-${i}`] === 'accepted'),
      enhancedSkills: pendingEnhanced.enhancedSkills.filter((_, i) => decisions[`skill-${i}`] === 'accepted'),
      suggestions: pendingEnhanced.suggestions.filter((_, i) => decisions[`suggestion-${i}`] === 'accepted'),
    };
    onUpdateEnhancedCV(approved);
    setPendingEnhanced(null);
    setDecisions({});
    onToast('success', 'Approved items applied. Rejected/undecided AI content was not added to your CV.');
  };

  const approvalRow = (key: string, title: string, body: string) => (
    <div key={key} className="flex flex-wrap items-start justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-950">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold uppercase tracking-wide text-violet-700 dark:text-violet-400">{title}</p>
        <p className="mt-0.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">{body}</p>
      </div>
      <div className="flex shrink-0 gap-2">
        <button type="button" onClick={() => decide(key, 'accepted')} aria-pressed={decisions[key] === 'accepted'}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${decisions[key] === 'accepted' ? 'bg-violet-600 text-white' : 'border border-violet-600 text-violet-700 hover:bg-violet-50 dark:text-violet-400'}`}>
          Accept
        </button>
        <button type="button" onClick={() => decide(key, 'rejected')} aria-pressed={decisions[key] === 'rejected'}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${decisions[key] === 'rejected' ? 'bg-rose-600 text-white' : 'border border-rose-300 text-rose-700 hover:bg-rose-50 dark:text-rose-400'}`}>
          Reject
        </button>
      </div>
    </div>
  );

  // ---------- CV versions ----------
  const persistVersion = (version: SavedCVVersion) => {
    if (onSaveCVVersion) onSaveCVVersion(version);
    else setLocalVersions((prev) => [version, ...prev.filter((v) => v.id !== version.id)]);
  };
  const saveVersion = () => {
    const err = validatePersonal();
    if (err) { setBuilderError(err); setBuilderStep(0); onToast('warning', err); return; }
    const now = new Date().toISOString();
    const name = versionName.trim() || `${effectiveRole || targetJobTitle || 'General'} CV`;
    persistVersion({
      id: `cv-${Date.now()}`, name, targetRole: effectiveRole || targetJobTitle,
      templateId, builderData: normalizeBuilderData(builderData), createdAt: now, updatedAt: now,
    });
    setVersionName('');
    onToast('success', cvVersions || onSaveCVVersion
      ? `CV version "${name}" saved for ${effectiveRole || targetJobTitle}.`
      : `CV version "${name}" saved for this session (App persistence not connected yet).`);
  };
  const loadVersion = (version: SavedCVVersion) => {
    onUpdateBuilderData(normalizeBuilderData(version.builderData));
    setTemplateId(version.templateId);
    if ((TARGET_ROLES as readonly string[]).includes(version.targetRole)) setRoleChoice(version.targetRole);
    else if (version.targetRole) { setRoleChoice('custom'); setCustomRole(version.targetRole); }
    setBuilderStep(0);
    onToast('success', `Loaded CV version "${version.name}" (${version.targetRole}).`);
  };
  const duplicateVersion = (version: SavedCVVersion) => {
    const now = new Date().toISOString();
    persistVersion({ ...version, id: `cv-${Date.now()}`, name: `${version.name} (copy)`, createdAt: now, updatedAt: now });
    onToast('success', `Duplicated "${version.name}".`);
  };
  const deleteVersion = (version: SavedCVVersion) => {
    if (onDeleteCVVersion) onDeleteCVVersion(version.id);
    else setLocalVersions((prev) => prev.filter((v) => v.id !== version.id));
    onToast('info', `Deleted CV version "${version.name}".`);
  };

  // ---------- Section order ----------
  const sectionOrder = normalizeCVSectionOrder(builderData.sectionOrder);
  const moveSection = (index: number, direction: -1 | 1) => {
    const next = [...sectionOrder];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    onUpdateBuilderData({ ...builderData, sectionOrder: next });
  };

  // ---------- Skills categories ----------
  const addTool = () => {
    const trimmed = newTool.trim();
    if (!trimmed) return;
    if (!isToolSkill(trimmed)) setCustomTools((prev) => [...prev, trimmed]);
    addSkill(trimmed);
    setNewTool('');
  };
  const additionalList = (field: 'softSkills' | 'languages'): string[] =>
    (builderData.additional?.[field] || '').split(',').map((x) => x.trim()).filter(Boolean);
  const setAdditionalList = (field: 'softSkills' | 'languages', items: string[]) =>
    onUpdateBuilderData({
      ...builderData,
      additional: { ...builderData.additional!, [field]: items.join(', ') },
    });
  const addAdditionalItem = (field: 'softSkills' | 'languages', value: string, clear: () => void) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    const items = additionalList(field);
    if (!items.some((x) => x.toLowerCase() === trimmed.toLowerCase())) setAdditionalList(field, [...items, trimmed]);
    clear();
  };

  // ---------- Live preview sections (rendered in the user's section order) ----------
  const previewSection = (id: CVBuilderSectionId) => {
    const heading = (label: string) => (
      <h3 className={previewHeading(templateId)}>{templateId === 'technical' ? `> ${label}` : label}</h3>
    );
    const emptyNote = (text: string) => <p className="text-xs italic text-slate-400">{text}</p>;
    switch (id) {
      case 'summary':
        return (
          <section key={id} className="space-y-1">
            {heading(CV_SECTION_LABELS.summary)}
            {builderData.personal.summary
              ? <p className="text-xs leading-relaxed text-slate-700 sm:text-sm">{builderData.personal.summary}</p>
              : emptyNote('Add a summary in step 1.')}
          </section>
        );
      case 'skills': {
        const { technical, tools } = categorizeSkills(builderData.skills);
        const extraTools = builderData.skills.filter((sk) => customTools.includes(sk) && !tools.includes(sk));
        const allTools = [...tools, ...extraTools];
        const techOnly = technical.filter((sk) => !customTools.includes(sk));
        const soft = additionalList('softSkills');
        const languages = additionalList('languages');
        const chipCls = templateId === 'modern'
          ? 'bg-violet-50 text-violet-800'
          : templateId === 'technical'
            ? 'bg-slate-900 text-cyan-300'
            : templateId === 'graduate'
              ? 'bg-indigo-50 text-indigo-800'
              : 'bg-slate-100 text-slate-800';
        const group = (label: string, items: string[]) => items.length > 0 && (
          <div key={label} className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
            {templateId === 'minimal'
              ? <p className="text-xs text-slate-700 sm:text-sm">{items.join(' · ')}</p>
              : (
                <div className="flex flex-wrap gap-1.5">
                  {items.map((item) => (
                    <span key={item} className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${chipCls}`}>{item}</span>
                  ))}
                </div>
              )}
          </div>
        );
        return (
          <section key={id} className="space-y-2">
            {heading(CV_SECTION_LABELS.skills)}
            {techOnly.length + allTools.length + soft.length + languages.length === 0
              ? emptyNote('Add skills in step 4.')
              : <>{group('Technical', techOnly)}{group('Tools', allTools)}{group('Soft skills', soft)}{group('Languages', languages)}</>}
          </section>
        );
      }
      case 'experience': {
        const items = builderData.experience.filter((e) => e.role || e.company);
        return (
          <section key={id} className="space-y-3">
            {heading(CV_SECTION_LABELS.experience)}
            {items.length === 0
              ? emptyNote('Add experience in step 3 — internships and freelance work count.')
              : items.map((exp) => (
                <div key={exp.id} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">{exp.role || 'Role'}{exp.company ? ` · ${exp.company}` : ''}</p>
                    <span className="shrink-0 text-xs tabular-nums text-slate-500">{exp.period}</span>
                  </div>
                  <ul className="list-disc space-y-0.5 pl-4 text-xs text-slate-600">
                    {exp.highlights.split('\n').filter(Boolean).map((line, i) => (
                      <li key={i}>{line.replace(/^[-•]\s*/, '')}</li>
                    ))}
                  </ul>
                </div>
              ))}
          </section>
        );
      }
      case 'projects': {
        const items = builderData.projects.filter((proj) => proj.name);
        return (
          <section key={id} className="space-y-2">
            {heading(CV_SECTION_LABELS.projects)}
            {items.length === 0
              ? emptyNote('Add projects in step 5 — especially useful for fresh graduates.')
              : items.map((proj) => (
                <div key={proj.id}>
                  <p className="text-xs font-semibold text-slate-900 sm:text-sm">
                    {proj.name}
                    {proj.role && <span className="font-normal text-slate-600"> — {proj.role}</span>}
                    {proj.techStack && <span className="font-normal text-slate-500"> · {proj.techStack}</span>}
                  </p>
                  {proj.link && <p className="text-xs text-violet-700">{proj.link}</p>}
                  <p className="text-xs text-slate-600">{proj.outcome}</p>
                </div>
              ))}
          </section>
        );
      }
      case 'education': {
        const items = builderData.education.filter((e) => e.school || e.degree);
        return (
          <section key={id} className="space-y-1.5">
            {heading(CV_SECTION_LABELS.education)}
            {items.length === 0
              ? emptyNote('Add your education in step 2.')
              : items.map((edu) => (
                <div key={edu.id}>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800">
                      {edu.degree}{edu.field ? ` in ${edu.field}` : ''}{edu.school ? ` · ${edu.school}` : ''}
                    </span>
                    <span className="shrink-0 tabular-nums text-slate-500">{edu.year}</span>
                  </div>
                  {(edu.achievements || '').split('\n').filter(Boolean).map((line, i) => (
                    <p key={i} className="pl-3 text-xs text-slate-600">- {line.replace(/^[-•]\s*/, '')}</p>
                  ))}
                </div>
              ))}
          </section>
        );
      }
      case 'certifications': {
        const items = (builderData.certifications || []).filter((c) => c.name.trim());
        return (
          <section key={id} className="space-y-1">
            {heading(CV_SECTION_LABELS.certifications)}
            {items.length === 0
              ? emptyNote('Add certifications in step 6 (optional).')
              : items.map((cert) => (
                <p key={cert.id} className="text-xs text-slate-700">
                  <span className="font-medium text-slate-800">{cert.name}</span>
                  {cert.issuer ? ` · ${cert.issuer}` : ''}{cert.year ? ` (${cert.year})` : ''}
                </p>
              ))}
          </section>
        );
      }
      case 'additional': {
        const groups: Array<[string, string]> = [
          ['Courses', builderData.additional?.courses || ''],
          ['Awards', builderData.additional?.awards || ''],
          ['Publications', builderData.additional?.publications || ''],
          ['Volunteer work', builderData.additional?.volunteer || ''],
        ];
        const filled = groups.filter(([, v]) => v.trim());
        return (
          <section key={id} className="space-y-1.5">
            {heading(CV_SECTION_LABELS.additional)}
            {filled.length === 0
              ? emptyNote('Courses, awards, publications and volunteer work from step 6 appear here.')
              : filled.map(([label, value]) => (
                <div key={label}>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
                  {value.split('\n').filter(Boolean).map((line, i) => (
                    <p key={i} className="pl-3 text-xs text-slate-600">- {line.replace(/^[-•]\s*/, '')}</p>
                  ))}
                </div>
              ))}
          </section>
        );
      }
      default:
        return null;
    }
  };

  const privacyNote = (
    <p className="flex items-start gap-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />
      <span>
        <strong className="font-semibold text-slate-700 dark:text-slate-300">Privacy:</strong> extracting
        text from your file and the deterministic local analysis happen in your browser — nothing leaves
        your device. Your CV text is sent to the Pathway server (and its
        Gemini AI service) <em>only</em> when you click Analyse with AI, and AI suggestions are
        applied only after you accept them item by item. Results are stored in your
        account database when you are logged in, or in local demo storage in demo mode. Only add
        qualifications and experience that are genuinely yours.
      </span>
    </p>
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold text-violet-700 dark:text-violet-400">
            Step 2 of 6 · Your CV{effectiveRole ? ` · Target role: ${effectiveRole}` : ''}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            Prepare &amp; Score Your CV
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Upload a CV you already have for a keyword and role-alignment check, or build one from
            scratch with a live preview. Either way, you can download a clean PDF.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {selectedMode !== 'choose' && (
            <button
              type="button"
              onClick={() => setSelectedMode('choose')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Switch CV option</span>
            </button>
          )}
          <button
            type="button"
            onClick={onContinueToPreferences}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-700"
          >
            <span>Next: Job Preferences</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {selectedMode === 'choose' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <button
              type="button"
              onClick={() => setSelectedMode('upload')}
              className="group flex flex-col justify-between rounded-2xl border-2 border-violet-600/60 bg-white p-8 text-left shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:border-violet-600 dark:border-violet-500/50 dark:bg-slate-900"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-400">
                    <Upload className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <span className="rounded-full bg-violet-600 px-2.5 py-1 text-[11px] font-bold text-white">
                    Recommended if you have a CV
                  </span>
                </div>
                <h2 className="font-display text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
                  Upload CV &amp; Get Feedback
                </h2>
                <ul className="space-y-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" aria-hidden="true" />Section-wise local analysis (no AI needed) plus optional AI suggestions you approve item by item</li>
                  <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" aria-hidden="true" />Missing keywords for your target role, and job-description matching when you paste a job ad</li>
                  <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" aria-hidden="true" />Improved CV download containing only items you approved — AI content is never auto-applied</li>
                </ul>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Formats: PDF, DOCX, TXT or MD · Max 5 MB · or paste text directly
                </p>
              </div>
              <div className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-violet-700 dark:text-violet-400">
                <span>Upload my CV</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSelectedMode('create')}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-8 text-left shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:border-indigo-600 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500"
            >
              <div className="space-y-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-400">
                  <FilePlus2 className="h-6 w-6" aria-hidden="true" />
                </div>
                <h2 className="font-display text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
                  Build a CV from Scratch
                </h2>
                <ul className="space-y-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />Guided 6 steps: personal, education, experience, skills, projects, certifications &amp; additional</li>
                  <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />Skill suggestions common in Pakistan IT job ads — add only skills you have</li>
                  <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />Five visibly different templates, reorderable sections, saved versions per target role, live preview and PDF download</li>
                </ul>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Best if you do not have a CV yet, or want a clean structured one
                </p>
              </div>
              <div className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-indigo-700 dark:text-indigo-400">
                <span>Open the CV builder</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
              </div>
            </button>
          </div>
          <div className={`${cardCls} p-5`}>{privacyNote}</div>
        </div>
      )}

      {selectedMode === 'upload' && (
        <div className="space-y-8">
          <div className={`${cardCls} space-y-6 p-6 sm:p-8`}>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">1. Add your CV</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Drag and drop a file, browse for one, or paste your CV text in the box below.
              </p>
            </div>

            <div
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              role="button"
              tabIndex={0}
              aria-label="Upload CV file in PDF, DOCX, TXT or MD format, maximum 5 MB. Activate to browse."
              className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-colors focus:outline-none focus:ring-2 focus:ring-violet-600/40 ${
                isDragging
                  ? 'border-violet-600 bg-violet-50/70 dark:bg-violet-950/30'
                  : 'border-slate-300 bg-slate-50 hover:border-violet-600 dark:border-slate-700 dark:bg-slate-950'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,.md"
                aria-label="Choose CV file"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileProcess(file);
                }}
                className="hidden"
              />
              {isExtracting ? (
                <Loader2 className="h-8 w-8 animate-spin text-violet-600" aria-hidden="true" />
              ) : (
                <Upload className="h-8 w-8 text-violet-600 dark:text-violet-400" aria-hidden="true" />
              )}
              <p className="mt-3 text-sm font-semibold text-slate-900 sm:text-base dark:text-white" aria-live="polite">
                {isExtracting
                  ? 'Extracting text from your file in your browser…'
                  : isDragging
                    ? 'Drop your CV file here'
                    : 'Drag and drop your CV here, or click to browse'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                PDF, DOCX, TXT or MD · Max 5 MB · Legacy .doc is not supported (save as .docx or PDF)
              </p>
            </div>

            {fileInfo && !isExtracting && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-200 bg-violet-50/70 px-4 py-3 dark:border-violet-900 dark:bg-violet-950/30">
                <p className="flex min-w-0 items-center gap-2 text-sm text-slate-800 dark:text-slate-200">
                  <FileText className="h-4 w-4 shrink-0 text-violet-700 dark:text-violet-400" aria-hidden="true" />
                  <span className="truncate font-medium">{fileInfo.name}</span>
                  <span className="shrink-0 text-xs text-slate-500">({formatSize(fileInfo.size)}) · text extracted below</span>
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    Replace file
                  </button>
                  <button
                    type="button"
                    onClick={() => { setFileInfo(null); setUploadError(''); }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" /> Remove file
                  </button>
                </div>
              </div>
            )}

            {uploadError && (
              <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{uploadError}</span>
              </p>
            )}

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="raw-cv-textarea" className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  2. Review your CV text <span className="font-normal text-slate-500">(editable — fix anything extraction missed)</span>
                </label>
                <div className="flex items-center gap-3">
                  <span className="text-xs tabular-nums text-slate-500" aria-live="polite">
                    {wordCount} words · {rawInputText.length} characters
                  </span>
                  <button
                    type="button"
                    onClick={() => { setRawInputText(''); setFileInfo(null); setUploadError(''); setAnalyseError(''); }}
                    className="text-xs font-medium text-violet-700 hover:underline dark:text-violet-400"
                  >
                    Clear text
                  </button>
                </div>
              </div>
              <textarea
                id="raw-cv-textarea"
                rows={8}
                value={rawInputText}
                onChange={(e) => setRawInputText(e.target.value)}
                placeholder="Your extracted CV text will appear here. You can also paste your CV text directly — include your summary, skills, experience, projects and education."
                className="w-full rounded-xl border border-slate-300 bg-white p-4 font-mono text-xs text-slate-800 placeholder:font-sans placeholder:text-slate-400 focus:border-violet-600 focus:outline-none focus:ring-2 focus:ring-violet-600/25 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="target-role-select" className={labelCls}>3. Target role for this analysis</label>
                <select
                  id="target-role-select"
                  value={roleChoice}
                  onChange={(e) => setRoleChoice(e.target.value)}
                  className={inputCls}
                >
                  {TARGET_ROLES.map((role) => (
                    <option key={role} value={role}>{role}</option>
                  ))}
                  <option value="custom">Other role (type below)…</option>
                </select>
              </div>
              {roleChoice === 'custom' && (
                <div>
                  <label htmlFor="custom-role-input" className={labelCls}>Your target role</label>
                  <input
                    id="custom-role-input"
                    type="text"
                    value={customRole}
                    onChange={(e) => setCustomRole(e.target.value)}
                    placeholder="e.g. WordPress Developer, SOC Analyst…"
                    className={inputCls}
                  />
                </div>
              )}
            </div>

            <div>
              <label htmlFor="job-description-textarea" className={labelCls}>
                4. Paste a job description <span className="font-normal text-slate-500">(optional — for job-specific matching)</span>
              </label>
              <textarea
                id="job-description-textarea"
                rows={4}
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Paste the job ad text here. Local analysis will show which of its skills/keywords your CV already matches and which are missing (add a missing one only if it is genuinely true for you)."
                className={`${inputCls} resize-y`}
              />
            </div>

            {privacyNote}

            {analyseError && (
              <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{analyseError}</span>
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleEnhanceCV}
                disabled={!canAnalyse}
                aria-describedby="analyse-help"
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-violet-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {localAnalysis && (
            <section aria-label="Local CV analysis" className={`${cardCls} space-y-5 p-6 sm:p-8`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Local analysis: {localAnalysis.score}/100
                    {effectiveRole ? ` · ${effectiveRole}` : ''}
                  </h2>
                  <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">{localAnalysis.disclaimer}</p>
                </div>
                <button type="button" onClick={downloadImprovedCV}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                  <Download className="h-4 w-4" aria-hidden="true" /> Download improved CV (PDF)
                </button>
              </div>

              <details className="rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-950">
                <summary className="cursor-pointer text-sm font-semibold text-slate-800 dark:text-slate-200">
                  How this score is calculated (scoring rubric, total 100)
                </summary>
                <ul className="mt-2 space-y-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {CV_SCORING_RUBRIC.map((r) => (
                    <li key={r.id}><strong className="text-slate-800 dark:text-slate-200">{r.label} — {r.max} points:</strong> {r.description}</li>
                  ))}
                </ul>
              </details>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {localAnalysis.sections.map((sec) => (
                  <div key={sec.id} className="space-y-2 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">{sec.label}</h3>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${sec.score >= sec.max * 0.7 ? 'bg-violet-50 text-violet-800 dark:bg-violet-950/50 dark:text-violet-300' : sec.score >= sec.max * 0.4 ? 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200' : 'bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'}`}>
                        {sec.score}/{sec.max}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true">
                      <div className="h-full rounded-full bg-violet-600" style={{ width: `${sec.max ? Math.max(2, (sec.score / sec.max) * 100) : 0}%` }} />
                    </div>
                    {sec.strengths.map((t, i) => (
                      <p key={`s${i}`} className="flex gap-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-600" aria-hidden="true" />{t}
                      </p>
                    ))}
                    {sec.weaknesses.map((t, i) => (
                      <p key={`w${i}`} className="flex gap-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />{t}
                      </p>
                    ))}
                    {sec.missing.length > 0 && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Missing: {sec.missing.join(' · ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              {localAnalysis.roleMatch && localAnalysis.roleMatch.score !== null && (
                <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Target-role skills: {localAnalysis.roleMatch.targetRole} — {localAnalysis.roleMatch.score}% of core skills present
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {localAnalysis.roleMatch.matchedSkills.map((sk) => (
                      <span key={sk} className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-800 dark:bg-violet-950/50 dark:text-violet-300">✓ {sk}</span>
                    ))}
                    {localAnalysis.roleMatch.missingSkills.map((sk) => (
                      <span key={sk} className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">missing: {sk}</span>
                    ))}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Add a missing skill only if you genuinely have it — never invent qualifications.</p>
                </div>
              )}

              {localAnalysis.jobMatch && (
                <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Job-description match{localAnalysis.jobMatch.score !== null ? `: ${localAnalysis.jobMatch.score}/100` : ''}
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">{localAnalysis.jobMatch.explanation}</p>
                  {localAnalysis.jobMatch.matchedSkills.length > 0 && (
                    <p className="text-sm text-slate-700 dark:text-slate-300">
                      <strong>Matched skills:</strong> {localAnalysis.jobMatch.matchedSkills.join(', ')}
                    </p>
                  )}
                  {localAnalysis.jobMatch.missingSkills.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">Missing skills:</span>
                      {localAnalysis.jobMatch.missingSkills.map((sk) => (
                        <span key={sk} className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">{sk}</span>
                      ))}
                    </div>
                  )}
                  {localAnalysis.jobMatch.matchedKeywords.length > 0 && (
                    <p className="text-sm text-slate-700 dark:text-slate-300">
                      <strong>Matched keywords:</strong> {localAnalysis.jobMatch.matchedKeywords.join(', ')}
                    </p>
                  )}
                  {localAnalysis.jobMatch.missingKeywords.length > 0 && (
                    <p className="text-sm text-slate-700 dark:text-slate-300">
                      <strong>Missing keywords:</strong> {localAnalysis.jobMatch.missingKeywords.join(', ')}
                    </p>
                  )}
                </div>
              )}
            </section>
          )}

          {pendingEnhanced && (
            <section aria-label="Review AI suggestions" className="space-y-4 rounded-2xl border-2 border-amber-400 bg-white p-6 shadow-xs sm:p-8 dark:border-amber-600 dark:bg-slate-900">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Review AI suggestions before anything is applied
                </h2>
                <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  AI alignment estimate: {pendingEnhanced.score}/100 for {effectiveRole || targetJobTitle}.
                  Accept or reject each item below. Only accepted items are added when you click
                  “Apply approved items” — rejected or undecided AI content never enters your CV.
                  Check every accepted line is accurate and truly yours; delete anything invented.
                </p>
              </div>
              <div className="space-y-2">
                {pendingEnhanced.enhancedSummary && approvalRow('summary', 'AI summary', pendingEnhanced.enhancedSummary)}
                {pendingEnhanced.enhancedExperience.map((bullet, i) => approvalRow(`bullet-${i}`, `Experience bullet ${i + 1}`, bullet))}
                {pendingEnhanced.enhancedSkills.map((skill, i) => approvalRow(`skill-${i}`, 'Skill', skill))}
                {pendingEnhanced.suggestions.map((sug, i) =>
                  approvalRow(`suggestion-${i}`, `Suggestion · ${sug.category}`, `${sug.issue} Fix: ${sug.fix}`)
                )}
              </div>
              {pendingEnhanced.missingKeywords.length > 0 && (
                <p className="text-sm text-slate-700 dark:text-slate-300">
                  <strong>Missing keywords flagged (information only, never auto-added):</strong>{' '}
                  {pendingEnhanced.missingKeywords.join(', ')}. Add one only if you genuinely have that skill.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={applyApproved}
                  className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Apply approved items ({acceptedCount} accepted)
                </button>
                <button type="button" onClick={() => { setPendingEnhanced(null); setDecisions({}); onToast('info', 'AI suggestions discarded. Your CV is unchanged.'); }}
                  className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                  Discard all AI suggestions
                </button>
              </div>
            </section>
          )}

          {isEnhancing ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{isEnhancing ? 'Analysing your CV…' : `Analyse with AI${effectiveRole ? ` for ${effectiveRole}` : ''}`}</span>
              </button>
              <button
                type="button"
                onClick={runLocalAnalysis}
                disabled={rawInputText.trim().length < 30 || isExtracting}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl border border-violet-600 bg-white px-5 py-3 text-sm font-semibold text-violet-700 transition-colors hover:bg-violet-50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-900 dark:text-violet-400 dark:hover:bg-violet-950/40"
              >
                <ListChecks className="h-4 w-4" aria-hidden="true" />
                <span>Run local analysis (no AI)</span>
              </button>
              <p id="analyse-help" className="text-xs text-slate-500 dark:text-slate-400">
                {isExtracting
                  ? 'Wait for text extraction to finish.'
                  : rawInputText.trim().length < 30
                    ? 'Add your CV text first (upload or paste at least a few lines).'
                    : !effectiveRole
                      ? 'Choose or type a target role first.'
                      : 'Local analysis runs entirely in your browser. AI analysis sends your CV text only when you click Analyse with AI, and its suggestions are never applied without your approval.'}
              </p>
            </div>
          </div>

          {isEnhancing ? (
            <div aria-busy="true" aria-label="Analysing CV" className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {[0, 1].map((i) => (
                <div key={i} className={`${cardCls} animate-pulse space-y-4 p-7`}>
                  <div className="h-5 w-1/3 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-4 w-full rounded bg-slate-100 dark:bg-slate-800" />
                  <div className="h-28 w-full rounded bg-slate-100 dark:bg-slate-800" />
                </div>
              ))}
            </div>
          ) : !hasResult ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center dark:border-slate-700 dark:bg-slate-950">
              <Sparkles className="mx-auto h-8 w-8 text-violet-600" aria-hidden="true" />
              <h2 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-white">No analysis yet</h2>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-600 dark:text-slate-400">
                Add your CV text, pick a target role and click Analyse. You will see an alignment
                estimate, your strengths, missing keywords, grouped suggestions and an enhanced
                version you can copy or download. No score is shown until a real analysis runs.
              </p>
            </div>
          ) : (
            <>
              {enhancedCV.analysisSource === 'demo' && (
                <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  This is demo sample data, not an analysis of your CV. Upload or paste your CV above and click Analyse for your own result.
                </p>
              )}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className={`${cardCls} flex flex-col items-center justify-center p-7 text-center lg:col-span-4`}>
                  <div className="relative flex h-28 w-28 items-center justify-center">
                    <svg className="h-28 w-28 -rotate-90" viewBox="0 0 96 96" role="img" aria-label={`CV alignment estimate ${enhancedCV.score} out of 100`}>
                      <circle cx="48" cy="48" r={radius} stroke="currentColor" strokeWidth="8" fill="transparent" className="text-slate-100 dark:text-slate-800" />
                      <circle
                        cx="48" cy="48" r={radius} stroke="currentColor" strokeWidth="8"
                        strokeDasharray={circumference} strokeDashoffset={strokeDashoffset}
                        strokeLinecap="round" fill="transparent"
                        className={enhancedCV.score >= 60 ? 'text-violet-600 dark:text-violet-400' : 'text-amber-500'}
                      />
                    </svg>
                    <span className="absolute font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {enhancedCV.score}/100
                    </span>
                  </div>
                  <p className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-white">
                    Role-alignment estimate
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Target: {effectiveRole || targetJobTitle} · Updated {enhancedCV.updatedAt}
                  </p>
                  <p className="mt-3 max-w-xs text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {scoreBand} This score estimates how well your CV text matches the keywords and
                    skills expected for this role. It is a guide for improving your CV — not a
                    guarantee of shortlisting or hiring.
                  </p>
                  <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true">
                    <div
                      className={`h-full rounded-full ${enhancedCV.score >= 60 ? 'bg-violet-600' : 'bg-amber-500'}`}
                      style={{ width: `${Math.max(2, enhancedCV.score)}%` }}
                    />
                  </div>
                </div>

                <div className={`${cardCls} space-y-6 p-7 lg:col-span-8`}>
                  {strengths.length > 0 && (
                    <div className="space-y-2">
                      <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                        <CheckCircle2 className="h-5 w-5 text-violet-600" aria-hidden="true" /> Strengths already in your CV
                      </h2>
                      <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                        {strengths.map((s, i) => (
                          <li key={i} className="flex gap-2">
                            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-violet-600" aria-hidden="true" />
                            <span>{s}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="space-y-2 border-t border-slate-100 pt-5 dark:border-slate-800">
                    <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                      <AlertTriangle className="h-5 w-5 text-amber-500" aria-hidden="true" />
                      Missing keywords for {effectiveRole || targetJobTitle}
                    </h2>
                    {enhancedCV.missingKeywords.length > 0 ? (
                      <>
                        <div className="flex flex-wrap gap-2">
                          {enhancedCV.missingKeywords.map((kw) => (
                            <span key={kw} className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                              {kw}
                            </span>
                          ))}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Add a keyword only if you genuinely have that skill or experience — never invent qualifications.
                        </p>
                      </>
                    ) : (
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        No major missing keywords were flagged for this role.
                      </p>
                    )}
                  </div>

                  {groupedSuggestions.length > 0 && (
                    <div className="space-y-4 border-t border-slate-100 pt-5 dark:border-slate-800">
                      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Suggestions, grouped by area
                      </h2>
                      {groupedSuggestions.map(([category, items]) => (
                        <div key={category} className="space-y-2">
                          <h3 className="text-xs font-bold uppercase tracking-wide text-violet-700 dark:text-violet-400">{category}</h3>
                          <ul className="space-y-2">
                            {items.map((sug, i) => (
                              <li key={i} className="rounded-xl bg-slate-50 px-4 py-3 text-sm dark:bg-slate-950">
                                <p className="text-xs text-slate-500 dark:text-slate-400">Issue: {sug.issue}</p>
                                <p className="mt-0.5 text-slate-800 dark:text-slate-200">Fix: {sug.fix}</p>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <section aria-label="Original CV" className={`${cardCls} space-y-4 p-7`}>
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                    <h3 className="font-display text-base font-semibold text-slate-700 dark:text-slate-300">Original CV</h3>
                    <span className="text-xs text-slate-400">As analysed</span>
                  </div>
                  <pre className="max-h-[480px] overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-400">
                    {enhancedCV.originalText || 'No original text stored for this result.'}
                  </pre>
                </section>

                <section aria-label="Enhanced CV" className="space-y-5 rounded-2xl border-2 border-violet-600/50 bg-white p-7 shadow-xs dark:border-violet-500/40 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                    <h3 className="font-display text-base font-semibold text-violet-700 dark:text-violet-400">
                      Enhanced CV · {effectiveRole || targetJobTitle}
                    </h3>
                    <span className="text-xs font-medium text-slate-500">Review before using</span>
                  </div>
                  <div>
                    <p className="font-display text-lg font-bold text-slate-900 dark:text-white">{enhancedCV.candidateName}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{enhancedCV.contactLine}</p>
                  </div>
                  {enhancedCV.enhancedSummary && (
                    <div className="space-y-1.5">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Summary</h4>
                      <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">{enhancedCV.enhancedSummary}</p>
                    </div>
                  )}
                  {enhancedCV.enhancedExperience.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Experience highlights</h4>
                      <ul className="list-disc space-y-2 pl-4 text-sm text-slate-800 dark:text-slate-200">
                        {enhancedCV.enhancedExperience.map((bullet, idx) => (
                          <li key={idx} className="leading-relaxed">{bullet}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {enhancedCV.enhancedSkills.length > 0 && (
                    <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Aligned skills</h4>
                      <div className="flex flex-wrap gap-1.5">
                        {enhancedCV.enhancedSkills.map((skill) => (
                          <span key={skill} className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-800 dark:bg-violet-950/50 dark:text-violet-300">{skill}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Check every line is accurate and truly yours before sending this CV anywhere.
                  </p>
                </section>
              </div>

              <div className={`${cardCls} flex flex-wrap items-center gap-3 p-5`}>
                <button
                  type="button"
                  onClick={copyEnhanced}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" /> Copy enhanced CV text
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadEnhancedCVPdf(enhancedCV, effectiveRole || targetJobTitle, templateId);
                    onToast('success', 'Improved CV downloaded as PDF (approved items only).');
                  }}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <Download className="h-4 w-4" aria-hidden="true" /> Download improved CV — approved items only (PDF)
                </button>
                <button
                  type="button"
                  onClick={onContinueToPreferences}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-700"
                >
                  Next: set job preferences &amp; find jobs <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {selectedMode === 'create' && (
        <div className="grid grid-cols-1 gap-8 xl:grid-cols-12">
          <div className={`${cardCls} space-y-4 p-6 xl:col-span-12`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-900 dark:text-white">
                <Layers className="h-5 w-5 text-violet-600" aria-hidden="true" /> Saved CV versions
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {cvVersions || onSaveCVVersion
                  ? 'Versions are saved with your account data.'
                  : 'App persistence is not connected yet, so versions are kept for this session only.'}
              </span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Keep a different CV per target role (for example one for Frontend Developer and one for
              Data Analyst). Saving stores the current builder content, template and section order
              for <strong>{effectiveRole || targetJobTitle}</strong>.
            </p>
            <div className="flex flex-wrap gap-2">
              <div className="min-w-48">
                <label htmlFor="cv-version-role" className={labelCls}>Target role for this version</label>
                <select id="cv-version-role" value={roleChoice} onChange={(e) => setRoleChoice(e.target.value)} className={inputCls}>
                  {TARGET_ROLES.map((role) => (
                    <option key={role} value={role}>{role}</option>
                  ))}
                  <option value="custom">Other role…</option>
                </select>
              </div>
              {roleChoice === 'custom' && (
                <div className="min-w-48">
                  <label htmlFor="cv-version-custom-role" className={labelCls}>Your target role</label>
                  <input id="cv-version-custom-role" type="text" value={customRole}
                    onChange={(e) => setCustomRole(e.target.value)}
                    placeholder="e.g. WordPress Developer" className={inputCls} />
                </div>
              )}
              <div className="min-w-56 flex-1">
                <label htmlFor="cv-version-name" className={labelCls}>Version name</label>
                <input id="cv-version-name" type="text"
                  placeholder={`${effectiveRole || targetJobTitle || 'General'} CV`}
                  value={versionName}
                  onChange={(e) => setVersionName(e.target.value)}
                  className={inputCls} />
              </div>
              <button type="button" onClick={saveVersion}
                className="mt-auto inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700">
                <Save className="h-4 w-4" aria-hidden="true" /> Save version for {effectiveRole || targetJobTitle}
              </button>
            </div>
            {versions.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">No saved versions yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {versions.map((version) => (
                  <li key={version.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{version.name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {version.targetRole} · {CV_TEMPLATE_STYLES[version.templateId]?.label || version.templateId} · saved {new Date(version.updatedAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => loadVersion(version)}
                        className="rounded-lg border border-violet-600 px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-50 dark:text-violet-400 dark:hover:bg-violet-950/40">
                        Load
                      </button>
                      <button type="button" onClick={() => duplicateVersion(version)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Duplicate
                      </button>
                      <button type="button" onClick={() => {
                          downloadBuilderCVPdf(normalizeBuilderData(version.builderData), version.targetRole, version.templateId);
                          onToast('success', `Downloaded "${version.name}" as PDF.`);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                        <Download className="h-3.5 w-3.5" aria-hidden="true" /> PDF
                      </button>
                      <button type="button" onClick={() => deleteVersion(version)} aria-label={`Delete CV version ${version.name}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:text-rose-400">
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className={`${cardCls} space-y-6 p-6 sm:p-8 xl:col-span-6`}>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">CV Builder</h2>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Changes save automatically to your account/demo storage
                </span>
              </div>
              <div
                className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={BUILDER_STEPS.length}
                aria-valuenow={builderStep + 1}
                aria-label={`Builder step ${builderStep + 1} of ${BUILDER_STEPS.length}: ${BUILDER_STEPS[builderStep]}`}
              >
                <div
                  className="h-full rounded-full bg-violet-600 transition-all"
                  style={{ width: `${((builderStep + 1) / BUILDER_STEPS.length) * 100}%` }}
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {BUILDER_STEPS.map((label, idx) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => { setBuilderError(''); setBuilderStep(idx); }}
                    aria-current={builderStep === idx ? 'step' : undefined}
                    className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      builderStep === idx
                        ? 'bg-violet-600 text-white'
                        : idx < builderStep
                          ? 'bg-violet-50 text-violet-800 dark:bg-violet-950/50 dark:text-violet-300'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    {idx + 1}. {label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add only your real education, experience, projects and skills — employers may verify them.
              </p>
            </div>

            {builderStep === 0 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="cv-full-name" className={labelCls}>Full name *</label>
                    <input id="cv-full-name" type="text" autoComplete="name" placeholder="e.g. Ahmed Raza"
                      value={builderData.personal.fullName}
                      onChange={(e) => onUpdateBuilderData({ ...builderData, personal: { ...builderData.personal, fullName: e.target.value } })}
                      className={inputCls} />
                  </div>
                  <div>
                    <label htmlFor="cv-email" className={labelCls}>Email *</label>
                    <input id="cv-email" type="email" autoComplete="email" placeholder="you@example.com"
                      value={builderData.personal.email}
                      onChange={(e) => onUpdateBuilderData({ ...builderData, personal: { ...builderData.personal, email: e.target.value } })}
                      className={inputCls} />
                  </div>
                  <div>
                    <label htmlFor="cv-phone" className={labelCls}>Phone (Pakistan format)</label>
                    <input id="cv-phone" type="tel" autoComplete="tel" placeholder="03XX-XXXXXXX"
                      value={builderData.personal.phone}
                      onChange={(e) => onUpdateBuilderData({ ...builderData, personal: { ...builderData.personal, phone: e.target.value } })}
                      className={inputCls} />
                  </div>
                  <div>
                    <label htmlFor="cv-location" className={labelCls}>City / location</label>
                    <input id="cv-location" type="text" placeholder="e.g. Lahore, Pakistan"
                      value={builderData.personal.location}
                      onChange={(e) => onUpdateBuilderData({ ...builderData, personal: { ...builderData.personal, location: e.target.value } })}
                      className={inputCls} />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label htmlFor="cv-linkedin" className={labelCls}>LinkedIn</label>
                    <input id="cv-linkedin" type="text" placeholder="linkedin.com/in/your-name"
                      value={builderData.personal.linkedin || ''}
                      onChange={(e) => onUpdateBuilderData({ ...builderData, personal: { ...builderData.personal, linkedin: e.target.value } })}
                      className={inputCls} />
                  </div>
                  <div>
                    <label htmlFor="cv-github" className={labelCls}>GitHub</label>
                    <input id="cv-github" type="text" placeholder="github.com/your-username"
                      value={builderData.personal.github || ''}
                      onChange={(e) => onUpdateBuilderData({ ...builderData, personal: { ...builderData.personal, github: e.target.value } })}
                      className={inputCls} />
                  </div>
                  <div>
                    <label htmlFor="cv-website" className={labelCls}>Portfolio website</label>
                    <input id="cv-website" type="text" placeholder="your-site.example.com"
                      value={builderData.personal.website}
                      onChange={(e) => onUpdateBuilderData({ ...builderData, personal: { ...builderData.personal, website: e.target.value } })}
                      className={inputCls} />
                  </div>
                </div>
                <div>
                  <label htmlFor="cv-summary" className={labelCls}>Professional summary</label>
                  <textarea id="cv-summary" rows={3}
                    placeholder="2–3 honest lines: your field, strongest skills, and the role you are targeting."
                    value={builderData.personal.summary}
                    onChange={(e) => onUpdateBuilderData({ ...builderData, personal: { ...builderData.personal, summary: e.target.value } })}
                    className={inputCls} />
                </div>
              </div>
            )}

            {builderStep === 1 && (
              <div className="space-y-4">
                {builderData.education.length === 0 && (
                  <p className="text-sm text-slate-500 dark:text-slate-400">No education entries yet — add your degree or current studies.</p>
                )}
                {builderData.education.map((edu, index) => (
                  <div key={edu.id} className="space-y-3 border-b border-slate-100 pb-4 last:border-b-0 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500">Education #{index + 1}</span>
                      <button type="button" aria-label={`Remove education entry ${index + 1}`}
                        onClick={() => onUpdateBuilderData({ ...builderData, education: builderData.education.filter((x) => x.id !== edu.id) })}
                        className="inline-flex items-center gap-1 text-xs text-rose-600 hover:underline">
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove
                      </button>
                    </div>
                    <div>
                      <label htmlFor={`edu-school-${edu.id}`} className={labelCls}>University / institution</label>
                      <input id={`edu-school-${edu.id}`} type="text" placeholder="e.g. University of the Punjab"
                        value={edu.school}
                        onChange={(e) => { const next = [...builderData.education]; next[index] = { ...edu, school: e.target.value }; onUpdateBuilderData({ ...builderData, education: next }); }}
                        className={inputCls} />
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label htmlFor={`edu-degree-${edu.id}`} className={labelCls}>Degree</label>
                        <input id={`edu-degree-${edu.id}`} type="text" placeholder="e.g. BS, MS, BBA"
                          value={edu.degree}
                          onChange={(e) => { const next = [...builderData.education]; next[index] = { ...edu, degree: e.target.value }; onUpdateBuilderData({ ...builderData, education: next }); }}
                          className={inputCls} />
                      </div>
                      <div>
                        <label htmlFor={`edu-field-${edu.id}`} className={labelCls}>Field of study</label>
                        <input id={`edu-field-${edu.id}`} type="text" placeholder="e.g. Computer Science"
                          value={edu.field || ''}
                          onChange={(e) => { const next = [...builderData.education]; next[index] = { ...edu, field: e.target.value }; onUpdateBuilderData({ ...builderData, education: next }); }}
                          className={inputCls} />
                      </div>
                      <div>
                        <label htmlFor={`edu-year-${edu.id}`} className={labelCls}>Dates</label>
                        <input id={`edu-year-${edu.id}`} type="text" placeholder="e.g. 2021 – 2025 (or Expected 2026)"
                          value={edu.year}
                          onChange={(e) => { const next = [...builderData.education]; next[index] = { ...edu, year: e.target.value }; onUpdateBuilderData({ ...builderData, education: next }); }}
                          className={inputCls} />
                      </div>
                    </div>
                    <div>
                      <label htmlFor={`edu-achievements-${edu.id}`} className={labelCls}>Achievements (one per line, optional)</label>
                      <textarea id={`edu-achievements-${edu.id}`} rows={2}
                        placeholder={'e.g. Final-year project on ...\nDean\'s list, semester 6 (only if true)'}
                        value={edu.achievements || ''}
                        onChange={(e) => { const next = [...builderData.education]; next[index] = { ...edu, achievements: e.target.value }; onUpdateBuilderData({ ...builderData, education: next }); }}
                        className={inputCls} />
                    </div>
                  </div>
                ))}
                <button type="button"
                  onClick={() => onUpdateBuilderData({ ...builderData, education: [...builderData.education, { id: `edu-${Date.now()}`, school: '', degree: '', year: '', field: '', achievements: '' }] })}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300">
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add education
                </button>
              </div>
            )}

            {builderStep === 3 && (
              <div className="space-y-4">
                <div>
                  <label htmlFor="cv-new-skill" className={labelCls}>Technical skills — add a skill you genuinely have</label>
                  <div className="flex gap-2">
                    <input id="cv-new-skill" type="text" placeholder="e.g. React, SQL, Figma…"
                      value={newSkill}
                      onChange={(e) => setNewSkill(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSkill(); } }}
                      className={`${inputCls} flex-1`} />
                    <button type="button" onClick={() => addSkill()}
                      className="mt-1 whitespace-nowrap rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-700">
                      Add skill
                    </button>
                  </div>
                </div>

                {builderData.skills.filter((sk) => !isToolSkill(sk) && !customTools.includes(sk)).length > 0 ? (
                  <div className="flex flex-wrap gap-2" aria-label="Your technical skills">
                    {builderData.skills.filter((sk) => !isToolSkill(sk) && !customTools.includes(sk)).map((skill) => (
                      <button key={skill} type="button" onClick={() => onUpdateBuilderData({ ...builderData, skills: builderData.skills.filter((s) => s !== skill) })}
                        aria-label={`Remove skill ${skill}`} title="Click to remove"
                        className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-900 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
                        <span>{skill}</span><X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500 dark:text-slate-400">No technical skills added yet. Aim for 6–12 relevant, honest skills across all categories.</p>
                )}

                <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div>
                    <label htmlFor="cv-new-tool" className={labelCls}>Tools &amp; platforms</label>
                    <div className="flex gap-2">
                      <input id="cv-new-tool" type="text" placeholder="e.g. Git, Docker, Figma, Postman…"
                        value={newTool}
                        onChange={(e) => setNewTool(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTool(); } }}
                        className={`${inputCls} flex-1`} />
                      <button type="button" onClick={addTool}
                        className="mt-1 whitespace-nowrap rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-700">
                        Add tool
                      </button>
                    </div>
                  </div>
                  {builderData.skills.filter((sk) => isToolSkill(sk) || customTools.includes(sk)).length > 0 && (
                    <div className="flex flex-wrap gap-2" aria-label="Your tools">
                      {builderData.skills.filter((sk) => isToolSkill(sk) || customTools.includes(sk)).map((skill) => (
                        <button key={skill} type="button" onClick={() => onUpdateBuilderData({ ...builderData, skills: builderData.skills.filter((x) => x !== skill) })}
                          aria-label={`Remove tool ${skill}`} title="Click to remove"
                          className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-900 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
                          <span>{skill}</span><X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {([
                  { field: 'softSkills' as const, label: 'Soft skills', placeholder: 'e.g. Communication, Teamwork, Problem solving…', value: newSoftSkill, setValue: setNewSoftSkill },
                  { field: 'languages' as const, label: 'Languages', placeholder: 'e.g. English, Urdu, Punjabi…', value: newLanguage, setValue: setNewLanguage },
                ]).map((cat) => (
                  <div key={cat.field} className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <div>
                      <label htmlFor={`cv-new-${cat.field}`} className={labelCls}>{cat.label}</label>
                      <div className="flex gap-2">
                        <input id={`cv-new-${cat.field}`} type="text" placeholder={cat.placeholder}
                          value={cat.value}
                          onChange={(e) => cat.setValue(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addAdditionalItem(cat.field, cat.value, () => cat.setValue('')); } }}
                          className={`${inputCls} flex-1`} />
                        <button type="button" onClick={() => addAdditionalItem(cat.field, cat.value, () => cat.setValue(''))}
                          className="mt-1 whitespace-nowrap rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-700">
                          Add
                        </button>
                      </div>
                    </div>
                    {additionalList(cat.field).length > 0 && (
                      <div className="flex flex-wrap gap-2" aria-label={`Your ${cat.label.toLowerCase()}`}>
                        {additionalList(cat.field).map((item) => (
                          <button key={item} type="button"
                            onClick={() => setAdditionalList(cat.field, additionalList(cat.field).filter((x) => x !== item))}
                            aria-label={`Remove ${item}`} title="Click to remove"
                            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                            <span>{item}</span><X className="h-3 w-3" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Suggestions common in Pakistan IT roles <span className="font-normal text-slate-500">(tap to add — only if true for you)</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {SKILL_SUGGESTIONS.filter(
                      (s) => !builderData.skills.some((x) => x.toLowerCase() === s.toLowerCase())
                    ).slice(0, 18).map((s) => (
                      <button key={s} type="button" onClick={() => addSkill(s)} aria-label={`Add suggested skill ${s}`}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-violet-500 hover:text-violet-700 dark:border-slate-700 dark:text-slate-300 dark:hover:text-violet-400">
                        <Plus className="h-3 w-3" aria-hidden="true" /> {s}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {builderStep === 2 && (
              <div className="space-y-5">
                {builderData.experience.length === 0 && (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    No experience entries yet. Internships, freelance work and university roles count — add what is real, or continue to Projects.
                  </p>
                )}
                {builderData.experience.map((exp, index) => (
                  <div key={exp.id} className="space-y-3 border-b border-slate-100 pb-4 last:border-b-0 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500">Role #{index + 1}</span>
                      <button type="button" aria-label={`Remove experience entry ${index + 1}`}
                        onClick={() => onUpdateBuilderData({ ...builderData, experience: builderData.experience.filter((x) => x.id !== exp.id) })}
                        className="inline-flex items-center gap-1 text-xs text-rose-600 hover:underline">
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label htmlFor={`exp-role-${exp.id}`} className={labelCls}>Job title</label>
                        <input id={`exp-role-${exp.id}`} type="text" placeholder="e.g. Frontend Intern"
                          value={exp.role}
                          onChange={(e) => { const next = [...builderData.experience]; next[index] = { ...exp, role: e.target.value }; onUpdateBuilderData({ ...builderData, experience: next }); }}
                          className={inputCls} />
                      </div>
                      <div>
                        <label htmlFor={`exp-company-${exp.id}`} className={labelCls}>Company</label>
                        <input id={`exp-company-${exp.id}`} type="text" placeholder="Company name"
                          value={exp.company}
                          onChange={(e) => { const next = [...builderData.experience]; next[index] = { ...exp, company: e.target.value }; onUpdateBuilderData({ ...builderData, experience: next }); }}
                          className={inputCls} />
                      </div>
                      <div>
                        <label htmlFor={`exp-period-${exp.id}`} className={labelCls}>Dates</label>
                        <input id={`exp-period-${exp.id}`} type="text" placeholder="e.g. Jun 2025 – Present"
                          value={exp.period}
                          onChange={(e) => { const next = [...builderData.experience]; next[index] = { ...exp, period: e.target.value }; onUpdateBuilderData({ ...builderData, experience: next }); }}
                          className={inputCls} />
                      </div>
                    </div>
                    <div>
                      <label htmlFor={`exp-highlights-${exp.id}`} className={labelCls}>What you did / achieved (one point per line)</label>
                      <textarea id={`exp-highlights-${exp.id}`} rows={3}
                        placeholder={'Built responsive pages with React and Tailwind CSS\nFixed UI bugs reported by the QA team'}
                        value={exp.highlights}
                        onChange={(e) => { const next = [...builderData.experience]; next[index] = { ...exp, highlights: e.target.value }; onUpdateBuilderData({ ...builderData, experience: next }); }}
                        className={inputCls} />
                    </div>
                  </div>
                ))}
                <button type="button"
                  onClick={() => onUpdateBuilderData({ ...builderData, experience: [...builderData.experience, { id: `exp-${Date.now()}`, company: '', role: '', period: '', highlights: '' }] })}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300">
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add experience
                </button>
              </div>
            )}

            {builderStep === 4 && (
              <div className="space-y-4">
                {builderData.projects.length === 0 && (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    No projects yet. Final-year, course and personal projects are valuable for fresh graduates.
                  </p>
                )}
                {builderData.projects.map((proj, index) => (
                  <div key={proj.id} className="space-y-3 border-b border-slate-100 pb-4 last:border-b-0 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500">Project #{index + 1}</span>
                      <button type="button" aria-label={`Remove project entry ${index + 1}`}
                        onClick={() => onUpdateBuilderData({ ...builderData, projects: builderData.projects.filter((x) => x.id !== proj.id) })}
                        className="inline-flex items-center gap-1 text-xs text-rose-600 hover:underline">
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor={`proj-name-${proj.id}`} className={labelCls}>Project name</label>
                        <input id={`proj-name-${proj.id}`} type="text" placeholder="e.g. AI Career Platform (Final Year Project)"
                          value={proj.name}
                          onChange={(e) => { const next = [...builderData.projects]; next[index] = { ...proj, name: e.target.value }; onUpdateBuilderData({ ...builderData, projects: next }); }}
                          className={inputCls} />
                      </div>
                      <div>
                        <label htmlFor={`proj-tech-${proj.id}`} className={labelCls}>Technologies used</label>
                        <input id={`proj-tech-${proj.id}`} type="text" placeholder="e.g. React, Node.js, SQLite"
                          value={proj.techStack}
                          onChange={(e) => { const next = [...builderData.projects]; next[index] = { ...proj, techStack: e.target.value }; onUpdateBuilderData({ ...builderData, projects: next }); }}
                          className={inputCls} />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor={`proj-role-${proj.id}`} className={labelCls}>Your role</label>
                        <input id={`proj-role-${proj.id}`} type="text" placeholder="e.g. Lead Developer, Team Member"
                          value={proj.role || ''}
                          onChange={(e) => { const next = [...builderData.projects]; next[index] = { ...proj, role: e.target.value }; onUpdateBuilderData({ ...builderData, projects: next }); }}
                          className={inputCls} />
                      </div>
                      <div>
                        <label htmlFor={`proj-link-${proj.id}`} className={labelCls}>Project link</label>
                        <input id={`proj-link-${proj.id}`} type="text" placeholder="github.com/your-username/project"
                          value={proj.link || ''}
                          onChange={(e) => { const next = [...builderData.projects]; next[index] = { ...proj, link: e.target.value }; onUpdateBuilderData({ ...builderData, projects: next }); }}
                          className={inputCls} />
                      </div>
                    </div>
                    <div>
                      <label htmlFor={`proj-outcome-${proj.id}`} className={labelCls}>What it does / your contribution</label>
                      <textarea id={`proj-outcome-${proj.id}`} rows={2}
                        placeholder="Describe the problem, your role, and the result — honestly, without invented numbers."
                        value={proj.outcome}
                        onChange={(e) => { const next = [...builderData.projects]; next[index] = { ...proj, outcome: e.target.value }; onUpdateBuilderData({ ...builderData, projects: next }); }}
                        className={inputCls} />
                    </div>
                  </div>
                ))}
                <button type="button"
                  onClick={() => onUpdateBuilderData({ ...builderData, projects: [...builderData.projects, { id: `proj-${Date.now()}`, name: '', techStack: '', outcome: '', role: '', link: '' }] })}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300">
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add project
                </button>
              </div>
            )}

            {builderStep === 5 && (
              <div className="space-y-5">
                <div className="space-y-4">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Certifications</h3>
                  {(builderData.certifications || []).length === 0 && (
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      No certifications yet. Add only certificates/courses you have actually completed — this section is optional.
                    </p>
                  )}
                  {(builderData.certifications || []).map((cert, index) => (
                    <div key={cert.id} className="space-y-3 border-b border-slate-100 pb-4 last:border-b-0 dark:border-slate-800">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-500">Certification #{index + 1}</span>
                        <button type="button" aria-label={`Remove certification ${index + 1}`}
                          onClick={() => onUpdateBuilderData({ ...builderData, certifications: (builderData.certifications || []).filter((x) => x.id !== cert.id) })}
                          className="inline-flex items-center gap-1 text-xs text-rose-600 hover:underline">
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label htmlFor={`cert-name-${cert.id}`} className={labelCls}>Certificate / course name</label>
                          <input id={`cert-name-${cert.id}`} type="text" placeholder="e.g. React Fundamentals"
                            value={cert.name}
                            onChange={(e) => { const next = [...(builderData.certifications || [])]; next[index] = { ...cert, name: e.target.value }; onUpdateBuilderData({ ...builderData, certifications: next }); }}
                            className={inputCls} />
                        </div>
                        <div>
                          <label htmlFor={`cert-issuer-${cert.id}`} className={labelCls}>Issuer</label>
                          <input id={`cert-issuer-${cert.id}`} type="text" placeholder="e.g. Coursera, Google, university"
                            value={cert.issuer}
                            onChange={(e) => { const next = [...(builderData.certifications || [])]; next[index] = { ...cert, issuer: e.target.value }; onUpdateBuilderData({ ...builderData, certifications: next }); }}
                            className={inputCls} />
                        </div>
                        <div>
                          <label htmlFor={`cert-year-${cert.id}`} className={labelCls}>Year</label>
                          <input id={`cert-year-${cert.id}`} type="text" placeholder="e.g. 2025"
                            value={cert.year}
                            onChange={(e) => { const next = [...(builderData.certifications || [])]; next[index] = { ...cert, year: e.target.value }; onUpdateBuilderData({ ...builderData, certifications: next }); }}
                            className={inputCls} />
                        </div>
                      </div>
                    </div>
                  ))}
                  <button type="button"
                    onClick={() => onUpdateBuilderData({ ...builderData, certifications: [...(builderData.certifications || []), { id: `cert-${Date.now()}`, name: '', issuer: '', year: '' }] })}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300">
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add certification
                  </button>
                </div>

                <div className="space-y-4 border-t border-slate-100 pt-5 dark:border-slate-800">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Additional information</h3>
                  {([
                    { field: 'courses' as const, label: 'Courses (one per line)', placeholder: 'Relevant courses you have completed' },
                    { field: 'awards' as const, label: 'Awards (one per line)', placeholder: 'Only real awards/honours' },
                    { field: 'publications' as const, label: 'Publications (one per line)', placeholder: 'Papers, articles or blogs you authored' },
                    { field: 'volunteer' as const, label: 'Volunteer work (one per line)', placeholder: 'Community/society roles you actually did' },
                  ]).map((item) => (
                    <div key={item.field}>
                      <label htmlFor={`cv-additional-${item.field}`} className={labelCls}>{item.label}</label>
                      <textarea id={`cv-additional-${item.field}`} rows={2} placeholder={item.placeholder}
                        value={builderData.additional?.[item.field] || ''}
                        onChange={(e) => onUpdateBuilderData({
                          ...builderData,
                          additional: { ...builderData.additional!, [item.field]: e.target.value },
                        })}
                        className={inputCls} />
                    </div>
                  ))}
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Soft skills and languages are edited in step 4 (Skills). Empty fields never appear on your CV or PDF.
                  </p>
                </div>
              </div>
            )}

            {builderError && (
              <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {builderError}
              </p>
            )}

            <div className="flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
              <button type="button" disabled={builderStep === 0}
                onClick={() => setBuilderStep((s) => Math.max(0, s - 1))}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300">
                Previous
              </button>
              {builderStep < BUILDER_STEPS.length - 1 ? (
                <button type="button" onClick={handleNextBuilderStep}
                  className="rounded-xl bg-violet-600 px-5 py-2 text-sm font-semibold text-white hover:bg-violet-700">
                  Next section
                </button>
              ) : (
                <button type="button" onClick={downloadBuilder}
                  className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2 text-sm font-semibold text-white hover:bg-violet-700">
                  <Download className="h-4 w-4" aria-hidden="true" /> Download final CV
                </button>
              )}
            </div>
          </div>

          <div className="space-y-4 xl:col-span-6">
            <div className={`${cardCls} flex flex-wrap items-center justify-between gap-3 px-5 py-3.5`}>
              <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="group" aria-label="CV template">
                {(Object.entries(CV_TEMPLATE_STYLES) as Array<[CVTemplateId, (typeof CV_TEMPLATE_STYLES)[CVTemplateId]]>).map(([id, style]) => (
                  <button key={id} type="button" onClick={() => setTemplateId(id)}
                    aria-pressed={templateId === id}
                    className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      templateId === id
                        ? 'bg-white text-violet-800 shadow-xs dark:bg-slate-950 dark:text-violet-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                    }`}>
                    {style.label}
                  </button>
                ))}
              </div>
              <button type="button" onClick={downloadBuilder}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-700">
                <Download className="h-3.5 w-3.5" aria-hidden="true" /> Download PDF
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400" aria-live="polite">
              Live preview — {CV_TEMPLATE_STYLES[templateId].label}: {CV_TEMPLATE_STYLES[templateId].description} The PDF uses the same template style and section order.
            </p>

            <div className={`${cardCls} space-y-2 px-5 py-4`}>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Section order</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Use the arrows to reorder sections. The preview and PDF follow this order; empty sections are left out of the PDF.</p>
              <ol className="space-y-1">
                {sectionOrder.map((id, index) => (
                  <li key={id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-sm text-slate-800 dark:bg-slate-950 dark:text-slate-200">
                    <span>{index + 1}. {CV_SECTION_LABELS[id]}</span>
                    <span className="flex gap-1">
                      <button type="button" disabled={index === 0} onClick={() => moveSection(index, -1)}
                        aria-label={`Move ${CV_SECTION_LABELS[id]} up`}
                        className="rounded-md border border-slate-200 p-1 text-slate-600 disabled:opacity-30 dark:border-slate-700 dark:text-slate-300">
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button type="button" disabled={index === sectionOrder.length - 1} onClick={() => moveSection(index, 1)}
                        aria-label={`Move ${CV_SECTION_LABELS[id]} down`}
                        className="rounded-md border border-slate-200 p-1 text-slate-600 disabled:opacity-30 dark:border-slate-700 dark:text-slate-300">
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            {/* Paper preview: always light, like the printed PDF */}
            <article
              aria-label="Live CV template preview"
              className={`overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs ${templateId === 'executive' ? 'font-serif' : templateId === 'technical' ? 'font-mono' : 'font-sans'}`}
            >
              <header
                className={
                  templateId === 'modern'
                    ? 'bg-violet-700 px-8 py-6 text-white'
                    : templateId === 'executive'
                      ? 'bg-slate-900 px-8 py-7 text-center text-white'
                      : templateId === 'technical'
                        ? 'border-b-4 border-cyan-500 bg-slate-950 px-8 py-6 text-white'
                        : templateId === 'graduate'
                          ? 'border-b-4 border-amber-500 bg-indigo-50 px-8 py-7 text-center text-indigo-950'
                          : 'border-b-2 border-slate-900 px-8 pb-4 pt-8 text-slate-900'
                }
              >
                <h2 className={`text-2xl font-bold ${templateId === 'minimal' ? 'tracking-tight text-slate-900' : templateId === 'graduate' ? 'text-indigo-800' : templateId === 'technical' ? 'text-cyan-300' : 'text-white'}`}>
                  {builderData.personal.fullName || 'Your Name'}
                </h2>
                <p className={`mt-0.5 text-sm font-medium ${templateId === 'minimal' ? 'text-slate-600' : templateId === 'graduate' ? 'text-indigo-700' : templateId === 'technical' ? 'text-slate-300' : 'text-violet-50'}`}>
                  {effectiveRole || targetJobTitle}
                </p>
                <p className={`mt-1.5 text-xs ${templateId === 'minimal' ? 'text-slate-500' : templateId === 'graduate' ? 'text-indigo-900/70' : 'text-white/85'}`}>
                  {[builderData.personal.email, builderData.personal.phone, builderData.personal.location, builderData.personal.linkedin, builderData.personal.github, builderData.personal.website]
                    .filter(Boolean)
                    .join(' · ') || 'your.email@example.com · City, Pakistan'}
                </p>
              </header>

              <div className="space-y-5 px-8 py-6 text-slate-800">
                {sectionOrder.map((id) => previewSection(id))}
              </div>
            </article>

            <button type="button" onClick={onContinueToPreferences}
              className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-700">
              Next: set job preferences &amp; find jobs <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function previewHeading(templateId: CVTemplateId): string {
  if (templateId === 'modern')
    return 'border-b border-violet-200 pb-1 text-xs font-bold uppercase tracking-wider text-violet-800';
  if (templateId === 'executive')
    return 'border-b border-slate-300 pb-1 text-center text-xs font-bold uppercase tracking-[0.2em] text-slate-900';
  if (templateId === 'technical')
    return 'border-b border-cyan-200 pb-1 text-xs font-bold text-sky-700';
  if (templateId === 'graduate')
    return 'border-b-2 border-amber-400 pb-1 text-xs font-bold uppercase tracking-wider text-indigo-700';
  return 'text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-500';
}
