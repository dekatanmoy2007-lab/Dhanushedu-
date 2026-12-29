import { and, asc, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { attendance, students } from '../db/schema.ts';
import { getTodayIST } from '../lib/security.ts';
import { getCenterCatalog, getStudentScheduleMap } from './catalog.ts';
import type {
  AbsentStudentEntry,
  AttendanceDashboardClassSummary,
  AttendanceDashboardSummary,
  AttendanceEditAction,
  AttendanceEditHistoryRecord,
  AttendanceStatus,
  YearlyAttendanceRow,
} from '../shared/types.ts';

let historyTableInitialized = false;
let historyTableInitPromise: Promise<void> | null = null;

/**
 * Idempotently ensures the attendance_edit_history table exists in PostgreSQL
 * so teachers get full edit/delete audit logs without requiring manual migrations.
 */
export async function ensureAttendanceHistoryTable(): Promise<void> {
  if (historyTableInitialized) return;
  if (!historyTableInitPromise) {
    historyTableInitPromise = (async () => {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS attendance_edit_history (
          id serial PRIMARY KEY,
          attendance_id integer,
          student_id integer NOT NULL REFERENCES students(id) ON DELETE CASCADE,
          student_code text NOT NULL,
          student_name text NOT NULL,
          class_level text NOT NULL,
          subject text NOT NULL,
          date text NOT NULL,
          action text NOT NULL,
          previous_status text,
          new_status text,
          previous_note text,
          new_note text,
          reason text,
          edited_by_name text NOT NULL,
          edited_at timestamp DEFAULT now() NOT NULL
        );
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS attendance_edit_history_student_date_idx
        ON attendance_edit_history (student_id, date);
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS attendance_edit_history_class_date_idx
        ON attendance_edit_history (class_level, date);
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS attendance_edit_history_edited_at_idx
        ON attendance_edit_history (edited_at DESC);
      `);
      historyTableInitialized = true;
    })().catch((err) => {
      historyTableInitPromise = null;
      throw err;
    });
  }
  await historyTableInitPromise;
}

export async function recordAttendanceHistory(params: {
  attendanceId: number | null;
  studentId: number;
  studentCode: string;
  studentName: string;
  classLevel: string;
  subject: string;
  date: string;
  action: AttendanceEditAction;
  previousStatus?: string | null;
  newStatus?: string | null;
  previousNote?: string | null;
  newNote?: string | null;
  reason?: string | null;
  editedByName: string;
}): Promise<void> {
  await ensureAttendanceHistoryTable();
  await db.execute(sql`
    INSERT INTO attendance_edit_history (
      attendance_id,
      student_id,
      student_code,
      student_name,
      class_level,
      subject,
      date,
      action,
      previous_status,
      new_status,
      previous_note,
      new_note,
      reason,
      edited_by_name
    ) VALUES (
      ${params.attendanceId},
      ${params.studentId},
      ${params.studentCode},
      ${params.studentName},
      ${params.classLevel},
      ${params.subject},
      ${params.date},
      ${params.action},
      ${params.previousStatus ?? null},
      ${params.newStatus ?? null},
      ${params.previousNote ?? null},
      ${params.newNote ?? null},
      ${params.reason ? params.reason.slice(0, 240) : null},
      ${params.editedByName.slice(0, 120)}
    );
  `);
}

interface RawHistoryRow {
  id: number;
  attendance_id: number | null;
  student_id: number;
  student_code: string;
  student_name: string;
  class_level: string;
  subject: string;
  date: string;
  action: string;
  previous_status: string | null;
  new_status: string | null;
  previous_note: string | null;
  new_note: string | null;
  reason: string | null;
  edited_by_name: string;
  edited_at: Date | string;
}

export async function getAttendanceHistory(filters: {
  studentId?: number;
  classLevel?: string;
  subject?: string;
  date?: string;
  month?: string;
  action?: string;
  limit?: number;
}): Promise<AttendanceEditHistoryRecord[]> {
  await ensureAttendanceHistoryTable();
  const limitVal = Math.min(Math.max(Number(filters.limit) || 120, 1), 300);

  const conditions = [sql`1 = 1`];
  if (filters.studentId && Number.isInteger(filters.studentId) && filters.studentId > 0) {
    conditions.push(sql`student_id = ${filters.studentId}`);
  }
  if (filters.classLevel && filters.classLevel !== 'all') {
    conditions.push(sql`class_level = ${filters.classLevel}`);
  }
  if (filters.subject && filters.subject !== 'all') {
    conditions.push(sql`subject = ${filters.subject}`);
  }
  if (filters.date && /^\d{4}-\d{2}-\d{2}$/.test(filters.date)) {
    conditions.push(sql`date = ${filters.date}`);
  } else if (filters.month && /^\d{4}-\d{2}$/.test(filters.month)) {
    conditions.push(sql`date LIKE ${`${filters.month}-%`}`);
  }
  if (filters.action && ['marked', 'edited', 'deleted'].includes(filters.action)) {
    conditions.push(sql`action = ${filters.action}`);
  }

  const whereClause = sql.join(conditions, sql` AND `);
  const result = await db.execute(sql`
    SELECT
      id,
      attendance_id,
      student_id,
      student_code,
      student_name,
      class_level,
      subject,
      date,
      action,
      previous_status,
      new_status,
      previous_note,
      new_note,
      reason,
      edited_by_name,
      edited_at
    FROM attendance_edit_history
    WHERE ${whereClause}
    ORDER BY edited_at DESC, id DESC
    LIMIT ${limitVal};
  `);

  const rows = (result.rows ?? []) as unknown as RawHistoryRow[];
  return rows.map((r) => ({
    id: Number(r.id),
    attendanceId: r.attendance_id !== null ? Number(r.attendance_id) : null,
    studentId: Number(r.student_id),
    studentCode: String(r.student_code),
    studentName: String(r.student_name),
    classLevel: String(r.class_level),
    subject: String(r.subject),
    date: String(r.date),
    action: (r.action === 'edited' || r.action === 'deleted' ? r.action : 'marked') as AttendanceEditAction,
    previousStatus: (r.previous_status === 'Present' || r.previous_status === 'Absent'
      ? r.previous_status
      : null) as AttendanceStatus | null,
    newStatus: (r.new_status === 'Present' || r.new_status === 'Absent'
      ? r.new_status
      : null) as AttendanceStatus | null,
    previousNote: r.previous_note ?? null,
    newNote: r.new_note ?? null,
    reason: r.reason ?? null,
    editedByName: String(r.edited_by_name),
    editedAt: r.edited_at instanceof Date ? r.edited_at.toISOString() : String(r.edited_at),
  }));
}

export async function getAttendanceDashboard(date: string): Promise<AttendanceDashboardSummary> {
  const [activeStudents, todayAttRows, catalog] = await Promise.all([
    db.select().from(students).where(eq(students.active, true)).orderBy(asc(students.classLevel), asc(students.fullName)),
    db.select().from(attendance).where(eq(attendance.date, date)),
    getCenterCatalog(),
  ]);

  // Always show Class 9 and Class 10 first, then any additional classes from catalog or students
  const orderedClassesSet = new Set<string>(['Class 9', 'Class 10', ...catalog.classes]);
  for (const s of activeStudents) {
    orderedClassesSet.add(s.classLevel);
  }
  const orderedClasses = Array.from(orderedClassesSet);

  const classes: AttendanceDashboardClassSummary[] = orderedClasses.map((cls) => {
    const classStudents = activeStudents.filter((s) => s.classLevel === cls);
    const studentIdSet = new Set(classStudents.map((s) => s.id));
    const classAtt = todayAttRows.filter((a) => studentIdSet.has(a.studentId));

    const presentStudents = new Set(classAtt.filter((a) => a.status === 'Present').map((a) => a.studentId));
    const absentStudents = new Set(
      classAtt.filter((a) => a.status === 'Absent' && !presentStudents.has(a.studentId)).map((a) => a.studentId),
    );
    const presentToday = presentStudents.size;
    const absentToday = absentStudents.size;
    const unmarkedToday = Math.max(0, classStudents.length - presentToday - absentToday);
    const markedToday = presentToday + absentToday;

    return {
      classLevel: cls,
      registeredStudents: classStudents.length,
      presentToday,
      absentToday,
      unmarkedToday,
      presentEntries: classAtt.filter((a) => a.status === 'Present').length,
      absentEntries: classAtt.filter((a) => a.status === 'Absent').length,
      attendanceRate: markedToday > 0 ? Math.round((presentToday / markedToday) * 100) : 0,
    };
  });

  const allPresentStudents = new Set(todayAttRows.filter((a) => a.status === 'Present').map((a) => a.studentId));
  const activeIdSet = new Set(activeStudents.map((s) => s.id));
  const presentToday = Array.from(allPresentStudents).filter((id) => activeIdSet.has(id)).length;
  const absentToday = new Set(
    todayAttRows
      .filter((a) => a.status === 'Absent' && activeIdSet.has(a.studentId) && !allPresentStudents.has(a.studentId))
      .map((a) => a.studentId),
  ).size;
  const unmarkedToday = Math.max(0, activeStudents.length - presentToday - absentToday);
  const markedTotal = presentToday + absentToday;

  return {
    date,
    totalRegistered: activeStudents.length,
    presentToday,
    absentToday,
    unmarkedToday,
    presentEntries: todayAttRows.filter((a) => a.status === 'Present' && activeIdSet.has(a.studentId)).length,
    absentEntries: todayAttRows.filter((a) => a.status === 'Absent' && activeIdSet.has(a.studentId)).length,
    attendanceRate: markedTotal > 0 ? Math.round((presentToday / markedTotal) * 100) : 0,
    classes,
  };
}

export async function getYearlyAttendance(params: {
  year: string;
  classLevel?: string;
  subject?: string;
}): Promise<{
  year: string;
  rows: YearlyAttendanceRow[];
  months: string[];
}> {
  const year = /^\d{4}$/.test(params.year) ? params.year : getTodayIST().slice(0, 4);
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const months = Array.from({ length: 12 }, (_, idx) => `${year}-${String(idx + 1).padStart(2, '0')}`);

  const classFilter = params.classLevel && params.classLevel !== 'all' ? params.classLevel : undefined;
  const subjectFilter =
    params.subject && params.subject !== 'all' && params.subject !== 'All Subjects' ? params.subject : undefined;

  const [studentRowsAll, attRows, scheduleMap] = await Promise.all([
    db
      .select()
      .from(students)
      .where(classFilter ? and(eq(students.active, true), eq(students.classLevel, classFilter)) : eq(students.active, true))
      .orderBy(asc(students.classLevel), asc(students.fullName)),
    db
      .select()
      .from(attendance)
      .where(
        and(
          gte(attendance.date, start),
          lte(attendance.date, end),
          classFilter ? eq(attendance.classLevel, classFilter) : undefined,
          subjectFilter ? eq(attendance.subject, subjectFilter) : undefined,
        ),
      ),
    getStudentScheduleMap(),
  ]);

  const studentRows = subjectFilter
    ? studentRowsAll.filter((s) => s.subjects.includes(subjectFilter))
    : studentRowsAll;

  const attByStudent = new Map<number, Array<typeof attendance.$inferSelect>>();
  for (const a of attRows) {
    const list = attByStudent.get(a.studentId) ?? [];
    list.push(a);
    attByStudent.set(a.studentId, list);
  }

  const rows: YearlyAttendanceRow[] = studentRows.map((s) => {
    // Enforce student admission date (joiningDate) and enrolled subjects
    const allowedSubjects = new Set(s.subjects);
    const myRows = (attByStudent.get(s.id) ?? []).filter(
      (r) =>
        r.date >= s.joiningDate &&
        (r.subject === 'All Subjects' || allowedSubjects.has(r.subject)),
    );

    const presentDays = myRows.filter((r) => r.status === 'Present').length;
    const absentDays = myRows.filter((r) => r.status === 'Absent').length;
    const totalClasses = presentDays + absentDays;

    const monthly: Record<string, { present: number; absent: number }> = {};
    for (const m of months) {
      const mRows = myRows.filter((r) => r.date.startsWith(m));
      monthly[m] = {
        present: mRows.filter((r) => r.status === 'Present').length,
        absent: mRows.filter((r) => r.status === 'Absent').length,
      };
    }

    const subjectBreakdown: Record<string, { present: number; absent: number; total: number; percent: number }> = {};
    for (const subj of s.subjects) {
      const sRows = myRows.filter((r) => r.subject === subj);
      const p = sRows.filter((r) => r.status === 'Present').length;
      const a = sRows.filter((r) => r.status === 'Absent').length;
      const t = p + a;
      subjectBreakdown[subj] = {
        present: p,
        absent: a,
        total: t,
        percent: t > 0 ? Math.round((p / t) * 100) : 0,
      };
    }

    const sched = scheduleMap.get(s.id);
    return {
      studentId: s.id,
      studentCode: s.studentCode,
      fullName: s.fullName,
      classLevel: s.classLevel,
      joiningDate: s.joiningDate,
      subjects: s.subjects,
      batchName: sched?.batchName ?? null,
      classTime: sched?.classTime ?? null,
      totalClasses,
      presentDays,
      absentDays,
      attendancePercent: totalClasses > 0 ? Math.round((presentDays / totalClasses) * 100) : 0,
      monthly,
      subjectBreakdown,
    };
  });

  return { year, months, rows };
}

export async function getAbsentStudents(params: {
  date?: string;
  month?: string;
  classLevel?: string;
  subject?: string;
}): Promise<AbsentStudentEntry[]> {
  const classFilter = params.classLevel && params.classLevel !== 'all' ? params.classLevel : undefined;
  const subjectFilter = params.subject && params.subject !== 'all' ? params.subject : undefined;

  const conds = [eq(attendance.status, 'Absent')];
  if (params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
    conds.push(eq(attendance.date, params.date));
  } else if (params.month && /^\d{4}-\d{2}$/.test(params.month)) {
    const [yr, mo] = params.month.split('-').map(Number);
    const lastDay = new Date(yr, mo, 0).getDate();
    conds.push(gte(attendance.date, `${params.month}-01`));
    conds.push(lte(attendance.date, `${params.month}-${String(lastDay).padStart(2, '0')}`));
  }
  if (classFilter) conds.push(eq(attendance.classLevel, classFilter));
  if (subjectFilter) conds.push(eq(attendance.subject, subjectFilter));

  const [absRows, scheduleMap] = await Promise.all([
    db
      .select({
        attendanceId: attendance.id,
        studentId: students.id,
        studentCode: students.studentCode,
        fullName: students.fullName,
        fatherName: students.fatherName,
        phone: students.phone,
        classLevel: attendance.classLevel,
        subject: attendance.subject,
        date: attendance.date,
        note: attendance.note,
        markedAt: attendance.markedAt,
      })
      .from(attendance)
      .innerJoin(students, eq(attendance.studentId, students.id))
      .where(and(...conds))
      .orderBy(desc(attendance.date), asc(attendance.classLevel), asc(students.fullName)),
    getStudentScheduleMap(),
  ]);

  return absRows.map((r) => {
    const sched = scheduleMap.get(r.studentId);
    return {
      attendanceId: r.attendanceId,
      studentId: r.studentId,
      studentCode: r.studentCode,
      fullName: r.fullName,
      fatherName: r.fatherName,
      phone: r.phone,
      classLevel: r.classLevel,
      subject: r.subject,
      date: r.date,
      note: r.note ?? null,
      markedAt: r.markedAt.toISOString(),
      batchName: sched?.batchName ?? null,
      classTime: sched?.classTime ?? null,
    };
  });
}
