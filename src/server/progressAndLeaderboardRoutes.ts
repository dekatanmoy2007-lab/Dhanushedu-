import type { Express, Response } from 'express';
import { z } from 'zod';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { attendance, exams, examSubmissions, students } from '../db/schema.ts';
import { requireStudent, requireTeacher, type AuthRequest } from '../middleware/auth.ts';
import { getCurrentMonthIST } from '../lib/security.ts';
import { getStudentScheduleMap } from './catalog.ts';
import { generateQuizWithGemini } from './aiQuizGenerator.ts';
import type {
  ExamLeaderboardEntry,
  ExamLeaderboardResponse,
  ProgressReportCardData,
  ProgressReportExamItem,
} from '../shared/types.ts';

const aiQuizSchema = z.object({
  classLevel: z.string().trim().min(1).max(60),
  subject: z.string().trim().min(1).max(80),
  topic: z.string().trim().min(2, 'Enter a topic or chapter name.').max(200),
  examType: z.enum(['MCQ Quiz', 'Full Marks Exam', 'Class Test']).default('MCQ Quiz'),
  difficulty: z.enum(['Easy', 'Medium', 'Hard']).default('Medium'),
  questionCount: z.coerce.number().int().min(1).max(20).default(10),
  language: z.enum(['English', 'Assamese', 'Hindi']).default('English'),
  includeDescriptive: z.boolean().optional().default(false),
});

function computeGrade(percent: number): string {
  if (percent >= 90) return 'A+';
  if (percent >= 80) return 'A';
  if (percent >= 70) return 'B+';
  if (percent >= 60) return 'B';
  if (percent >= 50) return 'C';
  if (percent >= 35) return 'D';
  return 'F';
}

function buildDefaultRemarks(attPercent: number, avgScore: number, examCount: number): string {
  if (examCount === 0) {
    if (attPercent >= 85) return 'Excellent attendance and classroom discipline. Ready to perform strongly in upcoming exams.';
    if (attPercent >= 65) return 'Good attendance. Please stay consistent with daily revision to score well in upcoming tests.';
    return 'Attendance needs improvement. Regular class presence is strongly recommended for better learning progress.';
  }
  if (avgScore >= 85 && attPercent >= 85) {
    return 'Outstanding performance and regular attendance! Keep up this dedication and aim for even higher excellence.';
  }
  if (avgScore >= 70) {
    return 'Good academic progress and steady effort. Focus on revising weaker topics to push scores above 85%.';
  }
  if (avgScore >= 50) {
    return 'Satisfactory performance. Consistent daily practice and doubt clearing will help improve test marks significantly.';
  }
  return 'Needs extra focus and regular revision. Parents are requested to encourage daily study and regular tuition attendance.';
}

interface RawRankRow {
  studentId: number;
  studentCode: string;
  studentName: string;
  classLevel: string;
  examsCount: number;
  totalScore: number;
  maxMarks: number;
  gradingStatus?: 'graded' | 'pending_review';
  submittedAt?: string | null;
}

function buildRankedEntries(rows: RawRankRow[], currentStudentId?: number): ExamLeaderboardEntry[] {
  const sorted = [...rows]
    .map((r) => {
      const percentage = r.maxMarks > 0 ? Math.round((r.totalScore / r.maxMarks) * 1000) / 10 : 0;
      return { ...r, percentage };
    })
    .sort((a, b) => {
      if (b.percentage !== a.percentage) return b.percentage - a.percentage;
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (a.submittedAt && b.submittedAt) return a.submittedAt.localeCompare(b.submittedAt);
      return a.studentName.localeCompare(b.studentName);
    });

  const leaderScore = sorted[0]?.totalScore ?? 0;
  const total = sorted.length;

  return sorted.map((row, idx) => {
    const next = sorted[idx + 1] ?? null;
    const pointsAheadOfNext = next ? Math.round((row.totalScore - next.totalScore) * 10) / 10 : 0;
    const pointsBehindLeader = Math.round((leaderScore - row.totalScore) * 10) / 10;
    return {
      rank: idx + 1,
      studentId: row.studentId,
      studentCode: row.studentCode,
      studentName: row.studentName,
      classLevel: row.classLevel,
      examsCount: row.examsCount,
      totalScore: row.totalScore,
      maxMarks: row.maxMarks,
      percentage: row.percentage,
      gradingStatus: row.gradingStatus,
      submittedAt: row.submittedAt ?? null,
      pointsAheadOfNext: Math.max(0, pointsAheadOfNext),
      nextStudentName: next ? next.studentName : null,
      pointsBehindLeader: Math.max(0, pointsBehindLeader),
      aheadOfCount: Math.max(0, total - idx - 1),
      isCurrentStudent: currentStudentId !== undefined && row.studentId === currentStudentId,
    };
  });
}

