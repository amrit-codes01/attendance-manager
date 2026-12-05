import type {
  AttendanceSession,
  AttendanceStatus,
  Student,
  StudentAttendanceSummary,
  Subject,
} from '../types';

/**
 * Returns local calendar date as YYYY-MM-DD (avoids UTC midnight shift).
 */
export function getTodayISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatReadableDate(dateStr: string, includeWeekday = true): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', {
    weekday: includeWeekday ? 'short' : undefined,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Natural alphanumeric comparison so 26CS02 comes before 26CS10 and 26CS100.
 */
export function compareRollNo(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

export function matchesStudentQuery(student: Student, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    student.rollNo.toLowerCase().includes(q) ||
    student.name.toLowerCase().includes(q)
  );
}

export function buildSessionId(date: string, subjectId: string): string {
  return `${date}__${subjectId}`;
}

export function getAttendanceTone(percentage: number | null): {
  label: 'good' | 'warn' | 'danger' | 'none';
  barClass: string;
  textClass: string;
  bgTintClass: string;
} {
  if (percentage === null) {
    return {
      label: 'none',
      barClass: 'bg-slate-300 dark:bg-slate-700',
      textClass: 'text-slate-500 dark:text-slate-400',
      bgTintClass: 'bg-slate-100 dark:bg-slate-800',
    };
  }
  if (percentage >= 75) {
    return {
      label: 'good',
      barClass: 'bg-emerald-600 dark:bg-emerald-500',
      textClass: 'text-emerald-700 dark:text-emerald-400',
      bgTintClass: 'bg-emerald-50 dark:bg-emerald-950/50',
    };
  }
  if (percentage >= 60) {
    return {
      label: 'warn',
      barClass: 'bg-amber-500 dark:bg-amber-400',
      textClass: 'text-amber-700 dark:text-amber-400',
      bgTintClass: 'bg-amber-50 dark:bg-amber-950/50',
    };
  }
  return {
    label: 'danger',
    barClass: 'bg-rose-600 dark:bg-rose-500',
    textClass: 'text-rose-700 dark:text-rose-400',
    bgTintClass: 'bg-rose-50 dark:bg-rose-950/50',
  };
}

export function formatPercent(value: number | null): string {
  if (value === null) return '—';
  return Number.isInteger(value) ? `${value}%` : `${value.toFixed(1)}%`;
}

export function computeSessionStats(
  session: AttendanceSession,
  students: Student[]
): {
  totalStudents: number;
  present: number;
  absent: number;
  unmarked: number;
  percentage: number | null;
} {
  let present = 0;
  let absent = 0;
  const knownRolls = new Set(students.map((s) => s.rollNo));

  for (const roll of knownRolls) {
    const status = session.records[roll];
    if (status === 'present') present++;
    else if (status === 'absent') absent++;
  }

  const marked = present + absent;
  const unmarked = Math.max(0, students.length - marked);
  const percentage = marked > 0 ? Math.round((present / marked) * 1000) / 10 : null;

  return {
    totalStudents: students.length,
    present,
    absent,
    unmarked,
    percentage,
  };
}

export function computeStudentSummaries(
  students: Student[],
  sessions: AttendanceSession[],
  options?: {
    subjectId?: string;
    startDate?: string;
    endDate?: string;
  }
): StudentAttendanceSummary[] {
  const subjectFilter = options?.subjectId && options.subjectId !== 'all' ? options.subjectId : null;
  const startDate = options?.startDate || '';
  const endDate = options?.endDate || '';

  const filteredSessions = sessions.filter((sess) => {
    if (subjectFilter && sess.subjectId !== subjectFilter) return false;
    if (startDate && sess.date < startDate) return false;
    if (endDate && sess.date > endDate) return false;
    return true;
  });

  return students.map((student) => {
    let attended = 0;
    let absent = 0;

    for (const sess of filteredSessions) {
      const status = sess.records[student.rollNo];
      if (status === 'present') attended++;
      else if (status === 'absent') absent++;
    }

    const totalClasses = attended + absent;
    const percentage = totalClasses > 0 ? Math.round((attended / totalClasses) * 1000) / 10 : null;

    return {
      student,
      totalClasses,
      attended,
      absent,
      percentage,
    };
  });
}

