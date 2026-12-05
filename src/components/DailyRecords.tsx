import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Edit3,
  FileSpreadsheet,
  FileText,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type { AttendanceSession, Holiday, Student, Subject } from '../types';
import {
  buildWhatsAppAbsenteesMessage,
  compareRollNo,
  computeSessionStats,
  computeStudentSummaries,
  formatPercent,
  formatReadableDate,
  getAttendanceTone,
  getTodayISO,
} from '../utils/attendanceUtils';
import { exportDayToExcel, exportDayToPDF } from '../utils/exportUtils';
import { ConfirmDialog } from './ConfirmDialog';
import { HolidayModal } from './HolidayModal';

interface DailyRecordsProps {
  students: Student[];
  subjects: Subject[];
  sessions: AttendanceSession[];
  holidays: Holiday[];
  initialSelectedDate?: string;
  onEditSession: (date: string, subjectId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onMarkHoliday: (date: string, reason: string) => void;
  onRemoveHoliday: (date: string) => void;
  onNotify: (message: string) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Daily Records view featuring a month calendar highlighting recorded days,
 * per-subject breakdowns, Present/Absent lists, WhatsApp copy, and PDF/Excel export.
 */
export const DailyRecords: React.FC<DailyRecordsProps> = ({
  students,
  subjects,
  sessions,
  holidays,
  initialSelectedDate,
  onEditSession,
  onDeleteSession,
  onMarkHoliday,
  onRemoveHoliday,
  onNotify,
}) => {
  const todayISO = getTodayISO();
  const [selectedDate, setSelectedDate] = useState<string>(initialSelectedDate || todayISO);

  // Calendar month cursor (year, 0-indexed month)
  const [calYear, setCalYear] = useState<number>(() => {
    const [y] = (initialSelectedDate || todayISO).split('-').map(Number);
    return y;
  });
  const [calMonth, setCalMonth] = useState<number>(() => {
    const [, m] = (initialSelectedDate || todayISO).split('-').map(Number);
    return m - 1;
  });

  // Track which tab ('absent' | 'present') is active per session card
  const [listModeBySession, setListModeBySession] = useState<Record<string, 'absent' | 'present'>>({});
  const [pendingDeleteSession, setPendingDeleteSession] = useState<AttendanceSession | null>(null);
  const [showHolidayModal, setShowHolidayModal] = useState(false);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const sortedStudents = useMemo(
    () => [...students].sort((a, b) => compareRollNo(a.rollNo, b.rollNo)),
    [students]
  );

  const overallPercentByRoll = useMemo(() => {
    const summaries = computeStudentSummaries(students, sessions);
    const map = new Map<string, number | null>();
    summaries.forEach((s) => map.set(s.student.rollNo, s.percentage));
    return map;
  }, [students, sessions]);

  // Count sessions per YYYY-MM-DD date for calendar highlights
  const sessionCountByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      map.set(s.date, (map.get(s.date) || 0) + 1);
    }
    return map;
  }, [sessions]);

  const holidayByDate = useMemo(() => {
    return new Map(holidays.map((h) => [h.date, h]));
  }, [holidays]);

  const selectedHoliday = holidayByDate.get(selectedDate);

  const daySessions = useMemo(
    () => sessions.filter((s) => s.date === selectedDate),
    [sessions, selectedDate]
  );

  const calendarCells = useMemo(() => {
    const firstDay = new Date(calYear, calMonth, 1).getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];

    for (let i = 0; i < firstDay; i++) {
      cells.push({ dateStr: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(calMonth + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ dateStr: `${calYear}-${mm}-${dd}`, dayNum: d });
    }
    return cells;
  }, [calYear, calMonth]);

  const monthLabel = useMemo(() => {
    return new Date(calYear, calMonth, 1).toLocaleDateString('en-IN', {
      month: 'long',
      year: 'numeric',
    });
  }, [calYear, calMonth]);

  const handlePrevMonth = () => {
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const handleDateSelect = (dateStr: string) => {
    setSelectedDate(dateStr);
    const [y, m] = dateStr.split('-').map(Number);
    if (y && m) {
      setCalYear(y);
      setCalMonth(m - 1);
    }
  };

  const handleCopyWhatsApp = async (subjectId?: string) => {
    const msg = buildWhatsAppAbsenteesMessage(
      selectedDate,
      daySessions,
      sortedStudents,
      subjects,
      subjectId
    );
    try {
      await navigator.clipboard.writeText(msg);
      onNotify('Copied absentees list for WhatsApp.');
    } catch {
      onNotify('Clipboard permission blocked. Unable to copy automatically.');
    }
  };

  const handleDownloadPDF = (subjectIdFilter: string, onlyPresent = false) => {
    const filename = exportDayToPDF({
      date: selectedDate,
      sessions,
      students: sortedStudents,
      subjects,
      subjectIdFilter,
      onlyPresent,
    });
    onNotify(`Downloaded ${filename}`);
  };

  const handleDownloadExcel = (subjectIdFilter: string) => {
    const filename = exportDayToExcel({
      date: selectedDate,
      sessions,
      students: sortedStudents,
      subjects,
      subjectIdFilter,
    });
    onNotify(`Downloaded ${filename}`);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Column: Calendar + Date Picker */}
      <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarIcon className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Attendance Calendar
            </h2>
          </div>
          <button
            type="button"
            onClick={() => handleDateSelect(todayISO)}
            className="min-h-[36px] px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
          >
            Today
          </button>
        </div>

        {/* Direct Date Input */}
        <div>
          <label htmlFor="records-date-picker" className="sr-only">
            Jump to date
          </label>
          <input
            id="records-date-picker"
            type="date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) handleDateSelect(e.target.value);
            }}
            className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm font-medium font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Month Navigation */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={handlePrevMonth}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={handleNextMonth}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          {WEEKDAYS.map((wd) => (
            <div key={wd} className="py-1">
              {wd}
            </div>
          ))}
        </div>

        {/* Calendar Grid */}
        <div className="grid grid-cols-7 gap-1">
          {calendarCells.map((cell, idx) => {
            if (!cell.dateStr || !cell.dayNum) {
              return <div key={`empty-${idx}`} className="h-11" />;
            }
            const count = sessionCountByDate.get(cell.dateStr) || 0;
            const holiday = holidayByDate.get(cell.dateStr);
            const isSelected = cell.dateStr === selectedDate;
            const isToday = cell.dateStr === todayISO;

            return (
              <button
                key={cell.dateStr}
                type="button"
                onClick={() => setSelectedDate(cell.dateStr!)}
                className={`relative h-11 rounded-xl flex flex-col items-center justify-center text-xs font-mono-tabular transition-colors ${
                  isSelected
                    ? 'bg-blue-600 text-white font-bold shadow-xs'
                    : holiday
                    ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-semibold border border-amber-200 dark:border-amber-800/70 hover:bg-amber-100 dark:hover:bg-amber-900/60'
                    : count > 0
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 font-semibold border border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                    : isToday
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold border border-slate-300 dark:border-slate-700'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span>{cell.dayNum}</span>
                {holiday ? (
                  <span
                    className={`text-[9px] leading-none mt-0.5 ${
                      isSelected ? 'text-blue-100' : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    H
                  </span>
                ) : (
                  count > 0 && (
                    <span
                      className={`text-[9px] leading-none mt-0.5 ${
                        isSelected ? 'text-blue-100' : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {count}L
                    </span>
                  )
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-emerald-100 dark:bg-emerald-950 border border-emerald-300 dark:border-emerald-700" />
            <span>Attendance recorded (L = lectures)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-amber-100 dark:bg-amber-950 border border-amber-300 dark:border-amber-700" />
            <span>Holiday (H)</span>
          </div>
        </div>
      </section>

      {/* Right Column: Selected Date Details & Exports */}
      <section className="lg:col-span-7 space-y-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 font-mono-tabular">
              {selectedDate}
            </p>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {formatReadableDate(selectedDate, true)}
            </h2>
            <p
              className={`text-xs mt-0.5 ${
                selectedHoliday
                  ? 'font-semibold text-amber-700 dark:text-amber-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {selectedHoliday
                ? `Holiday · ${selectedHoliday.reason}`
                : daySessions.length === 0
                ? 'No lectures recorded on this date'
                : `${daySessions.length} ${daySessions.length === 1 ? 'lecture' : 'lectures'} recorded`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedHoliday ? (
              <button
                type="button"
                onClick={() => onRemoveHoliday(selectedDate)}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors whitespace-nowrap"
              >
                <CalendarOff className="h-3.5 w-3.5" />
                <span>Remove Holiday</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowHolidayModal(true)}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/40 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors whitespace-nowrap"
              >
                <CalendarOff className="h-3.5 w-3.5" />
                <span>Mark as Holiday</span>
              </button>
            )}

            {!selectedHoliday && daySessions.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => handleCopyWhatsApp()}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Absentees</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadPDF('all')}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-xs font-semibold text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>PDF (Day)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadExcel('all')}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white transition-colors whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>Excel (Day)</span>
                </button>
              </>
            )}
          </div>
        </div>

        {selectedHoliday ? (
          <div className="rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/80 p-8 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300">
              <CalendarOff className="h-6 w-6" />
            </div>
            <p className="text-base font-bold text-slate-900 dark:text-slate-100">
              Holiday — {selectedHoliday.reason}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-sm mx-auto">
              Classes on {formatReadableDate(selectedDate, false)} are excluded from total lecture counts so attendance percentages remain accurate.
            </p>
            <button
              type="button"
              onClick={() => onRemoveHoliday(selectedDate)}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold transition-colors"
            >
              <span>Remove Holiday</span>
            </button>
          </div>
        ) : daySessions.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-3">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              No attendance logged for {formatReadableDate(selectedDate, false)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              Select a highlighted green date on the calendar, take attendance, or mark this date as a holiday.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => onEditSession(selectedDate, subjects[0]?.id || '')}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
              >
                <ClipboardCheck className="h-4 w-4" />
                <span>Take Attendance for This Date</span>
              </button>
              <button
                type="button"
                onClick={() => setShowHolidayModal(true)}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-sm font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors"
              >
                <CalendarOff className="h-4 w-4" />
                <span>Mark as Holiday</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {daySessions.map((sess) => {
              const subj = subjectMap.get(sess.subjectId);
              const subjName = subj?.name || 'Deleted Subject';
              const stats = computeSessionStats(sess, sortedStudents);
              const tone = getAttendanceTone(stats.percentage);
              const listMode = listModeBySession[sess.id] || 'absent';

              const presentList = sortedStudents.filter((st) => sess.records[st.rollNo] === 'present');
              const absentList = sortedStudents.filter((st) => sess.records[st.rollNo] === 'absent');
              const activeList = listMode === 'absent' ? absentList : presentList;

              return (
                <article
                  key={sess.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden"
                >
                  <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                          {subjName}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {subj?.teacher ? `${subj.teacher} · ` : ''}
                          <span className="font-mono-tabular">
                            Present {stats.present} · Absent {stats.absent}
                            {stats.unmarked > 0 ? ` · Unmarked ${stats.unmarked}` : ''}
                          </span>
                        </p>
                      </div>

                      <div className="text-right">
                        <span className={`text-xl font-bold font-mono-tabular ${tone.textClass}`}>
                          {formatPercent(stats.percentage)}
                        </span>
                      </div>
                    </div>

                    {/* Per-lecture actions */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onEditSession(sess.date, sess.subjectId)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyWhatsApp(sess.subjectId)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy Absentees</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadPDF(sess.subjectId, true)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-green-50 dark:bg-green-950/60 border border-green-200 dark:border-green-800/70 text-xs font-semibold text-green-700 dark:text-green-300 hover:bg-green-100 dark:hover:bg-green-900/60 whitespace-nowrap"
                        title="Download PDF of only present students to share with the teacher"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        <span>Present PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadPDF(sess.subjectId, false)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>Full PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadExcel(sess.subjectId)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        <span>Excel</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteSession(sess)}
                        className="min-h-[40px] ml-auto inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 whitespace-nowrap"
                        aria-label={`Delete ${subjName} record`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>

                  {/* Absent / Present segmented switch */}
                  <div className="px-4 sm:px-5 pt-3 flex items-center gap-1 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
                    <button
                      type="button"
                      onClick={() =>
                        setListModeBySession((prev) => ({ ...prev, [sess.id]: 'absent' }))
                      }
                      className={`min-h-[40px] px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                        listMode === 'absent'
                          ? 'border-rose-600 text-rose-700 dark:text-rose-400'
                          : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      Absent ({absentList.length})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setListModeBySession((prev) => ({ ...prev, [sess.id]: 'present' }))
                      }
                      className={`min-h-[40px] px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                        listMode === 'present'
                          ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                          : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      Present ({presentList.length})
                    </button>
                  </div>

                  {activeList.length === 0 ? (
                    <div className="px-4 py-5 text-xs text-slate-500 dark:text-slate-400 text-center">
                      {listMode === 'absent'
                        ? 'No absentees in this lecture (100% present).'
                        : 'No students marked present in this lecture.'}
                    </div>
                  ) : (
                    <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {activeList.map((st) => {
                        const studentPct = overallPercentByRoll.get(st.rollNo) ?? null;
                        const studentTone = getAttendanceTone(studentPct);
                        return (
                          <div
                            key={st.rollNo}
                            className="flex items-center justify-between gap-3 px-4 sm:px-5 py-2.5 text-sm"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="font-mono-tabular text-xs font-semibold text-blue-700 dark:text-blue-400 shrink-0">
                                {st.rollNo}
                              </span>
                              <span className="text-slate-800 dark:text-slate-200 truncate">
                                {st.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0">
                              <span
                                className={`font-mono-tabular text-xs font-semibold ${studentTone.textClass}`}
                                title="Overall attendance percentage"
                              >
                                {formatPercent(studentPct)}
                              </span>
                              <span
                                className={`text-xs font-semibold ${
                                  listMode === 'absent'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                {listMode === 'absent' ? 'Absent' : 'Present'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pendingDeleteSession)}
        title="Delete Lecture Record"
        description={`Are you sure you want to delete the attendance record for ${
          pendingDeleteSession
            ? subjectMap.get(pendingDeleteSession.subjectId)?.name || 'this subject'
            : ''
        } on ${pendingDeleteSession ? formatReadableDate(pendingDeleteSession.date, false) : ''}? This cannot be undone.`}
        confirmLabel="Delete Record"
        onCancel={() => setPendingDeleteSession(null)}
        onConfirm={() => {
          if (pendingDeleteSession) {
            onDeleteSession(pendingDeleteSession.id);
            onNotify('Deleted attendance record.');
            setPendingDeleteSession(null);
          }
        }}
      />

      <HolidayModal
        open={showHolidayModal}
        date={selectedDate}
        existingSessionCount={daySessions.length}
        onCancel={() => setShowHolidayModal(false)}
        onConfirm={(reason) => {
          onMarkHoliday(selectedDate, reason);
          setShowHolidayModal(false);
        }}
      />
    </div>
  );
};
