import { and, asc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { mediaLinks } from '../db/schema.ts';
import {
  CENTER_INFO,
  type CenterCatalog,
  type FacultyMemberRecord,
  type StudentScheduleInfo,
} from '../shared/types.ts';

export const APK_PLATFORM_KEY = 'Android APK';
export const CLASS_PLATFORM_KEY = 'Center Class';
export const SUBJECT_PLATFORM_KEY = 'Center Subject';
export const FACULTY_PLATFORM_KEY = 'Faculty Member';
export const SCHEDULE_PLATFORM_KEY = 'Student Schedule';
export const SUBJECT_FEE_PLATFORM_KEY = 'Student Subject Fees';
export const DEFAULT_SUBJECT_FEE_PLATFORM_KEY = 'Default Subject Fees';

export const PYQ_CHAPTER_PREFIX = '[PYQ:';
export const EXAM_PAPER_CHAPTER_PREFIX = '[EXAM_PAPER:';

export const RESERVED_MEDIA_PLATFORMS = new Set([
  APK_PLATFORM_KEY,
  CLASS_PLATFORM_KEY,
  SUBJECT_PLATFORM_KEY,
  FACULTY_PLATFORM_KEY,
  SCHEDULE_PLATFORM_KEY,
  SUBJECT_FEE_PLATFORM_KEY,
  DEFAULT_SUBJECT_FEE_PLATFORM_KEY,
]);

export function isSpecialNoteChapter(chapter: string | null | undefined): boolean {
  if (!chapter) return false;
  return chapter.startsWith(PYQ_CHAPTER_PREFIX) || chapter.startsWith(EXAM_PAPER_CHAPTER_PREFIX);
}

export function formatPyqChapter(year: string): string {
  return `${PYQ_CHAPTER_PREFIX}${year.trim()}]`;
}

export function parsePyqYear(chapter: string | null | undefined): string {
  if (!chapter || !chapter.startsWith(PYQ_CHAPTER_PREFIX)) return '';
  const end = chapter.indexOf(']');
  if (end === -1) return chapter.slice(PYQ_CHAPTER_PREFIX.length).trim();
  return chapter.slice(PYQ_CHAPTER_PREFIX.length, end).trim();
}

export function formatExamPaperChapter(examId: number): string {
  return `${EXAM_PAPER_CHAPTER_PREFIX}${examId}]`;
}

export function classToRecipientKey(classLevel: string): string {
  const slug = classLevel
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `class_${slug || 'general'}`;
}

export function classToCodePrefix(classLevel: string): string {
  const digits = classLevel.replace(/[^0-9]/g, '');
  if (digits.length > 0 && digits.length <= 3) return digits;
  const compact = classLevel.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4);
  return compact || 'GEN';
}

