import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CalendarOff,
  ClipboardCheck,
  Copy,
  UserSearch,
  Users,
} from 'lucide-react';
import type { AttendanceSession, Holiday, Student, Subject } from '../types';
import {
  buildWhatsAppAbsenteesMessage,
  computeSessionStats,
  computeStudentSummaries,
  formatPercent,
  formatReadableDate,
  getAttendanceTone,
  getTodayISO,
} from '../utils/attendanceUtils';

interface HomeDashboardProps {
  students: Student[];
  subjects: Subject[];
  sessions: AttendanceSession[];
  holidays: Holiday[];
  onStartAttendance: (date?: string, subjectId?: string) => void;
  onOpenReportsDefaulters: () => void;
  onOpenIndividualStudent: () => void;
  onOpenRecordsForToday: () => void;
  onNotify: (message: string) => void;
}

/**
 * Dashboard home view showing today's summary, batch KPIs, subject cards, and primary Take Attendance CTA.
 */
export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  students,
  subjects,
  sessions,
  holidays,
  onStartAttendance,
  onOpenReportsDefaulters,
  onOpenIndividualStudent,
  onOpenRecordsForToday,
  onNotify,
}) => {
  const todayISO = getTodayISO();
  const todayDisplay = formatReadableDate(todayISO, true);

  const todayHoliday = useMemo(
    () => holidays.find((h) => h.date === todayISO),
    [holidays, todayISO]
  );

  const todaySessions = useMemo(
    () => sessions.filter((s) => s.date === todayISO),
    [sessions, todayISO]
  );

  // Compute today's average attendance across all lectures taken today
  const todayAverage = useMemo(() => {
    if (todaySessions.length === 0) return null;
    let totalPresent = 0;
    let totalMarked = 0;
    for (const sess of todaySessions) {
      const stats = computeSessionStats(sess, students);
      totalPresent += stats.present;
      totalMarked += stats.present + stats.absent;
    }
    if (totalMarked === 0) return null;
    return Math.round((totalPresent / totalMarked) * 1000) / 10;
  }, [todaySessions, students]);

  // Overall defaulters (< 75%) across all recorded sessions
  const defaultersCount = useMemo(() => {
    const summaries = computeStudentSummaries(students, sessions);
    return summaries.filter((item) => item.percentage !== null && item.percentage < 75).length;
  }, [students, sessions]);

  // Subject-wise aggregate metrics
  const subjectCards = useMemo(() => {
    return subjects.map((subj) => {
      const subjSessions = sessions.filter((s) => s.subjectId === subj.id);
      let totalPresent = 0;
      let totalMarked = 0;
      for (const sess of subjSessions) {
        const stats = computeSessionStats(sess, students);
        totalPresent += stats.present;
        totalMarked += stats.present + stats.absent;
      }
      const avgPct = totalMarked > 0 ? Math.round((totalPresent / totalMarked) * 1000) / 10 : null;
      const markedToday = todaySessions.some((s) => s.subjectId === subj.id);
      return {
        subject: subj,
        classesHeld: subjSessions.length,
        avgPct,
        markedToday,
      };
    });
  }, [subjects, sessions, students, todaySessions]);

  const handleCopyTodayAbsentees = async () => {
    const text = buildWhatsAppAbsenteesMessage(todayISO, todaySessions, students, subjects);
    try {
      await navigator.clipboard.writeText(text);
      onNotify("Copied today's absentees list for WhatsApp.");
    } catch {
      onNotify('Could not copy automatically. Check Daily Records to copy.');
    }
  };

  const todayTone = getAttendanceTone(todayAverage);
  const ringRadius = 28;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringProgress = todayAverage !== null ? (todayAverage / 100) * ringCircumference : 0;

  return (
    <div className="space-y-6">
      {/* Hero header & primary Take Attendance CTA */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:shadow-none p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4">
            {/* Circular Today Gauge */}
            <div className="relative h-16 w-16 shrink-0 flex items-center justify-center">
              <svg className="h-16 w-16 -rotate-90" viewBox="0 0 68 68" aria-hidden="true">
                <circle
                  cx="34"
                  cy="34"
                  r={ringRadius}
                  fill="none"
                  strokeWidth="5.5"
                  className="stroke-slate-100 dark:stroke-slate-800"
                />
                <circle
                  cx="34"
                  cy="34"
                  r={ringRadius}
                  fill="none"
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringCircumference - ringProgress}
                  className={
                    todayAverage === null
                      ? 'stroke-slate-200 dark:stroke-slate-700'
                      : todayAverage >= 75
                      ? 'stroke-emerald-600 dark:stroke-emerald-500'
                      : todayAverage >= 60
                      ? 'stroke-amber-500 dark:stroke-amber-400'
                      : 'stroke-rose-600 dark:stroke-rose-500'
                  }
                />
              </svg>
              <span className="absolute text-xs font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
                {todayAverage === null ? '—' : `${Math.round(todayAverage)}%`}
              </span>
            </div>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>B.Tech CS&amp;IT · Batch 2026</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{todayDisplay}</span>
                {todayHoliday && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                      <CalendarOff className="h-3.5 w-3.5" />
                      <span>Holiday ({todayHoliday.reason})</span>
                    </span>
                  </>
                )}
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                Daily Attendance Overview
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl">
                {todayHoliday
                  ? `Today is marked as a holiday (${todayHoliday.reason}). Excluded from attendance calculations.`
                  : todaySessions.length > 0
                  ? `${todaySessions.length} ${todaySessions.length === 1 ? 'lecture' : 'lectures'} recorded today.`
                  : 'No lectures recorded yet today. Tap Take Attendance to mark your first class.'}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenIndividualStudent}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <UserSearch className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>Individual Student</span>
            </button>
            {todaySessions.length > 0 && (
              <button
                type="button"
                onClick={handleCopyTodayAbsentees}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Copy className="h-4 w-4" />
                <span>Copy Absentees</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onStartAttendance(todayISO)}
              className="min-h-[48px] inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-semibold shadow-sm shadow-blue-600/20 transition-all active:scale-[0.99] whitespace-nowrap"
            >
              <ClipboardCheck className="h-5 w-5" />
              <span>Take Attendance</span>
            </button>
          </div>
        </div>
      </section>

      {/* 4 KPI summary metrics */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" aria-label="Key metrics">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Total Students</span>
            <span className="h-7 w-7 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400">
              <Users className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
            {students.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Active class roster</p>
        </div>

        <button
          type="button"
          onClick={onOpenRecordsForToday}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Today&apos;s Average</span>
            <span className="h-7 w-7 rounded-lg bg-blue-50 dark:bg-blue-950/60 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <CalendarCheck className="h-3.5 w-3.5" />
            </span>
          </div>
          <p
            className={`mt-2 text-2xl sm:text-3xl font-bold font-mono-tabular ${
              todayAverage === null ? 'text-slate-900 dark:text-slate-100' : todayTone.textClass
            }`}
          >
            {formatPercent(todayAverage)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {todayHoliday
              ? `Holiday · ${todayHoliday.reason}`
              : todaySessions.length > 0
              ? `Across ${todaySessions.length} ${todaySessions.length === 1 ? 'lecture' : 'lectures'}`
              : 'Tap to view daily records'}
          </p>
        </button>

        <button
          type="button"
          onClick={onOpenReportsDefaulters}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Below 75%</span>
            <span
              className={`h-7 w-7 rounded-lg flex items-center justify-center ${
                defaultersCount > 0
                  ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
            </span>
          </div>
          <p
            className={`mt-2 text-2xl sm:text-3xl font-bold font-mono-tabular ${
              defaultersCount > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {defaultersCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {sessions.length === 0
              ? 'No classes recorded yet'
              : defaultersCount === 0
              ? 'All students above 75%'
              : 'Tap to inspect defaulters'}
          </p>
        </button>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Lectures Logged</span>
            <span className="h-7 w-7 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400">
              <BookOpen className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
            {sessions.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Across {subjects.length} {subjects.length === 1 ? 'subject' : 'subjects'}
          </p>
        </div>
      </section>

      {/* Subject-wise Summary Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
            Subjects Summary
          </h2>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 font-mono-tabular">
            {subjects.length} {subjects.length === 1 ? 'subject' : 'subjects'}
          </span>
        </div>

        {subjects.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              No subjects configured yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Open Settings to add your semester subjects before taking attendance.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-3 sm:gap-4">
            {subjectCards.map(({ subject, classesHeld, avgPct, markedToday }) => {
              const tone = getAttendanceTone(avgPct);
              return (
                <div
                  key={subject.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none hover:border-slate-300 dark:hover:border-slate-700 transition-colors p-4 sm:p-5 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {subject.name}
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{subject.teacher ? subject.teacher : 'No faculty assigned'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          {classesHeld} {classesHeld === 1 ? 'class' : 'classes'}
                        </span>
                        {markedToday && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-emerald-600 dark:text-emerald-400">
                              Marked today
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span
                        className={`text-lg font-bold font-mono-tabular ${
                          avgPct === null ? 'text-slate-400 dark:text-slate-500' : tone.textClass
                        }`}
                      >
                        {formatPercent(avgPct)}
                      </span>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Avg</p>
                    </div>
                  </div>

                  {/* Progress indicator bar */}
                  <div className="space-y-2.5">
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${tone.barClass}`}
                        style={{ width: `${avgPct ?? 0}%` }}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => onStartAttendance(todayISO, subject.id)}
                      className="min-h-[44px] w-full flex items-center justify-between px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium text-slate-800 dark:text-slate-200 transition-colors"
                    >
                      <span>{markedToday ? "Edit Today's Attendance" : "Mark Today's Attendance"}</span>
                      <ArrowRight className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
