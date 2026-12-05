import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  ClipboardCheck,
  Home,
  Moon,
  Settings as SettingsIcon,
  Sun,
} from 'lucide-react';
import { DailyRecords } from './components/DailyRecords';
import { HomeDashboard } from './components/HomeDashboard';
import { Reports } from './components/Reports';
import { Settings } from './components/Settings';
import { TakeAttendance } from './components/TakeAttendance';
import { INITIAL_STUDENTS, INITIAL_SUBJECTS } from './data/initialData';
import type {
  AttendanceSession,
  BackupPayload,
  Holiday,
  NavTab,
  Student,
  Subject,
  ThemeMode,
} from './types';
import { compareRollNo, getTodayISO } from './utils/attendanceUtils';
import {
  loadHolidays,
  loadSessions,
  loadStudents,
  loadSubjects,
  loadTheme,
  saveHolidays,
  saveSessions,
  saveStudents,
  saveSubjects,
  saveTheme,
} from './utils/storage';
import {
  deleteHolidayRemote,
  deleteSessionRemote,
  deleteStudentRemote,
  deleteSubjectRemote,
  fetchSupabaseBootstrap,
  fetchSupabaseStatus,
  replaceStudentsRemote,
  syncAllToSupabase,
  updateStudentRemote,
  upsertHolidayRemote,
  upsertSessionRemote,
  upsertStudentsRemote,
  upsertSubjectRemote,
} from './utils/supabaseApi';
import type { SupabaseStatus } from './utils/supabaseApi';

