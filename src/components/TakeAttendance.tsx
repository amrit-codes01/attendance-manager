import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarOff,
  Check,
  CheckCheck,
  Copy,
  Eraser,
  RotateCcw,
  Save,
  Search,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import type { AttendanceSession, AttendanceStatus, Holiday, Student, Subject } from '../types';
import {
  buildSessionId,
  buildWhatsAppAbsenteesMessage,
  compareRollNo,
  computeStudentSummaries,
  formatPercent,
  formatReadableDate,
  getAttendanceTone,
  getTodayISO,
  matchesStudentQuery,
} from '../utils/attendanceUtils';
import { exportDayToPDF } from '../utils/exportUtils';
import { HolidayModal } from './HolidayModal';

interface TakeAttendanceProps {
  students: Student[];
  subjects: Subject[];
  sessions: AttendanceSession[];
  holidays: Holiday[];
  initialDate?: string;
  initialSubjectId?: string;
  onSaveSession: (session: AttendanceSession) => void;
  onMarkHoliday: (date: string, reason: string) => void;
  onRemoveHoliday: (date: string) => void;
  onGoToSettingsSubjects: () => void;
  onNotify: (message: string) => void;
}

type QuickFilter = 'all' | 'unmarked' | 'present' | 'absent';

/**
 * One-handed mobile-first attendance taking workspace.
 * Supports past dates, loading existing sessions for editing, Mark All + Undo, and unmarked student warnings.
 */
