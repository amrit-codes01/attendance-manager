import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Cloud,
  Copy,
  Database,
  Download,
  Edit3,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { INITIAL_STUDENTS, INITIAL_SUBJECTS } from '../data/initialData';
import type { AttendanceSession, BackupPayload, Holiday, Student, Subject } from '../types';
import { compareRollNo, getTodayISO, matchesStudentQuery } from '../utils/attendanceUtils';
import { createBackupPayload, parseBackupPayload } from '../utils/storage';
import { SUPABASE_SCHEMA_SQL } from '../utils/supabaseApi';
import type { SupabaseStatus } from '../utils/supabaseApi';
import { ConfirmDialog } from './ConfirmDialog';

interface SettingsProps {
  students: Student[];
  subjects: Subject[];
  sessions: AttendanceSession[];
  holidays: Holiday[];
  initialSection?: 'students' | 'subjects' | 'data';
  supabaseStatus: SupabaseStatus | null;
  isSyncingDb: boolean;
  onPushToSupabase: () => void;
  onRefreshFromSupabase: () => void;
  onAddStudent: (student: Student) => void;
  onUpdateStudent: (oldRollNo: string, updated: Student) => void;
  onDeleteStudent: (rollNo: string) => void;
  onBulkStudents: (incoming: Student[], mode: 'merge' | 'replace') => void;
  onAddSubject: (subject: Subject) => void;
  onUpdateSubject: (subject: Subject) => void;
  onDeleteSubject: (subjectId: string) => void;
  onRestoreBackup: (payload: BackupPayload) => void;
  onResetDefaults: () => void;
  onNotify: (message: string) => void;
}

type SettingsTab = 'students' | 'subjects' | 'data';

/**
 * Settings hub for managing students (single + bulk + search + duplicate guard),
 * subjects (with optional teacher), and JSON backup/restore.
 */
