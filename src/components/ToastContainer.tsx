/**
 * Accessible toast notification stack rendered in the bottom-right corner.
 * Uses aria-live="polite" so screen readers announce updates without
 * interrupting focus. Each toast carries a coloured left edge by type:
 * emerald = success, amber = warning, teal = info.
 */

import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import { ToastMessage } from '../types';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed bottom-20 right-4 z-50 flex flex-col gap-2.5 lg:bottom-6 lg:right-6 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
    >
      {toasts.map((toast) => {
        const isSuccess = toast.type === 'success';
        const isWarning = toast.type === 'warning';

        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 rounded-2xl border border-l-4 border-slate-200 bg-white p-4 shadow-lg dark:border-slate-700 dark:bg-slate-900 ${
              isSuccess
                ? 'border-l-violet-600 dark:border-l-violet-500'
                : isWarning
                ? 'border-l-amber-500 dark:border-l-amber-400'
                : 'border-l-indigo-600 dark:border-l-indigo-400'
            }`}
          >
            {isSuccess ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-violet-600 dark:text-violet-400 mt-0.5" aria-hidden="true" />
            ) : isWarning ? (
              <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" aria-hidden="true" />
            ) : (
              <Info className="h-5 w-5 shrink-0 text-indigo-700 dark:text-indigo-400 mt-0.5" aria-hidden="true" />
            )}
            <p className="flex-1 text-sm font-medium text-slate-800 dark:text-slate-100 leading-snug">
              {toast.text}
            </p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
