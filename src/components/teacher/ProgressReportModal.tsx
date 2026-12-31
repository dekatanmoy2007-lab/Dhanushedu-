import { useEffect, useState } from 'react';
import { FileDown, Loader2, Award, CalendarCheck, BookOpen } from 'lucide-react';
import { apiJson } from '../../lib/api.ts';
import { downloadProgressReportCardPDF } from '../../lib/pdf.ts';
import { formatDateShort, formatMonthName, getCurrentMonthISTClient } from '../../lib/format.ts';
import type { ProgressReportCardData } from '../../shared/types.ts';
import { Modal } from '../ui/Modal.tsx';

const REMARK_PRESETS = [
  'Outstanding performance and regular attendance! Keep up the great work.',
  'Good progress. Stay consistent with daily practice and revision.',
  'Satisfactory effort. Needs more focus on weak chapters before the next exam.',
  'Attendance needs improvement. Please attend classes regularly for better results.',
];

export function ProgressReportModal({
  open,
  onClose,
  studentId,
  studentName,
  initialMonth,
  notify,
}: {
  open: boolean;
  onClose: () => void;
  studentId: number | null;
  studentName?: string;
  initialMonth?: string;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [month, setMonth] = useState(initialMonth || getCurrentMonthISTClient());
  const [report, setReport] = useState<ProgressReportCardData | null>(null);
  const [remarks, setRemarks] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (initialMonth) setMonth(initialMonth);
  }, [initialMonth]);

  useEffect(() => {
    if (!open || !studentId) return;
    let active = true;
    setLoading(true);
    apiJson<{ report: ProgressReportCardData }>(
      `/api/teacher/students/${studentId}/progress-report?month=${encodeURIComponent(month)}`,
    )
      .then((res) => {
        if (!active) return;
        setReport(res.report);
        setRemarks(res.report.defaultRemarks);
      })
      .catch((err) => {
        if (!active) return;
        setReport(null);
        notify('error', err instanceof Error ? err.message : 'Failed to load progress report.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, studentId, month]);

  const handleDownload = () => {
    if (!report) return;
    try {
      downloadProgressReportCardPDF({
        ...report,
        teacherRemarks: remarks.trim() || report.defaultRemarks,
      });
      notify('success', `Report Card PDF downloaded for ${report.student.fullName}.`);
    } catch {
      notify('error', 'Failed to generate Report Card PDF.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Smart Progress Report Card"
      subtitle={studentName ? `Monthly PDF report for ${studentName}` : 'Attendance, exam marks & teacher remarks'}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Month Selector */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#16244F] border border-slate-200 dark:border-[#243563]">
          <div className="flex items-center gap-2.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Select Month:</label>
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2D4073] bg-white dark:bg-[#101B3D] text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>
          {report && (
            <span className="text-xs font-mono text-[#1746A2] dark:text-[#36BDF8] font-semibold">
              {report.student.studentCode} · {report.student.classLevel}
            </span>
          )}
        </div>

        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 size={22} className="animate-spin text-[#1746A2]" />
            Loading report card preview...
          </div>
        ) : !report ? (
          <div className="py-10 text-center text-sm text-slate-500">Could not load student report data.</div>
        ) : (
          <div className="space-y-4">
            {/* KPI Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-gradient-to-br from-[#1746A2] to-[#36BDF8] text-white">
                <p className="text-[11px] font-semibold opacity-90 flex items-center gap-1">
                  <CalendarCheck size={12} /> Attendance
                </p>
                <p className="font-mono text-xl font-bold mt-1">{report.attendance.attendancePercent}%</p>
                <p className="text-[11px] opacity-85 font-mono">
                  {report.attendance.presentDays}/{report.attendance.totalClasses} classes
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-gradient-to-br from-[#7545D6] to-[#1746A2] text-white">
                <p className="text-[11px] font-semibold opacity-90 flex items-center gap-1">
                  <BookOpen size={12} /> Exams Taken
                </p>
                <p className="font-mono text-xl font-bold mt-1">{report.examSummary.totalExamsTaken}</p>
                <p className="text-[11px] opacity-85 font-mono">
                  {report.examSummary.totalMarksScored}/{report.examSummary.totalMarksPossible} marks
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-[#16244F] border border-blue-200 dark:border-[#243563]">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Average Score</p>
                <p className="font-mono text-xl font-bold text-[#1746A2] dark:text-[#36BDF8] mt-1">
                  {report.examSummary.averagePercent}%
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{formatMonthName(report.month)}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50">
                <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                  <Award size={12} /> Grade / Rank
                </p>
                <p className="font-mono text-xl font-bold text-amber-900 dark:text-amber-200 mt-1">
                  {report.examSummary.overallGrade}
                </p>
                <p className="text-[11px] text-amber-700 dark:text-amber-400 font-mono">
                  {report.examSummary.classRank ? `Rank #${report.examSummary.classRank}` : 'Unranked'}
                </p>
              </div>
            </div>

            {/* Subject Attendance Preview */}
            <div className="rounded-xl border border-slate-200 dark:border-[#243563] overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#16244F] border-b border-slate-200 dark:border-[#243563] text-xs font-bold text-[#101B3D] dark:text-white">
                Subject-Wise Attendance
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50/50 dark:bg-[#101B3D] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-[#243563]">
                    <tr>
                      <th className="py-2 px-3">Subject</th>
                      <th className="py-2 px-3 text-center">Present</th>
                      <th className="py-2 px-3 text-center">Absent</th>
                      <th className="py-2 px-3 text-center">Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1D2D59]">
                    {report.attendance.subjectBreakdown.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-3 px-3 text-center text-slate-400">
                          No attendance records for this month.
                        </td>
                      </tr>
                    ) : (
                      report.attendance.subjectBreakdown.map((s) => (
                        <tr key={s.subject}>
                          <td className="py-2 px-3 font-medium text-[#101B3D] dark:text-white">{s.subject}</td>
                          <td className="py-2 px-3 text-center font-mono text-emerald-700 dark:text-emerald-400">{s.present}</td>
                          <td className="py-2 px-3 text-center font-mono text-red-600 dark:text-red-400">{s.absent}</td>
                          <td className="py-2 px-3 text-center font-mono font-bold text-[#1746A2] dark:text-[#36BDF8]">{s.percent}%</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Exams Preview */}
            <div className="rounded-xl border border-slate-200 dark:border-[#243563] overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#16244F] border-b border-slate-200 dark:border-[#243563] text-xs font-bold text-[#101B3D] dark:text-white">
                Exam & Quiz Results ({report.exams.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50/50 dark:bg-[#101B3D] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-[#243563]">
                    <tr>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Exam</th>
                      <th className="py-2 px-3 text-center">Marks</th>
                      <th className="py-2 px-3 text-center">Grade</th>
                      <th className="py-2 px-3 text-center">Rank</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1D2D59]">
                    {report.exams.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-3 px-3 text-center text-slate-400">
                          No exam submissions recorded in {formatMonthName(report.month)}.
                        </td>
                      </tr>
                    ) : (
                      report.exams.map((ex) => (
                        <tr key={ex.examId}>
                          <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">{formatDateShort(ex.date)}</td>
                          <td className="py-2 px-3 font-medium text-[#101B3D] dark:text-white">
                            {ex.title} <span className="text-slate-400 font-normal">· {ex.subject}</span>
                          </td>
                          <td className="py-2 px-3 text-center font-mono font-semibold text-[#101B3D] dark:text-white">
                            {ex.scoredMarks}/{ex.totalMarks} ({ex.percentage}%)
                          </td>
                          <td className="py-2 px-3 text-center font-mono font-bold text-[#7545D6] dark:text-[#FFC83D]">
                            {ex.gradingStatus === 'pending_review' ? 'Pending' : ex.grade}
                          </td>
                          <td className="py-2 px-3 text-center font-mono text-slate-600 dark:text-slate-300">
                            {ex.rank ? `#${ex.rank}/${ex.totalParticipants ?? ''}` : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Editable Teacher Remarks */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-[#101B3D] dark:text-white">
                Teacher's Remarks (included in PDF)
              </label>
              <textarea
                rows={3}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Write a personalized remark for the student and parent..."
                className="w-full p-3 rounded-xl border border-slate-300 dark:border-[#243563] bg-white dark:bg-[#101B3D] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1746A2]/25 focus:border-[#1746A2]"
              />
              <div className="flex flex-wrap gap-1.5">
                {REMARK_PRESETS.map((preset, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setRemarks(preset)}
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#16244F] hover:bg-blue-50 dark:hover:bg-[#1D2D59] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-[#243563] transition-colors"
                  >
                    Preset {i + 1}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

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
            disabled={!report || loading}
            onClick={handleDownload}
            className="h-10 px-5 text-sm font-semibold text-white bg-gradient-to-r from-[#1746A2] to-[#7545D6] hover:opacity-95 rounded-lg inline-flex items-center gap-2 shadow-sm disabled:opacity-50"
          >
            <FileDown size={16} />
            Download Report Card PDF
          </button>
        </div>
      </div>
    </Modal>
  );
}
