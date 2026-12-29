import { useEffect, useMemo, useState } from 'react';
import { CalendarCheck, CheckCircle2, Clock, FileDown, XCircle } from 'lucide-react';
import { apiJson } from '../../lib/api.ts';
import {
  formatDateShort,
  formatMonthName,
  formatTimeIST,
  getCurrentMonthISTClient,
  getTodayISTClient,
} from '../../lib/format.ts';
import { exportReportAsPdf } from '../../lib/pdf.ts';
import {
  FEE_CYCLE_DAYS,
  type AttendanceRecord,
  type AttendanceSubject,
  type Subject,
  type SubjectAttendanceStat,
} from '../../shared/types.ts';
import { EmptyState } from '../ui/Modal.tsx';

interface StudentSubjectStat extends SubjectAttendanceStat {
  totalClasses?: number;
  yearPresent?: number;
  yearAbsent?: number;
  yearPercent?: number;
}

interface StudentAttResp {
  today: string;
  month: string;
  year?: string;
  joiningDate?: string;
  enrolledSubjects?: Subject[];
  todayRecord: AttendanceRecord | null;
  todayRecords?: AttendanceRecord[];
  subjectBreakdown?: StudentSubjectStat[];
  summary: {
    monthPresent: number;
    monthAbsent: number;
    overallPresent: number;
    overallAbsent: number;
    totalPresentEntries?: number;
    totalClasses?: number;
    attendancePercent?: number;
  };
  yearlySummary?: {
    year: string;
    present: number;
    absent: number;
    totalClasses: number;
    attendancePercent: number;
    months: Array<{
      month: string;
      present: number;
      absent: number;
      total: number;
      percent: number;
    }>;
  };
  records: AttendanceRecord[];
}

