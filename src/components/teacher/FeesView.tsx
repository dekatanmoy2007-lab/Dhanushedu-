import React, { useEffect, useState } from 'react';
import {
  IndianRupee,
  History,
  Plus,
  Download,
  Trash2,
  Settings2,
  Receipt,
  CheckCircle2,
  Repeat,
  MessageCircle,
  MessageSquare,
  Search,
  X,
} from 'lucide-react';
import { apiJson, downloadAuthedFile } from '../../lib/api.ts';
import {
  formatDateShort,
  formatINR,
  formatMonthName,
  formatSubjectFeesBreakdown,
  getCurrentMonthISTClient,
  getTodayISTClient,
} from '../../lib/format.ts';
import { buildCycleReminderMessage, buildSmsUrl, buildWhatsAppUrl } from '../../lib/messaging.ts';
import { downloadFeeReceiptPDF } from '../../lib/pdf.ts';
import { useCatalog } from '../../hooks/useCatalog.ts';
import { useLanguage, type AppLanguage } from '../../lib/i18n.tsx';
import type {
  ClassLevel,
  FeeReceiptData,
  PaymentMethod,
  StudentFeeSummary,
} from '../../shared/types.ts';
import { ConfirmDialog, EmptyState, Modal } from '../ui/Modal.tsx';
import { DatePickerInput } from '../ui/DatePickerInput.tsx';
import { FeeReceiptModal } from '../fees/FeeReceiptModal.tsx';
import { LanguageToggle } from '../ui/LanguageSwitcher.tsx';

interface FeeTotals {
  totalExpected: number;
  totalCollected: number;
  totalPending: number;
  paidCount: number;
  partialCount: number;
  pendingCount: number;
}

