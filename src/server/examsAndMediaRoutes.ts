import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { and, asc, desc, eq, inArray, like, notInArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activityLogs,
  examQuestions,
  exams,
  examSubmissions,
  mediaLinks,
  notifications,
  students,
  studyNotes,
} from '../db/schema.ts';
import {
  requireAnyAuth,
  requireStudent,
  requireTeacher,
  type AuthRequest,
} from '../middleware/auth.ts';
import { sanitizeFileName } from '../lib/security.ts';
import { CENTER_INFO } from '../shared/types.ts';
import {
  APK_PLATFORM_KEY,
  CLASS_PLATFORM_KEY,
  EXAM_PAPER_CHAPTER_PREFIX,
  FACULTY_PLATFORM_KEY,
  PYQ_CHAPTER_PREFIX,
  RESERVED_MEDIA_PLATFORMS,
  SUBJECT_PLATFORM_KEY,
  classToRecipientKey,
  formatExamPaperChapter,
  formatPyqChapter,
  getCenterCatalog,
  getFacultyMembers,
  parsePyqYear,
} from './catalog.ts';
import {
  assertStorageQuota,
  cleanupStoredFile,
  createDocumentUpload,
  persistUploadedFile,
  safeUnlink,
  sendStoredFile,
  verifyMagicBytesFromFile,
} from './storage.ts';

const docUpload = createDocumentUpload();

const facultyMemberSchema = z.object({
  name: z.string().trim().min(2, 'Faculty name is required').max(100),
  subject: z.string().trim().min(1, 'Subject is required').max(100),
  qualification: z.string().trim().max(120).optional().default(''),
  experience: z.string().trim().max(80).optional().default(''),
  phone: z.string().trim().max(25).optional().default(''),
  timing: z.string().trim().max(120).optional().default(''),
  bio: z.string().trim().max(500).optional().default(''),
});

const classLevelEnum = z.string().trim().min(1, 'Class name is required').max(50, 'Class name is too long');
const subjectEnum = z.string().trim().min(1, 'Subject name is required').max(50, 'Subject name is too long');
const examTypeEnum = z.enum(['MCQ Quiz', 'Full Marks Exam', 'Class Test']);
const questionTypeEnum = z.enum(['mcq', 'descriptive']);
const platformEnum = z.enum(['YouTube', 'WhatsApp', 'Instagram', 'Facebook', 'Telegram', 'Website', 'Other']);

const safeUrlSchema = z
  .string()
  .trim()
  .min(4)
  .max(500)
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'URL must start with https:// or http://');

const mediaLinkSchema = z.object({
  platform: platformEnum,
  title: z.string().trim().min(2).max(100),
  url: safeUrlSchema,
  description: z.string().trim().max(240).optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});

const appApkSchema = z.object({
  url: safeUrlSchema,
  versionLabel: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(240).optional(),
});

const catalogNameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Enter at least 2 characters.')
    .max(50, 'Keep the name under 50 characters.'),
});

const questionInputSchema = z
  .object({
    questionType: questionTypeEnum,
    questionText: z.string().trim().min(2).max(2000),
    options: z.array(z.string().trim().min(1).max(300)).optional(),
    correctOptionIndex: z.coerce.number().int().min(0).max(3).nullable().optional(),
    marks: z.coerce.number().int().min(1).max(100).default(1),
  })
  .superRefine((q, ctx) => {
    if (q.questionType === 'mcq') {
      if (!q.options || q.options.length < 2 || q.options.length > 4) {
        ctx.addIssue({ code: 'custom', message: 'MCQ questions require 2 to 4 options.' });
      }
      if (
        q.correctOptionIndex === null ||
        q.correctOptionIndex === undefined ||
        (q.options && q.correctOptionIndex >= q.options.length)
      ) {
        ctx.addIssue({ code: 'custom', message: 'Select a valid correct option for each MCQ.' });
      }
    }
  });

const createExamSchema = z.object({
  classLevel: classLevelEnum,
  subject: subjectEnum,
  examType: examTypeEnum,
  title: z.string().trim().min(2).max(160),
  instructions: z.string().trim().max(1000).optional(),
  durationMinutes: z.coerce.number().int().min(5).max(300).default(30),
  totalMarksOverride: z.coerce.number().int().min(1).max(1000).optional(),
  passingMarks: z.coerce.number().int().min(0).max(1000).default(0),
  isPublished: z.boolean().default(true),
  resultsPublished: z.boolean().default(true),
  questions: z.array(questionInputSchema).min(0).max(100).default([]),
}).superRefine((val, ctx) => {
  if (val.examType === 'MCQ Quiz' && val.questions.length === 0) {
    ctx.addIssue({ code: 'custom', message: 'MCQ Quiz requires at least 1 question.' });
  }
});

const submitExamSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.coerce.number().int().positive(),
        selectedOptionIndex: z.coerce.number().int().min(0).max(3).nullable().optional(),
        answerText: z.string().max(5000).nullable().optional(),
      }),
    )
    .max(100),
});

const gradeSubmissionSchema = z.object({
  questionMarks: z.record(z.string(), z.coerce.number().int().min(0).max(100)),
  teacherFeedback: z.string().trim().max(1000).optional(),
});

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

