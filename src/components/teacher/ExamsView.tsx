import React, { useEffect, useState } from 'react';
import {
  Plus,
  Trash2,
  ClipboardList,
  Users,
  Pencil,
  CheckCircle2,
  Clock,
  ChevronDown,
  ChevronUp,
  Upload,
  FileText,
  Download,
  X,
  Eye,
  Loader2,
  Sparkles,
  Trophy,
} from 'lucide-react';
import {
  apiFetch,
  apiJson,
  downloadAuthedFile,
  evictCachedPreviewUrl,
  fetchCachedAuthedBlobUrl,
  prefetchAuthedFile,
} from '../../lib/api.ts';
import { formatDateShort, formatFileSize } from '../../lib/format.ts';
import { useCatalog } from '../../hooks/useCatalog.ts';
import type {
  ClassLevel,
  ExamQuestionRecord,
  ExamRecord,
  ExamSubmissionRecord,
  ExamType,
  Subject,
} from '../../shared/types.ts';
import { ConfirmDialog, EmptyState, Modal } from '../ui/Modal.tsx';
import { PdfInlineViewer } from '../ui/PdfInlineViewer.tsx';
import { AiQuizGeneratorModal } from './AiQuizGeneratorModal.tsx';
import { ExamLeaderboardModal } from '../shared/ExamLeaderboardModal.tsx';
import type { AiQuizGeneratedResult } from '../../shared/types.ts';

function makeMcqQuestion(order: number): ExamQuestionRecord {
  return {
    questionOrder: order,
    questionType: 'mcq',
    questionText: '',
    options: ['', '', '', ''],
    correctOptionIndex: 0,
    marks: 1,
  };
}

function makeDescQuestion(order: number): ExamQuestionRecord {
  return {
    questionOrder: order,
    questionType: 'descriptive',
    questionText: '',
    options: [],
    correctOptionIndex: null,
    marks: 5,
  };
}