export async function getCenterCatalog(): Promise<CenterCatalog> {
  const rows = await db
    .select()
    .from(mediaLinks)
    .orderBy(asc(mediaLinks.sortOrder), asc(mediaLinks.id));

  const customClasses: string[] = [];
  const customSubjects: string[] = [];

  for (const r of rows) {
    const val = r.title.trim();
    if (!val) continue;
    if (r.platform === CLASS_PLATFORM_KEY) {
      if (!customClasses.some((c) => c.toLowerCase() === val.toLowerCase())) {
        customClasses.push(val);
      }
    } else if (r.platform === SUBJECT_PLATFORM_KEY) {
      if (!customSubjects.some((s) => s.toLowerCase() === val.toLowerCase())) {
        customSubjects.push(val);
      }
    }
  }

  const classes = [...CENTER_INFO.classes];
  for (const c of customClasses) {
    if (!classes.some((x) => x.toLowerCase() === c.toLowerCase())) classes.push(c);
  }

  const subjects = [...CENTER_INFO.subjects];
  for (const s of customSubjects) {
    if (!subjects.some((x) => x.toLowerCase() === s.toLowerCase())) subjects.push(s);
  }

  return {
    classes,
    subjects,
    customClasses: customClasses.filter(
      (c) => !CENTER_INFO.classes.some((x) => x.toLowerCase() === c.toLowerCase()),
    ),
    customSubjects: customSubjects.filter(
      (s) => !CENTER_INFO.subjects.some((x) => x.toLowerCase() === s.toLowerCase()),
    ),
  };
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function getFacultyMembers(): Promise<FacultyMemberRecord[]> {
  const rows = await db
    .select()
    .from(mediaLinks)
    .where(eq(mediaLinks.platform, FACULTY_PLATFORM_KEY))
    .orderBy(asc(mediaLinks.sortOrder), asc(mediaLinks.id));

  return rows.map((r) => {
    const meta = safeJsonParse<Partial<FacultyMemberRecord>>(r.description, {});
    return {
      id: r.id,
      name: r.title,
      subject: String(meta.subject ?? ''),
      qualification: String(meta.qualification ?? ''),
      experience: String(meta.experience ?? ''),
      phone: String(meta.phone ?? ''),
      timing: String(meta.timing ?? ''),
      bio: String(meta.bio ?? ''),
      createdAt: r.createdAt.toISOString(),
    };
  });
}

export async function getStudentScheduleMap(): Promise<Map<number, StudentScheduleInfo>> {
  const rows = await db
    .select()
    .from(mediaLinks)
    .where(eq(mediaLinks.platform, SCHEDULE_PLATFORM_KEY));

  const map = new Map<number, StudentScheduleInfo>();
  for (const r of rows) {
    const studentId = Number(r.title);
    if (!Number.isInteger(studentId) || studentId <= 0) continue;
    const meta = safeJsonParse<Partial<StudentScheduleInfo>>(r.description, {});
    map.set(studentId, {
      batchName: meta.batchName ? String(meta.batchName) : null,
      classDays: meta.classDays ? String(meta.classDays) : null,
      classTime: meta.classTime ? String(meta.classTime) : null,
    });
  }
  return map;
}

export async function upsertStudentSchedule(
  studentId: number,
  schedule: { batchName?: string | null; classDays?: string | null; classTime?: string | null },
): Promise<StudentScheduleInfo> {
  const payload: StudentScheduleInfo = {
    batchName: schedule.batchName?.trim() || null,
    classDays: schedule.classDays?.trim() || null,
    classTime: schedule.classTime?.trim() || null,
  };
  const key = String(studentId);
  const existing = await db
    .select({ id: mediaLinks.id })
    .from(mediaLinks)
    .where(and(eq(mediaLinks.platform, SCHEDULE_PLATFORM_KEY), eq(mediaLinks.title, key)))
    .limit(1);

  if (!payload.batchName && !payload.classDays && !payload.classTime) {
    if (existing[0]) {
      await db.delete(mediaLinks).where(eq(mediaLinks.id, existing[0].id));
    }
    return payload;
  }

  if (existing[0]) {
    await db
      .update(mediaLinks)
      .set({ description: JSON.stringify(payload) })
      .where(eq(mediaLinks.id, existing[0].id));
  } else {
    await db.insert(mediaLinks).values({
      platform: SCHEDULE_PLATFORM_KEY,
      title: key,
      url: 'https://dhanushtuition.local/schedule',
      description: JSON.stringify(payload),
      sortOrder: 950,
    });
  }
  return payload;
}

export async function deleteStudentSchedule(studentId: number): Promise<void> {
  await db
    .delete(mediaLinks)
    .where(and(eq(mediaLinks.platform, SCHEDULE_PLATFORM_KEY), eq(mediaLinks.title, String(studentId))));
}

export function normalizeSubjectFees(
  subjects: string[],
  raw: Record<string, unknown> | null | undefined,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const subj of subjects) {
    const val = Number((raw as Record<string, unknown>)[subj]);
    if (Number.isFinite(val) && val >= 0) {
      out[subj] = Math.round(Math.min(100000, val));
    }
  }
  return out;
}

export function sumSubjectFees(fees: Record<string, number> | null | undefined): number {
  if (!fees) return 0;
  return Object.values(fees).reduce((acc, v) => acc + (Number.isFinite(v) && v > 0 ? Math.round(v) : 0), 0);
}