async function getExamPapersMap(examIds: number[]): Promise<Map<number, { id: number; fileName: string | null; fileMime: string | null; fileSize: number | null }>> {
  const map = new Map<number, { id: number; fileName: string | null; fileMime: string | null; fileSize: number | null }>();
  if (examIds.length === 0) return map;
  const chapters = examIds.map((id) => formatExamPaperChapter(id));
  const rows = await db
    .select({
      id: studyNotes.id,
      chapter: studyNotes.chapter,
      fileName: studyNotes.fileName,
      fileMime: studyNotes.fileMime,
      fileSize: studyNotes.fileSize,
    })
    .from(studyNotes)
    .where(inArray(studyNotes.chapter, chapters));
  for (const r of rows) {
    if (r.chapter.startsWith(EXAM_PAPER_CHAPTER_PREFIX)) {
      const idStr = r.chapter.slice(EXAM_PAPER_CHAPTER_PREFIX.length).replace(']', '');
      const eid = Number(idStr);
      if (Number.isInteger(eid) && eid > 0) {
        map.set(eid, { id: r.id, fileName: r.fileName, fileMime: r.fileMime, fileSize: r.fileSize });
      }
    }
  }
  return map;
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function registerExamsAndMediaRoutes(app: Express) {
  // ---------------- PUBLIC CENTER CATALOG (CLASSES & SUBJECTS) ----------------
  app.get('/api/catalog', async (_req: Request, res: Response) => {
    try {
      const catalog = await getCenterCatalog();
      res.json(catalog);
    } catch (err) {
      console.error('Load catalog error:', err);
      res.status(500).json({ error: 'Failed to load classes and subjects.' });
    }
  });

  app.post('/api/teacher/catalog/classes', requireTeacher, async (req: AuthRequest, res: Response) => {
    const parsed = catalogNameSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid class name.' });
      return;
    }
    const name = parsed.data.name.trim();
    try {
      const catalog = await getCenterCatalog();
      if (catalog.classes.some((c) => c.toLowerCase() === name.toLowerCase())) {
        res.status(409).json({ error: `Class "${name}" already exists.` });
        return;
      }
      await db.insert(mediaLinks).values({
        platform: CLASS_PLATFORM_KEY,
        title: name,
        url: 'https://dhanushtuition.local/class',
        description: null,
        sortOrder: 900,
      });
      await logActivity('teacher', req.teacher!.name, 'Added Class', `Added new class: ${name}`, name);
      res.status(201).json(await getCenterCatalog());
    } catch (err) {
      console.error('Add class error:', err);
      res.status(500).json({ error: 'Failed to add class.' });
    }
  });

  app.delete('/api/teacher/catalog/classes/:name', requireTeacher, async (req: AuthRequest, res: Response) => {
    const name = decodeURIComponent(String(req.params.name ?? '')).trim();
    if (!name) {
      res.status(400).json({ error: 'Class name is required.' });
      return;
    }
    if (CENTER_INFO.classes.some((c) => c.toLowerCase() === name.toLowerCase())) {
      res.status(400).json({ error: 'Default classes (Class 9 & Class 10) cannot be deleted.' });
      return;
    }
    try {
      const used = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(students)
        .where(and(eq(students.classLevel, name), eq(students.active, true)));
      if ((used[0]?.count ?? 0) > 0) {
        res.status(409).json({ error: `Cannot delete "${name}" while active students are enrolled in it.` });
        return;
      }
      await db
        .delete(mediaLinks)
        .where(and(eq(mediaLinks.platform, CLASS_PLATFORM_KEY), sql`lower(${mediaLinks.title}) = lower(${name})`));
      await logActivity('teacher', req.teacher!.name, 'Removed Class', `Removed class: ${name}`);
      res.json(await getCenterCatalog());
    } catch (err) {
      console.error('Delete class error:', err);
      res.status(500).json({ error: 'Failed to remove class.' });
    }
  });

  app.post('/api/teacher/catalog/subjects', requireTeacher, async (req: AuthRequest, res: Response) => {
    const parsed = catalogNameSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid subject name.' });
      return;
    }
    const name = parsed.data.name.trim();
    try {
      const catalog = await getCenterCatalog();
      if (catalog.subjects.some((s) => s.toLowerCase() === name.toLowerCase())) {
        res.status(409).json({ error: `Subject "${name}" already exists.` });
        return;
      }
      await db.insert(mediaLinks).values({
        platform: SUBJECT_PLATFORM_KEY,
        title: name,
        url: 'https://dhanushtuition.local/subject',
        description: null,
        sortOrder: 910,
      });
      await logActivity('teacher', req.teacher!.name, 'Added Subject', `Added new subject: ${name}`);
      res.status(201).json(await getCenterCatalog());
    } catch (err) {
      console.error('Add subject error:', err);
      res.status(500).json({ error: 'Failed to add subject.' });
    }
  });

  app.delete('/api/teacher/catalog/subjects/:name', requireTeacher, async (req: AuthRequest, res: Response) => {
    const name = decodeURIComponent(String(req.params.name ?? '')).trim();
    if (!name) {
      res.status(400).json({ error: 'Subject name is required.' });
      return;
    }
    if (CENTER_INFO.subjects.some((s) => s.toLowerCase() === name.toLowerCase())) {
      res.status(400).json({ error: 'Default subjects (English, Mathematics, Science) cannot be deleted.' });
      return;
    }
    try {
      await db
        .delete(mediaLinks)
        .where(and(eq(mediaLinks.platform, SUBJECT_PLATFORM_KEY), sql`lower(${mediaLinks.title}) = lower(${name})`));
      await logActivity('teacher', req.teacher!.name, 'Removed Subject', `Removed subject: ${name}`);
      res.json(await getCenterCatalog());
    } catch (err) {
      console.error('Delete subject error:', err);
      res.status(500).json({ error: 'Failed to remove subject.' });
    }
  });

  // ---------------- FACULTY MEMBERS ----------------
  app.get('/api/faculty', requireAnyAuth, async (_req: AuthRequest, res: Response) => {
    try {
      const faculty = await getFacultyMembers();
      res.json({ faculty });
    } catch (err) {
      console.error('Load faculty error:', err);
      res.status(500).json({ error: 'Failed to load faculty members.' });
    }
  });

  app.post('/api/teacher/faculty', requireTeacher, async (req: AuthRequest, res: Response) => {
    const parsed = facultyMemberSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid faculty details.' });
      return;
    }
    const d = parsed.data;
    try {
      const meta = {
        subject: d.subject,
        qualification: d.qualification,
        experience: d.experience,
        phone: d.phone,
        timing: d.timing,
        bio: d.bio,
      };
      const [inserted] = await db
        .insert(mediaLinks)
        .values({
          platform: FACULTY_PLATFORM_KEY,
          title: d.name,
          url: 'https://dhanushtuition.local/faculty',
          description: JSON.stringify(meta),
          sortOrder: 850,
        })
        .returning();
      await logActivity('teacher', req.teacher!.name, 'Added Faculty', `${d.name} (${d.subject})`);
      res.status(201).json({
        member: {
          id: inserted.id,
          name: inserted.title,
          ...meta,
          createdAt: inserted.createdAt.toISOString(),
        },
      });
    } catch (err) {
      console.error('Add faculty error:', err);
      res.status(500).json({ error: 'Failed to add faculty member.' });
    }
  });

  app.put('/api/teacher/faculty/:id', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid faculty ID.' });
      return;
    }
    const parsed = facultyMemberSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid faculty details.' });
      return;
    }
    const d = parsed.data;
    try {
      const meta = {
        subject: d.subject,
        qualification: d.qualification,
        experience: d.experience,
        phone: d.phone,
        timing: d.timing,
        bio: d.bio,
      };
      const updated = await db
        .update(mediaLinks)
        .set({
          title: d.name,
          description: JSON.stringify(meta),
        })
        .where(and(eq(mediaLinks.id, id), eq(mediaLinks.platform, FACULTY_PLATFORM_KEY)))
        .returning();
      if (!updated[0]) {
        res.status(404).json({ error: 'Faculty member not found.' });
        return;
      }
      await logActivity('teacher', req.teacher!.name, 'Updated Faculty', `${d.name} (${d.subject})`);
      res.json({
        member: {
          id: updated[0].id,
          name: updated[0].title,
          ...meta,
          createdAt: updated[0].createdAt.toISOString(),
        },
      });
    } catch (err) {
      console.error('Update faculty error:', err);
      res.status(500).json({ error: 'Failed to update faculty member.' });
    }
  });

  app.delete('/api/teacher/faculty/:id', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid faculty ID.' });
      return;
    }
    try {
      const deleted = await db
        .delete(mediaLinks)
        .where(and(eq(mediaLinks.id, id), eq(mediaLinks.platform, FACULTY_PLATFORM_KEY)))
        .returning();
      if (!deleted[0]) {
        res.status(404).json({ error: 'Faculty member not found.' });
        return;
      }
      await logActivity('teacher', req.teacher!.name, 'Removed Faculty', deleted[0].title);
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete faculty error:', err);
      res.status(500).json({ error: 'Failed to delete faculty member.' });
    }
  });

  // ---------------- PYQ (PREVIOUS YEAR QUESTIONS) ----------------
  app.get('/api/pyq', requireAnyAuth, async (req: AuthRequest, res: Response) => {
    try {
      const rawClass = typeof req.query.classLevel === 'string' ? req.query.classLevel.trim() : '';
      const rawSubject = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';
      const rawYear = typeof req.query.year === 'string' ? req.query.year.trim() : '';

      const conds = [like(studyNotes.chapter, `${PYQ_CHAPTER_PREFIX}%`)];
      if (req.role === 'student') {
        conds.push(eq(studyNotes.classLevel, req.student!.classLevel));
        conds.push(eq(studyNotes.isPublished, true));
      } else if (rawClass && rawClass !== 'all') {
        conds.push(eq(studyNotes.classLevel, rawClass));
      }
      if (rawSubject && rawSubject !== 'all') {
        conds.push(eq(studyNotes.subject, rawSubject));
      }

      const rows = await db
        .select({
          id: studyNotes.id,
          classLevel: studyNotes.classLevel,
          subject: studyNotes.subject,
          chapter: studyNotes.chapter,
          topic: studyNotes.topic,
          description: studyNotes.description,
          fileName: studyNotes.fileName,
          fileMime: studyNotes.fileMime,
          fileSize: studyNotes.fileSize,
          isPublished: studyNotes.isPublished,
          createdAt: studyNotes.createdAt,
        })
        .from(studyNotes)
        .where(and(...conds))
        .orderBy(desc(studyNotes.createdAt));

      const items = rows
        .map((r) => ({
          id: r.id,
          classLevel: r.classLevel,
          subject: r.subject,
          year: parsePyqYear(r.chapter),
          title: r.topic,
          description: r.description,
          fileName: r.fileName,
          fileMime: r.fileMime,
          fileSize: r.fileSize,
          isPublished: r.isPublished,
          createdAt: r.createdAt.toISOString(),
        }))
        .filter((item) => (!rawYear || rawYear === 'all' ? true : item.year === rawYear));

      res.json({ pyqs: items });
    } catch (err) {
      console.error('Load PYQ error:', err);
      res.status(500).json({ error: 'Failed to load previous year question papers.' });
    }
  });

  app.post('/api/teacher/pyq', requireTeacher, docUpload.single('file'), async (req: AuthRequest, res: Response) => {
    const classLevel = classLevelEnum.safeParse(req.body.classLevel);
    const subject = subjectEnum.safeParse(req.body.subject);
    const year = z.string().trim().regex(/^\d{4}$/, 'Enter a 4-digit year (e.g. 2024)').safeParse(req.body.year);
    const title = z.string().trim().min(2, 'Paper title is required').max(160).safeParse(req.body.title);
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 600) : '';
    const isPublished = req.body.isPublished === 'false' || req.body.isPublished === false ? false : true;

    if (!classLevel.success || !subject.success || !year.success || !title.success) {
      if (req.file) safeUnlink(req.file.path);
      res.status(400).json({
        error:
          (!year.success ? year.error.issues[0]?.message : undefined) ??
          (!title.success ? title.error.issues[0]?.message : undefined) ??
          'Please fill class, subject, year, and title.',
      });
      return;
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Please upload a PDF or image question paper.' });
      return;
    }
    if (!verifyMagicBytesFromFile(file.path, file.mimetype)) {
      safeUnlink(file.path);
      res.status(400).json({ error: 'Uploaded file does not match its declared PDF/image type.' });
      return;
    }

    let storedPointer: string | null = null;
    try {
      await assertStorageQuota(file.size);
      const stored = await persistUploadedFile(file);
      storedPointer = stored.fileDataBase64;

      const [inserted] = await db
        .insert(studyNotes)
        .values({
          classLevel: classLevel.data,
          subject: subject.data,
          chapter: formatPyqChapter(year.data),
          topic: title.data,
          description: description || null,
          contentText: null,
          fileName: stored.fileName,
          fileMime: stored.fileMime,
          fileSize: stored.fileSize,
          fileDataBase64: stored.fileDataBase64,
          isPublished,
          uploadedByTeacherId: req.teacher!.id,
        })
        .returning();

      if (isPublished) {
        await createNotification({
          recipientType: classToRecipientKey(classLevel.data),
          category: 'note',
          title: `New PYQ Paper (${year.data}): ${title.data}`,
          message: `${subject.data} · ${classLevel.data}. Open PYQ Papers to view or download.`,
        });
      }
      await logActivity('teacher', req.teacher!.name, 'Uploaded PYQ', `${year.data} ${subject.data}: ${title.data}`, classLevel.data);

      res.status(201).json({
        pyq: {
          id: inserted.id,
          classLevel: inserted.classLevel,
          subject: inserted.subject,
          year: year.data,
          title: inserted.topic,
          description: inserted.description,
          fileName: inserted.fileName,
          fileMime: inserted.fileMime,
          fileSize: inserted.fileSize,
          isPublished: inserted.isPublished,
          createdAt: inserted.createdAt.toISOString(),
        },
      });
    } catch (err) {
      safeUnlink(file.path);
      cleanupStoredFile(storedPointer);
      const msg = err instanceof Error ? err.message : 'Failed to upload PYQ paper.';
      const status = msg.includes('Storage quota exceeded') ? 413 : 500;
      if (status === 500) console.error('Upload PYQ error:', err);
      res.status(status).json({ error: msg });
    }
  });

  app.delete('/api/teacher/pyq/:id', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid PYQ ID.' });
      return;
    }
    try {
      const deleted = await db
        .delete(studyNotes)
        .where(and(eq(studyNotes.id, id), like(studyNotes.chapter, `${PYQ_CHAPTER_PREFIX}%`)))
        .returning({
          id: studyNotes.id,
          topic: studyNotes.topic,
          classLevel: studyNotes.classLevel,
          fileDataBase64: studyNotes.fileDataBase64,
        });
      if (!deleted[0]) {
        res.status(404).json({ error: 'PYQ paper not found.' });
        return;
      }
      cleanupStoredFile(deleted[0].fileDataBase64);
      await logActivity('teacher', req.teacher!.name, 'Deleted PYQ', deleted[0].topic, deleted[0].classLevel);
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete PYQ error:', err);
      res.status(500).json({ error: 'Failed to delete PYQ paper.' });
    }
  });

  app.get('/api/pyq/:id/download', requireAnyAuth, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid PYQ ID.' });
      return;
    }
    try {
      const rows = await db
        .select()
        .from(studyNotes)
        .where(and(eq(studyNotes.id, id), like(studyNotes.chapter, `${PYQ_CHAPTER_PREFIX}%`)))
        .limit(1);
      const item = rows[0];
      if (!item || !item.fileDataBase64 || !item.fileMime) {
        res.status(404).json({ error: 'PYQ file not found.' });
        return;
      }
      if (req.role === 'student' && (!item.isPublished || item.classLevel !== req.student!.classLevel)) {
        res.status(403).json({ error: 'You do not have access to this PYQ paper.' });
        return;
      }
      const isInline =
        req.query.preview === '1' &&
        (item.fileMime.startsWith('image/') || item.fileMime === 'application/pdf');
      sendStoredFile(res, item, isInline, 'pyq-paper');
    } catch (err) {
      console.error('Download PYQ error:', err);
      res.status(500).json({ error: 'Failed to download PYQ paper.' });
    }
  });

  // ---------------- PUBLIC MEDIA LINKS ----------------
  app.get('/api/media-links', async (_req: Request, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(mediaLinks)
        .where(notInArray(mediaLinks.platform, [...RESERVED_MEDIA_PLATFORMS]))
        .orderBy(asc(mediaLinks.sortOrder), asc(mediaLinks.id));
      res.json({
        links: rows.map((l) => ({
          ...l,
          createdAt: l.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      console.error('Load media links error:', err);
      res.status(500).json({ error: 'Failed to load media links.' });
    }
  });

  // ---------------- ANDROID APK DOWNLOAD LINK ----------------
  app.get('/api/app-apk', async (_req: Request, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(mediaLinks)
        .where(eq(mediaLinks.platform, APK_PLATFORM_KEY))
        .orderBy(desc(mediaLinks.id))
        .limit(1);
      const row = rows[0];
      if (!row) {
        res.json({
          apk: {
            configured: false,
            url: null,
            versionLabel: null,
            notes: null,
            updatedAt: null,
          },
        });
        return;
      }
      res.json({
        apk: {
          configured: true,
          url: row.url,
          versionLabel: row.title,
          notes: row.description ?? null,
          updatedAt: row.createdAt.toISOString(),
        },
      });
    } catch (err) {
      console.error('Load APK info error:', err);
      res.status(500).json({ error: 'Failed to load APK download info.' });
    }
  });

  app.put('/api/teacher/app-apk', requireTeacher, async (req: AuthRequest, res: Response) => {
    const parsed = appApkSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Enter a valid HTTPS or HTTP APK download link.' });
      return;
    }
    try {
      const title = (parsed.data.versionLabel && parsed.data.versionLabel.trim()) || 'DhanushEdu Android App (.APK)';
      const description = parsed.data.notes && parsed.data.notes.trim() ? parsed.data.notes.trim() : null;
      const existing = await db
        .select()
        .from(mediaLinks)
        .where(eq(mediaLinks.platform, APK_PLATFORM_KEY))
        .orderBy(desc(mediaLinks.id))
        .limit(1);

      let saved;
      if (existing[0]) {
        const updated = await db
          .update(mediaLinks)
          .set({
            title,
            url: parsed.data.url,
            description,
            createdAt: new Date(),
          })
          .where(eq(mediaLinks.id, existing[0].id))
          .returning();
        saved = updated[0];
      } else {
        const inserted = await db
          .insert(mediaLinks)
          .values({
            platform: APK_PLATFORM_KEY,
            title,
            url: parsed.data.url,
            description,
            sortOrder: 999,
          })
          .returning();
        saved = inserted[0];
      }

      await logActivity('teacher', req.teacher!.name, 'Updated APK Link', title);
      res.json({
        apk: {
          configured: true,
          url: saved.url,
          versionLabel: saved.title,
          notes: saved.description ?? null,
          updatedAt: saved.createdAt.toISOString(),
        },
      });
    } catch (err) {
      console.error('Save APK info error:', err);
      res.status(500).json({ error: 'Failed to save APK download link.' });
    }
  });

  app.delete('/api/teacher/app-apk', requireTeacher, async (req: AuthRequest, res: Response) => {
    try {
      await db.delete(mediaLinks).where(eq(mediaLinks.platform, APK_PLATFORM_KEY));
      await logActivity('teacher', req.teacher!.name, 'Removed APK Link', 'Cleared direct Android APK download link');
      res.json({
        apk: {
          configured: false,
          url: null,
          versionLabel: null,
          notes: null,
          updatedAt: null,
        },
      });
    } catch (err) {
      console.error('Delete APK info error:', err);
      res.status(500).json({ error: 'Failed to remove APK download link.' });
    }
  });

  // ---------------- TEACHER MEDIA LINKS ----------------
  app.post('/api/teacher/media-links', requireTeacher, async (req: AuthRequest, res: Response) => {
    const parsed = mediaLinkSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid media link.' });
      return;
    }
    try {
      const inserted = await db
        .insert(mediaLinks)
        .values({
          platform: parsed.data.platform,
          title: parsed.data.title,
          url: parsed.data.url,
          description: parsed.data.description || null,
          sortOrder: parsed.data.sortOrder,
        })
        .returning();
      await logActivity('teacher', req.teacher!.name, 'Added Media Link', `${parsed.data.platform}: ${parsed.data.title}`);
      res.status(201).json({ link: { ...inserted[0], createdAt: inserted[0].createdAt.toISOString() } });
    } catch (err) {
      console.error('Create media link error:', err);
      res.status(500).json({ error: 'Failed to save media link.' });
    }
  });

  app.put('/api/teacher/media-links/:id', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid link ID.' });
      return;
    }
    const parsed = mediaLinkSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid media link.' });
      return;
    }
    try {
      const updated = await db
        .update(mediaLinks)
        .set({
          platform: parsed.data.platform,
          title: parsed.data.title,
          url: parsed.data.url,
          description: parsed.data.description || null,
          sortOrder: parsed.data.sortOrder,
        })
        .where(eq(mediaLinks.id, id))
        .returning();
      if (!updated[0]) {
        res.status(404).json({ error: 'Media link not found.' });
        return;
      }
      res.json({ link: { ...updated[0], createdAt: updated[0].createdAt.toISOString() } });
    } catch (err) {
      console.error('Update media link error:', err);
      res.status(500).json({ error: 'Failed to update media link.' });
    }
  });

  app.delete('/api/teacher/media-links/:id', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid link ID.' });
      return;
    }
    try {
      const deleted = await db
        .delete(mediaLinks)
        .where(and(eq(mediaLinks.id, id), notInArray(mediaLinks.platform, [...RESERVED_MEDIA_PLATFORMS])))
        .returning();
      if (!deleted[0]) {
        res.status(404).json({ error: 'Media link not found.' });
        return;
      }
      await logActivity('teacher', req.teacher!.name, 'Removed Media Link', `${deleted[0].platform}: ${deleted[0].title}`);
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete media link error:', err);
      res.status(500).json({ error: 'Failed to delete media link.' });
    }
  });

  // ---------------- TEACHER EXAMS ----------------
  app.get('/api/teacher/exams', requireTeacher, async (req: AuthRequest, res: Response) => {
    try {
      const rawClass = typeof req.query.classLevel === 'string' ? req.query.classLevel.trim() : '';
      const rawSubject = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';
      const classParam = rawClass && rawClass !== 'all' ? rawClass : undefined;
      const subjectParam = rawSubject && rawSubject !== 'all' ? rawSubject : undefined;

      const conds = [];
      if (classParam) conds.push(eq(exams.classLevel, classParam));
      if (subjectParam) conds.push(eq(exams.subject, subjectParam));

      const examRows = await db
        .select()
        .from(exams)
        .where(conds.length > 0 ? and(...conds) : undefined)
        .orderBy(desc(exams.createdAt));

      if (examRows.length === 0) {
        res.json({ exams: [] });
        return;
      }

      const ids = examRows.map((e) => e.id);
      const qCounts = await db
        .select({ examId: examQuestions.examId, count: sql<number>`count(*)::int` })
        .from(examQuestions)
        .where(inArray(examQuestions.examId, ids))
        .groupBy(examQuestions.examId);
      const sCounts = await db
        .select({ examId: examSubmissions.examId, count: sql<number>`count(*)::int` })
        .from(examSubmissions)
        .where(inArray(examSubmissions.examId, ids))
        .groupBy(examSubmissions.examId);

      const qMap = new Map(qCounts.map((r) => [r.examId, r.count]));
      const sMap = new Map(sCounts.map((r) => [r.examId, r.count]));
      const paperMap = await getExamPapersMap(ids);

      res.json({
        exams: examRows.map((e) => {
          const paper = paperMap.get(e.id);
          return {
            ...e,
            questionCount: qMap.get(e.id) ?? 0,
            submissionCount: sMap.get(e.id) ?? 0,
            paperNoteId: paper?.id ?? null,
            paperFileName: paper?.fileName ?? null,
            paperFileMime: paper?.fileMime ?? null,
            paperFileSize: paper?.fileSize ?? null,
            createdAt: e.createdAt.toISOString(),
            updatedAt: e.updatedAt.toISOString(),
          };
        }),
      });
    } catch (err) {
      console.error('List teacher exams error:', err);
      res.status(500).json({ error: 'Failed to load exams.' });
    }
  });

  app.get('/api/teacher/exams/:id', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid exam ID.' });
      return;
    }
    try {
      const examRows = await db.select().from(exams).where(eq(exams.id, id)).limit(1);
      const exam = examRows[0];
      if (!exam) {
        res.status(404).json({ error: 'Exam not found.' });
        return;
      }

      const questions = await db
        .select()
        .from(examQuestions)
        .where(eq(examQuestions.examId, id))
        .orderBy(asc(examQuestions.questionOrder), asc(examQuestions.id));

      const submissions = await db
        .select({
          id: examSubmissions.id,
          examId: examSubmissions.examId,
          studentId: examSubmissions.studentId,
          studentCode: students.studentCode,
          studentName: students.fullName,
          classLevel: students.classLevel,
          answersJson: examSubmissions.answersJson,
          questionMarksJson: examSubmissions.questionMarksJson,
          mcqScore: examSubmissions.mcqScore,
          manualScore: examSubmissions.manualScore,
          totalScore: examSubmissions.totalScore,
          gradingStatus: examSubmissions.gradingStatus,
          teacherFeedback: examSubmissions.teacherFeedback,
          submittedAt: examSubmissions.submittedAt,
        })
        .from(examSubmissions)
        .innerJoin(students, eq(examSubmissions.studentId, students.id))
        .where(eq(examSubmissions.examId, id))
        .orderBy(desc(examSubmissions.submittedAt));

      const paperMap = await getExamPapersMap([exam.id]);
      const paper = paperMap.get(exam.id);

      res.json({
        exam: {
          ...exam,
          paperNoteId: paper?.id ?? null,
          paperFileName: paper?.fileName ?? null,
          paperFileMime: paper?.fileMime ?? null,
          paperFileSize: paper?.fileSize ?? null,
          createdAt: exam.createdAt.toISOString(),
          updatedAt: exam.updatedAt.toISOString(),
          questions: questions.map((q) => ({
            ...q,
            options: q.options ?? [],
          })),
        },
        submissions: submissions.map((s) => ({
          id: s.id,
          examId: s.examId,
          studentId: s.studentId,
          studentCode: s.studentCode,
          studentName: s.studentName,
          classLevel: s.classLevel,
          answers: safeParseJson(s.answersJson, []),
          questionMarks: safeParseJson<Record<string, number>>(s.questionMarksJson, {}),
          mcqScore: s.mcqScore,
          manualScore: s.manualScore,
          totalScore: s.totalScore,
          gradingStatus: s.gradingStatus,
          teacherFeedback: s.teacherFeedback,
          submittedAt: s.submittedAt.toISOString(),
        })),
      });
    } catch (err) {
      console.error('Get teacher exam detail error:', err);
      res.status(500).json({ error: 'Failed to load exam details.' });
    }
  });

  app.post('/api/teacher/exams', requireTeacher, async (req: AuthRequest, res: Response) => {
    const parsed = createExamSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid exam details.' });
      return;
    }

    const d = parsed.data;
    const sumMarks = d.questions.reduce((sum, q) => sum + q.marks, 0);
    const totalMarks = sumMarks > 0 ? sumMarks : (d.totalMarksOverride ?? 100);
    const passingMarks = Math.min(d.passingMarks, totalMarks);

    try {
      const created = await db.transaction(async (tx) => {
        const [exam] = await tx
          .insert(exams)
          .values({
            classLevel: d.classLevel,
            subject: d.subject,
            examType: d.examType,
            title: d.title,
            instructions: d.instructions || null,
            durationMinutes: d.durationMinutes,
            totalMarks,
            passingMarks,
            isPublished: d.isPublished,
            resultsPublished: d.resultsPublished,
            createdByTeacherId: req.teacher!.id,
          })
          .returning();

        if (d.questions.length > 0) {
          await tx.insert(examQuestions).values(
            d.questions.map((q, idx) => ({
              examId: exam.id,
              questionOrder: idx + 1,
              questionType: q.questionType,
              questionText: q.questionText,
              options: q.questionType === 'mcq' ? (q.options ?? []) : [],
              correctOptionIndex: q.questionType === 'mcq' ? (q.correctOptionIndex ?? 0) : null,
              marks: q.marks,
            })),
          );
        }

        return exam;
      });

      if (d.isPublished) {
        await createNotification({
          recipientType: classToRecipientKey(d.classLevel),
          category: 'exam',
          title: `New ${d.examType}: ${d.title}`,
          message: `${d.subject} (${d.classLevel}) · ${totalMarks} marks · ${d.durationMinutes} min. Open Exams to attempt.`,
        });
      }
      await logActivity('teacher', req.teacher!.name, 'Created Exam', `${d.examType}: ${d.title} (${totalMarks} marks)`, d.classLevel);

      res.status(201).json({
        exam: {
          ...created,
          questionCount: d.questions.length,
          submissionCount: 0,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      });
    } catch (err) {
      console.error('Create exam error:', err);
      res.status(500).json({ error: 'Failed to create exam.' });
    }
  });

  app.put('/api/teacher/exams/:id', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid exam ID.' });
      return;
    }

    const parsed = createExamSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid exam update.' });
      return;
    }

    const d = parsed.data;
    const sumMarks = d.questions.reduce((sum, q) => sum + q.marks, 0);
    const totalMarks = sumMarks > 0 ? sumMarks : (d.totalMarksOverride ?? 100);
    const passingMarks = Math.min(d.passingMarks, totalMarks);

    try {
      const updated = await db.transaction(async (tx) => {
        const [exam] = await tx
          .update(exams)
          .set({
            classLevel: d.classLevel,
            subject: d.subject,
            examType: d.examType,
            title: d.title,
            instructions: d.instructions || null,
            durationMinutes: d.durationMinutes,
            totalMarks,
            passingMarks,
            isPublished: d.isPublished,
            resultsPublished: d.resultsPublished,
            updatedAt: new Date(),
          })
          .where(eq(exams.id, id))
          .returning();

        if (!exam) return null;

        // Only replace questions if no submissions exist yet, to preserve answer alignment
        const subCountRows = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(examSubmissions)
          .where(eq(examSubmissions.examId, id));
        const hasSubs = (subCountRows[0]?.count ?? 0) > 0;

        if (!hasSubs) {
          await tx.delete(examQuestions).where(eq(examQuestions.examId, id));
          if (d.questions.length > 0) {
            await tx.insert(examQuestions).values(
              d.questions.map((q, idx) => ({
                examId: id,
                questionOrder: idx + 1,
                questionType: q.questionType,
                questionText: q.questionText,
                options: q.questionType === 'mcq' ? (q.options ?? []) : [],
                correctOptionIndex: q.questionType === 'mcq' ? (q.correctOptionIndex ?? 0) : null,
                marks: q.marks,
              })),
            );
          }
        }

        return exam;
      });

      if (!updated) {
        res.status(404).json({ error: 'Exam not found.' });
        return;
      }

      await logActivity('teacher', req.teacher!.name, 'Updated Exam', d.title, d.classLevel);
      res.json({ exam: { ...updated, createdAt: updated.createdAt.toISOString(), updatedAt: updated.updatedAt.toISOString() } });
    } catch (err) {
      console.error('Update exam error:', err);
      res.status(500).json({ error: 'Failed to update exam.' });
    }
  });

  app.delete('/api/teacher/exams/:id', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid exam ID.' });
      return;
    }
    try {
      const deleted = await db.delete(exams).where(eq(exams.id, id)).returning();
      if (!deleted[0]) {
        res.status(404).json({ error: 'Exam not found.' });
        return;
      }
      const deletedPapers = await db
        .delete(studyNotes)
        .where(eq(studyNotes.chapter, formatExamPaperChapter(id)))
        .returning({ fileDataBase64: studyNotes.fileDataBase64 });
      for (const p of deletedPapers) cleanupStoredFile(p.fileDataBase64);
      await logActivity('teacher', req.teacher!.name, 'Deleted Exam', deleted[0].title, deleted[0].classLevel);
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete exam error:', err);
      res.status(500).json({ error: 'Failed to delete exam.' });
    }
  });

  // ---------------- FULL MARKS EXAM QUESTION PAPER UPLOAD ----------------
  app.post('/api/teacher/exams/:id/paper', requireTeacher, docUpload.single('file'), async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      if (req.file) safeUnlink(req.file.path);
      res.status(400).json({ error: 'Invalid exam ID.' });
      return;
    }
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Select a PDF or image file for the question paper.' });
      return;
    }
    if (!verifyMagicBytesFromFile(file.path, file.mimetype)) {
      safeUnlink(file.path);
      res.status(400).json({ error: 'Uploaded file does not match its declared PDF/image type.' });
      return;
    }
    let storedPointer: string | null = null;
    try {
      const examRows = await db.select().from(exams).where(eq(exams.id, id)).limit(1);
      const exam = examRows[0];
      if (!exam) {
        safeUnlink(file.path);
        res.status(404).json({ error: 'Exam not found.' });
        return;
      }

      const chapterKey = formatExamPaperChapter(id);
      const existingPapers = await db
        .select({ fileSize: studyNotes.fileSize, fileDataBase64: studyNotes.fileDataBase64 })
        .from(studyNotes)
        .where(eq(studyNotes.chapter, chapterKey));
      const replacingBytes = existingPapers.reduce((s, r) => s + (r.fileSize ?? 0), 0);

      await assertStorageQuota(file.size, replacingBytes);
      const stored = await persistUploadedFile(file);
      storedPointer = stored.fileDataBase64;

      await db.delete(studyNotes).where(eq(studyNotes.chapter, chapterKey));
      for (const oldPaper of existingPapers) cleanupStoredFile(oldPaper.fileDataBase64);

      const [saved] = await db
        .insert(studyNotes)
        .values({
          classLevel: exam.classLevel,
          subject: exam.subject,
          chapter: chapterKey,
          topic: `${exam.title} — Question Paper`,
          description: `Attached question paper for ${exam.examType}`,
          contentText: null,
          fileName: stored.fileName,
          fileMime: stored.fileMime,
          fileSize: stored.fileSize,
          fileDataBase64: stored.fileDataBase64,
          isPublished: true,
          uploadedByTeacherId: req.teacher!.id,
        })
        .returning();

      await logActivity('teacher', req.teacher!.name, 'Uploaded Exam Paper', `${exam.title}: ${saved.fileName}`, exam.classLevel);
      res.status(201).json({
        paper: {
          paperNoteId: saved.id,
          paperFileName: saved.fileName,
          paperFileMime: saved.fileMime,
          paperFileSize: saved.fileSize,
        },
      });
    } catch (err) {
      safeUnlink(file.path);
      cleanupStoredFile(storedPointer);
      const msg = err instanceof Error ? err.message : 'Failed to upload question paper.';
      const status = msg.includes('Storage quota exceeded') ? 413 : 500;
      if (status === 500) console.error('Upload exam paper error:', err);
      res.status(status).json({ error: msg });
    }
  });

  app.delete('/api/teacher/exams/:id/paper', requireTeacher, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid exam ID.' });
      return;
    }
    try {
      const deletedPapers = await db
        .delete(studyNotes)
        .where(eq(studyNotes.chapter, formatExamPaperChapter(id)))
        .returning({ fileDataBase64: studyNotes.fileDataBase64 });
      for (const p of deletedPapers) cleanupStoredFile(p.fileDataBase64);
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete exam paper error:', err);
      res.status(500).json({ error: 'Failed to remove question paper.' });
    }
  });

  app.get('/api/exams/:id/paper/download', requireAnyAuth, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid exam ID.' });
      return;
    }
    try {
      const examRows = await db.select().from(exams).where(eq(exams.id, id)).limit(1);
      const exam = examRows[0];
      if (!exam) {
        res.status(404).json({ error: 'Exam not found.' });
        return;
      }
      if (req.role === 'student' && (!exam.isPublished || exam.classLevel !== req.student!.classLevel)) {
        res.status(403).json({ error: 'You do not have access to this exam paper.' });
        return;
      }
      const rows = await db
        .select()
        .from(studyNotes)
        .where(eq(studyNotes.chapter, formatExamPaperChapter(id)))
        .limit(1);
      const paper = rows[0];
      if (!paper || !paper.fileDataBase64 || !paper.fileMime) {
        res.status(404).json({ error: 'No question paper uploaded for this exam.' });
        return;
      }
      const isInline =
        req.query.preview === '1' &&
        (paper.fileMime.startsWith('image/') || paper.fileMime === 'application/pdf');
      sendStoredFile(res, paper, isInline, 'question-paper');
    } catch (err) {
      console.error('Download exam paper error:', err);
      res.status(500).json({ error: 'Failed to download question paper.' });
    }
  });

  app.post('/api/teacher/exams/:id/submissions/:subId/grade', requireTeacher, async (req: AuthRequest, res: Response) => {
    const examId = Number(req.params.id);
    const subId = Number(req.params.subId);
    if (!Number.isInteger(examId) || examId <= 0 || !Number.isInteger(subId) || subId <= 0) {
      res.status(400).json({ error: 'Invalid exam or submission ID.' });
      return;
    }
    const parsed = gradeSubmissionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid grading values.' });
      return;
    }

    try {
      const examRows = await db.select().from(exams).where(eq(exams.id, examId)).limit(1);
      const exam = examRows[0];
      if (!exam) {
        res.status(404).json({ error: 'Exam not found.' });
        return;
      }

      const subRows = await db
        .select()
        .from(examSubmissions)
        .where(and(eq(examSubmissions.id, subId), eq(examSubmissions.examId, examId)))
        .limit(1);
      const sub = subRows[0];
      if (!sub) {
        res.status(404).json({ error: 'Submission not found.' });
        return;
      }

      const questions = await db.select().from(examQuestions).where(eq(examQuestions.examId, examId));
      let manualScore = 0;
      const sanitizedMarks: Record<string, number> = {};

      for (const q of questions) {
        if (q.questionType === 'descriptive') {
          const raw = parsed.data.questionMarks[String(q.id)] ?? 0;
          const clamped = Math.max(0, Math.min(q.marks, Math.round(raw)));
          sanitizedMarks[String(q.id)] = clamped;
          manualScore += clamped;
        }
      }

      const totalScore = sub.mcqScore + manualScore;
      const updated = await db
        .update(examSubmissions)
        .set({
          manualScore,
          totalScore,
          questionMarksJson: JSON.stringify(sanitizedMarks),
          gradingStatus: 'graded',
          teacherFeedback: parsed.data.teacherFeedback || null,
        })
        .where(eq(examSubmissions.id, subId))
        .returning();

      await createNotification({
        recipientType: 'student',
        studentId: sub.studentId,
        category: 'exam',
        title: `Exam Result Published: ${exam.title}`,
        message: `You scored ${totalScore} / ${exam.totalMarks} marks in ${exam.subject}.${parsed.data.teacherFeedback ? ` Feedback: ${parsed.data.teacherFeedback}` : ''}`,
      });

      res.json({
        submission: {
          ...updated[0],
          answers: safeParseJson(updated[0].answersJson, []),
          questionMarks: sanitizedMarks,
          submittedAt: updated[0].submittedAt.toISOString(),
        },
      });
    } catch (err) {
      console.error('Grade submission error:', err);
      res.status(500).json({ error: 'Failed to save marks.' });
    }
  });

  // ---------------- STUDENT EXAMS ----------------
  app.get('/api/student/exams', requireStudent, async (req: AuthRequest, res: Response) => {
    const student = req.student!;
    const rawSubject = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';
    const subjectParam = rawSubject && rawSubject !== 'all' ? rawSubject : undefined;

    try {
      const conds = [eq(exams.classLevel, student.classLevel), eq(exams.isPublished, true)];
      if (subjectParam) conds.push(eq(exams.subject, subjectParam));

      const examRows = await db
        .select()
        .from(exams)
        .where(and(...conds))
        .orderBy(desc(exams.createdAt));

      if (examRows.length === 0) {
        res.json({ exams: [] });
        return;
      }

      const ids = examRows.map((e) => e.id);
      const qCounts = await db
        .select({ examId: examQuestions.examId, count: sql<number>`count(*)::int` })
        .from(examQuestions)
        .where(inArray(examQuestions.examId, ids))
        .groupBy(examQuestions.examId);
      const mySubs = await db
        .select()
        .from(examSubmissions)
        .where(and(eq(examSubmissions.studentId, student.id), inArray(examSubmissions.examId, ids)));

      const qMap = new Map(qCounts.map((r) => [r.examId, r.count]));
      const subMap = new Map(mySubs.map((s) => [s.examId, s]));
      const paperMap = await getExamPapersMap(ids);

      res.json({
        exams: examRows.map((e) => {
          const sub = subMap.get(e.id);
          const paper = paperMap.get(e.id);
          return {
            ...e,
            questionCount: qMap.get(e.id) ?? 0,
            paperNoteId: paper?.id ?? null,
            paperFileName: paper?.fileName ?? null,
            paperFileMime: paper?.fileMime ?? null,
            paperFileSize: paper?.fileSize ?? null,
            mySubmission: sub
              ? {
                  id: sub.id,
                  examId: sub.examId,
                  studentId: sub.studentId,
                  answers: [],
                  questionMarks: safeParseJson<Record<string, number>>(sub.questionMarksJson, {}),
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
      });
    } catch (err) {
      console.error('List student exams error:', err);
      res.status(500).json({ error: 'Failed to load exams.' });
    }
  });

  app.get('/api/student/exams/:id', requireStudent, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    const student = req.student!;
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid exam ID.' });
      return;
    }

    try {
      const examRows = await db
        .select()
        .from(exams)
        .where(and(eq(exams.id, id), eq(exams.classLevel, student.classLevel), eq(exams.isPublished, true)))
        .limit(1);
      const exam = examRows[0];
      if (!exam) {
        res.status(404).json({ error: 'Exam not found for your class.' });
        return;
      }

      const subRows = await db
        .select()
        .from(examSubmissions)
        .where(and(eq(examSubmissions.examId, id), eq(examSubmissions.studentId, student.id)))
        .limit(1);
      const sub = subRows[0] ?? null;

      const questions = await db
        .select()
        .from(examQuestions)
        .where(eq(examQuestions.examId, id))
        .orderBy(asc(examQuestions.questionOrder), asc(examQuestions.id));

      const revealKeys = Boolean(sub && exam.resultsPublished);
      const paperMap = await getExamPapersMap([exam.id]);
      const paper = paperMap.get(exam.id);

      res.json({
        exam: {
          ...exam,
          paperNoteId: paper?.id ?? null,
          paperFileName: paper?.fileName ?? null,
          paperFileMime: paper?.fileMime ?? null,
          paperFileSize: paper?.fileSize ?? null,
          createdAt: exam.createdAt.toISOString(),
          updatedAt: exam.updatedAt.toISOString(),
          questions: questions.map((q) => ({
            id: q.id,
            questionOrder: q.questionOrder,
            questionType: q.questionType,
            questionText: q.questionText,
            options: q.options ?? [],
            // NEVER expose answer key before student submits!
            correctOptionIndex: revealKeys ? q.correctOptionIndex : undefined,
            marks: q.marks,
          })),
          mySubmission: sub
            ? {
                id: sub.id,
                examId: sub.examId,
                studentId: sub.studentId,
                answers: safeParseJson(sub.answersJson, []),
                questionMarks: safeParseJson<Record<string, number>>(sub.questionMarksJson, {}),
                mcqScore: exam.resultsPublished ? sub.mcqScore : 0,
                manualScore: exam.resultsPublished ? sub.manualScore : 0,
                totalScore: exam.resultsPublished ? sub.totalScore : 0,
                gradingStatus: sub.gradingStatus,
                teacherFeedback: exam.resultsPublished ? sub.teacherFeedback : null,
                submittedAt: sub.submittedAt.toISOString(),
              }
            : null,
        },
      });
    } catch (err) {
      console.error('Get student exam detail error:', err);
      res.status(500).json({ error: 'Failed to load exam.' });
    }
  });

  app.post('/api/student/exams/:id/submit', requireStudent, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    const student = req.student!;
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid exam ID.' });
      return;
    }

    const parsed = submitExamSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid submission payload.' });
      return;
    }

    try {
      const examRows = await db
        .select()
        .from(exams)
        .where(and(eq(exams.id, id), eq(exams.classLevel, student.classLevel), eq(exams.isPublished, true)))
        .limit(1);
      const exam = examRows[0];
      if (!exam) {
        res.status(404).json({ error: 'Exam not found for your class.' });
        return;
      }

      const existing = await db
        .select({ id: examSubmissions.id })
        .from(examSubmissions)
        .where(and(eq(examSubmissions.examId, id), eq(examSubmissions.studentId, student.id)))
        .limit(1);
      if (existing[0]) {
        res.status(409).json({ error: 'You have already submitted this exam.' });
        return;
      }

      const questions = await db.select().from(examQuestions).where(eq(examQuestions.examId, id));
      const answerMap = new Map(parsed.data.answers.map((a) => [a.questionId, a]));

      let mcqScore = 0;
      let hasDescriptive = false;

      const normalizedAnswers = questions.map((q) => {
        const a = answerMap.get(q.id);
        if (q.questionType === 'mcq') {
          const sel = a?.selectedOptionIndex ?? null;
          if (sel !== null && q.correctOptionIndex !== null && sel === q.correctOptionIndex) {
            mcqScore += q.marks;
          }
          return { questionId: q.id, selectedOptionIndex: sel };
        }
        hasDescriptive = true;
        return { questionId: q.id, answerText: (a?.answerText ?? '').trim().slice(0, 5000) };
      });

      const gradingStatus: 'graded' | 'pending_review' = hasDescriptive ? 'pending_review' : 'graded';
      const [sub] = await db
        .insert(examSubmissions)
        .values({
          examId: id,
          studentId: student.id,
          answersJson: JSON.stringify(normalizedAnswers),
          mcqScore,
          manualScore: 0,
          totalScore: mcqScore,
          questionMarksJson: JSON.stringify({}),
          gradingStatus,
        })
        .returning();

      await createNotification({
        recipientType: 'teacher',
        category: 'exam',
        title: `Exam Submitted: ${student.fullName}`,
        message: `${student.classLevel} · ${exam.title}. ${
          hasDescriptive
            ? `MCQ Score: ${mcqScore}. Written answers awaiting review.`
            : `Auto-graded Score: ${mcqScore} / ${exam.totalMarks}.`
        }`,
      });

      await logActivity(
        'student',
        student.fullName,
        'Submitted Exam',
        `${exam.title} (${mcqScore}/${exam.totalMarks}${hasDescriptive ? ' · review pending' : ''})`,
        student.classLevel,
      );

      res.status(201).json({
        submission: {
          id: sub.id,
          examId: sub.examId,
          studentId: sub.studentId,
          answers: normalizedAnswers,
          questionMarks: {},
          mcqScore: exam.resultsPublished ? mcqScore : 0,
          manualScore: 0,
          totalScore: exam.resultsPublished ? mcqScore : 0,
          gradingStatus,
          submittedAt: sub.submittedAt.toISOString(),
        },
      });
    } catch (err: unknown) {
      const pgCode = (err as { code?: string; cause?: { code?: string } })?.code ?? (err as { cause?: { code?: string } })?.cause?.code;
      if (pgCode === '23505') {
        res.status(409).json({ error: 'You have already submitted this exam.' });
        return;
      }
      console.error('Submit exam error:', err);
      res.status(500).json({ error: 'Failed to submit exam.' });
    }
  });
}