export function ExamsView({
  fixedClass,
  notify,
}: {
  fixedClass?: ClassLevel;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { classes, subjects } = useCatalog();
  const [examsList, setExamsList] = useState<ExamRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [classFilter, setClassFilter] = useState<'all' | ClassLevel>(fixedClass ?? 'all');
  const [subjectFilter, setSubjectFilter] = useState<'all' | Subject>('all');

  // Editor modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [hasLockedSubs, setHasLockedSubs] = useState(false);
  const [classLevel, setClassLevel] = useState<ClassLevel>(fixedClass ?? 'Class 9');
  const [subject, setSubject] = useState<Subject>('Mathematics');
  const [examType, setExamType] = useState<ExamType>('MCQ Quiz');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [passingMarks, setPassingMarks] = useState('0');
  const [totalMarksOverride, setTotalMarksOverride] = useState('');
  const [paperFile, setPaperFile] = useState<File | null>(null);
  const [existingPaperName, setExistingPaperName] = useState<string | null>(null);
  const [existingPaperSize, setExistingPaperSize] = useState<number | null>(null);
  const [uploadingPaperId, setUploadingPaperId] = useState<number | null>(null);
  const [isPublished, setIsPublished] = useState(true);
  const [resultsPublished, setResultsPublished] = useState(true);
  const [questions, setQuestions] = useState<ExamQuestionRecord[]>([makeMcqQuestion(1)]);
  const [saving, setSaving] = useState(false);

  // Submissions modal
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [activeExam, setActiveExam] = useState<ExamRecord | null>(null);
  const [submissions, setSubmissions] = useState<ExamSubmissionRecord[]>([]);
  const [loadingSubs, setLoadingSubs] = useState(false);
  const [gradingSub, setGradingSub] = useState<ExamSubmissionRecord | null>(null);
  const [marksDraft, setMarksDraft] = useState<Record<string, number>>({});
  const [feedbackDraft, setFeedbackDraft] = useState('');
  const [savingGrade, setSavingGrade] = useState(false);

  // Direct question paper preview modal
  const [paperModalExam, setPaperModalExam] = useState<ExamRecord | null>(null);
  const [paperPreviewUrl, setPaperPreviewUrl] = useState<string | null>(null);
  const [loadingPaper, setLoadingPaper] = useState(false);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<ExamRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  // AI Quiz Generator & Leaderboard modals
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [leaderboardTarget, setLeaderboardTarget] = useState<{ open: boolean; examId: number | null; title?: string }>({
    open: false,
    examId: null,
  });

  const effectiveClass = fixedClass ?? (classFilter === 'all' ? '' : classFilter);

  const loadExams = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (effectiveClass) qs.set('classLevel', effectiveClass);
      const res = await apiJson<{ exams: ExamRecord[] }>(`/api/teacher/exams?${qs.toString()}`);
      setExamsList(res.exams);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load exams.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (fixedClass) setClassFilter(fixedClass);
  }, [fixedClass]);

  useEffect(() => {
    loadExams();
  }, [effectiveClass]);

  const openCreate = (preset: ExamType = 'MCQ Quiz', presetSubject?: Subject) => {
    const defaultClass = fixedClass ?? (classFilter === 'all' ? (classes[0] ?? 'Class 9') : classFilter);
    const defaultSubj = presetSubject ?? (subjects.includes('Mathematics') ? 'Mathematics' : (subjects[0] ?? 'Mathematics'));
    setEditingId(null);
    setHasLockedSubs(false);
    setClassLevel(defaultClass);
    setSubject(defaultSubj);
    setExamType(preset);
    setTitle('');
    setInstructions('');
    setDurationMinutes(preset === 'MCQ Quiz' ? '20' : '60');
    setPassingMarks('0');
    setTotalMarksOverride(preset === 'MCQ Quiz' ? '' : '100');
    setPaperFile(null);
    setExistingPaperName(null);
    setExistingPaperSize(null);
    setIsPublished(true);
    setResultsPublished(true);
    setQuestions(preset === 'Full Marks Exam' ? [] : [makeMcqQuestion(1)]);
    setEditorOpen(true);
  };

  const openEdit = async (examId: number) => {
    try {
      const res = await apiJson<{ exam: ExamRecord; submissions: ExamSubmissionRecord[] }>(
        `/api/teacher/exams/${examId}`,
      );
      const ex = res.exam;
      setEditingId(ex.id);
      setHasLockedSubs(res.submissions.length > 0);
      setClassLevel(ex.classLevel);
      setSubject(ex.subject);
      setExamType(ex.examType);
      setTitle(ex.title);
      setInstructions(ex.instructions ?? '');
      setDurationMinutes(String(ex.durationMinutes));
      setPassingMarks(String(ex.passingMarks));
      setTotalMarksOverride(ex.examType !== 'MCQ Quiz' ? String(ex.totalMarks) : '');
      setPaperFile(null);
      setExistingPaperName(ex.paperFileName ?? null);
      setExistingPaperSize(ex.paperFileSize ?? null);
      setIsPublished(ex.isPublished);
      setResultsPublished(ex.resultsPublished);
      setQuestions(ex.questions ?? []);
      setEditorOpen(true);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not open exam.');
    }
  };

  const openSubmissions = async (examId: number) => {
    setSubModalOpen(true);
    setLoadingSubs(true);
    setGradingSub(null);
    try {
      const res = await apiJson<{ exam: ExamRecord; submissions: ExamSubmissionRecord[] }>(
        `/api/teacher/exams/${examId}`,
      );
      setActiveExam(res.exam);
      setSubmissions(res.submissions);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not load submissions.');
      setSubModalOpen(false);
    } finally {
      setLoadingSubs(false);
    }
  };

  const updateQuestion = (idx: number, patch: Partial<ExamQuestionRecord>) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const updateOption = (qIdx: number, optIdx: number, val: string) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx) return q;
        const opts = [...(q.options ?? ['', '', '', ''])];
        opts[optIdx] = val;
        return { ...q, options: opts };
      }),
    );
  };

  const moveQuestion = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= questions.length) return;
    setQuestions((prev) => {
      const copy = [...prev];
      const tmp = copy[idx];
      copy[idx] = copy[target];
      copy[target] = tmp;
      return copy.map((q, i) => ({ ...q, questionOrder: i + 1 }));
    });
  };

  const totalMarksComputed = questions.reduce((s, q) => s + (Number(q.marks) || 0), 0);
  const displayTotalMarks =
    questions.length === 0 && examType !== 'MCQ Quiz'
      ? Number(totalMarksOverride) || 0
      : totalMarksComputed;

  const uploadExamPaperFile = async (examId: number, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await apiFetch(`/api/teacher/exams/${examId}/paper`, {
      method: 'POST',
      body: fd,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error ?? 'Failed to upload question paper.');
    evictCachedPreviewUrl(`/api/exams/${examId}/paper/`);
    return data;
  };

  const handleCardPaperUpload = async (examId: number, file: File) => {
    setUploadingPaperId(examId);
    try {
      await uploadExamPaperFile(examId, file);
      notify('success', 'Question paper uploaded successfully.');
      await loadExams();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Paper upload failed.');
    } finally {
      setUploadingPaperId(null);
    }
  };

  const handleRemovePaper = async (examId: number) => {
    try {
      await apiJson(`/api/teacher/exams/${examId}/paper`, { method: 'DELETE' });
      evictCachedPreviewUrl(`/api/exams/${examId}/paper/`);
      if (editingId === examId) {
        setExistingPaperName(null);
        setExistingPaperSize(null);
      }
      notify('success', 'Question paper removed.');
      await loadExams();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not remove question paper.');
    }
  };

  const handleDownloadPaper = async (ex: ExamRecord) => {
    if (!ex.paperFileName) return;
    try {
      await downloadAuthedFile(`/api/exams/${ex.id}/paper/download`, ex.paperFileName);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const openPaperPreview = async (ex: ExamRecord) => {
    if (!ex.paperFileName) return;
    setPaperModalExam(ex);
    setPaperPreviewUrl(null);
    setLoadingPaper(true);
    try {
      const url = await fetchCachedAuthedBlobUrl(`/api/exams/${ex.id}/paper/download?preview=1`);
      setPaperPreviewUrl(url);
    } catch {
      notify('error', 'Could not load question paper preview. Try downloading instead.');
    } finally {
      setLoadingPaper(false);
    }
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (examType === 'MCQ Quiz' && questions.length === 0) {
      notify('error', 'Add at least one MCQ question.');
      return;
    }
    if (examType !== 'MCQ Quiz' && questions.length === 0 && !paperFile && !existingPaperName) {
      notify('error', 'Upload a question paper PDF/image or add at least one question.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        classLevel,
        subject,
        examType,
        title: title.trim(),
        instructions: instructions.trim() || undefined,
        durationMinutes: Number(durationMinutes) || 30,
        passingMarks: Number(passingMarks) || 0,
        totalMarksOverride:
          examType !== 'MCQ Quiz' && questions.length === 0
            ? Math.max(1, Number(totalMarksOverride) || 100)
            : undefined,
        isPublished,
        resultsPublished,
        questions: questions.map((q) => ({
          questionType: q.questionType,
          questionText: q.questionText.trim(),
          options: q.questionType === 'mcq' ? (q.options ?? []).map((o) => o.trim()).filter(Boolean) : undefined,
          correctOptionIndex: q.questionType === 'mcq' ? (q.correctOptionIndex ?? 0) : null,
          marks: Number(q.marks) || 1,
        })),
      };

      let savedExamId = editingId;
      if (editingId) {
        await apiJson(`/api/teacher/exams/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        const res = await apiJson<{ exam: ExamRecord }>('/api/teacher/exams', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        savedExamId = res.exam.id;
      }

      if (paperFile && savedExamId) {
        await uploadExamPaperFile(savedExamId, paperFile);
      }

      notify(
        'success',
        editingId
          ? 'Exam updated.'
          : `${examType} created and ${isPublished ? 'published to students.' : 'saved as draft.'}`,
      );
      setEditorOpen(false);
      await loadExams();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save exam.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExam = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiJson(`/api/teacher/exams/${deleteTarget.id}`, { method: 'DELETE' });
      notify('success', 'Exam deleted.');
      setDeleteTarget(null);
      await loadExams();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to delete exam.');
    } finally {
      setDeleting(false);
    }
  };

  const startGrading = (sub: ExamSubmissionRecord) => {
    setGradingSub(sub);
    setMarksDraft({ ...sub.questionMarks });
    setFeedbackDraft(sub.teacherFeedback ?? '');
  };

  const handleSaveGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeExam || !gradingSub) return;
    setSavingGrade(true);
    try {
      const res = await apiJson<{ submission: ExamSubmissionRecord }>(
        `/api/teacher/exams/${activeExam.id}/submissions/${gradingSub.id}/grade`,
        {
          method: 'POST',
          body: JSON.stringify({
            questionMarks: marksDraft,
            teacherFeedback: feedbackDraft.trim() || undefined,
          }),
        },
      );
      setSubmissions((prev) =>
        prev.map((s) =>
          s.id === gradingSub.id
            ? {
                ...s,
                manualScore: res.submission.manualScore,
                totalScore: res.submission.totalScore,
                questionMarks: res.submission.questionMarks,
                gradingStatus: 'graded',
                teacherFeedback: res.submission.teacherFeedback,
              }
            : s,
        ),
      );
      setGradingSub(null);
      notify('success', 'Marks saved and student notified.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save marks.');
    } finally {
      setSavingGrade(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {!fixedClass && (
            <div className="inline-flex p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
              {(['all', ...classes] as const).map((cls) => (
                <button
                  key={cls}
                  type="button"
                  onClick={() => setClassFilter(cls)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    classFilter === cls ? 'bg-white text-[#1E3A8A] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cls === 'all' ? 'All Classes' : cls}
                </button>
              ))}
            </div>
          )}

          <div className="inline-flex p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
            {(['all', ...subjects] as const).map((sub) => (
              <button
                key={sub}
                type="button"
                onClick={() => setSubjectFilter(sub)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  subjectFilter === sub ? 'bg-white text-[#1E3A8A] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {sub === 'all' ? 'All Subjects' : sub}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setAiModalOpen(true)}
            className="h-9 px-3.5 text-xs font-semibold text-white bg-gradient-to-r from-[#7545D6] to-[#1746A2] hover:opacity-95 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs"
          >
            <Sparkles size={14} />
            AI Quiz Generator
          </button>
          <button
            type="button"
            onClick={() => setLeaderboardTarget({ open: true, examId: null })}
            className="h-9 px-3.5 text-xs font-semibold text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 hover:bg-amber-100 dark:hover:bg-amber-900/40 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Trophy size={14} />
            Leaderboard
          </button>
          <button
            type="button"
            onClick={() => openCreate('MCQ Quiz')}
            className="h-9 px-3.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus size={14} />
            New MCQ Quiz
          </button>
          <button
            type="button"
            onClick={() => openCreate('Full Marks Exam')}
            className="h-9 px-3.5 text-xs font-medium text-[#1E3A8A] bg-white border border-blue-200 hover:bg-blue-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus size={14} />
            Full Marks Exam
          </button>
        </div>
      </div>

      {/* Subject-Wise Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {subjects.map((subj) => {
          const subjExams = examsList.filter((ex) => ex.subject === subj);
          const subCount = subjExams.reduce((sum, ex) => sum + (ex.submissionCount ?? 0), 0);
          const active = subjectFilter === subj;
          return (
            <button
              key={subj}
              type="button"
              onClick={() => setSubjectFilter((prev) => (prev === subj ? 'all' : subj))}
              className={`text-left bg-white rounded-xl p-4 border transition-colors ${
                active
                  ? 'border-[#1D4ED8] ring-1 ring-[#1D4ED8]/20'
                  : 'border-slate-200 hover:border-blue-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-display font-semibold text-sm text-slate-900">{subj}</p>
                <span className="font-mono text-xs font-bold text-[#1E3A8A] tabular-nums">
                  {subjExams.length} {subjExams.length === 1 ? 'exam' : 'exams'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                {subCount} submission{subCount === 1 ? '' : 's'}
                {effectiveClass ? ` · ${effectiveClass}` : ' · All Classes'}
              </p>
            </button>
          );
        })}
      </div>

      {/* Exams Grouped Subject-Wise */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-44 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : (subjectFilter === 'all' ? examsList : examsList.filter((e) => e.subject === subjectFilter)).length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <EmptyState
            icon={<ClipboardList size={22} />}
            title={
              subjectFilter === 'all'
                ? 'No exams or quizzes yet'
                : `No ${subjectFilter} exams yet`
            }
            description="Create auto-graded MCQ quizzes, class tests, or full marks descriptive exams for Class 9 and Class 10."
            action={
              <button
                type="button"
                onClick={() => openCreate('MCQ Quiz', subjectFilter === 'all' ? 'Mathematics' : subjectFilter)}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
              >
                Create First {subjectFilter === 'all' ? 'Quiz' : `${subjectFilter} Quiz`}
              </button>
            }
          />
        </div>
      ) : (
        <div className="space-y-6">
          {(subjectFilter === 'all' ? subjects : [subjectFilter]).map((subj) => {
            const group = examsList.filter((ex) => ex.subject === subj);
            if (subjectFilter === 'all' && group.length === 0) return null;
            return (
              <section key={subj} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                  <div>
                    <h3 className="font-display font-bold text-base text-[#1E3A8A]">
                      {subj} ({group.length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      {effectiveClass ? `${effectiveClass} quizzes & exams` : 'All classes quizzes & exams'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreate('MCQ Quiz', subj)}
                    className="px-3 py-1.5 text-xs font-medium text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Plus size={13} />
                    New {subj} Quiz
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {group.map((ex) => (
                    <div
                      key={ex.id}
                      className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-blue-300 transition-colors"
                    >
                      <div>
                        <p className="text-xs text-slate-500">
                          <span className="font-medium text-[#1D4ED8]">{ex.classLevel}</span> · {ex.subject} · {ex.examType}
                        </p>
                        <h3 className="font-display font-semibold text-base text-slate-900 mt-1.5 leading-snug">
                          {ex.title}
                        </h3>

                        <div className="mt-3 grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-xs">
                          <div>
                            <p className="text-slate-400">Questions</p>
                            <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">{ex.questionCount ?? 0}</p>
                          </div>
                          <div>
                            <p className="text-slate-400">Total Marks</p>
                            <p className="font-mono font-semibold text-[#1E3A8A] tabular-nums mt-0.5">{ex.totalMarks}</p>
                          </div>
                          <div>
                            <p className="text-slate-400">Duration</p>
                            <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">{ex.durationMinutes}m</p>
                          </div>
                        </div>

                        {ex.paperFileName ? (
                          <div
                            onMouseEnter={() => prefetchAuthedFile(`/api/exams/${ex.id}/paper/download?preview=1`)}
                            onTouchStart={() => prefetchAuthedFile(`/api/exams/${ex.id}/paper/download?preview=1`)}
                            className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-blue-50/70 border border-blue-100 px-2.5 py-2 text-xs"
                          >
                            <button
                              type="button"
                              onClick={() => openPaperPreview(ex)}
                              className="inline-flex items-center gap-1.5 text-[#1E3A8A] hover:text-[#1D4ED8] min-w-0 cursor-pointer"
                              title="Open question paper directly"
                            >
                              <FileText size={13} className="shrink-0" />
                              <span className="truncate font-mono underline decoration-blue-300 underline-offset-2">{ex.paperFileName}</span>
                            </button>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openPaperPreview(ex)}
                                title="Preview question paper"
                                className="p-1 text-[#1D4ED8] hover:bg-blue-100 rounded cursor-pointer"
                              >
                                <Eye size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadPaper(ex)}
                                title="Download question paper"
                                className="p-1 text-[#1D4ED8] hover:bg-blue-100 rounded cursor-pointer"
                              >
                                <Download size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemovePaper(ex.id)}
                                title="Remove question paper"
                                className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          </div>
                        ) : (
                          ex.examType !== 'MCQ Quiz' && (
                            <label className="mt-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-dashed border-blue-300 text-[#1D4ED8] hover:bg-blue-50 text-xs font-medium cursor-pointer">
                              <Upload size={13} />
                              {uploadingPaperId === ex.id ? 'Uploading...' : 'Upload Question Paper'}
                              <input
                                type="file"
                                accept=".pdf,image/png,image/jpeg,image/webp"
                                className="hidden"
                                disabled={uploadingPaperId === ex.id}
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) handleCardPaperUpload(ex.id, f);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          )
                        )}

                        <p className="mt-2.5 text-xs text-slate-500">
                          Status:{' '}
                          <span className={ex.isPublished ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                            {ex.isPublished ? 'Published' : 'Draft'}
                          </span>{' '}
                          · {formatDateShort(ex.createdAt)}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => openSubmissions(ex.id)}
                            className="px-3 py-1.5 text-xs font-medium text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Users size={13} />
                            Submissions ({ex.submissionCount ?? 0})
                          </button>
                          <button
                            type="button"
                            onClick={() => setLeaderboardTarget({ open: true, examId: ex.id, title: ex.title })}
                            title="View exam leaderboard"
                            className="px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Trophy size={13} />
                            Rank
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(ex.id)}
                            title="Edit exam"
                            aria-label="Edit exam"
                            className="p-1.5 rounded-md text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(ex)}
                            title="Delete exam"
                            aria-label="Delete exam"
                            className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Exam Builder Modal */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingId ? 'Edit Exam / Quiz' : `Create ${examType}`}
        subtitle={`Total Marks: ${displayTotalMarks} · ${questions.length} typed question(s)`}
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSaveExam} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class *</label>
              <select
                value={classLevel}
                onChange={(e) => setClassLevel(e.target.value as ClassLevel)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {classes.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject *</label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value as Subject)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {subjects.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Exam Type *</label>
              <select
                value={examType}
                onChange={(e) => setExamType(e.target.value as ExamType)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="MCQ Quiz">MCQ Quiz</option>
                <option value="Full Marks Exam">Full Marks Exam</option>
                <option value="Class Test">Class Test</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
            <div className="sm:col-span-6">
              <label className="block text-xs font-medium text-slate-700 mb-1">Exam Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Quadratic Equations Weekly Quiz"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">Duration (min) *</label>
              <input
                type="number"
                min="5"
                max="300"
                required
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">Pass Marks</label>
              <input
                type="number"
                min="0"
                value={passingMarks}
                onChange={(e) => setPassingMarks(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </div>
          </div>

          {examType !== 'MCQ Quiz' && (
            <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-[#1E3A8A]">
                    Upload Question Paper (PDF or Image)
                  </h4>
                  <p className="text-[11px] text-slate-600">
                    For Full Marks Exams or Class Tests, you can upload the paper directly without typing every question.
                  </p>
                </div>
                {questions.length === 0 && (
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    Full Marks:
                    <input
                      type="number"
                      min="1"
                      max="1000"
                      value={totalMarksOverride}
                      onChange={(e) => setTotalMarksOverride(e.target.value)}
                      className="w-20 h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs"
                    />
                  </label>
                )}
              </div>

              <label className="flex items-center justify-center gap-2 p-3 border-2 border-dashed border-blue-300 bg-white hover:border-[#1D4ED8] rounded-lg cursor-pointer text-xs text-slate-700">
                <Upload size={15} className="text-[#1D4ED8]" />
                <span>{paperFile ? `${paperFile.name} (${formatFileSize(paperFile.size)})` : 'Choose PDF, PNG, JPG, or WEBP (max 100 MB)'}</span>
                <input
                  type="file"
                  accept=".pdf,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => setPaperFile(e.target.files?.[0] ?? null)}
                />
              </label>

              {existingPaperName && !paperFile && (
                <div className="flex items-center justify-between text-xs text-slate-700">
                  <span className="inline-flex items-center gap-1.5 font-mono truncate">
                    <FileText size={13} className="text-[#1D4ED8]" />
                    Current paper: {existingPaperName}
                    {existingPaperSize ? ` (${formatFileSize(existingPaperSize)})` : ''}
                  </span>
                  {editingId && (
                    <button
                      type="button"
                      onClick={() => handleRemovePaper(editingId)}
                      className="text-red-600 hover:underline shrink-0"
                    >
                      Remove
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Instructions (optional)</label>
            <input
              type="text"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="e.g. Attempt all questions. No negative marking."
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-6 text-sm text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
                className="w-4 h-4 accent-[#1D4ED8]"
              />
              Publish to {classLevel} students
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={resultsPublished}
                onChange={(e) => setResultsPublished(e.target.checked)}
                className="w-4 h-4 accent-[#1D4ED8]"
              />
              Show results & MCQ keys after submit
            </label>
          </div>

          {/* Questions Builder */}
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h4 className="font-display font-semibold text-sm text-slate-900">
                Questions ({questions.length}) · Total {displayTotalMarks} Marks
              </h4>
              {!hasLockedSubs && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setQuestions((p) => [...p, makeMcqQuestion(p.length + 1)])}
                    className="px-3 py-1.5 text-xs font-medium text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md inline-flex items-center gap-1"
                  >
                    <Plus size={13} />
                    Add MCQ
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuestions((p) => [...p, makeDescQuestion(p.length + 1)])}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1"
                  >
                    <Plus size={13} />
                    Add Written Question
                  </button>
                </div>
              )}
            </div>

            {hasLockedSubs && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Students have already submitted this exam, so question structure is locked. You can still update title, instructions, and publish settings.
              </p>
            )}

            <div className="space-y-4">
              {questions.map((q, idx) => (
                <div key={idx} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1E3A8A]">
                      Q{idx + 1} · {q.questionType === 'mcq' ? 'Multiple Choice (MCQ)' : 'Written / Full Marks'}
                    </span>
                    <div className="flex items-center gap-2">
                      <label className="text-xs text-slate-600 inline-flex items-center gap-1">
                        Marks:
                        <input
                          type="number"
                          min="1"
                          max="100"
                          disabled={hasLockedSubs}
                          value={q.marks}
                          onChange={(e) => updateQuestion(idx, { marks: Number(e.target.value) || 1 })}
                          className="w-16 h-7 px-2 rounded border border-slate-300 bg-white font-mono text-xs"
                        />
                      </label>
                      {!hasLockedSubs && (
                        <>
                          <button
                            type="button"
                            onClick={() => moveQuestion(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                            aria-label="Move up"
                          >
                            <ChevronUp size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveQuestion(idx, 1)}
                            disabled={idx === questions.length - 1}
                            className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                            aria-label="Move down"
                          >
                            <ChevronDown size={15} />
                          </button>
                          {questions.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setQuestions((p) => p.filter((_, i) => i !== idx))}
                              className="p-1 text-slate-400 hover:text-red-600"
                              aria-label="Remove question"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <textarea
                    rows={2}
                    required
                    disabled={hasLockedSubs}
                    value={q.questionText}
                    onChange={(e) => updateQuestion(idx, { questionText: e.target.value })}
                    placeholder="Enter question statement..."
                    className="w-full p-2.5 rounded-lg border border-slate-300 bg-white text-sm"
                  />

                  {q.questionType === 'mcq' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {(q.options ?? ['', '', '', '']).map((opt, optIdx) => (
                        <div key={optIdx} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`correct-${idx}`}
                            disabled={hasLockedSubs}
                            checked={(q.correctOptionIndex ?? 0) === optIdx}
                            onChange={() => updateQuestion(idx, { correctOptionIndex: optIdx })}
                            title="Mark as correct option"
                            className="accent-emerald-600 shrink-0"
                          />
                          <input
                            type="text"
                            required
                            disabled={hasLockedSubs}
                            value={opt}
                            onChange={(e) => updateOption(idx, optIdx, e.target.value)}
                            placeholder={`Option ${String.fromCharCode(65 + optIdx)}`}
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                          />
                        </div>
                      ))}
                      <p className="sm:col-span-2 text-[11px] text-slate-500">
                        Select the radio button beside the correct answer.
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create & Save Exam'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Submissions & Grading Modal */}
      <Modal
        open={subModalOpen}
        onClose={() => {
          setSubModalOpen(false);
          setGradingSub(null);
        }}
        title={activeExam ? `Submissions: ${activeExam.title}` : 'Exam Submissions'}
        subtitle={activeExam ? `${activeExam.classLevel} · ${activeExam.subject} · Total ${activeExam.totalMarks} Marks` : ''}
        maxWidth="max-w-3xl"
      >
        {loadingSubs ? (
          <div className="py-10 text-center text-sm text-slate-500">Loading submissions...</div>
        ) : gradingSub && activeExam ? (
          <form onSubmit={handleSaveGrade} className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <p className="font-semibold text-slate-900">
                  {gradingSub.studentName}{' '}
                  <span className="font-mono text-xs text-slate-500">({gradingSub.studentCode})</span>
                </p>
                <p className="text-xs text-slate-500">MCQ Auto-Score: {gradingSub.mcqScore} marks</p>
              </div>
              <button
                type="button"
                onClick={() => setGradingSub(null)}
                className="text-xs text-[#1D4ED8] hover:underline"
              >
                Back to list
              </button>
            </div>

            <div className="space-y-4">
              {(activeExam.questions ?? []).map((q, idx) => {
                const ans = gradingSub.answers.find((a) => a.questionId === q.id);
                const qKey = String(q.id);
                return (
                  <div key={q.id} className="p-4 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                    <div className="flex justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#1E3A8A]">
                        Q{idx + 1} ({q.questionType === 'mcq' ? 'MCQ' : 'Written'})
                      </span>
                      <span className="font-mono text-slate-500">Max {q.marks} marks</span>
                    </div>
                    <p className="text-sm text-slate-900 font-medium">{q.questionText}</p>

                    {q.questionType === 'mcq' ? (
                      <div className="text-xs text-slate-600 space-y-1">
                        <p>
                          Student chose:{' '}
                          <strong>
                            {ans?.selectedOptionIndex !== null && ans?.selectedOptionIndex !== undefined
                              ? `${String.fromCharCode(65 + ans.selectedOptionIndex)}. ${q.options?.[ans.selectedOptionIndex] ?? ''}`
                              : 'Not answered'}
                          </strong>
                        </p>
                        <p className="text-emerald-700">
                          Correct answer:{' '}
                          <strong>
                            {q.correctOptionIndex !== null && q.correctOptionIndex !== undefined
                              ? `${String.fromCharCode(65 + q.correctOptionIndex)}. ${q.options?.[q.correctOptionIndex] ?? ''}`
                              : '—'}
                          </strong>
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="p-3 rounded bg-white border border-slate-200 text-sm text-slate-800 whitespace-pre-wrap">
                          {ans?.answerText?.trim() ? ans.answerText : <em className="text-slate-400">No answer written.</em>}
                        </div>
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                          Marks Awarded (0–{q.marks}):
                          <input
                            type="number"
                            min="0"
                            max={q.marks}
                            value={marksDraft[qKey] ?? 0}
                            onChange={(e) =>
                              setMarksDraft((p) => ({
                                ...p,
                                [qKey]: Math.max(0, Math.min(q.marks, Number(e.target.value) || 0)),
                              }))
                            }
                            className="w-20 h-8 px-2 rounded border border-slate-300 bg-white font-mono"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Teacher Feedback (optional)</label>
              <textarea
                rows={2}
                value={feedbackDraft}
                onChange={(e) => setFeedbackDraft(e.target.value)}
                placeholder="Write brief feedback for the student..."
                className="w-full p-2.5 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setGradingSub(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingGrade}
                className="px-5 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg disabled:opacity-60"
              >
                {savingGrade ? 'Saving...' : 'Save & Publish Marks'}
              </button>
            </div>
          </form>
        ) : submissions.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">No students have submitted this exam yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-3">Student</th>
                  <th className="py-2.5 px-3 text-right">MCQ</th>
                  <th className="py-2.5 px-3 text-right">Written</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {submissions.map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3">
                      <p className="font-medium text-slate-900">{sub.studentName}</p>
                      <p className="text-xs font-mono text-slate-500">{sub.studentCode}</p>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{sub.mcqScore}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{sub.manualScore}</td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-[#1E3A8A] tabular-nums">
                      {sub.totalScore} / {activeExam?.totalMarks ?? 0}
                    </td>
                    <td className="py-3 px-3 text-xs whitespace-nowrap">
                      {sub.gradingStatus === 'graded' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 size={13} />
                          Graded
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                          <Clock size={13} />
                          Needs Review
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => startGrading(sub)}
                        className="px-3 py-1.5 text-xs font-medium text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md"
                      >
                        {sub.gradingStatus === 'pending_review' ? 'Grade Now' : 'Review'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(paperModalExam)}
        onClose={() => {
          setPaperModalExam(null);
          setPaperPreviewUrl(null);
          setLoadingPaper(false);
        }}
        title={paperModalExam?.title ?? 'Question Paper'}
        subtitle={paperModalExam?.paperFileName ?? ''}
        maxWidth="max-w-4xl"
      >
        {loadingPaper ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 size={20} className="animate-spin text-[#1D4ED8]" />
            Opening question paper...
          </div>
        ) : paperPreviewUrl && paperModalExam?.paperFileMime?.startsWith('image/') ? (
          <img
            src={paperPreviewUrl}
            alt={paperModalExam.title}
            className="w-full max-h-[70vh] object-contain rounded-lg border border-slate-200 bg-slate-50"
          />
        ) : paperPreviewUrl && paperModalExam?.paperFileMime === 'application/pdf' ? (
          <PdfInlineViewer
            src={paperPreviewUrl}
            title={paperModalExam.title}
            className="w-full h-[70vh]"
          />
        ) : (
          <p className="py-8 text-center text-sm text-slate-500">Preview unavailable. Please download the file.</p>
        )}
        {paperModalExam && (
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => handleDownloadPaper(paperModalExam)}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg inline-flex items-center gap-1.5"
            >
              <Download size={14} />
              Download Question Paper
            </button>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Exam?"
        message={deleteTarget ? `Permanently delete "${deleteTarget.title}" and all student submissions?` : ''}
        confirmLabel="Delete Exam"
        danger
        loading={deleting}
        onConfirm={handleDeleteExam}
        onCancel={() => setDeleteTarget(null)}
      />

      <AiQuizGeneratorModal
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        defaultClass={fixedClass ?? (classFilter === 'all' ? (classes[0] ?? 'Class 9') : classFilter)}
        defaultSubject={subjectFilter === 'all' ? (subjects[0] ?? 'Mathematics') : subjectFilter}
        notify={notify}
        onUseGenerated={({ classLevel: c, subject: s, examType: et, quiz }: { classLevel: ClassLevel; subject: Subject; examType: ExamType; quiz: AiQuizGeneratedResult }) => {
          setEditingId(null);
          setHasLockedSubs(false);
          setClassLevel(c);
          setSubject(s);
          setExamType(et);
          setTitle(quiz.title);
          setInstructions(quiz.instructions);
          setDurationMinutes(String(quiz.durationMinutes));
          setPassingMarks(String(quiz.passingMarks));
          setTotalMarksOverride('');
          setPaperFile(null);
          setExistingPaperName(null);
          setExistingPaperSize(null);
          setIsPublished(true);
          setResultsPublished(true);
          setQuestions(quiz.questions);
          setEditorOpen(true);
          notify('success', 'AI questions loaded into exam form. Review & save to publish!');
        }}
      />

      <ExamLeaderboardModal
        open={leaderboardTarget.open}
        onClose={() => setLeaderboardTarget({ open: false, examId: null })}
        role="teacher"
        examId={leaderboardTarget.examId}
        examTitle={leaderboardTarget.title}
        defaultClass={fixedClass ?? (classFilter === 'all' ? 'all' : classFilter)}
        notify={notify}
      />
    </div>
  );
}