async function fetchExamLeaderboard(
  examId: number,
  options: { requirePublished?: boolean; expectedClassLevel?: string; currentStudentId?: number },
): Promise<ExamLeaderboardResponse | null> {
  const conds = [eq(exams.id, examId)];
  if (options.expectedClassLevel) conds.push(eq(exams.classLevel, options.expectedClassLevel));
  if (options.requirePublished) {
    conds.push(eq(exams.isPublished, true), eq(exams.resultsPublished, true));
  }

  const [exam] = await db.select().from(exams).where(and(...conds)).limit(1);
  if (!exam) return null;

  const subs = await db
    .select({
      studentId: examSubmissions.studentId,
      studentCode: students.studentCode,
      studentName: students.fullName,
      classLevel: students.classLevel,
      totalScore: examSubmissions.totalScore,
      gradingStatus: examSubmissions.gradingStatus,
      submittedAt: examSubmissions.submittedAt,
    })
    .from(examSubmissions)
    .innerJoin(students, eq(examSubmissions.studentId, students.id))
    .where(and(eq(examSubmissions.examId, examId), eq(students.active, true)))
    .orderBy(desc(examSubmissions.totalScore), asc(examSubmissions.submittedAt));

  const entries = buildRankedEntries(
    subs.map((s) => ({
      studentId: s.studentId,
      studentCode: s.studentCode,
      studentName: s.studentName,
      classLevel: s.classLevel,
      examsCount: 1,
      totalScore: s.totalScore,
      maxMarks: exam.totalMarks,
      gradingStatus: s.gradingStatus as 'graded' | 'pending_review',
      submittedAt: s.submittedAt.toISOString(),
    })),
    options.currentStudentId,
  );

  return {
    scope: 'exam',
    title: exam.title,
    classLevel: exam.classLevel,
    subject: exam.subject,
    maxMarks: exam.totalMarks,
    examId: exam.id,
    totalParticipants: entries.length,
    entries,
  };
}

async function fetchOverallLeaderboard(options: {
  classLevel?: string;
  subject?: string;
  requirePublished?: boolean;
  currentStudentId?: number;
}): Promise<ExamLeaderboardResponse> {
  const examConds = [];
  if (options.classLevel) examConds.push(eq(exams.classLevel, options.classLevel));
  if (options.subject) examConds.push(eq(exams.subject, options.subject));
  if (options.requirePublished) {
    examConds.push(eq(exams.isPublished, true), eq(exams.resultsPublished, true));
  }

  const relevantExams = await db
    .select({ id: exams.id, totalMarks: exams.totalMarks })
    .from(exams)
    .where(examConds.length > 0 ? and(...examConds) : undefined);

  if (relevantExams.length === 0) {
    return {
      scope: 'overall',
      title: options.subject ? `${options.subject} Overall Leaderboard` : 'Overall Exam Leaderboard',
      classLevel: options.classLevel || 'All Classes',
      subject: options.subject,
      totalParticipants: 0,
      entries: [],
    };
  }

  const examIds = relevantExams.map((e) => e.id);
  const examMarksMap = new Map(relevantExams.map((e) => [e.id, e.totalMarks]));

  const subs = await db
    .select({
      examId: examSubmissions.examId,
      studentId: examSubmissions.studentId,
      studentCode: students.studentCode,
      studentName: students.fullName,
      classLevel: students.classLevel,
      totalScore: examSubmissions.totalScore,
      submittedAt: examSubmissions.submittedAt,
    })
    .from(examSubmissions)
    .innerJoin(students, eq(examSubmissions.studentId, students.id))
    .where(and(inArray(examSubmissions.examId, examIds), eq(students.active, true)));

  const aggMap = new Map<number, RawRankRow>();
  for (const s of subs) {
    const max = examMarksMap.get(s.examId) ?? 0;
    const prev = aggMap.get(s.studentId);
    const iso = s.submittedAt.toISOString();
    if (!prev) {
      aggMap.set(s.studentId, {
        studentId: s.studentId,
        studentCode: s.studentCode,
        studentName: s.studentName,
        classLevel: s.classLevel,
        examsCount: 1,
        totalScore: s.totalScore,
        maxMarks: max,
        submittedAt: iso,
      });
    } else {
      prev.examsCount += 1;
      prev.totalScore += s.totalScore;
      prev.maxMarks += max;
      if (!prev.submittedAt || iso < prev.submittedAt) prev.submittedAt = iso;
    }
  }

  const entries = buildRankedEntries(Array.from(aggMap.values()), options.currentStudentId);
  return {
    scope: 'overall',
    title: options.subject ? `${options.subject} Overall Leaderboard` : 'Overall Exam Leaderboard',
    classLevel: options.classLevel || 'All Classes',
    subject: options.subject,
    totalParticipants: entries.length,
    entries,
  };
}

