import { useEffect, useState } from 'react';
import {
  ClipboardList,
  Clock,
  CheckCircle2,
  ArrowLeft,
  Play,
  Eye,
  Download,
  FileText,
  Trophy,
} from 'lucide-react';
import { apiJson, downloadAuthedFile, fetchCachedAuthedBlobUrl, prefetchAuthedFile } from '../../lib/api.ts';
import { formatDateShort, formatFileSize } from '../../lib/format.ts';
import { useCatalog } from '../../hooks/useCatalog.ts';
import type {
  ExamAnswerItem,
  ExamRecord,
  Subject,
} from '../../shared/types.ts';
import { EmptyState, Modal } from '../ui/Modal.tsx';
import { PdfInlineViewer } from '../ui/PdfInlineViewer.tsx';
import { ExamLeaderboardModal } from '../shared/ExamLeaderboardModal.tsx';

export function StudentExamsView({
  classLevel,
  notify,
}: {
  classLevel: string;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { subjects } = useCatalog();
  const [examsList, setExamsList] = useState<ExamRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [subjectFilter, setSubjectFilter] = useState<'all' | Subject>('all');
  const [paperModalExam, setPaperModalExam] = useState<ExamRecord | null>(null);
  const [paperPreviewUrl, setPaperPreviewUrl] = useState<string | null>(null);
  const [loadingPaper, setLoadingPaper] = useState(false);

  const [activeExam, setActiveExam] = useState<ExamRecord | null>(null);
  const [loadingExam, setLoadingExam] = useState(false);
  const [answers, setAnswers] = useState<Record<number, ExamAnswerItem>>({});
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [leaderboardTarget, setLeaderboardTarget] = useState<{ open: boolean; examId: number | null; title?: string }>({
    open: false,
    examId: null,
  });

  const loadList = async () => {
    setLoading(true);
    try {
      const res = await apiJson<{ exams: ExamRecord[] }>('/api/student/exams');
      setExamsList(res.exams);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load exams.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadList();
  }, []);

  const openExam = async (examId: number) => {
    setLoadingExam(true);
    try {
      const res = await apiJson<{ exam: ExamRecord }>(`/api/student/exams/${examId}`);
      setActiveExam(res.exam);
      if (!res.exam.mySubmission) {
        const init: Record<number, ExamAnswerItem> = {};
        for (const q of res.exam.questions ?? []) {
          if (q.id) init[q.id] = { questionId: q.id, selectedOptionIndex: null, answerText: '' };
        }
        setAnswers(init);
        setRemainingSec(res.exam.durationMinutes * 60);
      } else {
        setRemainingSec(null);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to open exam.');
    } finally {
      setLoadingExam(false);
    }
  };

  // Countdown timer when taking an active unsubmitted exam
  useEffect(() => {
    if (!activeExam || activeExam.mySubmission || remainingSec === null) return;
    if (remainingSec <= 0) {
      handleSubmit(true);
      return;
    }
    const timer = window.setTimeout(() => setRemainingSec((s) => (s !== null ? s - 1 : null)), 1000);
    return () => window.clearTimeout(timer);
  }, [remainingSec, activeExam]);

  const handleSubmit = async (auto = false) => {
    if (!activeExam || submitting) return;
    setSubmitting(true);
    try {
      const payload = {
        answers: Object.values(answers),
      };
      await apiJson(`/api/student/exams/${activeExam.id}/submit`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      notify(
        'success',
        auto ? 'Time ended — exam submitted automatically.' : 'Exam submitted successfully!',
      );
      await openExam(activeExam.id);
      await loadList();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  // Preview blob URLs are managed by the shared quick-open cache.

  const openPaperPreview = async (ex: ExamRecord) => {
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

  const handleDownloadPaper = async (ex: ExamRecord) => {
    if (!ex.paperFileName) return;
    try {
      await downloadAuthedFile(`/api/exams/${ex.id}/paper/download`, ex.paperFileName);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Active exam view (taking or reviewing result)
  if (activeExam) {
    const sub = activeExam.mySubmission;
    const isReview = Boolean(sub);

    return (
      <div className="space-y-5 max-w-4xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setActiveExam(null);
              setRemainingSec(null);
            }}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft size={16} />
            Back to Exams
          </button>

          {!isReview && remainingSec !== null && (
            <div
              className={`px-3.5 py-1.5 rounded-lg border font-mono text-sm font-semibold tabular-nums inline-flex items-center gap-2 ${
                remainingSec < 120
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-blue-50 border-blue-200 text-[#1E3A8A]'
              }`}
            >
              <Clock size={15} />
              Time Left: {formatTimer(remainingSec)}
            </div>
          )}
        </div>

        {/* Exam Header */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
          <p className="text-xs text-slate-500">
            <span className="font-medium text-[#1D4ED8]">{activeExam.classLevel}</span> · {activeExam.subject} · {activeExam.examType}
          </p>
          <h2 className="font-display text-xl font-bold text-slate-900">{activeExam.title}</h2>
          <p className="text-xs font-mono text-slate-500 tabular-nums">
            Total Marks: {activeExam.totalMarks} · Duration: {activeExam.durationMinutes} min
            {activeExam.passingMarks > 0 ? ` · Passing: ${activeExam.passingMarks}` : ''}
          </p>
          {activeExam.instructions && (
            <p className="text-sm text-slate-600 pt-2 border-t border-slate-100">{activeExam.instructions}</p>
          )}

          {activeExam.paperFileName && (
            <div className="mt-3 p-3 rounded-lg bg-blue-50/70 border border-blue-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[#1E3A8A] min-w-0">
                <FileText size={16} className="shrink-0" />
                <span className="truncate font-mono font-medium">
                  {activeExam.paperFileName}
                  {activeExam.paperFileSize ? ` (${formatFileSize(activeExam.paperFileSize)})` : ''}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openPaperPreview(activeExam)}
                  className="px-3 py-1.5 text-xs font-medium text-[#1E3A8A] bg-white border border-blue-200 hover:bg-blue-50 rounded-lg inline-flex items-center gap-1.5"
                >
                  <Eye size={13} />
                  View Paper
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadPaper(activeExam)}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg inline-flex items-center gap-1.5"
                >
                  <Download size={13} />
                  Download
                </button>
              </div>
            </div>
          )}

          {sub && (
            <div className="mt-4 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500">Submission Status</p>
                <p className="font-semibold text-sm text-emerald-700 flex items-center gap-1.5 mt-0.5">
                  <CheckCircle2 size={16} />
                  {sub.gradingStatus === 'pending_review'
                    ? 'Submitted — Written answers awaiting teacher review'
                    : 'Submitted & Graded'}
                </p>
              </div>
              {activeExam.resultsPublished && (
                <div className="text-right">
                  <p className="text-xs text-slate-500">Your Score</p>
                  <p className="font-mono text-2xl font-bold text-[#1E3A8A] tabular-nums">
                    {sub.totalScore} / {activeExam.totalMarks}
                  </p>
                </div>
              )}
            </div>
          )}

          {sub?.teacherFeedback && (
            <div className="mt-3 p-3 rounded-lg bg-blue-50/70 border border-blue-100 text-sm text-slate-700">
              <strong className="text-[#1E3A8A]">Teacher Feedback:</strong> {sub.teacherFeedback}
            </div>
          )}
        </div>

        {/* Questions */}
        <div className="space-y-4">
          {(activeExam.questions ?? []).map((q, idx) => {
            const qid = q.id!;
            const studentAns = isReview
              ? sub?.answers.find((a) => a.questionId === qid)
              : answers[qid];

            return (
              <div key={qid} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#1E3A8A]">
                    Q{idx + 1} · {q.questionType === 'mcq' ? 'MCQ' : 'Written Answer'}
                  </span>
                  <span className="font-mono text-slate-500 tabular-nums">{q.marks} mark(s)</span>
                </div>
                <p className="text-sm font-medium text-slate-900 leading-relaxed whitespace-pre-wrap">
                  {q.questionText}
                </p>

                {q.questionType === 'mcq' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    {(q.options ?? []).map((opt, optIdx) => {
                      const selected = studentAns?.selectedOptionIndex === optIdx;
                      const isCorrect = activeExam.resultsPublished && q.correctOptionIndex === optIdx;
                      const isWrongChoice = isReview && activeExam.resultsPublished && selected && !isCorrect;

                      let borderClass = 'border-slate-200 hover:border-blue-300 bg-white';
                      if (isReview && isCorrect) borderClass = 'border-emerald-500 bg-emerald-50 text-emerald-900';
                      else if (isWrongChoice) borderClass = 'border-red-400 bg-red-50 text-red-900';
                      else if (selected) borderClass = 'border-[#1D4ED8] bg-blue-50 text-[#1E3A8A]';

                      return (
                        <button
                          key={optIdx}
                          type="button"
                          disabled={isReview}
                          onClick={() =>
                            setAnswers((prev) => ({
                              ...prev,
                              [qid]: { questionId: qid, selectedOptionIndex: optIdx },
                            }))
                          }
                          className={`text-left px-3.5 py-2.5 rounded-lg border text-sm transition-colors flex items-start gap-2.5 ${borderClass}`}
                        >
                          <span className="font-mono font-semibold text-xs mt-0.5">
                            {String.fromCharCode(65 + optIdx)}.
                          </span>
                          <span className="flex-1">{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : isReview ? (
                  <div className="space-y-1.5">
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-800 whitespace-pre-wrap">
                      {studentAns?.answerText?.trim() ? studentAns.answerText : <em className="text-slate-400">No answer submitted.</em>}
                    </div>
                    {activeExam.resultsPublished && sub?.questionMarks && qid in sub.questionMarks && (
                      <p className="text-xs font-mono text-[#1E3A8A]">
                        Marks awarded: {sub.questionMarks[String(qid)]} / {q.marks}
                      </p>
                    )}
                  </div>
                ) : (
                  <textarea
                    rows={4}
                    value={answers[qid]?.answerText ?? ''}
                    onChange={(e) =>
                      setAnswers((prev) => ({
                        ...prev,
                        [qid]: { questionId: qid, answerText: e.target.value },
                      }))
                    }
                    placeholder="Write your complete answer here..."
                    className="w-full p-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                  />
                )}
              </div>
            );
          })}
        </div>

        {!isReview && (activeExam.questions?.length ?? 0) > 0 && (
          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmit(false)}
              className="px-6 py-3 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-semibold text-sm rounded-xl transition-colors disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Exam'}
            </button>
          </div>
        )}

        <Modal
          open={Boolean(paperModalExam)}
          onClose={() => {
            setPaperModalExam(null);
            setPaperPreviewUrl(null);
          }}
          title={paperModalExam?.title ?? 'Question Paper'}
          subtitle={paperModalExam?.paperFileName ?? ''}
          maxWidth="max-w-4xl"
        >
          {loadingPaper ? (
            <div className="py-12 text-center text-sm text-slate-500">Loading question paper...</div>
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
      </div>
    );
  }

  // Exam List View
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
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

        <button
          type="button"
          onClick={() => setLeaderboardTarget({ open: true, examId: null })}
          className="h-9 px-3.5 text-xs font-semibold text-amber-900 bg-gradient-to-r from-[#FFC83D] to-[#F59E0B] hover:opacity-95 rounded-lg inline-flex items-center gap-1.5 shadow-xs whitespace-nowrap"
        >
          <Trophy size={14} />
          Class Leaderboard
        </button>
      </div>

      {/* Subject-Wise Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {subjects.map((subj) => {
          const group = examsList.filter((ex) => ex.subject === subj);
          const done = group.filter((ex) => Boolean(ex.mySubmission)).length;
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
                  {group.length} available
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                {done} completed · {Math.max(0, group.length - done)} pending
              </p>
            </button>
          );
        })}
      </div>

      {loading || loadingExam ? (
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
                ? `No ${classLevel} exams published yet`
                : `No ${subjectFilter} exams published yet`
            }
            description="When your teacher publishes MCQ quizzes or full marks exams for your class, they will appear here."
          />
        </div>
      ) : (
        <div className="space-y-6">
          {(subjectFilter === 'all' ? subjects : [subjectFilter]).map((subj) => {
            const group = examsList.filter((ex) => ex.subject === subj);
            if (subjectFilter === 'all' && group.length === 0) return null;
            return (
              <section key={subj} className="space-y-3">
                <div className="pb-2 border-b border-slate-200">
                  <h3 className="font-display font-bold text-base text-[#1E3A8A]">
                    {subj} ({group.length})
                  </h3>
                  <p className="text-xs text-slate-500">{classLevel} quizzes & exams</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {group.map((ex) => {
                    const sub = ex.mySubmission;
                    return (
                      <div
                        key={ex.id}
                        className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-blue-300 transition-colors"
                      >
                        <div>
                          <p className="text-xs text-slate-500">
                            <span className="font-medium text-[#1D4ED8]">{ex.subject}</span> · {ex.examType}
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
                              <p className="text-slate-400">Marks</p>
                              <p className="font-mono font-semibold text-[#1E3A8A] tabular-nums mt-0.5">{ex.totalMarks}</p>
                            </div>
                            <div>
                              <p className="text-slate-400">Duration</p>
                              <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">{ex.durationMinutes}m</p>
                            </div>
                          </div>

                          {ex.paperFileName && (
                            <button
                              type="button"
                              onMouseEnter={() => prefetchAuthedFile(`/api/exams/${ex.id}/paper/download?preview=1`)}
                              onTouchStart={() => prefetchAuthedFile(`/api/exams/${ex.id}/paper/download?preview=1`)}
                              onClick={() => openPaperPreview(ex)}
                              className="mt-3 w-full flex items-center justify-between gap-2 rounded-lg bg-blue-50/70 border border-blue-100 px-2.5 py-1.5 text-xs text-[#1E3A8A] hover:bg-blue-100/70 transition-colors cursor-pointer"
                            >
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                <FileText size={13} className="shrink-0" />
                                <span className="truncate font-mono">{ex.paperFileName}</span>
                              </span>
                              <Eye size={13} className="shrink-0" />
                            </button>
                          )}
                        </div>

                        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                          {sub ? (
                            <span className="text-xs font-mono font-semibold text-emerald-700 tabular-nums">
                              {ex.resultsPublished
                                ? sub.gradingStatus === 'pending_review'
                                  ? 'Review Pending'
                                  : `Score: ${sub.totalScore}/${ex.totalMarks}`
                                : 'Submitted'}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400 tabular-nums">{formatDateShort(ex.createdAt)}</span>
                          )}

                          <div className="flex items-center gap-1.5 shrink-0">
                            {sub && ex.resultsPublished && (
                              <button
                                type="button"
                                onClick={() => setLeaderboardTarget({ open: true, examId: ex.id, title: ex.title })}
                                className="px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <Trophy size={13} />
                                Rank
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openExam(ex.id)}
                              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap ${
                                sub
                                  ? 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                                  : 'text-white bg-[#1D4ED8] hover:bg-[#1E40AF]'
                              }`}
                            >
                              {sub ? <Eye size={13} /> : <Play size={13} />}
                              {sub ? 'View Result' : (ex.questionCount ?? 0) === 0 && ex.paperFileName ? 'Open Paper' : 'Start Exam'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(paperModalExam)}
        onClose={() => {
          setPaperModalExam(null);
          setPaperPreviewUrl(null);
        }}
        title={paperModalExam?.title ?? 'Question Paper'}
        subtitle={paperModalExam?.paperFileName ?? ''}
        maxWidth="max-w-4xl"
      >
        {loadingPaper ? (
          <div className="py-12 text-center text-sm text-slate-500">Loading question paper...</div>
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

      <ExamLeaderboardModal
        open={leaderboardTarget.open}
        onClose={() => setLeaderboardTarget({ open: false, examId: null })}
        role="student"
        examId={leaderboardTarget.examId}
        examTitle={leaderboardTarget.title}
        defaultClass={classLevel}
        notify={notify}
      />
    </div>
  );
}
