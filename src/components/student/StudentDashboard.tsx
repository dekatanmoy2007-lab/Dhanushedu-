import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  IndianRupee,
  BookOpen,
  ArrowRight,
  Download,
  ClipboardList,
  ExternalLink,
  CalendarCheck,
  FileText,
  CheckSquare,
  Award,
  Bell,
  User,
} from 'lucide-react';
import { apiJson, downloadAuthedFile, prefetchAuthedFile } from '../../lib/api.ts';
import {
  formatDateShort,
  formatINR,
  formatTimeIST,
} from '../../lib/format.ts';
import {
  FEE_CYCLE_DAYS,
  type StudentDashboardData,
  type StudyNoteRecord,
} from '../../shared/types.ts';
import { PlatformIcon, isSafeHttpUrl } from '../teacher/MediaLinksView.tsx';
import { BrandLogo } from '../ui/Modal.tsx';
import { useLanguage } from '../../lib/i18n.tsx';

export function StudentDashboard({
  unreadNotifications,
  onNavigate,
  onOpenNote,
  onUnreadChange,
  notify,
}: {
  unreadNotifications?: number;
  onNavigate: (tab: string) => void;
  onOpenNote?: (noteId: number) => void;
  onUnreadChange: (count: number) => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { t } = useLanguage();
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiJson<StudentDashboardData>('/api/student/dashboard');
      setData(res);
      onUnreadChange(res.unreadNotifications);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleDownloadNote = async (note: StudyNoteRecord) => {
    if (!note.fileName) return;
    try {
      await downloadAuthedFile(`/api/notes/${note.id}/file`, note.fileName);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Download failed.');
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <div className="h-36 rounded-3xl bg-gradient-to-r from-[#101B3D]/20 via-[#1746A2]/20 to-[#7545D6]/20 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { student, todayAttendance, attendanceSummary, feeStatus } = data;
  const cyclePct = Math.min(100, Math.round((attendanceSummary.currentCycleDays / FEE_CYCLE_DAYS) * 100));
  const safeMediaLinks = (data.mediaLinks ?? []).filter((m) => isSafeHttpUrl(m.url));
  const unreadCount = unreadNotifications ?? data.unreadNotifications;
  const submittedExamsCount = (data.recentExams ?? []).filter((e) => Boolean(e.mySubmission)).length;

  // All 7 Requested Student Dashboard Cards (strictly student-scoped)
  const studentCards = [
    {
      title: 'My Notes',
      value: String(data.availableNotesCount),
      sub: 'Chapter PDFs & images',
      icon: <BookOpen size={20} />,
      gradient: 'from-[#1746A2] to-[#36BDF8]',
      shadow: 'shadow-[#1746A2]/25',
      onClick: () => onNavigate('notes'),
    },
    {
      title: 'Study Materials',
      value: 'PYQ Bank',
      sub: 'Previous year papers',
      icon: <FileText size={20} />,
      gradient: 'from-[#0284C7] to-[#2563EB]',
      shadow: 'shadow-sky-500/25',
      onClick: () => onNavigate('pyq'),
    },
    {
      title: 'Online Exams',
      value: String(data.availableExamsCount),
      sub: `Published for ${student.classLevel}`,
      icon: <ClipboardList size={20} />,
      gradient: 'from-[#7545D6] to-[#A855F7]',
      shadow: 'shadow-[#7545D6]/25',
      onClick: () => onNavigate('exams'),
    },
    {
      title: 'MCQ Practice',
      value: String(data.availableExamsCount),
      sub: 'Interactive quizzes',
      icon: <CheckSquare size={20} />,
      gradient: 'from-[#101B3D] to-[#1746A2]',
      shadow: 'shadow-[#101B3D]/25',
      onClick: () => onNavigate('exams'),
    },
    {
      title: 'Exam Results',
      value: String(submittedExamsCount),
      sub: 'Scores & submissions',
      icon: <Award size={20} />,
      gradient: 'from-[#D97706] to-[#FFC83D]',
      shadow: 'shadow-amber-500/25',
      textDark: true,
      onClick: () => onNavigate('exams'),
    },
    {
      title: 'Notifications',
      value: String(unreadCount),
      sub: unreadCount > 0 ? 'Unread announcements' : 'All caught up',
      icon: <Bell size={20} />,
      gradient: 'from-[#059669] to-[#36BDF8]',
      shadow: 'shadow-emerald-600/20',
      onClick: () => onNavigate('notifications'),
    },
    {
      title: 'Student Profile',
      value: student.studentCode,
      sub: student.classLevel,
      icon: <User size={20} />,
      gradient: 'from-[#5B21B6] to-[#1746A2]',
      shadow: 'shadow-purple-600/25',
      onClick: () => onNavigate('profile'),
    },
  ];

  const subjectBarGradients = [
    'from-[#1746A2] to-[#36BDF8]',
    'from-[#7545D6] to-[#A855F7]',
    'from-[#059669] to-[#36BDF8]',
    'from-[#D97706] to-[#FFC83D]',
  ];

  return (
    <div className="space-y-6">
      {/* Welcome Gradient Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-brand-hero text-white p-6 sm:p-7 shadow-xl shadow-[#1746A2]/20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 w-56 h-56 rounded-full bg-[#36BDF8]/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/3 -bottom-16 w-64 h-40 rounded-full bg-[#FFC83D]/20 blur-3xl"
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <div className="p-1 rounded-2xl bg-white shadow-md shrink-0">
              <BrandLogo size={52} />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#FFC83D]">
                Welcome to Dhanush Tuition Center
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold mt-0.5 leading-tight truncate">
                {t('sd.welcomeBack')}, {student.fullName}
              </h2>
              <p className="text-xs sm:text-sm text-blue-100 mt-1">
                {student.classLevel} · ID <span className="font-mono font-semibold text-white">{student.studentCode}</span> · {student.subjects.join(' · ')}
              </p>
            </div>
          </div>

          <div className="shrink-0 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl px-4 py-3 text-xs sm:text-sm">
              {data.todayAttendanceRecords && data.todayAttendanceRecords.length > 0 ? (
                <div className="space-y-1">
                  <p className="text-[11px] text-[#36BDF8] font-semibold">
                    Today · <span className="font-mono">{formatDateShort(data.today)}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {data.todayAttendanceRecords.map((rec) => (
                      <span key={rec.id} className="inline-flex items-center gap-1 font-semibold text-white">
                        {rec.status === 'Present' ? (
                          <CheckCircle2 size={14} className="text-emerald-300" />
                        ) : (
                          <XCircle size={14} className="text-red-300" />
                        )}
                        {rec.subject}: {rec.status}
                      </span>
                    ))}
                  </div>
                </div>
              ) : todayAttendance ? (
                <>
                  <p className="flex items-center gap-2 font-bold text-white">
                    {todayAttendance.status === 'Present' ? (
                      <CheckCircle2 size={16} className="text-emerald-300" />
                    ) : (
                      <XCircle size={16} className="text-red-300" />
                    )}
                    Today: {todayAttendance.status}
                  </p>
                  <p className="text-[11px] text-blue-100 mt-0.5 font-mono tabular-nums">
                    {formatDateShort(data.today)} · {formatTimeIST(todayAttendance.markedAt)}
                  </p>
                </>
              ) : (
                <>
                  <p className="flex items-center gap-2 font-bold text-white">
                    <Clock size={16} className="text-[#FFC83D]" />
                    {t('sd.todayNotMarked')}
                  </p>
                  <p className="text-[11px] text-blue-100 mt-0.5">{t('sd.markedByTeacherOnly')}</p>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 4 Live Summary KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('attendance')}
          className="text-left bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] rounded-2xl p-4 sm:p-5 shadow-sm hover:border-[#1746A2]/50 dark:hover:border-[#36BDF8]/50 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('sd.attendanceRate')}</span>
            <span className="w-8 h-8 rounded-xl bg-[#1746A2]/10 dark:bg-[#36BDF8]/15 text-[#1746A2] dark:text-[#36BDF8] inline-flex items-center justify-center shrink-0">
              <CalendarCheck size={15} />
            </span>
          </div>
          <p className="font-mono text-2xl font-bold text-[#1746A2] dark:text-[#36BDF8] tabular-nums mt-2">
            {attendanceSummary.attendancePercent}%
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {attendanceSummary.overallPresent} {t('common.present')} · {attendanceSummary.overallAbsent} {t('common.absent')}
          </p>
        </button>

        <div className="bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] rounded-2xl p-4 sm:p-5 shadow-sm">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('sd.feeCycle')}</p>
          <p className="font-mono text-2xl font-bold text-[#101B3D] dark:text-white tabular-nums mt-2">
            {attendanceSummary.currentCycleDays}/{FEE_CYCLE_DAYS}
          </p>
          <div className="mt-2.5 h-2 w-full rounded-full bg-slate-100 dark:bg-[#192958] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#1746A2] via-[#36BDF8] to-[#FFC83D] transition-all duration-300"
              style={{ width: `${cyclePct}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
            {attendanceSummary.daysToNextFee} day{attendanceSummary.daysToNextFee === 1 ? '' : 's'} to next fee
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('fees')}
          className="text-left bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] rounded-2xl p-4 sm:p-5 shadow-sm hover:border-[#FFC83D]/70 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('sd.feeStatus')}</span>
            <span className="w-8 h-8 rounded-xl bg-amber-500/12 text-amber-600 dark:text-[#FFC83D] inline-flex items-center justify-center shrink-0">
              <IndianRupee size={15} />
            </span>
          </div>
          <p
            className={`font-display text-2xl font-extrabold mt-2 ${
              feeStatus.cycleDueBalance === 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : feeStatus.totalPaidAllTime > 0
                  ? 'text-[#1746A2] dark:text-[#36BDF8]'
                  : 'text-amber-600 dark:text-[#FFC83D]'
            }`}
          >
            {feeStatus.cycleDueBalance === 0 ? t('sd.clear') : t('sd.due')}
          </p>
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1 tabular-nums truncate">
            Due: {formatINR(feeStatus.cycleDueBalance)} · {attendanceSummary.completedCycles} done
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('exams')}
          className="text-left bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] rounded-2xl p-4 sm:p-5 shadow-sm hover:border-[#7545D6]/50 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('sd.examsQuizzes')}</span>
            <span className="w-8 h-8 rounded-xl bg-[#7545D6]/12 text-[#7545D6] dark:text-[#C4B5FD] inline-flex items-center justify-center shrink-0">
              <ClipboardList size={15} />
            </span>
          </div>
          <p className="font-mono text-2xl font-bold text-[#7545D6] dark:text-[#C4B5FD] tabular-nums mt-2">
            {data.availableExamsCount}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
            Available for {student.classLevel}
          </p>
        </button>
      </section>

      {/* 7 Colourful Student Quick-Access Cards */}
      <section>
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4">
          {studentCards.map((card) => (
            <button
              key={card.title}
              type="button"
              onClick={card.onClick}
              className={`group relative overflow-hidden text-left rounded-2xl p-4 sm:p-5 bg-gradient-to-br ${card.gradient} ${
                card.textDark ? 'text-[#101B3D]' : 'text-white'
              } shadow-lg ${card.shadow} hover:-translate-y-0.5 transition-all duration-200 cursor-pointer flex flex-col justify-between min-h-[120px]`}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-6 -bottom-6 w-24 h-24 rounded-full bg-white/15 transition-transform duration-300 group-hover:scale-125"
              />
              <div className="flex items-start justify-between gap-2 relative z-10">
                <span className={`text-xs font-semibold leading-snug ${card.textDark ? 'text-[#101B3D]/85' : 'text-white/90'}`}>
                  {card.title}
                </span>
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    card.textDark ? 'bg-[#101B3D]/12 text-[#101B3D]' : 'bg-white/20 text-white'
                  }`}
                >
                  {card.icon}
                </div>
              </div>
              <div className="relative z-10 mt-3">
                <p className="font-mono text-lg sm:text-xl font-bold tabular-nums tracking-tight leading-none truncate">
                  {card.value}
                </p>
                <p className={`text-[11px] mt-1.5 truncate ${card.textDark ? 'text-[#101B3D]/75 font-medium' : 'text-white/80'}`}>
                  {card.sub}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Subject-Wise Attendance Progress */}
      {data.subjectAttendance && data.subjectAttendance.length > 0 && (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {data.subjectAttendance.map((stat, idx) => {
            const grad = subjectBarGradients[idx % subjectBarGradients.length];
            return (
              <button
                key={stat.subject}
                type="button"
                onClick={() => onNavigate('attendance')}
                className="text-left bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] rounded-2xl p-4 hover:border-[#1746A2]/50 dark:hover:border-[#36BDF8]/50 transition-all cursor-pointer shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#101B3D] dark:text-white truncate">
                    {stat.subject}
                  </span>
                  <span className="font-mono text-xs font-bold text-[#1746A2] dark:text-[#36BDF8] tabular-nums">
                    {stat.attendancePercent}%
                  </span>
                </div>
                <div className="mt-2.5 h-2 w-full rounded-full bg-slate-100 dark:bg-[#192958] overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${grad} transition-all duration-300`}
                    style={{ width: `${Math.min(100, Math.max(0, stat.attendancePercent))}%` }}
                  />
                </div>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-2 tabular-nums">
                  {stat.overallPresent} Present · {stat.overallAbsent} Absent
                </p>
              </button>
            );
          })}
        </section>
      )}

      {/* Exams & Notes Preview Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] rounded-2xl overflow-hidden shadow-sm">
          <div className="bg-gradient-to-r from-[#7545D6] to-[#1746A2] px-5 py-4 flex items-center justify-between gap-4 text-white">
            <div>
              <h3 className="font-display text-base font-bold">
                {t('sd.examsQuizzes')} ({data.availableExamsCount})
              </h3>
              <p className="text-xs text-white/80">MCQ quizzes and full marks exams</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('exams')}
              className="px-3 py-1.5 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              {t('sd.openExams')}
              <ArrowRight size={13} />
            </button>
          </div>

          {!data.recentExams || data.recentExams.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400 flex flex-col items-center gap-2">
              <ClipboardList size={22} className="text-slate-400" />
              <p>No exams or quizzes published for {student.classLevel} yet.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#1D2D59]">
              {data.recentExams.map((exam) => (
                <div
                  key={exam.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-[#16244F]/70 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {exam.subject} · {exam.examType} · {exam.totalMarks} marks
                    </p>
                    <p className="text-sm font-semibold text-[#101B3D] dark:text-white truncate mt-0.5">
                      {exam.title}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('exams')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-xl shrink-0 whitespace-nowrap cursor-pointer transition-colors ${
                      exam.mySubmission
                        ? 'bg-amber-500/15 text-amber-700 dark:text-[#FFC83D] hover:bg-amber-500/25'
                        : 'bg-[#7545D6]/12 text-[#7545D6] dark:text-[#C4B5FD] hover:bg-[#7545D6]/20'
                    }`}
                  >
                    {exam.mySubmission ? 'View Result' : 'Start Exam'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] rounded-2xl overflow-hidden shadow-sm">
          <div className="bg-gradient-to-r from-[#1746A2] to-[#36BDF8] px-5 py-4 flex items-center justify-between gap-4 text-white">
            <div>
              <h3 className="font-display text-base font-bold">
                {t('sd.availableNotes')} ({data.availableNotesCount})
              </h3>
              <p className="text-xs text-white/85">Published materials for {student.classLevel}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('notes')}
              className="px-3 py-1.5 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              {t('sd.viewAll')}
              <ArrowRight size={13} />
            </button>
          </div>

          {data.recentNotes.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400 flex flex-col items-center gap-2">
              <BookOpen size={22} className="text-slate-400" />
              <p>No study notes have been published for {student.classLevel} yet.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#1D2D59]">
              {data.recentNotes.map((note) => {
                const canPreview =
                  Boolean(note.fileName) &&
                  (Boolean(note.fileMime?.startsWith('image/')) || note.fileMime === 'application/pdf');
                const handlePrefetch = () => {
                  if (canPreview) {
                    prefetchAuthedFile(`/api/notes/${note.id}/file?preview=1`);
                  }
                };
                return (
                  <div
                    key={note.id}
                    onMouseEnter={handlePrefetch}
                    onTouchStart={handlePrefetch}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-[#16244F]/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {note.subject} · {note.chapter}
                      </p>
                      <button
                        type="button"
                        onClick={() => (onOpenNote ? onOpenNote(note.id) : onNavigate('notes'))}
                        className="text-left text-sm font-semibold text-[#101B3D] dark:text-white hover:text-[#1746A2] dark:hover:text-[#36BDF8] truncate mt-0.5 block w-full cursor-pointer"
                      >
                        {note.topic}
                      </button>
                    </div>
                    {note.fileName ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => (onOpenNote ? onOpenNote(note.id) : onNavigate('notes'))}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#192958] hover:bg-slate-200 dark:hover:bg-[#223670] rounded-xl whitespace-nowrap cursor-pointer"
                        >
                          {t('common.open')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadNote(note)}
                          className="px-3 py-1.5 text-xs font-semibold text-[#1746A2] dark:text-[#36BDF8] bg-[#1746A2]/10 dark:bg-[#36BDF8]/15 hover:bg-[#1746A2]/20 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Download size={13} />
                          {t('common.download')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => (onOpenNote ? onOpenNote(note.id) : onNavigate('notes'))}
                        className="text-xs font-semibold text-[#1746A2] dark:text-[#36BDF8] hover:underline shrink-0 whitespace-nowrap cursor-pointer"
                      >
                        {t('common.open')}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Teacher Media Accounts */}
      {safeMediaLinks.length > 0 && (
        <section className="bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] rounded-2xl p-5 sm:p-6 shadow-sm">
          <div className="mb-4">
            <h3 className="font-display text-base font-bold text-[#101B3D] dark:text-white">
              {t('sd.connectTeacher')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Official channels and learning links shared by Dhanush Tuition Center
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {safeMediaLinks.map((link) => (
              <a
                key={link.id}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-slate-200 dark:border-[#243563] bg-slate-50/70 dark:bg-[#16244F] hover:border-[#1746A2]/50 dark:hover:border-[#36BDF8]/50 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] flex items-center justify-center shrink-0">
                    <PlatformIcon platform={link.platform} size={18} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#101B3D] dark:text-white truncate">{link.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{link.platform}</p>
                  </div>
                </div>
                <ExternalLink size={14} className="text-slate-400 shrink-0" />
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
