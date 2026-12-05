-- Attendance Manager (B.Tech CS&IT 2026) — Supabase PostgreSQL Schema
-- Run this SQL once in your Supabase Dashboard -> SQL Editor

create table if not exists public.students (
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

-- Row Level Security (RLS) policies for the app's class workspace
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
  with check (true);
