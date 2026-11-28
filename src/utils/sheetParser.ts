import * as XLSX from 'xlsx';
import { LoanAccount, LoanCategory, LoanExpense, ScheduleRow } from '../types/loan';
import { formatINR } from './loanEngine';

export interface ParsedWorkbookResult {
  loans: LoanAccount[];
  expenses: LoanExpense[];
  warnings: string[];
}

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

function parseNum(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (raw == null) return 0;
  const cleaned = String(raw).replace(/[₹,%\s]/g, '').trim();
  if (!cleaned || cleaned === '-') return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function parseMonthStr(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === 'number' && raw > 25000 && raw < 80000) {
    // Excel serial date
    const date = XLSX.SSF.parse_date_code(raw);
    if (date && date.y && date.m) {
      return `${date.y}-${String(date.m).padStart(2, '0')}`;
    }
  }
  const s = String(raw).trim();
  const iso = s.match(/^(\d{4})-(\d{1,2})/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}`;
  const monYr = s.match(/^([A-Za-z]{3})[-/\s](\d{2,4})$/);
  if (monYr) {
    const m = MONTH_MAP[monYr[1].toLowerCase()];
    if (!m) return null;
    const yr = monYr[2].length === 2 ? `20${monYr[2]}` : monYr[2];
    return `${yr}-${m}`;
  }
  return null;
}

function inferCategory(name: string): LoanCategory {
  const lower = name.toLowerCase();
  if (lower.includes('car') || lower.includes('auto')) return 'Car Loan';
  if (lower.includes('top')) return 'Home Top-Up';
  if (lower.includes('personal')) return 'Personal Loan';
  return 'Home Loan';
}

/**
 * Parses a 2D array of rows from a single loan sheet (Google Sheet CSV or Excel tab).
 */
export function parseSingleSheetMatrix(
  rows: unknown[][],
  sheetName: string
): { loan: LoanAccount | null; expenses: LoanExpense[]; warning?: string } {
  if (!rows || rows.length < 4) {
    return { loan: null, expenses: [], warning: `Skipped "${sheetName}": too few rows.` };
  }

  let accountNumber = '';
  let principal = 0;
  let initialRoi = 0;
  let tenureYears = 0;
  let preEmiAmount = 0;
  let headerRowIdx = -1;

  for (let r = 0; r < Math.min(rows.length, 25); r++) {
    const row = rows[r] || [];
    for (let c = 0; c < row.length; c++) {
      const cell = String(row[c] ?? '').trim();
      const lower = cell.toLowerCase();
      if (lower.includes('account') && lower.includes('no')) {
        const nextVal = String(row[c + 1] ?? '').trim() || String(row[c + 2] ?? '').trim();
        if (nextVal) accountNumber = nextVal;
      } else if (lower.includes('loan amount') || lower === 'principal') {
        const val = parseNum(row[c + 1]) || parseNum(row[c + 2]);
        if (val > 0) principal = val;
      } else if (lower === 'roi' || lower.includes('interest rate') || lower.includes('initial roi')) {
        const val = parseNum(row[c + 1]) || parseNum(row[c + 2]);
        if (val > 0 && val < 40) initialRoi = val;
      } else if (lower.includes('tenure')) {
        const val = parseNum(row[c + 1]) || parseNum(row[c + 2]);
        if (val > 0) tenureYears = val;
      } else if (lower.includes('pre-emi') || lower === 'pre emi') {
        const val = parseNum(row[c + 1]) || parseNum(row[c + 2]);
        if (val > 0) preEmiAmount = val;
      }
    }

    const joined = row.map((x) => String(x ?? '').toLowerCase()).join('|');
    if (
      headerRowIdx === -1 &&
      joined.includes('opening') &&
      joined.includes('emi') &&
      (joined.includes('interest') || joined.includes('roi'))
    ) {
      headerRowIdx = r;
    }
  }

  if (headerRowIdx === -1) {
    return {
      loan: null,
      expenses: [],
      warning: `Skipped "${sheetName}": could not locate schedule table headers (Opening Balance, EMI, Interest).`,
    };
  }

  const headers = (rows[headerRowIdx] || []).map((h) => String(h ?? '').toLowerCase().trim());
  const colDate = headers.findIndex((h) => h.includes('date') || h.includes('month'));
  const colOpen = headers.findIndex((h) => h.includes('opening'));
  const colEmi = headers.findIndex((h) => h === 'emi' || (h.includes('emi') && !h.includes('pre')));
  const colRoi = headers.findIndex((h) => h === 'roi' || h.includes('rate'));
  const colPrincipal = headers.findIndex((h) => h.includes('principal'));
  const colPrepay = headers.findIndex((h) => h.includes('prepay') || h.includes('part'));

  const roiChanges: Record<string, number> = {};
  const emiChanges: Record<string, number> = {};
  const prepayments: Record<string, number> = {};
  const interestOnlyMonths: string[] = [];

  let preEmiMonth = '';
  let startMonth = '';
  let lastRoi = -1;
  let lastEmi = -1;

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const monthKey = colDate >= 0 ? parseMonthStr(row[colDate]) : null;
    if (!monthKey) continue;

    const opening = colOpen >= 0 ? parseNum(row[colOpen]) : 0;
    const emi = colEmi >= 0 ? parseNum(row[colEmi]) : 0;
    const roi = colRoi >= 0 ? parseNum(row[colRoi]) : 0;
    const prin = colPrincipal >= 0 ? parseNum(row[colPrincipal]) : 0;
    const prepay = colPrepay >= 0 ? parseNum(row[colPrepay]) : 0;

    if (principal === 0 && opening > 0) principal = opening;
    if (initialRoi === 0 && roi > 0 && roi < 40) initialRoi = roi;

    // Detect Month 0 Pre-EMI row (principal === 0 and first row)
    if (!startMonth && !preEmiMonth && prin === 0 && emi > 0 && emi < opening * 0.01) {
      preEmiMonth = monthKey;
      if (preEmiAmount === 0) preEmiAmount = Math.round(emi);
      if (roi > 0 && roi < 40) {
        roiChanges[monthKey] = roi;
        lastRoi = roi;
      }
      continue;
    }

    if (!startMonth) startMonth = monthKey;
    if (opening <= 0) break;

    if (roi > 0 && roi < 40 && Math.abs(roi - lastRoi) > 1e-4) {
      roiChanges[monthKey] = roi;
      lastRoi = roi;
    }
    if (emi > 0 && Math.abs(emi - lastEmi) > 0.5) {
      emiChanges[monthKey] = Math.round(emi);
      lastEmi = Math.round(emi);
    }
    if (prepay > 0) {
      prepayments[monthKey] = Math.round(prepay);
    }
    if (prin === 0 && emi > 0 && startMonth) {
      interestOnlyMonths.push(monthKey);
    }
  }

  if (!principal || !startMonth) {
    return {
      loan: null,
      expenses: [],
      warning: `Skipped "${sheetName}": missing loan principal or schedule start month.`,
    };
  }

  const id = `loan-import-${(accountNumber || sheetName).replace(/[^a-zA-Z0-9]/g, '').toLowerCase()}-${Date.now().toString(36).slice(-4)}`;
  const cleanName = sheetName.trim() || `Imported Loan ${accountNumber || ''}`.trim();
  const tenureMonths = tenureYears > 0 ? (tenureYears <= 40 ? tenureYears * 12 : tenureYears) : 180;

  const loan: LoanAccount = {
    id,
    accountNumber: accountNumber || sheetName.replace(/\s+/g, '').toUpperCase().slice(0, 16),
    name: cleanName,
    shortName: cleanName.slice(0, 14),
    category: inferCategory(cleanName),
    lender: 'Primary Bank',
    debitDay: cleanName.toLowerCase().includes('car') ? 20 : 10,
    principal: Math.round(principal),
    initialRoi: initialRoi || 8.0,
    originalTenureMonths: tenureMonths,
    preEmiMonth: preEmiMonth || startMonth,
    preEmiAmount: Math.round(preEmiAmount),
    startMonth,
    roiChanges: Object.keys(roiChanges).length > 0 ? roiChanges : { [startMonth]: initialRoi || 8.0 },
    emiChanges,
    prepayments,
    interestOnlyMonths: interestOnlyMonths.length > 0 ? interestOnlyMonths : undefined,
    accentColor: '#6D28D9',
  };

  return { loan, expenses: [] };
}

export function parseCsvText(csvText: string, defaultName = 'Imported Loan'): ParsedWorkbookResult {
  const wb = XLSX.read(csvText, { type: 'string' });
  const sheetName = wb.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], {
    header: 1,
    raw: false,
  });
  const parsed = parseSingleSheetMatrix(rows, defaultName);
  return {
    loans: parsed.loan ? [parsed.loan] : [],
    expenses: parsed.expenses,
    warnings: parsed.warning ? [parsed.warning] : [],
  };
}

export function parseExcelArrayBuffer(buffer: ArrayBuffer): ParsedWorkbookResult {
  const wb = XLSX.read(buffer, { type: 'array' });
  const loans: LoanAccount[] = [];
  const expenses: LoanExpense[] = [];
  const warnings: string[] = [];

  for (const sheetName of wb.SheetNames) {
    const normalizedSheet = sheetName.trim().toLowerCase();
    if (
      normalizedSheet === 'how to fill' ||
      normalizedSheet === 'instructions' ||
      normalizedSheet === 'readme'
    ) {
      continue;
    }
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true });
    const parsed = parseSingleSheetMatrix(rows, sheetName);
    if (parsed.loan) loans.push(parsed.loan);
    if (parsed.expenses.length > 0) expenses.push(...parsed.expenses);
    if (parsed.warning) warnings.push(parsed.warning);
  }

  return { loans, expenses, warnings };
}

/**
 * Builds a ready-to-fill .xlsx template workbook that imports cleanly into LoanBook.
 * Includes one pre-filled example loan tab (with a sample ROI change and prepayment)
 * and a "How To Fill" guide tab that is skipped automatically on import.
 */
export function buildExcelTemplateArrayBuffer(): ArrayBuffer {
  const wb = XLSX.utils.book_new();

  const sampleLoanRows: unknown[][] = [
    ['Account No', 'HL-1001', '', 'Tip:', 'Duplicate this tab to add more loans'],
    ['Loan Amount', 1800000],
    ['Initial ROI', 8.5],
    ['Tenure (Years)', 20],
    ['Pre-EMI', 0],
    [],
    [
      'Month',
      'Opening Balance',
      'EMI',
      'ROI',
      'Principal',
      'Interest',
      'Prepayment',
      'Closing Balance',
    ],
    ['2025-01', 1800000, 15621, 8.5, 2871, 12750, 0, 1797129],
    ['2025-02', 1797129, 15621, 8.5, 2891, 12730, 0, 1794238],
    ['2025-03', 1794238, 15621, 8.5, 2912, 12709, 50000, 1741326],
    ['2025-04', 1741326, 15621, 8.25, 3649, 11972, 0, 1737677],
    ['2025-05', 1737677, 15621, 8.25, 3674, 11947, 0, 1734003],
    ['2025-06', 1734003, 15621, 8.25, 3700, 11921, 0, 1730303],
  ];

  const loanSheet = XLSX.utils.aoa_to_sheet(sampleLoanRows);
  loanSheet['!cols'] = [
    { wch: 15 },
    { wch: 18 },
    { wch: 12 },
    { wch: 10 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, loanSheet, 'Home Loan Sample');

  const guideRows: unknown[][] = [
    ['LoanBook Excel Import Guide'],
    [],
    ['Step', 'What to do'],
    ['1', 'Each tab in this Excel file becomes one Loan Account in LoanBook.'],
    ['2', 'Rename the "Home Loan Sample" tab to your own loan name (e.g., "HDFC Home Loan").'],
    ['3', 'Fill rows 1-5 with your Account No, Loan Amount, Initial ROI (%), Tenure (Years), and Pre-EMI.'],
    ['4', 'In the schedule table below row 7, list Month (YYYY-MM or Jan-25), Opening Balance, EMI, ROI, Principal, Interest, and Prepayment.'],
    ['5', 'LoanBook automatically detects every ROI revision, EMI change, and lump-sum Prepayment from your rows and calculates the rest of the loan forward.'],
    ['6', 'Save the file and upload it under LoanBook -> Settings -> Import Excel (.xlsx) or CSV.'],
    [],
    ['Note: This "How To Fill" tab is skipped automatically during import.'],
  ];

  const guideSheet = XLSX.utils.aoa_to_sheet(guideRows);
  guideSheet['!cols'] = [{ wch: 10 }, { wch: 96 }];
  XLSX.utils.book_append_sheet(wb, guideSheet, 'How To Fill');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer | Uint8Array;
  if (out instanceof ArrayBuffer) return out;
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
}

export function downloadExcelTemplate(): void {
  const buffer = buildExcelTemplateArrayBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'loanbook-import-template.xlsx';
  a.click();
  URL.revokeObjectURL(url);
}

export function exportScheduleToCsv(loan: LoanAccount, rows: ScheduleRow[]): string {
  const header = [
    'Month #',
    'Month',
    'Opening Balance (INR)',
    'EMI (INR)',
    'ROI (%)',
    'Principal Paid (INR)',
    'Interest Paid (INR)',
    'Prepayment (INR)',
    'Closing Balance (INR)',
    'Cumulative Interest (INR)',
  ];
  const lines = [header.join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.isPreEmi ? 'Pre-EMI' : r.monthIndex,
        r.monthLabel,
        Math.round(r.openingBalance),
        Math.round(r.emi),
        r.displayRoi.toFixed(2),
        Math.round(r.principalPaid),
        Math.round(r.interestPaid),
        Math.round(r.prepayment),
        Math.round(r.closingBalance),
        Math.round(r.cumulativeInterest),
      ].join(',')
    );
  }
  return `# ${loan.name} (${loan.accountNumber}) - ${loan.lender} - Principal ${formatINR(loan.principal)}\n${lines.join('\n')}`;
}
