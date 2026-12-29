import type { Request, Response, NextFunction } from 'express';
import { eq, and, gt, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { students, studentSessions, teacherSessions, teachers } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { hashSessionToken } from '../lib/security.ts';

export interface AuthTeacher {
  id: number;
  uid: string;
  email: string;
  name: string;
  phone: string | null;
  permanentTeacherId: string | null;
  hasPasswordLogin: boolean;
}

export interface AuthStudent {
  id: number;
  studentCode: string;
  fullName: string;
  fatherName: string;
  phone: string;
  classLevel: string;
  subjects: string[];
  joiningDate: string;
  monthlyFee: number;
  username: string;
  active: boolean;
}

export interface AuthRequest extends Request {
  role?: 'teacher' | 'student';
  teacher?: AuthTeacher;
  student?: AuthStudent;
  studentTokenHash?: string;
  teacherTokenHash?: string;
}

function mapTeacherRow(row: typeof teachers.$inferSelect): AuthTeacher {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    name: row.name,
    phone: row.phone,
    permanentTeacherId: row.permanentTeacherId ?? null,
    hasPasswordLogin: Boolean(row.passwordHash),
  };
}

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

async function resolveTeacherFromSessionToken(token: string): Promise<{ teacher?: AuthTeacher; tokenHash?: string }> {
  const tokenHash = hashSessionToken(token);
  try {
    const rows = await db
      .select({
        teacher: teachers,
      })
      .from(teacherSessions)
      .innerJoin(teachers, eq(teacherSessions.teacherId, teachers.id))
      .where(and(eq(teacherSessions.tokenHash, tokenHash), gt(teacherSessions.expiresAt, new Date())))
      .limit(1);

    if (!rows[0]) return {};
    return { tokenHash, teacher: mapTeacherRow(rows[0].teacher) };
  } catch (err) {
    console.error('Teacher session lookup failed:', err);
    return {};
  }
}

async function resolveTeacherFromToken(token: string): Promise<{ teacher?: AuthTeacher; forbidden?: boolean; error?: string }> {
  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch {
    return { error: 'Invalid authentication token' };
  }

  const uid = decoded.uid;
  const email = (decoded.email ?? '').toLowerCase();
  const displayName = decoded.name ?? (email ? email.split('@')[0] : 'Teacher');

  try {
    const existing = await db.select().from(teachers).where(eq(teachers.uid, uid)).limit(1);
    if (existing[0]) {
      return { teacher: mapTeacherRow(existing[0]) };
    }

    const configuredTeacherEmail = (process.env['TEACHER_EMAIL'] ?? '').trim().toLowerCase();
    const countRows = await db.select({ count: sql<number>`count(*)::int` }).from(teachers);
    const teacherCount = countRows[0]?.count ?? 0;

    // Permanent Teacher ID lock: only the single registered teacher email (or TEACHER_EMAIL env) can access
    const isAllowedEmail = configuredTeacherEmail ? email === configuredTeacherEmail : true;

    if (teacherCount === 0 && isAllowedEmail) {
      const inserted = await db
        .insert(teachers)
        .values({
          uid,
          email: email || 'teacher@dhanushtuition.in',
          name: displayName,
          permanentTeacherId: 'DTC-ADMIN-01',
        })
        .onConflictDoUpdate({
          target: teachers.uid,
          set: { email: email || 'teacher@dhanushtuition.in', name: displayName },
        })
        .returning();
      return { teacher: mapTeacherRow(inserted[0]) };
    }

    if (configuredTeacherEmail && email === configuredTeacherEmail) {
      const inserted = await db
        .insert(teachers)
        .values({ uid, email, name: displayName, permanentTeacherId: 'DTC-ADMIN-01' })
        .onConflictDoUpdate({
          target: teachers.uid,
          set: { email, name: displayName },
        })
        .returning();
      return { teacher: mapTeacherRow(inserted[0]) };
    }

    return {
      forbidden: true,
      error: 'Access denied. Teacher login is locked strictly to the permanent Teacher ID account.',
    };
  } catch (err) {
    console.error('Teacher lookup failed:', err);
    return { error: 'Database error verifying teacher account.' };
  }
}

