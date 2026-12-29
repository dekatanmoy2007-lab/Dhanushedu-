import { CheckCircle2, Download, Printer, X } from 'lucide-react';
import { CENTER_INFO, type FeeReceiptData } from '../../shared/types.ts';
import { formatDateShort, formatINR, formatMonthName } from '../../lib/format.ts';
import { downloadFeeReceiptPDF } from '../../lib/pdf.ts';

export function FeeReceiptModal({
  receipt,
  onClose,
}: {
  receipt: FeeReceiptData | null;
  onClose: () => void;
}) {
  if (!receipt) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden print:shadow-none print:border-slate-300 print:max-w-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Controls (hidden when printing) */}
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3 print:hidden">
          <p className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1.5">
            <CheckCircle2 size={15} />
            Payment Receipt Ready
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5"
            >
              <Printer size={13} />
              Print
            </button>
            <button
              type="button"
              onClick={() => downloadFeeReceiptPDF(receipt)}
              className="px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg inline-flex items-center gap-1.5"
            >
              <Download size={13} />
              Download PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Printable Receipt Body */}
        <div className="p-6 space-y-5">
          {/* Center Banner */}
          <div className="bg-[#1E3A8A] text-white rounded-lg p-5 text-center space-y-1">
            <h2 className="font-display font-bold text-lg tracking-wide">
              {CENTER_INFO.name}
            </h2>
            <p className="text-xs text-blue-100">
              {CENTER_INFO.location} · Contact: {CENTER_INFO.phones.join(', ')}
            </p>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-blue-200 pt-1">
              Official Fee Payment Receipt
            </p>
          </div>

          {/* Meta Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs pb-3 border-b border-slate-200">
            <div>
              <p className="text-slate-500">Receipt Number</p>
              <p className="font-mono font-semibold text-sm text-[#1E3A8A] mt-0.5">
                {receipt.receiptNo}
              </p>
            </div>
            <div className="text-right">
              <p className="text-slate-500">Payment Date</p>
              <p className="font-mono font-semibold text-sm text-slate-900 mt-0.5 tabular-nums">
                {formatDateShort(receipt.paymentDate)}
              </p>
            </div>
          </div>

          {/* Student Admission Details */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-xs">
            <p className="font-display font-semibold text-xs text-[#1E3A8A] uppercase tracking-wide">
              Student Admission Details
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
              <div>
                <span className="text-slate-500">Student Name: </span>
                <strong className="text-slate-900">{receipt.student.fullName}</strong>
              </div>
              <div>
                <span className="text-slate-500">Student ID: </span>
                <strong className="font-mono text-[#1E3A8A]">{receipt.student.studentCode}</strong>
              </div>
              <div>
                <span className="text-slate-500">Father's Name: </span>
                <strong className="text-slate-900">{receipt.student.fatherName}</strong>
              </div>
              <div>
                <span className="text-slate-500">Class: </span>
                <strong className="text-slate-900">{receipt.student.classLevel}</strong>
              </div>
              <div>
                <span className="text-slate-500">Admission Date: </span>
                <strong className="font-mono text-slate-900 tabular-nums">
                  {formatDateShort(receipt.student.joiningDate)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Phone: </span>
                <strong className="font-mono text-slate-900 tabular-nums">{receipt.student.phone}</strong>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500">Admitted Subjects: </span>
                <strong className="text-slate-900">{receipt.student.subjects.join(' · ')}</strong>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500">12-Day Cycle Progress: </span>
                <strong className="font-mono text-slate-900 tabular-nums">
                  {receipt.billing.totalPresentDaysSinceAdmission} Present day(s) since admission · Cycle #{receipt.billing.completedCycles} completed ({receipt.billing.currentCycleDays}/12 in current)
                </strong>
              </div>
            </div>
          </div>

          {/* Payment Summary */}
          <div className="rounded-lg border border-slate-200 overflow-hidden">
            <table className="w-full text-sm border-collapse">
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="px-4 py-2.5 text-xs text-slate-600">Billing Month</td>
                  <td className="px-4 py-2.5 text-xs font-medium text-right text-slate-900">
                    {formatMonthName(receipt.billingMonth)}
                  </td>
                </tr>
                {receipt.student.subjectFees &&
                  receipt.student.subjects
                    .filter((sub) => Object.prototype.hasOwnProperty.call(receipt.student.subjectFees!, sub))
                    .map((sub) => (
                      <tr key={sub} className="bg-blue-50/40">
                        <td className="px-4 py-2 text-xs text-slate-700">{sub} Fee (per 12 Present Days)</td>
                        <td className="px-4 py-2 font-mono text-xs font-medium text-right text-[#1E3A8A] tabular-nums">
                          {formatINR(receipt.student.subjectFees![sub] ?? 0)}
                        </td>
                      </tr>
                    ))}
                <tr>
                  <td className="px-4 py-2.5 text-xs text-slate-600">
                    {receipt.student.subjectFees && Object.keys(receipt.student.subjectFees).length > 0
                      ? `Total Fee (${Object.keys(receipt.student.subjectFees).length} Subject${Object.keys(receipt.student.subjectFees).length === 1 ? '' : 's'} / 12 Days)`
                      : 'Fee Rate (per 12 Present Days)'}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs font-medium text-right text-slate-900 tabular-nums">
                    {formatINR(receipt.student.feePerCycle)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-xs text-slate-600">Total Fee ({formatMonthName(receipt.billingMonth)})</td>
                  <td className="px-4 py-2.5 font-mono text-xs font-medium text-right text-slate-900 tabular-nums">
                    {formatINR(receipt.billing.totalFee)}
                  </td>
                </tr>
                <tr className="bg-emerald-50/70">
                  <td className="px-4 py-3 text-sm font-semibold text-emerald-900">
                    Amount Paid ({receipt.paymentMethod})
                  </td>
                  <td className="px-4 py-3 font-mono text-lg font-bold text-emerald-700 text-right tabular-nums">
                    {formatINR(receipt.amountPaid)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-xs text-slate-600">Remaining Balance</td>
                  <td className="px-4 py-2.5 font-mono text-xs font-semibold text-right tabular-nums">
                    <span className={receipt.billing.remainingBalance > 0 ? 'text-amber-700' : 'text-emerald-700'}>
                      {formatINR(receipt.billing.remainingBalance)}
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-xs text-slate-600">Status</td>
                  <td className="px-4 py-2.5 text-xs font-bold text-right uppercase">
                    <span className={receipt.billing.status === 'Paid' ? 'text-emerald-700' : 'text-[#1D4ED8]'}>
                      {receipt.billing.status}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {receipt.remarks && (
            <p className="text-xs text-slate-600">
              <strong className="text-slate-800">Remarks:</strong> {receipt.remarks}
            </p>
          )}

          {/* Footer Signature */}
          <div className="pt-6 flex items-end justify-between gap-4 border-t border-slate-100 text-[11px] text-slate-500">
            <p>Thank you for your payment.<br />Digital tuition receipt generated automatically.</p>
            <div className="text-center">
              <div className="w-36 border-t border-slate-400 pt-1 font-semibold text-[#1E3A8A]">
                Teacher / Authorized Signatory
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