export const TakeAttendance: React.FC<TakeAttendanceProps> = ({
  students,
  subjects,
  sessions,
  holidays,
  initialDate,
  initialSubjectId,
  onSaveSession,
  onMarkHoliday,
  onRemoveHoliday,
  onGoToSettingsSubjects,
  onNotify,
}) => {
  const [date, setDate] = useState<string>(() => initialDate || getTodayISO());
  const [subjectId, setSubjectId] = useState<string>(() => {
    if (initialSubjectId && subjects.some((s) => s.id === initialSubjectId)) {
      return initialSubjectId;
    }
    return subjects[0]?.id || '';
  });

  // Keep date/subject synced if parent navigates with specific target
  useEffect(() => {
    if (initialDate) setDate(initialDate);
  }, [initialDate]);

  useEffect(() => {
    if (initialSubjectId && subjects.some((s) => s.id === initialSubjectId)) {
      setSubjectId(initialSubjectId);
    } else if (!subjects.some((s) => s.id === subjectId)) {
      setSubjectId(subjects[0]?.id || '');
    }
  }, [initialSubjectId, subjects, subjectId]);

  const sortedStudents = useMemo(
    () => [...students].sort((a, b) => compareRollNo(a.rollNo, b.rollNo)),
    [students]
  );

  // Map existing overall summary so CR sees each student's individual attendance % while marking
  const overallSummaryByRoll = useMemo(() => {
    const summaries = computeStudentSummaries(students, sessions);
    const map = new Map<string, { percentage: number | null; attended: number; totalClasses: number }>();
    summaries.forEach((s) =>
      map.set(s.student.rollNo, {
        percentage: s.percentage,
        attended: s.attended,
        totalClasses: s.totalClasses,
      })
    );
    return map;
  }, [students, sessions]);

  const existingSession = useMemo(() => {
    if (!date || !subjectId) return undefined;
    const id = buildSessionId(date, subjectId);
    return sessions.find((s) => s.id === id);
  }, [sessions, date, subjectId]);

  const [draftRecords, setDraftRecords] = useState<Record<string, AttendanceStatus>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');

  // Undo toast state for Mark All Present / Mark All Absent
  const [undoState, setUndoState] = useState<{
    previousRecords: Record<string, AttendanceStatus>;
    label: string;
  } | null>(null);

  // Warning modal for unmarked students before saving
  const [showUnmarkedModal, setShowUnmarkedModal] = useState(false);
  const [showHolidayModal, setShowHolidayModal] = useState(false);

  const currentHoliday = useMemo(
    () => holidays.find((h) => h.date === date),
    [holidays, date]
  );

  const sessionsOnDateCount = useMemo(
    () => sessions.filter((s) => s.date === date).length,
    [sessions, date]
  );

  // Load existing session whenever date or subjectId changes
  useEffect(() => {
    if (existingSession) {
      setDraftRecords({ ...existingSession.records });
    } else {
      setDraftRecords({});
    }
    setUndoState(null);
  }, [existingSession, date, subjectId]);

  // Auto-hide undo toast after 7 seconds
  useEffect(() => {
    if (!undoState) return;
    const timer = window.setTimeout(() => setUndoState(null), 7000);
    return () => window.clearTimeout(timer);
  }, [undoState]);

  const stats = useMemo(() => {
    let present = 0;
    let absent = 0;
    for (const st of sortedStudents) {
      const mark = draftRecords[st.rollNo];
      if (mark === 'present') present++;
      else if (mark === 'absent') absent++;
    }
    const unmarked = sortedStudents.length - present - absent;
    return { total: sortedStudents.length, present, absent, unmarked };
  }, [sortedStudents, draftRecords]);

  const unmarkedStudents = useMemo(
    () => sortedStudents.filter((st) => !draftRecords[st.rollNo]),
    [sortedStudents, draftRecords]
  );

  const filteredStudents = useMemo(() => {
    return sortedStudents.filter((st) => {
      if (!matchesStudentQuery(st, searchQuery)) return false;
      const mark = draftRecords[st.rollNo];
      if (quickFilter === 'present') return mark === 'present';
      if (quickFilter === 'absent') return mark === 'absent';
      if (quickFilter === 'unmarked') return !mark;
      return true;
    });
  }, [sortedStudents, searchQuery, quickFilter, draftRecords]);

  const handleToggleMark = (rollNo: string, target: AttendanceStatus) => {
    setDraftRecords((prev) => {
      const next = { ...prev };
      if (next[rollNo] === target) {
        delete next[rollNo];
      } else {
        next[rollNo] = target;
      }
      return next;
    });
  };

  const handleMarkAll = (status: AttendanceStatus) => {
    const previousRecords = { ...draftRecords };
    const next: Record<string, AttendanceStatus> = {};
    for (const st of sortedStudents) {
      next[st.rollNo] = status;
    }
    setDraftRecords(next);
    setUndoState({
      previousRecords,
      label: status === 'present' ? 'Marked all students Present' : 'Marked all students Absent',
    });
  };

  const handleUnmarkAll = () => {
    if (Object.keys(draftRecords).length === 0) return;
    const previousRecords = { ...draftRecords };
    setDraftRecords({});
    setUndoState({
      previousRecords,
      label: 'Cleared all marks for this lecture',
    });
  };

  const handleUndoMarkAll = () => {
    if (!undoState) return;
    setDraftRecords(undoState.previousRecords);
    setUndoState(null);
  };

  const commitSave = (recordsToSave: Record<string, AttendanceStatus>) => {
    if (!subjectId || !date) return;
    const session: AttendanceSession = {
      id: buildSessionId(date, subjectId),
      date,
      subjectId,
      records: recordsToSave,
      updatedAt: new Date().toISOString(),
    };
    onSaveSession(session);
    setShowUnmarkedModal(false);
    const subjName = subjects.find((s) => s.id === subjectId)?.name || 'Subject';
    onNotify(`Saved attendance for ${subjName} (${formatReadableDate(date, false)}).`);
  };

  const handleSaveClick = () => {
    if (!subjectId) {
      onNotify('Please select or add a subject first.');
      return;
    }
    if (sortedStudents.length === 0) {
      onNotify('No students in roster. Add students in Settings first.');
      return;
    }
    if (unmarkedStudents.length > 0) {
      setShowUnmarkedModal(true);
      return;
    }
    commitSave(draftRecords);
  };

  const handleMarkRemainingAbsentAndSave = () => {
    const filled = { ...draftRecords };
    for (const st of unmarkedStudents) {
      filled[st.rollNo] = 'absent';
    }
    setDraftRecords(filled);
    commitSave(filled);
  };

  const handleCopyCurrentAbsentees = async () => {
    if (!subjectId) return;
    const tempSession: AttendanceSession = {
      id: buildSessionId(date, subjectId),
      date,
      subjectId,
      records: draftRecords,
      updatedAt: new Date().toISOString(),
    };
    const msg = buildWhatsAppAbsenteesMessage(date, [tempSession], sortedStudents, subjects, subjectId);
    try {
      await navigator.clipboard.writeText(msg);
      onNotify('Copied absentees list for WhatsApp.');
    } catch {
      onNotify('Clipboard access denied. Try again after saving.');
    }
  };

  const handleDownloadPresentPDF = () => {
    if (!subjectId || !date) return;
    const tempSession: AttendanceSession = {
      id: buildSessionId(date, subjectId),
      date,
      subjectId,
      records: draftRecords,
      updatedAt: new Date().toISOString(),
    };
    const filename = exportDayToPDF({
      date,
      sessions: [tempSession],
      students: sortedStudents,
      subjects,
      subjectIdFilter: subjectId,
      onlyPresent: true,
    });
    onNotify(`Downloaded ${filename}`);
  };

  if (subjects.length === 0) {
    return (
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-3">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          No Subjects Available
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          Add at least one subject before taking daily attendance.
        </p>
        <button
          type="button"
          onClick={onGoToSettingsSubjects}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
        >
          Manage Subjects
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-24 sm:pb-8">
      {/* Date & Subject Controls */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label
              htmlFor="attendance-date"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Lecture Date
            </label>
            <input
              id="attendance-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm font-medium font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label
              htmlFor="attendance-subject"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Subject
            </label>
            <select
              id="attendance-subject"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {subjects.map((subj) => (
                <option key={subj.id} value={subj.id}>
                  {subj.name}
                  {subj.teacher ? ` — ${subj.teacher}` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Holiday toggle button */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {currentHoliday
              ? `Holiday on ${formatReadableDate(date, false)} — excluded from % calculations`
              : 'Need to skip this day? Mark it as a holiday for accurate percentages.'}
          </span>
          {currentHoliday ? (
            <button
              type="button"
              onClick={() => onRemoveHoliday(date)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors whitespace-nowrap"
            >
              <CalendarOff className="h-3.5 w-3.5" />
              <span>Remove Holiday</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowHolidayModal(true)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/40 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors whitespace-nowrap"
            >
              <CalendarOff className="h-3.5 w-3.5" />
              <span>Mark Day as Holiday</span>
            </button>
          )}
        </div>

        {/* Editing indicator if session already exists */}
        {!currentHoliday && existingSession && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900/70 px-3.5 py-2.5 text-xs text-blue-800 dark:text-blue-200">
            <span>
              Saved record loaded for <strong>{formatReadableDate(date, false)}</strong>. Changes will update this entry.
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleDownloadPresentPDF}
                className="inline-flex items-center gap-1.5 font-semibold text-green-700 dark:text-green-300 hover:underline whitespace-nowrap"
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>Present PDF</span>
              </button>
              <button
                type="button"
                onClick={handleCopyCurrentAbsentees}
                className="inline-flex items-center gap-1.5 font-semibold text-blue-700 dark:text-blue-300 hover:underline whitespace-nowrap"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Absentees</span>
              </button>
            </div>
          </div>
        )}

        {/* Quick Mark All / Unmark All actions + Live Counter */}
        {!currentHoliday && (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleMarkAll('present')}
                  disabled={sortedStudents.length === 0}
                  className={`min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors disabled:opacity-50 whitespace-nowrap ${
                    stats.total > 0 && stats.present === stats.total
                      ? 'bg-green-600 border-green-600 text-white shadow-sm shadow-green-600/20'
                      : 'bg-green-50 dark:bg-green-950/50 border-green-200 dark:border-green-800/80 text-green-700 dark:text-green-300 hover:bg-green-100 dark:hover:bg-green-900/60'
                  }`}
                >
                  <CheckCheck className="h-4 w-4" />
                  <span>Mark All Present</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleMarkAll('absent')}
                  disabled={sortedStudents.length === 0}
                  className={`min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors disabled:opacity-50 whitespace-nowrap ${
                    stats.total > 0 && stats.absent === stats.total
                      ? 'bg-red-600 border-red-600 text-white shadow-sm shadow-red-600/20'
                      : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800/80 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/60'
                  }`}
                >
                  <XCircle className="h-4 w-4" />
                  <span>Mark All Absent</span>
                </button>
                <button
                  type="button"
                  onClick={handleUnmarkAll}
                  disabled={stats.present + stats.absent === 0}
                  className="col-span-2 sm:col-span-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors disabled:opacity-45 whitespace-nowrap"
                >
                  <Eraser className="h-4 w-4" />
                  <span>Unmark All</span>
                </button>
              </div>

              {/* Live Counter */}
              <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 px-3 py-2 text-center font-mono-tabular">
                <div>
                  <span className="block text-[11px] font-sans text-slate-500 dark:text-slate-400">
                    Total
                  </span>
                  <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {stats.total}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] font-sans text-emerald-700 dark:text-emerald-400">
                    Present
                  </span>
                  <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                    {stats.present}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] font-sans text-rose-700 dark:text-rose-400">
                    Absent
                  </span>
                  <span className="text-sm font-bold text-rose-600 dark:text-rose-400">
                    {stats.absent}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] font-sans text-slate-500 dark:text-slate-400">
                    Unmarked
                  </span>
                  <span
                    className={`text-sm font-bold ${
                      stats.unmarked > 0
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {stats.unmarked}
                  </span>
                </div>
              </div>
            </div>

            {/* Marking progress bar */}
            {stats.total > 0 && (
              <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                <div
                  className="h-full bg-emerald-500 transition-all duration-200"
                  style={{ width: `${(stats.present / stats.total) * 100}%` }}
                />
                <div
                  className="h-full bg-rose-500 transition-all duration-200"
                  style={{ width: `${(stats.absent / stats.total) * 100}%` }}
                />
              </div>
            )}
          </>
        )}
      </section>

      {currentHoliday ? (
        <section className="rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/80 p-6 sm:p-8 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300">
            <CalendarOff className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Holiday Marked — {currentHoliday.reason}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
              {formatReadableDate(date, true)} is marked as a holiday. Attendance marking is paused for this day so student percentages stay accurate.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onRemoveHoliday(date)}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold transition-colors"
          >
            <span>Remove Holiday &amp; Take Attendance</span>
          </button>
        </section>
      ) : (
        <>

      {/* Search & status filter */}
      <section className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search roll no or name (e.g. 45 or diksha)..."
            className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 overflow-x-auto">
          {(['all', 'unmarked', 'present', 'absent'] as QuickFilter[]).map((tab) => {
            const labels: Record<QuickFilter, string> = {
              all: 'All',
              unmarked: `Unmarked (${stats.unmarked})`,
              present: 'Present',
              absent: 'Absent',
            };
            const active = quickFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setQuickFilter(tab)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {labels[tab]}
              </button>
            );
          })}
        </div>
      </section>

      {/* Student attendance list */}
      {sortedStudents.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            No students in class roster
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Add students in Settings to start taking attendance.
          </p>
        </div>
      ) : filteredStudents.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            No students match your current search or filter
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setQuickFilter('all');
            }}
            className="mt-3 min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {filteredStudents.map((student) => {
            const mark = draftRecords[student.rollNo];
            const summary = overallSummaryByRoll.get(student.rollNo);
            const overallPct = summary?.percentage ?? null;
            const tone = getAttendanceTone(overallPct);
            const isLow = overallPct !== null && overallPct < 75;

            return (
              <div
                key={student.rollNo}
                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3 transition-colors ${
                  mark === 'present'
                    ? 'bg-green-50/60 dark:bg-green-950/20'
                    : mark === 'absent'
                    ? 'bg-red-50/60 dark:bg-red-950/20'
                    : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-mono-tabular text-xs font-semibold text-blue-700 dark:text-blue-400">
                      {student.rollNo}
                    </span>
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {student.name}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                    {summary && summary.totalClasses > 0 ? (
                      <>
                        <span className={`font-semibold ${tone.textClass}`}>
                          {formatPercent(overallPct)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {summary.attended}/{summary.totalClasses} classes
                        </span>
                        {isLow && (
                          <span className="inline-flex items-center gap-1 font-sans font-semibold text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="h-3 w-3" />
                            <span>Below 75%</span>
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="font-sans">No prior classes recorded</span>
                    )}
                  </div>
                </div>

                {/* Big one-handed Present / Absent tap targets */}
                <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleMark(student.rollNo, 'present')}
                    aria-pressed={mark === 'present'}
                    className={`min-h-[44px] sm:min-w-[108px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold border transition-all active:scale-[0.98] whitespace-nowrap ${
                      mark === 'present'
                        ? 'bg-green-600 border-green-600 text-white shadow-sm shadow-green-600/25 ring-2 ring-green-500/25 dark:bg-green-600 dark:border-green-500'
                        : `bg-white dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-green-500 hover:text-green-700 dark:hover:text-green-300 ${
                            mark === 'absent' ? 'opacity-65' : ''
                          }`
                    }`}
                  >
                    <Check className="h-4 w-4" strokeWidth={mark === 'present' ? 2.75 : 2} />
                    <span>Present</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleMark(student.rollNo, 'absent')}
                    aria-pressed={mark === 'absent'}
                    className={`min-h-[44px] sm:min-w-[108px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold border transition-all active:scale-[0.98] whitespace-nowrap ${
                      mark === 'absent'
                        ? 'bg-red-600 border-red-600 text-white shadow-sm shadow-red-600/25 ring-2 ring-red-500/25 dark:bg-red-600 dark:border-red-500'
                        : `bg-white dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-red-500 hover:text-red-700 dark:hover:text-red-300 ${
                            mark === 'present' ? 'opacity-65' : ''
                          }`
                    }`}
                  >
                    <X className="h-4 w-4" strokeWidth={mark === 'absent' ? 2.75 : 2} />
                    <span>Absent</span>
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Save Attendance action bar */}
      {sortedStudents.length > 0 && (
        <div className="sticky bottom-20 md:bottom-4 z-20 flex flex-col gap-2">
          {undoState && (
            <div className="mx-auto flex items-center justify-between gap-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-2.5 shadow-lg text-sm">
              <span>{undoState.label}</span>
              <button
                type="button"
                onClick={handleUndoMarkAll}
                className="inline-flex items-center gap-1.5 font-semibold text-blue-300 dark:text-blue-700 hover:underline whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Undo</span>
              </button>
            </div>
          )}

          <div className="rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 p-3 shadow-lg flex items-center justify-between gap-3">
            <div className="hidden sm:block text-xs text-slate-600 dark:text-slate-400 font-mono-tabular pl-1">
              {stats.present} Present · {stats.absent} Absent · {stats.unmarked} Unmarked
            </div>
            <button
              type="button"
              onClick={handleSaveClick}
              className="min-h-[48px] w-full sm:w-auto sm:ml-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-colors active:scale-[0.99] whitespace-nowrap"
            >
              <Save className="h-4 w-4" />
              <span>{existingSession ? 'Update Attendance' : 'Save Attendance'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Unmarked students warning modal */}
      {showUnmarkedModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowUnmarkedModal(false)}
        >
          <div
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xl max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {unmarkedStudents.length}{' '}
                    {unmarkedStudents.length === 1 ? 'Student' : 'Students'} Not Marked
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    Review unmarked students below before saving attendance.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowUnmarkedModal(false)}
                className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex-1 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-60">
              {unmarkedStudents.map((st) => (
                <div key={st.rollNo} className="flex items-center gap-2.5 px-3 py-2 text-sm">
                  <span className="font-mono-tabular text-xs font-semibold text-blue-700 dark:text-blue-400">
                    {st.rollNo}
                  </span>
                  <span className="text-slate-800 dark:text-slate-200 truncate">{st.name}</span>
                </div>
              ))}
            </div>

            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleMarkRemainingAbsentAndSave}
                className="min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
              >
                Mark Unmarked as Absent &amp; Save
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setShowUnmarkedModal(false)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Go Back &amp; Mark
                </button>
                <button
                  type="button"
                  onClick={() => commitSave(draftRecords)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  Save Anyway
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
        </>
      )}

      {/* Holiday Modal */}
      <HolidayModal
        open={showHolidayModal}
        date={date}
        existingSessionCount={sessionsOnDateCount}
        onCancel={() => setShowHolidayModal(false)}
        onConfirm={(reason) => {
          onMarkHoliday(date, reason);
          setDraftRecords({});
          setShowHolidayModal(false);
        }}
      />
    </div>
  );
};
