import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AttendanceSession, AttendanceStatus, Holiday, Student, Subject } from './src/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

interface StudentRow {
  roll_no: string;
  name: string;
}

interface SubjectRow {
  id: string;
  name: string;
  teacher: string;
}

interface SessionRow {
  id: string;
  date: string;
  subject_id: string;
  records: Record<string, AttendanceStatus>;
  updated_at: string;
}

interface HolidayRow {
  date: string;
  reason: string;
  created_at: string;
}

function getSupabaseClient(): { client: SupabaseClient | null; urlConfigured: boolean; keyConfigured: boolean } {
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_KEY || '').trim();
  const urlConfigured = /^https:\/\/[a-zA-Z0-9.-]+$/.test(url);
  const keyConfigured = key.length > 0;

  if (!urlConfigured || !keyConfigured) {
    return { client: null, urlConfigured, keyConfigured };
  }

  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return { client, urlConfigured, keyConfigured };
}

function isValidStudent(input: unknown): input is Student {
  if (typeof input !== 'object' || input === null) return false;
  const s = input as Partial<Student>;
  return (
    typeof s.rollNo === 'string' &&
    s.rollNo.trim().length > 0 &&
    s.rollNo.trim().length <= 40 &&
    typeof s.name === 'string' &&
    s.name.trim().length > 0 &&
    s.name.trim().length <= 120
  );
}

function isValidSubject(input: unknown): input is Subject {
  if (typeof input !== 'object' || input === null) return false;
  const sub = input as Partial<Subject>;
  return (
    typeof sub.id === 'string' &&
    sub.id.trim().length > 0 &&
    sub.id.trim().length <= 64 &&
    typeof sub.name === 'string' &&
    sub.name.trim().length > 0 &&
    sub.name.trim().length <= 120 &&
    (sub.teacher === undefined || (typeof sub.teacher === 'string' && sub.teacher.length <= 120))
  );
}

function sanitizeRecords(raw: unknown): Record<string, AttendanceStatus> | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const clean: Record<string, AttendanceStatus> = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = k.trim();
    if (!key || key.length > 40) continue;
    if (v === 'present' || v === 'absent') {
      clean[key] = v;
    }
  }
  return clean;
}

