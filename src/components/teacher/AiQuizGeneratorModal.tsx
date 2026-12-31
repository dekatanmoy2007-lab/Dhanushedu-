import React, { useState } from 'react';
import { Sparkles, Loader2, CheckCircle2, ArrowRight, RotateCcw } from 'lucide-react';
import { apiJson } from '../../lib/api.ts';
import { useCatalog } from '../../hooks/useCatalog.ts';
import type {
  AiQuizGeneratedResult,
  ClassLevel,
  ExamType,
  Subject,
} from '../../shared/types.ts';
import { Modal } from '../ui/Modal.tsx';

export function AiQuizGeneratorModal({
  open,
  onClose,
  defaultClass,
  defaultSubject,
  onUseGenerated,
  notify,
}: {
  open: boolean;
  onClose: () => void;
  defaultClass: ClassLevel;
  defaultSubject: Subject;
  onUseGenerated: (meta: {
    classLevel: ClassLevel;
    subject: Subject;
    examType: ExamType;
    quiz: AiQuizGeneratedResult;
  }) => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { classes, subjects } = useCatalog();
  const [classLevel, setClassLevel] = useState<ClassLevel>(defaultClass);
  const [subject, setSubject] = useState<Subject>(defaultSubject);
  const [topic, setTopic] = useState('');
  const [examType, setExamType] = useState<ExamType>('MCQ Quiz');
  const [difficulty, setDifficulty] = useState<'Easy' | 'Medium' | 'Hard'>('Medium');
  const [questionCount, setQuestionCount] = useState('10');
  const [language, setLanguage] = useState<'English' | 'Assamese' | 'Hindi'>('English');
  const [includeDescriptive, setIncludeDescriptive] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState<AiQuizGeneratedResult | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (topic.trim().length < 2) {
      notify('error', 'Please enter a topic or chapter name.');
      return;
    }
    setGenerating(true);
    try {
      const res = await apiJson<{ quiz: AiQuizGeneratedResult }>('/api/teacher/exams/ai-generate', {
        method: 'POST',
        body: JSON.stringify({
          classLevel,
          subject,
          topic: topic.trim(),
          examType,
          difficulty,
          questionCount: Number(questionCount) || 10,
          language,
          includeDescriptive: examType !== 'MCQ Quiz' && includeDescriptive,
        }),
      });
      setGenerated(res.quiz);
      notify('success', `Generated ${res.quiz.questions.length} questions successfully!`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'AI generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleApply = () => {
    if (!generated) return;
    onUseGenerated({
      classLevel,
      subject,
      examType,
      quiz: generated,
    });
    setGenerated(null);
    onClose();
  };

  const totalMarks = generated ? generated.questions.reduce((s, q) => s + q.marks, 0) : 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="AI Test & Quiz Generator"
      subtitle="Generate curriculum-aligned MCQs & class tests in seconds"
      maxWidth="max-w-3xl"
    >
      {!generated ? (
        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="p-4 rounded-xl bg-gradient-to-r from-[#1746A2] via-[#7545D6] to-[#36BDF8] text-white flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <Sparkles size={20} />
            </div>
            <div className="min-w-0">
              <p className="font-display font-bold text-sm">Instant Question Paper Builder</p>
              <p className="text-xs text-white/90">
                Choose your chapter, difficulty, and language — review & edit questions before publishing.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Class</label>
              <select
                value={classLevel}
                onChange={(e) => setClassLevel(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#243563] bg-white dark:bg-[#101B3D] text-sm text-slate-900 dark:text-white"
              >
                {classes.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Subject</label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#243563] bg-white dark:bg-[#101B3D] text-sm text-slate-900 dark:text-white"
              >
                {subjects.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Topic / Chapter Name *
              </label>
              <input
                type="text"
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Quadratic Equations, Electricity, Active & Passive Voice"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#243563] bg-white dark:bg-[#101B3D] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7545D6]/30 focus:border-[#7545D6]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Exam Type</label>
              <select
                value={examType}
                onChange={(e) => setExamType(e.target.value as ExamType)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#243563] bg-white dark:bg-[#101B3D] text-sm text-slate-900 dark:text-white"
              >
                <option value="MCQ Quiz">MCQ Quiz (Auto-Graded)</option>
                <option value="Class Test">Class Test</option>
                <option value="Full Marks Exam">Full Marks Exam</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Difficulty</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as 'Easy' | 'Medium' | 'Hard')}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#243563] bg-white dark:bg-[#101B3D] text-sm text-slate-900 dark:text-white"
              >
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Number of Questions (1–20)
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={questionCount}
                onChange={(e) => setQuestionCount(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#243563] bg-white dark:bg-[#101B3D] text-sm font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as 'English' | 'Assamese' | 'Hindi')}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#243563] bg-white dark:bg-[#101B3D] text-sm text-slate-900 dark:text-white"
              >
                <option value="English">English</option>
                <option value="Hindi">Hindi (हिन्दी)</option>
                <option value="Assamese">Assamese (অসমীয়া)</option>
              </select>
            </div>
          </div>

          {examType !== 'MCQ Quiz' && (
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={includeDescriptive}
                onChange={(e) => setIncludeDescriptive(e.target.checked)}
                className="rounded border-slate-300 text-[#7545D6] focus:ring-[#7545D6]"
              />
              Include written descriptive / short-answer questions alongside MCQs
            </label>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-200 dark:border-[#243563]">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#16244F] rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={generating}
              className="h-10 px-5 text-sm font-semibold text-white bg-gradient-to-r from-[#7545D6] to-[#1746A2] hover:opacity-95 rounded-lg inline-flex items-center gap-2 shadow-sm disabled:opacity-60"
            >
              {generating ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Generating Quiz...
                </>
              ) : (
                <>
                  <Sparkles size={16} />
                  Generate with AI
                </>
              )}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="font-display font-bold text-sm text-[#101B3D] dark:text-white truncate">
                  {generated.title}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 font-mono">
                  {generated.questions.length} Qs · {totalMarks} Marks · {generated.durationMinutes} min · Pass: {generated.passingMarks}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setGenerated(null)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] rounded-lg inline-flex items-center gap-1.5 hover:bg-slate-50"
            >
              <RotateCcw size={13} />
              Regenerate
            </button>
          </div>

          <div className="max-h-[48vh] overflow-y-auto space-y-3 pr-1">
            {generated.questions.map((q, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-[#243563] bg-slate-50/70 dark:bg-[#16244F]/50 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-[#101B3D] dark:text-white">
                    {idx + 1}. {q.questionText}
                  </p>
                  <span className="text-[11px] font-mono font-semibold text-[#1746A2] dark:text-[#36BDF8] bg-blue-50 dark:bg-[#1746A2]/30 px-2 py-0.5 rounded shrink-0">
                    {q.marks}m · {q.questionType === 'mcq' ? 'MCQ' : 'Written'}
                  </span>
                </div>
                {q.questionType === 'mcq' && q.options && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                    {q.options.map((opt, oi) => {
                      const isCorrect = q.correctOptionIndex === oi;
                      return (
                        <div
                          key={oi}
                          className={`text-xs px-2.5 py-1.5 rounded-lg border ${
                            isCorrect
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 font-semibold'
                              : 'bg-white dark:bg-[#101B3D] border-slate-200 dark:border-[#243563] text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {String.fromCharCode(65 + oi)}. {opt}
                          {isCorrect && ' ✓'}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-200 dark:border-[#243563]">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#16244F] rounded-lg"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="h-10 px-5 text-sm font-semibold text-white bg-gradient-to-r from-[#1746A2] to-[#7545D6] hover:opacity-95 rounded-lg inline-flex items-center gap-2 shadow-sm"
            >
              Use in Exam Form
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
