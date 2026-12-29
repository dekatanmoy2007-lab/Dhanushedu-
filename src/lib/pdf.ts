import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CENTER_INFO, type FeeReceiptData } from '../shared/types.ts';
import { formatDateShort, formatMonthName } from './format.ts';

export function exportReportAsPdf(params: {
  title: string;
  subtitle: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  summaryLine?: string;
  fileName: string;
}) {
  const doc = new jsPDF({ orientation: params.headers.length > 7 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Blue header band
  doc.setFillColor(30, 58, 138); // #1E3A8A
  doc.rect(0, 0, pageWidth, 68, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(CENTER_INFO.name, pageWidth / 2, 28, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(219, 234, 254);
  doc.text(`${CENTER_INFO.location}  |  Ph: ${CENTER_INFO.phones.join(', ')}`, pageWidth / 2, 46, { align: 'center' });

  // Report Title
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(params.title, 36, 94);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(params.subtitle, 36, 110);
  doc.text(`Generated: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`, pageWidth - 36, 110, { align: 'right' });

  autoTable(doc, {
    startY: 124,
    head: [params.headers],
    body: params.rows.map((r) => r.map((c) => String(c))),
    margin: { left: 36, right: 36 },
    headStyles: {
      fillColor: [37, 99, 235],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    bodyStyles: {
      fontSize: 8.5,
      textColor: [30, 41, 59],
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    styles: {
      cellPadding: 6,
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
    },
  });

  if (params.summaryLine) {
    const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 180;
    doc.setFillColor(239, 246, 255);
    doc.rect(36, finalY + 12, pageWidth - 72, 28, 'F');
    doc.setTextColor(30, 58, 138);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(params.summaryLine, 46, finalY + 30);
  }

  doc.save(params.fileName.endsWith('.pdf') ? params.fileName : `${params.fileName}.pdf`);
}

function pdfINR(amount: number): string {
  return `Rs. ${Number(amount || 0).toLocaleString('en-IN')}`;
}

export function downloadFeeReceiptPDF(receipt: FeeReceiptData) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;

  // Outer border frame
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(1);
  doc.rect(margin - 12, 28, pageWidth - (margin - 12) * 2, 540);

  // Header band
  doc.setFillColor(30, 58, 138);
  doc.rect(margin - 12, 28, pageWidth - (margin - 12) * 2, 76, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(CENTER_INFO.name, pageWidth / 2, 58, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(219, 234, 254);
  doc.text(`${CENTER_INFO.location}  |  Contact: ${CENTER_INFO.phones.join(', ')}`, pageWidth / 2, 76, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text('OFFICIAL FEE PAYMENT RECEIPT', pageWidth / 2, 94, { align: 'center' });

  // Receipt Meta row
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`Receipt No: ${receipt.receiptNo}`, margin, 128);
  doc.setFont('helvetica', 'normal');
  doc.text(`Payment Date: ${formatDateShort(receipt.paymentDate)}`, pageWidth - margin, 128, { align: 'right' });

  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Billing Month: ${formatMonthName(receipt.billingMonth)}`, margin, 144);
  doc.text(`Payment Method: ${receipt.paymentMethod}`, pageWidth - margin, 144, { align: 'right' });

  // Student Admission Details Table
  autoTable(doc, {
    startY: 162,
    theme: 'grid',
    head: [['Student Admission Details', '']],
    body: [
      ['Student Name', `${receipt.student.fullName} (${receipt.student.studentCode})`],
      ["Father's Name", receipt.student.fatherName],
      ['Class & Phone', `${receipt.student.classLevel}  |  ${receipt.student.phone}`],
      ['Admission / Joining Date', formatDateShort(receipt.student.joiningDate)],
      ['Admitted Subjects', receipt.student.subjects.join(', ')],
      [
        '12-Day Attendance Progress',
        `${receipt.billing.totalPresentDaysSinceAdmission} Present day(s) since admission (${receipt.billing.completedCycles} completed cycle(s), ${receipt.billing.currentCycleDays}/12 in current)`,
      ],
    ],
    margin: { left: margin, right: margin },
    headStyles: { fillColor: [239, 246, 255], textColor: [30, 58, 138], fontStyle: 'bold', fontSize: 9.5 },
    bodyStyles: { fontSize: 9, textColor: [30, 41, 59], cellPadding: 6 },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 165, textColor: [71, 85, 105] },
    },
  });

  const afterStudentY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 300;

  // Payment Breakdown Table
  const subjectFeeRows: Array<[string, string]> = receipt.student.subjectFees
    ? receipt.student.subjects
        .filter((sub) => Object.prototype.hasOwnProperty.call(receipt.student.subjectFees!, sub))
        .map((sub) => [`${sub} Fee (per 12 Present Days)`, pdfINR(receipt.student.subjectFees![sub] ?? 0)])
    : [];

  autoTable(doc, {
    startY: afterStudentY + 14,
    theme: 'grid',
    head: [['Fee Description', 'Amount']],
    body: [
      ...subjectFeeRows,
      [
        subjectFeeRows.length > 0
          ? `Total Tuition Fee (${subjectFeeRows.length} Subject${subjectFeeRows.length === 1 ? '' : 's'} / 12 Days)`
          : 'Tuition Fee Rate (per 12 Present Days)',
        pdfINR(receipt.student.feePerCycle),
      ],
      [`Total Fee for ${formatMonthName(receipt.billingMonth)}`, pdfINR(receipt.billing.totalFee)],
      ['Amount Paid (This Receipt)', pdfINR(receipt.amountPaid)],
      ['Total Paid (This Month)', pdfINR(receipt.billing.monthAmountPaid)],
      ['Remaining Balance', pdfINR(receipt.billing.remainingBalance)],
      ['Payment Status', receipt.billing.status.toUpperCase()],
    ],
    margin: { left: margin, right: margin },
    headStyles: { fillColor: [29, 78, 216], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 9.5 },
    bodyStyles: { fontSize: 9.5, textColor: [15, 23, 42], cellPadding: 6.5 },
    columnStyles: {
      1: { halign: 'right', fontStyle: 'bold', cellWidth: 130 },
    },
  });

  const afterFeeY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 460;

  if (receipt.remarks) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Remarks: ${receipt.remarks}`, margin, afterFeeY + 18, { maxWidth: pageWidth - margin * 2 });
  }

  // Highlight paid banner & Signature line
  const sigY = Math.max(afterFeeY + 52, 520);
  doc.setDrawColor(148, 163, 184);
  doc.line(pageWidth - margin - 160, sigY, pageWidth - margin, sigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 58, 138);
  doc.text('Authorized Teacher Signature', pageWidth - margin - 80, sigY + 13, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Thank you for your payment — computer-generated receipt.', margin, sigY + 13);

  doc.save(`receipt-${receipt.receiptNo}.pdf`);
}
