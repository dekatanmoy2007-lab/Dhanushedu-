import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { and, asc, desc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activityLogs,
  attendance,
  examSubmissions,
  exams,
  feeCycleNotices,
  feePayments,
  mediaLinks,
  monthlyFeeBills,
  notificationReads,
  notifications,
  studentSessions,
  students,
  studyNotes,
  teacherSessions,
  teachers,
} from '../db/schema.ts';
import {
  requireAnyAuth,
  requireStudent,
  requireTeacher,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  formatMonthLabel,
  generateRandomPassword,
  generateSessionToken,
  getCurrentMonthIST,
  getTodayIST,
  hashPassword,
  hashSessionToken,
  sanitizeFileName,
  verifyPassword,
} from '../lib/security.ts';
import { buildExcelReport } from './excel.ts';
import { registerExamsAndMediaRoutes } from './examsAndMediaRoutes.ts';
import { registerProgressAndLeaderboardRoutes } from './progressAndLeaderboardRoutes.ts';
import { getWeekdayInfo, isStudentScheduledOnDate } from '../shared/schedule.ts';
import {
  getAbsentStudents,
  getAttendanceDashboard,
  getAttendanceHistory,
  getYearlyAttendance,
  recordAttendanceHistory,
} from './attendanceEnhancements.ts';
import {
  RESERVED_MEDIA_PLATFORMS,
  classToCodePrefix,
  classToRecipientKey,
  deleteStudentSchedule,
  deleteStudentSubjectFees,
  getCenterCatalog,
  getDefaultSubjectFees,
  getStudentScheduleMap,
  getStudentSubjectFeesMap,
  isSpecialNoteChapter,
  normalizeSubjectFees,
  sumSubjectFees,
  upsertDefaultSubjectFees,
  upsertStudentSchedule,
  upsertStudentSubjectFees,
} from './catalog.ts';
import {
  assertStorageQuota,
  cleanupStoredFile,
  createDocumentUpload,
  getStorageUsage,
  persistUploadedFile,
  safeUnlink,
  sendStoredFile,
  verifyMagicBytesFromFile,
} from './storage.ts';

const FEE_CYCLE_DAYS = 12;
const PERSISTENT_SESSION_TTL_MS = 10 * 365 * 24 * 60 * 60 * 1000; // Stay logged in until explicit logout

// --- Validation Schemas ---
const classLevelEnum = z.string().trim().min(1, 'Class is required').max(50, 'Class name is too long');
const subjectEnum = z.string().trim().min(1, 'Subject is required').max(50, 'Subject name is too long');
const attendanceSubjectEnum = z.string().trim().min(1).max(60);
const attendanceStatusEnum = z.enum(['Present', 'Absent']);
const paymentMethodEnum = z.enum(['Cash', 'UPI', 'Bank Transfer']);
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format');
const monthSchema = z.string().regex(/^\d{4}-\d{2}$/, 'Use YYYY-MM format');

const studentLoginSchema = z.object({
  username: z.string().trim().min(2).max(60),
  password: z.string().min(1).max(120),
});

const teacherIdLoginSchema = z.object({
  teacherId: z.string().trim().min(3).max(60),
  password: z.string().min(1).max(120),
});

const teacherSecurityUpdateSchema = z.object({
  permanentTeacherId: z.string().trim().min(4).max(40).regex(/^[a-zA-Z0-9._-]+$/, 'Teacher ID may contain letters, numbers, dots, underscores, or hyphens').optional(),
  newPassword: z.string().min(6).max(72).optional(),
  revokeOtherSessions: z.boolean().optional(),
});

const createStudentSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  fatherName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(8).max(20),
  classLevel: classLevelEnum,
  subjects: z.array(subjectEnum).min(1).default(['English', 'Mathematics', 'Science']),
  joiningDate: dateSchema.optional(),
  monthlyFee: z.coerce.number().int().min(0).max(100000).optional().default(0),
  subjectFees: z.record(z.string(), z.coerce.number().int().min(0).max(100000)).optional(),
  studentCode: z.string().trim().min(3).max(30).optional(),
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/, 'Username may contain letters, numbers, dots, underscores, or hyphens').optional(),
  password: z.string().min(6).max(64).optional(),
  batchName: z.string().trim().max(80).nullable().optional(),
  classDays: z.string().trim().max(120).nullable().optional(),
  classTime: z.string().trim().max(80).nullable().optional(),
  initialPaymentAmount: z.coerce.number().int().min(0).max(200000).optional(),
  initialPaymentMethod: paymentMethodEnum.optional().default('Cash'),
  initialPaymentDate: dateSchema.optional(),
  initialPaymentRemarks: z.string().trim().max(200).optional(),
});

const updateStudentSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  fatherName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(8).max(20).optional(),
  classLevel: classLevelEnum.optional(),
  subjects: z.array(subjectEnum).min(1).optional(),
  joiningDate: dateSchema.optional(),
  monthlyFee: z.coerce.number().int().min(0).max(100000).optional(),
  subjectFees: z.record(z.string(), z.coerce.number().int().min(0).max(100000)).optional(),
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/).optional(),
  active: z.boolean().optional(),
  batchName: z.string().trim().max(80).nullable().optional(),
  classDays: z.string().trim().max(120).nullable().optional(),
  classTime: z.string().trim().max(80).nullable().optional(),
});

const resetPasswordSchema = z.object({
  password: z.string().min(6).max(64).optional(),
});

const markAttendanceSchema = z.object({
  studentId: z.coerce.number().int().positive(),
  subject: attendanceSubjectEnum.default('All Subjects'),
  date: dateSchema.optional(),
  status: attendanceStatusEnum,
  note: z.string().trim().max(200).optional(),
  preventDuplicate: z.boolean().optional(),
  reason: z.string().trim().max(240).optional(),
});

const editAttendanceSchema = z.object({
  status: attendanceStatusEnum,
  note: z.string().trim().max(200).nullable().optional(),
  reason: z.string().trim().max(240).optional(),
});

const bulkAttendanceSchema = z.object({
  date: dateSchema,
  subject: attendanceSubjectEnum.default('All Subjects'),
  entries: z
    .array(
      z.object({
        studentId: z.coerce.number().int().positive(),
        status: attendanceStatusEnum,
        note: z.string().trim().max(200).optional(),
      }),
    )
    .min(1)
    .max(300),
});

const feeBillSchema = z.object({
  studentId: z.coerce.number().int().positive(),
  billingMonth: monthSchema,
  totalFee: z.coerce.number().int().min(0).max(100000),
  subjectFees: z.record(z.string(), z.coerce.number().int().min(0).max(100000)).optional(),
  updatePermanentRate: z.boolean().optional(),
});

const defaultSubjectFeesSchema = z.object({
  subjectFees: z.record(z.string(), z.coerce.number().int().min(0).max(100000)),
});

const feePaymentSchema = z.object({
  studentId: z.coerce.number().int().positive(),
  billingMonth: monthSchema,
  amount: z.coerce.number().int().positive().max(200000),
  paymentDate: dateSchema.optional(),
  paymentMethod: paymentMethodEnum.default('Cash'),
  remarks: z.string().trim().max(200).optional(),
});

const announcementSchema = z.object({
  recipientType: z.string().trim().min(2).max(80),
  studentId: z.coerce.number().int().positive().optional(),
  title: z.string().trim().min(2).max(120),
  message: z.string().trim().min(2).max(1000),
});

// --- Upload config (PDF and Images, max 100 MB per file, 5 GB total quota, hybrid disk/DB storage) ---
const upload = createDocumentUpload();

// --- Simple in-memory login throttle ---
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
function checkLoginRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt < now) {
    loginAttempts.set(key, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 15) return false;
  entry.count += 1;
  return true;
}

// --- Helpers ---
function stripStudentSecrets(s: typeof students.$inferSelect) {
  return {
    id: s.id,
    studentCode: s.studentCode,
    fullName: s.fullName,
    fatherName: s.fatherName,
    phone: s.phone,
    classLevel: s.classLevel as 'Class 9' | 'Class 10',
    subjects: s.subjects,
    joiningDate: s.joiningDate,
    monthlyFee: s.monthlyFee,
    username: s.username,
    active: s.active,
    createdAt: s.createdAt.toISOString(),
  };
}

async function logActivity(
  actorRole: 'teacher' | 'student',
  actorName: string,
  action: string,
  details: string,
  classLevel?: string | null,
) {
  try {
    await db.insert(activityLogs).values({
      actorRole,
      actorName,
      action,
      details,
      classLevel: classLevel ?? null,
    });
  } catch (err) {
    console.error('Activity log failed:', err);
  }
}

async function createNotification(input: {
  recipientType: string;
  studentId?: number | null;
  category: 'note' | 'attendance' | 'fee' | 'announcement' | 'exam';
  title: string;
  message: string;
}) {
  try {
    await db.insert(notifications).values({
      recipientType: input.recipientType,
      studentId: input.studentId ?? null,
      category: input.category,
      title: input.title,
      message: input.message,
    });
  } catch (err) {
    console.error('Notification insert failed:', err);
  }
}

async function checkAndNotify12DayCycle(student: typeof students.$inferSelect) {
  try {
    // Count distinct Present dates on or after the student's admission (joiningDate)
    const countRows = await db
      .select({ count: sql<number>`count(distinct ${attendance.date})::int` })
      .from(attendance)
      .where(
        and(
          eq(attendance.studentId, student.id),
          eq(attendance.status, 'Present'),
          gte(attendance.date, student.joiningDate),
        ),
      );
    const totalPresent = countRows[0]?.count ?? 0;
    const completedCycles = Math.floor(totalPresent / FEE_CYCLE_DAYS);
    if (completedCycles < 1) return;

    // Atomically record notification milestone so duplicate notifications never fire
    const inserted = await db
      .insert(feeCycleNotices)
      .values({
        studentId: student.id,
        cycleNumber: completedCycles,
        presentCount: totalPresent,
      })
      .onConflictDoNothing()
      .returning();

    if (inserted.length === 0) return;

    const feeAmt = student.monthlyFee;
    const subjText = student.subjects.join(', ');
    await createNotification({
      recipientType: 'teacher',
      category: 'fee',
      title: `12-Day Fee Cycle Complete: ${student.fullName}`,
      message: `${student.fullName} (${student.studentCode}, ${student.classLevel}, ${subjText}, joined ${student.joiningDate}) completed ${totalPresent} Present days since admission (Cycle #${completedCycles}). Tuition fee of ₹${feeAmt} is due.`,
    });
    await createNotification({
      recipientType: 'student',
      studentId: student.id,
      category: 'fee',
      title: `12-Day Attendance Completed (Cycle #${completedCycles})`,
      message: `You completed ${completedCycles * FEE_CYCLE_DAYS} Present days since your admission date (${student.joiningDate}) for ${subjText}. Tuition fee for Cycle #${completedCycles} is ₹${feeAmt}.`,
    });
    await logActivity(
      'teacher',
      'System',
      '12-Day Fee Alert',
      `${student.fullName} completed Cycle #${completedCycles} (${totalPresent} Present days from admission ${student.joiningDate}) — ₹${feeAmt} due`,
      student.classLevel,
    );
  } catch (err) {
    console.error('12-day cycle notification check failed:', err);
  }
}

async function generateNextStudentCode(classLevel: string): Promise<string> {
  const num = classToCodePrefix(classLevel);
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(students)
    .where(eq(students.classLevel, classLevel));
  let seq = (rows[0]?.count ?? 0) + 1;
  for (let i = 0; i < 50; i++) {
    const code = `DTC-${num}-${String(seq).padStart(3, '0')}`;
    const exists = await db.select({ id: students.id }).from(students).where(eq(students.studentCode, code)).limit(1);
    if (!exists[0]) return code;
    seq += 1;
  }
  return `DTC-${num}-${Date.now().toString().slice(-4)}`;
}

async function generateUniqueUsername(fullName: string, classLevel: string): Promise<string> {
  const first = fullName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'student';
  const cls = classToCodePrefix(classLevel).toLowerCase();
  for (let i = 0; i < 30; i++) {
    const suffix = i === 0 ? `${cls}${crypto.randomInt(10, 99)}` : `${cls}${crypto.randomInt(100, 999)}`;
    const candidate = `${first}.${suffix}`;
    const exists = await db.select({ id: students.id }).from(students).where(eq(students.username, candidate)).limit(1);
    if (!exists[0]) return candidate;
  }
  return `stu.${Date.now().toString().slice(-6)}`;
}

function getMonthBounds(month: string): { start: string; end: string } {
  const [y, m] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    start: `${month}-01`,
    end: `${month}-${String(lastDay).padStart(2, '0')}`,
  };
}

function getRecentMonths(currentMonth: string, count: number): string[] {
  const [y, m] = currentMonth.split('-').map(Number);
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

function getRecentDates(today: string, count: number): string[] {
  const [y, m, d] = today.split('-').map(Number);
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(y, m - 1, d - i));
    out.push(dt.toISOString().slice(0, 10));
  }
  return out;
}

async function computeFeeSummaries(month: string, classFilter?: string, studentIdFilter?: number) {
  const conditions = [eq(students.active, true)];
  if (classFilter) conditions.push(eq(students.classLevel, classFilter));
  if (studentIdFilter) conditions.push(eq(students.id, studentIdFilter));

  const studentRows = await db
    .select()
    .from(students)
    .where(and(...conditions))
    .orderBy(students.classLevel, students.fullName);

  if (studentRows.length === 0) return [];
  const ids = studentRows.map((s) => s.id);

  const billRows = await db
    .select()
    .from(monthlyFeeBills)
    .where(and(eq(monthlyFeeBills.billingMonth, month), inArray(monthlyFeeBills.studentId, ids)));
  const billMap = new Map<number, number>();
  for (const b of billRows) billMap.set(b.studentId, b.totalFee);

  const payRows = await db
    .select()
    .from(feePayments)
    .where(and(eq(feePayments.billingMonth, month), inArray(feePayments.studentId, ids)))
    .orderBy(desc(feePayments.paymentDate), desc(feePayments.id));

  const payByStudent = new Map<number, Array<typeof feePayments.$inferSelect>>();
  for (const p of payRows) {
    const arr = payByStudent.get(p.studentId) ?? [];
    arr.push(p);
    payByStudent.set(p.studentId, arr);
  }

  // Overall 12-day distinct Present day counts since each student's admission (joiningDate)
  const presentRows = await db
    .select({
      studentId: attendance.studentId,
      date: attendance.date,
    })
    .from(attendance)
    .where(and(eq(attendance.status, 'Present'), inArray(attendance.studentId, ids)));

  const joinDateMap = new Map(studentRows.map((s) => [s.id, s.joiningDate]));
  const distinctDatesByStudent = new Map<number, Set<string>>();
  for (const r of presentRows) {
    const joinDate = joinDateMap.get(r.studentId);
    if (joinDate && r.date < joinDate) continue;
    let set = distinctDatesByStudent.get(r.studentId);
    if (!set) {
      set = new Set<string>();
      distinctDatesByStudent.set(r.studentId, set);
    }
    set.add(r.date);
  }

  // Fetch all-time payments so carry-forward ledger & receipt downloads cover every cycle
  const allTimePayListRows = await db
    .select()
    .from(feePayments)
    .where(inArray(feePayments.studentId, ids))
    .orderBy(desc(feePayments.paymentDate), desc(feePayments.id));

  const allPaymentsByStudent = new Map<number, Array<typeof feePayments.$inferSelect>>();
  for (const p of allTimePayListRows) {
    const arr = allPaymentsByStudent.get(p.studentId) ?? [];
    arr.push(p);
    allPaymentsByStudent.set(p.studentId, arr);
  }

  const subjectFeesMap = await getStudentSubjectFeesMap();

  return studentRows.map((s) => {
    const rawSubjFees = subjectFeesMap.get(s.id);
    const subjFees = rawSubjFees ? normalizeSubjectFees(s.subjects, rawSubjFees) : undefined;
    const feePerCycle = s.monthlyFee;
    const totalFee = billMap.get(s.id) ?? s.monthlyFee;
    const stuPayments = payByStudent.get(s.id) ?? [];
    const stuAllPayments = allPaymentsByStudent.get(s.id) ?? [];
    const amountPaid = stuPayments.reduce((sum, p) => sum + p.amount, 0);
    const remainingBalance = Math.max(0, totalFee - amountPaid);

    const sortedDates = Array.from(distinctDatesByStudent.get(s.id) ?? []).sort();
    const totalPresentDays = sortedDates.length;
    const completedCycles = Math.floor(totalPresentDays / FEE_CYCLE_DAYS);
    const currentCycleDays = totalPresentDays % FEE_CYCLE_DAYS;
    const daysToNextFee = FEE_CYCLE_DAYS - currentCycleDays;
    const totalPaidAllTime = stuAllPayments.reduce((sum, p) => sum + p.amount, 0);

    // FIFO carry-forward cycle-by-cycle fee ledger
    let paymentPool = totalPaidAllTime;
    let carryForward = 0;
    let unpaidCycleCount = 0;
    const cycles: Array<{
      cycleNumber: number;
      startDate: string | null;
      endDate: string | null;
      presentDays: number;
      isCompleted: boolean;
      cycleFee: number;
      previousCarryForward: number;
      totalPayable: number;
      allocatedPaid: number;
      carriedForwardToNext: number;
      status: 'Paid' | 'Partial' | 'Unpaid' | 'In Progress' | 'Fee Not Set';
    }> = [];

    for (let i = 0; i < completedCycles; i++) {
      const slice = sortedDates.slice(i * FEE_CYCLE_DAYS, (i + 1) * FEE_CYCLE_DAYS);
      const prevCarry = carryForward;
      const totalPayable = prevCarry + feePerCycle;
      const allocatedPaid = Math.min(paymentPool, totalPayable);
      paymentPool -= allocatedPaid;
      const carriedForwardToNext = Math.max(0, totalPayable - allocatedPaid);

      let cycleStatus: 'Paid' | 'Partial' | 'Unpaid' | 'Fee Not Set' = 'Paid';
      if (feePerCycle === 0 && totalPayable === 0) {
        cycleStatus = 'Fee Not Set';
      } else if (carriedForwardToNext === 0) {
        cycleStatus = 'Paid';
      } else if (allocatedPaid > 0) {
        cycleStatus = 'Partial';
        unpaidCycleCount += 1;
      } else {
        cycleStatus = 'Unpaid';
        unpaidCycleCount += 1;
      }

      cycles.push({
        cycleNumber: i + 1,
        startDate: slice[0] ?? null,
        endDate: slice[slice.length - 1] ?? null,
        presentDays: FEE_CYCLE_DAYS,
        isCompleted: true,
        cycleFee: feePerCycle,
        previousCarryForward: prevCarry,
        totalPayable,
        allocatedPaid,
        carriedForwardToNext,
        status: cycleStatus,
      });

      carryForward = carriedForwardToNext;
    }

    // Active next cycle (always shown if student has days in progress or completed at least 1 cycle)
    const nextStartIdx = completedCycles * FEE_CYCLE_DAYS;
    const nextCycleDates = sortedDates.slice(nextStartIdx);
    const nextCycleStartDate = nextCycleDates[0] ?? null;
    if (currentCycleDays > 0 || completedCycles > 0 || totalPresentDays === 0) {
      const nextTotalPayable = carryForward + feePerCycle;
      const advanceAllocated = Math.min(paymentPool, nextTotalPayable);
      cycles.push({
        cycleNumber: completedCycles + 1,
        startDate: nextCycleStartDate,
        endDate: nextCycleDates[nextCycleDates.length - 1] ?? null,
        presentDays: currentCycleDays,
        isCompleted: false,
        cycleFee: feePerCycle,
        previousCarryForward: carryForward,
        totalPayable: nextTotalPayable,
        allocatedPaid: advanceAllocated,
        carriedForwardToNext: Math.max(0, nextTotalPayable - advanceAllocated),
        status: 'In Progress',
      });
    }

    const cycleDueBalance = carryForward;
    const advanceCredit = paymentPool;

    const status: 'Paid' | 'Partial' | 'Pending' =
      amountPaid >= totalFee && totalFee > 0
        ? 'Paid'
        : totalFee === 0
          ? 'Paid'
          : amountPaid > 0
            ? 'Partial'
            : 'Pending';

    const mapPay = (p: typeof feePayments.$inferSelect) => ({
      id: p.id,
      studentId: p.studentId,
      studentCode: s.studentCode,
      studentName: s.fullName,
      classLevel: p.classLevel,
      billingMonth: p.billingMonth,
      amount: p.amount,
      paymentDate: p.paymentDate,
      paymentMethod: p.paymentMethod as 'Cash' | 'UPI' | 'Bank Transfer',
      receiptNo: p.receiptNo,
      remarks: p.remarks,
      createdAt: p.createdAt.toISOString(),
    });

    return {
      studentId: s.id,
      studentCode: s.studentCode,
      fullName: s.fullName,
      fatherName: s.fatherName,
      phone: s.phone,
      classLevel: s.classLevel,
      joiningDate: s.joiningDate,
      subjects: s.subjects,
      subjectFees: subjFees && Object.keys(subjFees).length > 0 ? subjFees : undefined,
      billingMonth: month,
      feePerCycle,
      totalFee,
      amountPaid,
      remainingBalance,
      status,
      lastPaymentDate: stuAllPayments[0]?.paymentDate ?? null,
      totalPresentDays,
      completedCycles,
      currentCycleDays,
      daysToNextFee,
      cycleDueBalance,
      totalPaidAllTime,
      unpaidCycleCount,
      readyForNextCycle: completedCycles > 0,
      nextCycleStartDate,
      advanceCredit,
      cycles,
      payments: stuPayments.map(mapPay),
      allPayments: stuAllPayments.map(mapPay),
    };
  });
}

