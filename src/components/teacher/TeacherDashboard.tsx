import { useEffect, useState } from 'react';
import {
  Users,
  CalendarCheck,
  CalendarOff,
  IndianRupee,
  Receipt,
  ArrowRight,
  Clock,
  BookOpen,
  UserPlus,
  ClipboardList,
  CheckSquare,
  FileBarChart,
  Layers,
  Settings,
  Bell,
  GraduationCap,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { apiJson } from '../../lib/api.ts';
import { formatDateShort, formatINR, formatMonthName, formatRelativeTime } from '../../lib/format.ts';
import { useCatalog } from '../../hooks/useCatalog.ts';
import { useLanguage } from '../../lib/i18n.tsx';
import { useTheme } from '../../lib/theme.tsx';
import { BrandLogo } from '../ui/Modal.tsx';
import { ClassStatusNoticeModal } from './ClassStatusNoticeModal.tsx';
import type { TeacherDashboardData } from '../../shared/types.ts';

interface TeacherDashboardProps {
  userName?: string;
  unreadNotifications?: number;
  onNavigate: (tab: string) => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}

const SUBJECT_GRADIENTS = [
  'from-[#1746A2] to-[#36BDF8]',
  'from-[#7545D6] to-[#A855F7]',
  'from-[#0EA5E9] to-[#2563EB]',
  'from-[#D97706] to-[#FFC83D]',
];

export function TeacherDashboard({
  userName = 'Teacher',
  unreadNotifications = 0,
  onNavigate,
  notify,
}: TeacherDashboardProps) {
  const { subjects } = useCatalog();
  const { t } = useLanguage();
  const { isDark } = useTheme();
  const [data, setData] = useState<TeacherDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [noticeModalOpen, setNoticeModalOpen] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiJson<TeacherDashboardData>('/api/teacher/dashboard');
      setData(res);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-36 rounded-3xl bg-gradient-to-r from-[#101B3D]/20 via-[#1746A2]/20 to-[#7545D6]/20 animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) return null;

  const totalNotes = data.classBreakdown.class9.notes + data.classBreakdown.class10.notes;
  const totalExams = data.classBreakdown.class9.exams + data.classBreakdown.class10.exams;

  // All 12 Requested Admin Dashboard Cards — every card is live-wired
  const dashboardCards = [
    {
      title: 'Total Students',
      value: String(data.totalStudents),
      sub: 'Active enrollments',
      icon: <Users size={20} />,
      gradient: 'from-[#1746A2] to-[#36BDF8]',
      shadow: 'shadow-[#1746A2]/25',
      onClick: () => onNavigate('students'),
    },
    {
      title: 'Class 9 Students',
      value: String(data.class9Students),
      sub: `${data.classBreakdown.class9.presentToday} present today`,
      icon: <GraduationCap size={20} />,
      gradient: 'from-[#2563EB] to-[#7545D6]',
      shadow: 'shadow-[#2563EB]/25',
      onClick: () => onNavigate('class-9'),
    },
    {
      title: 'Class 10 Students',
      value: String(data.class10Students),
      sub: `${data.classBreakdown.class10.presentToday} present today`,
      icon: <GraduationCap size={20} />,
      gradient: 'from-[#7545D6] to-[#A855F7]',
      shadow: 'shadow-[#7545D6]/25',
      onClick: () => onNavigate('class-10'),
    },
    {
      title: 'Smart Attendance',
      value: `${data.todayAttendance.present}/${data.todayAttendance.total}`,
      sub: `${data.todayAttendance.rate}% present · ${data.todayAttendance.absent} absent`,
      icon: <CalendarCheck size={20} />,
      gradient: 'from-[#059669] to-[#36BDF8]',
      shadow: 'shadow-emerald-600/20',
      onClick: () => onNavigate('attendance'),
    },
    {
      title: 'Fee Management',
      value: formatINR(data.monthlyFees.totalCollected),
      sub: `${formatINR(data.monthlyFees.pendingFees)} pending`,
      icon: <IndianRupee size={20} />,
      gradient: 'from-[#D97706] to-[#FFC83D]',
      shadow: 'shadow-amber-500/25',
      textDark: true,
      onClick: () => onNavigate('fees'),
    },
    {
      title: 'Payment Receipts',
      value: String(data.monthlyFees.paidCount),
      sub: `${data.monthlyFees.partialCount + data.monthlyFees.pendingCount} due cycles`,
      icon: <Receipt size={20} />,
      gradient: 'from-[#101B3D] to-[#1746A2]',
      shadow: 'shadow-[#101B3D]/25',
      onClick: () => onNavigate('fees'),
    },
    {
      title: 'Notes Management',
      value: String(totalNotes),
      sub: 'PDF & image study material',
      icon: <BookOpen size={20} />,
      gradient: 'from-[#0284C7] to-[#36BDF8]',
      shadow: 'shadow-sky-500/25',
      onClick: () => onNavigate('notes'),
    },
    {
      title: 'Online Examinations',
      value: String(totalExams),
      sub: 'Full-marks & written tests',
      icon: <ClipboardList size={20} />,
      gradient: 'from-[#5B21B6] to-[#7545D6]',
      shadow: 'shadow-purple-600/25',
      onClick: () => onNavigate('exams'),
    },
    {
      title: 'MCQ Tests',
      value: String(totalExams),
      sub: 'Auto-graded quizzes',
      icon: <CheckSquare size={20} />,
      gradient: 'from-[#1746A2] to-[#7545D6]',
      shadow: 'shadow-[#1746A2]/25',
      onClick: () => onNavigate('exams'),
    },
    {
      title: 'Student Reports',
      value: 'PDF / XLS',
      sub: 'Attendance & fee exports',
      icon: <FileBarChart size={20} />,
      gradient: 'from-[#0F766E] to-[#36BDF8]',
      shadow: 'shadow-teal-600/20',
      onClick: () => onNavigate('reports'),
    },
    {
      title: 'Subject Management',
      value: String(subjects.length),
      sub: 'Classes & subjects catalog',
      icon: <Layers size={20} />,
      gradient: 'from-[#C2410C] to-[#FFC83D]',
      shadow: 'shadow-orange-500/20',
      onClick: () => onNavigate('catalog'),
    },
    {
      title: 'Settings',
      value: 'Manage',
      sub: 'Security & app lock',
      icon: <Settings size={20} />,
      gradient: 'from-[#101B3D] to-[#475569]',
      shadow: 'shadow-slate-800/25',
      onClick: () => onNavigate('security'),
    },
  ];

  const chartGridColor = isDark ? '#1F2F5B' : '#E2E8F0';
  const chartTickColor = isDark ? '#94A3B8' : '#64748B';
  const tooltipStyle = {
    borderRadius: 12,
    border: isDark ? '1px solid #243563' : '1px solid #E2E8F0',
    backgroundColor: isDark ? '#101B3D' : '#FFFFFF',
    color: isDark ? '#F1F5F9' : '#101B3D',
    fontSize: 12,
  };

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
                Teacher Admin Portal
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight truncate mt-0.5">
                Dhanush Tuition Center
              </h2>
              <p className="text-xs sm:text-sm text-blue-100 mt-1">
                {formatDateShort(data.today)} · {formatMonthName(data.currentMonth)} Overview
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setNoticeModalOpen(true)}
              className="h-10 px-3.5 rounded-xl bg-rose-500/25 hover:bg-rose-500/35 border border-rose-300/40 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <CalendarOff size={15} className="text-[#FFC83D]" />
              Class Off / Holiday
            </button>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="h-10 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Bell size={15} className="text-[#FFC83D]" />
              Alerts
              {unreadNotifications > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-md bg-[#FFC83D] text-[#101B3D] text-[10px] font-mono font-bold tabular-nums">
                  {unreadNotifications}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="h-10 px-4 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <CalendarCheck size={15} className="text-[#36BDF8]" />
              {t('att.markAttendance')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="h-10 px-4 rounded-xl bg-[#FFC83D] hover:bg-[#F5BC22] text-[#101B3D] text-xs font-bold inline-flex items-center gap-1.5 transition-all shadow-md shadow-black/15 active:scale-[0.98] whitespace-nowrap cursor-pointer"
            >
              <UserPlus size={15} />
              {t('td.addStudent')}
            </button>
          </div>
        </div>
      </section>

      {/* 12 Colourful Professional Admin Dashboard Cards */}
      <section>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4">
          {dashboardCards.map((card) => (
            <button
              key={card.title}
              type="button"
              onClick={card.onClick}
              className={`group relative overflow-hidden text-left rounded-2xl p-4 sm:p-5 bg-gradient-to-br ${card.gradient} ${
                card.textDark ? 'text-[#101B3D]' : 'text-white'
              } shadow-lg ${card.shadow} hover:-translate-y-0.5 transition-all duration-200 cursor-pointer flex flex-col justify-between min-h-[126px]`}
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
                <p className="font-mono text-xl sm:text-2xl font-bold tabular-nums tracking-tight leading-none">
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

      {/* Subject-Wise Total Students */}
      {data.subjectCounts && (
        <section className="bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-[#101B3D] dark:text-white">
                {t('td.subjectWiseStudents')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Enrolled student counts by subject across Class 9 &amp; Class 10
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="text-xs font-semibold text-[#1746A2] dark:text-[#36BDF8] hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              View Students
              <ArrowRight size={13} />
            </button>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {subjects.map((subj, idx) => {
              const sc = data.subjectCounts?.[subj] ?? { total: 0, class9: 0, class10: 0, presentToday: 0 };
              const grad = SUBJECT_GRADIENTS[idx % SUBJECT_GRADIENTS.length];
              return (
                <button
                  key={subj}
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="text-left rounded-2xl border border-slate-200 dark:border-[#243563] bg-slate-50/70 dark:bg-[#16244F] p-4 hover:border-[#1746A2]/50 dark:hover:border-[#36BDF8]/50 transition-all cursor-pointer group"
                >
                  <div className={`w-8 h-1.5 rounded-full bg-gradient-to-r ${grad} mb-3`} />
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#101B3D] dark:text-white truncate">{subj}</p>
                    <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                      {sc.presentToday}P
                    </span>
                  </div>
                  <p className="font-mono text-2xl font-bold text-[#1746A2] dark:text-[#36BDF8] tabular-nums mt-1">
                    {sc.total}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    C9: {sc.class9} · C10: {sc.class10}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Class-Wise Split Overview */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[
          {
            id: 'class-9',
            title: 'Class 9 Dashboard',
            info: data.classBreakdown.class9,
            headerGrad: 'from-[#1746A2] to-[#36BDF8]',
          },
          {
            id: 'class-10',
            title: 'Class 10 Dashboard',
            info: data.classBreakdown.class10,
            headerGrad: 'from-[#7545D6] to-[#1746A2]',
          },
        ].map((cls) => (
          <div
            key={cls.id}
            className="bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] rounded-2xl overflow-hidden shadow-sm"
          >
            <div className={`bg-gradient-to-r ${cls.headerGrad} px-5 py-4 flex items-center justify-between gap-3 text-white`}>
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold">{cls.title}</h2>
                <p className="text-[11px] text-white/85 truncate mt-0.5">{subjects.join(' · ')}</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(cls.id)}
                className="px-3 py-1.5 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
              >
                Open
                <ArrowRight size={13} />
              </button>
            </div>
            <div className="grid grid-cols-5 gap-2 p-5 text-center">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Students</p>
                <p className="font-mono font-bold text-base text-[#101B3D] dark:text-white tabular-nums mt-0.5">{cls.info.students}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Present</p>
                <p className="font-mono font-bold text-base text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">{cls.info.presentToday}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Fees</p>
                <p className="font-mono font-bold text-sm text-[#101B3D] dark:text-white tabular-nums mt-1">{formatINR(cls.info.collected)}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Notes</p>
                <p className="font-mono font-bold text-base text-[#1746A2] dark:text-[#36BDF8] tabular-nums mt-0.5">{cls.info.notes}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Exams</p>
                <p className="font-mono font-bold text-base text-[#7545D6] dark:text-[#C4B5FD] tabular-nums mt-0.5">{cls.info.exams}</p>
              </div>
            </div>
          </div>
        ))}
      </section>

      {/* Analytics Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] rounded-2xl p-5 sm:p-6 shadow-sm">
          <div className="mb-4">
            <h3 className="font-display text-base font-bold text-[#101B3D] dark:text-white">
              Monthly Fee Collection
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Last 6 months collected tuition fees (INR)
            </p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.monthlyTrend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="dtcFeeGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#7545D6" />
                    <stop offset="100%" stopColor="#1746A2" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: chartTickColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: chartTickColor, fontSize: 11 }} axisLine={false} tickLine={false} width={52} />
                <Tooltip
                  formatter={(value: unknown) => [formatINR(Number(value ?? 0)), 'Collected']}
                  contentStyle={tooltipStyle}
                />
                <Bar dataKey="collected" fill="url(#dtcFeeGrad)" radius={[8, 8, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] rounded-2xl p-5 sm:p-6 shadow-sm">
          <div className="mb-4">
            <h3 className="font-display text-base font-bold text-[#101B3D] dark:text-white">
              7-Day Attendance Activity
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Daily Present vs Absent entries
            </p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.attendanceTrend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: chartTickColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: chartTickColor, fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} width={34} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="present" name="Present" fill="#36BDF8" radius={[6, 6, 0, 0]} maxBarSize={26} />
                <Bar dataKey="absent" name="Absent" fill="#FFC83D" radius={[6, 6, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Recent Activities (Students Only) */}
      {(() => {
        const studentActivities = data.recentActivities.filter((act) => act.actorRole === 'student');
        return (
          <section className="bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] rounded-2xl overflow-hidden shadow-sm">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#243563] flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-[#101B3D] dark:text-white">
                  {t('td.recentActivity')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Latest student logins, exam submissions, and actions
                </p>
              </div>
              <div className="w-8 h-8 rounded-xl bg-[#1746A2]/10 dark:bg-[#36BDF8]/15 text-[#1746A2] dark:text-[#36BDF8] flex items-center justify-center">
                <Clock size={16} />
              </div>
            </div>

            {studentActivities.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No student activities logged yet. Student logins and exam submissions will appear here.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#1D2D59]">
                {studentActivities.map((act) => (
                  <div
                    key={act.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 hover:bg-slate-50/70 dark:hover:bg-[#16244F]/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm text-[#101B3D] dark:text-slate-100 font-semibold truncate">
                        {act.action}
                        <span className="font-normal text-slate-500 dark:text-slate-400"> — {act.details}</span>
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {act.actorName} (Student)
                        {act.classLevel ? ` · ${act.classLevel}` : ''}
                      </p>
                    </div>
                    <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                      {formatRelativeTime(act.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })()}

      <ClassStatusNoticeModal
        open={noticeModalOpen}
        onClose={() => setNoticeModalOpen(false)}
        notify={notify}
      />
    </div>
  );
}