export async function getStudentSubjectFeesMap(): Promise<Map<number, Record<string, number>>> {
  const rows = await db
    .select()
    .from(mediaLinks)
    .where(eq(mediaLinks.platform, SUBJECT_FEE_PLATFORM_KEY));

  const map = new Map<number, Record<string, number>>();
  for (const r of rows) {
    const studentId = Number(r.title);
    if (!Number.isInteger(studentId) || studentId <= 0) continue;
    const meta = safeJsonParse<Record<string, unknown>>(r.description, {});
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(meta)) {
      const n = Number(v);
      if (k.trim() && Number.isFinite(n) && n >= 0) {
        clean[k] = Math.round(Math.min(100000, n));
      }
    }
    if (Object.keys(clean).length > 0) {
      map.set(studentId, clean);
    }
  }
  return map;
}

export async function upsertStudentSubjectFees(
  studentId: number,
  fees: Record<string, number>,
): Promise<Record<string, number>> {
  const clean: Record<string, number> = {};
  for (const [k, v] of Object.entries(fees)) {
    const n = Number(v);
    if (k.trim() && Number.isFinite(n) && n >= 0) {
      clean[k] = Math.round(Math.min(100000, n));
    }
  }
  const key = String(studentId);
  const existing = await db
    .select({ id: mediaLinks.id })
    .from(mediaLinks)
    .where(and(eq(mediaLinks.platform, SUBJECT_FEE_PLATFORM_KEY), eq(mediaLinks.title, key)))
    .limit(1);

  if (Object.keys(clean).length === 0) {
    if (existing[0]) {
      await db.delete(mediaLinks).where(eq(mediaLinks.id, existing[0].id));
    }
    return clean;
  }

  if (existing[0]) {
    await db
      .update(mediaLinks)
      .set({ description: JSON.stringify(clean) })
      .where(eq(mediaLinks.id, existing[0].id));
  } else {
    await db.insert(mediaLinks).values({
      platform: SUBJECT_FEE_PLATFORM_KEY,
      title: key,
      url: 'https://dhanushtuition.local/subject-fees',
      description: JSON.stringify(clean),
      sortOrder: 951,
    });
  }
  return clean;
}

export async function deleteStudentSubjectFees(studentId: number): Promise<void> {
  await db
    .delete(mediaLinks)
    .where(and(eq(mediaLinks.platform, SUBJECT_FEE_PLATFORM_KEY), eq(mediaLinks.title, String(studentId))));
}

export async function getDefaultSubjectFees(): Promise<Record<string, number>> {
  const rows = await db
    .select()
    .from(mediaLinks)
    .where(and(eq(mediaLinks.platform, DEFAULT_SUBJECT_FEE_PLATFORM_KEY), eq(mediaLinks.title, 'global')))
    .limit(1);

  if (!rows[0]) return {};
  const meta = safeJsonParse<Record<string, unknown>>(rows[0].description, {});
  const clean: Record<string, number> = {};
  for (const [k, v] of Object.entries(meta)) {
    const n = Number(v);
    if (k.trim() && Number.isFinite(n) && n >= 0) {
      clean[k] = Math.round(Math.min(100000, n));
    }
  }
  return clean;
}

export async function upsertDefaultSubjectFees(fees: Record<string, number>): Promise<Record<string, number>> {
  const clean: Record<string, number> = {};
  for (const [k, v] of Object.entries(fees)) {
    const n = Number(v);
    if (k.trim() && Number.isFinite(n) && n >= 0) {
      clean[k] = Math.round(Math.min(100000, n));
    }
  }
  const existing = await db
    .select({ id: mediaLinks.id })
    .from(mediaLinks)
    .where(and(eq(mediaLinks.platform, DEFAULT_SUBJECT_FEE_PLATFORM_KEY), eq(mediaLinks.title, 'global')))
    .limit(1);

  if (existing[0]) {
    await db
      .update(mediaLinks)
      .set({ description: JSON.stringify(clean) })
      .where(eq(mediaLinks.id, existing[0].id));
  } else {
    await db.insert(mediaLinks).values({
      platform: DEFAULT_SUBJECT_FEE_PLATFORM_KEY,
      title: 'global',
      url: 'https://dhanushtuition.local/default-subject-fees',
      description: JSON.stringify(clean),
      sortOrder: 952,
    });
  }
  return clean;
}