async function resolveStudentFromToken(token: string): Promise<{ student?: AuthStudent; tokenHash?: string }> {
  const tokenHash = hashSessionToken(token);
  try {
    const rows = await db
      .select({
        sessionId: studentSessions.id,
        id: students.id,
        studentCode: students.studentCode,
        fullName: students.fullName,
        fatherName: students.fatherName,
        phone: students.phone,
        classLevel: students.classLevel,
        subjects: students.subjects,
        joiningDate: students.joiningDate,
        monthlyFee: students.monthlyFee,
        username: students.username,
        active: students.active,
      })
      .from(studentSessions)
      .innerJoin(students, eq(studentSessions.studentId, students.id))
      .where(and(eq(studentSessions.tokenHash, tokenHash), gt(studentSessions.expiresAt, new Date()), eq(students.active, true)))
      .limit(1);

    const row = rows[0];
    if (!row) return {};
    return {
      tokenHash,
      student: {
        id: row.id,
        studentCode: row.studentCode,
        fullName: row.fullName,
        fatherName: row.fatherName,
        phone: row.phone,
        classLevel: row.classLevel as 'Class 9' | 'Class 10',
        subjects: row.subjects,
        joiningDate: row.joiningDate,
        monthlyFee: row.monthlyFee,
        username: row.username,
        active: row.active,
      },
    };
  } catch (err) {
    console.error('Student session lookup failed:', err);
    return {};
  }
}

export const requireTeacher = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  // Revocable Teacher ID session tokens start with 'tch_'
  if (token.startsWith('tch_')) {
    const resSess = await resolveTeacherFromSessionToken(token);
    if (!resSess.teacher) {
      res.status(401).json({ error: 'Invalid or expired teacher session' });
      return;
    }
    req.role = 'teacher';
    req.teacher = resSess.teacher;
    req.teacherTokenHash = resSess.tokenHash;
    next();
    return;
  }

  // Reject opaque student tokens cleanly (Firebase JWTs have 3 dot-separated segments)
  if (token.split('.').length !== 3) {
    res.status(403).json({ error: 'Teacher authorization required' });
    return;
  }

  const result = await resolveTeacherFromToken(token);
  if (result.forbidden) {
    res.status(403).json({ error: result.error });
    return;
  }
  if (!result.teacher) {
    res.status(401).json({ error: result.error ?? 'Unauthorized' });
    return;
  }

  req.role = 'teacher';
  req.teacher = result.teacher;
  next();
};

export const requireStudent = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  if (token.startsWith('tch_')) {
    res.status(403).json({ error: 'Student session required' });
    return;
  }

  const result = await resolveStudentFromToken(token);
  if (!result.student) {
    res.status(401).json({ error: 'Invalid or expired student session' });
    return;
  }

  req.role = 'student';
  req.student = result.student;
  req.studentTokenHash = result.tokenHash;
  next();
};

export const requireAnyAuth = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  // Permanent Teacher ID session token
  if (token.startsWith('tch_')) {
    const resSess = await resolveTeacherFromSessionToken(token);
    if (!resSess.teacher) {
      res.status(401).json({ error: 'Invalid or expired teacher session' });
      return;
    }
    req.role = 'teacher';
    req.teacher = resSess.teacher;
    req.teacherTokenHash = resSess.tokenHash;
    next();
    return;
  }

  // JWT tokens (3 dot-separated segments) are Firebase Teacher tokens
  if (token.split('.').length === 3) {
    const result = await resolveTeacherFromToken(token);
    if (result.forbidden) {
      res.status(403).json({ error: result.error });
      return;
    }
    if (!result.teacher) {
      res.status(401).json({ error: result.error ?? 'Unauthorized' });
      return;
    }
    req.role = 'teacher';
    req.teacher = result.teacher;
    next();
    return;
  }

  // Otherwise check revocable student session token
  const studentRes = await resolveStudentFromToken(token);
  if (!studentRes.student) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }
  req.role = 'student';
  req.student = studentRes.student;
  req.studentTokenHash = studentRes.tokenHash;
  next();
};

