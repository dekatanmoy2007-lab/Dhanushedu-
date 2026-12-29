import { useEffect, useState } from 'react';
import { Download, IndianRupee, Receipt, Repeat } from 'lucide-react';
import { apiJson } from '../../lib/api.ts';
import { downloadFeeReceiptPDF } from '../../lib/pdf.ts';
import {
  formatDateShort,
  formatINR,
  formatMonthName,
  formatSubjectFeesBreakdown,
  getCurrentMonthISTClient,
} from '../../lib/format.ts';
import type { FeePaymentRecord, FeeReceiptData, StudentFeeSummary } from '../../shared/types.ts';
import { EmptyState } from '../ui/Modal.tsx';
import { FeeReceiptModal } from '../fees/FeeReceiptModal.tsx';

interface StudentFeesResp {
  month: string;
  feeStatus: StudentFeeSummary;
  paymentHistory: FeePaymentRecord[];
}

export function StudentFeesView({
  notify,
}: {
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [month, setMonth] = useState(getCurrentMonthISTClient());
  const [data, setData] = useState<StudentFeesResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeReceipt, setActiveReceipt] = useState<FeeReceiptData | null>(null);
  const [loadingReceiptId, setLoadingReceiptId] = useState<number | null>(null);

  useEffect(() => {
    setLoading(true);
    apiJson<StudentFeesResp>(`/api/student/fees?month=${month}`)
      .then((res) => setData(res))
      .catch((err) => notify('error', err instanceof Error ? err.message : 'Failed to load fee status.'))
      .finally(() => setLoading(false));
  }, [month]);

  const openReceipt = async (paymentId: number, autoDownload = false) => {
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500">
            Your 12 Present Days cycle counts from your admission date. Download your official fee receipt anytime after payment.
          </p>
          {data?.feeStatus?.joiningDate && (
            <p className="text-xs text-slate-500 mt-1">
              Admission Date:{' '}
              <strong className="font-mono text-slate-800">{formatDateShort(data.feeStatus.joiningDate)}</strong>
              {data.feeStatus.subjects && data.feeStatus.subjects.length > 0 && (
                <>
                  {' '}· Subjects: <strong className="text-slate-800">{data.feeStatus.subjects.join(' · ')}</strong>
                </>
              )}
            </p>
          )}
        </div>
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-800"
        />
      </div>

      {loading && !data ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : data?.feeStatus ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Fee per 12 Present Days</p>
            <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-1">
              {data.feeStatus.feePerCycle > 0 ? (
                formatINR(data.feeStatus.feePerCycle)
              ) : (
                <span className="font-sans text-sm font-semibold text-amber-700">Pending Teacher Setup</span>
              )}
            </p>
            {data.feeStatus.subjectFees && Object.keys(data.feeStatus.subjectFees).length > 0 && (
              <p className="text-[11px] font-medium text-[#1D4ED8] mt-1">
                {formatSubjectFeesBreakdown(data.feeStatus.subjectFees, data.feeStatus.subjects, { separator: ' · ' })}
              </p>
            )}
            <p className="text-[11px] text-slate-500 mt-0.5">
              {data.feeStatus.totalFee > 0
                ? `${formatMonthName(month)} bill: ${formatINR(data.feeStatus.totalFee)}`
                : 'Teacher will assign your custom fee'}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">12-Day Cycle Progress</p>
            <p className="font-mono text-xl font-semibold text-[#1E3A8A] tabular-nums mt-1">
              {data.feeStatus.currentCycleDays}/12 days
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {data.feeStatus.completedCycles} completed · {data.feeStatus.daysToNextFee}d to next
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Total Paid (All Time)</p>
            <p className="font-mono text-xl font-semibold text-emerald-700 tabular-nums mt-1">
              {formatINR(data.feeStatus.totalPaidAllTime)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              This month: {formatINR(data.feeStatus.amountPaid)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Cycle Due Balance</p>
            <p
              className={`font-mono text-xl font-semibold tabular-nums mt-1 ${
                data.feeStatus.cycleDueBalance > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {formatINR(data.feeStatus.cycleDueBalance)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {data.feeStatus.cycleDueBalance > 0
                ? 'Please clear completed cycle'
                : `Month status: ${data.feeStatus.status}`}
            </p>
          </div>
        </div>
      ) : null}

      {/* Detailed 12-Day Cycle Breakdown */}
      {data?.feeStatus?.cycles && data.feeStatus.cycles.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
            <Repeat size={16} className="text-[#1D4ED8]" />
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">12-Day Cycle Breakdown</h3>
              <p className="text-xs text-slate-500">Every completed 12-Present-day cycle and your active next cycle. Unpaid amounts carry forward automatically.</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 font-semibold text-slate-600">
                  <th className="py-3 px-4">Cycle</th>
                  <th className="py-3 px-4">Dates</th>
                  <th className="py-3 px-4 text-center">Present Days</th>
                  <th className="py-3 px-4 text-right">Cycle Fee</th>
                  <th className="py-3 px-4 text-right">Prev. Due</th>
                  <th className="py-3 px-4 text-right">Total Payable</th>
                  <th className="py-3 px-4 text-right">Paid</th>
                  <th className="py-3 px-4 text-right">Remaining</th>
                  <th className="py-3 px-4 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.feeStatus.cycles.map((c) => (
                  <tr key={c.cycleNumber} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">Cycle #{c.cycleNumber}</td>
                    <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {c.startDate ? formatDateShort(c.startDate) : '—'} → {c.endDate ? formatDateShort(c.endDate) : 'Ongoing'}
                    </td>
                    <td className="py-3 px-4 text-center font-mono font-semibold">{c.presentDays}/12</td>
                    <td className="py-3 px-4 text-right font-mono">{formatINR(c.cycleFee)}</td>
                    <td className="py-3 px-4 text-right font-mono text-amber-700">{c.previousCarryForward > 0 ? formatINR(c.previousCarryForward) : '—'}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">{formatINR(c.totalPayable)}</td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-700">{formatINR(c.allocatedPaid)}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-red-700">{c.carriedForwardToNext > 0 ? formatINR(c.carriedForwardToNext) : '—'}</td>
                    <td className="py-3 px-4 text-center whitespace-nowrap">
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
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="font-display text-base font-semibold text-slate-900">Complete Payment History &amp; Receipts</h3>
        </div>

        {!data || data.paymentHistory.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<IndianRupee size={22} />}
              title="No fee receipts yet"
              description="Once your teacher records a fee payment, your official receipt will appear here for download."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Receipt No</th>
                  <th className="py-3 px-4 whitespace-nowrap">Billing Month</th>
                  <th className="py-3 px-4 whitespace-nowrap">Payment Date</th>
                  <th className="py-3 px-4 whitespace-nowrap">Method</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Amount Paid</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {data.paymentHistory.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs font-medium text-[#1E3A8A] whitespace-nowrap">
                      {p.receiptNo}
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                      {formatMonthName(p.billingMonth)}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatDateShort(p.paymentDate)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">{p.paymentMethod}</td>
                    <td className="py-3 px-4 font-mono text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                      {formatINR(p.amount)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={loadingReceiptId === p.id}
                          onClick={() => openReceipt(p.id, false)}
                          className="px-2.5 py-1.5 text-xs font-medium text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Receipt size={13} />
                          View
                        </button>
                        <button
                          type="button"
                          disabled={loadingReceiptId === p.id}
                          onClick={() => openReceipt(p.id, true)}
                          className="px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Download size={13} />
                          PDF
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

      <FeeReceiptModal receipt={activeReceipt} onClose={() => setActiveReceipt(null)} />
    </div>
  );
}