export function StudentAttendanceView({
  notify,
}: {
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [viewMode, setViewMode] = useState<'monthly' | 'yearly'>('monthly');
  const [month, setMonth] = useState(getCurrentMonthISTClient());
  const [year, setYear] = useState(getTodayISTClient().slice(0, 4));
  const [subjectFilter, setSubjectFilter] = useState<'all' | AttendanceSubject>('all');
  const [data, setData] = useState<StudentAttResp | null>(null);
  const [loading, setLoading] = useState(true);

  const yearOptions = useMemo(() => {
    const cur = Number(getTodayISTClient().slice(0, 4));
    return [String(cur - 2), String(cur - 1), String(cur), String(cur + 1)];
  }, []);

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ month, year });
      if (subjectFilter !== 'all') qs.set('subject', subjectFilter);
      const res = await apiJson<StudentAttResp>(`/api/student/attendance?${qs.toString()}`);
      setData(res);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load attendance.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [month, year, subjectFilter]);

  const handleDownloadPdf = () => {
    if (!data) return;
    try {
      if (viewMode === 'yearly' && data.yearlySummary) {
        exportReportAsPdf({
          title: `My Yearly Attendance Report (${data.yearlySummary.year})`,
          subtitle: `Admission Date: ${data.joiningDate ? formatDateShort(data.joiningDate) : '—'} · Enrolled Subjects: ${(data.enrolledSubjects ?? []).join(', ')}`,
          headers: ['Month', 'Present', 'Absent', 'Total Classes', 'Attendance %'],
          rows: data.yearlySummary.months.map((m) => [
            formatMonthName(m.month),
            m.present,
            m.absent,
            m.total,
            `${m.percent}%`,
          ]),
          summaryLine: `Total Present: ${data.yearlySummary.present} | Absent: ${data.yearlySummary.absent} | Classes: ${data.yearlySummary.totalClasses} | Percentage: ${data.yearlySummary.attendancePercent}%`,
          fileName: `my-attendance-yearly-${data.yearlySummary.year}.pdf`,
        });
      } else {
        exportReportAsPdf({
          title: `My Attendance Report — ${formatMonthName(month)}`,
          subtitle: `Admission Date: ${data.joiningDate ? formatDateShort(data.joiningDate) : '—'} · Subject: ${subjectFilter === 'all' ? 'All Enrolled' : subjectFilter}`,
          headers: ['Date', 'Subject', 'Status', 'Marked By', 'Time (IST)'],
          rows: data.records.map((r) => [
            formatDateShort(r.date),
            r.subject,
            r.status,
            r.markedBy === 'student' ? 'Previous record' : 'Teacher',
            formatTimeIST(r.markedAt),
          ]),
          summaryLine: `Month Present Days: ${data.summary.monthPresent} | Absent: ${data.summary.monthAbsent} | Overall Attendance: ${data.summary.attendancePercent ?? 0}%`,
          fileName: `my-attendance-${month}.pdf`,
        });
      }
      notify('success', 'Attendance PDF downloaded.');
    } catch {
      notify('error', 'Failed to generate attendance PDF.');
    }
  };

  const overallPresent = data?.summary.overallPresent ?? 0;
  const completedCycles = Math.floor(overallPresent / FEE_CYCLE_DAYS);
  const currentCycleDays = overallPresent % FEE_CYCLE_DAYS;
  const daysToNext = FEE_CYCLE_DAYS - currentCycleDays;
  const cyclePct = Math.min(100, Math.round((currentCycleDays / FEE_CYCLE_DAYS) * 100));
  const todayRecords = data?.todayRecords ?? (data?.todayRecord ? [data.todayRecord] : []);
  const subjectStats = data?.subjectBreakdown ?? [];

  return (
    <div className="space-y-5">
      {/* Read-Only Today's Status & 12-Day Fee Cycle */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-brand-hero text-white rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-lg shadow-[#1746A2]/20">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-white">Today&apos;s Subject Attendance</h3>
              <p className="text-xs text-blue-100 mt-0.5">
                Read-only view. Only your teacher can mark or update attendance.
                {data?.joiningDate ? (
                  <>
                    {' '}
                    Calculated from admission date <strong className="font-mono text-[#FFC83D]">{formatDateShort(data.joiningDate)}</strong>.
                  </>
                ) : null}
              </p>
            </div>
            <span className="font-mono text-lg font-bold text-[#FFC83D] tabular-nums shrink-0">
              {data?.summary.attendancePercent ?? 0}%
            </span>
          </div>

          {todayRecords.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {todayRecords.map((rec) => (
                <div
                  key={rec.id}
                  className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap ${
                    rec.status === 'Present'
                      ? 'bg-emerald-500/25 border-emerald-300/40 text-emerald-100'
                      : 'bg-red-500/25 border-red-300/40 text-red-100'
                  }`}
                >
                  {rec.status === 'Present' ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                  <span>
                    {rec.subject}: {rec.status}
                  </span>
                  <span className="font-mono text-[11px] opacity-85">{formatTimeIST(rec.markedAt)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 self-start px-4 py-2.5 rounded-xl bg-white/15 border border-white/20 text-sm text-blue-100 whitespace-nowrap">
              <Clock size={16} className="text-[#FFC83D]" />
              Today: Pending (Teacher will mark)
            </div>
          )}

          {data && (
            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/15 text-center">
              <div>
                <p className="text-[11px] text-blue-200">Total Classes</p>
                <p className="font-mono font-bold text-base text-white tabular-nums">
                  {data.summary.totalClasses ?? data.summary.overallPresent + data.summary.overallAbsent}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-blue-200">Present Entries</p>
                <p className="font-mono font-bold text-base text-emerald-300 tabular-nums">
                  {data.summary.totalPresentEntries ?? data.summary.overallPresent}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-blue-200">Absent Entries</p>
                <p className="font-mono font-bold text-base text-red-300 tabular-nums">
                  {data.summary.overallAbsent}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] rounded-2xl p-5 flex flex-col justify-between gap-3 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-[#101B3D] dark:text-white">12-Day Fee Cycle Progress</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Every {FEE_CYCLE_DAYS} distinct Present days completes one fee cycle.
              </p>
            </div>
            <span className="font-mono text-xl font-bold text-[#7545D6] dark:text-[#36BDF8] tabular-nums shrink-0">
              {currentCycleDays}/{FEE_CYCLE_DAYS}
            </span>
          </div>

          <div>
            <div className="h-3 w-full rounded-full bg-slate-100 dark:bg-[#192958] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#1746A2] via-[#7545D6] to-[#FFC83D] transition-all duration-300"
                style={{ width: `${cyclePct}%` }}
              />
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Completed cycles: <strong className="font-mono text-[#101B3D] dark:text-white tabular-nums">{completedCycles}</strong>
              </span>
              <span>
                <strong className="font-mono text-[#1746A2] dark:text-[#FFC83D] tabular-nums">{daysToNext}</strong> more Present day
                {daysToNext === 1 ? '' : 's'} to next fee cycle
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Subject-Wise Summary Cards */}
      {subjectStats.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {subjectStats.map((stat) => (
            <button
              key={stat.subject}
              type="button"
              onClick={() => setSubjectFilter((prev) => (prev === stat.subject ? 'all' : stat.subject))}
              className={`text-left bg-white rounded-xl p-4 border transition-colors ${
                subjectFilter === stat.subject
                  ? 'border-[#1D4ED8] ring-1 ring-[#1D4ED8]/20'
                  : 'border-slate-200 hover:border-blue-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-display font-semibold text-sm text-slate-900">{stat.subject}</p>
                <span className="font-mono text-sm font-bold text-[#1E3A8A] tabular-nums">
                  {viewMode === 'yearly' ? (stat.yearPercent ?? stat.attendancePercent) : stat.attendancePercent}%
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#1D4ED8] transition-all"
                  style={{
                    width: `${Math.min(100, viewMode === 'yearly' ? (stat.yearPercent ?? stat.attendancePercent) : stat.attendancePercent)}%`,
                  }}
                />
              </div>
              <p className="mt-2 text-xs text-slate-500 font-mono tabular-nums">
                {viewMode === 'yearly'
                  ? `${stat.yearPresent ?? 0}P · ${stat.yearAbsent ?? 0}A (${year})`
                  : `${stat.overallPresent}P · ${stat.overallAbsent}A (${stat.totalClasses ?? stat.overallPresent + stat.overallAbsent} classes)`}
              </p>
            </button>
          ))}
        </div>
      )}

      {/* View Mode, Date/Year & Subject Filter + Download PDF */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('monthly')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                viewMode === 'monthly' ? 'bg-white text-[#1E3A8A] shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Monthly History
            </button>
            <button
              type="button"
              onClick={() => setViewMode('yearly')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                viewMode === 'yearly' ? 'bg-white text-[#1E3A8A] shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Yearly Summary
            </button>
          </div>

          {viewMode === 'monthly' ? (
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-800"
            />
          ) : (
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-800"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}

          <div className="inline-flex p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
            {(['all', ...(data?.enrolledSubjects ?? subjectStats.map((s) => s.subject)), 'All Subjects'] as const).map(
              (subj) => (
                <button
                  key={subj}
                  type="button"
                  onClick={() => setSubjectFilter(subj)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    subjectFilter === subj
                      ? 'bg-white text-[#1E3A8A] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {subj === 'all' ? 'All Records' : subj}
                </button>
              ),
            )}
          </div>
        </div>

        <button
          type="button"
          disabled={!data}
          onClick={handleDownloadPdf}
          className="h-9 px-3.5 text-xs font-medium text-[#1E3A8A] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
        >
          <FileDown size={14} />
          Download PDF
        </button>
      </div>

      {/* Table Area */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-10 rounded bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : viewMode === 'yearly' && data?.yearlySummary ? (
          <div className="overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                Year <strong>{data.yearlySummary.year}</strong> Attendance Summary
              </span>
              <span className="font-mono text-[#1E3A8A] font-semibold">
                {data.yearlySummary.present}P · {data.yearlySummary.absent}A · {data.yearlySummary.totalClasses} classes ({data.yearlySummary.attendancePercent}%)
              </span>
            </div>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Month</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Present</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Absent</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Total Classes</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Percentage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {data.yearlySummary.months.map((m) => (
                  <tr key={m.month} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {formatMonthName(m.month)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-emerald-700 tabular-nums">{m.present}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-red-700 tabular-nums">{m.absent}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-700 tabular-nums">{m.total}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {m.total > 0 ? (
                        <span className={m.percent >= 75 ? 'text-[#1E3A8A]' : 'text-amber-700'}>{m.percent}%</span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : !data || data.records.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<CalendarCheck size={22} />}
              title="No attendance entries found"
              description={`Your ${subjectFilter === 'all' ? '' : `${subjectFilter} `}attendance history for ${formatMonthName(month)} will appear here once marked by your teacher.`}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Date</th>
                  <th className="py-3 px-4 whitespace-nowrap">Subject</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 whitespace-nowrap">Note</th>
                  <th className="py-3 px-4 whitespace-nowrap">Recorded By</th>
                  <th className="py-3 px-4 whitespace-nowrap">Time (IST)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {data.records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                      {formatDateShort(rec.date)}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-[#1E3A8A] whitespace-nowrap">{rec.subject}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          rec.status === 'Present' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {rec.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">{rec.note ?? '—'}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {rec.markedBy === 'student' ? 'Previous record' : 'Teacher'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatTimeIST(rec.markedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
