import { LoanAccount, LoanCategory } from '../types/loan';
import { addMonths, formatMonthLabel } from './loanEngine';

export interface QuickEstimateResult {
  ok: boolean;
  months: number;
  minEmiNeeded: number;
  payoffMonthKey: string;
  payoffLabel: string;
  error?: string;
}

export interface QuickSnapshotLoanInput {
  name: string;
  lender: string;
  accountNumber?: string;
  category: LoanCategory;
  debitDay: number;
  remainingBalance: number;
  currentRoi: number;
  monthlyEmi: number;
  referenceMonth: string; // YYYY-MM
  originalSanctionedAmount?: number | null;
}

export interface ExtractedLoanDraft {
  name: string;
  lender: string;
  accountNumber: string;
  category: LoanCategory;
  sanctionedPrincipal: number | null;
  remainingBalance: number | null;
  currentRoi: number | null;
  monthlyEmi: number | null;
  debitDay: number | null;
  startMonth: string | null;
  tenureMonths: number | null;
  notes: string;
}

const VALID_CATEGORIES: LoanCategory[] = [
  'Home Loan',
  'Home Top-Up',
  'Car Loan',
  'Personal Loan',
];

/**
 * Calculates exact remaining months for a reducing-balance loan given current
 * remaining principal, annual interest rate %, and monthly EMI.
 */
export function estimateRemainingMonths(
  balance: number,
  annualRoiPercent: number,
  monthlyEmi: number,
  referenceMonth: string
): QuickEstimateResult {
  const safeBalance = Number(balance);
  const safeRoi = Number(annualRoiPercent);
  const safeEmi = Number(monthlyEmi);

  if (!Number.isFinite(safeBalance) || safeBalance < 1000) {
    return {
      ok: false,
      months: 0,
      minEmiNeeded: 0,
      payoffMonthKey: referenceMonth,
      payoffLabel: formatMonthLabel(referenceMonth),
      error: 'Enter a remaining balance of at least ₹1,000.',
    };
  }

  if (!Number.isFinite(safeRoi) || safeRoi < 0 || safeRoi > 40) {
    return {
      ok: false,
      months: 0,
      minEmiNeeded: 0,
      payoffMonthKey: referenceMonth,
      payoffLabel: formatMonthLabel(referenceMonth),
      error: 'Interest rate must be between 0% and 40%.',
    };
  }

  const r = safeRoi / 1200;
  const monthlyInterest = safeBalance * r;
  const minEmiNeeded = Math.ceil(monthlyInterest + 10);

  if (!Number.isFinite(safeEmi) || safeEmi <= monthlyInterest) {
    return {
      ok: false,
      months: 0,
      minEmiNeeded,
      payoffMonthKey: referenceMonth,
      payoffLabel: formatMonthLabel(referenceMonth),
      error: `EMI must exceed monthly interest (at least ₹${minEmiNeeded.toLocaleString('en-IN')}/mo).`,
    };
  }

  let months: number;
  if (r === 0) {
    months = Math.ceil(safeBalance / safeEmi);
  } else {
    const ratio = (safeBalance * r) / safeEmi;
    if (ratio >= 1) {
      return {
        ok: false,
        months: 0,
        minEmiNeeded,
        payoffMonthKey: referenceMonth,
        payoffLabel: formatMonthLabel(referenceMonth),
        error: `EMI must exceed monthly interest (at least ₹${minEmiNeeded.toLocaleString('en-IN')}/mo).`,
      };
    }
    months = Math.ceil(-Math.log(1 - ratio) / Math.log(1 + r));
  }

  const clampedMonths = Math.max(1, Math.min(600, months));
  const payoffMonthKey = addMonths(referenceMonth, clampedMonths);

  return {
    ok: true,
    months: clampedMonths,
    minEmiNeeded,
    payoffMonthKey,
    payoffLabel: formatMonthLabel(payoffMonthKey),
  };
}

/**
 * Builds a complete LoanAccount from today's snapshot (balance, ROI, EMI)
 * starting amortization from the next billing month so current balance is exact.
 */
