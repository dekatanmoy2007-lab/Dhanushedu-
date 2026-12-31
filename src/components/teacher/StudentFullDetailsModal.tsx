import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LineChart,
  Line,
} from 'recharts';
import {
  CalendarCheck,
  Wallet,
  Award,
  Phone,
  FileDown,
  Pencil,
  Loader2,
  User,
  Clock,
  BookOpen,
  MessageCircle,
  CheckCircle2,
  XCircle,
  TrendingUp,
} from 'lucide-react';
import { apiJson } from '../../lib/api.ts';
import {
  formatDateShort,
  formatINR,
  formatMonthName,
  formatSubjectFeesBreakdown,
} from '../../lib/format.ts';
import { downloadFeeReceiptPDF } from '../../lib/pdf.ts';
import type {
  FeeReceiptData,
  StudentFullProfileData,
  StudentProfile,
} from '../../shared/types.ts';
import { Modal } from '../ui/Modal.tsx';

type DetailTab = 'overview' | 'attendance' | 'payments' | 'exams';

export function StudentFullDetailsModal({
  open,
  onClose,
  studentId,
  onEditStudent,
  onOpenReportCard,
  notify,
}: {
  open: boolean;
  onClose: () => void;
  studentId: number | null;
  onEditStudent?: (stu: StudentProfile) => void;
  onOpenReportCard?: (stu: StudentProfile) => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [tab, setTab] = useState<DetailTab>('overview');
  const [data, setData] = useState<StudentFullProfileData | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloadingReceiptId, setDownloadingReceiptId] = useState<number | null>(null);

  useEffect(() => {
    if (!open || !studentId) return;
    let active = true;
    setTab('overview');
    setLoading(true);
    apiJson<{ profile: StudentFullProfileData }>(`/api/teacher/students/${studentId}/full-profile`)
      .then((res) => {
        if (active) setData(res.profile);
      })
      .catch((err) => {
        if (!active) return;
        setData(null);
        notify('error', err instanceof Error ? err.message : 'Failed to load student details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, studentId]);

  const handleDownloadReceipt = async (paymentId: number) => {
    setDownloadingReceiptId(paymentId);
    try {
      const res = await apiJson<{ receipt: FeeReceiptData }>(`/api/fees/receipt/${paymentId}`);
      downloadFeeReceiptPDF(res.receipt);
      notify('success', `Receipt ${res.receipt.receiptNo} downloaded.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not download receipt.');
    } finally {
      setDownloadingReceiptId(null);
    }
  };

  const stu = data?.student;
  const att = data?.attendance;
  const fees = data?.fees;
  const exams = data?.exams;

  const examChartData = (exams?.items ?? [])
    .slice(0, 10)
    .reverse()
    .map((e, idx) => ({
      name: e.title.length > 14 ? `${e.title.slice(0, 12)}…` : e.title,
      short: `E${idx + 1}`,
      percent: e.percentage,
      marks: `${e.scoredMarks}/${e.totalMarks}`,
    }));

  const initials = stu
    ? stu.fullName
        .split(' ')
        .map((p) => p[0])
        .filter(Boolean)
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'ST';

  const cleanPhone = stu ? stu.phone.replace(/\D/g, '') : '';
  const waNumber = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={stu ? `${stu.fullName} — Full Profile` : 'Student Full Details'}
      subtitle={stu ? `${stu.studentCode} · ${stu.classLevel} · Admission: ${formatDateShort(stu.joiningDate)}` : 'Loading complete record...'}
      maxWidth="max-w-5xl"
    >
      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-sm text-slate-500">
          <Loader2 size={26} className="animate-spin text-[#1746A2]" />
          Loading attendance graph, payments, and exam marks...
        </div>
      ) : !data || !stu || !att || !exams ? (
        <div className="py-12 text-center text-sm text-slate-500">Could not load student details.</div>
      ) : (
        <div className="space-y-5">
          {/* Branded Header Card */}
          <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-r from-[#101B3D] via-[#1746A2] to-[#7545D6] text-white flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-14 h-14 rounded-2xl bg-[#FFC83D] text-[#101B3D] font-display font-extrabold text-xl flex items-center justify-center shrink-0 shadow-md">
                {initials}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display font-bold text-lg sm:text-xl truncate">{stu.fullName}</h3>
                  <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-white/20">
                    {stu.studentCode}
                  </span>
                </div>
                <p className="text-xs text-blue-100 mt-0.5">
                  S/O or D/O {stu.fatherName} · {stu.classLevel}
                  {stu.batchName ? ` · ${stu.batchName}` : ''}
                </p>
                <p className="text-[11px] text-blue-200 mt-0.5 font-mono">
                  {stu.subjects.join(' · ')}
                  {stu.classTime ? ` | ${stu.classTime}` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {cleanPhone && (
                <>
                  <a
                    href={`tel:${cleanPhone}`}
                    className="h-8 px-3 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Phone size={13} /> Call
                  </a>
                  <a
                    href={`https://wa.me/${waNumber}`}
                    target="_blank"
                    rel="noreferrer"
                    className="h-8 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <MessageCircle size={13} /> WhatsApp
                  </a>
                </>
              )}
              {onOpenReportCard && (
                <button
                  type="button"
                  onClick={() => onOpenReportCard(stu)}
                  className="h-8 px-3 rounded-lg bg-[#FFC83D] hover:bg-[#fbbf24] text-[#101B3D] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <FileDown size={13} /> Report Card
                </button>
              )}
              {onEditStudent && (
                <button
                  type="button"
                  onClick={() => onEditStudent(stu)}
                  className="h-8 px-3 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Pencil size={13} /> Edit
                </button>
              )}
            </div>
          </div>

          {/* 4 KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl p-3.5 bg-blue-50 dark:bg-[#16244F] border border-blue-200 dark:border-[#243563]">
              <p className="text-[11px] font-semibold text-[#1746A2] dark:text-[#36BDF8] flex items-center gap-1">
                <CalendarCheck size={13} /> Overall Attendance
              </p>
              <p className="font-mono text-2xl font-bold text-[#101B3D] dark:text-white mt-1 tabular-nums">
                {att.overallPercent}%
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 font-mono">
                {att.overallPresent}P / {att.overallAbsent}A ({att.overallTotal} classes)
              </p>
            </div>

            <div className="rounded-xl p-3.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50">
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                <Wallet size={13} /> Total Paid (All Time)
              </p>
              <p className="font-mono text-2xl font-bold text-emerald-800 dark:text-emerald-300 mt-1 tabular-nums">
                {formatINR(fees?.totalPaidAllTime ?? 0)}
              </p>
              <p className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80 font-mono">
                {fees?.completedCycles ?? 0} cycle(s) · {fees?.currentCycleDays ?? 0}/12 days
              </p>
            </div>

            <div className="rounded-xl p-3.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50">
              <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                <Clock size={13} /> Pending Due Balance
              </p>
              <p className="font-mono text-2xl font-bold text-amber-900 dark:text-amber-200 mt-1 tabular-nums">
                {formatINR(fees?.cycleDueBalance ?? 0)}
              </p>
              <p className="text-[11px] text-amber-800/80 dark:text-amber-400/80 font-mono">
                Rate: {formatINR(stu.monthlyFee)} / 12 days
              </p>
            </div>

            <div className="rounded-xl p-3.5 bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800/50">
              <p className="text-[11px] font-semibold text-[#7545D6] dark:text-violet-300 flex items-center gap-1">
                <Award size={13} /> Exam Average / Rank
              </p>
              <p className="font-mono text-2xl font-bold text-[#101B3D] dark:text-white mt-1 tabular-nums">
                {exams.totalTaken > 0 ? `${exams.averagePercent}%` : '—'}
              </p>
              <p className="text-[11px] text-violet-700 dark:text-violet-300 font-mono">
                {exams.totalTaken} exam(s)
                {exams.classRank ? ` · Rank #${exams.classRank}/${exams.classTotalStudents ?? ''}` : ''}
              </p>
            </div>
          </div>

          {/* Section Tabs */}
          <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-[#16244F] rounded-xl overflow-x-auto">
            {(
              [
                { id: 'overview', label: 'Overview', icon: User },
                { id: 'attendance', label: 'Attendance Graph', icon: CalendarCheck },
                { id: 'payments', label: 'Payment Details', icon: Wallet },
                { id: 'exams', label: `Exam Marks (${exams.totalTaken})`, icon: BookOpen },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  tab === id
                    ? 'bg-white dark:bg-[#101B3D] text-[#1746A2] dark:text-[#36BDF8] shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#101B3D] dark:hover:text-white'
                }`}
              >
                <Icon size={14} />
                {label}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          {tab === 'overview' && (
            <div className="space-y-4">
              {/* Student Profile Details Grid */}
              <div className="rounded-xl border border-slate-200 dark:border-[#243563] overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#16244F] border-b border-slate-200 dark:border-[#243563] text-xs font-bold text-[#101B3D] dark:text-white">
                  Admission &amp; Personal Information
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-slate-200 dark:bg-[#243563] text-xs">
                  {[
                    ['Full Name', stu.fullName],
                    ["Father's Name", stu.fatherName],
                    ['Phone Number', stu.phone],
                    ['Student ID', stu.studentCode],
                    ['Login Username', stu.username],
                    ['Class', stu.classLevel],
                    ['Admission Date', formatDateShort(stu.joiningDate)],
                    ['Batch / Days', [stu.batchName, stu.classDays].filter(Boolean).join(' · ') || 'Not assigned'],
                    ['Class Timing', stu.classTime || 'Not assigned'],
                    ['Enrolled Subjects', stu.subjects.join(', ') || '—'],
                    ['12-Day Total Fee', stu.monthlyFee > 0 ? formatINR(stu.monthlyFee) : 'Not Set'],
                    [
                      'Subject-Wise Fee',
                      stu.subjectFees && Object.keys(stu.subjectFees).length > 0
                        ? formatSubjectFeesBreakdown(stu.subjectFees, stu.subjects, { separator: ' · ' })
                        : '—',
                    ],
                  ].map(([label, val]) => (
                    <div key={label} className="bg-white dark:bg-[#101B3D] p-3">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
                      <p className="font-semibold text-[#101B3D] dark:text-white mt-0.5 break-words">{val}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Mini Side-by-Side Graphs */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 dark:border-[#243563] p-4 bg-white dark:bg-[#101B3D]">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="font-display font-bold text-sm text-[#101B3D] dark:text-white">
                      Attendance Trend (6 Months)
                    </h4>
                    <button
                      type="button"
                      onClick={() => setTab('attendance')}
                      className="text-[11px] font-semibold text-[#1746A2] dark:text-[#36BDF8] hover:underline"
                    >
                      Full Graph →
                    </button>
                  </div>
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={att.monthlyTrend}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="present" name="Present" fill="#36BDF8" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="absent" name="Absent" fill="#FFC83D" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-[#243563] p-4 bg-white dark:bg-[#101B3D]">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="font-display font-bold text-sm text-[#101B3D] dark:text-white">
                      Exam Score Trend (%)
                    </h4>
                    <button
                      type="button"
                      onClick={() => setTab('exams')}
                      className="text-[11px] font-semibold text-[#7545D6] dark:text-violet-300 hover:underline"
                    >
                      All Marks →
                    </button>
                  </div>
                  {examChartData.length === 0 ? (
                    <div className="h-48 flex items-center justify-center text-xs text-slate-400">
                      No exams attempted yet.
                    </div>
                  ) : (
                    <div className="h-48">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={examChartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                          <XAxis dataKey="short" tick={{ fontSize: 11 }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Line
                            type="monotone"
                            dataKey="percent"
                            name="Score %"
                            stroke="#7545D6"
                            strokeWidth={2.5}
                            dot={{ r: 4, fill: '#7545D6' }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'attendance' && (
            <div className="space-y-4">
              {/* 6-Month Attendance Bar Graph */}
              <div className="rounded-xl border border-slate-200 dark:border-[#243563] p-4 bg-white dark:bg-[#101B3D]">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h4 className="font-display font-bold text-sm text-[#101B3D] dark:text-white">
                      Monthly Attendance Graph
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      This month ({formatMonthName(att.currentMonth)}): {att.monthPresent} Present, {att.monthAbsent} Absent ({att.monthPercent}%)
                    </p>
                  </div>
                  <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-[#16244F] text-[#1746A2] dark:text-[#36BDF8]">
                    Overall: {att.overallPercent}%
                  </span>
                </div>
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={att.monthlyTrend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Bar dataKey="present" name="Present Days" fill="#1746A2" radius={[6, 6, 0, 0]} maxBarSize={36} />
                      <Bar dataKey="absent" name="Absent Days" fill="#FFC83D" radius={[6, 6, 0, 0]} maxBarSize={36} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Subject-wise Attendance Bars */}
              <div className="rounded-xl border border-slate-200 dark:border-[#243563] p-4 bg-white dark:bg-[#101B3D] space-y-3">
                <h4 className="font-display font-bold text-sm text-[#101B3D] dark:text-white">
                  Subject-Wise Attendance Breakdown
                </h4>
                {att.subjectBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-400">No attendance marked yet.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {att.subjectBreakdown.map((sb) => (
                      <div
                        key={sb.subject}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-[#16244F] border border-slate-200 dark:border-[#243563] space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#101B3D] dark:text-white">{sb.subject}</span>
                          <span className="font-mono text-xs font-bold text-[#1746A2] dark:text-[#36BDF8]">
                            {sb.percent}%
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-[#101B3D] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#1746A2] to-[#36BDF8]"
                            style={{ width: `${Math.min(100, Math.max(0, sb.percent))}%` }}
                          />
                        </div>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {sb.present} Present · {sb.absent} Absent · {sb.total} Total
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Attendance History */}
              <div className="rounded-xl border border-slate-200 dark:border-[#243563] overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#16244F] border-b border-slate-200 dark:border-[#243563] text-xs font-bold text-[#101B3D] dark:text-white">
                  Recent Attendance History ({att.recentHistory.length} records)
                </div>
                {att.recentHistory.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">No attendance history recorded yet.</div>
                ) : (
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1D2D59]">
                    {att.recentHistory.map((rec) => (
                      <div key={rec.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {rec.status === 'Present' ? (
                            <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                          ) : (
                            <XCircle size={15} className="text-red-500 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-[#101B3D] dark:text-white truncate">
                              {rec.subject}
                              {rec.note ? <span className="font-normal text-slate-400"> · {rec.note}</span> : null}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500">{formatDateShort(rec.date)}</p>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded font-semibold text-[11px] shrink-0 ${
                            rec.status === 'Present'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                          }`}
                        >
                          {rec.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'payments' && (
            <div className="space-y-4">
              {/* 12-Day Fee Cycle Progress */}
              {fees && (
                <div className="rounded-xl border border-slate-200 dark:border-[#243563] p-4 bg-white dark:bg-[#101B3D] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-display font-bold text-sm text-[#101B3D] dark:text-white">
                        12-Day Fee Cycle Progress
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Cycle Rate: {formatINR(fees.feePerCycle)} · {fees.currentCycleDays}/12 present days in current cycle
                        {fees.daysToNextFee > 0 ? ` (${fees.daysToNextFee} day(s) to next fee)` : ' (Cycle complete)'}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-bold px-2.5 py-1 rounded-lg ${
                        fees.cycleDueBalance > 0
                          ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                      }`}
                    >
                      {fees.cycleDueBalance > 0 ? `Due: ${formatINR(fees.cycleDueBalance)}` : 'All Cleared'}
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-[#16244F] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#1746A2] via-[#7545D6] to-[#36BDF8]"
                      style={{ width: `${Math.min(100, (fees.currentCycleDays / 12) * 100)}%` }}
                    />
                  </div>
                  {(fees.advanceCredit ?? 0) > 0 && (
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      Advance Credit Available: {formatINR(fees.advanceCredit ?? 0)}
                    </p>
                  )}
                </div>
              )}

              {/* Cycle-by-Cycle Ledger */}
              {fees && fees.cycles && fees.cycles.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-[#243563] overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#16244F] border-b border-slate-200 dark:border-[#243563] text-xs font-bold text-[#101B3D] dark:text-white">
                    12-Day Cycle Ledger
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50/50 dark:bg-[#101B3D] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-[#243563]">
                        <tr>
                          <th className="py-2 px-3">Cycle</th>
                          <th className="py-2 px-3">Dates</th>
                          <th className="py-2 px-3 text-center">Present</th>
                          <th className="py-2 px-3 text-right">Payable</th>
                          <th className="py-2 px-3 text-right">Paid</th>
                          <th className="py-2 px-3 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#1D2D59]">
                        {fees.cycles.map((c) => (
                          <tr key={c.cycleNumber}>
                            <td className="py-2.5 px-3 font-mono font-bold text-[#101B3D] dark:text-white">
                              #{c.cycleNumber}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-500 whitespace-nowrap">
                              {c.startDate ? formatDateShort(c.startDate) : '—'} – {c.endDate ? formatDateShort(c.endDate) : 'Ongoing'}
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono">{c.presentDays}/12</td>
                            <td className="py-2.5 px-3 text-right font-mono">{formatINR(c.totalPayable)}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                              {formatINR(c.allocatedPaid)}
                            </td>
                            <td className="py-2.5 px-3 text-center font-semibold">{c.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* All Payment Receipts Table */}
              <div className="rounded-xl border border-slate-200 dark:border-[#243563] overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#16244F] border-b border-slate-200 dark:border-[#243563] text-xs font-bold text-[#101B3D] dark:text-white">
                  Complete Payment History ({fees?.allPayments?.length ?? 0})
                </div>
                {!fees?.allPayments || fees.allPayments.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">No fee payments recorded yet.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50/50 dark:bg-[#101B3D] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-[#243563]">
                        <tr>
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3">Receipt No</th>
                          <th className="py-2 px-3">Method</th>
                          <th className="py-2 px-3 text-right">Amount</th>
                          <th className="py-2 px-3">Remarks</th>
                          <th className="py-2 px-3 text-right">PDF</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#1D2D59]">
                        {fees.allPayments.map((p) => (
                          <tr key={p.id}>
                            <td className="py-2.5 px-3 font-mono text-slate-500 whitespace-nowrap">
                              {formatDateShort(p.paymentDate)}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-semibold text-[#1746A2] dark:text-[#36BDF8] whitespace-nowrap">
                              {p.receiptNo}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">{p.paymentMethod}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                              {formatINR(p.amount)}
                            </td>
                            <td className="py-2.5 px-3 text-slate-500 max-w-[180px] truncate">{p.remarks || '—'}</td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                disabled={downloadingReceiptId === p.id}
                                onClick={() => handleDownloadReceipt(p.id)}
                                className="px-2.5 py-1 rounded bg-blue-50 dark:bg-[#16244F] hover:bg-blue-100 text-[#1746A2] dark:text-[#36BDF8] font-medium inline-flex items-center gap-1 disabled:opacity-50"
                              >
                                <FileDown size={12} />
                                {downloadingReceiptId === p.id ? '...' : 'Receipt'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'exams' && (
            <div className="space-y-4">
              {/* Exam Score Graph */}
              <div className="rounded-xl border border-slate-200 dark:border-[#243563] p-4 bg-white dark:bg-[#101B3D]">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h4 className="font-display font-bold text-sm text-[#101B3D] dark:text-white flex items-center gap-1.5">
                      <TrendingUp size={15} className="text-[#7545D6]" />
                      Exam Marks Performance Graph (%)
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Total Scored: {exams.totalMarksScored} / {exams.totalMarksPossible} · Overall Grade: {exams.overallGrade}
                    </p>
                  </div>
                  {exams.classRank && (
                    <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300">
                      Class Rank #{exams.classRank} / {exams.classTotalStudents ?? ''}
                    </span>
                  )}
                </div>
                {examChartData.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">No exams submitted yet.</p>
                ) : (
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={examChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Line
                          type="monotone"
                          dataKey="percent"
                          name="Percentage %"
                          stroke="#7545D6"
                          strokeWidth={3}
                          dot={{ r: 5, fill: '#FFC83D', stroke: '#7545D6', strokeWidth: 2 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Exam Marks Table */}
              <div className="rounded-xl border border-slate-200 dark:border-[#243563] overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#16244F] border-b border-slate-200 dark:border-[#243563] text-xs font-bold text-[#101B3D] dark:text-white">
                  All Exam &amp; Quiz Marks ({exams.items.length})
                </div>
                {exams.items.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">This student has not attempted any exam yet.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50/50 dark:bg-[#101B3D] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-[#243563]">
                        <tr>
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3">Exam / Quiz</th>
                          <th className="py-2 px-3">Subject</th>
                          <th className="py-2 px-3 text-center">Marks</th>
                          <th className="py-2 px-3 text-center">%</th>
                          <th className="py-2 px-3 text-center">Grade</th>
                          <th className="py-2 px-3 text-center">Rank</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#1D2D59]">
                        {exams.items.map((ex) => (
                          <tr key={ex.examId}>
                            <td className="py-2.5 px-3 font-mono text-slate-500 whitespace-nowrap">
                              {formatDateShort(ex.date)}
                            </td>
                            <td className="py-2.5 px-3">
                              <p className="font-semibold text-[#101B3D] dark:text-white">{ex.title}</p>
                              {ex.teacherFeedback && (
                                <p className="text-[11px] text-slate-500 italic mt-0.5">“{ex.teacherFeedback}”</p>
                              )}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">{ex.subject}</td>
                            <td className="py-2.5 px-3 text-center font-mono font-bold text-[#1746A2] dark:text-[#36BDF8] whitespace-nowrap">
                              {ex.scoredMarks} / {ex.totalMarks}
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono">{ex.percentage}%</td>
                            <td className="py-2.5 px-3 text-center font-mono font-bold text-[#7545D6] dark:text-[#FFC83D]">
                              {ex.gradingStatus === 'pending_review' ? 'Pending' : ex.grade}
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono text-slate-600 dark:text-slate-300">
                              {ex.rank ? `#${ex.rank}/${ex.totalParticipants ?? ''}` : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
