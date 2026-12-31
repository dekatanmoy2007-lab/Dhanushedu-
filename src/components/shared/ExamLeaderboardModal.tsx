import { useEffect, useState } from 'react';
import { Trophy, Medal, TrendingUp, Loader2, Crown } from 'lucide-react';
import { apiJson } from '../../lib/api.ts';
import { useCatalog } from '../../hooks/useCatalog.ts';
import type { ExamLeaderboardResponse } from '../../shared/types.ts';
import { Modal } from '../ui/Modal.tsx';

export function ExamLeaderboardModal({
  open,
  onClose,
  role,
  examId,
  examTitle,
  defaultClass,
  notify,
}: {
  open: boolean;
  onClose: () => void;
  role: 'teacher' | 'student';
  examId?: number | null;
  examTitle?: string;
  defaultClass?: string;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { classes, subjects } = useCatalog();
  const [classFilter, setClassFilter] = useState(defaultClass || 'all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [board, setBoard] = useState<ExamLeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (defaultClass) setClassFilter(defaultClass);
  }, [defaultClass]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);

    let url = '';
    if (examId) {
      url =
        role === 'teacher'
          ? `/api/teacher/exams/${examId}/leaderboard`
          : `/api/student/exams/${examId}/leaderboard`;
    } else {
      const qs = new URLSearchParams();
      if (role === 'teacher' && classFilter && classFilter !== 'all') qs.set('classLevel', classFilter);
      if (subjectFilter && subjectFilter !== 'all') qs.set('subject', subjectFilter);
      url =
        role === 'teacher'
          ? `/api/teacher/leaderboard?${qs.toString()}`
          : `/api/student/leaderboard?${qs.toString()}`;
    }

    apiJson<{ leaderboard: ExamLeaderboardResponse }>(url)
      .then((res) => {
        if (active) setBoard(res.leaderboard);
      })
      .catch((err) => {
        if (!active) return;
        setBoard(null);
        notify('error', err instanceof Error ? err.message : 'Failed to load leaderboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, role, examId, classFilter, subjectFilter]);

  const top3 = board?.entries.slice(0, 3) ?? [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={examTitle ? `Leaderboard — ${examTitle}` : 'Exam Leaderboard'}
      subtitle={
        board
          ? `${board.classLevel}${board.subject ? ` · ${board.subject}` : ''} · ${board.totalParticipants} student${board.totalParticipants === 1 ? '' : 's'} ranked`
          : 'See which student is ahead in exams'
      }
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Filters for Overall Leaderboard */}
        {!examId && (
          <div className="flex flex-wrap items-center gap-2.5">
            {role === 'teacher' && (
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#243563] bg-white dark:bg-[#101B3D] text-xs font-medium text-slate-900 dark:text-white"
              >
                <option value="all">All Classes</option>
                {classes.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            )}
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#243563] bg-white dark:bg-[#101B3D] text-xs font-medium text-slate-900 dark:text-white"
            >
              <option value="all">All Subjects</option>
              {subjects.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
        )}

        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 size={22} className="animate-spin text-[#7545D6]" />
            Loading rankings...
          </div>
        ) : !board || board.entries.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-50 dark:bg-amber-950/30 text-amber-600 flex items-center justify-center">
              <Trophy size={24} />
            </div>
            <p className="font-semibold text-sm text-[#101B3D] dark:text-white">No exam results ranked yet</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Rankings will appear automatically as soon as students submit exams and results are published.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Top 3 Podium Cards */}
            {top3.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {top3.map((entry, idx) => {
                  const style =
                    idx === 0
                      ? 'from-[#FFC83D] to-[#F59E0B] text-[#101B3D] shadow-md'
                      : idx === 1
                        ? 'from-slate-200 to-slate-300 dark:from-slate-600 dark:to-slate-700 text-[#101B3D] dark:text-white'
                        : 'from-amber-200 to-orange-300 dark:from-amber-900/70 dark:to-orange-900/70 text-[#101B3D] dark:text-white';
                  return (
                    <div key={entry.studentId} className={`rounded-2xl p-4 bg-gradient-to-br ${style} space-y-1.5`}>
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1 text-xs font-extrabold uppercase tracking-wide">
                          {idx === 0 ? <Crown size={15} /> : <Medal size={15} />}
                          Rank #{entry.rank}
                        </span>
                        <span className="font-mono text-xs font-bold">{entry.percentage}%</span>
                      </div>
                      <p className="font-display font-bold text-base truncate">{entry.studentName}</p>
                      <p className="text-xs font-mono opacity-85">
                        {entry.totalScore} / {entry.maxMarks} marks
                        {entry.examsCount > 1 ? ` · ${entry.examsCount} exams` : ''}
                      </p>
                      {entry.nextStudentName && entry.pointsAheadOfNext > 0 && (
                        <p className="text-[11px] font-semibold pt-1 opacity-90">
                          +{entry.pointsAheadOfNext} ahead of {entry.nextStudentName}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Full Ranked List — Desktop Table */}
            <div className="hidden md:block rounded-xl border border-slate-200 dark:border-[#243563] overflow-hidden">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[#101B3D] text-white text-xs font-semibold">
                    <th className="py-2.5 px-3 w-16 text-center">Rank</th>
                    <th className="py-2.5 px-3">Student</th>
                    <th className="py-2.5 px-3 text-center">Score</th>
                    <th className="py-2.5 px-3 text-center">%</th>
                    <th className="py-2.5 px-3">Comparison (Ahead Of)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1D2D59]">
                  {board.entries.map((entry) => (
                    <tr
                      key={entry.studentId}
                      className={
                        entry.isCurrentStudent
                          ? 'bg-blue-50/90 dark:bg-[#1746A2]/25 font-medium'
                          : 'hover:bg-slate-50/70 dark:hover:bg-[#16244F]/60'
                      }
                    >
                      <td className="py-3 px-3 text-center font-mono font-bold text-[#101B3D] dark:text-white">
                        #{entry.rank}
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-[#101B3D] dark:text-white">
                          {entry.studentName}
                          {entry.isCurrentStudent && (
                            <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#1746A2] text-white">
                              YOU
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          {entry.studentCode} · {entry.classLevel}
                          {entry.examsCount > 1 ? ` · ${entry.examsCount} exams` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-[#1746A2] dark:text-[#36BDF8] tabular-nums">
                        {entry.totalScore} / {entry.maxMarks}
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-semibold text-[#101B3D] dark:text-white tabular-nums">
                        {entry.percentage}%
                      </td>
                      <td className="py-3 px-3 text-xs">
                        {entry.nextStudentName ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                            <TrendingUp size={13} />
                            {entry.pointsAheadOfNext > 0
                              ? `+${entry.pointsAheadOfNext} ahead of ${entry.nextStudentName}`
                              : `Tied with ${entry.nextStudentName}`}
                            {entry.aheadOfCount > 1 ? ` (${entry.aheadOfCount} below)` : ''}
                          </span>
                        ) : entry.rank === 1 ? (
                          <span className="text-amber-700 dark:text-amber-400 font-semibold">Class Topper</span>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">
                            {entry.pointsBehindLeader} marks behind #1
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-2.5 max-h-[45vh] overflow-y-auto pr-1">
              {board.entries.map((entry) => (
                <div
                  key={entry.studentId}
                  className={`p-3.5 rounded-xl border ${
                    entry.isCurrentStudent
                      ? 'bg-blue-50 dark:bg-[#1746A2]/25 border-[#1746A2]'
                      : 'bg-white dark:bg-[#101B3D] border-slate-200 dark:border-[#243563]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-[#101B3D] text-[#FFC83D] font-mono text-xs font-bold flex items-center justify-center shrink-0">
                        #{entry.rank}
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-[#101B3D] dark:text-white truncate">
                          {entry.studentName}
                          {entry.isCurrentStudent && ' (You)'}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500">{entry.studentCode} · {entry.classLevel}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-bold text-[#1746A2] dark:text-[#36BDF8]">
                        {entry.totalScore}/{entry.maxMarks}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">{entry.percentage}%</p>
                    </div>
                  </div>
                  <p className="mt-2 pt-2 border-t border-slate-100 dark:border-[#1D2D59] text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                    {entry.nextStudentName
                      ? entry.pointsAheadOfNext > 0
                        ? `+${entry.pointsAheadOfNext} marks ahead of ${entry.nextStudentName} (${entry.aheadOfCount} below)`
                        : `Tied with ${entry.nextStudentName}`
                      : entry.rank === 1
                        ? 'Class Topper'
                        : `${entry.pointsBehindLeader} marks behind #1`}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
