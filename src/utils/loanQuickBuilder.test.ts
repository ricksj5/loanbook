import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuickSnapshotLoan,
  estimateRemainingMonths,
  sanitizeExtractedLoanDraft,
} from './loanQuickBuilder';
import { summarizeLoan, summarizePortfolio } from './loanEngine';
import { buildExcelTemplateArrayBuffer, parseExcelArrayBuffer } from './sheetParser';

test('estimateRemainingMonths accurately computes remaining tenure and payoff date', () => {
  const res = estimateRemainingMonths(1324838, 7.4, 10153, '2026-11');
  assert.equal(res.ok, true);
  assert.ok(res.months >= 260 && res.months <= 275, `expected ~266 months, got ${res.months}`);
  assert.match(res.payoffMonthKey, /^\d{4}-\d{2}$/);
});

test('estimateRemainingMonths rejects EMI that does not cover monthly interest', () => {
  // 10,00,000 @ 12% = ₹10,000 monthly interest; ₹8,000 EMI can never amortize
  const res = estimateRemainingMonths(1000000, 12, 8000, '2026-11');
  assert.equal(res.ok, false);
  assert.ok(res.minEmiNeeded > 10000);
  assert.ok(res.error && res.error.includes('monthly interest'));
});

test('buildQuickSnapshotLoan preserves exact remaining balance and sanctioned progress in summarizeLoan', () => {
  const loan = buildQuickSnapshotLoan({
    name: 'Home Loan ₹18L',
    lender: 'HDFC Bank',
    accountNumber: 'HL-9999',
    category: 'Home Loan',
    debitDay: 10,
    remainingBalance: 1324838,
    currentRoi: 7.4,
    monthlyEmi: 10153,
    referenceMonth: '2026-11',
    originalSanctionedAmount: 1800000,
  });

  const summary = summarizeLoan(loan, [], '2026-11');
  assert.equal(summary.remainingBalance, 1324838);
  assert.equal(summary.principalPaidToDate, 1800000 - 1324838);
  assert.equal(summary.currentEmi, 10153);
  assert.equal(summary.currentRoi, 7.4);
  assert.ok(Math.abs(summary.progressPercent - 26.4) < 0.2);

  const portfolio = summarizePortfolio([loan], [], '2026-11');
  assert.equal(portfolio.totalSanctioned, 1800000);
  assert.equal(portfolio.totalRemainingBalance, 1324838);
});

test('sanitizeExtractedLoanDraft clamps invalid inputs and strips unsafe characters', () => {
  const draft = sanitizeExtractedLoanDraft({
    name: 'SBI Home Loan\n<script>',
    lender: 'SBI\tBank',
    accountNumber: '1234-5678; DROP TABLE',
    category: 'auto loan',
    sanctionedPrincipal: '₹18,00,000',
    remainingBalance: '1250000',
    currentRoi: '8.45%',
    monthlyEmi: '15,400',
    debitDay: 5,
    startMonth: '2023-04',
    tenureMonths: 240,
    notes: 'Extracted from provisional statement.',
  });

  assert.equal(draft.category, 'Car Loan');
  assert.equal(draft.sanctionedPrincipal, 1800000);
  assert.equal(draft.remainingBalance, 1250000);
  assert.equal(draft.currentRoi, 8.45);
  assert.equal(draft.monthlyEmi, 15400);
  assert.equal(draft.debitDay, 5);
  assert.equal(draft.startMonth, '2023-04');
  assert.equal(draft.accountNumber, '1234-5678DROPTABLE');
});

test('Excel template round-trips cleanly through parseExcelArrayBuffer with zero warnings', () => {
  const buf = buildExcelTemplateArrayBuffer();
  const parsed = parseExcelArrayBuffer(buf);
  assert.equal(parsed.warnings.length, 0);
  assert.equal(parsed.loans.length, 1);
  const loan = parsed.loans[0];
  assert.equal(loan.name, 'Home Loan Sample');
  assert.equal(loan.principal, 1800000);
  assert.equal(loan.accountNumber, 'HL-1001');
  assert.equal(loan.prepayments['2025-03'], 50000);
  assert.equal(loan.roiChanges['2025-04'], 8.25);
});
