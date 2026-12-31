import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CENTER_INFO, type FeeReceiptData, type ProgressReportCardData } from '../shared/types.ts';
import { formatDateShort, formatDateTimeShort, formatMonthName } from './format.ts';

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
  doc.text(`Generated: ${formatDateTimeShort(new Date())}`, pageWidth - 36, 110, { align: 'right' });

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

export function downloadProgressReportCardPDF(report: ProgressReportCardData) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;
  const contentWidth = pageWidth - margin * 2;

  // Outer frame
  doc.setDrawColor(23, 70, 162);
  doc.setLineWidth(1.5);
  doc.rect(20, 20, pageWidth - 40, pageHeight - 40);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.5);
  doc.rect(24, 24, pageWidth - 48, pageHeight - 48);

  // Header band (Deep Navy + Royal Blue + Gold accent bar)
  doc.setFillColor(16, 27, 61);
  doc.rect(24, 24, pageWidth - 48, 86, 'F');
  doc.setFillColor(255, 200, 61);
  doc.rect(24, 110, pageWidth - 48, 4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.text(CENTER_INFO.name, pageWidth / 2, 54, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(191, 219, 254);
  doc.text(`${CENTER_INFO.location}  |  Ph: ${CENTER_INFO.phones.join(', ')}`, pageWidth / 2, 71, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(255, 200, 61);
  doc.text(`SMART MONTHLY PROGRESS REPORT CARD — ${formatMonthName(report.month).toUpperCase()}`, pageWidth / 2, 95, {
    align: 'center',
  });

  // Meta strip
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Student Code: ${report.student.studentCode}`, margin, 132);
  doc.text(`Generated: ${formatDateTimeShort(report.generatedAt)}`, pageWidth - margin, 132, { align: 'right' });

  // Student Details Table
  autoTable(doc, {
    startY: 142,
    theme: 'grid',
    head: [['Student Profile', '', 'Academic Info', '']],
    body: [
      ['Full Name', report.student.fullName, 'Class', report.student.classLevel],
      ["Father's Name", report.student.fatherName, 'Admission Date', formatDateShort(report.student.joiningDate)],
      [
        'Phone',
        report.student.phone,
        'Batch / Timing',
        [report.student.batchName, report.student.classTime].filter(Boolean).join(' · ') || 'Regular',
      ],
      ['Enrolled Subjects', report.student.subjects.join(', ') || '—', 'Class Rank', report.examSummary.classRank ? `#${report.examSummary.classRank}${report.examSummary.classTotalStudents ? ` / ${report.examSummary.classTotalStudents}` : ''}` : '—'],
    ],
    margin: { left: margin, right: margin },
    headStyles: { fillColor: [23, 70, 162], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42], cellPadding: 5.5 },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 88, textColor: [71, 85, 105], fillColor: [248, 250, 252] },
      1: { cellWidth: 170 },
      2: { fontStyle: 'bold', cellWidth: 88, textColor: [71, 85, 105], fillColor: [248, 250, 252] },
    },
  });

  const afterProfileY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 255;

  // Quick KPI strip (4 colorful summary boxes)
  const kpiGap = 10;
  const kpiW = (contentWidth - kpiGap * 3) / 4;
  const kpiY = afterProfileY + 12;
  const kpiH = 48;
  const kpis = [
    { label: 'ATTENDANCE', value: `${report.attendance.attendancePercent}%`, sub: `${report.attendance.presentDays}/${report.attendance.totalClasses} classes`, bg: [239, 246, 255] as const, fg: [23, 70, 162] as const },
    { label: 'EXAMS TAKEN', value: String(report.examSummary.totalExamsTaken), sub: `${report.examSummary.totalMarksScored}/${report.examSummary.totalMarksPossible} marks`, bg: [245, 243, 255] as const, fg: [117, 69, 214] as const },
    { label: 'AVG SCORE', value: `${report.examSummary.averagePercent}%`, sub: report.examSummary.totalExamsTaken > 0 ? 'Overall performance' : 'No tests yet', bg: [236, 254, 255] as const, fg: [3, 105, 161] as const },
    { label: 'GRADE', value: report.examSummary.overallGrade, sub: report.examSummary.classRank ? `Rank #${report.examSummary.classRank}` : 'Monthly grade', bg: [254, 249, 195] as const, fg: [146, 64, 14] as const },
  ];

  kpis.forEach((k, idx) => {
    const x = margin + idx * (kpiW + kpiGap);
    doc.setFillColor(k.bg[0], k.bg[1], k.bg[2]);
    doc.roundedRect(x, kpiY, kpiW, kpiH, 4, 4, 'F');
    doc.setTextColor(k.fg[0], k.fg[1], k.fg[2]);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.text(k.label, x + kpiW / 2, kpiY + 13, { align: 'center' });
    doc.setFontSize(14);
    doc.text(k.value, x + kpiW / 2, kpiY + 30, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(k.sub, x + kpiW / 2, kpiY + 41, { align: 'center' });
  });

  // Subject-wise Attendance Table
  const attStartY = kpiY + kpiH + 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(16, 27, 61);
  doc.text('1. Subject-Wise Attendance Summary', margin, attStartY);

  autoTable(doc, {
    startY: attStartY + 6,
    head: [['Subject', 'Total Classes', 'Present', 'Absent', 'Attendance %']],
    body:
      report.attendance.subjectBreakdown.length > 0
        ? report.attendance.subjectBreakdown.map((s) => [
            s.subject,
            String(s.total),
            String(s.present),
            String(s.absent),
            `${s.percent}%`,
          ])
        : [['No attendance records marked for this month', '-', '-', '-', '-']],
    margin: { left: margin, right: margin },
    headStyles: { fillColor: [23, 70, 162], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59], cellPadding: 5 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'center' },
      3: { halign: 'center' },
      4: { halign: 'center', fontStyle: 'bold' },
    },
  });

  const afterAttY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? attStartY + 70;

  // Exam & Test Marks Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(16, 27, 61);
  doc.text('2. Exam & Test Performance', margin, afterAttY + 18);

  autoTable(doc, {
    startY: afterAttY + 24,
    head: [['Date', 'Exam / Quiz', 'Subject', 'Marks', '%', 'Grade', 'Rank']],
    body:
      report.exams.length > 0
        ? report.exams.map((ex) => [
            formatDateShort(ex.date),
            ex.title,
            ex.subject,
            `${ex.scoredMarks} / ${ex.totalMarks}`,
            `${ex.percentage}%`,
            ex.gradingStatus === 'pending_review' ? 'Pending' : ex.grade,
            ex.rank ? `#${ex.rank}${ex.totalParticipants ? `/${ex.totalParticipants}` : ''}` : '—',
          ])
        : [['—', 'No published exam submissions recorded for this month', '—', '—', '—', '—', '—']],
    margin: { left: margin, right: margin },
    headStyles: { fillColor: [117, 69, 214], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
    bodyStyles: { fontSize: 8.2, textColor: [30, 41, 59], cellPadding: 5 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 56 },
      3: { halign: 'center', fontStyle: 'bold' },
      4: { halign: 'center' },
      5: { halign: 'center', fontStyle: 'bold' },
      6: { halign: 'center' },
    },
  });

  const afterExamsY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? afterAttY + 100;

  // Teacher's Remarks Box
  const remarksY = Math.min(afterExamsY + 18, pageHeight - 160);
  const remarksText = (report.teacherRemarks ?? report.defaultRemarks ?? '').trim() || 'Good effort. Keep practicing regularly.';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(16, 27, 61);
  doc.text("3. Teacher's Remarks", margin, remarksY);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.75);
  doc.roundedRect(margin, remarksY + 6, contentWidth, 56, 4, 4, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  doc.text(remarksText, margin + 12, remarksY + 24, { maxWidth: contentWidth - 24, lineHeightFactor: 1.45 });

  // Signature Footer
  const sigY = Math.max(remarksY + 108, pageHeight - 82);
  doc.setDrawColor(148, 163, 184);
  doc.line(margin, sigY, margin + 150, sigY);
  doc.line(pageWidth - margin - 150, sigY, pageWidth - margin, sigY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(23, 70, 162);
  doc.text("Parent / Guardian Signature", margin + 75, sigY + 13, { align: 'center' });
  doc.text('Authorized Teacher Signature', pageWidth - margin - 75, sigY + 13, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`${CENTER_INFO.name} · Official Monthly Progress Report Card`, pageWidth / 2, pageHeight - 36, {
    align: 'center',
  });

  const safeName = report.student.studentCode.replace(/[^a-zA-Z0-9_-]/g, '');
  doc.save(`progress-report-${safeName}-${report.month}.pdf`);
}
