import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_REFERENCE_MONTH, DEMO_LOANS } from '../data/seedLoans';
import {
  buildFyTaxSummary,
  calculateConversionBreakeven,
  exportFyTaxToCsv,
  getAvailableFinancialYears,
  getFyStartYearForMonth,
  simulatePrepayVsInvest,
} from './planningCalculators';

describe('Loanbook Financial Planners (FY Tax, Prepay vs Invest, ROI Conversion)', () => {
  it('maps calendar months to exact Indian Financial Years (Apr–Mar)', () => {
    assert.equal(getFyStartYearForMonth('2026-04'), 2026);
    assert.equal(getFyStartYearForMonth('2026-11'), 2026);
    assert.equal(getFyStartYearForMonth('2027-03'), 2026);
    assert.equal(getFyStartYearForMonth('2027-04'), 2027);
  });

  it('aggregates FY 2026-27 Principal & Interest across demo loans and enforces Sec 24(b)/80C caps', () => {
    const years = getAvailableFinancialYears(DEMO_LOANS, DEFAULT_REFERENCE_MONTH);
    assert.ok(years.includes(2026));

    const eligibleHomeLoans = DEMO_LOANS.filter((l) => l.category !== 'Car Loan').map((l) => l.id);

    const oldRegime = buildFyTaxSummary(
      DEMO_LOANS,
      2026,
      eligibleHomeLoans,
      'old',
      30,
      DEFAULT_REFERENCE_MONTH
    );

    assert.equal(oldRegime.fyLabel, 'FY 2026–27');
    assert.equal(oldRegime.loans.length, 3);
    assert.ok(oldRegime.totalInterestAllLoans > 0);
    assert.ok(oldRegime.sec24bClaimable <= 200000);
    assert.ok(oldRegime.sec80cClaimable <= 150000);
    assert.ok(oldRegime.estimatedTaxSaved > 0);

    const homeLoanRow = oldRegime.loans.find((l) => l.accountNumber === 'DEMO-HL-001');
    const carLoanRow = oldRegime.loans.find((l) => l.accountNumber === 'DEMO-CL-003');
    assert.ok(homeLoanRow && homeLoanRow.eligibleForTax);
    assert.ok(carLoanRow && !carLoanRow.eligibleForTax);
    assert.ok(homeLoanRow.effectivePostTaxRoi < homeLoanRow.avgRoi);
    assert.equal(carLoanRow.effectivePostTaxRoi, carLoanRow.avgRoi);

    const newRegime = buildFyTaxSummary(
      DEMO_LOANS,
      2026,
      eligibleHomeLoans,
      'new',
      30,
      DEFAULT_REFERENCE_MONTH
    );
    assert.equal(newRegime.sec24bClaimable, 0);
    assert.equal(newRegime.sec80cClaimable, 0);
    assert.equal(newRegime.estimatedTaxSaved, 0);

    const csv = exportFyTaxToCsv(oldRegime);
    assert.ok(csv.includes('DEMO-HL-001'));
  });

  it('compares Prepay vs Invest accurately (Prepay beats low-return FD; High-return Equity SIP beats 8.15% loan)', () => {
    const topUp = DEMO_LOANS.find((l) => l.accountNumber === 'DEMO-TU-002')!;

    const vsFd = simulatePrepayVsInvest(
      topUp,
      {
        loanId: topUp.id,
        startMonth: '2026-12',
        lumpSumAmount: 100000,
        monthlySurplus: 2000,
        assetType: 'debt_fd',
        expectedAnnualReturn: 7.25,
        taxSlabPercent: 30,
        applyLoanTaxShield: false,
      },
      DEFAULT_REFERENCE_MONTH
    );
    assert.equal(vsFd.winner, 'prepay');
    assert.ok(vsFd.investAdvantageRupees < 0);

    const vsEquity = simulatePrepayVsInvest(
      topUp,
      {
        loanId: topUp.id,
        startMonth: '2026-12',
        lumpSumAmount: 100000,
        monthlySurplus: 2000,
        assetType: 'equity_mf',
        expectedAnnualReturn: 12,
        taxSlabPercent: 30,
        applyLoanTaxShield: false,
      },
      DEFAULT_REFERENCE_MONTH
    );
    assert.equal(vsEquity.winner, 'invest');
    assert.ok(vsEquity.investAdvantageRupees > 0);
  });

  it('calculates ROI Conversion Fee Break-Even for single loan and multi-loan portfolio', () => {
    const homeLoan = DEMO_LOANS.find((l) => l.accountNumber === 'DEMO-HL-001')!;
    const res = calculateConversionBreakeven(
      DEMO_LOANS,
      {
        loanIds: [homeLoan.id],
        effectiveMonth: '2026-12',
        rateDropPercent: 0.5,
        upfrontFee: 3000,
        includeGst18: true,
        mode: 'reduceTenure',
      },
      DEFAULT_REFERENCE_MONTH
    );

    assert.equal(res.totalFeeWithGst, 3540);
    assert.ok(res.grossInterestSaved > 50000);
    assert.ok(res.netProfitAfterFee > 0);
    assert.ok(res.breakevenMonths !== null && res.breakevenMonths <= 12);

    const topUp = DEMO_LOANS.find((l) => l.accountNumber === 'DEMO-TU-002')!;
    const tinyDrop = calculateConversionBreakeven(
      DEMO_LOANS,
      {
        loanIds: [topUp.id],
        effectiveMonth: '2026-12',
        rateDropPercent: 0.05,
        upfrontFee: 25000,
        includeGst18: true,
        mode: 'reduceTenure',
      },
      DEFAULT_REFERENCE_MONTH
    );
    assert.equal(tinyDrop.verdict, 'skip');
    assert.ok(tinyDrop.netProfitAfterFee < 0);
  });
});