export function buildQuickSnapshotLoan(input: QuickSnapshotLoanInput): LoanAccount {
  const balance = Math.max(1000, Math.round(input.remainingBalance));
  const roi = Math.max(0.1, Math.min(40, Number(input.currentRoi.toFixed(2))));
  const emi = Math.max(100, Math.round(input.monthlyEmi));
  const day = Math.min(28, Math.max(1, Math.round(input.debitDay || 10)));
  const estimate = estimateRemainingMonths(balance, roi, emi, input.referenceMonth);
  const remainingMonths = estimate.ok ? estimate.months : 120;
  const nextMonth = addMonths(input.referenceMonth, 1);

  const cleanName = input.name.trim() || `${input.lender.trim() || 'Bank'} ${input.category}`;
  const cleanLender = input.lender.trim() || 'Bank';
  const cleanAcc =
    (input.accountNumber || '').trim() || `LN${Date.now().toString().slice(-6)}`;

  const sanctioned =
    input.originalSanctionedAmount &&
    Number.isFinite(input.originalSanctionedAmount) &&
    input.originalSanctionedAmount > balance
      ? Math.round(input.originalSanctionedAmount)
      : undefined;

  return {
    id: `loan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    accountNumber: cleanAcc,
    name: cleanName,
    shortName: cleanName.slice(0, 14),
    category: input.category,
    lender: cleanLender,
    debitDay: day,
    principal: balance,
    ...(sanctioned ? { originalSanctionedAmount: sanctioned } : {}),
    initialRoi: roi,
    originalTenureMonths: remainingMonths,
    preEmiMonth: input.referenceMonth,
    preEmiAmount: 0,
    startMonth: nextMonth,
    roiChanges: { [nextMonth]: roi },
    emiChanges: { [nextMonth]: emi },
    prepayments: {},
    accentColor: '#6D28D9',
  };
}

function parsePositiveOrNull(raw: unknown, min: number, max: number): number | null {
  if (raw == null || raw === '') return null;
  const cleaned =
    typeof raw === 'number'
      ? raw
      : Number(String(raw).replace(/[₹,%\s]/g, '').trim());
  if (!Number.isFinite(cleaned) || cleaned < min || cleaned > max) return null;
  return cleaned;
}

function normalizeCategory(raw: unknown): LoanCategory {
  const str = String(raw || '').trim();
  const exact = VALID_CATEGORIES.find((c) => c.toLowerCase() === str.toLowerCase());
  if (exact) return exact;
  const lower = str.toLowerCase();
  if (lower.includes('top')) return 'Home Top-Up';
  if (lower.includes('car') || lower.includes('auto') || lower.includes('vehicle')) {
    return 'Car Loan';
  }
  if (lower.includes('personal')) return 'Personal Loan';
  return 'Home Loan';
}

function normalizeMonthKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const m = raw.trim().match(/^(\d{4})-(\d{2})$/);
  if (!m) return null;
  const yr = Number(m[1]);
  const mo = Number(m[2]);
  if (yr < 1995 || yr > 2060 || mo < 1 || mo > 12) return null;
  return `${m[1]}-${m[2]}`;
}

export function sanitizeExtractedLoanDraft(raw: unknown): ExtractedLoanDraft {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const category = normalizeCategory(obj.category);
  const lender = String(obj.lender || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 60);
  const name = String(obj.name || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80);
  const accountNumber = String(obj.accountNumber || '')
    .replace(/[^a-zA-Z0-9\-*X]/g, '')
    .slice(0, 24);
  const notes = String(obj.notes || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 240);

  const sanctionedPrincipal = parsePositiveOrNull(obj.sanctionedPrincipal, 1000, 1_000_000_000);
  const remainingBalance = parsePositiveOrNull(obj.remainingBalance, 1000, 1_000_000_000);
  const currentRoi = parsePositiveOrNull(obj.currentRoi, 0.5, 40);
  const monthlyEmi = parsePositiveOrNull(obj.monthlyEmi, 100, 50_000_000);
  const rawDebit = parsePositiveOrNull(obj.debitDay, 1, 28);
  const rawTenure = parsePositiveOrNull(obj.tenureMonths, 1, 480);

  return {
    name: name || (lender ? `${lender} ${category}` : category),
    lender: lender || '',
    accountNumber,
    category,
    sanctionedPrincipal: sanctionedPrincipal ? Math.round(sanctionedPrincipal) : null,
    remainingBalance: remainingBalance ? Math.round(remainingBalance) : null,
    currentRoi: currentRoi ? Number(currentRoi.toFixed(2)) : null,
    monthlyEmi: monthlyEmi ? Math.round(monthlyEmi) : null,
    debitDay: rawDebit ? Math.round(rawDebit) : null,
    startMonth: normalizeMonthKey(obj.startMonth),
    tenureMonths: rawTenure ? Math.round(rawTenure) : null,
    notes,
  };
}