export const Settings: React.FC<SettingsProps> = ({
  students,
  subjects,
  sessions,
  holidays,
  initialSection = 'students',
  supabaseStatus,
  isSyncingDb,
  onPushToSupabase,
  onRefreshFromSupabase,
  onAddStudent,
  onUpdateStudent,
  onDeleteStudent,
  onBulkStudents,
  onAddSubject,
  onUpdateSubject,
  onDeleteSubject,
  onRestoreBackup,
  onResetDefaults,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialSection);
  const [showSqlSchema, setShowSqlSchema] = useState<boolean>(false);

  React.useEffect(() => {
    setActiveTab(initialSection);
  }, [initialSection]);

  // --- Student Management State ---
  const [studentSearch, setStudentSearch] = useState('');
  const [newRollNo, setNewRollNo] = useState('');
  const [newStudentName, setNewStudentName] = useState('');
  const [studentFormError, setStudentFormError] = useState('');

  const [editingRollNo, setEditingRollNo] = useState<string | null>(null);
  const [editRollInput, setEditRollInput] = useState('');
  const [editNameInput, setEditNameInput] = useState('');
  const [editError, setEditError] = useState('');

  const [bulkText, setBulkText] = useState('');
  const [showBulkBox, setShowBulkBox] = useState(false);
  const [pendingDeleteStudent, setPendingDeleteStudent] = useState<Student | null>(null);
  const [pendingBulkReplace, setPendingBulkReplace] = useState<Student[] | null>(null);

  // --- Subject Management State ---
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newTeacherName, setNewTeacherName] = useState('');
  const [subjectFormError, setSubjectFormError] = useState('');

  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [editSubjectName, setEditSubjectName] = useState('');
  const [editSubjectTeacher, setEditSubjectTeacher] = useState('');
  const [pendingDeleteSubject, setPendingDeleteSubject] = useState<Subject | null>(null);

  // --- Backup & Restore State ---
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingRestore, setPendingRestore] = useState<BackupPayload | null>(null);
  const [showResetDialog, setShowResetDialog] = useState(false);

  const sortedStudents = useMemo(
    () => [...students].sort((a, b) => compareRollNo(a.rollNo, b.rollNo)),
    [students]
  );

  const filteredStudents = useMemo(
    () => sortedStudents.filter((s) => matchesStudentQuery(s, studentSearch)),
    [sortedStudents, studentSearch]
  );

  // Parse bulk text live to warn about malformed or duplicate lines
  const bulkAnalysis = useMemo(() => {
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const parsed: Student[] = [];
    const malformedLines: number[] = [];
    const seenInPaste = new Set<string>();
    const duplicateInPaste: string[] = [];
    const existingRolls = new Set(students.map((s) => s.rollNo.toLowerCase()));
    const overlapsExisting: string[] = [];

    lines.forEach((line, idx) => {
      const commaIdx = line.indexOf(',');
      if (commaIdx === -1) {
        malformedLines.push(idx + 1);
        return;
      }
      const roll = line.slice(0, commaIdx).trim();
      const name = line.slice(commaIdx + 1).trim();
      if (!roll || !name) {
        malformedLines.push(idx + 1);
        return;
      }
      const key = roll.toLowerCase();
      if (seenInPaste.has(key)) {
        duplicateInPaste.push(roll);
        return;
      }
      seenInPaste.add(key);
      if (existingRolls.has(key)) {
        overlapsExisting.push(roll);
      }
      parsed.push({ rollNo: roll, name });
    });

    return {
      totalLines: lines.length,
      parsed,
      malformedLines,
      duplicateInPaste,
      overlapsExisting,
    };
  }, [bulkText, students]);

  const handleAddSingleStudent = (e: React.FormEvent) => {
    e.preventDefault();
    const roll = newRollNo.trim();
    const name = newStudentName.trim();
    if (!roll || !name) {
      setStudentFormError('Enter both Roll No and Student Name.');
      return;
    }
    const exists = students.some((s) => s.rollNo.toLowerCase() === roll.toLowerCase());
    if (exists) {
      setStudentFormError(`Duplicate Roll No: "${roll}" already exists in the class roster.`);
      return;
    }
    onAddStudent({ rollNo: roll, name });
    setNewRollNo('');
    setNewStudentName('');
    setStudentFormError('');
    onNotify(`Added ${roll} — ${name}.`);
  };

  const startEditStudent = (st: Student) => {
    setEditingRollNo(st.rollNo);
    setEditRollInput(st.rollNo);
    setEditNameInput(st.name);
    setEditError('');
  };

  const saveEditStudent = (oldRollNo: string) => {
    const roll = editRollInput.trim();
    const name = editNameInput.trim();
    if (!roll || !name) {
      setEditError('Roll No and Name cannot be empty.');
      return;
    }
    const duplicate = students.some(
      (s) =>
        s.rollNo.toLowerCase() !== oldRollNo.toLowerCase() &&
        s.rollNo.toLowerCase() === roll.toLowerCase()
    );
    if (duplicate) {
      setEditError(`Roll No "${roll}" is already assigned to another student.`);
      return;
    }
    onUpdateStudent(oldRollNo, { rollNo: roll, name });
    setEditingRollNo(null);
    setEditError('');
    onNotify(`Updated ${roll} — ${name}.`);
  };

  const handleBulkApply = (mode: 'merge' | 'replace') => {
    if (bulkAnalysis.parsed.length === 0) {
      onNotify('Paste at least one valid "RollNo, Name" line first.');
      return;
    }
    if (mode === 'replace') {
      setPendingBulkReplace(bulkAnalysis.parsed);
      return;
    }
    onBulkStudents(bulkAnalysis.parsed, 'merge');
    setBulkText('');
    setShowBulkBox(false);
    onNotify(`Merged ${bulkAnalysis.parsed.length} students into class roster.`);
  };

  const handleAddSubjectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newSubjectName.trim();
    const teacher = newTeacherName.trim();
    if (!name) {
      setSubjectFormError('Subject name is required.');
      return;
    }
    const dup = subjects.some((s) => s.name.toLowerCase() === name.toLowerCase());
    if (dup) {
      setSubjectFormError(`Subject "${name}" already exists.`);
      return;
    }
    onAddSubject({
      id: `subj-${Date.now().toString(36)}`,
      name,
      teacher,
    });
    setNewSubjectName('');
    setNewTeacherName('');
    setSubjectFormError('');
    onNotify(`Added subject "${name}".`);
  };

  const startEditSubject = (subj: Subject) => {
    setEditingSubjectId(subj.id);
    setEditSubjectName(subj.name);
    setEditSubjectTeacher(subj.teacher || '');
  };

  const saveEditSubject = (id: string) => {
    const name = editSubjectName.trim();
    if (!name) return;
    onUpdateSubject({
      id,
      name,
      teacher: editSubjectTeacher.trim(),
    });
    setEditingSubjectId(null);
    onNotify(`Updated subject "${name}".`);
  };

  const handleExportJSON = () => {
    const payload = createBackupPayload(students, subjects, sessions, holidays);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CR_Attendance_Backup_${getTodayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Downloaded JSON backup file.');
  };

  const handleFileChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '');
        const parsed = parseBackupPayload(text);
        setPendingRestore(parsed);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Invalid backup JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation tabs inside Settings */}
      <div className="flex items-center gap-1 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('students')}
          className={`min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'students'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Users className="h-4 w-4" />
          <span>Students ({students.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('subjects')}
          className={`min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'subjects'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <BookOpen className="h-4 w-4" />
          <span>Subjects ({subjects.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('data')}
          className={`min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'data'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Database className="h-4 w-4" />
          <span>Backup &amp; Data</span>
        </button>
      </div>

      {/* STUDENTS SECTION */}
      {activeTab === 'students' && (
        <div className="space-y-4">
          {/* Add Single Student + Bulk Add toggle */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Manage Students
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Roll No is unique. Currently {students.length} students in batch.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBulkBox((prev) => !prev)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                <UserPlus className="h-4 w-4" />
                <span>{showBulkBox ? 'Hide Bulk Add' : 'Bulk Add'}</span>
              </button>
            </div>

            {showBulkBox && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-4 space-y-3">
                <div>
                  <label
                    htmlFor="bulk-students-textarea"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Paste lines in format: <span className="font-mono-tabular">RollNo, Name</span>
                  </label>
                  <textarea
                    id="bulk-students-textarea"
                    rows={5}
                    value={bulkText}
                    onChange={(e) => setBulkText(e.target.value)}
                    placeholder={'26CS68, PRIYA VERMA\n26CS69, ROHIT KUMAR'}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {bulkAnalysis.totalLines > 0 && (
                  <div className="space-y-1 text-xs">
                    <p className="font-medium text-slate-700 dark:text-slate-300">
                      Parsed {bulkAnalysis.parsed.length} valid student{' '}
                      {bulkAnalysis.parsed.length === 1 ? 'entry' : 'entries'}.
                    </p>
                    {bulkAnalysis.malformedLines.length > 0 && (
                      <p className="text-amber-700 dark:text-amber-400">
                        Skipped invalid format on line(s): {bulkAnalysis.malformedLines.join(', ')} (expected &quot;RollNo, Name&quot;).
                      </p>
                    )}
                    {bulkAnalysis.duplicateInPaste.length > 0 && (
                      <p className="text-amber-700 dark:text-amber-400">
                        Duplicate roll numbers in pasted list ignored: {bulkAnalysis.duplicateInPaste.join(', ')}.
                      </p>
                    )}
                    {bulkAnalysis.overlapsExisting.length > 0 && (
                      <p className="text-blue-700 dark:text-blue-400">
                        {bulkAnalysis.overlapsExisting.length} roll number(s) already exist ({bulkAnalysis.overlapsExisting.slice(0, 4).join(', ')}
                        {bulkAnalysis.overlapsExisting.length > 4 ? '...' : ''}) — Merge will update their names.
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() => handleBulkApply('merge')}
                    disabled={bulkAnalysis.parsed.length === 0}
                    className="min-h-[44px] flex-1 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                  >
                    Add / Update ({bulkAnalysis.parsed.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkApply('replace')}
                    disabled={bulkAnalysis.parsed.length === 0}
                    className="min-h-[44px] flex-1 px-4 py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 text-xs font-semibold transition-colors"
                  >
                    Replace Entire Roster
                  </button>
                </div>
              </div>
            )}

            {/* Single Student Add Form */}
            <form onSubmit={handleAddSingleStudent} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-4">
                <label htmlFor="new-roll" className="sr-only">
                  Roll Number
                </label>
                <input
                  id="new-roll"
                  type="text"
                  value={newRollNo}
                  onChange={(e) => {
                    setNewRollNo(e.target.value);
                    setStudentFormError('');
                  }}
                  placeholder="Roll No (e.g. 26CS68)"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="sm:col-span-5">
                <label htmlFor="new-student-name" className="sr-only">
                  Student Name
                </label>
                <input
                  id="new-student-name"
                  type="text"
                  value={newStudentName}
                  onChange={(e) => {
                    setNewStudentName(e.target.value);
                    setStudentFormError('');
                  }}
                  placeholder="Full Name"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="sm:col-span-3">
                <button
                  type="submit"
                  className="min-h-[44px] w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Student</span>
                </button>
              </div>
            </form>

            {studentFormError && (
              <div className="flex items-center gap-2 text-xs font-medium text-rose-600 dark:text-rose-400">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{studentFormError}</span>
              </div>
            )}
          </section>

          {/* Search Roster */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Find student by roll no or name (e.g. 45 or diksha)..."
              className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Student List */}
          {filteredStudents.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {students.length === 0
                ? 'No students in roster. Use the form above or Bulk Add to add students.'
                : 'No students match your search.'}
            </div>
          ) : (
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
              {filteredStudents.map((st) => {
                const isEditing = editingRollNo === st.rollNo;
                return (
                  <div key={st.rollNo} className="px-4 py-3">
                    {isEditing ? (
                      <div className="space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <input
                            type="text"
                            value={editRollInput}
                            onChange={(e) => {
                              setEditRollInput(e.target.value);
                              setEditError('');
                            }}
                            aria-label="Edit roll number"
                            className="sm:col-span-4 min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
                          />
                          <input
                            type="text"
                            value={editNameInput}
                            onChange={(e) => {
                              setEditNameInput(e.target.value);
                              setEditError('');
                            }}
                            aria-label="Edit student name"
                            className="sm:col-span-5 min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                          />
                          <div className="sm:col-span-3 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => saveEditStudent(st.rollNo)}
                              className="min-h-[42px] flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3"
                            >
                              <Check className="h-4 w-4" />
                              <span>Save</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRollNo(null)}
                              className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                              aria-label="Cancel edit"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                        {editError && (
                          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                            {editError}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0 flex items-center gap-2.5">
                          <span className="font-mono-tabular text-xs font-semibold text-blue-700 dark:text-blue-400 shrink-0">
                            {st.rollNo}
                          </span>
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {st.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditStudent(st)}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                            aria-label={`Edit ${st.name}`}
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteStudent(st)}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                            aria-label={`Delete ${st.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          )}
        </div>
      )}

      {/* SUBJECTS SECTION */}
      {activeTab === 'subjects' && (
        <div className="space-y-4">
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Manage Subjects
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add, rename, or assign faculty names to your semester subjects.
              </p>
            </div>

            <form onSubmit={handleAddSubjectSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-5">
                <label htmlFor="new-subj-name" className="sr-only">
                  Subject Name
                </label>
                <input
                  id="new-subj-name"
                  type="text"
                  value={newSubjectName}
                  onChange={(e) => {
                    setNewSubjectName(e.target.value);
                    setSubjectFormError('');
                  }}
                  placeholder="Subject Name (e.g. Computer Networks)"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="sm:col-span-4">
                <label htmlFor="new-subj-teacher" className="sr-only">
                  Teacher Name (optional)
                </label>
                <input
                  id="new-subj-teacher"
                  type="text"
                  value={newTeacherName}
                  onChange={(e) => setNewTeacherName(e.target.value)}
                  placeholder="Teacher Name (optional)"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="sm:col-span-3">
                <button
                  type="submit"
                  className="min-h-[44px] w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Subject</span>
                </button>
              </div>
            </form>

            {subjectFormError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {subjectFormError}
              </p>
            )}
          </section>

          {subjects.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No subjects yet. Add your first subject above.
            </div>
          ) : (
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
              {subjects.map((subj) => {
                const isEditing = editingSubjectId === subj.id;
                const lectureCount = sessions.filter((s) => s.subjectId === subj.id).length;

                return (
                  <div key={subj.id} className="px-4 py-3.5">
                    {isEditing ? (
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <input
                          type="text"
                          value={editSubjectName}
                          onChange={(e) => setEditSubjectName(e.target.value)}
                          aria-label="Edit subject name"
                          className="sm:col-span-5 min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          value={editSubjectTeacher}
                          onChange={(e) => setEditSubjectTeacher(e.target.value)}
                          placeholder="Teacher (optional)"
                          aria-label="Edit teacher name"
                          className="sm:col-span-4 min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                        />
                        <div className="sm:col-span-3 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => saveEditSubject(subj.id)}
                            className="min-h-[42px] flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3"
                          >
                            <Check className="h-4 w-4" />
                            <span>Save</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingSubjectId(null)}
                            className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                            aria-label="Cancel edit"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {subj.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {subj.teacher ? subj.teacher : 'No teacher assigned'}
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono-tabular">
                              {lectureCount} {lectureCount === 1 ? 'lecture' : 'lectures'} logged
                            </span>
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditSubject(subj)}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                            aria-label={`Edit ${subj.name}`}
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteSubject(subj)}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                            aria-label={`Delete ${subj.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          )}
        </div>
      )}

      {/* BACKUP & RESTORE SECTION */}
      {activeTab === 'data' && (
        <div className="space-y-4">
          {/* Supabase Cloud Database Card */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 h-9 w-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Cloud className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Supabase Cloud Database
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    {supabaseStatus?.tablesReady
                      ? `Synced · ${supabaseStatus.counts?.students ?? students.length} students · ${supabaseStatus.counts?.subjects ?? subjects.length} subjects · ${supabaseStatus.counts?.sessions ?? sessions.length} sessions`
                      : supabaseStatus?.configured
                      ? supabaseStatus.message || 'Connected to Supabase. Run the SQL schema below to create the required tables.'
                      : 'Add SUPABASE_URL and SUPABASE_KEY in AI Studio Secrets to enable automatic Supabase sync.'}
                  </p>
                </div>
              </div>

              <span
                className={`text-xs font-semibold ${
                  supabaseStatus?.tablesReady
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : supabaseStatus?.configured
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {supabaseStatus?.tablesReady
                  ? 'Connected'
                  : supabaseStatus?.configured
                  ? 'Schema Required'
                  : 'Local Cache Only'}
              </span>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={onRefreshFromSupabase}
                disabled={isSyncingDb}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isSyncingDb ? 'animate-spin' : ''}`} />
                <span>Check &amp; Pull from Supabase</span>
              </button>

              {supabaseStatus?.tablesReady && (
                <button
                  type="button"
                  onClick={onPushToSupabase}
                  disabled={isSyncingDb}
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Push Local Data to Supabase</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowSqlSchema((prev) => !prev)}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <span>{showSqlSchema ? 'Hide SQL Schema' : 'View SQL Schema'}</span>
              </button>
            </div>

            {showSqlSchema && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Run once in Supabase Dashboard &rarr; SQL Editor
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
                        onNotify('Copied SQL schema to clipboard.');
                      } catch {
                        onNotify('Could not copy automatically.');
                      }
                    }}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy SQL</span>
                  </button>
                </div>
                <pre className="overflow-x-auto text-[11px] leading-relaxed font-mono-tabular text-slate-800 dark:text-slate-200 max-h-56">
                  {SUPABASE_SCHEMA_SQL}
                </pre>
              </div>
            )}
          </section>

          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Backup &amp; Restore
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Local browser cache stays synced automatically. Export a JSON backup regularly so you can transfer devices or restore anytime.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleExportJSON}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
              >
                <Download className="h-4 w-4" />
                <span>Export Backup (.json)</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 text-sm font-semibold transition-colors"
              >
                <Upload className="h-4 w-4" />
                <span>Import Backup (.json)</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChosen}
                className="hidden"
              />
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Reset to Default Batch Data
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Restores the original {INITIAL_STUDENTS.length} CS&amp;IT students and {INITIAL_SUBJECTS.length} sample subjects, and clears logged sessions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowResetDialog(true)}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset App Data</span>
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Confirm Delete Student */}
      <ConfirmDialog
        open={Boolean(pendingDeleteStudent)}
        title="Delete Student"
        description={
          pendingDeleteStudent
            ? `Remove ${pendingDeleteStudent.rollNo} — ${pendingDeleteStudent.name} from the class roster?`
            : ''
        }
        confirmLabel="Delete Student"
        onCancel={() => setPendingDeleteStudent(null)}
        onConfirm={() => {
          if (pendingDeleteStudent) {
            onDeleteStudent(pendingDeleteStudent.rollNo);
            onNotify(`Removed ${pendingDeleteStudent.rollNo} — ${pendingDeleteStudent.name}.`);
            setPendingDeleteStudent(null);
          }
        }}
      />

      {/* Confirm Bulk Replace Roster */}
      <ConfirmDialog
        open={Boolean(pendingBulkReplace)}
        title="Replace Entire Student Roster"
        description={
          pendingBulkReplace
            ? `This will replace all ${students.length} current students with the ${pendingBulkReplace.length} pasted students. Existing attendance sessions will be kept.`
            : ''
        }
        confirmLabel="Replace Roster"
        onCancel={() => setPendingBulkReplace(null)}
        onConfirm={() => {
          if (pendingBulkReplace) {
            onBulkStudents(pendingBulkReplace, 'replace');
            setBulkText('');
            setShowBulkBox(false);
            onNotify(`Replaced roster with ${pendingBulkReplace.length} students.`);
            setPendingBulkReplace(null);
          }
        }}
      />

      {/* Confirm Delete Subject */}
      <ConfirmDialog
        open={Boolean(pendingDeleteSubject)}
        title="Delete Subject"
        description={
          pendingDeleteSubject
            ? `Delete "${pendingDeleteSubject.name}"? Any attendance lectures previously recorded under this subject will also be removed.`
            : ''
        }
        confirmLabel="Delete Subject"
        onCancel={() => setPendingDeleteSubject(null)}
        onConfirm={() => {
          if (pendingDeleteSubject) {
            onDeleteSubject(pendingDeleteSubject.id);
            onNotify(`Deleted subject "${pendingDeleteSubject.name}".`);
            setPendingDeleteSubject(null);
          }
        }}
      />

      {/* Confirm Restore Backup */}
      <ConfirmDialog
        open={Boolean(pendingRestore)}
        title="Restore Backup Data"
        description={
          pendingRestore
            ? `Restore ${pendingRestore.students.length} students, ${pendingRestore.subjects.length} subjects, and ${pendingRestore.sessions.length} attendance sessions? Current browser data will be replaced.`
            : ''
        }
        confirmLabel="Restore Backup"
        variant="primary"
        onCancel={() => setPendingRestore(null)}
        onConfirm={() => {
          if (pendingRestore) {
            onRestoreBackup(pendingRestore);
            onNotify('Backup restored successfully.');
            setPendingRestore(null);
          }
        }}
      />

      {/* Confirm Reset to Defaults */}
      <ConfirmDialog
        open={showResetDialog}
        title="Reset All Data"
        description="This will erase all saved attendance sessions and restore the original 67 students and 4 sample subjects. Export a JSON backup first if you need a copy."
        confirmLabel="Reset Everything"
        onCancel={() => setShowResetDialog(false)}
        onConfirm={() => {
          onResetDefaults();
          setShowResetDialog(false);
          onNotify('App reset to default CS&IT 2026 batch data.');
        }}
      />
    </div>
  );
};