export function FeesView({
  fixedClass,
  notify,
}: {
  fixedClass?: ClassLevel;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { classes, subjects: catalogSubjects } = useCatalog();
  const { lang, t } = useLanguage();
  const [msgLang, setMsgLang] = useState<AppLanguage>(lang);
  useEffect(() => {
    setMsgLang(lang);
  }, [lang]);
  const [month, setMonth] = useState(getCurrentMonthISTClient());
  const [viewMode, setViewMode] = useState<'all' | 'completed_cycles'>('all');
  const [classFilter, setClassFilter] = useState<'all' | ClassLevel>(fixedClass ?? 'all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Paid' | 'Partial' | 'Pending'>('all');
  const [search, setSearch] = useState('');
  const [fees, setFees] = useState<StudentFeeSummary[]>([]);
  const [totals, setTotals] = useState<FeeTotals>({
    totalExpected: 0,
    totalCollected: 0,
    totalPending: 0,
    paidCount: 0,
    partialCount: 0,
    pendingCount: 0,
  });
  const [loading, setLoading] = useState(true);

  // Record payment modal
  const [payTarget, setPayTarget] = useState<StudentFeeSummary | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(getTodayISTClient());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Cash');
  const [payRemarks, setPayRemarks] = useState('');
  const [savingPay, setSavingPay] = useState(false);

  // Set custom per-student (and per-subject) fee modal
  const [billTarget, setBillTarget] = useState<StudentFeeSummary | null>(null);
  const [billAmount, setBillAmount] = useState('');
  const [billSubjectFees, setBillSubjectFees] = useState<Record<string, string>>({});
  const [billScope, setBillScope] = useState<'permanent' | 'month'>('permanent');
  const [savingBill, setSavingBill] = useState(false);

  // Default per-subject rates modal
  const [defaultsOpen, setDefaultsOpen] = useState(false);
  const [defaultSubjectFees, setDefaultSubjectFees] = useState<Record<string, string>>({});
  const [savingDefaults, setSavingDefaults] = useState(false);

  // Payment history, cycle ledger & receipt modal
  const [historyTarget, setHistoryTarget] = useState<StudentFeeSummary | null>(null);
  const [cycleTarget, setCycleTarget] = useState<StudentFeeSummary | null>(null);
  const [deletePayId, setDeletePayId] = useState<number | null>(null);
  const [deletingPay, setDeletingPay] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<FeeReceiptData | null>(null);
  const [loadingReceiptId, setLoadingReceiptId] = useState<number | null>(null);

  const effectiveClass = fixedClass ?? (classFilter === 'all' ? '' : classFilter);
  const completedCycleStudents = fees.filter((f) => f.completedCycles > 0 || (f.unpaidCycleCount ?? 0) > 0);
  const baseDisplayedFees = viewMode === 'completed_cycles' ? completedCycleStudents : fees;
  const normalizedSearch = search.trim().toLowerCase();
  const displayedFees = normalizedSearch
    ? baseDisplayedFees.filter(
        (f) =>
          f.fullName.toLowerCase().includes(normalizedSearch) ||
          f.studentCode.toLowerCase().includes(normalizedSearch) ||
          (f.fatherName ?? '').toLowerCase().includes(normalizedSearch) ||
          (f.phone ?? '').toLowerCase().includes(normalizedSearch),
      )
    : baseDisplayedFees;

  const loadFees = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ month });
      if (effectiveClass) qs.set('classLevel', effectiveClass);
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      const res = await apiJson<{ month: string; totals: FeeTotals; fees: StudentFeeSummary[] }>(
        `/api/teacher/fees?${qs.toString()}`,
      );
      setFees(res.fees);
      setTotals(res.totals);
      if (historyTarget) {
        const refreshed = res.fees.find((f) => f.studentId === historyTarget.studentId) ?? null;
        setHistoryTarget(refreshed);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load fees.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (fixedClass) setClassFilter(fixedClass);
  }, [fixedClass]);

  useEffect(() => {
    loadFees();
  }, [month, effectiveClass, statusFilter]);

  const openPayModal = (f: StudentFeeSummary) => {
    setPayTarget(f);
    const suggested =
      f.remainingBalance > 0
        ? f.remainingBalance
        : f.cycleDueBalance > 0
          ? f.cycleDueBalance
          : f.feePerCycle;
    setPayAmount(suggested > 0 ? String(suggested) : '');
    setPayDate(getTodayISTClient());
    setPayMethod('Cash');
    setPayRemarks('');
  };

  const openReceiptById = async (paymentId: number, autoDownload = false) => {
    setLoadingReceiptId(paymentId);
    try {
      const res = await apiJson<{ receipt: FeeReceiptData }>(`/api/fees/payments/${paymentId}/receipt`);
      if (autoDownload) {
        downloadFeeReceiptPDF(res.receipt);
        notify('success', `Downloaded receipt ${res.receipt.receiptNo}.pdf`);
      } else {
        setActiveReceipt(res.receipt);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not load receipt.');
    } finally {
      setLoadingReceiptId(null);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setSavingPay(true);
    try {
      const res = await apiJson<{ receipt?: FeeReceiptData }>('/api/teacher/fees/payments', {
        method: 'POST',
        body: JSON.stringify({
          studentId: payTarget.studentId,
          billingMonth: month,
          amount: Number(payAmount),
          paymentDate: payDate,
          paymentMethod: payMethod,
          remarks: payRemarks.trim() || undefined,
        }),
      });
      notify('success', `Payment received (${formatINR(Number(payAmount))}) — receipt ready.`);
      setPayTarget(null);
      if (res.receipt) {
        setActiveReceipt(res.receipt);
      }
      await loadFees();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to record payment.');
    } finally {
      setSavingPay(false);
    }
  };

  const openDefaultRatesModal = async () => {
    setDefaultsOpen(true);
    try {
      const res = await apiJson<{ subjectFees: Record<string, number> }>('/api/teacher/fees/subject-defaults');
      const map: Record<string, string> = {};
      for (const s of catalogSubjects) {
        const v = res.subjectFees?.[s];
        map[s] = typeof v === 'number' && v > 0 ? String(v) : '';
      }
      setDefaultSubjectFees(map);
    } catch {
      notify('error', 'Failed to load default subject rates.');
    }
  };

  const handleSaveDefaultRates = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDefaults(true);
    try {
      const payload: Record<string, number> = {};
      for (const s of catalogSubjects) {
        const raw = (defaultSubjectFees[s] ?? '').trim();
        if (raw !== '') {
          payload[s] = Math.max(0, Math.round(Number(raw) || 0));
        }
      }
      await apiJson('/api/teacher/fees/subject-defaults', {
        method: 'PUT',
        body: JSON.stringify({ subjectFees: payload }),
      });
      notify('success', 'Default per-subject fee rates saved. New registrations will auto-fill these rates.');
      setDefaultsOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save default subject rates.');
    } finally {
      setSavingDefaults(false);
    }
  };

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billTarget) return;
    setSavingBill(true);
    try {
      const subjectsList = billTarget.subjects ?? [];
      const sfPayload: Record<string, number> = {};
      let hasPerSubject = false;
      for (const s of subjectsList) {
        const raw = (billSubjectFees[s] ?? '').trim();
        if (raw !== '') {
          hasPerSubject = true;
          sfPayload[s] = Math.max(0, Math.round(Number(raw) || 0));
        }
      }
      const computedTotal =
        billScope === 'permanent' && hasPerSubject
          ? Object.values(sfPayload).reduce((a, b) => a + b, 0)
          : Number(billAmount);

      await apiJson('/api/teacher/fees/bill', {
        method: 'PUT',
        body: JSON.stringify({
          studentId: billTarget.studentId,
          billingMonth: month,
          totalFee: computedTotal,
          ...(billScope === 'permanent' && hasPerSubject ? { subjectFees: sfPayload } : {}),
          updatePermanentRate: billScope === 'permanent',
        }),
      });
      notify(
        'success',
        billScope === 'permanent'
          ? `Set ${billTarget.fullName}'s 12-day fee to ${formatINR(computedTotal)}.`
          : `Updated ${formatMonthName(month)} bill for ${billTarget.fullName}.`,
      );
      setBillTarget(null);
      await loadFees();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update student fee.');
    } finally {
      setSavingBill(false);
    }
  };

  const handleDeletePayment = async () => {
    if (!deletePayId) return;
    setDeletingPay(true);
    try {
      await apiJson(`/api/teacher/fees/payments/${deletePayId}`, { method: 'DELETE' });
      notify('success', 'Payment entry removed.');
      setDeletePayId(null);
      await loadFees();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to delete payment.');
    } finally {
      setDeletingPay(false);
    }
  };

  const exportExcel = async () => {
    try {
      const qs = new URLSearchParams({ type: statusFilter === 'Pending' ? 'pending-fees' : 'fees', month });
      if (effectiveClass) qs.set('classLevel', effectiveClass);
      await downloadAuthedFile(`/api/teacher/reports/export/excel?${qs.toString()}`, `dhanush-fees-${month}.xlsx`);
      notify('success', 'Fee report exported.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Export failed.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          />

          {!fixedClass && (
            <div className="inline-flex p-1 bg-slate-200/70 rounded-lg flex-wrap">
              {(['all', ...classes]).map((cls) => (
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

          <div className="inline-flex p-1 bg-slate-200/70 rounded-lg">
            {(['all', 'Paid', 'Partial', 'Pending'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === st ? 'bg-white text-[#1E3A8A] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'all' ? t('common.allStatus') : st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto w-full lg:w-auto">
          <div className="relative flex-1 min-w-[200px] sm:flex-none sm:w-56">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('common.searchStudent')}
              className="w-full h-9 pl-8 pr-8 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label={t('common.clearSearch')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={openDefaultRatesModal}
            className="h-9 px-3.5 text-xs font-medium text-[#1E3A8A] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Settings2 size={14} />
            {t('fees.subjectRates')}
          </button>
          <button
            type="button"
            onClick={exportExcel}
            className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download size={14} />
            {t('common.exportExcel')}
          </button>
        </div>
      </div>

      {/* Extra Section Toggle: All Students vs Completed 12-Day Cycles (Next Cycle Queue) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-blue-100/70 rounded-xl border border-blue-200/70">
          <button
            type="button"
            onClick={() => setViewMode('all')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              viewMode === 'all' ? 'bg-white text-[#1E3A8A] shadow-xs' : 'text-blue-800/80 hover:text-blue-900'
            }`}
          >
            {t('fees.allStudentsTab')} ({fees.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('completed_cycles')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
              viewMode === 'completed_cycles' ? 'bg-white text-[#1E3A8A] shadow-xs' : 'text-blue-800/80 hover:text-blue-900'
            }`}
          >
            <Repeat size={13} />
            {t('fees.completedCyclesTab')} ({completedCycleStudents.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <LanguageToggle
            value={msgLang}
            onChange={setMsgLang}
            compact
            label={t('common.messageLanguage')}
          />
          <p className="text-xs text-slate-600">{t('fees.cycleNote')}</p>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{t('fees.totalExpected')}</p>
          <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-1">
            {formatINR(totals.totalExpected)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">{formatMonthName(month)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{t('fees.totalCollected')}</p>
          <p className="font-mono text-xl font-semibold text-emerald-700 tabular-nums mt-1">
            {formatINR(totals.totalCollected)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">{totals.paidCount} fully paid</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{t('fees.pendingFees')}</p>
          <p className="font-mono text-xl font-semibold text-amber-700 tabular-nums mt-1">
            {formatINR(totals.totalPending)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {totals.partialCount} partial · {totals.pendingCount} unpaid
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{t('fees.collectionRate')}</p>
          <p className="font-mono text-xl font-semibold text-[#1E3A8A] tabular-nums mt-1">
            {totals.totalExpected > 0 ? `${Math.round((totals.totalCollected / totals.totalExpected) * 100)}%` : '0%'}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Auto-calculated</p>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-11 rounded bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : displayedFees.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<IndianRupee size={22} />}
              title={
                normalizedSearch
                  ? `No student found for "${search.trim()}"`
                  : viewMode === 'completed_cycles'
                    ? 'No students have completed a 12-day cycle yet'
                    : 'No fee records match this view'
              }
              description={
                normalizedSearch
                  ? 'Try clearing the student search or changing the status filter.'
                  : viewMode === 'completed_cycles'
                    ? 'Once a student completes 12 Present days, they appear here for cycle-by-cycle tracking and carry-forward billing.'
                    : 'Adjust your filters or add students to begin tracking tuition fees.'
              }
              action={
                normalizedSearch ? (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
                  >
                    Clear Search
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Student</th>
                  {!fixedClass && <th className="py-3 px-4 whitespace-nowrap">Class</th>}
                  <th className="py-3 px-4 whitespace-nowrap text-right">Fee / 12 Days</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Paid</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Balance</th>
                  <th className="py-3 px-4 whitespace-nowrap">12-Day Cycle</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 whitespace-nowrap">Last Payment</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {displayedFees.map((f) => (
                  <tr key={f.studentId} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 whitespace-nowrap">{f.fullName}</p>
                      <p className="text-xs font-mono text-slate-500 whitespace-nowrap">
                        {f.studentCode}
                        {f.joiningDate ? ` · Joined ${formatDateShort(f.joiningDate)}` : ''}
                      </p>
                      {f.subjects && f.subjects.length > 0 && (
                        <p className="text-[11px] text-slate-400 whitespace-nowrap">
                          {f.subjects.join(' · ')}
                        </p>
                      )}
                    </td>
                    {!fixedClass && (
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{f.classLevel}</td>
                    )}
                    <td className="py-3 px-4 font-mono text-right tabular-nums whitespace-nowrap">
                      {f.totalFee === 0 && f.feePerCycle === 0 ? (
                        <span className="font-sans text-xs font-semibold text-amber-700">Not Set</span>
                      ) : (
                        <>
                          <p className="text-slate-900 font-medium">{formatINR(f.totalFee)}</p>
                          {f.subjectFees && Object.keys(f.subjectFees).length > 0 && (
                            <p className="font-sans text-[10px] text-[#1D4ED8]">
                              {formatSubjectFeesBreakdown(f.subjectFees, f.subjects, { separator: ' + ' })}
                            </p>
                          )}
                          {f.totalFee !== f.feePerCycle && (
                            <p className="text-[10px] text-slate-400">Base: {formatINR(f.feePerCycle)}/12d</p>
                          )}
                        </>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-right text-emerald-700 font-medium tabular-nums whitespace-nowrap">
                      {formatINR(f.amountPaid)}
                    </td>
                    <td className="py-3 px-4 font-mono text-right font-semibold tabular-nums whitespace-nowrap">
                      <span className={f.remainingBalance > 0 ? 'text-amber-700' : 'text-slate-400'}>
                        {formatINR(f.remainingBalance)}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-mono text-xs text-slate-800 tabular-nums">
                        {f.currentCycleDays}/12 days · C#{f.completedCycles}
                      </p>
                      <p className={`text-[11px] font-mono tabular-nums ${f.cycleDueBalance > 0 ? 'text-amber-700 font-medium' : 'text-slate-400'}`}>
                        {f.cycleDueBalance > 0 ? `Cycle due: ${formatINR(f.cycleDueBalance)}` : `${f.daysToNextFee}d to next`}
                      </p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {f.totalFee === 0 && f.feePerCycle === 0 ? (
                        <span className="text-xs font-semibold text-amber-700">Fee Not Set</span>
                      ) : (
                        <span
                          className={`text-xs font-semibold ${
                            f.status === 'Paid'
                              ? 'text-emerald-700'
                              : f.status === 'Partial'
                                ? 'text-[#1D4ED8]'
                                : 'text-amber-700'
                          }`}
                        >
                          {f.status}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {f.lastPaymentDate ? formatDateShort(f.lastPaymentDate) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openPayModal(f)}
                          className={`px-2.5 py-1.5 text-xs font-medium text-white rounded-md inline-flex items-center gap-1 ${
                            f.remainingBalance > 0 || f.cycleDueBalance > 0
                              ? 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
                              : 'bg-slate-600 hover:bg-slate-700'
                          }`}
                        >
                          {f.remainingBalance > 0 || f.cycleDueBalance > 0 ? (
                            <>
                              <CheckCircle2 size={13} />
                              Mark Paid
                            </>
                          ) : (
                            <>
                              <Plus size={13} />
                              Add Pay
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCycleTarget(f)}
                          title="View Every 12-Day Cycle Ledger"
                          className={`px-2 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1 border transition-colors ${
                            (f.unpaidCycleCount ?? 0) > 0
                              ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                              : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                          }`}
                        >
                          <Repeat size={12} />
                          Cycles
                        </button>
                        {(f.cycleDueBalance > 0 || f.completedCycles > 0) && (
                          <>
                            <a
                              href={buildWhatsAppUrl(
                                f.phone,
                                buildCycleReminderMessage({
                                  studentName: f.fullName,
                                  classLevel: f.classLevel,
                                  completedCycles: f.completedCycles,
                                  currentCycleDays: f.currentCycleDays,
                                  cycleDueBalance: f.cycleDueBalance,
                                  unpaidCycleCount: f.unpaidCycleCount,
                                  feePerCycle: f.feePerCycle,
                                  subjects: f.subjects,
                                  subjectFees: f.subjectFees,
                                  language: msgLang,
                                }),
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Send 12-Day Cycle Reminder on WhatsApp"
                              className="p-1.5 rounded-md text-emerald-700 hover:bg-emerald-50"
                            >
                              <MessageCircle size={15} />
                            </a>
                            <a
                              href={buildSmsUrl(
                                f.phone,
                                buildCycleReminderMessage({
                                  studentName: f.fullName,
                                  classLevel: f.classLevel,
                                  completedCycles: f.completedCycles,
                                  currentCycleDays: f.currentCycleDays,
                                  cycleDueBalance: f.cycleDueBalance,
                                  unpaidCycleCount: f.unpaidCycleCount,
                                  feePerCycle: f.feePerCycle,
                                  subjects: f.subjects,
                                  subjectFees: f.subjectFees,
                                  language: msgLang,
                                }),
                              )}
                              title="Send 12-Day Cycle Reminder via SMS"
                              className="p-1.5 rounded-md text-indigo-700 hover:bg-indigo-50"
                            >
                              <MessageSquare size={15} />
                            </a>
                          </>
                        )}
                        {f.payments[0] && (
                          <>
                            <button
                              type="button"
                              title="View Latest Receipt"
                              aria-label="View Latest Receipt"
                              disabled={loadingReceiptId === f.payments[0].id}
                              onClick={() => openReceiptById(f.payments[0].id, false)}
                              className="p-1.5 rounded-md text-[#1D4ED8] hover:bg-blue-50 disabled:opacity-50"
                            >
                              <Receipt size={15} />
                            </button>
                            <button
                              type="button"
                              title="Download Latest Receipt PDF"
                              aria-label="Download Latest Receipt PDF"
                              disabled={loadingReceiptId === f.payments[0].id}
                              onClick={() => openReceiptById(f.payments[0].id, true)}
                              className="p-1.5 rounded-md text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                            >
                              <Download size={15} />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          title="Set Student's Custom Fee"
                          aria-label="Set Fee"
                          onClick={() => {
                            setBillTarget(f);
                            const sfMap: Record<string, string> = {};
                            for (const s of f.subjects ?? []) {
                              if (f.subjectFees && Object.prototype.hasOwnProperty.call(f.subjectFees, s)) {
                                sfMap[s] = String(f.subjectFees[s] ?? 0);
                              } else {
                                sfMap[s] = '';
                              }
                            }
                            setBillSubjectFees(sfMap);
                            setBillAmount(f.totalFee > 0 ? String(f.totalFee) : f.feePerCycle > 0 ? String(f.feePerCycle) : '');
                            setBillScope('permanent');
                          }}
                          className={`px-2 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1 border transition-colors ${
                            f.feePerCycle === 0
                              ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                              : 'border-slate-200 bg-white text-slate-700 hover:text-[#1D4ED8] hover:border-blue-200 hover:bg-blue-50'
                          }`}
                        >
                          <Settings2 size={13} />
                          Set Fee
                        </button>
                        <button
                          type="button"
                          title="Payment History"
                          aria-label="Payment History"
                          onClick={() => setHistoryTarget(f)}
                          className="p-1.5 rounded-md text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50"
                        >
                          <History size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title="Record Fee Payment"
        subtitle={
          payTarget
            ? `${payTarget.fullName} (${payTarget.studentCode}) · ${formatMonthName(month)}`
            : ''
        }
        maxWidth="max-w-md"
      >
        {payTarget && (
          <form onSubmit={handleRecordPayment} className="space-y-4">
            <div className="grid grid-cols-3 gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <div>
                <p className="text-slate-500">Total Fee</p>
                <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">{formatINR(payTarget.totalFee)}</p>
              </div>
              <div>
                <p className="text-slate-500">Paid</p>
                <p className="font-mono font-semibold text-emerald-700 tabular-nums mt-0.5">{formatINR(payTarget.amountPaid)}</p>
              </div>
              <div>
                <p className="text-slate-500">Balance</p>
                <p className="font-mono font-semibold text-amber-700 tabular-nums mt-0.5">{formatINR(payTarget.remainingBalance)}</p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Amount Paid (₹) *</label>
              <input
                type="number"
                min="1"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                placeholder="Partial or full amount"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Payment Date *</label>
                <DatePickerInput
                  required
                  value={payDate}
                  onChange={setPayDate}
                  ariaLabel="Payment Date (DD/MM/YY)"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Method *</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Remarks (optional)</label>
              <input
                type="text"
                value={payRemarks}
                onChange={(e) => setPayRemarks(e.target.value)}
                placeholder="e.g. Received via GPay / installment 1"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              />
            </div>

            <div className="pt-2 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPay}
                className="px-5 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <CheckCircle2 size={15} />
                {savingPay ? 'Generating Receipt...' : 'Payment Done & Generate Receipt'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Set Custom Fee Structure Modal */}
      <Modal
        open={Boolean(billTarget)}
        onClose={() => setBillTarget(null)}
        title="Set Student Fee Structure"
        subtitle={
          billTarget
            ? `${billTarget.fullName} (${billTarget.classLevel})`
            : ''
        }
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveBill} className="space-y-4">
          {billTarget && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
              <p>
                Enrolled Subjects:{' '}
                <strong className="text-slate-900">
                  {billTarget.subjects && billTarget.subjects.length > 0
                    ? billTarget.subjects.join(' · ')
                    : '—'}
                </strong>
              </p>
              <p>
                Current 12-Day Fee Rate:{' '}
                <strong className="font-mono text-slate-900">
                  {billTarget.feePerCycle > 0 ? formatINR(billTarget.feePerCycle) : 'Not set yet'}
                </strong>
              </p>
            </div>
          )}

          {billScope === 'permanent' && billTarget?.subjects && billTarget.subjects.length > 0 ? (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-200 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#1E3A8A]">Fee per Subject (12 Present Days)</span>
                  <span className="font-mono font-bold text-[#1E3A8A]">
                    Total:{' '}
                    {formatINR(
                      billTarget.subjects.some((s) => (billSubjectFees[s] ?? '').trim() !== '')
                        ? billTarget.subjects.reduce((sum, s) => sum + (Number(billSubjectFees[s]) || 0), 0)
                        : Number(billAmount || 0),
                    )}
                  </span>
                </div>
                {billTarget.subjects.map((sub) => (
                  <div key={sub} className="flex items-center gap-2 bg-white border border-blue-200 rounded-lg px-3 py-2">
                    <span className="text-xs font-semibold text-slate-800 flex-1">{sub}</span>
                    <span className="text-xs text-slate-400">₹</span>
                    <input
                      type="number"
                      min="0"
                      max="100000"
                      placeholder="e.g. 500"
                      value={billSubjectFees[sub] ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBillSubjectFees((prev) => {
                          const next = { ...prev, [sub]: val };
                          const sum = (billTarget.subjects ?? []).reduce(
                            (acc, s) => acc + (Number(next[s]) || 0),
                            0,
                          );
                          setBillAmount(String(sum));
                          return next;
                        });
                      }}
                      className="w-28 h-8 px-2 rounded border border-slate-300 text-xs font-mono text-right focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                    />
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">
                Leave all subject fields empty to set a single combined fee below instead.
              </p>
              {!billTarget.subjects.some((s) => (billSubjectFees[s] ?? '').trim() !== '') && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Combined Total Fee (₹) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100000"
                    required
                    placeholder="e.g. 1000"
                    value={billAmount}
                    onChange={(e) => setBillAmount(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                  />
                </div>
              )}
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {billScope === 'month' ? `${formatMonthName(month)} Override Bill (₹) *` : 'Custom Fee Amount (₹) *'}
              </label>
              <input
                type="number"
                min="0"
                max="100000"
                required
                placeholder="e.g. 500, 800, 1200"
                value={billAmount}
                onChange={(e) => setBillAmount(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              />
            </div>
          )}

          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-700">Apply to</p>
            <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
              <input
                type="radio"
                name="billScope"
                checked={billScope === 'permanent'}
                onChange={() => setBillScope('permanent')}
                className="mt-0.5 accent-[#1D4ED8]"
              />
              <span className="text-xs text-slate-700">
                <strong className="text-slate-900 block">Permanent 12-day fee for this student</strong>
                Updates their ongoing fee structure, all future cycles, and {formatMonthName(month)} bill.
              </span>
            </label>
            <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
              <input
                type="radio"
                name="billScope"
                checked={billScope === 'month'}
                onChange={() => setBillScope('month')}
                className="mt-0.5 accent-[#1D4ED8]"
              />
              <span className="text-xs text-slate-700">
                <strong className="text-slate-900 block">Only {formatMonthName(month)} bill</strong>
                One-time override (discount or extra) without changing their regular 12-day rate.
              </span>
            </label>
          </div>

          <div className="flex justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={() => setBillTarget(null)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingBill}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg disabled:opacity-60"
            >
              {savingBill ? 'Saving...' : billScope === 'permanent' ? 'Save Student Fee' : 'Update Month Bill'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Payment History Modal */}
      <Modal
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title="Payment History"
        subtitle={
          historyTarget ? `${historyTarget.fullName} (${historyTarget.studentCode}) · ${formatMonthName(month)}` : ''
        }
        maxWidth="max-w-lg"
      >
        {historyTarget && (
          historyTarget.payments.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No payments recorded for {formatMonthName(month)} yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {historyTarget.payments.map((p) => (
                <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 font-mono tabular-nums">
                      {formatINR(p.amount)}{' '}
                      <span className="font-sans text-xs font-normal text-slate-500">via {p.paymentMethod}</span>
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      <span className="font-mono">{p.receiptNo}</span> · {formatDateShort(p.paymentDate)}
                      {p.remarks ? ` · ${p.remarks}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={loadingReceiptId === p.id}
                      onClick={() => openReceiptById(p.id, false)}
                      className="px-2.5 py-1 text-xs font-medium text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md inline-flex items-center gap-1 disabled:opacity-50"
                    >
                      <Receipt size={13} />
                      View
                    </button>
                    <button
                      type="button"
                      disabled={loadingReceiptId === p.id}
                      onClick={() => openReceiptById(p.id, true)}
                      className="px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md inline-flex items-center gap-1 disabled:opacity-50"
                    >
                      <Download size={13} />
                      PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletePayId(p.id)}
                      title="Delete receipt"
                      aria-label="Delete payment"
                      className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </Modal>

      {/* Detailed 12-Day Cycle Ledger Modal */}
      <Modal
        open={Boolean(cycleTarget)}
        onClose={() => setCycleTarget(null)}
        title="12-Day Cycle Ledger (Carry-Forward Breakdown)"
        subtitle={
          cycleTarget
            ? `${cycleTarget.fullName} (${cycleTarget.studentCode}) · ${cycleTarget.classLevel} · Rate: ${cycleTarget.feePerCycle > 0 ? formatINR(cycleTarget.feePerCycle) : 'Not Set'}`
            : ''
        }
        maxWidth="max-w-4xl"
      >
        {cycleTarget && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Total Present Days</p>
                <p className="font-mono text-lg font-bold text-slate-900">{cycleTarget.totalPresentDays}</p>
              </div>
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
                <p className="text-blue-700">Completed Cycles</p>
                <p className="font-mono text-lg font-bold text-blue-900">{cycleTarget.completedCycles}</p>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <p className="text-emerald-700">Total Paid (All Time)</p>
                <p className="font-mono text-lg font-bold text-emerald-900">{formatINR(cycleTarget.totalPaidAllTime)}</p>
              </div>
              <div className={`p-3 rounded-xl border ${cycleTarget.cycleDueBalance > 0 ? 'bg-red-50 border-red-200' : 'bg-emerald-50 border-emerald-200'}`}>
                <p className={cycleTarget.cycleDueBalance > 0 ? 'text-red-700' : 'text-emerald-700'}>Carry-Forward Due</p>
                <p className={`font-mono text-lg font-bold ${cycleTarget.cycleDueBalance > 0 ? 'text-red-800' : 'text-emerald-800'}`}>
                  {formatINR(cycleTarget.cycleDueBalance)}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-3">Cycle</th>
                    <th className="py-2.5 px-3">Dates</th>
                    <th className="py-2.5 px-3 text-center">Present</th>
                    <th className="py-2.5 px-3 text-right">Cycle Fee</th>
                    <th className="py-2.5 px-3 text-right">Prev. Due</th>
                    <th className="py-2.5 px-3 text-right">Total Due</th>
                    <th className="py-2.5 px-3 text-right">Paid</th>
                    <th className="py-2.5 px-3 text-right">Carried Fwd</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(cycleTarget.cycles ?? []).map((c) => (
                    <tr key={c.cycleNumber} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap">Cycle #{c.cycleNumber}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-500 whitespace-nowrap">
                        {c.startDate ? formatDateShort(c.startDate) : '—'} → {c.endDate ? formatDateShort(c.endDate) : 'Ongoing'}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-semibold">{c.presentDays}/12</td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatINR(c.cycleFee)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-amber-700">{c.previousCarryForward > 0 ? formatINR(c.previousCarryForward) : '—'}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900">{formatINR(c.totalPayable)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-700">{formatINR(c.allocatedPaid)}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-red-700">{c.carriedForwardToNext > 0 ? formatINR(c.carriedForwardToNext) : '—'}</td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            c.status === 'Paid'
                              ? 'bg-emerald-100 text-emerald-800'
                              : c.status === 'Partial'
                                ? 'bg-blue-100 text-blue-800'
                                : c.status === 'Unpaid'
                                  ? 'bg-red-100 text-red-800'
                                  : c.status === 'Fee Not Set'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {(!cycleTarget.cycles || cycleTarget.cycles.length === 0) && (
                    <tr>
                      <td colSpan={9} className="py-6 text-center text-slate-400">
                        No attendance cycles recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {(cycleTarget.allPayments ?? []).length > 0 && (
              <div>
                <h4 className="text-xs font-bold text-slate-800 mb-2">All-Time Payments &amp; Receipts</h4>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {(cycleTarget.allPayments ?? []).map((p) => (
                    <div key={p.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-mono font-bold text-emerald-700">{formatINR(p.amount)}</span>
                        <span className="text-slate-500"> · {p.paymentMethod} · {formatDateShort(p.paymentDate)} · {p.receiptNo}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openReceiptById(p.id, true)}
                        className="px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold inline-flex items-center gap-1"
                      >
                        <Download size={12} /> PDF
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3 pt-1">
              <LanguageToggle
                value={msgLang}
                onChange={setMsgLang}
                label={t('common.messageLanguage')}
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={buildWhatsAppUrl(
                      cycleTarget.phone,
                      buildCycleReminderMessage({
                        studentName: cycleTarget.fullName,
                        classLevel: cycleTarget.classLevel,
                        completedCycles: cycleTarget.completedCycles,
                        currentCycleDays: cycleTarget.currentCycleDays,
                        cycleDueBalance: cycleTarget.cycleDueBalance,
                        unpaidCycleCount: cycleTarget.unpaidCycleCount,
                        feePerCycle: cycleTarget.feePerCycle,
                        subjects: cycleTarget.subjects,
                        subjectFees: cycleTarget.subjectFees,
                        language: msgLang,
                      }),
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <MessageCircle size={14} /> {t('fees.whatsAppReminder')}
                  </a>
                  <a
                    href={buildSmsUrl(
                      cycleTarget.phone,
                      buildCycleReminderMessage({
                        studentName: cycleTarget.fullName,
                        classLevel: cycleTarget.classLevel,
                        completedCycles: cycleTarget.completedCycles,
                        currentCycleDays: cycleTarget.currentCycleDays,
                        cycleDueBalance: cycleTarget.cycleDueBalance,
                        unpaidCycleCount: cycleTarget.unpaidCycleCount,
                        feePerCycle: cycleTarget.feePerCycle,
                        subjects: cycleTarget.subjects,
                        subjectFees: cycleTarget.subjectFees,
                        language: msgLang,
                      }),
                    )}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <MessageSquare size={14} /> {t('fees.smsReminder')}
                  </a>
                </div>
                <button
                  type="button"
                  onClick={() => setCycleTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
                >
                  {t('common.close')}
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <FeeReceiptModal receipt={activeReceipt} onClose={() => setActiveReceipt(null)} />

      <Modal
        open={defaultsOpen}
        onClose={() => setDefaultsOpen(false)}
        title="Default Per-Subject Fee Rates"
        subtitle="Set the standard 12-Present-day fee for each subject. New registrations auto-fill these rates, and you can still customize per student."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveDefaultRates} className="space-y-4">
          <div className="space-y-2.5">
            {catalogSubjects.map((sub) => (
              <div key={sub} className="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
                <span className="text-sm font-medium text-slate-800 flex-1">{sub}</span>
                <span className="text-xs text-slate-400">₹</span>
                <input
                  type="number"
                  min="0"
                  max="100000"
                  placeholder="e.g. 500"
                  value={defaultSubjectFees[sub] ?? ''}
                  onChange={(e) => setDefaultSubjectFees((prev) => ({ ...prev, [sub]: e.target.value }))}
                  className="w-28 h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-sm font-mono text-right focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                />
                <span className="text-[11px] text-slate-500 whitespace-nowrap">/ 12d</span>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setDefaultsOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingDefaults}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg disabled:opacity-60"
            >
              {savingDefaults ? 'Saving...' : 'Save Default Rates'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletePayId)}
        title="Delete Payment Entry?"
        message="This will remove the receipt and automatically recalculate the student's remaining balance."
        confirmLabel="Delete Receipt"
        danger
        loading={deletingPay}
        onConfirm={handleDeletePayment}
        onCancel={() => setDeletePayId(null)}
      />
    </div>
  );
}
