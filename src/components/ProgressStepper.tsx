/**
 * Horizontal 6-step Career Flow Progress Stepper:
 * Job Title -> CV -> Preferences -> Jobs -> Interview -> Report
 * Every step is an interactive button so users can review or jump between steps.
 * Violet = current/completed, slate = upcoming. A thin progress bar under
 * the steps summarises overall completion for sighted and AT users alike.
 */

import { Check, ChevronRight } from 'lucide-react';
import { ScreenId } from '../types';

export interface FlowStep {
  id: ScreenId;
  label: string;
  stepNum: number;
}

export const CAREER_FLOW_STEPS: FlowStep[] = [
  { id: 'job-title', label: 'Job Title', stepNum: 1 },
  { id: 'cv', label: 'CV', stepNum: 2 },
  { id: 'preferences', label: 'Preferences', stepNum: 3 },
  { id: 'jobs', label: 'Jobs', stepNum: 4 },
  { id: 'interview', label: 'Interview', stepNum: 5 },
  { id: 'report', label: 'Report', stepNum: 6 },
];

interface ProgressStepperProps {
  currentScreen: ScreenId;
  completedSteps: Record<string, boolean>;
  onNavigate: (screen: ScreenId) => void;
}

export function ProgressStepper({
  currentScreen,
  completedSteps,
  onNavigate,
}: ProgressStepperProps) {
  const doneCount = CAREER_FLOW_STEPS.filter((s) => completedSteps[s.id]).length;
  const percent = Math.round((doneCount / CAREER_FLOW_STEPS.length) * 100);

  return (
    <nav
      aria-label="Career journey progress"
      className="card px-4 py-3.5"
    >
      <ol className="flex items-center justify-between gap-1 overflow-x-auto py-0.5">
        {CAREER_FLOW_STEPS.map((step, index) => {
          const isActive = currentScreen === step.id;
          const isDone = Boolean(completedSteps[step.id]);

          return (
            <li key={step.id} className="flex items-center gap-1 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate(step.id)}
                aria-current={isActive ? 'step' : undefined}
                aria-label={`Step ${step.stepNum}: ${step.label}${isDone ? ' (completed)' : ''}${isActive ? ' (current)' : ''}`}
                className={`flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs sm:text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 min-h-[40px] ${
                  isActive
                    ? 'bg-violet-700 text-white shadow-sm dark:bg-violet-600'
                    : isDone
                    ? 'text-violet-800 hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-violet-950'
                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums transition-colors ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : isDone
                      ? 'bg-violet-600 text-white dark:bg-violet-500'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {isDone && !isActive ? <Check className="h-3.5 w-3.5" /> : step.stepNum}
                </span>
                <span aria-hidden="true">{step.label}</span>
              </button>

              {index < CAREER_FLOW_STEPS.length - 1 && (
                <ChevronRight
                  className={`h-4 w-4 shrink-0 ${
                    isDone
                      ? 'text-violet-400 dark:text-violet-600'
                      : 'text-slate-300 dark:text-slate-700'
                  }`}
                  aria-hidden="true"
                />
              )}
            </li>
          );
        })}
      </ol>

      <div className="mt-2.5 flex items-center gap-3 px-1">
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={CAREER_FLOW_STEPS.length}
          aria-valuenow={doneCount}
          aria-label={`${doneCount} of ${CAREER_FLOW_STEPS.length} steps completed`}
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
        >
          <div
            className="h-full rounded-full bg-violet-700 transition-all duration-300"
            style={{ width: `${percent}%` }}
          />
        </div>
        <span className="text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
          {doneCount}/{CAREER_FLOW_STEPS.length} done
        </span>
      </div>
    </nav>
  );
}
