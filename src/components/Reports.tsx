import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronRight,
  FileSpreadsheet,
  Filter,
  Search,
  X,
} from 'lucide-react';
import type { AttendanceSession, Student, StudentAttendanceSummary, Subject } from '../types';
import {
  compareRollNo,
  computeStudentSummaries,
  formatPercent,
  formatReadableDate,
  getAttendanceTone,
  getStudentHistory,
  getStudentSubjectBreakdown,
  matchesStudentQuery,
} from '../utils/attendanceUtils';
import { exportFullReportToExcel } from '../utils/exportUtils';

interface ReportsProps {
  students: Student[];
  subjects: Subject[];
  sessions: AttendanceSession[];
  initialDefaultersOnly?: boolean;
  onNotify: (message: string) => void;
}

type SortKey = 'roll' | 'name' | 'lowest' | 'highest';

/**
 * Student-wise Attendance Percentage & Defaulters Reports view.
 * Includes subject/date filters, sorting, colored progress bars, full Excel export, and student drill-down modal.
 */
export const Reports: React.FC<ReportsProps> = ({
  students,
  subjects,
  sessions,
  initialDefaultersOnly = false,
  onNotify,
}) => {
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortKey>('roll');
  const [defaultersOnly, setDefaultersOnly] = useState<boolean>(initialDefaultersOnly);
  const [selectedStudent, setSelectedStudent] = useState<StudentAttendanceSummary | null>(null);

  // Sync defaulters shortcut when navigated from dashboard KPI
  React.useEffect(() => {
    setDefaultersOnly(initialDefaultersOnly);
  }, [initialDefaultersOnly]);

  const allSummaries = useMemo(
    () =>
      computeStudentSummaries(students, sessions, {
        subjectId: subjectFilter,
        startDate,
        endDate,
      }),
    [students, sessions, subjectFilter, startDate, endDate]
  );

  const defaultersCount = useMemo(
    () => allSummaries.filter((s) => s.percentage !== null && s.percentage < 75).length,
    [allSummaries]
  );

  const displayedSummaries = useMemo(() => {
    const filtered = allSummaries.filter((item) => {
      if (!matchesStudentQuery(item.student, searchQuery)) return false;
      if (defaultersOnly) {
        return item.percentage !== null && item.percentage < 75;
      }
      return true;
    });

    return filtered.sort((a, b) => {
      if (sortBy === 'roll') {
        return compareRollNo(a.student.rollNo, b.student.rollNo);
      }
      if (sortBy === 'name') {
        const cmp = a.student.name.localeCompare(b.student.name);
        return cmp !== 0 ? cmp : compareRollNo(a.student.rollNo, b.student.rollNo);
      }
      if (sortBy === 'lowest') {
        const pa = a.percentage ?? 999;
        const pb = b.percentage ?? 999;
        if (pa !== pb) return pa - pb;
        return compareRollNo(a.student.rollNo, b.student.rollNo);
      }
      // highest
      const pa = a.percentage ?? -1;
      const pb = b.percentage ?? -1;
      if (pb !== pa) return pb - pa;
      return compareRollNo(a.student.rollNo, b.student.rollNo);
    });
  }, [allSummaries, searchQuery, defaultersOnly, sortBy]);

  const selectedStudentBreakdown = useMemo(() => {
    if (!selectedStudent) return [];
    return getStudentSubjectBreakdown(selectedStudent.student.rollNo, subjects, sessions, {
      startDate,
      endDate,
    });
  }, [selectedStudent, subjects, sessions, startDate, endDate]);

  const selectedStudentHistory = useMemo(() => {
    if (!selectedStudent) return [];
    return getStudentHistory(selectedStudent.student.rollNo, sessions, subjects, {
      subjectId: subjectFilter,
      startDate,
      endDate,
    });
  }, [selectedStudent, sessions, subjects, subjectFilter, startDate, endDate]);

  const handleFullExcelExport = () => {
    if (subjects.length === 0 && sessions.length === 0) {
      onNotify('Record some attendance first before exporting.');
      return;
    }
    const filename = exportFullReportToExcel({
      students,
      subjects,
      sessions,
      startDate,
      endDate,
    });
    onNotify(`Downloaded ${filename}`);
  };

  return (
    <div className="space-y-4">
      {/* Filters & Export Toolbar */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Attendance Reports
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tap any student to view subject breakdown and date-by-date history.
            </p>
          </div>

          <button
            type="button"
            onClick={handleFullExcelExport}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>Download Full Excel</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label
              htmlFor="report-subject"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1"
            >
              Subject
            </label>
            <select
              id="report-subject"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">All Subjects</option>
              {subjects.map((subj) => (
                <option key={subj.id} value={subj.id}>
                  {subj.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="report-start"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1"
            >
              From Date
            </label>
            <input
              id="report-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label
              htmlFor="report-end"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1"
            >
              To Date
            </label>
            <input
              id="report-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label
              htmlFor="report-sort"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1"
            >
              Sort By
            </label>
            <select
              id="report-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="roll">Roll No (Ascending)</option>
              <option value="name">Name (A–Z)</option>
              <option value="lowest">Lowest % First</option>
              <option value="highest">Highest % First</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student by roll no or name..."
              className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-10 pr-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDefaultersOnly((prev) => !prev)}
              aria-pressed={defaultersOnly}
              className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                defaultersOnly
                  ? 'bg-amber-600 border-amber-600 text-white'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
              <span>Defaulters &lt;75% ({defaultersCount})</span>
            </button>

            {(subjectFilter !== 'all' || startDate || endDate || searchQuery || defaultersOnly) && (
              <button
                type="button"
                onClick={() => {
                  setSubjectFilter('all');
                  setStartDate('');
                  setEndDate('');
                  setSearchQuery('');
                  setDefaultersOnly(false);
                }}
                className="min-h-[44px] inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Filter className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Student Reports List */}
      {sessions.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No attendance records yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Once you save your first lecture in Take Attendance, percentages and defaulter alerts will appear here.
          </p>
        </div>
      ) : displayedSummaries.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            {defaultersOnly
              ? 'No students are below 75% in this filter'
              : 'No students match your current search or filter'}
          </p>
        </div>
      ) : (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          {/* Desktop Table Header */}
          <div className="hidden md:grid md:grid-cols-12 gap-3 px-5 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <div className="col-span-2">Roll No</div>
            <div className="col-span-4">Student Name</div>
            <div className="col-span-1 text-right">Total</div>
            <div className="col-span-1 text-right">Attended</div>
            <div className="col-span-1 text-right">Absent</div>
            <div className="col-span-3 text-right">Attendance %</div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {displayedSummaries.map((item) => {
              const tone = getAttendanceTone(item.percentage);
              const isDefaulter = item.percentage !== null && item.percentage < 75;

              return (
                <button
                  key={item.student.rollNo}
                  type="button"
                  onClick={() => setSelectedStudent(item)}
                  className="w-full text-left px-4 sm:px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
                >
                  {/* Mobile layout */}
                  <div className="md:hidden space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tabular text-xs font-semibold text-blue-700 dark:text-blue-400">
                            {item.student.rollNo}
                          </span>
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {item.student.name}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                          <span>Attended {item.attended}/{item.totalClasses}</span>
                          <span aria-hidden="true">·</span>
                          <span>Absent {item.absent}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isDefaulter && (
                          <span
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400"
                            title="Below 75%"
                          >
                            <AlertTriangle className="h-3.5 w-3.5" />
                            <span>Low</span>
                          </span>
                        )}
                        <span className={`text-sm font-bold font-mono-tabular ${tone.textClass}`}>
                          {formatPercent(item.percentage)}
                        </span>
                        <ChevronRight className="h-4 w-4 text-slate-400" />
                      </div>
                    </div>

                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${tone.barClass}`}
                        style={{ width: `${item.percentage ?? 0}%` }}
                      />
                    </div>
                  </div>

                  {/* Desktop row layout */}
                  <div className="hidden md:grid md:grid-cols-12 md:items-center gap-3">
                    <div className="col-span-2 font-mono-tabular text-xs font-semibold text-blue-700 dark:text-blue-400">
                      {item.student.rollNo}
                    </div>
                    <div className="col-span-4 flex items-center gap-2 min-w-0">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {item.student.name}
                      </span>
                      {isDefaulter && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400 shrink-0">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          <span>&lt;75%</span>
                        </span>
                      )}
                    </div>
                    <div className="col-span-1 text-right font-mono-tabular text-sm text-slate-700 dark:text-slate-300">
                      {item.totalClasses}
                    </div>
                    <div className="col-span-1 text-right font-mono-tabular text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                      {item.attended}
                    </div>
                    <div className="col-span-1 text-right font-mono-tabular text-sm text-rose-600 dark:text-rose-400">
                      {item.absent}
                    </div>
                    <div className="col-span-3 flex items-center justify-end gap-3">
                      <div className="w-24 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${tone.barClass}`}
                          style={{ width: `${item.percentage ?? 0}%` }}
                        />
                      </div>
                      <span
                        className={`w-14 text-right font-mono-tabular text-sm font-bold ${tone.textClass}`}
                      >
                        {formatPercent(item.percentage)}
                      </span>
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Student Drill-Down Detail Modal */}
      {selectedStudent && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedStudent(null)}
        >
          <div
            className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

            <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <span className="font-mono-tabular text-xs font-semibold text-blue-700 dark:text-blue-400">
                  {selectedStudent.student.rollNo}
                </span>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {selectedStudent.student.name}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                  <span>
                    Overall: {formatPercent(selectedStudent.percentage)} ({selectedStudent.attended}/
                    {selectedStudent.totalClasses})
                  </span>
                  {selectedStudent.percentage !== null && selectedStudent.percentage < 75 && (
                    <span className="inline-flex items-center gap-1 font-sans font-semibold text-amber-700 dark:text-amber-400">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>Below 75% threshold</span>
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                aria-label="Close student report"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {/* Subject-wise Breakdown */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Subject-wise Attendance
                </h3>
                {selectedStudentBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">No subjects configured.</p>
                ) : (
                  <div className="space-y-2.5">
                    {selectedStudentBreakdown.map((row) => {
                      const tone = getAttendanceTone(row.percentage);
                      return (
                        <div
                          key={row.subject.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 text-sm">
                            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {row.subject.name}
                            </span>
                            <div className="flex items-center gap-2 font-mono-tabular shrink-0">
                              <span className="text-xs text-slate-500 dark:text-slate-400">
                                {row.attended}/{row.totalClasses}
                              </span>
                              <span className={`font-bold ${tone.textClass}`}>
                                {formatPercent(row.percentage)}
                              </span>
                            </div>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${tone.barClass}`}
                              style={{ width: `${row.percentage ?? 0}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Date-by-date History */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Lecture History ({selectedStudentHistory.length})
                </h3>
                {selectedStudentHistory.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No attendance records found in the current filter.
                  </p>
                ) : (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                    {selectedStudentHistory.map((entry) => (
                      <div
                        key={entry.sessionId}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {entry.subjectName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                            {formatReadableDate(entry.date, true)} ({entry.date})
                          </p>
                        </div>
                        <span
                          className={`text-xs font-semibold shrink-0 ${
                            entry.status === 'present'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {entry.status === 'present' ? 'Present' : 'Absent'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
