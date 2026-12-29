import { useEffect, useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, FileBarChart } from 'lucide-react';
import { apiJson, downloadAuthedFile } from '../../lib/api.ts';
import { exportReportAsPdf } from '../../lib/pdf.ts';
import { getCurrentMonthISTClient, getTodayISTClient } from '../../lib/format.ts';
import { useCatalog } from '../../hooks/useCatalog.ts';
import type { ClassLevel } from '../../shared/types.ts';
import { EmptyState } from '../ui/Modal.tsx';

type ReportType =
  | 'daily-attendance'
  | 'monthly-attendance'
  | 'yearly-attendance'
  | 'absent-students'
  | 'fees'
  | 'pending-fees'
  | 'students'
  | 'income-summary';

interface ReportPayload {
  type: ReportType;
  title: string;
  subtitle: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  summaryLine?: string;
}

const REPORT_OPTIONS: Array<{ id: ReportType; label: string }> = [
  { id: 'daily-attendance', label: 'Daily Attendance' },
  { id: 'monthly-attendance', label: 'Monthly Attendance' },
  { id: 'yearly-attendance', label: 'Yearly Attendance' },
  { id: 'absent-students', label: 'Absent Students' },
  { id: 'fees', label: 'Student-Wise Fees' },
  { id: 'pending-fees', label: 'Pending Fees' },
  { id: 'students', label: 'Class-Wise Students' },
  { id: 'income-summary', label: 'Monthly Income Summary' },
];

export function ReportsView({
  fixedClass,
  notify,
}: {
  fixedClass?: ClassLevel;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { classes } = useCatalog();
  const [reportType, setReportType] = useState<ReportType>('monthly-attendance');
  const [classFilter, setClassFilter] = useState<'all' | ClassLevel>(fixedClass ?? 'all');
  const [month, setMonth] = useState(getCurrentMonthISTClient());
  const [date, setDate] = useState(getTodayISTClient());
  const [year, setYear] = useState(getTodayISTClient().slice(0, 4));
  const [data, setData] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [exportingExcel, setExportingExcel] = useState(false);

  const effectiveClass = fixedClass ?? (classFilter === 'all' ? '' : classFilter);

  const yearOptions = useMemo(() => {
    const cur = Number(getTodayISTClient().slice(0, 4));
    return [String(cur - 2), String(cur - 1), String(cur), String(cur + 1)];
  }, []);

  const loadReport = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ type: reportType, month, date, year });
      if (effectiveClass) qs.set('classLevel', effectiveClass);
      const res = await apiJson<ReportPayload>(`/api/teacher/reports/data?${qs.toString()}`);
      setData(res);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (fixedClass) setClassFilter(fixedClass);
  }, [fixedClass]);

  useEffect(() => {
    loadReport();
  }, [reportType, month, date, year, effectiveClass]);

  const periodSuffix = reportType === 'daily-attendance' ? date : reportType === 'yearly-attendance' ? year : month;

  const handleDownloadPdf = () => {
    if (!data) return;
    try {
      exportReportAsPdf({
        title: data.title,
        subtitle: data.subtitle,
        headers: data.headers,
        rows: data.rows,
        summaryLine: data.summaryLine,
        fileName: `dhanush-tuition-${reportType}-${periodSuffix}.pdf`,
      });
      notify('success', 'PDF report downloaded.');
    } catch {
      notify('error', 'Failed to generate PDF.');
    }
  };

  const handleDownloadExcel = async () => {
    setExportingExcel(true);
    try {
      const qs = new URLSearchParams({ type: reportType, month, date, year });
      if (effectiveClass) qs.set('classLevel', effectiveClass);
      await downloadAuthedFile(
        `/api/teacher/reports/export/excel?${qs.toString()}`,
        `dhanush-tuition-${reportType}-${periodSuffix}.xlsx`,
      );
      notify('success', 'Excel report downloaded.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to export Excel.');
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Report Type Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-white border border-slate-200 rounded-xl">
        {REPORT_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setReportType(opt.id)}
            className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              reportType === opt.id
                ? 'bg-[#1D4ED8] text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Filters & Export Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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

          {reportType === 'daily-attendance' ? (
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-800"
            />
          ) : reportType === 'yearly-attendance' ? (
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
          ) : reportType !== 'students' ? (
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-800"
            />
          ) : null}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            disabled={!data || data.rows.length === 0}
            onClick={handleDownloadPdf}
            className="h-9 px-4 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
          >
            <FileDown size={15} />
            Download PDF
          </button>
          <button
            type="button"
            disabled={exportingExcel || !data || data.rows.length === 0}
            onClick={handleDownloadExcel}
            className="h-9 px-4 text-xs font-medium text-[#1E3A8A] bg-white border border-blue-200 hover:bg-blue-50 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
          >
            <FileSpreadsheet size={15} />
            {exportingExcel ? 'Exporting...' : 'Download Excel'}
          </button>
        </div>
      </div>

      {/* Report Preview */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {data && (
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-semibold text-base text-slate-900">{data.title}</h3>
              <p className="text-xs text-slate-500 mt-0.5">{data.subtitle}</p>
            </div>
            {data.summaryLine && (
              <p className="text-xs font-mono font-medium text-[#1E3A8A] bg-blue-50 px-3 py-1.5 rounded-lg">
                {data.summaryLine}
              </p>
            )}
          </div>
        )}

        {loading ? (
          <div className="p-8 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-10 rounded bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : !data || data.rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<FileBarChart size={22} />}
              title="No rows for this report"
              description="Try selecting a different date, month, year, or class filter."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-600">
                  {data.headers.map((h) => (
                    <th key={h} className="py-3 px-4 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {data.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {row.map((cell, ci) => (
                      <td
                        key={ci}
                        className={`py-2.5 px-4 whitespace-nowrap ${
                          typeof cell === 'number' ? 'font-mono tabular-nums text-slate-900' : 'text-slate-700'
                        }`}
                      >
                        {typeof cell === 'number' ? cell.toLocaleString('en-IN') : cell}
                      </td>
                    ))}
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
