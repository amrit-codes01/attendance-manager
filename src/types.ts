/**
 * Core domain types for Attendance Manager (B.Tech CS&IT 2026)
 */

export interface Student {
  rollNo: string; // Unique identifier (e.g., "26CS01")
  name: string;
}

export interface Subject {
  id: string;
  name: string;
  teacher?: string;
}

export type AttendanceStatus = 'present' | 'absent';

export interface AttendanceSession {
  id: string; // `${date}__${subjectId}`
  date: string; // YYYY-MM-DD local date string
  subjectId: string;
  records: Record<string, AttendanceStatus>; // keyed by student.rollNo
  updatedAt: string; // ISO timestamp
}

export interface Holiday {
  date: string; // YYYY-MM-DD local date string (primary key)
  reason: string;
  createdAt: string;
}

export type NavTab = 'home' | 'take' | 'records' | 'reports' | 'settings';

export type ThemeMode = 'light' | 'dark';

export interface BackupPayload {
  version: number;
  exportedAt: string;
  batch: string;
  students: Student[];
  subjects: Subject[];
  sessions: AttendanceSession[];
  holidays?: Holiday[];
}

export interface StudentAttendanceSummary {
  student: Student;
  totalClasses: number;
  attended: number;
  absent: number;
  percentage: number | null; // null if 0 classes held in filtered range
}