async function buildReportPayload(type: string, month: string, date: string, classFilter?: string, yearParam?: string) {
  const classLabel = classFilter ?? 'All Classes';
  const year = yearParam && /^\d{4}$/.test(yearParam) ? yearParam : month.slice(0, 4);

  const fmtDateShort = (iso: string | null | undefined) => {
    if (!iso) return '—';
    const [y, m, d] = String(iso).slice(0, 10).split('-');
    return y && m && d ? `${d}/${m}/${y.slice(-2)}` : String(iso);
  };

  if (type === 'students') {
    const rows = await db
      .select()
      .from(students)
      .where(classFilter ? eq(students.classLevel, classFilter) : undefined)
      .orderBy(students.classLevel, students.fullName);

    return {
      title: 'Class-Wise Student Report',
      subtitle: classLabel,
      headers: ['Student ID', 'Full Name', "Father's Name", 'Class', 'Subjects', 'Phone', 'Joining Date', 'Fee per 12 Days (₹)', 'Status'],
      rows: rows.map((s) => [
        s.studentCode,
        s.fullName,
        s.fatherName,
        s.classLevel,
        s.subjects.join(', '),
        s.phone,
        fmtDateShort(s.joiningDate),
        s.monthlyFee,
        s.active ? 'Active' : 'Inactive',
      ]),
      summaryLine: `Total Students: ${rows.length} | Active: ${rows.filter((r) => r.active).length}`,
    };
  }

  if (type === 'daily-attendance') {
    const studentRows = await db
      .select()
      .from(students)
      .where(classFilter ? and(eq(students.active, true), eq(students.classLevel, classFilter)) : eq(students.active, true))
      .orderBy(students.classLevel, students.fullName);

    const attRows = await db
      .select()
      .from(attendance)
      .where(classFilter ? and(eq(attendance.date, date), eq(attendance.classLevel, classFilter)) : eq(attendance.date, date));
    const attByStu = new Map<number, Array<typeof attendance.$inferSelect>>();
    for (const a of attRows) {
      const list = attByStu.get(a.studentId) ?? [];
      list.push(a);
      attByStu.set(a.studentId, list);
    }

    let present = 0;
    let absent = 0;
    const rows: Array<Array<string | number>> = [];
    for (const s of studentRows) {
      const list = attByStu.get(s.id) ?? [];
      if (list.length === 0) {
        rows.push([s.studentCode, s.fullName, s.classLevel, '—', fmtDateShort(date), 'Not Marked', '—', '—']);
      } else {
        for (const a of list) {
          if (a.status === 'Present') present += 1;
          if (a.status === 'Absent') absent += 1;
          rows.push([
            s.studentCode,
            s.fullName,
            s.classLevel,
            a.subject,
            fmtDateShort(date),
            a.status,
            a.markedBy,
            new Date(a.markedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }),
          ]);
        }
      }
    }

    return {
      title: 'Daily Subject-Wise Attendance Report',
      subtitle: `${classLabel} · Date: ${fmtDateShort(date)}`,
      headers: ['Student ID', 'Full Name', 'Class', 'Subject', 'Date', 'Status', 'Marked By', 'Time (IST)'],
      rows,
      summaryLine: `Present Entries: ${present} | Absent Entries: ${absent} | Total Students: ${studentRows.length}`,
    };
  }

  if (type === 'monthly-attendance') {
    const { start, end } = getMonthBounds(month);
    const studentRows = await db
      .select()
      .from(students)
      .where(classFilter ? and(eq(students.active, true), eq(students.classLevel, classFilter)) : eq(students.active, true))
      .orderBy(students.classLevel, students.fullName);

    const attRows = await db
      .select()
      .from(attendance)
      .where(
        and(
          gte(attendance.date, start),
          lte(attendance.date, end),
          classFilter ? eq(attendance.classLevel, classFilter) : undefined,
        ),
      );

    const countMap = new Map<number, { present: number; absent: number }>();
    const stuJoinMap = new Map(studentRows.map((s) => [s.id, s.joiningDate]));
    const stuSubjMap = new Map(studentRows.map((s) => [s.id, new Set(s.subjects)]));
    for (const a of attRows) {
      const joinDate = stuJoinMap.get(a.studentId);
      if (joinDate && a.date < joinDate) continue;
      const allowed = stuSubjMap.get(a.studentId);
      if (allowed && a.subject !== 'All Subjects' && !allowed.has(a.subject)) continue;
      const curr = countMap.get(a.studentId) ?? { present: 0, absent: 0 };
      if (a.status === 'Present') curr.present += 1;
      else curr.absent += 1;
      countMap.set(a.studentId, curr);
    }

    const rows = studentRows.map((s) => {
      const c = countMap.get(s.id) ?? { present: 0, absent: 0 };
      const total = c.present + c.absent;
      const pct = total > 0 ? Math.round((c.present / total) * 100) : 0;
      return [s.studentCode, s.fullName, s.classLevel, fmtDateShort(s.joiningDate), c.present, c.absent, total, `${pct}%`];
    });

    return {
      title: 'Monthly Attendance Report',
      subtitle: `${classLabel} · ${formatMonthLabel(month)} (Calculated from admission date)`,
      headers: ['Student ID', 'Full Name', 'Class', 'Admission Date', 'Present', 'Absent', 'Total Classes', 'Attendance %'],
      rows,
      summaryLine: `Total Students: ${studentRows.length} | Month: ${formatMonthLabel(month)}`,
    };
  }

  if (type === 'yearly-attendance') {
    const yearly = await getYearlyAttendance({ year, classLevel: classFilter });
    const rows = yearly.rows.map((r) => [
      r.studentCode,
      r.fullName,
      r.classLevel,
      fmtDateShort(r.joiningDate),
      r.subjects.join(', '),
      r.presentDays,
      r.absentDays,
      r.totalClasses,
      `${r.attendancePercent}%`,
    ]);
    const avgPct =
      yearly.rows.length > 0
        ? Math.round(yearly.rows.reduce((sum, r) => sum + r.attendancePercent, 0) / yearly.rows.length)
        : 0;

    return {
      title: `Yearly Attendance Report (${yearly.year})`,
      subtitle: `${classLabel} · Year ${yearly.year} (Calculated from each student's admission date & enrolled subjects)`,
      headers: ['Student ID', 'Full Name', 'Class', 'Admission Date', 'Enrolled Subjects', 'Present', 'Absent', 'Total Classes', 'Attendance %'],
      rows,
      summaryLine: `Total Students: ${yearly.rows.length} | Average Attendance: ${avgPct}% | Year: ${yearly.year}`,
    };
  }

  if (type === 'absent-students') {
    const absEntries = await getAbsentStudents({ month, classLevel: classFilter });
    return {
      title: 'Absent Students Report',
      subtitle: `${classLabel} · ${formatMonthLabel(month)}`,
      headers: ['Date', 'Student ID', 'Full Name', "Father's Name", 'Class', 'Subject', 'Phone', 'Batch / Timing', 'Note'],
      rows: absEntries.map((a) => [
        fmtDateShort(a.date),
        a.studentCode,
        a.fullName,
        a.fatherName,
        a.classLevel,
        a.subject,
        a.phone,
        [a.batchName, a.classTime].filter(Boolean).join(' · ') || '—',
        a.note ?? '—',
      ]),
      summaryLine: `Total Absent Entries: ${absEntries.length} | Month: ${formatMonthLabel(month)}`,
    };
  }

  if (type === 'fees' || type === 'pending-fees') {
    let summaries = await computeFeeSummaries(month, classFilter);
    if (type === 'pending-fees') {
      summaries = summaries.filter((s) => s.remainingBalance > 0);
    }
    const totalExpected = summaries.reduce((acc, s) => acc + s.totalFee, 0);
    const totalPaid = summaries.reduce((acc, s) => acc + s.amountPaid, 0);
    const totalPending = summaries.reduce((acc, s) => acc + s.remainingBalance, 0);

    return {
      title: type === 'pending-fees' ? 'Pending Fee Report' : 'Student-Wise Fee Report',
      subtitle: `${classLabel} · ${formatMonthLabel(month)}`,
      headers: ['Student ID', 'Full Name', 'Class', 'Phone', 'Total Fee (₹)', 'Paid (₹)', 'Balance (₹)', 'Status', 'Last Paid Date'],
      rows: summaries.map((s) => [
        s.studentCode,
        s.fullName,
        s.classLevel,
        s.phone,
        s.totalFee,
        s.amountPaid,
        s.remainingBalance,
        s.status,
        s.lastPaymentDate ? fmtDateShort(s.lastPaymentDate) : '—',
      ]),
      summaryLine: `Total Fee: ₹${totalExpected.toLocaleString('en-IN')} | Collected: ₹${totalPaid.toLocaleString('en-IN')} | Balance Due: ₹${totalPending.toLocaleString('en-IN')}`,
    };
  }

  // income-summary
  const months = getRecentMonths(month, 6);
  const rows: Array<Array<string | number>> = [];
  let grandCollected = 0;
  for (const m of months) {
    const summaries = await computeFeeSummaries(m, classFilter);
    const expected = summaries.reduce((s, r) => s + r.totalFee, 0);
    const collected = summaries.reduce((s, r) => s + r.amountPaid, 0);
    const pending = summaries.reduce((s, r) => s + r.remainingBalance, 0);
    grandCollected += collected;
    const rate = expected > 0 ? Math.round((collected / expected) * 100) : 0;
    rows.push([formatMonthLabel(m), summaries.length, expected, collected, pending, `${rate}%`]);
  }
  return {
    title: 'Monthly Income Summary (6 Months)',
    subtitle: `${classLabel} · Ending ${formatMonthLabel(month)}`,
    headers: ['Month', 'Active Students', 'Expected (₹)', 'Collected (₹)', 'Pending (₹)', 'Collection Rate'],
    rows,
    summaryLine: `Total Collected (6 Months): ₹${grandCollected.toLocaleString('en-IN')}`,
  };
}

