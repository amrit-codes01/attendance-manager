import type { AttendanceSession, Holiday, Student, Subject } from '../types';

export interface SupabaseStatus {
  configured: boolean;
  connected: boolean;
  tablesReady: boolean;
  urlConfigured?: boolean;
  keyConfigured?: boolean;
  reason?: string;
  message?: string;
  counts?: {
    students: number;
    subjects: number;
    sessions: number;
  };
}

export const SUPABASE_SCHEMA_SQL = `create table if not exists public.students (
  roll_no text primary key,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.subjects (
  id text primary key,
  name text not null,
  teacher text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.attendance_sessions (
  id text primary key,
  date date not null,
  subject_id text not null references public.subjects(id) on delete cascade,
  records jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.holidays (
  date date primary key,
  reason text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_attendance_sessions_date
  on public.attendance_sessions(date);

create index if not exists idx_attendance_sessions_subject_id
  on public.attendance_sessions(subject_id);

alter table public.students enable row level security;
alter table public.subjects enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.holidays enable row level security;

drop policy if exists "Allow app access to students" on public.students;
create policy "Allow app access to students"
  on public.students for all
  using (true)
  with check (true);

drop policy if exists "Allow app access to subjects" on public.subjects;
create policy "Allow app access to subjects"
  on public.subjects for all
  using (true)
  with check (true);

drop policy if exists "Allow app access to attendance_sessions" on public.attendance_sessions;
create policy "Allow app access to attendance_sessions"
  on public.attendance_sessions for all
  using (true)
  with check (true);

drop policy if exists "Allow app access to holidays" on public.holidays;
create policy "Allow app access to holidays"
  on public.holidays for all
  using (true)
  with check (true);`;

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export function fetchSupabaseStatus(): Promise<SupabaseStatus> {
  return requestJson<SupabaseStatus>('/api/supabase/status');
}

export function fetchSupabaseBootstrap(): Promise<{
  students: Student[];
  subjects: Subject[];
  sessions: AttendanceSession[];
  holidays: Holiday[];
}> {
  return requestJson('/api/supabase/bootstrap');
}

export function syncAllToSupabase(payload: {
  students: Student[];
  subjects: Subject[];
  sessions: AttendanceSession[];
  holidays?: Holiday[];
  replace?: boolean;
}): Promise<{ ok: boolean }> {
  return requestJson('/api/supabase/sync-all', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function upsertStudentsRemote(students: Student[]): Promise<{ ok: boolean }> {
  return requestJson('/api/supabase/students', {
    method: 'POST',
    body: JSON.stringify({ students }),
  });
}

export function replaceStudentsRemote(students: Student[]): Promise<{ ok: boolean }> {
  return requestJson('/api/supabase/students/replace', {
    method: 'POST',
    body: JSON.stringify({ students }),
  });
}

export function updateStudentRemote(oldRollNo: string, updated: Student): Promise<{ ok: boolean }> {
  return requestJson(`/api/supabase/students/${encodeURIComponent(oldRollNo)}`, {
    method: 'PATCH',
    body: JSON.stringify(updated),
  });
}

export function deleteStudentRemote(rollNo: string): Promise<{ ok: boolean }> {
  return requestJson(`/api/supabase/students/${encodeURIComponent(rollNo)}`, {
    method: 'DELETE',
  });
}

export function upsertSubjectRemote(subject: Subject): Promise<{ ok: boolean }> {
  return requestJson('/api/supabase/subjects', {
    method: 'POST',
    body: JSON.stringify(subject),
  });
}

export function deleteSubjectRemote(subjectId: string): Promise<{ ok: boolean }> {
  return requestJson(`/api/supabase/subjects/${encodeURIComponent(subjectId)}`, {
    method: 'DELETE',
  });
}

export function upsertSessionRemote(session: AttendanceSession): Promise<{ ok: boolean }> {
  return requestJson('/api/supabase/sessions', {
    method: 'POST',
    body: JSON.stringify(session),
  });
}

export function deleteSessionRemote(sessionId: string): Promise<{ ok: boolean }> {
  return requestJson(`/api/supabase/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
}

export function upsertHolidayRemote(holiday: Holiday): Promise<{ ok: boolean }> {
  return requestJson('/api/supabase/holidays', {
    method: 'POST',
    body: JSON.stringify(holiday),
  });
}

export function deleteHolidayRemote(date: string): Promise<{ ok: boolean }> {
  return requestJson(`/api/supabase/holidays/${encodeURIComponent(date)}`, {
    method: 'DELETE',
  });
}