export function registerProgressAndLeaderboardRoutes(app: Express) {
  // ---------------- 1. AI TEST & QUIZ GENERATOR ----------------
  app.post('/api/teacher/exams/ai-generate', requireTeacher, async (req: AuthRequest, res: Response) => {
    const parsed = aiQuizSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid quiz generation settings.' });
      return;
    }
    try {
      const result = await generateQuizWithGemini({
        classLevel: parsed.data.classLevel,
        subject: parsed.data.subject,
        topic: parsed.data.topic,
        examType: parsed.data.examType,
        difficulty: parsed.data.difficulty,
        questionCount: parsed.data.questionCount,
        language: parsed.data.language,
        includeDescriptive: parsed.data.includeDescriptive,
      });
      res.json({ quiz: result });
    } catch (err) {
      console.error('AI quiz generation error:', err);
      const message = err instanceof Error ? err.message : 'Failed to generate quiz with AI.';
      res.status(502).json({ error: message });
    }
  });

  // ---------------- 2. SMART PROGRESS REPORT CARD (TEACHER) ----------------
  app.get('/api/teacher/students/:id/progress-report', requireTeacher, async (req: AuthRequest, res: Response) => {
    const studentId = Number(req.params.id);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }
    const rawMonth = typeof req.query.month === 'string' ? req.query.month.trim() : '';
    const month = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : getCurrentMonthIST();

    try {
      const [student] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      const scheduleMap = await getStudentScheduleMap();
      const sched = scheduleMap.get(student.id);

      // Attendance since admission date
      const allAtt = await db
        .select()
        .from(attendance)
        .where(eq(attendance.studentId, student.id));

      const eligibleAtt = allAtt.filter((a) => !student.joiningDate || a.date >= student.joiningDate);
      const monthAtt = eligibleAtt.filter((a) => a.date.startsWith(month));

      const monthPresent = monthAtt.filter((a) => a.status === 'Present').length;
      const monthAbsent = monthAtt.filter((a) => a.status === 'Absent').length;
      const monthTotal = monthPresent + monthAbsent;
      const overallPresent = eligibleAtt.filter((a) => a.status === 'Present').length;
      const attendancePercent = monthTotal > 0 ? Math.round((monthPresent / monthTotal) * 100) : 0;

      const subjectList = Array.from(
        new Set([...(student.subjects ?? []), ...monthAtt.map((a) => a.subject).filter((s) => s !== 'All Subjects')]),
      );
      const subjectBreakdown = subjectList.map((subj) => {
        const subRows = monthAtt.filter((a) => a.subject === subj || a.subject === 'All Subjects');
        const present = subRows.filter((a) => a.status === 'Present').length;
        const absent = subRows.filter((a) => a.status === 'Absent').length;
        const total = present + absent;
        return {
          subject: subj,
          present,
          absent,
          total,
          percent: total > 0 ? Math.round((present / total) * 100) : 0,
        };
      });

      // Exam submissions for this student in selected month
      const studentSubs = await db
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
        .where(eq(examSubmissions.studentId, student.id))
        .orderBy(desc(examSubmissions.submittedAt));

      const monthSubs = studentSubs.filter((s) => s.submittedAt.toISOString().startsWith(month));

      // Compute rank per exam in the selected month
      const monthExamIds = monthSubs.map((s) => s.examId);
      const rankByExam = new Map<number, { rank: number; total: number }>();
      if (monthExamIds.length > 0) {
        const peerSubs = await db
          .select({
            examId: examSubmissions.examId,
            studentId: examSubmissions.studentId,
            totalScore: examSubmissions.totalScore,
            submittedAt: examSubmissions.submittedAt,
          })
          .from(examSubmissions)
          .where(inArray(examSubmissions.examId, monthExamIds));

        for (const eid of monthExamIds) {
          const peers = peerSubs
            .filter((p) => p.examId === eid)
            .sort((a, b) => {
              if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
              return a.submittedAt.getTime() - b.submittedAt.getTime();
            });
          const idx = peers.findIndex((p) => p.studentId === student.id);
          if (idx >= 0) rankByExam.set(eid, { rank: idx + 1, total: peers.length });
        }
      }

      const examItems: ProgressReportExamItem[] = monthSubs.map((s) => {
        const pct = s.totalMarks > 0 ? Math.round((s.totalScore / s.totalMarks) * 100) : 0;
        const rk = rankByExam.get(s.examId);
        return {
          examId: s.examId,
          title: s.title,
          subject: s.subject,
          examType: s.examType as ProgressReportExamItem['examType'],
          date: s.submittedAt.toISOString(),
          totalMarks: s.totalMarks,
          passingMarks: s.passingMarks,
          scoredMarks: s.totalScore,
          percentage: pct,
          grade: computeGrade(pct),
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

      // Overall class rank from leaderboard
      const classBoard = await fetchOverallLeaderboard({ classLevel: student.classLevel });
      const classRankEntry = classBoard.entries.find((e) => e.studentId === student.id);

      const report: ProgressReportCardData = {
        month,
        generatedAt: new Date().toISOString(),
        student: {
          id: student.id,
          studentCode: student.studentCode,
          fullName: student.fullName,
          fatherName: student.fatherName,
          phone: student.phone,
          classLevel: student.classLevel,
          subjects: student.subjects ?? [],
          joiningDate: student.joiningDate,
          batchName: sched?.batchName ?? null,
          classTime: sched?.classTime ?? null,
        },
        attendance: {
          presentDays: monthPresent,
          absentDays: monthAbsent,
          totalClasses: monthTotal,
          attendancePercent,
          overallPresentDays: overallPresent,
          subjectBreakdown,
        },
        exams: examItems,
        examSummary: {
          totalExamsTaken: examItems.length,
          totalMarksPossible,
          totalMarksScored,
          averagePercent,
          overallGrade: examItems.length > 0 ? computeGrade(averagePercent) : 'N/A',
          classRank: classRankEntry?.rank ?? null,
          classTotalStudents: classBoard.totalParticipants || null,
        },
        defaultRemarks: buildDefaultRemarks(attendancePercent, averagePercent, examItems.length),
      };

      res.json({ report });
    } catch (err) {
      console.error('Progress report error:', err);
      res.status(500).json({ error: 'Failed to generate progress report.' });
    }
  });

  // ---------------- 3. EXAM & CLASS LEADERBOARD (TEACHER) ----------------
  app.get('/api/teacher/exams/:id/leaderboard', requireTeacher, async (req: AuthRequest, res: Response) => {
    const examId = Number(req.params.id);
    if (!Number.isInteger(examId) || examId <= 0) {
      res.status(400).json({ error: 'Invalid exam ID.' });
      return;
    }
    try {
      const board = await fetchExamLeaderboard(examId, {});
      if (!board) {
        res.status(404).json({ error: 'Exam not found.' });
        return;
      }
      res.json({ leaderboard: board });
    } catch (err) {
      console.error('Teacher exam leaderboard error:', err);
      res.status(500).json({ error: 'Failed to load exam leaderboard.' });
    }
  });

  app.get('/api/teacher/leaderboard', requireTeacher, async (req: AuthRequest, res: Response) => {
    const rawClass = typeof req.query.classLevel === 'string' ? req.query.classLevel.trim() : '';
    const rawSubject = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';
    try {
      const board = await fetchOverallLeaderboard({
        classLevel: rawClass && rawClass !== 'all' ? rawClass : undefined,
        subject: rawSubject && rawSubject !== 'all' ? rawSubject : undefined,
      });
      res.json({ leaderboard: board });
    } catch (err) {
      console.error('Teacher overall leaderboard error:', err);
      res.status(500).json({ error: 'Failed to load leaderboard.' });
    }
  });

  // ---------------- 4. EXAM & CLASS LEADERBOARD (STUDENT — PRIVACY SCOPED) ----------------
  app.get('/api/student/exams/:id/leaderboard', requireStudent, async (req: AuthRequest, res: Response) => {
    const student = req.student!;
    const examId = Number(req.params.id);
    if (!Number.isInteger(examId) || examId <= 0) {
      res.status(400).json({ error: 'Invalid exam ID.' });
      return;
    }
    try {
      const board = await fetchExamLeaderboard(examId, {
        requirePublished: true,
        expectedClassLevel: student.classLevel,
        currentStudentId: student.id,
      });
      if (!board) {
        res.status(404).json({ error: 'Leaderboard is available only after results are published.' });
        return;
      }
      res.json({ leaderboard: board });
    } catch (err) {
      console.error('Student exam leaderboard error:', err);
      res.status(500).json({ error: 'Failed to load exam leaderboard.' });
    }
  });

  app.get('/api/student/leaderboard', requireStudent, async (req: AuthRequest, res: Response) => {
    const student = req.student!;
    const rawSubject = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';
    try {
      const board = await fetchOverallLeaderboard({
        classLevel: student.classLevel,
        subject: rawSubject && rawSubject !== 'all' ? rawSubject : undefined,
        requirePublished: true,
        currentStudentId: student.id,
      });
      res.json({ leaderboard: board });
    } catch (err) {
      console.error('Student overall leaderboard error:', err);
      res.status(500).json({ error: 'Failed to load class leaderboard.' });
    }
  });
}
