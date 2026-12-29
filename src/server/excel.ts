import ExcelJS from 'exceljs';
import { csvCellSafe, formatMonthLabel } from '../lib/security.ts';

function applyBrandHeader(sheet: ExcelJS.Worksheet, title: string, subtitle: string, colCount: number) {
  sheet.mergeCells(1, 1, 1, colCount);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = 'DHANUSH TUITION CENTER';
  titleCell.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 28;

  sheet.mergeCells(2, 1, 2, colCount);
  const addrCell = sheet.getCell(2, 1);
  addrCell.value = 'Aulachowka, Assam, India  |  Ph: 7635933992, 9181915636';
  addrCell.font = { name: 'Calibri', size: 10, color: { argb: 'FFDBEAFE' } };
  addrCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
  addrCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(2).height = 18;

  sheet.mergeCells(3, 1, 3, colCount);
  const subCell = sheet.getCell(3, 1);
  subCell.value = `${title} — ${subtitle}`;
  subCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(3).height = 22;

  sheet.addRow([]);
}

function styleTableHeader(row: ExcelJS.Row) {
  row.height = 22;
  row.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
    cell.alignment = { horizontal: 'left', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF1D4ED8' } },
      bottom: { style: 'thin', color: { argb: 'FF1D4ED8' } },
      left: { style: 'thin', color: { argb: 'FF93C5FD' } },
      right: { style: 'thin', color: { argb: 'FF93C5FD' } },
    };
  });
}

function autoFitColumns(sheet: ExcelJS.Worksheet, widths: number[]) {
  widths.forEach((w, idx) => {
    sheet.getColumn(idx + 1).width = w;
  });
}

export async function buildExcelReport(params: {
  type: string;
  subtitle: string;
  month: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  summaryLine?: string;
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DHANUSH TUITION CENTER';
  wb.created = new Date();

  const sheetTitleMap: Record<string, string> = {
    'daily-attendance': 'Daily Attendance Report',
    'monthly-attendance': 'Monthly Attendance Report',
    fees: 'Student-Wise Fee Report',
    'pending-fees': 'Pending Fee Report',
    students: 'Class-Wise Student Report',
    'income-summary': `Monthly Income (${formatMonthLabel(params.month)})`,
  };

  const sheet = wb.addWorksheet('Report');
  const colCount = Math.max(params.headers.length, 2);

  applyBrandHeader(sheet, sheetTitleMap[params.type] ?? 'Tuition Report', params.subtitle, colCount);

  const headerRow = sheet.addRow(params.headers.map((h) => csvCellSafe(h)));
  styleTableHeader(headerRow);

  params.rows.forEach((r, idx) => {
    const row = sheet.addRow(r.map((val) => (typeof val === 'number' ? val : csvCellSafe(val))));
    row.height = 19;
    row.eachCell((cell) => {
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.border = {
        bottom: { style: 'hair', color: { argb: 'FFCBD5E1' } },
      };
      if (typeof cell.value === 'number') {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      }
    });
  });

  if (params.summaryLine) {
    sheet.addRow([]);
    const sumRow = sheet.addRow([csvCellSafe(params.summaryLine)]);
    sheet.mergeCells(sumRow.number, 1, sumRow.number, colCount);
    sumRow.getCell(1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E3A8A' } };
    sumRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
    sumRow.height = 22;
  }

  const widths = params.headers.map((h, i) => {
    let maxLen = h.length + 4;
    for (const r of params.rows) {
      const len = String(r[i] ?? '').length + 3;
      if (len > maxLen) maxLen = len;
    }
    return Math.min(Math.max(maxLen, 12), 40);
  });
  autoFitColumns(sheet, widths);

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