export function getStudentSubjectBreakdown(
  rollNo: string,
  subjects: Subject[],
  sessions: AttendanceSession[],
  options?: { startDate?: string; endDate?: string }
): Array<{
  subject: Subject;
  attended: number;
  absent: number;
  totalClasses: number;
  percentage: number | null;
}> {
  const startDate = options?.startDate || '';
  const endDate = options?.endDate || '';

  const filtered = sessions.filter((sess) => {
    if (startDate && sess.date < startDate) return false;
    if (endDate && sess.date > endDate) return false;
    return true;
  });

  return subjects.map((subject) => {
    let attended = 0;
    let absent = 0;
    for (const sess of filtered) {
      if (sess.subjectId !== subject.id) continue;
      const status = sess.records[rollNo];
      if (status === 'present') attended++;
      else if (status === 'absent') absent++;
    }
    const totalClasses = attended + absent;
    const percentage = totalClasses > 0 ? Math.round((attended / totalClasses) * 1000) / 10 : null;
    return {
      subject,
      attended,
      absent,
      totalClasses,
      percentage,
    };
  });
}

export function getStudentHistory(
  rollNo: string,
  sessions: AttendanceSession[],
  subjects: Subject[],
  options?: { subjectId?: string; startDate?: string; endDate?: string }
): Array<{
  sessionId: string;
  date: string;
  subjectId: string;
  subjectName: string;
  teacher: string;
  status: AttendanceStatus;
}> {
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const subjectFilter = options?.subjectId && options.subjectId !== 'all' ? options.subjectId : null;
  const startDate = options?.startDate || '';
  const endDate = options?.endDate || '';

  const history: Array<{
    sessionId: string;
    date: string;
    subjectId: string;
    subjectName: string;
    teacher: string;
    status: AttendanceStatus;
  }> = [];

  for (const sess of sessions) {
    if (subjectFilter && sess.subjectId !== subjectFilter) continue;
    if (startDate && sess.date < startDate) continue;
    if (endDate && sess.date > endDate) continue;
    const status = sess.records[rollNo];
    if (status === 'present' || status === 'absent') {
      const subj = subjectMap.get(sess.subjectId);
      history.push({
        sessionId: sess.id,
        date: sess.date,
        subjectId: sess.subjectId,
        subjectName: subj?.name || 'Deleted Subject',
        teacher: subj?.teacher || '',
        status,
      });
    }
  }

  return history.sort((a, b) => b.date.localeCompare(a.date));
}

export function buildWhatsAppAbsenteesMessage(
  date: string,
  daySessions: AttendanceSession[],
  students: Student[],
  subjects: Subject[],
  specificSubjectId?: string
): string {
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const targetSessions = specificSubjectId
    ? daySessions.filter((s) => s.subjectId === specificSubjectId)
    : daySessions;

  const sortedStudents = [...students].sort((a, b) => compareRollNo(a.rollNo, b.rollNo));
  const lines: string[] = [
    `*B.Tech CS&IT 2026 — Absentees List*`,
    `Date: ${formatReadableDate(date)} (${date})`,
    '',
  ];

  if (targetSessions.length === 0) {
    lines.push('No attendance records found for this date.');
    return lines.join('\n');
  }

  for (const sess of targetSessions) {
    const subj = subjectMap.get(sess.subjectId);
    const subjTitle = subj ? subj.name : 'Unknown Subject';
    const absentees = sortedStudents.filter((st) => sess.records[st.rollNo] === 'absent');
    const presentCount = sortedStudents.filter((st) => sess.records[st.rollNo] === 'present').length;

    lines.push(`*Subject:* ${subjTitle}${subj?.teacher ? ` (${subj.teacher})` : ''}`);
    lines.push(`Present: ${presentCount} | Absent: ${absentees.length}`);

    if (absentees.length === 0) {
      lines.push('No absentees (100% present).');
    } else {
      absentees.forEach((st, idx) => {
        lines.push(`${idx + 1}. ${st.rollNo} - ${st.name}`);
      });
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}
