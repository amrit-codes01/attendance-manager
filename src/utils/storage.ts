import { INITIAL_STUDENTS, INITIAL_SUBJECTS } from '../data/initialData';
import type { AttendanceSession, BackupPayload, Student, Subject, ThemeMode } from '../types';

const KEYS = {
  STUDENTS: 'cr_attendance_v1_students',
  SUBJECTS: 'cr_attendance_v1_subjects',
  SESSIONS: 'cr_attendance_v1_sessions',
  THEME: 'cr_attendance_v1_theme',
} as const;

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadStudents(): Student[] {
  const raw = localStorage.getItem(KEYS.STUDENTS);
  if (raw === null) {
    saveStudents(INITIAL_STUDENTS);
    return INITIAL_STUDENTS;
  }
  const parsed = safeParse<unknown>(raw, INITIAL_STUDENTS);
  if (!Array.isArray(parsed)) return INITIAL_STUDENTS;
  return parsed.filter(
    (item): item is Student =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as Student).rollNo === 'string' &&
      typeof (item as Student).name === 'string'
  );
}

export function saveStudents(students: Student[]): void {
  localStorage.setItem(KEYS.STUDENTS, JSON.stringify(students));
}

export function loadSubjects(): Subject[] {
  const raw = localStorage.getItem(KEYS.SUBJECTS);
  if (raw === null) {
    saveSubjects(INITIAL_SUBJECTS);
    return INITIAL_SUBJECTS;
  }
  const parsed = safeParse<unknown>(raw, INITIAL_SUBJECTS);
  if (!Array.isArray(parsed)) return INITIAL_SUBJECTS;
  return parsed.filter(
    (item): item is Subject =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as Subject).id === 'string' &&
      typeof (item as Subject).name === 'string'
  );
}

export function saveSubjects(subjects: Subject[]): void {
  localStorage.setItem(KEYS.SUBJECTS, JSON.stringify(subjects));
}

export function loadSessions(): AttendanceSession[] {
  const raw = localStorage.getItem(KEYS.SESSIONS);
  if (!raw) return [];
  const parsed = safeParse<unknown>(raw, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (item): item is AttendanceSession =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as AttendanceSession).id === 'string' &&
      typeof (item as AttendanceSession).date === 'string' &&
      typeof (item as AttendanceSession).subjectId === 'string' &&
      typeof (item as AttendanceSession).records === 'object' &&
      (item as AttendanceSession).records !== null
  );
}

export function saveSessions(sessions: AttendanceSession[]): void {
  localStorage.setItem(KEYS.SESSIONS, JSON.stringify(sessions));
}

export function loadTheme(): ThemeMode {
  const saved = localStorage.getItem(KEYS.THEME);
  if (saved === 'dark' || saved === 'light') return saved;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export function saveTheme(theme: ThemeMode): void {
  localStorage.setItem(KEYS.THEME, theme);
}

export function createBackupPayload(
  students: Student[],
  subjects: Subject[],
  sessions: AttendanceSession[]
): BackupPayload {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    batch: 'B.Tech CS&IT 2026',
    students,
    subjects,
    sessions,
  };
}

export function parseBackupPayload(jsonText: string): BackupPayload {
  const data = JSON.parse(jsonText) as Partial<BackupPayload>;
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid JSON structure.');
  }
  if (!Array.isArray(data.students) || !Array.isArray(data.subjects) || !Array.isArray(data.sessions)) {
    throw new Error('Backup file is missing students, subjects, or attendance sessions.');
  }

  const validStudents: Student[] = data.students
    .filter(
      (s): s is Student =>
        typeof s === 'object' &&
        s !== null &&
        typeof s.rollNo === 'string' &&
        s.rollNo.trim().length > 0 &&
        typeof s.name === 'string' &&
        s.name.trim().length > 0
    )
    .map((s) => ({ rollNo: s.rollNo.trim(), name: s.name.trim() }));

  const validSubjects: Subject[] = data.subjects
    .filter(
      (sub): sub is Subject =>
        typeof sub === 'object' &&
        sub !== null &&
        typeof sub.id === 'string' &&
        sub.id.trim().length > 0 &&
        typeof sub.name === 'string' &&
        sub.name.trim().length > 0
    )
    .map((sub) => ({
      id: sub.id.trim(),
      name: sub.name.trim(),
      teacher: typeof sub.teacher === 'string' ? sub.teacher.trim() : '',
    }));

  const validSessions: AttendanceSession[] = data.sessions.filter(
    (sess): sess is AttendanceSession =>
      typeof sess === 'object' &&
      sess !== null &&
      typeof sess.id === 'string' &&
      typeof sess.date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(sess.date) &&
      typeof sess.subjectId === 'string' &&
      typeof sess.records === 'object' &&
      sess.records !== null
  );

  return {
    version: typeof data.version === 'number' ? data.version : 1,
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
    batch: typeof data.batch === 'string' ? data.batch : 'B.Tech CS&IT 2026',
    students: validStudents,
    subjects: validSubjects,
    sessions: validSessions,
  };
}