export function registerApiRoutes(app: Express) {
  // ---------------- AUTH ROUTES ----------------
  app.get('/api/auth/me', requireAnyAuth, async (req: AuthRequest, res: Response) => {
    if (req.role === 'teacher' && req.teacher) {
      res.json({
        role: 'teacher',
        teacher: {
          id: req.teacher.id,
          email: req.teacher.email,
          name: req.teacher.name,
          phone: req.teacher.phone,
          permanentTeacherId: req.teacher.permanentTeacherId,
          hasPasswordLogin: req.teacher.hasPasswordLogin,
          role: 'teacher',
        },
      });
      return;
    }
    if (req.role === 'student' && req.student) {
      let schedule: { batchName: string | null; classDays: string | null; classTime: string | null } = {
        batchName: null,
        classDays: null,
        classTime: null,
      };
      let subjectFees: Record<string, number> | undefined;
      try {
        const [sMap, sfMap] = await Promise.all([getStudentScheduleMap(), getStudentSubjectFeesMap()]);
        schedule = sMap.get(req.student.id) ?? schedule;
        const rawSf = sfMap.get(req.student.id);
        if (rawSf) {
          const normalized = normalizeSubjectFees(req.student.subjects, rawSf);
          if (Object.keys(normalized).length > 0) subjectFees = normalized;
        }
      } catch {
        // Ignore schedule/subjectFees fetch error so auth never breaks
      }
      res.json({
        role: 'student',
        student: { ...req.student, ...schedule, subjectFees },
      });
      return;
    }
    res.status(401).json({ error: 'Unauthorized' });
  });

  app.get('/api/auth/teacher-id-status', async (_req: Request, res: Response) => {
    try {
      const rows = await db
        .select({ hasPwd: sql<boolean>`(${teachers.passwordHash} IS NOT NULL)` })
        .from(teachers)
        .limit(1);
      res.json({ idLoginEnabled: Boolean(rows[0]?.hasPwd) });
    } catch {
      res.json({ idLoginEnabled: false });
    }
  });

  app.post('/api/auth/teacher-login', async (req: Request, res: Response) => {
    const parsed = teacherIdLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter your permanent Teacher ID and password.' });
      return;
    }
    const { teacherId, password } = parsed.data;
    const ip = req.ip ?? 'unknown';
    if (!checkLoginRateLimit(`teacher:${ip}:${teacherId.toLowerCase()}`)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' });
      return;
    }

    try {
      const normalized = teacherId.trim();
      const rows = await db
        .select()
        .from(teachers)
        .where(
          or(
            sql`lower(${teachers.permanentTeacherId}) = lower(${normalized})`,
            sql`lower(${teachers.email}) = lower(${normalized})`,
          ),
        )
        .limit(1);
      const teacher = rows[0];
      if (!teacher || !teacher.passwordHash || !verifyPassword(password, teacher.passwordHash)) {
        res.status(401).json({ error: 'Invalid permanent Teacher ID or password.' });
        return;
      }

      const rawToken = `tch_${generateSessionToken()}`;
      const tokenHash = hashSessionToken(rawToken);
      const expiresAt = new Date(Date.now() + PERSISTENT_SESSION_TTL_MS);
      await db.insert(teacherSessions).values({
        teacherId: teacher.id,
        tokenHash,
        expiresAt,
      });

      await logActivity('teacher', teacher.name, 'Teacher Login', 'Signed in with Permanent Teacher ID');

      res.json({
        token: rawToken,
        teacher: {
          id: teacher.id,
          email: teacher.email,
          name: teacher.name,
          phone: teacher.phone,
          permanentTeacherId: teacher.permanentTeacherId,
          hasPasswordLogin: true,
          role: 'teacher' as const,
        },
      });
    } catch (err) {
      console.error('Teacher ID login error:', err);
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  app.put('/api/teacher/security', requireTeacher, async (req: AuthRequest, res: Response) => {
    const parsed = teacherSecurityUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid security settings.' });
      return;
    }
    const { permanentTeacherId, newPassword, revokeOtherSessions } = parsed.data;
    if (!permanentTeacherId && !newPassword && !revokeOtherSessions) {
      res.status(400).json({ error: 'Provide a Teacher ID or new password to update.' });
      return;
    }

    try {
      const patch: Partial<typeof teachers.$inferInsert> = {};
      if (permanentTeacherId) patch.permanentTeacherId = permanentTeacherId.trim();
      if (newPassword) patch.passwordHash = hashPassword(newPassword);

      let updatedTeacher = req.teacher!;
      if (Object.keys(patch).length > 0) {
        const updated = await db
          .update(teachers)
          .set(patch)
          .where(eq(teachers.id, req.teacher!.id))
          .returning();
        if (updated[0]) {
          updatedTeacher = {
            id: updated[0].id,
            uid: updated[0].uid,
            email: updated[0].email,
            name: updated[0].name,
            phone: updated[0].phone,
            permanentTeacherId: updated[0].permanentTeacherId,
            hasPasswordLogin: Boolean(updated[0].passwordHash),
          };
        }
      }

      if (revokeOtherSessions) {
        await db.delete(teacherSessions).where(eq(teacherSessions.teacherId, req.teacher!.id));
      }

      await logActivity('teacher', req.teacher!.name, 'Updated Security', 'Updated permanent Teacher ID login settings');

      res.json({
        teacher: {
          ...updatedTeacher,
          role: 'teacher' as const,
        },
      });
    } catch (err) {
      console.error('Teacher security update error:', err);
      res.status(500).json({ error: 'Failed to update security settings.' });
    }
  });

  app.post('/api/auth/student-register', (_req: Request, res: Response) => {
    res.status(403).json({
      error: 'Student self-registration is disabled. Only the teacher can register new students and send login credentials via WhatsApp/SMS.',
    });
  });

  app.post('/api/auth/student-login', async (req: Request, res: Response) => {
    const parsed = studentLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid username and password.' });
      return;
    }

    const { username, password } = parsed.data;
    const ip = req.ip ?? 'unknown';
    if (!checkLoginRateLimit(`${ip}:${username.toLowerCase()}`)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes and try again.' });
      return;
    }

    try {
      const found = await db
        .select()
        .from(students)
        .where(eq(students.username, username))
        .limit(1);
      const student = found[0];
      if (!student || !student.active || !verifyPassword(password, student.passwordHash)) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }

      const rawToken = generateSessionToken();
      const tokenHash = hashSessionToken(rawToken);
      const expiresAt = new Date(Date.now() + PERSISTENT_SESSION_TTL_MS);

      await db.insert(studentSessions).values({
        studentId: student.id,
        tokenHash,
        expiresAt,
      });

      await logActivity('student', student.fullName, 'Student Login', `Signed in (${student.studentCode})`, student.classLevel);

      let subjectFees: Record<string, number> | undefined;
      try {
        const sfMap = await getStudentSubjectFeesMap();
        const rawSf = sfMap.get(student.id);
        if (rawSf) {
          const normalized = normalizeSubjectFees(student.subjects, rawSf);
          if (Object.keys(normalized).length > 0) subjectFees = normalized;
        }
      } catch {
        // Ignore
      }

      res.json({
        token: rawToken,
        student: { ...stripStudentSecrets(student), subjectFees },
      });
    } catch (err) {
      console.error('Student login error:', err);
      res.status(500).json({ error: 'Unable to sign in right now. Please try again.' });
    }
  });

  app.post('/api/auth/logout', requireAnyAuth, async (req: AuthRequest, res: Response) => {
    try {
      if (req.role === 'student' && req.studentTokenHash) {
        await db.delete(studentSessions).where(eq(studentSessions.tokenHash, req.studentTokenHash));
      }
      if (req.role === 'teacher' && req.teacherTokenHash) {
        await db.delete(teacherSessions).where(eq(teacherSessions.tokenHash, req.teacherTokenHash));
      }
    } catch (err) {
      console.error('Logout error:', err);
    }
    res.json({ ok: true });
  });

  // ---------------- TEACHER DASHBOARD ----------------
  app.get('/api/teacher/dashboard', requireTeacher, async (_req: AuthRequest, res: Response) => {
    try {
      const today = getTodayIST();
      const currentMonth = getCurrentMonthIST();

      const allStudents = await db.select().from(students).where(eq(students.active, true));
      const c9 = allStudents.filter((s) => s.classLevel === 'Class 9');
      const c10 = allStudents.filter((s) => s.classLevel === 'Class 10');

      const todayAtt = await db.select().from(attendance).where(eq(attendance.date, today));
      const presentCount = todayAtt.filter((a) => a.status === 'Present').length;
      const absentCount = todayAtt.filter((a) => a.status === 'Absent').length;
      const c9Present = todayAtt.filter((a) => a.classLevel === 'Class 9' && a.status === 'Present').length;
      const c9Absent = todayAtt.filter((a) => a.classLevel === 'Class 9' && a.status === 'Absent').length;
      const c10Present = todayAtt.filter((a) => a.classLevel === 'Class 10' && a.status === 'Present').length;
      const c10Absent = todayAtt.filter((a) => a.classLevel === 'Class 10' && a.status === 'Absent').length;

      const feeSummaries = await computeFeeSummaries(currentMonth);
      const totalExpected = feeSummaries.reduce((acc, f) => acc + f.totalFee, 0);
      const totalCollected = feeSummaries.reduce((acc, f) => acc + f.amountPaid, 0);
      const pendingFees = feeSummaries.reduce((acc, f) => acc + f.remainingBalance, 0);

      const c9Fees = feeSummaries.filter((f) => f.classLevel === 'Class 9');
      const c10Fees = feeSummaries.filter((f) => f.classLevel === 'Class 10');

      const noteCounts = await db
        .select({ classLevel: studyNotes.classLevel, count: sql<number>`count(*)::int` })
        .from(studyNotes)
        .groupBy(studyNotes.classLevel);
      const c9Notes = noteCounts.find((n) => n.classLevel === 'Class 9')?.count ?? 0;
      const c10Notes = noteCounts.find((n) => n.classLevel === 'Class 10')?.count ?? 0;

      const examCounts = await db
        .select({ classLevel: exams.classLevel, count: sql<number>`count(*)::int` })
        .from(exams)
        .groupBy(exams.classLevel);
      const c9Exams = examCounts.find((n) => n.classLevel === 'Class 9')?.count ?? 0;
      const c10Exams = examCounts.find((n) => n.classLevel === 'Class 10')?.count ?? 0;

      // 6-month income trend
      const recentMonths = getRecentMonths(currentMonth, 6);
      const paymentTrendRows = await db
        .select({
          billingMonth: feePayments.billingMonth,
          total: sql<number>`coalesce(sum(${feePayments.amount}), 0)::int`,
        })
        .from(feePayments)
        .where(inArray(feePayments.billingMonth, recentMonths))
        .groupBy(feePayments.billingMonth);
      const payTrendMap = new Map(paymentTrendRows.map((r) => [r.billingMonth, r.total]));
      const monthlyTrend = recentMonths.map((m) => ({
        month: m,
        label: new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' }).format(
          new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 15)),
        ),
        collected: payTrendMap.get(m) ?? 0,
        expected: totalExpected,
      }));

      // 7-day attendance trend
      const recentDates = getRecentDates(today, 7);
      const attTrendRows = await db
        .select({
          date: attendance.date,
          status: attendance.status,
          count: sql<number>`count(*)::int`,
        })
        .from(attendance)
        .where(inArray(attendance.date, recentDates))
        .groupBy(attendance.date, attendance.status);
      const attendanceTrend = recentDates.map((d) => {
        const p = attTrendRows.find((r) => r.date === d && r.status === 'Present')?.count ?? 0;
        const a = attTrendRows.find((r) => r.date === d && r.status === 'Absent')?.count ?? 0;
        return {
          date: d,
          label: d.slice(5),
          present: p,
          absent: a,
        };
      });

      const logs = await db
        .select()
        .from(activityLogs)
        .where(eq(activityLogs.actorRole, 'student'))
        .orderBy(desc(activityLogs.createdAt))
        .limit(15);

      const catalog = await getCenterCatalog();
      const subjectCounts: Record<string, { total: number; class9: number; class10: number; presentToday: number }> = {};
      for (const subj of catalog.subjects) {
        subjectCounts[subj] = {
          total: allStudents.filter((s) => s.subjects.includes(subj)).length,
          class9: c9.filter((s) => s.subjects.includes(subj)).length,
          class10: c10.filter((s) => s.subjects.includes(subj)).length,
          presentToday: todayAtt.filter((a) => a.subject === subj && a.status === 'Present').length,
        };
      }

      res.json({
        today,
        currentMonth,
        totalStudents: allStudents.length,
        class9Students: c9.length,
        class10Students: c10.length,
        todayAttendance: {
          present: presentCount,
          absent: absentCount,
          unmarked: Math.max(0, allStudents.length - presentCount - absentCount),
          total: allStudents.length,
          rate: allStudents.length > 0 ? Math.round((presentCount / allStudents.length) * 100) : 0,
        },
        monthlyFees: {
          totalExpected,
          totalCollected,
          pendingFees,
          paidCount: feeSummaries.filter((f) => f.status === 'Paid').length,
          partialCount: feeSummaries.filter((f) => f.status === 'Partial').length,
          pendingCount: feeSummaries.filter((f) => f.status === 'Pending').length,
          dueCycleStudents: feeSummaries.filter((f) => f.completedCycles > 0 && f.cycleDueBalance > 0).length,
        },
        classBreakdown: {
          class9: {
            students: c9.length,
            presentToday: c9Present,
            absentToday: c9Absent,
            collected: c9Fees.reduce((s, f) => s + f.amountPaid, 0),
            pending: c9Fees.reduce((s, f) => s + f.remainingBalance, 0),
            notes: c9Notes,
            exams: c9Exams,
          },
          class10: {
            students: c10.length,
            presentToday: c10Present,
            absentToday: c10Absent,
            collected: c10Fees.reduce((s, f) => s + f.amountPaid, 0),
            pending: c10Fees.reduce((s, f) => s + f.remainingBalance, 0),
            notes: c10Notes,
            exams: c10Exams,
          },
        },
        subjectCounts,
        monthlyTrend,
        attendanceTrend,
        recentActivities: logs.map((l) => ({
          id: l.id,
          actorRole: l.actorRole as 'teacher' | 'student',
          actorName: l.actorName,
          action: l.action,
          details: l.details,
          classLevel: l.classLevel,
          createdAt: l.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      console.error('Teacher dashboard error:', err);
      res.status(500).json({ error: 'Failed to load dashboard data.' });
    }
  });

  // ---------------- TEACHER: STUDENT MANAGEMENT ----------------
  app.get('/api/teacher/students', requireTeacher, async (req: AuthRequest, res: Response) => {
    try {
      const classParam = typeof req.query.classLevel === 'string' ? req.query.classLevel.trim() : '';
      const rawSubject = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';
      const subjectParam = rawSubject && rawSubject !== 'all' ? rawSubject : '';
      const searchParam = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

      const rows = await db
        .select()
        .from(students)
        .where(classParam && classParam !== 'all' ? eq(students.classLevel, classParam) : undefined)
        .orderBy(students.classLevel, desc(students.id));

      const activeRows = rows.filter((s) => s.active);
      const catalog = await getCenterCatalog();
      const scheduleMap = await getStudentScheduleMap();
      const subjectFeesMap = await getStudentSubjectFeesMap();
      const bySubject: Record<string, number> = {};
      for (const subj of catalog.subjects) {
        bySubject[subj] = activeRows.filter((s) => s.subjects.includes(subj)).length;
      }
      const counts = {
        total: activeRows.length,
        class9: activeRows.filter((s) => s.classLevel === 'Class 9').length,
        class10: activeRows.filter((s) => s.classLevel === 'Class 10').length,
        bySubject,
      };

      const subjectFiltered = subjectParam ? rows.filter((s) => s.subjects.includes(subjectParam)) : rows;

      const filtered = searchParam
        ? subjectFiltered.filter(
            (s) =>
              s.fullName.toLowerCase().includes(searchParam) ||
              s.studentCode.toLowerCase().includes(searchParam) ||
              s.fatherName.toLowerCase().includes(searchParam) ||
              s.phone.toLowerCase().includes(searchParam) ||
              s.username.toLowerCase().includes(searchParam) ||
              (scheduleMap.get(s.id)?.batchName ?? '').toLowerCase().includes(searchParam),
          )
        : subjectFiltered;

      res.json({
        students: filtered.map((s) => {
          const sched = scheduleMap.get(s.id);
          const rawSf = subjectFeesMap.get(s.id);
          const normalizedSf = rawSf ? normalizeSubjectFees(s.subjects, rawSf) : undefined;
          return {
            ...stripStudentSecrets(s),
            subjectFees: normalizedSf && Object.keys(normalizedSf).length > 0 ? normalizedSf : undefined,
            batchName: sched?.batchName ?? null,
            classDays: sched?.classDays ?? null,
            classTime: sched?.classTime ?? null,
          };
        }),
        counts,
      });
    } catch (err) {
      console.error('List students error:', err);
      res.status(500).json({ error: 'Failed to load students.' });
    }
  });

  app.post('/api/teacher/students', requireTeacher, async (req: AuthRequest, res: Response) => {
    const parsed = createStudentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid student details.' });
      return;
    }

    const d = parsed.data;
    const normalizedSubjectFees = d.subjectFees ? normalizeSubjectFees(d.subjects, d.subjectFees) : {};
    const hasSubjectFees = Object.keys(normalizedSubjectFees).length > 0;
    const effectiveMonthlyFee = hasSubjectFees ? sumSubjectFees(normalizedSubjectFees) : d.monthlyFee;
    const initAmount = d.initialPaymentAmount ?? 0;
    if (effectiveMonthlyFee > 0 && initAmount <= 0) {
      res.status(400).json({
        error: '1st cycle payment is compulsory during student registration. Enter the amount received (Cycle #1 fee).',
      });
      return;
    }

    try {
      const studentCode = d.studentCode || (await generateNextStudentCode(d.classLevel));
      const username = d.username || (await generateUniqueUsername(d.fullName, d.classLevel));
      const rawPassword = d.password || generateRandomPassword(8);
      const passwordHash = hashPassword(rawPassword);
      const joiningDate = d.joiningDate || getTodayIST();
      const billingMonth = joiningDate.slice(0, 7);
      const paymentDate = d.initialPaymentDate || joiningDate;

      const inserted = await db
        .insert(students)
        .values({
          studentCode,
          fullName: d.fullName,
          fatherName: d.fatherName,
          phone: d.phone,
          classLevel: d.classLevel,
          subjects: d.subjects,
          joiningDate,
          monthlyFee: effectiveMonthlyFee,
          username,
          passwordHash,
          active: true,
        })
        .returning();

      const created = inserted[0];
      const savedSubjectFees = hasSubjectFees
        ? await upsertStudentSubjectFees(created.id, normalizedSubjectFees)
        : {};
      const schedule = await upsertStudentSchedule(created.id, {
        batchName: d.batchName,
        classDays: d.classDays,
        classTime: d.classTime,
      });

      const feeBreakdownText = hasSubjectFees
        ? d.subjects.map((s) => `${s}: ₹${savedSubjectFees[s] ?? 0}`).join(', ')
        : '';

      let receipt = null;
      if (initAmount > 0) {
        const receiptNo = `DTC-${billingMonth.replace('-', '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        const remarks = d.initialPaymentRemarks?.trim() || 'Compulsory 1st Cycle Registration Payment';
        const [payRow] = await db
          .insert(feePayments)
          .values({
            studentId: created.id,
            classLevel: created.classLevel,
            billingMonth,
            amount: initAmount,
            paymentDate,
            paymentMethod: d.initialPaymentMethod ?? 'Cash',
            receiptNo,
            remarks,
            recordedByTeacherId: req.teacher!.id,
          })
          .returning();

        const effectiveTotalFee = Math.max(effectiveMonthlyFee, initAmount);
        await db
          .insert(monthlyFeeBills)
          .values({
            studentId: created.id,
            billingMonth,
            totalFee: effectiveMonthlyFee > 0 ? effectiveMonthlyFee : effectiveTotalFee,
          })
          .onConflictDoNothing();

        const remaining = Math.max(0, effectiveMonthlyFee - initAmount);
        receipt = {
          receiptNo: payRow.receiptNo,
          paymentId: payRow.id,
          paymentDate: payRow.paymentDate,
          paymentMethod: payRow.paymentMethod,
          billingMonth: payRow.billingMonth,
          amountPaid: payRow.amount,
          remarks: payRow.remarks,
          recordedAt: payRow.createdAt.toISOString(),
          student: {
            id: created.id,
            studentCode: created.studentCode,
            fullName: created.fullName,
            fatherName: created.fatherName,
            phone: created.phone,
            classLevel: created.classLevel,
            subjects: created.subjects,
            subjectFees: hasSubjectFees ? savedSubjectFees : undefined,
            joiningDate: created.joiningDate,
            feePerCycle: created.monthlyFee,
          },
          billing: {
            totalFee: effectiveMonthlyFee,
            monthAmountPaid: initAmount,
            remainingBalance: remaining,
            status: remaining === 0 ? ('Paid' as const) : ('Partial' as const),
            totalPresentDaysSinceAdmission: 0,
            completedCycles: 0,
            currentCycleDays: 0,
            cycleDueBalance: 0,
          },
        };
      }

      const scheduleSummary = [schedule.batchName, schedule.classDays, schedule.classTime].filter(Boolean).join(' · ');
      await createNotification({
        recipientType: 'student',
        studentId: created.id,
        category: 'announcement',
        title: 'Welcome to Dhanush Tuition Center',
        message: `Your student account (${created.studentCode}) for ${created.classLevel} is active. Subjects: ${created.subjects.join(', ')}.${feeBreakdownText ? ` Fees/12d: ${feeBreakdownText} (Total ₹${effectiveMonthlyFee}).` : ''}${scheduleSummary ? ` Schedule: ${scheduleSummary}.` : ''}${initAmount > 0 ? ` 1st Cycle fee ₹${initAmount} received.` : ''}`,
      });
      await logActivity(
        'teacher',
        req.teacher!.name,
        'Added Student',
        `${created.fullName} (${created.studentCode})${initAmount > 0 ? ` · 1st cycle paid ₹${initAmount}` : ''}`,
        created.classLevel,
      );

      res.status(201).json({
        student: {
          ...stripStudentSecrets(created),
          subjectFees: hasSubjectFees ? savedSubjectFees : undefined,
          ...schedule,
        },
        generatedCredentials: {
          username,
          password: rawPassword,
        },
        receipt,
      });
    } catch (err: unknown) {
      const pgCode = (err as { code?: string; cause?: { code?: string } })?.code ?? (err as { cause?: { code?: string } })?.cause?.code;
      if (pgCode === '23505') {
        res.status(409).json({ error: 'A student with this Student ID or Username already exists.' });
        return;
      }
      console.error('Create student error:', err);
      res.status(500).json({ error: 'Failed to create student.' });
    }
  });

  app.put('/api/teacher/students/:id', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }
    const parsed = updateStudentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload.' });
      return;
    }

    try {
      const { batchName, classDays, classTime, subjectFees, ...studentPatch } = parsed.data;
      const existingFound = await db.select().from(students).where(eq(students.id, id)).limit(1);
      if (!existingFound[0]) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }
      const nextSubjects = studentPatch.subjects ?? existingFound[0].subjects;
      const existingSfMap = await getStudentSubjectFeesMap();
      let savedSubjectFees = existingSfMap.get(id);

      if (subjectFees !== undefined) {
        const normalized = normalizeSubjectFees(nextSubjects, subjectFees);
        if (Object.keys(normalized).length > 0) {
          savedSubjectFees = await upsertStudentSubjectFees(id, normalized);
          studentPatch.monthlyFee = sumSubjectFees(savedSubjectFees);
        } else {
          await deleteStudentSubjectFees(id);
          savedSubjectFees = undefined;
        }
      } else if (studentPatch.subjects !== undefined && savedSubjectFees) {
        const pruned = normalizeSubjectFees(nextSubjects, savedSubjectFees);
        if (Object.keys(pruned).length > 0) {
          savedSubjectFees = await upsertStudentSubjectFees(id, pruned);
          if (studentPatch.monthlyFee === undefined) {
            studentPatch.monthlyFee = sumSubjectFees(savedSubjectFees);
          }
        } else {
          await deleteStudentSubjectFees(id);
          savedSubjectFees = undefined;
        }
      }

      let updatedRow = existingFound[0];
      if (Object.keys(studentPatch).length > 0) {
        const updated = await db
          .update(students)
          .set({ ...studentPatch, updatedAt: new Date() })
          .where(eq(students.id, id))
          .returning();
        updatedRow = updated[0];
      }

      const scheduleProvided = batchName !== undefined || classDays !== undefined || classTime !== undefined;
      let schedule;
      if (scheduleProvided) {
        const existingMap = await getStudentScheduleMap();
        const prev = existingMap.get(id);
        schedule = await upsertStudentSchedule(id, {
          batchName: batchName !== undefined ? batchName : prev?.batchName,
          classDays: classDays !== undefined ? classDays : prev?.classDays,
          classTime: classTime !== undefined ? classTime : prev?.classTime,
        });
      } else {
        const existingMap = await getStudentScheduleMap();
        schedule = existingMap.get(id) ?? { batchName: null, classDays: null, classTime: null };
      }

      if (parsed.data.active === false) {
        await db.delete(studentSessions).where(eq(studentSessions.studentId, id));
      }

      await logActivity('teacher', req.teacher!.name, 'Updated Student', `${updatedRow.fullName} (${updatedRow.studentCode})`, updatedRow.classLevel);
      res.json({
        student: {
          ...stripStudentSecrets(updatedRow),
          subjectFees: savedSubjectFees && Object.keys(savedSubjectFees).length > 0 ? savedSubjectFees : undefined,
          ...schedule,
        },
      });
    } catch (err: unknown) {
      const pgCode = (err as { code?: string; cause?: { code?: string } })?.code ?? (err as { cause?: { code?: string } })?.cause?.code;
      if (pgCode === '23505') {
        res.status(409).json({ error: 'That username is already in use by another student.' });
        return;
      }
      console.error('Update student error:', err);
      res.status(500).json({ error: 'Failed to update student.' });
    }
  });

  app.post('/api/teacher/students/:id/reset-password', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Password must be at least 6 characters.' });
      return;
    }

    try {
      const rawPassword = parsed.data.password || generateRandomPassword(8);
      const passwordHash = hashPassword(rawPassword);

      const updated = await db
        .update(students)
        .set({ passwordHash, updatedAt: new Date() })
        .where(eq(students.id, id))
        .returning();

      if (!updated[0]) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      // Revoke existing sessions
      await db.delete(studentSessions).where(eq(studentSessions.studentId, id));
      await logActivity('teacher', req.teacher!.name, 'Reset Password', `Reset credentials for ${updated[0].fullName}`, updated[0].classLevel);

      res.json({ username: updated[0].username, password: rawPassword });
    } catch (err) {
      console.error('Reset password error:', err);
      res.status(500).json({ error: 'Failed to reset password.' });
    }
  });

  app.get('/api/teacher/students/:id/full-profile', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }

    try {
      const [studentRow] = await db.select().from(students).where(eq(students.id, id)).limit(1);
      if (!studentRow) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      const currentMonth = getCurrentMonthIST();
      const [scheduleMap, subjectFeesMap, feeList, allAttRows, studentSubs] = await Promise.all([
        getStudentScheduleMap(),
        getStudentSubjectFeesMap(),
        computeFeeSummaries(currentMonth, undefined, id),
        db
          .select()
          .from(attendance)
          .where(eq(attendance.studentId, id))
          .orderBy(desc(attendance.date), desc(attendance.id)),
        db
          .select({
            examId: examSubmissions.examId,
            title: exams.title,
            subject: exams.subject,
            examType: exams.examType,
            totalMarks: exams.totalMarks,
            passingMarks: exams.passingMarks,
            totalScore: examSubmissions.totalScore,
            gradingStatus: examSubmissions.gradingStatus,
            teacherFeedback: examSubmissions.teacherFeedback,
            submittedAt: examSubmissions.submittedAt,
          })
          .from(examSubmissions)
          .innerJoin(exams, eq(examSubmissions.examId, exams.id))
          .where(eq(examSubmissions.studentId, id))
          .orderBy(desc(examSubmissions.submittedAt)),
      ]);

      const sched = scheduleMap.get(id);
      const sFees = subjectFeesMap.get(id);

      const eligibleAtt = allAttRows.filter((a) => !studentRow.joiningDate || a.date >= studentRow.joiningDate);
      const overallPresent = eligibleAtt.filter((a) => a.status === 'Present').length;
      const overallAbsent = eligibleAtt.filter((a) => a.status === 'Absent').length;
      const overallTotal = overallPresent + overallAbsent;
      const overallPercent = overallTotal > 0 ? Math.round((overallPresent / overallTotal) * 100) : 0;

      const monthAtt = eligibleAtt.filter((a) => a.date.startsWith(currentMonth));
      const monthPresent = monthAtt.filter((a) => a.status === 'Present').length;
      const monthAbsent = monthAtt.filter((a) => a.status === 'Absent').length;
      const monthTotal = monthPresent + monthAbsent;
      const monthPercent = monthTotal > 0 ? Math.round((monthPresent / monthTotal) * 100) : 0;

      // 6-month attendance trend for graph
      const recentMonths = getRecentMonths(currentMonth, 6);
      const monthlyTrend = recentMonths.map((m) => {
        const mRows = eligibleAtt.filter((a) => a.date.startsWith(m));
        const present = mRows.filter((a) => a.status === 'Present').length;
        const absent = mRows.filter((a) => a.status === 'Absent').length;
        const total = present + absent;
        const label = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' }).format(
          new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 15)),
        );
        return {
          month: m,
          label,
          present,
          absent,
          percent: total > 0 ? Math.round((present / total) * 100) : 0,
        };
      });

      const subjSet = Array.from(
        new Set([
          ...(studentRow.subjects ?? []),
          ...eligibleAtt.map((a) => a.subject).filter((s) => s !== 'All Subjects'),
        ]),
      );
      const subjectBreakdown = subjSet.map((subj) => {
        const rows = eligibleAtt.filter((a) => a.subject === subj || a.subject === 'All Subjects');
        const present = rows.filter((a) => a.status === 'Present').length;
        const absent = rows.filter((a) => a.status === 'Absent').length;
        const total = present + absent;
        return {
          subject: subj,
          present,
          absent,
          total,
          percent: total > 0 ? Math.round((present / total) * 100) : 0,
        };
      });

      // Exam ranks per exam & overall class rank
      const gradeFor = (pct: number) => {
        if (pct >= 90) return 'A+';
        if (pct >= 80) return 'A';
        if (pct >= 70) return 'B+';
        if (pct >= 60) return 'B';
        if (pct >= 50) return 'C';
        if (pct >= 35) return 'D';
        return 'F';
      };

      const examIds = studentSubs.map((s) => s.examId);
      const rankByExam = new Map<number, { rank: number; total: number }>();
      if (examIds.length > 0) {
        const peerSubs = await db
          .select({
            examId: examSubmissions.examId,
            studentId: examSubmissions.studentId,
            totalScore: examSubmissions.totalScore,
            submittedAt: examSubmissions.submittedAt,
          })
          .from(examSubmissions)
          .where(inArray(examSubmissions.examId, examIds));

        for (const eid of examIds) {
          const peers = peerSubs
            .filter((p) => p.examId === eid)
            .sort((a, b) => {
              if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
              return a.submittedAt.getTime() - b.submittedAt.getTime();
            });
          const idx = peers.findIndex((p) => p.studentId === id);
          if (idx >= 0) rankByExam.set(eid, { rank: idx + 1, total: peers.length });
        }
      }

      // Compute overall class rank
      const classExams = await db
        .select({ id: exams.id, totalMarks: exams.totalMarks })
        .from(exams)
        .where(eq(exams.classLevel, studentRow.classLevel));
      let classRank: number | null = null;
      let classTotalStudents: number | null = null;
      if (classExams.length > 0) {
        const classExamIds = classExams.map((e) => e.id);
        const marksMap = new Map(classExams.map((e) => [e.id, e.totalMarks]));
        const allClassSubs = await db
          .select({
            examId: examSubmissions.examId,
            studentId: examSubmissions.studentId,
            totalScore: examSubmissions.totalScore,
          })
          .from(examSubmissions)
          .innerJoin(students, eq(examSubmissions.studentId, students.id))
          .where(and(inArray(examSubmissions.examId, classExamIds), eq(students.active, true)));
        const agg = new Map<number, { scored: number; max: number }>();
        for (const sub of allClassSubs) {
          const prev = agg.get(sub.studentId) ?? { scored: 0, max: 0 };
          prev.scored += sub.totalScore;
          prev.max += marksMap.get(sub.examId) ?? 0;
          agg.set(sub.studentId, prev);
        }
        const ranked = Array.from(agg.entries())
          .map(([sid, v]) => ({ sid, pct: v.max > 0 ? v.scored / v.max : 0, scored: v.scored }))
          .sort((a, b) => (b.pct !== a.pct ? b.pct - a.pct : b.scored - a.scored));
        classTotalStudents = ranked.length || null;
        const myIdx = ranked.findIndex((r) => r.sid === id);
        if (myIdx >= 0) classRank = myIdx + 1;
      }

      const examItems = studentSubs.map((s) => {
        const pct = s.totalMarks > 0 ? Math.round((s.totalScore / s.totalMarks) * 100) : 0;
        const rk = rankByExam.get(s.examId);
        return {
          examId: s.examId,
          title: s.title,
          subject: s.subject,
          examType: s.examType as 'MCQ Quiz' | 'Full Marks Exam' | 'Class Test',
          date: s.submittedAt.toISOString(),
          totalMarks: s.totalMarks,
          passingMarks: s.passingMarks,
          scoredMarks: s.totalScore,
          percentage: pct,
          grade: gradeFor(pct),
          gradingStatus: s.gradingStatus as 'graded' | 'pending_review',
          rank: rk?.rank ?? null,
          totalParticipants: rk?.total ?? null,
          teacherFeedback: s.teacherFeedback,
        };
      });

      const totalMarksPossible = examItems.reduce((sum, e) => sum + e.totalMarks, 0);
      const totalMarksScored = examItems.reduce((sum, e) => sum + e.scoredMarks, 0);
      const averagePercent =
        totalMarksPossible > 0 ? Math.round((totalMarksScored / totalMarksPossible) * 100) : 0;

      res.json({
        profile: {
          student: {
            id: studentRow.id,
            studentCode: studentRow.studentCode,
            fullName: studentRow.fullName,
            fatherName: studentRow.fatherName,
            phone: studentRow.phone,
            classLevel: studentRow.classLevel,
            subjects: studentRow.subjects ?? [],
            joiningDate: studentRow.joiningDate,
            monthlyFee: studentRow.monthlyFee,
            subjectFees: sFees,
            username: studentRow.username,
            active: studentRow.active,
            batchName: sched?.batchName ?? null,
            classDays: sched?.classDays ?? null,
            classTime: sched?.classTime ?? null,
            createdAt: studentRow.createdAt.toISOString(),
          },
          attendance: {
            overallPresent,
            overallAbsent,
            overallTotal,
            overallPercent,
            currentMonth,
            monthPresent,
            monthAbsent,
            monthTotal,
            monthPercent,
            monthlyTrend,
            subjectBreakdown,
            recentHistory: allAttRows.slice(0, 40).map((a) => ({
              id: a.id,
              studentId: a.studentId,
              classLevel: a.classLevel,
              subject: a.subject,
              date: a.date,
              status: a.status as 'Present' | 'Absent',
              markedBy: a.markedBy as 'student' | 'teacher',
              markedAt: a.markedAt.toISOString(),
              note: a.note,
            })),
          },
          fees: feeList[0] ?? null,
          exams: {
            totalTaken: examItems.length,
            totalMarksPossible,
            totalMarksScored,
            averagePercent,
            overallGrade: examItems.length > 0 ? gradeFor(averagePercent) : 'N/A',
            classRank,
            classTotalStudents,
            items: examItems,
          },
        },
      });
    } catch (err) {
      console.error('Full student profile error:', err);
      res.status(500).json({ error: 'Failed to load full student details.' });
    }
  });

  app.delete('/api/teacher/students/:id', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }
    try {
      const deleted = await db.delete(students).where(eq(students.id, id)).returning();
      if (!deleted[0]) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }
      await deleteStudentSchedule(id);
      await deleteStudentSubjectFees(id);
      await logActivity('teacher', req.teacher!.name, 'Removed Student', `${deleted[0].fullName} (${deleted[0].studentCode})`, deleted[0].classLevel);
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete student error:', err);
      res.status(500).json({ error: 'Failed to delete student.' });
    }
  });

  // ---------------- TEACHER: SUBJECT-WISE ATTENDANCE ----------------
  app.get('/api/teacher/attendance', requireTeacher, async (req: AuthRequest, res: Response) => {
    const date = typeof req.query.date === 'string' && dateSchema.safeParse(req.query.date).success ? req.query.date : getTodayIST();
    const rawClass = typeof req.query.classLevel === 'string' ? req.query.classLevel.trim() : '';
    const classParam = rawClass && rawClass !== 'all' ? rawClass : undefined;
    const rawSub = typeof req.query.subject === 'string' ? req.query.subject.trim() : 'Mathematics';
    const subjectParam = attendanceSubjectEnum.safeParse(rawSub).success ? rawSub : 'Mathematics';

    try {
      const allActiveStudents = await db
        .select()
        .from(students)
        .where(classParam ? and(eq(students.active, true), eq(students.classLevel, classParam)) : eq(students.active, true))
        .orderBy(students.classLevel, students.fullName);

      const catalog = await getCenterCatalog();
      const enrollmentCounts: Record<string, number> = {
        all: allActiveStudents.length,
      };
      for (const subj of catalog.subjects) {
        enrollmentCounts[subj] = allActiveStudents.filter((s) => s.subjects.includes(subj)).length;
      }

      // Strictly show only students admitted/enrolled in the selected subject
      const studentRows =
        subjectParam === 'All Subjects'
          ? allActiveStudents
          : allActiveStudents.filter((s) => s.subjects.includes(subjectParam));

      const scheduleMap = await getStudentScheduleMap();
      const attConds = [eq(attendance.date, date), eq(attendance.subject, subjectParam)];
      if (classParam) attConds.push(eq(attendance.classLevel, classParam));

      const attRows = await db.select().from(attendance).where(and(...attConds));
      const attMap = new Map(attRows.map((a) => [a.studentId, a]));

      const batchSet = new Set<string>();
      const timingSet = new Set<string>();

      const items = studentRows.map((s) => {
        const a = attMap.get(s.id);
        const sched = scheduleMap.get(s.id);
        const batchName = sched?.batchName?.trim() || null;
        const classDays = sched?.classDays?.trim() || null;
        const classTime = sched?.classTime?.trim() || null;
        if (batchName) batchSet.add(batchName);
        if (classTime) timingSet.add(classTime);
        const isScheduledOnDate = isStudentScheduledOnDate(classDays, date);
        const hasJoinedByDate = !s.joiningDate || s.joiningDate <= date;
        return {
          studentId: s.id,
          studentCode: s.studentCode,
          fullName: s.fullName,
          fatherName: s.fatherName,
          classLevel: s.classLevel,
          subjects: s.subjects,
          subject: subjectParam,
          joiningDate: s.joiningDate,
          batchName,
          classDays,
          classTime,
          isScheduledOnDate,
          hasJoinedByDate,
          record: a
            ? {
                id: a.id,
                studentId: a.studentId,
                classLevel: a.classLevel,
                subject: a.subject,
                date: a.date,
                status: a.status,
                markedBy: a.markedBy,
                markedAt: a.markedAt.toISOString(),
                note: a.note,
              }
            : null,
        };
      });

      const batches = Array.from(batchSet).sort((a, b) => a.localeCompare(b));
      const timings = Array.from(timingSet).sort((a, b) => a.localeCompare(b));
      const weekday = getWeekdayInfo(date);

      res.json({ date, weekday, subject: subjectParam, enrollmentCounts, batches, timings, items });
    } catch (err) {
      console.error('Fetch attendance error:', err);
      res.status(500).json({ error: 'Failed to load attendance.' });
    }
  });

  // Smart Attendance Dashboard Summary (Separate Class 9 & Class 10 + overall)
  app.get('/api/teacher/attendance/dashboard', requireTeacher, async (req: AuthRequest, res: Response) => {
    const date = typeof req.query.date === 'string' && dateSchema.safeParse(req.query.date).success ? req.query.date : getTodayIST();
    try {
      const summary = await getAttendanceDashboard(date);
      res.json(summary);
    } catch (err) {
      console.error('Attendance dashboard error:', err);
      res.status(500).json({ error: 'Failed to load attendance dashboard summary.' });
    }
  });

  // Attendance Edit History (Audit Log)
  app.get('/api/teacher/attendance/history', requireTeacher, async (req: AuthRequest, res: Response) => {
    try {
      const studentIdRaw = typeof req.query.studentId === 'string' ? Number(req.query.studentId) : undefined;
      const history = await getAttendanceHistory({
        studentId: studentIdRaw && Number.isInteger(studentIdRaw) ? studentIdRaw : undefined,
        classLevel: typeof req.query.classLevel === 'string' ? req.query.classLevel.trim() : undefined,
        subject: typeof req.query.subject === 'string' ? req.query.subject.trim() : undefined,
        date: typeof req.query.date === 'string' ? req.query.date.trim() : undefined,
        month: typeof req.query.month === 'string' ? req.query.month.trim() : undefined,
        action: typeof req.query.action === 'string' ? req.query.action.trim() : undefined,
        limit: typeof req.query.limit === 'string' ? Number(req.query.limit) : 150,
      });
      res.json({ history });
    } catch (err) {
      console.error('Attendance history error:', err);
      res.status(500).json({ error: 'Failed to load attendance edit history.' });
    }
  });

  // Yearly Attendance Report (calculated from admission date & enrolled subjects)
  app.get('/api/teacher/attendance/yearly', requireTeacher, async (req: AuthRequest, res: Response) => {
    const year = typeof req.query.year === 'string' && /^\d{4}$/.test(req.query.year) ? req.query.year : getTodayIST().slice(0, 4);
    const classLevel = typeof req.query.classLevel === 'string' ? req.query.classLevel.trim() : undefined;
    const subject = typeof req.query.subject === 'string' ? req.query.subject.trim() : undefined;
    try {
      const data = await getYearlyAttendance({ year, classLevel, subject });
      res.json(data);
    } catch (err) {
      console.error('Yearly attendance error:', err);
      res.status(500).json({ error: 'Failed to load yearly attendance report.' });
    }
  });

  // Absent Students List
  app.get('/api/teacher/attendance/absent', requireTeacher, async (req: AuthRequest, res: Response) => {
    const date = typeof req.query.date === 'string' && dateSchema.safeParse(req.query.date).success ? req.query.date : undefined;
    const month = typeof req.query.month === 'string' && monthSchema.safeParse(req.query.month).success ? req.query.month : undefined;
    const classLevel = typeof req.query.classLevel === 'string' ? req.query.classLevel.trim() : undefined;
    const subject = typeof req.query.subject === 'string' ? req.query.subject.trim() : undefined;
    try {
      const entries = await getAbsentStudents({
        date,
        month: !date ? (month ?? getCurrentMonthIST()) : undefined,
        classLevel,
        subject,
      });
      res.json({ entries });
    } catch (err) {
      console.error('Absent students error:', err);
      res.status(500).json({ error: 'Failed to load absent students list.' });
    }
  });

  // Mark attendance (with duplicate prevention + audit history logging)
  app.post('/api/teacher/attendance', requireTeacher, async (req: AuthRequest, res: Response) => {
    const parsed = markAttendanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid attendance input.' });
      return;
    }

    const { studentId, subject, status, note, preventDuplicate, reason } = parsed.data;
    const date = parsed.data.date || getTodayIST();

    try {
      const stuRows = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
      const student = stuRows[0];
      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }
      if (subject !== 'All Subjects' && !student.subjects.includes(subject)) {
        res.status(400).json({ error: `${student.fullName} is not enrolled in ${subject}.` });
        return;
      }

      const existingRows = await db
        .select()
        .from(attendance)
        .where(and(eq(attendance.studentId, studentId), eq(attendance.date, date), eq(attendance.subject, subject)))
        .limit(1);
      const existing = existingRows[0] ?? null;

      if (existing && preventDuplicate) {
        res.status(409).json({
          duplicate: true,
          error: `Attendance already marked for ${student.fullName} (${subject} on ${date}) as ${existing.status}. Use Edit to update it.`,
          existingRecord: { ...existing, markedAt: existing.markedAt.toISOString() },
        });
        return;
      }

      const upserted = await db
        .insert(attendance)
        .values({
          studentId,
          classLevel: student.classLevel,
          subject,
          date,
          status,
          markedBy: 'teacher',
          markedAt: new Date(),
          note: note ?? null,
        })
        .onConflictDoUpdate({
          target: [attendance.studentId, attendance.date, attendance.subject],
          set: {
            status,
            markedBy: 'teacher',
            markedAt: new Date(),
            note: note !== undefined ? note : existing?.note ?? null,
          },
        })
        .returning();

      const saved = upserted[0];
      const historyAction = existing ? 'edited' : 'marked';
      await recordAttendanceHistory({
        attendanceId: saved.id,
        studentId: student.id,
        studentCode: student.studentCode,
        studentName: student.fullName,
        classLevel: student.classLevel,
        subject,
        date,
        action: historyAction,
        previousStatus: existing?.status ?? null,
        newStatus: status,
        previousNote: existing?.note ?? null,
        newNote: saved.note ?? null,
        reason: reason ?? (existing ? 'Updated from daily register' : null),
        editedByName: req.teacher!.name,
      }).catch((hErr) => console.error('History log failed:', hErr));

      await createNotification({
        recipientType: 'student',
        studentId: student.id,
        category: 'attendance',
        title: `${subject} Attendance: ${status} (${date})`,
        message: existing
          ? `Teacher updated your ${subject} attendance for ${date} from ${existing.status} to ${status}.`
          : `Teacher marked your ${subject} attendance for ${date} as ${status}.`,
      });
      if (status === 'Present') {
        await checkAndNotify12DayCycle(student);
      }
      await logActivity(
        'teacher',
        req.teacher!.name,
        existing ? 'Edited Attendance' : 'Marked Attendance',
        `${student.fullName} · ${subject}: ${existing ? `${existing.status} → ${status}` : status} (${date})`,
        student.classLevel,
      );

      res.json({
        action: historyAction,
        record: { ...saved, markedAt: saved.markedAt.toISOString() },
      });
    } catch (err) {
      console.error('Mark attendance error:', err);
      res.status(500).json({ error: 'Failed to save attendance.' });
    }
  });

  // Edit existing attendance record (Teacher/Admin only, saves full edit history)
  app.put('/api/teacher/attendance/:id', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid attendance record ID.' });
      return;
    }
    const parsed = editAttendanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid edit payload.' });
      return;
    }

    try {
      const existingRows = await db.select().from(attendance).where(eq(attendance.id, id)).limit(1);
      const existing = existingRows[0];
      if (!existing) {
        res.status(404).json({ error: 'Attendance record not found.' });
        return;
      }

      const stuRows = await db.select().from(students).where(eq(students.id, existing.studentId)).limit(1);
      const student = stuRows[0];
      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      const nextNote = parsed.data.note !== undefined ? parsed.data.note : existing.note;
      const updatedRows = await db
        .update(attendance)
        .set({
          status: parsed.data.status,
          note: nextNote,
          markedBy: 'teacher',
          markedAt: new Date(),
        })
        .where(eq(attendance.id, id))
        .returning();
      const updated = updatedRows[0];

      await recordAttendanceHistory({
        attendanceId: updated.id,
        studentId: student.id,
        studentCode: student.studentCode,
        studentName: student.fullName,
        classLevel: student.classLevel,
        subject: updated.subject,
        date: updated.date,
        action: 'edited',
        previousStatus: existing.status,
        newStatus: updated.status,
        previousNote: existing.note ?? null,
        newNote: updated.note ?? null,
        reason: parsed.data.reason ?? 'Edited by teacher',
        editedByName: req.teacher!.name,
      });

      await createNotification({
        recipientType: 'student',
        studentId: student.id,
        category: 'attendance',
        title: `${updated.subject} Attendance Updated (${updated.date})`,
        message: `Teacher updated your ${updated.subject} attendance for ${updated.date} from ${existing.status} to ${updated.status}.${parsed.data.reason ? ` Reason: ${parsed.data.reason}` : ''}`,
      });
      if (updated.status === 'Present') {
        await checkAndNotify12DayCycle(student);
      }
      await logActivity(
        'teacher',
        req.teacher!.name,
        'Edited Attendance',
        `${student.fullName} · ${updated.subject}: ${existing.status} → ${updated.status} (${updated.date})`,
        student.classLevel,
      );

      res.json({ record: { ...updated, markedAt: updated.markedAt.toISOString() } });
    } catch (err) {
      console.error('Edit attendance error:', err);
      res.status(500).json({ error: 'Failed to update attendance record.' });
    }
  });

  // Delete attendance record (Teacher/Admin only, saves deletion to audit history)
  app.delete('/api/teacher/attendance/:id', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid attendance record ID.' });
      return;
    }
    const reason = typeof req.query.reason === 'string' ? req.query.reason.trim().slice(0, 240) : undefined;

    try {
      const existingRows = await db.select().from(attendance).where(eq(attendance.id, id)).limit(1);
      const existing = existingRows[0];
      if (!existing) {
        res.status(404).json({ error: 'Attendance record not found.' });
        return;
      }

      const stuRows = await db.select().from(students).where(eq(students.id, existing.studentId)).limit(1);
      const student = stuRows[0];

      await db.delete(attendance).where(eq(attendance.id, id));

      if (student) {
        await recordAttendanceHistory({
          attendanceId: id,
          studentId: student.id,
          studentCode: student.studentCode,
          studentName: student.fullName,
          classLevel: existing.classLevel,
          subject: existing.subject,
          date: existing.date,
          action: 'deleted',
          previousStatus: existing.status,
          newStatus: null,
          previousNote: existing.note ?? null,
          newNote: null,
          reason: reason ?? 'Deleted by teacher',
          editedByName: req.teacher!.name,
        }).catch((hErr) => console.error('History delete log failed:', hErr));

        await logActivity(
          'teacher',
          req.teacher!.name,
          'Deleted Attendance',
          `${student.fullName} · ${existing.subject} (${existing.date}, was ${existing.status})`,
          existing.classLevel,
        );
      }

      res.json({ ok: true, deletedId: id });
    } catch (err) {
      console.error('Delete attendance error:', err);
      res.status(500).json({ error: 'Failed to delete attendance record.' });
    }
  });

  app.post('/api/teacher/attendance/bulk', requireTeacher, async (req: AuthRequest, res: Response) => {
    const parsed = bulkAttendanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid bulk attendance payload.' });
      return;
    }

    const { date, subject, entries } = parsed.data;
    try {
      const ids = entries.map((e) => e.studentId);
      const [stuRows, existingRows] = await Promise.all([
        db.select().from(students).where(inArray(students.id, ids)),
        db
          .select()
          .from(attendance)
          .where(and(inArray(attendance.studentId, ids), eq(attendance.date, date), eq(attendance.subject, subject))),
      ]);
      const stuMap = new Map(stuRows.map((s) => [s.id, s]));
      const existingMap = new Map(existingRows.map((r) => [r.studentId, r]));

      let savedCount = 0;
      const savedRecords: Array<Record<string, unknown>> = [];
      for (const entry of entries) {
        const student = stuMap.get(entry.studentId);
        if (!student) continue;
        if (subject !== 'All Subjects' && !student.subjects.includes(subject)) continue;
        const prev = existingMap.get(student.id) ?? null;

        const upserted = await db
          .insert(attendance)
          .values({
            studentId: student.id,
            classLevel: student.classLevel,
            subject,
            date,
            status: entry.status,
            markedBy: 'teacher',
            markedAt: new Date(),
            note: entry.note ?? null,
          })
          .onConflictDoUpdate({
            target: [attendance.studentId, attendance.date, attendance.subject],
            set: {
              status: entry.status,
              markedBy: 'teacher',
              markedAt: new Date(),
              note: entry.note ?? null,
            },
          })
          .returning();

        const saved = upserted[0];
        if (saved) {
          savedRecords.push({
            id: saved.id,
            studentId: student.id,
            studentCode: student.studentCode,
            studentName: student.fullName,
            classLevel: student.classLevel,
            subject: saved.subject,
            date: saved.date,
            status: saved.status,
            markedBy: saved.markedBy,
            markedAt: saved.markedAt.toISOString(),
            note: saved.note,
          });
          if (!prev || prev.status !== entry.status || (entry.note !== undefined && prev.note !== entry.note)) {
            await recordAttendanceHistory({
              attendanceId: saved.id,
              studentId: student.id,
              studentCode: student.studentCode,
              studentName: student.fullName,
              classLevel: student.classLevel,
              subject,
              date,
              action: prev ? 'edited' : 'marked',
              previousStatus: prev?.status ?? null,
              newStatus: entry.status,
              previousNote: prev?.note ?? null,
              newNote: saved.note ?? null,
              reason: prev ? 'Updated via bulk action' : 'Marked via bulk action',
              editedByName: req.teacher!.name,
            }).catch((hErr) => console.error('Bulk history log failed:', hErr));
          }
        }
        if (entry.status === 'Present') {
          await checkAndNotify12DayCycle(student);
        }
        savedCount += 1;
      }

      await logActivity('teacher', req.teacher!.name, 'Bulk Attendance', `Saved ${subject} attendance for ${savedCount} students on ${date}`);
      res.json({ ok: true, count: savedCount, records: savedRecords });
    } catch (err) {
      console.error('Bulk attendance error:', err);
      res.status(500).json({ error: 'Failed to save bulk attendance.' });
    }
  });

  app.get('/api/teacher/attendance/monthly', requireTeacher, async (req: AuthRequest, res: Response) => {
    const month = typeof req.query.month === 'string' && monthSchema.safeParse(req.query.month).success ? req.query.month : getCurrentMonthIST();
    const rawClass = typeof req.query.classLevel === 'string' ? req.query.classLevel.trim() : '';
    const classParam = rawClass && rawClass !== 'all' ? rawClass : undefined;
    const rawSub = typeof req.query.subject === 'string' ? req.query.subject.trim() : 'all';
    const subjectFilter = rawSub && rawSub !== 'all' ? rawSub : undefined;

    try {
      const { start, end } = getMonthBounds(month);
      const allActiveStudents = await db
        .select()
        .from(students)
        .where(classParam ? and(eq(students.active, true), eq(students.classLevel, classParam)) : eq(students.active, true))
        .orderBy(students.classLevel, students.fullName);

      const [catalog, scheduleMap] = await Promise.all([
        getCenterCatalog(),
        getStudentScheduleMap(),
      ]);
      const enrollmentCounts: Record<string, number> = {
        all: allActiveStudents.length,
      };
      for (const subj of catalog.subjects) {
        enrollmentCounts[subj] = allActiveStudents.filter((s) => s.subjects.includes(subj)).length;
      }

      const studentRows =
        subjectFilter && subjectFilter !== 'All Subjects'
          ? allActiveStudents.filter((s) => s.subjects.includes(subjectFilter))
          : allActiveStudents;

      const attConds = [gte(attendance.date, start), lte(attendance.date, end)];
      if (classParam) attConds.push(eq(attendance.classLevel, classParam));
      if (subjectFilter) attConds.push(eq(attendance.subject, subjectFilter));

      const attRows = await db.select().from(attendance).where(and(...attConds));

      // Distinct present days overall for 12-day cycle calculation
      const overallRows = await db
        .select({
          studentId: attendance.studentId,
          count: sql<number>`count(distinct ${attendance.date})::int`,
        })
        .from(attendance)
        .where(
          classParam
            ? and(eq(attendance.status, 'Present'), eq(attendance.classLevel, classParam))
            : eq(attendance.status, 'Present'),
        )
        .groupBy(attendance.studentId);
      const overallMap = new Map(overallRows.map((r) => [r.studentId, r.count]));

      const batchSet = new Set<string>();
      const timingSet = new Set<string>();

      const summaries = studentRows.map((s) => {
        // Strictly calculate from each student's admission date (joiningDate) and enrolled subjects
        const enrolledSet = new Set(s.subjects);
        const myRows = attRows.filter(
          (r) =>
            r.studentId === s.id &&
            r.date >= s.joiningDate &&
            (r.subject === 'All Subjects' || enrolledSet.has(r.subject)),
        );
        const presentDays = myRows.filter((r) => r.status === 'Present').length;
        const absentDays = myRows.filter((r) => r.status === 'Absent').length;
        const totalMarked = presentDays + absentDays;
        const overallPresentDays = overallMap.get(s.id) ?? 0;
        const completedCycles = Math.floor(overallPresentDays / FEE_CYCLE_DAYS);
        const currentCycleDays = overallPresentDays % FEE_CYCLE_DAYS;
        const sched = scheduleMap.get(s.id);
        const batchName = sched?.batchName?.trim() || null;
        const classDays = sched?.classDays?.trim() || null;
        const classTime = sched?.classTime?.trim() || null;
        if (batchName) batchSet.add(batchName);
        if (classTime) timingSet.add(classTime);

        const subjectBreakdown: Record<string, { present: number; absent: number }> = {};
        for (const subj of catalog.subjects) {
          subjectBreakdown[subj] = {
            present: myRows.filter((r) => r.subject === subj && r.status === 'Present').length,
            absent: myRows.filter((r) => r.subject === subj && r.status === 'Absent').length,
          };
        }

        return {
          studentId: s.id,
          studentCode: s.studentCode,
          fullName: s.fullName,
          classLevel: s.classLevel,
          joiningDate: s.joiningDate,
          subjects: s.subjects,
          batchName,
          classDays,
          classTime,
          presentDays,
          absentDays,
          totalMarked,
          totalClasses: totalMarked,
          attendancePercent: totalMarked > 0 ? Math.round((presentDays / totalMarked) * 100) : 0,
          overallPresentDays,
          completedCycles,
          currentCycleDays,
          cycleDueNow: overallPresentDays > 0 && currentCycleDays === 0,
          subjectBreakdown,
        };
      });

      const batches = Array.from(batchSet).sort((a, b) => a.localeCompare(b));
      const timings = Array.from(timingSet).sort((a, b) => a.localeCompare(b));

      res.json({ month, enrollmentCounts, batches, timings, summaries });
    } catch (err) {
      console.error('Monthly attendance error:', err);
      res.status(500).json({ error: 'Failed to load monthly attendance report.' });
    }
  });

  // ---------------- TEACHER: FEES ----------------
  app.get('/api/teacher/fees', requireTeacher, async (req: AuthRequest, res: Response) => {
    const month = typeof req.query.month === 'string' && monthSchema.safeParse(req.query.month).success ? req.query.month : getCurrentMonthIST();
    const rawClass = typeof req.query.classLevel === 'string' ? req.query.classLevel.trim() : '';
    const classParam = rawClass && rawClass !== 'all' ? rawClass : undefined;
    const statusParam = typeof req.query.status === 'string' ? req.query.status : '';

    try {
      let summaries = await computeFeeSummaries(month, classParam);
      const totals = {
        totalExpected: summaries.reduce((s, r) => s + r.totalFee, 0),
        totalCollected: summaries.reduce((s, r) => s + r.amountPaid, 0),
        totalPending: summaries.reduce((s, r) => s + r.remainingBalance, 0),
        paidCount: summaries.filter((r) => r.status === 'Paid').length,
        partialCount: summaries.filter((r) => r.status === 'Partial').length,
        pendingCount: summaries.filter((r) => r.status === 'Pending').length,
      };

      if (statusParam === 'Paid' || statusParam === 'Partial' || statusParam === 'Pending') {
        summaries = summaries.filter((s) => s.status === statusParam);
      }

      res.json({ month, totals, fees: summaries });
    } catch (err) {
      console.error('Fetch fees error:', err);
      res.status(500).json({ error: 'Failed to load fees.' });
    }
  });

  app.get('/api/teacher/fees/subject-defaults', requireTeacher, async (_req: AuthRequest, res: Response) => {
    try {
      const subjectFees = await getDefaultSubjectFees();
      res.json({ subjectFees });
    } catch (err) {
      console.error('Fetch default subject fees error:', err);
      res.status(500).json({ error: 'Failed to load default subject fee rates.' });
    }
  });

  app.put('/api/teacher/fees/subject-defaults', requireTeacher, async (req: AuthRequest, res: Response) => {
    const parsed = defaultSubjectFeesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid subject fee rates.' });
      return;
    }
    try {
      const saved = await upsertDefaultSubjectFees(parsed.data.subjectFees);
      await logActivity(
        'teacher',
        req.teacher!.name,
        'Updated Subject Fee Rates',
        Object.entries(saved)
          .map(([sub, fee]) => `${sub}: ₹${fee}`)
          .join(', ') || 'Cleared defaults',
        null,
      );
      res.json({ subjectFees: saved });
    } catch (err) {
      console.error('Update default subject fees error:', err);
      res.status(500).json({ error: 'Failed to save default subject fee rates.' });
    }
  });

  app.put('/api/teacher/fees/bill', requireTeacher, async (req: AuthRequest, res: Response) => {
    const parsed = feeBillSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid fee bill details.' });
      return;
    }

    const { studentId, billingMonth, totalFee, subjectFees, updatePermanentRate } = parsed.data;
    try {
      const stuRows = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
      const student = stuRows[0];
      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      const normalizedSf = subjectFees ? normalizeSubjectFees(student.subjects, subjectFees) : {};
      const hasSubjectFees = Object.keys(normalizedSf).length > 0;
      const effectiveTotalFee = hasSubjectFees && updatePermanentRate ? sumSubjectFees(normalizedSf) : totalFee;

      if (updatePermanentRate) {
        await db
          .update(students)
          .set({ monthlyFee: effectiveTotalFee, updatedAt: new Date() })
          .where(eq(students.id, studentId));
        if (subjectFees !== undefined) {
          if (hasSubjectFees) {
            await upsertStudentSubjectFees(studentId, normalizedSf);
          } else {
            await deleteStudentSubjectFees(studentId);
          }
        }
      }

      await db
        .insert(monthlyFeeBills)
        .values({ studentId, billingMonth, totalFee: effectiveTotalFee, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: [monthlyFeeBills.studentId, monthlyFeeBills.billingMonth],
          set: { totalFee: effectiveTotalFee, updatedAt: new Date() },
        });

      const breakdownStr = hasSubjectFees
        ? student.subjects.map((s) => `${s}: ₹${normalizedSf[s] ?? 0}`).join(', ')
        : '';

      if (updatePermanentRate) {
        await createNotification({
          recipientType: 'student',
          studentId,
          category: 'fee',
          title: 'Tuition Fee Updated',
          message: breakdownStr
            ? `Your per-subject fee has been updated (${breakdownStr}). Total: ₹${effectiveTotalFee} per 12 Present Days.`
            : `Your custom tuition fee has been set to ₹${effectiveTotalFee} per 12 Present Days by the teacher.`,
        });
      }

      await logActivity(
        'teacher',
        req.teacher!.name,
        updatePermanentRate ? 'Set Student Fee Structure' : 'Updated Fee Bill',
        updatePermanentRate
          ? `Set permanent 12-day fee ₹${effectiveTotalFee}${breakdownStr ? ` (${breakdownStr})` : ''} for ${student.fullName} (${student.studentCode})`
          : `Set ₹${effectiveTotalFee} for ${student.fullName} (${billingMonth})`,
        student.classLevel,
      );
      res.json({
        ok: true,
        updatedPermanentRate: Boolean(updatePermanentRate),
        totalFee: effectiveTotalFee,
        subjectFees: hasSubjectFees ? normalizedSf : undefined,
      });
    } catch (err) {
      console.error('Fee bill upsert error:', err);
      res.status(500).json({ error: 'Failed to update student fee.' });
    }
  });

  app.post('/api/teacher/fees/payments', requireTeacher, async (req: AuthRequest, res: Response) => {
    const parsed = feePaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payment details.' });
      return;
    }

    const { studentId, billingMonth, amount, paymentMethod, remarks } = parsed.data;
    const paymentDate = parsed.data.paymentDate || getTodayIST();

    try {
      const stuRows = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
      const student = stuRows[0];
      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      const receiptNo = `DTC-${billingMonth.replace('-', '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const inserted = await db
        .insert(feePayments)
        .values({
          studentId,
          classLevel: student.classLevel,
          billingMonth,
          amount,
          paymentDate,
          paymentMethod,
          receiptNo,
          remarks: remarks ?? null,
          recordedByTeacherId: req.teacher!.id,
        })
        .returning();

      // Recompute balance for notification
      const updatedSummary = (await computeFeeSummaries(billingMonth, undefined, student.id))[0];
      const balanceText = updatedSummary ? ` Remaining balance: ₹${updatedSummary.remainingBalance}.` : '';

      await createNotification({
        recipientType: 'student',
        studentId: student.id,
        category: 'fee',
        title: `Fee Payment Received (₹${amount})`,
        message: `Receipt ${receiptNo} for ${formatMonthLabel(billingMonth)} via ${paymentMethod}.${balanceText}`,
      });
      await logActivity(
        'teacher',
        req.teacher!.name,
        'Recorded Fee Payment',
        `₹${amount} from ${student.fullName} (${billingMonth}, ${receiptNo})`,
        student.classLevel,
      );

      res.status(201).json({
        payment: { ...inserted[0], createdAt: inserted[0].createdAt.toISOString() },
        summary: updatedSummary,
        receipt: {
          receiptNo: inserted[0].receiptNo,
          paymentId: inserted[0].id,
          paymentDate: inserted[0].paymentDate,
          paymentMethod: inserted[0].paymentMethod,
          billingMonth: inserted[0].billingMonth,
          amountPaid: inserted[0].amount,
          remarks: inserted[0].remarks,
          recordedAt: inserted[0].createdAt.toISOString(),
          student: {
            id: student.id,
            studentCode: student.studentCode,
            fullName: student.fullName,
            fatherName: student.fatherName,
            phone: student.phone,
            classLevel: student.classLevel,
            subjects: student.subjects,
            subjectFees: updatedSummary?.subjectFees,
            joiningDate: student.joiningDate,
            feePerCycle: student.monthlyFee,
          },
          billing: {
            totalFee: updatedSummary?.totalFee ?? student.monthlyFee,
            monthAmountPaid: updatedSummary?.amountPaid ?? inserted[0].amount,
            remainingBalance: updatedSummary?.remainingBalance ?? 0,
            status: updatedSummary?.status ?? 'Paid',
            totalPresentDaysSinceAdmission: updatedSummary?.totalPresentDays ?? 0,
            completedCycles: updatedSummary?.completedCycles ?? 0,
            currentCycleDays: updatedSummary?.currentCycleDays ?? 0,
            cycleDueBalance: updatedSummary?.cycleDueBalance ?? 0,
          },
        },
      });
    } catch (err) {
      console.error('Record payment error:', err);
      res.status(500).json({ error: 'Failed to record payment.' });
    }
  });

  app.get('/api/fees/payments/:id/receipt', requireAnyAuth, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid payment ID.' });
      return;
    }

    try {
      const payRows = await db.select().from(feePayments).where(eq(feePayments.id, id)).limit(1);
      const payment = payRows[0];
      if (!payment) {
        res.status(404).json({ error: 'Payment receipt not found.' });
        return;
      }

      if (req.role === 'student' && req.student!.id !== payment.studentId) {
        res.status(403).json({ error: 'You can only view your own fee receipts.' });
        return;
      }

      const stuRows = await db.select().from(students).where(eq(students.id, payment.studentId)).limit(1);
      const student = stuRows[0];
      if (!student) {
        res.status(404).json({ error: 'Student account not found.' });
        return;
      }

      const summary = (await computeFeeSummaries(payment.billingMonth, undefined, student.id))[0];
      res.json({
        receipt: {
          receiptNo: payment.receiptNo,
          paymentId: payment.id,
          paymentDate: payment.paymentDate,
          paymentMethod: payment.paymentMethod,
          billingMonth: payment.billingMonth,
          amountPaid: payment.amount,
          remarks: payment.remarks,
          recordedAt: payment.createdAt.toISOString(),
          student: {
            id: student.id,
            studentCode: student.studentCode,
            fullName: student.fullName,
            fatherName: student.fatherName,
            phone: student.phone,
            classLevel: student.classLevel,
            subjects: student.subjects,
            subjectFees: summary?.subjectFees,
            joiningDate: student.joiningDate,
            feePerCycle: student.monthlyFee,
          },
          billing: {
            totalFee: summary?.totalFee ?? student.monthlyFee,
            monthAmountPaid: summary?.amountPaid ?? payment.amount,
            remainingBalance: summary?.remainingBalance ?? 0,
            status: summary?.status ?? 'Paid',
            totalPresentDaysSinceAdmission: summary?.totalPresentDays ?? 0,
            completedCycles: summary?.completedCycles ?? 0,
            currentCycleDays: summary?.currentCycleDays ?? 0,
            cycleDueBalance: summary?.cycleDueBalance ?? 0,
          },
        },
      });
    } catch (err) {
      console.error('Fetch receipt error:', err);
      res.status(500).json({ error: 'Failed to load payment receipt.' });
    }
  });

  app.delete('/api/teacher/fees/payments/:id', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid payment ID.' });
      return;
    }
    try {
      const deleted = await db.delete(feePayments).where(eq(feePayments.id, id)).returning();
      if (!deleted[0]) {
        res.status(404).json({ error: 'Payment record not found.' });
        return;
      }
      await logActivity('teacher', req.teacher!.name, 'Deleted Fee Payment', `Removed receipt ${deleted[0].receiptNo} (₹${deleted[0].amount})`, deleted[0].classLevel);
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete payment error:', err);
      res.status(500).json({ error: 'Failed to delete payment record.' });
    }
  });

  // ---------------- TEACHER: STUDY NOTES ----------------
  app.get('/api/teacher/notes', requireTeacher, async (req: AuthRequest, res: Response) => {
    try {
      const rawClass = typeof req.query.classLevel === 'string' ? req.query.classLevel.trim() : '';
      const rawSubject = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';
      const classParam = rawClass && rawClass !== 'all' ? rawClass : undefined;
      const subjectParam = rawSubject && rawSubject !== 'all' ? rawSubject : undefined;
      const searchParam = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

      const conds = [];
      if (classParam) conds.push(eq(studyNotes.classLevel, classParam));
      if (subjectParam) conds.push(eq(studyNotes.subject, subjectParam));

      const rows = await db
        .select({
          id: studyNotes.id,
          classLevel: studyNotes.classLevel,
          subject: studyNotes.subject,
          chapter: studyNotes.chapter,
          topic: studyNotes.topic,
          description: studyNotes.description,
          contentText: studyNotes.contentText,
          fileName: studyNotes.fileName,
          fileMime: studyNotes.fileMime,
          fileSize: studyNotes.fileSize,
          isPublished: studyNotes.isPublished,
          createdAt: studyNotes.createdAt,
          updatedAt: studyNotes.updatedAt,
        })
        .from(studyNotes)
        .where(conds.length > 0 ? and(...conds) : undefined)
        .orderBy(desc(studyNotes.createdAt));

      const regularRows = rows.filter((n) => !isSpecialNoteChapter(n.chapter));
      const filtered = searchParam
        ? regularRows.filter(
            (n) =>
              n.chapter.toLowerCase().includes(searchParam) ||
              n.topic.toLowerCase().includes(searchParam) ||
              (n.description ?? '').toLowerCase().includes(searchParam),
          )
        : regularRows;

      res.json({
        notes: filtered.map((n) => ({
          ...n,
          createdAt: n.createdAt.toISOString(),
          updatedAt: n.updatedAt.toISOString(),
        })),
      });
    } catch (err) {
      console.error('List notes error:', err);
      res.status(500).json({ error: 'Failed to load study notes.' });
    }
  });

  app.post('/api/teacher/notes', requireTeacher, upload.single('file'), async (req: AuthRequest, res: Response) => {
    const classLevel = classLevelEnum.safeParse(req.body.classLevel);
    const subject = subjectEnum.safeParse(req.body.subject);
    const chapter = z.string().trim().min(1).max(160).safeParse(req.body.chapter);
    const topic = z.string().trim().min(1).max(160).safeParse(req.body.topic);
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 600) : '';
    const contentText = typeof req.body.contentText === 'string' ? req.body.contentText.trim().slice(0, 20000) : '';
    const isPublished = req.body.isPublished === 'false' || req.body.isPublished === false ? false : true;

    if (!classLevel.success || !subject.success || !chapter.success || !topic.success) {
      if (req.file) safeUnlink(req.file.path);
      res.status(400).json({ error: 'Class, Subject, Chapter, and Topic are required.' });
      return;
    }

    let fileName: string | null = null;
    let fileMime: string | null = null;
    let fileSize: number | null = null;
    let fileDataBase64: string | null = null;

    if (req.file) {
      if (!verifyMagicBytesFromFile(req.file.path, req.file.mimetype)) {
        safeUnlink(req.file.path);
        res.status(400).json({ error: 'Uploaded file content does not match a valid PDF or image.' });
        return;
      }
      try {
        await assertStorageQuota(req.file.size);
        const stored = await persistUploadedFile(req.file);
        fileName = stored.fileName;
        fileMime = stored.fileMime;
        fileSize = stored.fileSize;
        fileDataBase64 = stored.fileDataBase64;
      } catch (err) {
        safeUnlink(req.file.path);
        res.status(413).json({ error: err instanceof Error ? err.message : 'Storage quota exceeded.' });
        return;
      }
    }

    try {
      const inserted = await db
        .insert(studyNotes)
        .values({
          classLevel: classLevel.data,
          subject: subject.data,
          chapter: chapter.data,
          topic: topic.data,
          description: description || null,
          contentText: contentText || null,
          fileName,
          fileMime,
          fileSize,
          fileDataBase64,
          isPublished,
          uploadedByTeacherId: req.teacher!.id,
        })
        .returning({
          id: studyNotes.id,
          classLevel: studyNotes.classLevel,
          subject: studyNotes.subject,
          chapter: studyNotes.chapter,
          topic: studyNotes.topic,
          description: studyNotes.description,
          contentText: studyNotes.contentText,
          fileName: studyNotes.fileName,
          fileMime: studyNotes.fileMime,
          fileSize: studyNotes.fileSize,
          isPublished: studyNotes.isPublished,
          createdAt: studyNotes.createdAt,
          updatedAt: studyNotes.updatedAt,
        });

      const created = inserted[0];
      if (isPublished) {
        await createNotification({
          recipientType: classToRecipientKey(classLevel.data),
          category: 'note',
          title: `New ${subject.data} Note (${classLevel.data})`,
          message: `${chapter.data} — ${topic.data} is now available to study and download.`,
        });
      }
      await logActivity('teacher', req.teacher!.name, 'Uploaded Note', `${subject.data}: ${chapter.data} — ${topic.data}`, classLevel.data);

      res.status(201).json({
        note: {
          ...created,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      });
    } catch (err) {
      cleanupStoredFile(fileDataBase64);
      console.error('Create note error:', err);
      res.status(500).json({ error: 'Failed to save study note.' });
    }
  });

  app.get('/api/teacher/storage', requireTeacher, async (_req: AuthRequest, res: Response) => {
    try {
      const storage = await getStorageUsage();
      res.json({ storage });
    } catch (err) {
      console.error('Storage usage error:', err);
      res.status(500).json({ error: 'Failed to fetch storage usage.' });
    }
  });

  app.put('/api/teacher/notes/:id', requireTeacher, upload.single('file'), async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      if (req.file) safeUnlink(req.file.path);
      res.status(400).json({ error: 'Invalid note ID.' });
      return;
    }

    let existingFilePointer: string | null = null;
    let existingFileSize = 0;
    try {
      const prevRows = await db
        .select({ fileSize: studyNotes.fileSize, fileDataBase64: studyNotes.fileDataBase64 })
        .from(studyNotes)
        .where(eq(studyNotes.id, id))
        .limit(1);
      if (!prevRows[0]) {
        if (req.file) safeUnlink(req.file.path);
        res.status(404).json({ error: 'Note not found.' });
        return;
      }
      existingFilePointer = prevRows[0].fileDataBase64;
      existingFileSize = prevRows[0].fileSize ?? 0;
    } catch {
      if (req.file) safeUnlink(req.file.path);
      res.status(500).json({ error: 'Failed to load existing note.' });
      return;
    }

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (req.body.classLevel && classLevelEnum.safeParse(req.body.classLevel).success) patch.classLevel = req.body.classLevel;
    if (req.body.subject && subjectEnum.safeParse(req.body.subject).success) patch.subject = req.body.subject;
    if (typeof req.body.chapter === 'string' && req.body.chapter.trim()) patch.chapter = req.body.chapter.trim().slice(0, 160);
    if (typeof req.body.topic === 'string' && req.body.topic.trim()) patch.topic = req.body.topic.trim().slice(0, 160);
    if (typeof req.body.description === 'string') patch.description = req.body.description.trim().slice(0, 600) || null;
    if (typeof req.body.contentText === 'string') patch.contentText = req.body.contentText.trim().slice(0, 20000) || null;
    if (req.body.isPublished !== undefined) {
      patch.isPublished = req.body.isPublished === true || req.body.isPublished === 'true';
    }
    const removeFile = req.body.removeFile === 'true';
    if (removeFile) {
      patch.fileName = null;
      patch.fileMime = null;
      patch.fileSize = null;
      patch.fileDataBase64 = null;
    }

    let newFilePointer: string | null = null;
    if (req.file) {
      if (!verifyMagicBytesFromFile(req.file.path, req.file.mimetype)) {
        safeUnlink(req.file.path);
        res.status(400).json({ error: 'Uploaded file content does not match a valid PDF or image.' });
        return;
      }
      try {
        await assertStorageQuota(req.file.size, existingFileSize);
        const stored = await persistUploadedFile(req.file);
        patch.fileName = stored.fileName;
        patch.fileMime = stored.fileMime;
        patch.fileSize = stored.fileSize;
        patch.fileDataBase64 = stored.fileDataBase64;
        newFilePointer = stored.fileDataBase64;
      } catch (err) {
        safeUnlink(req.file.path);
        res.status(413).json({ error: err instanceof Error ? err.message : 'Storage quota exceeded.' });
        return;
      }
    }

    try {
      const updated = await db
        .update(studyNotes)
        .set(patch)
        .where(eq(studyNotes.id, id))
        .returning({
          id: studyNotes.id,
          classLevel: studyNotes.classLevel,
          subject: studyNotes.subject,
          chapter: studyNotes.chapter,
          topic: studyNotes.topic,
          description: studyNotes.description,
          contentText: studyNotes.contentText,
          fileName: studyNotes.fileName,
          fileMime: studyNotes.fileMime,
          fileSize: studyNotes.fileSize,
          isPublished: studyNotes.isPublished,
          createdAt: studyNotes.createdAt,
          updatedAt: studyNotes.updatedAt,
        });

      if (!updated[0]) {
        cleanupStoredFile(newFilePointer);
        res.status(404).json({ error: 'Note not found.' });
        return;
      }
      if (removeFile || newFilePointer) {
        cleanupStoredFile(existingFilePointer);
      }
      await logActivity('teacher', req.teacher!.name, 'Updated Note', `${updated[0].subject}: ${updated[0].topic}`, updated[0].classLevel);
      res.json({
        note: {
          ...updated[0],
          createdAt: updated[0].createdAt.toISOString(),
          updatedAt: updated[0].updatedAt.toISOString(),
        },
      });
    } catch (err) {
      cleanupStoredFile(newFilePointer);
      console.error('Update note error:', err);
      res.status(500).json({ error: 'Failed to update note.' });
    }
  });

  app.delete('/api/teacher/notes/:id', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid note ID.' });
      return;
    }
    try {
      const deleted = await db
        .delete(studyNotes)
        .where(eq(studyNotes.id, id))
        .returning({
          id: studyNotes.id,
          topic: studyNotes.topic,
          classLevel: studyNotes.classLevel,
          fileDataBase64: studyNotes.fileDataBase64,
        });
      if (!deleted[0]) {
        res.status(404).json({ error: 'Note not found.' });
        return;
      }
      cleanupStoredFile(deleted[0].fileDataBase64);
      await logActivity('teacher', req.teacher!.name, 'Deleted Note', deleted[0].topic, deleted[0].classLevel);
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete note error:', err);
      res.status(500).json({ error: 'Failed to delete note.' });
    }
  });

  // ---------------- SHARED: SECURE FILE DOWNLOAD / STREAM ----------------
  app.get('/api/notes/:id/file', requireAnyAuth, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid note ID.' });
      return;
    }
    try {
      const rows = await db.select().from(studyNotes).where(eq(studyNotes.id, id)).limit(1);
      const note = rows[0];
      if (!note || !note.fileDataBase64 || !note.fileMime) {
        res.status(404).json({ error: 'File not found.' });
        return;
      }
      if (req.role === 'student') {
        if (!note.isPublished || note.classLevel !== req.student!.classLevel) {
          res.status(403).json({ error: 'You do not have access to this study note.' });
          return;
        }
      }

      const isInlinePreview =
        req.query.preview === '1' &&
        (note.fileMime.startsWith('image/') || note.fileMime === 'application/pdf');
      sendStoredFile(res, note, isInlinePreview, 'study-note');
    } catch (err) {
      console.error('Note file download error:', err);
      res.status(500).json({ error: 'Failed to download file.' });
    }
  });

  // ---------------- STUDENT ROUTES (Strictly isolated to req.student.id / classLevel) ----------------
  app.get('/api/student/dashboard', requireStudent, async (req: AuthRequest, res: Response) => {
    const student = req.student!;
    const today = getTodayIST();
    const currentMonth = getCurrentMonthIST();
    const { start, end } = getMonthBounds(currentMonth);

    try {
      const allAtt = await db
        .select()
        .from(attendance)
        .where(eq(attendance.studentId, student.id))
        .orderBy(desc(attendance.date));

      const todayRecords = allAtt.filter((a) => a.date === today);
      const todayRec = todayRecords[0] ?? null;
      const monthAtt = allAtt.filter((a) => a.date >= start && a.date <= end);
      const distinctPresentDates = new Set(allAtt.filter((a) => a.status === 'Present').map((a) => a.date));
      const overallPresent = distinctPresentDates.size;
      const overallAbsent = allAtt.filter((a) => a.status === 'Absent').length;
      const totalMarked = allAtt.length;

      const enrolledSubjects = student.subjects.length > 0 ? student.subjects : ['English', 'Mathematics', 'Science'];
      const subjectAttendance = enrolledSubjects.map((subj) => {
        const subjAll = allAtt.filter((a) => a.subject === subj);
        const subjMonth = monthAtt.filter((a) => a.subject === subj);
        const oP = subjAll.filter((a) => a.status === 'Present').length;
        const oA = subjAll.filter((a) => a.status === 'Absent').length;
        return {
          subject: subj,
          monthPresent: subjMonth.filter((a) => a.status === 'Present').length,
          monthAbsent: subjMonth.filter((a) => a.status === 'Absent').length,
          overallPresent: oP,
          overallAbsent: oA,
          attendancePercent: oP + oA > 0 ? Math.round((oP / (oP + oA)) * 100) : 0,
        };
      });

      const feeStatus = (await computeFeeSummaries(currentMonth, undefined, student.id))[0];

      const notesRows = (
        await db
          .select({
            id: studyNotes.id,
            classLevel: studyNotes.classLevel,
            subject: studyNotes.subject,
            chapter: studyNotes.chapter,
            topic: studyNotes.topic,
            description: studyNotes.description,
            contentText: studyNotes.contentText,
            fileName: studyNotes.fileName,
            fileMime: studyNotes.fileMime,
            fileSize: studyNotes.fileSize,
            isPublished: studyNotes.isPublished,
            createdAt: studyNotes.createdAt,
            updatedAt: studyNotes.updatedAt,
          })
          .from(studyNotes)
          .where(and(eq(studyNotes.classLevel, student.classLevel), eq(studyNotes.isPublished, true)))
          .orderBy(desc(studyNotes.createdAt))
      ).filter((n) => !isSpecialNoteChapter(n.chapter));

      const classRecipient = classToRecipientKey(student.classLevel);
      const notifRows = await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          or(
            eq(notifications.recipientType, 'all'),
            eq(notifications.recipientType, classRecipient),
            and(eq(notifications.recipientType, 'student'), eq(notifications.studentId, student.id)),
          ),
        );
      const readRows = await db
        .select({ notificationId: notificationReads.notificationId })
        .from(notificationReads)
        .where(eq(notificationReads.readerKey, `student:${student.id}`));
      const readSet = new Set(readRows.map((r) => r.notificationId));
      const unreadNotifications = notifRows.filter((n) => !readSet.has(n.id)).length;

      const classExams = await db
        .select()
        .from(exams)
        .where(and(eq(exams.classLevel, student.classLevel), eq(exams.isPublished, true)))
        .orderBy(desc(exams.createdAt));

      const mySubs = classExams.length > 0
        ? await db
            .select()
            .from(examSubmissions)
            .where(and(eq(examSubmissions.studentId, student.id), inArray(examSubmissions.examId, classExams.map((e) => e.id))))
        : [];
      const subMap = new Map(mySubs.map((s) => [s.examId, s]));

      const linkRows = (
        await db
          .select()
          .from(mediaLinks)
          .orderBy(asc(mediaLinks.sortOrder), asc(mediaLinks.id))
      ).filter((l) => !RESERVED_MEDIA_PLATFORMS.has(l.platform));

      const completedCycles = Math.floor(overallPresent / FEE_CYCLE_DAYS);
      const currentCycleDays = overallPresent % FEE_CYCLE_DAYS;
      const presentCountAll = allAtt.filter((a) => a.status === 'Present').length;

      const [scheduleMap, subjectFeesMap] = await Promise.all([
        getStudentScheduleMap(),
        getStudentSubjectFeesMap(),
      ]);
      const mySchedule = scheduleMap.get(student.id) ?? { batchName: null, classDays: null, classTime: null };
      const myRawSf = subjectFeesMap.get(student.id);
      const mySubjectFees = myRawSf ? normalizeSubjectFees(student.subjects, myRawSf) : undefined;

      res.json({
        today,
        currentMonth,
        student: {
          ...student,
          ...mySchedule,
          subjectFees: mySubjectFees && Object.keys(mySubjectFees).length > 0 ? mySubjectFees : undefined,
        },
        todayAttendance: todayRec
          ? {
              ...todayRec,
              markedAt: todayRec.markedAt.toISOString(),
            }
          : null,
        todayAttendanceRecords: todayRecords.map((r) => ({ ...r, markedAt: r.markedAt.toISOString() })),
        subjectAttendance,
        attendanceSummary: {
          monthPresent: new Set(monthAtt.filter((a) => a.status === 'Present').map((a) => a.date)).size,
          monthAbsent: monthAtt.filter((a) => a.status === 'Absent').length,
          overallPresent,
          overallAbsent,
          attendancePercent: totalMarked > 0 ? Math.round((presentCountAll / totalMarked) * 100) : 0,
          completedCycles,
          currentCycleDays,
          daysToNextFee: FEE_CYCLE_DAYS - currentCycleDays,
        },
        feeStatus,
        availableNotesCount: notesRows.length,
        availableExamsCount: classExams.length,
        recentNotes: notesRows.slice(0, 4).map((n) => ({
          ...n,
          createdAt: n.createdAt.toISOString(),
          updatedAt: n.updatedAt.toISOString(),
        })),
        recentExams: classExams.slice(0, 4).map((e) => {
          const sub = subMap.get(e.id);
          return {
            ...e,
            mySubmission: sub
              ? {
                  id: sub.id,
                  examId: sub.examId,
                  studentId: sub.studentId,
                  answers: [],
                  questionMarks: {},
                  mcqScore: e.resultsPublished ? sub.mcqScore : 0,
                  manualScore: e.resultsPublished ? sub.manualScore : 0,
                  totalScore: e.resultsPublished ? sub.totalScore : 0,
                  gradingStatus: sub.gradingStatus,
                  teacherFeedback: e.resultsPublished ? sub.teacherFeedback : null,
                  submittedAt: sub.submittedAt.toISOString(),
                }
              : null,
            createdAt: e.createdAt.toISOString(),
            updatedAt: e.updatedAt.toISOString(),
          };
        }),
        mediaLinks: linkRows.map((l) => ({ ...l, createdAt: l.createdAt.toISOString() })),
        unreadNotifications,
      });
    } catch (err) {
      console.error('Student dashboard error:', err);
      res.status(500).json({ error: 'Failed to load student dashboard.' });
    }
  });

  app.get('/api/student/attendance', requireStudent, async (req: AuthRequest, res: Response) => {
    const student = req.student!;
    const today = getTodayIST();
    const month = typeof req.query.month === 'string' && monthSchema.safeParse(req.query.month).success ? req.query.month : getCurrentMonthIST();
    const year = typeof req.query.year === 'string' && /^\d{4}$/.test(req.query.year) ? req.query.year : month.slice(0, 4);
    const enrolledSubjects = student.subjects.length > 0 ? student.subjects : ['English', 'Mathematics', 'Science'];
    const rawSub = typeof req.query.subject === 'string' ? req.query.subject.trim() : 'all';
    const subjectFilter =
      rawSub !== 'all' && (rawSub === 'All Subjects' || enrolledSubjects.includes(rawSub))
        ? rawSub
        : undefined;
    const { start, end } = getMonthBounds(month);
    const yearStart = `${year}-01-01`;
    const yearEnd = `${year}-12-31`;

    try {
      const effectiveStart = start > student.joiningDate ? start : student.joiningDate;
      const monthConds = [eq(attendance.studentId, student.id), gte(attendance.date, effectiveStart), lte(attendance.date, end)];
      if (subjectFilter) monthConds.push(eq(attendance.subject, subjectFilter));

      const records = await db
        .select()
        .from(attendance)
        .where(and(...monthConds))
        .orderBy(desc(attendance.date), asc(attendance.subject));

      const allRecordsRaw = await db
        .select()
        .from(attendance)
        .where(and(eq(attendance.studentId, student.id), gte(attendance.date, student.joiningDate)))
        .orderBy(desc(attendance.date), asc(attendance.subject));

      const enrolledSet = new Set(enrolledSubjects);
      const allRecords = allRecordsRaw.filter(
        (r) => r.subject === 'All Subjects' || enrolledSet.has(r.subject),
      );
      const allMonthRecords = allRecords.filter((r) => r.date >= start && r.date <= end);
      const allYearRecords = allRecords.filter((r) => r.date >= yearStart && r.date <= yearEnd);
      const todayRecords = allRecords.filter((r) => r.date === today);
      const todayRecord = todayRecords[0] ?? null;

      const subjectBreakdown = enrolledSubjects.map((subj) => {
        const sAll = allRecords.filter((r) => r.subject === subj);
        const sMonth = allMonthRecords.filter((r) => r.subject === subj);
        const sYear = allYearRecords.filter((r) => r.subject === subj);
        const oP = sAll.filter((r) => r.status === 'Present').length;
        const oA = sAll.filter((r) => r.status === 'Absent').length;
        const yP = sYear.filter((r) => r.status === 'Present').length;
        const yA = sYear.filter((r) => r.status === 'Absent').length;
        return {
          subject: subj,
          monthPresent: sMonth.filter((r) => r.status === 'Present').length,
          monthAbsent: sMonth.filter((r) => r.status === 'Absent').length,
          overallPresent: oP,
          overallAbsent: oA,
          totalClasses: oP + oA,
          attendancePercent: oP + oA > 0 ? Math.round((oP / (oP + oA)) * 100) : 0,
          yearPresent: yP,
          yearAbsent: yA,
          yearPercent: yP + yA > 0 ? Math.round((yP / (yP + yA)) * 100) : 0,
        };
      });

      const distinctPresentDays = new Set(allRecords.filter((r) => r.status === 'Present').map((r) => r.date)).size;
      const monthPresentDays = new Set(allMonthRecords.filter((r) => r.status === 'Present').map((r) => r.date)).size;
      const totalPresentEntries = allRecords.filter((r) => r.status === 'Present').length;
      const totalAbsentEntries = allRecords.filter((r) => r.status === 'Absent').length;
      const totalClasses = totalPresentEntries + totalAbsentEntries;

      const monthlyTrend = Array.from({ length: 12 }, (_, idx) => {
        const mKey = `${year}-${String(idx + 1).padStart(2, '0')}`;
        const mRows = allYearRecords.filter((r) => r.date.startsWith(mKey));
        const present = mRows.filter((r) => r.status === 'Present').length;
        const absent = mRows.filter((r) => r.status === 'Absent').length;
        return {
          month: mKey,
          present,
          absent,
          total: present + absent,
          percent: present + absent > 0 ? Math.round((present / (present + absent)) * 100) : 0,
        };
      });

      res.json({
        today,
        month,
        year,
        joiningDate: student.joiningDate,
        enrolledSubjects,
        todayRecord: todayRecord ? { ...todayRecord, markedAt: todayRecord.markedAt.toISOString() } : null,
        todayRecords: todayRecords.map((r) => ({ ...r, markedAt: r.markedAt.toISOString() })),
        subjectBreakdown,
        summary: {
          monthPresent: monthPresentDays,
          monthAbsent: allMonthRecords.filter((r) => r.status === 'Absent').length,
          overallPresent: distinctPresentDays,
          overallAbsent: totalAbsentEntries,
          totalPresentEntries,
          totalClasses,
          attendancePercent: totalClasses > 0 ? Math.round((totalPresentEntries / totalClasses) * 100) : 0,
        },
        yearlySummary: {
          year,
          present: allYearRecords.filter((r) => r.status === 'Present').length,
          absent: allYearRecords.filter((r) => r.status === 'Absent').length,
          totalClasses: allYearRecords.length,
          attendancePercent:
            allYearRecords.length > 0
              ? Math.round((allYearRecords.filter((r) => r.status === 'Present').length / allYearRecords.length) * 100)
              : 0,
          months: monthlyTrend,
        },
        records: records.map((r) => ({ ...r, markedAt: r.markedAt.toISOString() })),
      });
    } catch (err) {
      console.error('Student attendance error:', err);
      res.status(500).json({ error: 'Failed to load attendance history.' });
    }
  });

  // Teacher-only attendance policy: students CANNOT mark, edit, or delete attendance
  app.post('/api/student/attendance/mark-present', requireStudent, (_req: AuthRequest, res: Response) => {
    res.status(403).json({
      error: 'Attendance can only be marked by the teacher. You can view your Present and Absent records here.',
    });
  });

  app.put('/api/student/attendance/:id', requireStudent, (_req: AuthRequest, res: Response) => {
    res.status(403).json({ error: 'Students cannot edit attendance records.' });
  });

  app.delete('/api/student/attendance/:id', requireStudent, (_req: AuthRequest, res: Response) => {
    res.status(403).json({ error: 'Students cannot delete attendance records.' });
  });

  app.get('/api/student/fees', requireStudent, async (req: AuthRequest, res: Response) => {
    const student = req.student!;
    const month = typeof req.query.month === 'string' && monthSchema.safeParse(req.query.month).success ? req.query.month : getCurrentMonthIST();

    try {
      const feeStatus = (await computeFeeSummaries(month, undefined, student.id))[0];
      const allPayments = await db
        .select()
        .from(feePayments)
        .where(eq(feePayments.studentId, student.id))
        .orderBy(desc(feePayments.paymentDate), desc(feePayments.id));

      res.json({
        month,
        feeStatus,
        paymentHistory: allPayments.map((p) => ({
          ...p,
          createdAt: p.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      console.error('Student fees error:', err);
      res.status(500).json({ error: 'Failed to load fee status.' });
    }
  });

  app.get('/api/student/notes', requireStudent, async (req: AuthRequest, res: Response) => {
    const student = req.student!;
    const rawSubject = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';
    const subjectParam = rawSubject && rawSubject !== 'all' ? rawSubject : undefined;
    const searchParam = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    try {
      const conds = [eq(studyNotes.classLevel, student.classLevel), eq(studyNotes.isPublished, true)];
      if (subjectParam) conds.push(eq(studyNotes.subject, subjectParam));

      const rows = (
        await db
          .select({
            id: studyNotes.id,
            classLevel: studyNotes.classLevel,
            subject: studyNotes.subject,
            chapter: studyNotes.chapter,
            topic: studyNotes.topic,
            description: studyNotes.description,
            contentText: studyNotes.contentText,
            fileName: studyNotes.fileName,
            fileMime: studyNotes.fileMime,
            fileSize: studyNotes.fileSize,
            isPublished: studyNotes.isPublished,
            createdAt: studyNotes.createdAt,
            updatedAt: studyNotes.updatedAt,
          })
          .from(studyNotes)
          .where(and(...conds))
          .orderBy(desc(studyNotes.createdAt))
      ).filter((n) => !isSpecialNoteChapter(n.chapter));

      const filtered = searchParam
        ? rows.filter(
            (n) =>
              n.chapter.toLowerCase().includes(searchParam) ||
              n.topic.toLowerCase().includes(searchParam) ||
              (n.description ?? '').toLowerCase().includes(searchParam),
          )
        : rows;

      res.json({
        notes: filtered.map((n) => ({
          ...n,
          createdAt: n.createdAt.toISOString(),
          updatedAt: n.updatedAt.toISOString(),
        })),
      });
    } catch (err) {
      console.error('Student notes error:', err);
      res.status(500).json({ error: 'Failed to load study notes.' });
    }
  });

  // ---------------- NOTIFICATIONS (Shared) ----------------
  app.get('/api/notifications', requireAnyAuth, async (req: AuthRequest, res: Response) => {
    try {
      const readerKey = req.role === 'teacher' ? `teacher:${req.teacher!.id}` : `student:${req.student!.id}`;
      let rows;

      if (req.role === 'teacher') {
        rows = await db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(60);
      } else {
        const classRec = classToRecipientKey(req.student!.classLevel);
        rows = await db
          .select()
          .from(notifications)
          .where(
            or(
              eq(notifications.recipientType, 'all'),
              eq(notifications.recipientType, classRec),
              and(eq(notifications.recipientType, 'student'), eq(notifications.studentId, req.student!.id)),
            ),
          )
          .orderBy(desc(notifications.createdAt))
          .limit(60);
      }

      const reads = await db
        .select({ notificationId: notificationReads.notificationId })
        .from(notificationReads)
        .where(eq(notificationReads.readerKey, readerKey));
      const readSet = new Set(reads.map((r) => r.notificationId));

      res.json({
        notifications: rows.map((n) => ({
          id: n.id,
          recipientType: n.recipientType,
          studentId: n.studentId,
          category: n.category,
          title: n.title,
          message: n.message,
          isRead: readSet.has(n.id),
          createdAt: n.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      console.error('Notifications fetch error:', err);
      res.status(500).json({ error: 'Failed to load notifications.' });
    }
  });

  app.post('/api/notifications/announcement', requireTeacher, async (req: AuthRequest, res: Response) => {
    const parsed = announcementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid announcement.' });
      return;
    }
    const { recipientType, studentId, title, message } = parsed.data;
    if (recipientType === 'student' && !studentId) {
      res.status(400).json({ error: 'Select a student for individual announcements.' });
      return;
    }

    try {
      const inserted = await db
        .insert(notifications)
        .values({
          recipientType,
          studentId: recipientType === 'student' ? studentId! : null,
          category: 'announcement',
          title,
          message,
        })
        .returning();

      const classLabel =
        recipientType === 'all' || recipientType === 'student' || recipientType === 'teacher'
          ? null
          : recipientType === 'class_9'
            ? 'Class 9'
            : recipientType === 'class_10'
              ? 'Class 10'
              : recipientType.replace(/_/g, ' ');
      await logActivity('teacher', req.teacher!.name, 'Posted Announcement', title, classLabel);
      res.status(201).json({ notification: { ...inserted[0], isRead: false, createdAt: inserted[0].createdAt.toISOString() } });
    } catch (err) {
      console.error('Announcement create error:', err);
      res.status(500).json({ error: 'Failed to send announcement.' });
    }
  });

  app.post('/api/notifications/:id/read', requireAnyAuth, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }
    const readerKey = req.role === 'teacher' ? `teacher:${req.teacher!.id}` : `student:${req.student!.id}`;
    try {
      await db
        .insert(notificationReads)
        .values({ notificationId: id, readerKey })
        .onConflictDoNothing();
      res.json({ ok: true });
    } catch (err) {
      console.error('Mark read error:', err);
      res.status(500).json({ error: 'Failed to mark as read.' });
    }
  });

  app.post('/api/notifications/read-all', requireAnyAuth, async (req: AuthRequest, res: Response) => {
    const readerKey = req.role === 'teacher' ? `teacher:${req.teacher!.id}` : `student:${req.student!.id}`;
    try {
      const rows =
        req.role === 'teacher'
          ? await db.select({ id: notifications.id }).from(notifications)
          : await db
              .select({ id: notifications.id })
              .from(notifications)
              .where(
                or(
                  eq(notifications.recipientType, 'all'),
                  eq(notifications.recipientType, classToRecipientKey(req.student!.classLevel)),
                  and(eq(notifications.recipientType, 'student'), eq(notifications.studentId, req.student!.id)),
                ),
              );

      if (rows.length > 0) {
        await db
          .insert(notificationReads)
          .values(rows.map((r) => ({ notificationId: r.id, readerKey })))
          .onConflictDoNothing();
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('Mark all read error:', err);
      res.status(500).json({ error: 'Failed to mark all as read.' });
    }
  });

  app.delete('/api/teacher/notifications/:id', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }
    try {
      await db.delete(notifications).where(eq(notifications.id, id));
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete notification error:', err);
      res.status(500).json({ error: 'Failed to delete notification.' });
    }
  });

  // ---------------- TEACHER: REPORTS & EXCEL EXPORT ----------------
  app.get('/api/teacher/reports/data', requireTeacher, async (req: AuthRequest, res: Response) => {
    const type = typeof req.query.type === 'string' ? req.query.type : 'students';
    const month = typeof req.query.month === 'string' && monthSchema.safeParse(req.query.month).success ? req.query.month : getCurrentMonthIST();
    const date = typeof req.query.date === 'string' && dateSchema.safeParse(req.query.date).success ? req.query.date : getTodayIST();
    const year = typeof req.query.year === 'string' && /^\d{4}$/.test(req.query.year) ? req.query.year : month.slice(0, 4);
    const rawClass = typeof req.query.classLevel === 'string' ? req.query.classLevel.trim() : '';
    const classFilter = rawClass && rawClass !== 'all' ? rawClass : undefined;

    try {
      const payload = await buildReportPayload(type, month, date, classFilter, year);
      res.json({ type, month, date, year, ...payload });
    } catch (err) {
      console.error('Report data error:', err);
      res.status(500).json({ error: 'Failed to generate report.' });
    }
  });

  app.get('/api/teacher/reports/export/excel', requireTeacher, async (req: AuthRequest, res: Response) => {
    const type = typeof req.query.type === 'string' ? req.query.type : 'students';
    const month = typeof req.query.month === 'string' && monthSchema.safeParse(req.query.month).success ? req.query.month : getCurrentMonthIST();
    const date = typeof req.query.date === 'string' && dateSchema.safeParse(req.query.date).success ? req.query.date : getTodayIST();
    const year = typeof req.query.year === 'string' && /^\d{4}$/.test(req.query.year) ? req.query.year : month.slice(0, 4);
    const rawClass = typeof req.query.classLevel === 'string' ? req.query.classLevel.trim() : '';
    const classFilter = rawClass && rawClass !== 'all' ? rawClass : undefined;

    try {
      const payload = await buildReportPayload(type, month, date, classFilter, year);
      const buffer = await buildExcelReport({
        type,
        subtitle: payload.subtitle,
        month,
        headers: payload.headers,
        rows: payload.rows,
        summaryLine: payload.summaryLine,
      });

      const periodLabel = type === 'daily-attendance' ? date : type === 'yearly-attendance' ? year : month;
      const fileName = sanitizeFileName(`dhanush-tuition-${type}-${periodLabel}.xlsx`);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    } catch (err) {
      console.error('Excel export error:', err);
      res.status(500).json({ error: 'Failed to export Excel report.' });
    }
  });

  // ---------------- TEACHER: CLASS CANCEL / HOLIDAY WHATSAPP NOTICE ----------------
  app.post('/api/teacher/notices/class-status', requireTeacher, async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      noticeType: z.enum(['cancelled', 'no_class', 'holiday']),
      date: dateSchema,
      endDate: dateSchema.optional().nullable(),
      classLevel: z.string().trim().max(60).optional().default('all'),
      timeSlot: z.string().trim().max(80).optional().default('all'),
      scheduledOnly: z.boolean().optional().default(false),
      reason: z.string().trim().max(400).optional().default(''),
      sendInAppNotification: z.boolean().optional().default(true),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid notice details.' });
      return;
    }

    const d = parsed.data;
    try {
      const targetClass = d.classLevel && d.classLevel !== 'all' ? d.classLevel : null;
      const allStudents = await db
        .select()
        .from(students)
        .where(targetClass ? and(eq(students.active, true), eq(students.classLevel, targetClass)) : eq(students.active, true))
        .orderBy(students.classLevel, students.fullName);

      const scheduleMap = await getStudentScheduleMap();
      const recipients = allStudents
        .map((s) => {
          const sched = scheduleMap.get(s.id);
          return {
            studentId: s.id,
            studentCode: s.studentCode,
            fullName: s.fullName,
            fatherName: s.fatherName,
            phone: s.phone,
            classLevel: s.classLevel,
            batchName: sched?.batchName?.trim() || null,
            classDays: sched?.classDays?.trim() || null,
            classTime: sched?.classTime?.trim() || null,
          };
        })
        .filter((s) => {
          if (d.timeSlot && d.timeSlot !== 'all' && (s.classTime ?? '') !== d.timeSlot) {
            return false;
          }
          if (d.scheduledOnly && !isStudentScheduledOnDate(s.classDays, d.date)) {
            return false;
          }
          return true;
        });

      const fmtDate = (iso: string) => {
        const [y, m, day] = iso.split('-');
        return y && m && day ? `${day}/${m}/${y.slice(-2)}` : iso;
      };
      const dateText =
        d.endDate && d.endDate !== d.date ? `${fmtDate(d.date)} – ${fmtDate(d.endDate)}` : fmtDate(d.date);
      const label =
        d.noticeType === 'holiday'
          ? 'Holiday Notice'
          : d.noticeType === 'no_class'
            ? 'No Class Today'
            : 'Class Cancelled';
      const title = `${label} (${dateText})`;
      const message = [
        targetClass ? `Class: ${targetClass}` : 'All Classes',
        d.timeSlot && d.timeSlot !== 'all' ? `Time: ${d.timeSlot}` : null,
        d.reason ? `Reason: ${d.reason}` : `${label} scheduled for ${dateText}.`,
      ]
        .filter(Boolean)
        .join(' · ');

      if (d.sendInAppNotification && recipients.length > 0) {
        const isFilteredSubset =
          (d.timeSlot && d.timeSlot !== 'all') || d.scheduledOnly;
        if (!isFilteredSubset) {
          await createNotification({
            recipientType: targetClass ? classToRecipientKey(targetClass) : 'all',
            category: 'announcement',
            title,
            message,
          });
        } else {
          await Promise.all(
            recipients.map((r) =>
              createNotification({
                recipientType: 'student',
                studentId: r.studentId,
                category: 'announcement',
                title,
                message,
              }),
            ),
          );
        }
      }

      await logActivity(
        'teacher',
        req.teacher!.name,
        title,
        `Prepared WhatsApp notice for ${recipients.length} student(s)`,
        targetClass,
      );

      res.json({
        title,
        message,
        recipientCount: recipients.length,
        recipients,
      });
    } catch (err) {
      console.error('Class status notice error:', err);
      res.status(500).json({ error: 'Failed to prepare class notice.' });
    }
  });

  app.get('/api/teacher/notices/timings', requireTeacher, async (_req: AuthRequest, res: Response) => {
    try {
      const scheduleMap = await getStudentScheduleMap();
      const timings = new Set<string>();
      for (const s of scheduleMap.values()) {
        if (s.classTime?.trim()) timings.add(s.classTime.trim());
      }
      res.json({ timings: Array.from(timings).sort((a, b) => a.localeCompare(b)) });
    } catch (err) {
      console.error('Load timings error:', err);
      res.status(500).json({ error: 'Failed to load timings.' });
    }
  });

  // Register Exams (Class 9 & 10 MCQ / Full Marks) & Teacher Media Links routes
  registerExamsAndMediaRoutes(app);
  // Register AI Quiz Generator, Smart Progress Report Card & Exam Leaderboard routes
  registerProgressAndLeaderboardRoutes(app);
}
