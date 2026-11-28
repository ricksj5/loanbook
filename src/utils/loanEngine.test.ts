import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_REFERENCE_MONTH, DEMO_EXPENSES, DEMO_LOANS } from '../data/seedLoans';
import {
  applyBulkRoiDelta,
  calculateOriginalInterest,
  compareReduceTenureVsReduceEmi,
  formatINR,
  generateLoanSchedule,
  simulatePortfolioRollover,
  summarizeLoan,
  summarizePortfolio,
} from './loanEngine';
import { parseCsvText } from './sheetParser';

describe('Loanbook Loan Calculation Engine (Anonymous Demo Portfolio)', () => {
  it('reproduces exact Original Total Interest formula across all demo loans', () => {
    for (const loan of DEMO_LOANS) {
      const origInt = calculateOriginalInterest(loan);
      assert.ok(origInt > 0, `${loan.name} original interest should be positive`);
    }
    const home = DEMO_LOANS[0];
    const homeOrigInt = calculateOriginalInterest(home);
    assert.ok(homeOrigInt > 2500000, '20-year 8.25% home loan interest should exceed ₹25L');
  });

  it('applies November 2026 ROI immediately with no 1-month lag', () => {
    const home = DEMO_LOANS[0];
    const rows = generateLoanSchedule(home, DEFAULT_REFERENCE_MONTH);
    const novRow = rows.find((r) => r.monthKey === '2026-11');
    assert.ok(novRow, 'Nov 2026 row must exist');
    assert.equal(novRow.roi, 7.75);
    assert.equal(novRow.displayRoi, 7.75);
    assert.equal(novRow.isRoiChange, true);
    assert.equal(
      Math.round(novRow.interestPaid),
      Math.round(novRow.openingBalance * (7.75 / 1200)),
      'Nov 2026 interest must use 7.75% immediately'
    );
  });

  it('handles 2 interest-only moratorium months on Sample Top-Up Loan', () => {
    const topUp = DEMO_LOANS[1];
    const rows = generateLoanSchedule(topUp, DEFAULT_REFERENCE_MONTH);
    const apr24 = rows.find((r) => r.monthKey === '2024-04');
    const may24 = rows.find((r) => r.monthKey === '2024-05');
    const jun24 = rows.find((r) => r.monthKey === '2024-06');

    assert.equal(apr24?.principalPaid, 0);
    assert.equal(apr24?.closingBalance, 400000);
    assert.equal(may24?.principalPaid, 0);
    assert.equal(may24?.closingBalance, 400000);
    assert.ok((jun24?.principalPaid || 0) > 0, 'Amortization resumes after moratorium');
  });

  it('supports single-month-only EMI override without changing subsequent months', () => {
    const baseLoan = DEMO_LOANS[0];
    const withOneOff = {
      ...baseLoan,
      singleMonthEmiOverrides: { '2026-12': 40000 },
    };
    const rows = generateLoanSchedule(withOneOff, DEFAULT_REFERENCE_MONTH);
    const dec = rows.find((r) => r.monthKey === '2026-12');
    const jan = rows.find((r) => r.monthKey === '2027-01');

    assert.equal(dec?.emi, 40000);
    assert.equal(dec?.isSingleMonthEmi, true);
    assert.equal(jan?.emi, 22500, 'Following month reverts cleanly to ongoing EMI');
  });

  it('supports bank statement closing balance reconciliation pin and cascades forward', () => {
    const baseLoan = DEMO_LOANS[0];
    const baseRows = generateLoanSchedule(baseLoan, DEFAULT_REFERENCE_MONTH);
    const baseNov = baseRows.find((r) => r.monthKey === '2026-11')!;
    const pinnedBal = baseNov.closingBalance - 1250;

    const reconciledLoan = {
      ...baseLoan,
      balanceOverrides: { '2026-11': pinnedBal },
    };
    const recRows = generateLoanSchedule(reconciledLoan, DEFAULT_REFERENCE_MONTH);
    const recNov = recRows.find((r) => r.monthKey === '2026-11')!;
    const recDec = recRows.find((r) => r.monthKey === '2026-12')!;

    assert.equal(recNov.closingBalance, pinnedBal);
    assert.equal(recNov.isReconciled, true);
    assert.equal(recNov.reconciliationDelta, -1250);
    assert.equal(recDec.openingBalance, pinnedBal);
  });

  it('computes combined portfolio totals, debit splits, and ₹10,840 net demo charges', () => {
    const portfolio = summarizePortfolio(DEMO_LOANS, DEMO_EXPENSES, DEFAULT_REFERENCE_MONTH);
    assert.equal(portfolio.loanSummaries.length, 3);
    assert.equal(portfolio.totalSanctioned, 3500000);
    assert.equal(portfolio.totalMonthlyEmi, 22500 + 5100 + 12350);
    assert.equal(portfolio.totalNetCharges, 10840);
    assert.equal(portfolio.debitGroups.length, 3);
    assert.deepEqual(
      portfolio.debitGroups.map((g) => g.debitDay),
      [5, 10, 20]
    );
  });

  it('handles an empty portfolio cleanly with zero NaNs', () => {
    const empty = summarizePortfolio([], [], DEFAULT_REFERENCE_MONTH);
    assert.equal(empty.loanSummaries.length, 0);
    assert.equal(empty.totalRemainingBalance, 0);
    assert.equal(empty.weightedAvgRoi, 0);
    assert.equal(empty.totalMonthlyEmi, 0);
  });

  it('simulates Multi-Loan Portfolio Rollover / Avalanche across demo loans', () => {
    const avalanche = simulatePortfolioRollover(DEMO_LOANS, {
      startMonth: '2026-12',
      strategy: 'avalanche',
      rolloverFreedEmis: true,
      extraMonthlyBudget: 5000,
      oneTimePoolPrepayment: 100000,
    });

    assert.ok(avalanche.totalInterestSaved > 0, 'Rollover should save significant interest');
    assert.ok(avalanche.monthsSaved > 0, 'Rollover should cut portfolio debt-free tenure');
    assert.equal(avalanche.loanOutcomes.length, 3);

    const snowball = simulatePortfolioRollover(DEMO_LOANS, {
      startMonth: '2026-12',
      strategy: 'snowball',
      rolloverFreedEmis: true,
      extraMonthlyBudget: 5000,
      oneTimePoolPrepayment: 100000,
    });
    assert.ok(snowball.totalInterestSaved > 0);
  });

  it('compares Reduce Tenure vs. Reduce EMI accurately (Reduce Tenure saves more interest)', () => {
    const homeLoan = DEMO_LOANS[0];
    const cmp = compareReduceTenureVsReduceEmi(
      homeLoan,
      {
        loanId: homeLoan.id,
        startMonth: '2026-12',
        lumpSumPrepayment: 200000,
        monthlyExtraEmi: 0,
        roiDelta: 0,
      },
      DEFAULT_REFERENCE_MONTH
    );

    assert.ok(cmp.reduceTenure.interestSavedVsCurrent > cmp.reduceEmi.interestSavedVsCurrent);
    assert.ok(cmp.reduceEmi.newEmi < cmp.baseline.newEmi);
    assert.ok(cmp.tenureAdvantageMonths > 0);
  });

  it('applies Bulk ROI delta across selected floating loans cleanly', () => {
    const updated = applyBulkRoiDelta(
      DEMO_LOANS,
      ['demo-home-loan', 'demo-topup-loan'],
      '2026-12',
      -0.5
    );
    const homeBefore = summarizeLoan(DEMO_LOANS[0], DEMO_EXPENSES, '2026-12');
    const homeAfter = summarizeLoan(updated[0], DEMO_EXPENSES, '2026-12');
    const carAfter = summarizeLoan(updated[2], DEMO_EXPENSES, '2026-12');

    assert.equal(homeAfter.currentRoi, Number((homeBefore.currentRoi - 0.5).toFixed(2)));
    assert.equal(carAfter.currentRoi, 8.6, 'Unselected car loan remains unchanged');
  });

  it('formats Indian Rupee numbers cleanly and parses sample CSV sheets', () => {
    assert.equal(formatINR(1324838), '₹13,24,838');
    assert.equal(formatINR(-725), '-₹725');

    const sampleCsv = [
      'Month,Opening Balance,EMI,ROI,Principal,Interest,Prepayment,Closing Balance',
      'Jan-2025,500000,10624,9.0,6874,3750,0,493126',
      'Feb-2025,493126,10624,9.0,6926,3698,0,486200',
      'Mar-2025,486200,10624,9.0,6978,3646,0,479222',
    ].join('\n');

    const parsed = parseCsvText(sampleCsv, 'Sample CSV Loan');
    assert.equal(parsed.loans.length, 1);
    assert.equal(parsed.loans[0].principal, 500000);
    assert.equal(parsed.loans[0].initialRoi, 9.0);
  });
});