function isValidSession(input: unknown): input is AttendanceSession {
  if (typeof input !== 'object' || input === null) return false;
  const sess = input as Partial<AttendanceSession>;
  if (
    typeof sess.id !== 'string' ||
    sess.id.trim().length === 0 ||
    sess.id.trim().length > 100 ||
    typeof sess.date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(sess.date) ||
    typeof sess.subjectId !== 'string' ||
    sess.subjectId.trim().length === 0 ||
    sess.subjectId.trim().length > 64
  ) {
    return false;
  }
  return sanitizeRecords(sess.records) !== null;
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    Boolean(error.message && /relation .* does not exist|could not find the table/i.test(error.message))
  );
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // --- Supabase Health & Status ---
  app.get('/api/supabase/status', async (_req: Request, res: Response) => {
    const { client, urlConfigured, keyConfigured } = getSupabaseClient();
    if (!client) {
      return res.json({
        configured: false,
        connected: false,
        tablesReady: false,
        urlConfigured,
        keyConfigured,
        reason: 'missing_credentials',
      });
    }

    try {
      const [stRes, subRes, sessRes] = await Promise.all([
        client.from('students').select('roll_no', { count: 'exact', head: true }),
        client.from('subjects').select('id', { count: 'exact', head: true }),
        client.from('attendance_sessions').select('id', { count: 'exact', head: true }),
      ]);

      const firstError = stRes.error || subRes.error || sessRes.error;
      if (firstError) {
        const missingTables = isMissingTableError(firstError);
        return res.json({
          configured: true,
          connected: missingTables,
          tablesReady: false,
          urlConfigured,
          keyConfigured,
          reason: missingTables ? 'tables_missing' : 'connection_error',
          message: missingTables
            ? 'Connected to Supabase, but tables are not created yet.'
            : firstError.message,
        });
      }

      return res.json({
        configured: true,
        connected: true,
        tablesReady: true,
        urlConfigured,
        keyConfigured,
        counts: {
          students: stRes.count ?? 0,
          subjects: subRes.count ?? 0,
          sessions: sessRes.count ?? 0,
        },
      });
    } catch (err) {
      return res.status(500).json({
        configured: true,
        connected: false,
        tablesReady: false,
        reason: 'server_error',
        message: err instanceof Error ? err.message : 'Unable to reach Supabase.',
      });
    }
  });

  // --- Fetch All Data from Supabase ---
  app.get('/api/supabase/bootstrap', async (_req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) {
      return res.status(503).json({ error: 'Supabase credentials are not configured.' });
    }

    try {
      const [stRes, subRes, sessRes, holRes] = await Promise.all([
        client.from('students').select('roll_no, name'),
        client.from('subjects').select('id, name, teacher'),
        client.from('attendance_sessions').select('id, date, subject_id, records, updated_at'),
        client.from('holidays').select('date, reason, created_at'),
      ]);

      const err = stRes.error || subRes.error || sessRes.error;
      if (err) {
        return res.status(isMissingTableError(err) ? 409 : 502).json({
          error: err.message,
          missingTables: isMissingTableError(err),
        });
      }

      const students: Student[] = ((stRes.data || []) as StudentRow[]).map((r) => ({
        rollNo: r.roll_no,
        name: r.name,
      }));
      const subjects: Subject[] = ((subRes.data || []) as SubjectRow[]).map((r) => ({
        id: r.id,
        name: r.name,
        teacher: r.teacher || '',
      }));
      const sessions: AttendanceSession[] = ((sessRes.data || []) as SessionRow[]).map((r) => ({
        id: r.id,
        date: r.date,
        subjectId: r.subject_id,
        records: r.records || {},
        updatedAt: r.updated_at || new Date().toISOString(),
      }));
      const holidays: Holiday[] =
        holRes.error && isMissingTableError(holRes.error)
          ? []
          : ((holRes.data || []) as HolidayRow[]).map((r) => ({
              date: r.date,
              reason: r.reason || '',
              createdAt: r.created_at || new Date().toISOString(),
            }));

      return res.json({ students, subjects, sessions, holidays });
    } catch {
      return res.status(500).json({ error: 'Failed to load data from Supabase.' });
    }
  });

  // --- Sync Full State (Initial seed or Restore backup) ---
  app.post('/api/supabase/sync-all', async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) {
      return res.status(503).json({ error: 'Supabase credentials are not configured.' });
    }

    const body = req.body as {
      students?: unknown;
      subjects?: unknown;
      sessions?: unknown;
      holidays?: unknown;
      replace?: boolean;
    };

    if (!Array.isArray(body?.students) || !Array.isArray(body?.subjects) || !Array.isArray(body?.sessions)) {
      return res.status(400).json({ error: 'Invalid sync payload: expected students, subjects, and sessions arrays.' });
    }

    const validStudents = body.students.filter(isValidStudent).map((s) => ({
      roll_no: s.rollNo.trim(),
      name: s.name.trim(),
    }));
    const validSubjects = body.subjects.filter(isValidSubject).map((s) => ({
      id: s.id.trim(),
      name: s.name.trim(),
      teacher: (s.teacher || '').trim(),
    }));
    const validSessions = body.sessions.filter(isValidSession).map((sess) => ({
      id: sess.id.trim(),
      date: sess.date,
      subject_id: sess.subjectId.trim(),
      records: sanitizeRecords(sess.records) || {},
      updated_at: sess.updatedAt || new Date().toISOString(),
    }));
    const validHolidays = Array.isArray(body.holidays)
      ? body.holidays
          .filter(
            (h): h is Holiday =>
              typeof h === 'object' &&
              h !== null &&
              typeof h.date === 'string' &&
              /^\d{4}-\d{2}-\d{2}$/.test(h.date)
          )
          .map((h) => ({
            date: h.date,
            reason: (h.reason || '').trim().slice(0, 120),
            created_at: h.createdAt || new Date().toISOString(),
          }))
      : [];

    try {
      if (body.replace) {
        await client.from('attendance_sessions').delete().neq('id', '');
        await client.from('students').delete().neq('roll_no', '');
        await client.from('subjects').delete().neq('id', '');
        await client.from('holidays').delete().neq('date', '1900-01-01');
      }

      if (validStudents.length > 0) {
        const { error } = await client.from('students').upsert(validStudents, { onConflict: 'roll_no' });
        if (error) return res.status(502).json({ error: error.message });
      }

      if (validSubjects.length > 0) {
        const { error } = await client.from('subjects').upsert(validSubjects, { onConflict: 'id' });
        if (error) return res.status(502).json({ error: error.message });
      }

      if (validSessions.length > 0) {
        const { error } = await client.from('attendance_sessions').upsert(validSessions, { onConflict: 'id' });
        if (error) return res.status(502).json({ error: error.message });
      }

      if (validHolidays.length > 0) {
        const { error } = await client.from('holidays').upsert(validHolidays, { onConflict: 'date' });
        if (error && !isMissingTableError(error)) return res.status(502).json({ error: error.message });
      }

      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ error: 'Failed to sync dataset to Supabase.' });
    }
  });

  // --- Students Endpoints ---
  app.post('/api/supabase/students', async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) return res.status(503).json({ error: 'Supabase not configured.' });

    const items = Array.isArray(req.body?.students) ? req.body.students : [req.body];
    if (!items.every(isValidStudent)) {
      return res.status(400).json({ error: 'Invalid student data.' });
    }

    const rows = items.map((s: Student) => ({ roll_no: s.rollNo.trim(), name: s.name.trim() }));
    const { error } = await client.from('students').upsert(rows, { onConflict: 'roll_no' });
    if (error) return res.status(502).json({ error: error.message });
    return res.json({ ok: true });
  });

  app.post('/api/supabase/students/replace', async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) return res.status(503).json({ error: 'Supabase not configured.' });

    const items = req.body?.students;
    if (!Array.isArray(items) || !items.every(isValidStudent)) {
      return res.status(400).json({ error: 'Invalid student list.' });
    }

    const rows = items.map((s: Student) => ({ roll_no: s.rollNo.trim(), name: s.name.trim() }));
    const { error: delErr } = await client.from('students').delete().neq('roll_no', '');
    if (delErr) return res.status(502).json({ error: delErr.message });

    if (rows.length > 0) {
      const { error: insErr } = await client.from('students').upsert(rows, { onConflict: 'roll_no' });
      if (insErr) return res.status(502).json({ error: insErr.message });
    }
    return res.json({ ok: true });
  });

  app.patch('/api/supabase/students/:rollNo', async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) return res.status(503).json({ error: 'Supabase not configured.' });

    const oldRollNo = String(req.params.rollNo || '').trim();
    if (!oldRollNo || !isValidStudent(req.body)) {
      return res.status(400).json({ error: 'Invalid student update payload.' });
    }

    const updatedRoll = req.body.rollNo.trim();
    const updatedName = req.body.name.trim();

    if (oldRollNo === updatedRoll) {
      const { error } = await client
        .from('students')
        .update({ name: updatedName })
        .eq('roll_no', oldRollNo);
      if (error) return res.status(502).json({ error: error.message });
      return res.json({ ok: true });
    }

    const { error: updateErr } = await client
      .from('students')
      .update({ roll_no: updatedRoll, name: updatedName })
      .eq('roll_no', oldRollNo);
    if (updateErr) return res.status(502).json({ error: updateErr.message });

    // Migrate attendance_sessions keys if roll_no changed
    const { data: sessionsData } = await client
      .from('attendance_sessions')
      .select('id, records');
    if (Array.isArray(sessionsData)) {
      for (const row of sessionsData as Array<{ id: string; records: Record<string, AttendanceStatus> }>) {
        if (row.records && oldRollNo in row.records) {
          const nextRecords = { ...row.records };
          nextRecords[updatedRoll] = nextRecords[oldRollNo];
          delete nextRecords[oldRollNo];
          await client
            .from('attendance_sessions')
            .update({ records: nextRecords })
            .eq('id', row.id);
        }
      }
    }

    return res.json({ ok: true });
  });

  app.delete('/api/supabase/students/:rollNo', async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) return res.status(503).json({ error: 'Supabase not configured.' });

    const rollNo = String(req.params.rollNo || '').trim();
    if (!rollNo) return res.status(400).json({ error: 'Roll number is required.' });

    const { error } = await client.from('students').delete().eq('roll_no', rollNo);
    if (error) return res.status(502).json({ error: error.message });
    return res.json({ ok: true });
  });

  // --- Subjects Endpoints ---
  app.post('/api/supabase/subjects', async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) return res.status(503).json({ error: 'Supabase not configured.' });

    if (!isValidSubject(req.body)) {
      return res.status(400).json({ error: 'Invalid subject payload.' });
    }

    const row: SubjectRow = {
      id: req.body.id.trim(),
      name: req.body.name.trim(),
      teacher: (req.body.teacher || '').trim(),
    };
    const { error } = await client.from('subjects').upsert(row, { onConflict: 'id' });
    if (error) return res.status(502).json({ error: error.message });
    return res.json({ ok: true });
  });

  app.delete('/api/supabase/subjects/:id', async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) return res.status(503).json({ error: 'Supabase not configured.' });

    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ error: 'Subject ID is required.' });

    await client.from('attendance_sessions').delete().eq('subject_id', id);
    const { error } = await client.from('subjects').delete().eq('id', id);
    if (error) return res.status(502).json({ error: error.message });
    return res.json({ ok: true });
  });

  // --- Attendance Sessions Endpoints ---
  app.post('/api/supabase/sessions', async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) return res.status(503).json({ error: 'Supabase not configured.' });

    if (!isValidSession(req.body)) {
      return res.status(400).json({ error: 'Invalid attendance session payload.' });
    }

    const row: SessionRow = {
      id: req.body.id.trim(),
      date: req.body.date,
      subject_id: req.body.subjectId.trim(),
      records: sanitizeRecords(req.body.records) || {},
      updated_at: req.body.updatedAt || new Date().toISOString(),
    };
    const { error } = await client.from('attendance_sessions').upsert(row, { onConflict: 'id' });
    if (error) return res.status(502).json({ error: error.message });
    return res.json({ ok: true });
  });

  app.delete('/api/supabase/sessions/:id', async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) return res.status(503).json({ error: 'Supabase not configured.' });

    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ error: 'Session ID is required.' });

    const { error } = await client.from('attendance_sessions').delete().eq('id', id);
    if (error) return res.status(502).json({ error: error.message });
    return res.json({ ok: true });
  });

  // --- Holidays Endpoints ---
  app.post('/api/supabase/holidays', async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) return res.status(503).json({ error: 'Supabase not configured.' });

    const body = req.body as Partial<Holiday>;
    if (!body || typeof body.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) {
      return res.status(400).json({ error: 'Invalid holiday date.' });
    }

    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 120) : '';
    const createdAt = typeof body.createdAt === 'string' ? body.createdAt : new Date().toISOString();

    // Remove any attendance sessions on that date so percentages remain accurate
    await client.from('attendance_sessions').delete().eq('date', body.date);

    const { error } = await client
      .from('holidays')
      .upsert({ date: body.date, reason, created_at: createdAt }, { onConflict: 'date' });
    if (error && !isMissingTableError(error)) {
      return res.status(502).json({ error: error.message });
    }
    return res.json({ ok: true });
  });

  app.delete('/api/supabase/holidays/:date', async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) return res.status(503).json({ error: 'Supabase not configured.' });

    const date = String(req.params.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: 'Invalid holiday date.' });
    }

    const { error } = await client.from('holidays').delete().eq('date', date);
    if (error && !isMissingTableError(error)) {
      return res.status(502).json({ error: error.message });
    }
    return res.json({ ok: true });
  });

  // --- Vite Dev Middleware or Static Production Build ---
  const distPath = path.resolve(__dirname, 'dist');
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