const NAV_ITEMS: Array<{ id: NavTab; label: string; shortLabel: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', shortLabel: 'Home', icon: Home },
  { id: 'take', label: 'Take Attendance', shortLabel: 'Attend', icon: ClipboardCheck },
  { id: 'records', label: 'Daily Records', shortLabel: 'Records', icon: CalendarDays },
  { id: 'reports', label: 'Reports', shortLabel: 'Reports', icon: BarChart3 },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: SettingsIcon },
];

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [activeTab, setActiveTab] = useState<NavTab>('home');

  const [students, setStudents] = useState<Student[]>(() => loadStudents());
  const [subjects, setSubjects] = useState<Subject[]>(() => loadSubjects());
  const [sessions, setSessions] = useState<AttendanceSession[]>(() => loadSessions());
  const [holidays, setHolidays] = useState<Holiday[]>(() => loadHolidays());

  // Cross-tab navigation context
  const [takeTarget, setTakeTarget] = useState<{ date?: string; subjectId?: string }>({});
  const [recordsDate, setRecordsDate] = useState<string>(getTodayISO());
  const [reportsDefaultersOnly, setReportsDefaultersOnly] = useState<boolean>(false);
  const [individualPickerSignal, setIndividualPickerSignal] = useState<number>(0);
  const [settingsSection, setSettingsSection] = useState<'students' | 'subjects' | 'data'>('students');

  // Toast feedback banner
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [supabaseStatus, setSupabaseStatus] = useState<SupabaseStatus | null>(null);
  const [isSyncingDb, setIsSyncingDb] = useState<boolean>(false);

  // Apply .dark class on <html> and persist theme
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    saveTheme(theme);
  }, [theme]);

  // Persist domain data whenever state changes
  useEffect(() => {
    saveStudents(students);
  }, [students]);

  useEffect(() => {
    saveSubjects(subjects);
  }, [subjects]);

  useEffect(() => {
    saveSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    saveHolidays(holidays);
  }, [holidays]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const notify = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  const refreshFromSupabase = useCallback(
    async (silent = false) => {
      setIsSyncingDb(true);
      try {
        const status = await fetchSupabaseStatus();
        setSupabaseStatus(status);
        if (!status.configured || !status.tablesReady) {
          return;
        }
        const remote = await fetchSupabaseBootstrap();
        if (
          remote.students.length === 0 &&
          remote.subjects.length === 0 &&
          remote.sessions.length === 0 &&
          (remote.holidays?.length ?? 0) === 0
        ) {
          // Empty Supabase workspace: seed current local batch & subjects
          const currentStudents = loadStudents();
          const currentSubjects = loadSubjects();
          const currentSessions = loadSessions();
          const currentHolidays = loadHolidays();
          await syncAllToSupabase({
            students: currentStudents,
            subjects: currentSubjects,
            sessions: currentSessions,
            holidays: currentHolidays,
          });
          const refreshedStatus = await fetchSupabaseStatus();
          setSupabaseStatus(refreshedStatus);
          if (!silent) notify('Initial batch data synced to Supabase.');
        } else {
          setStudents([...remote.students].sort((a, b) => compareRollNo(a.rollNo, b.rollNo)));
          setSubjects(remote.subjects);
          setSessions(remote.sessions);
          setHolidays(remote.holidays || []);
          if (!silent) notify('Loaded latest data from Supabase.');
        }
      } catch {
        if (!silent) notify('Could not sync with Supabase.');
      } finally {
        setIsSyncingDb(false);
      }
    },
    [notify]
  );

  // Check Supabase status & hydrate on startup
  useEffect(() => {
    void refreshFromSupabase(true);
  }, [refreshFromSupabase]);

  const runRemoteSync = useCallback(
    (task: Promise<unknown>) => {
      if (!supabaseStatus?.tablesReady) return;
      task.catch(() => {
        notify('Saved locally. Supabase sync failed.');
      });
    },
    [supabaseStatus?.tablesReady, notify]
  );

  const handleSaveSession = (incoming: AttendanceSession) => {
    setSessions((prev) => {
      const idx = prev.findIndex((s) => s.id === incoming.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = incoming;
        return copy;
      }
      return [...prev, incoming];
    });
    runRemoteSync(upsertSessionRemote(incoming));
  };

  const handleDeleteSession = (sessionId: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    runRemoteSync(deleteSessionRemote(sessionId));
  };

  const handleMarkHoliday = (date: string, reason: string) => {
    const entry: Holiday = {
      date,
      reason: reason.trim() || 'Holiday',
      createdAt: new Date().toISOString(),
    };
    setHolidays((prev) => {
      const withoutDate = prev.filter((h) => h.date !== date);
      return [...withoutDate, entry].sort((a, b) => b.date.localeCompare(a.date));
    });
    setSessions((prev) => prev.filter((s) => s.date !== date));
    runRemoteSync(upsertHolidayRemote(entry));
    notify(`Marked ${date} as Holiday (${entry.reason}).`);
  };

  const handleRemoveHoliday = (date: string) => {
    setHolidays((prev) => prev.filter((h) => h.date !== date));
    runRemoteSync(deleteHolidayRemote(date));
    notify(`Removed holiday status for ${date}.`);
  };

  const handleAddStudent = (student: Student) => {
    setStudents((prev) =>
      [...prev, student].sort((a, b) => compareRollNo(a.rollNo, b.rollNo))
    );
    runRemoteSync(upsertStudentsRemote([student]));
  };

  const handleUpdateStudent = (oldRollNo: string, updated: Student) => {
    setStudents((prev) =>
      prev
        .map((s) => (s.rollNo === oldRollNo ? updated : s))
        .sort((a, b) => compareRollNo(a.rollNo, b.rollNo))
    );

    // Migrate historical attendance marks if Roll No changed
    if (oldRollNo !== updated.rollNo) {
      setSessions((prev) =>
        prev.map((sess) => {
          if (!(oldRollNo in sess.records)) return sess;
          const nextRecords = { ...sess.records };
          nextRecords[updated.rollNo] = nextRecords[oldRollNo];
          delete nextRecords[oldRollNo];
          return { ...sess, records: nextRecords };
        })
      );
    }
    runRemoteSync(updateStudentRemote(oldRollNo, updated));
  };

  const handleDeleteStudent = (rollNo: string) => {
    setStudents((prev) => prev.filter((s) => s.rollNo !== rollNo));
    runRemoteSync(deleteStudentRemote(rollNo));
  };

  const handleBulkStudents = (incoming: Student[], mode: 'merge' | 'replace') => {
    if (mode === 'replace') {
      const sorted = [...incoming].sort((a, b) => compareRollNo(a.rollNo, b.rollNo));
      setStudents(sorted);
      runRemoteSync(replaceStudentsRemote(sorted));
      return;
    }
    setStudents((prev) => {
      const byRollLower = new Map<string, Student>();
      for (const st of prev) {
        byRollLower.set(st.rollNo.toLowerCase(), st);
      }
      for (const st of incoming) {
        byRollLower.set(st.rollNo.toLowerCase(), st);
      }
      return Array.from(byRollLower.values()).sort((a, b) => compareRollNo(a.rollNo, b.rollNo));
    });
    runRemoteSync(upsertStudentsRemote(incoming));
  };

  const handleAddSubject = (subj: Subject) => {
    setSubjects((prev) => [...prev, subj]);
    runRemoteSync(upsertSubjectRemote(subj));
  };

  const handleUpdateSubject = (updated: Subject) => {
    setSubjects((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    runRemoteSync(upsertSubjectRemote(updated));
  };

  const handleDeleteSubject = (subjectId: string) => {
    setSubjects((prev) => prev.filter((s) => s.id !== subjectId));
    setSessions((prev) => prev.filter((sess) => sess.subjectId !== subjectId));
    runRemoteSync(deleteSubjectRemote(subjectId));
  };

  const handleRestoreBackup = (payload: BackupPayload) => {
    const sorted = [...payload.students].sort((a, b) => compareRollNo(a.rollNo, b.rollNo));
    const nextHolidays = payload.holidays || [];
    setStudents(sorted);
    setSubjects(payload.subjects);
    setSessions(payload.sessions);
    setHolidays(nextHolidays);
    runRemoteSync(
      syncAllToSupabase({
        students: sorted,
        subjects: payload.subjects,
        sessions: payload.sessions,
        holidays: nextHolidays,
        replace: true,
      })
    );
  };

  const handleResetDefaults = () => {
    setStudents(INITIAL_STUDENTS);
    setSubjects(INITIAL_SUBJECTS);
    setSessions([]);
    setHolidays([]);
    runRemoteSync(
      syncAllToSupabase({
        students: INITIAL_STUDENTS,
        subjects: INITIAL_SUBJECTS,
        sessions: [],
        holidays: [],
        replace: true,
      })
    );
  };

  const handlePushLocalToSupabase = async () => {
    setIsSyncingDb(true);
    try {
      await syncAllToSupabase({
        students,
        subjects,
        sessions,
        holidays,
        replace: true,
      });
      const status = await fetchSupabaseStatus();
      setSupabaseStatus(status);
      notify('Synced all local data to Supabase.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to push data to Supabase.');
    } finally {
      setIsSyncingDb(false);
    }
  };

  const openTakeAttendance = (date?: string, subjectId?: string) => {
    setTakeTarget({ date: date || getTodayISO(), subjectId });
    setActiveTab('take');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 app-canvas transition-colors">
      {/* Desktop Sidebar + Main Shell */}
      <div className="md:flex md:min-h-screen">
        {/* Desktop Sidebar */}
        <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-slate-200/80 dark:border-slate-800/80 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md z-30">
          <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200/80 dark:border-slate-800/80">
            <div className="h-8 w-8 rounded-lg bg-blue-600 text-white flex items-center justify-center text-xs font-bold font-mono-tabular shrink-0 shadow-xs">
              AM
            </div>
            <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
              Attendance Manager
            </span>
          </div>

          <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'reports') setReportsDefaultersOnly(false);
                    setActiveTab(item.id);
                  }}
                  className={`min-h-[44px] w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                CS&amp;IT 2026 · {students.length} students
              </span>
              <button
                type="button"
                onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Created by <span className="font-semibold text-slate-700 dark:text-slate-200">AMRIT DUBEY</span>
            </p>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 md:pl-64 flex flex-col min-h-screen">
          {/* Mobile Header (scrolls naturally to preserve viewport space under 15% sticky cap) */}
          <header className="md:hidden h-14 px-4 flex items-center justify-between bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-7 w-7 rounded-lg bg-blue-600 text-white flex items-center justify-center text-[11px] font-bold font-mono-tabular shrink-0 shadow-xs">
                AM
              </div>
              <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                Attendance Manager
              </span>
            </div>
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
          </header>

          {/* Desktop Top Bar */}
          <header className="hidden md:flex h-16 px-8 items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md sticky top-0 z-20">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {NAV_ITEMS.find((i) => i.id === activeTab)?.label}
            </h2>
            <div className="flex items-center gap-3">
              {activeTab !== 'take' && (
                <button
                  type="button"
                  onClick={() => openTakeAttendance(getTodayISO())}
                  className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <ClipboardCheck className="h-4 w-4" />
                  <span>Take Attendance</span>
                </button>
              )}
            </div>
          </header>

          <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-24 md:pb-10">
            {activeTab === 'home' && (
              <HomeDashboard
                students={students}
                subjects={subjects}
                sessions={sessions}
                holidays={holidays}
                onStartAttendance={(d, s) => openTakeAttendance(d, s)}
                onOpenReportsDefaulters={() => {
                  setReportsDefaultersOnly(true);
                  setActiveTab('reports');
                }}
                onOpenIndividualStudent={() => {
                  setReportsDefaultersOnly(false);
                  setIndividualPickerSignal((n) => n + 1);
                  setActiveTab('reports');
                }}
                onOpenRecordsForToday={() => {
                  setRecordsDate(getTodayISO());
                  setActiveTab('records');
                }}
                onNotify={notify}
              />
            )}

            {activeTab === 'take' && (
              <TakeAttendance
                students={students}
                subjects={subjects}
                sessions={sessions}
                holidays={holidays}
                initialDate={takeTarget.date}
                initialSubjectId={takeTarget.subjectId}
                onSaveSession={handleSaveSession}
                onMarkHoliday={handleMarkHoliday}
                onRemoveHoliday={handleRemoveHoliday}
                onGoToSettingsSubjects={() => {
                  setSettingsSection('subjects');
                  setActiveTab('settings');
                }}
                onNotify={notify}
              />
            )}

            {activeTab === 'records' && (
              <DailyRecords
                students={students}
                subjects={subjects}
                sessions={sessions}
                holidays={holidays}
                initialSelectedDate={recordsDate}
                onEditSession={(d, subjId) => openTakeAttendance(d, subjId)}
                onDeleteSession={handleDeleteSession}
                onMarkHoliday={handleMarkHoliday}
                onRemoveHoliday={handleRemoveHoliday}
                onNotify={notify}
              />
            )}

            {activeTab === 'reports' && (
              <Reports
                students={students}
                subjects={subjects}
                sessions={sessions}
                initialDefaultersOnly={reportsDefaultersOnly}
                individualPickerSignal={individualPickerSignal}
                onPickerOpened={() => setIndividualPickerSignal(0)}
                onNotify={notify}
              />
            )}

            {activeTab === 'settings' && (
              <Settings
                students={students}
                subjects={subjects}
                sessions={sessions}
                holidays={holidays}
                initialSection={settingsSection}
                supabaseStatus={supabaseStatus}
                isSyncingDb={isSyncingDb}
                onPushToSupabase={handlePushLocalToSupabase}
                onRefreshFromSupabase={() => refreshFromSupabase(false)}
                onAddStudent={handleAddStudent}
                onUpdateStudent={handleUpdateStudent}
                onDeleteStudent={handleDeleteStudent}
                onBulkStudents={handleBulkStudents}
                onAddSubject={handleAddSubject}
                onUpdateSubject={handleUpdateSubject}
                onDeleteSubject={handleDeleteSubject}
                onRestoreBackup={handleRestoreBackup}
                onResetDefaults={handleResetDefaults}
                onNotify={notify}
              />
            )}
          </main>

          <footer className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-24 md:pb-8 pt-2">
            <div className="border-t border-slate-200/80 dark:border-slate-800/80 pt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>B.Tech CS&amp;IT · Batch 2026</span>
              <span>
                Created by{' '}
                <strong className="font-semibold text-slate-700 dark:text-slate-200">
                  AMRIT DUBEY
                </strong>
              </span>
            </div>
          </footer>
        </div>
      </div>

      {/* Global Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 left-4 sm:left-auto sm:max-w-sm z-40 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-3 text-sm font-medium shadow-lg"
        >
          {toastMessage}
        </div>
      )}

      {/* Mobile Fixed Bottom Navigation: Home | Take Attendance | Daily Records | Reports | Settings */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800/80 pb-safe"
        aria-label="Bottom navigation"
      >
        <div className="grid grid-cols-5 h-15">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'reports') setReportsDefaultersOnly(false);
                  setActiveTab(item.id);
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'text-blue-600 dark:text-blue-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-0.5 w-8 rounded-full bg-blue-600 dark:bg-blue-400"
                  />
                )}
                <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 1.9} />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
