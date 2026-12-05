import React, { useEffect, useState } from 'react';
import { CalendarOff, X } from 'lucide-react';
import { formatReadableDate } from '../utils/attendanceUtils';

interface HolidayModalProps {
  open: boolean;
  date: string;
  existingSessionCount: number;
  initialReason?: string;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}

const QUICK_REASONS = ['Sunday', 'Public Holiday', 'College Holiday', 'Exam Prep / No Class'];

/**
 * Modal for marking a specific date as a Holiday with an optional reason.
 * Warns if existing lectures were logged on that date so attendance percentages stay accurate.
 */
export const HolidayModal: React.FC<HolidayModalProps> = ({
  open,
  date,
  existingSessionCount,
  initialReason = '',
  onConfirm,
  onCancel,
}) => {
  const [reason, setReason] = useState(initialReason);

  useEffect(() => {
    if (open) {
      setReason(initialReason);
    }
  }, [open, initialReason]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onCancel]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(reason.trim() || 'Holiday');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="holiday-modal-title"
      onClick={onCancel}
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
              <CalendarOff className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="holiday-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Mark Day as Holiday
              </h3>
              <p className="mt-1 text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                {formatReadableDate(date, true)} ({date})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            aria-label="Close dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {existingSessionCount > 0 && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              This date currently has <strong>{existingSessionCount}</strong>{' '}
              {existingSessionCount === 1 ? 'lecture' : 'lectures'} recorded. Marking it as a holiday will remove those records so attendance percentages stay accurate.
            </div>
          )}

          <div>
            <label
              htmlFor="holiday-reason-input"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Reason (optional)
            </label>
            <input
              id="holiday-reason-input"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Public Holiday, Sunday, College Event..."
              maxLength={80}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold transition-colors"
            >
              Confirm Holiday
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
