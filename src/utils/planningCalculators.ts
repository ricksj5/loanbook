import {
  ConversionInputs,
  ConversionLoanBreakdown,
  ConversionResult,
  FyLoanBreakdown,
  FyTaxSummary,
  InvestmentAssetType,
  LoanAccount,
  PrepayVsInvestInputs,
  PrepayVsInvestPoint,
  PrepayVsInvestResult,
  TaxRegime,
} from '../types/loan';
import {
  addMonths,
  calculateBaselinePMT,
  formatMonthLabel,
  generateLoanSchedule,
} from './loanEngine';

const SEC_24B_CAP = 200000;
const SEC_80C_CAP = 150000;
const HEALTH_EDUCATION_CESS = 1.04;
const EQUITY_LTCG_EXEMPTION = 125000;
const EQUITY_LTCG_RATE = 0.125;
const EQUITY_STCG_RATE = 0.2;

/**
 * Determine Indian Financial Year start year from a YYYY-MM key.
 * Apr 2026 -> 2026 (FY 2026-27); Jan 2027 -> 2026 (FY 2026-27).
 */
export function getFyStartYearForMonth(monthKey: string): number {
  const [y, m] = monthKey.split('-').map(Number);
  return m >= 4 ? y : y - 1;
}

/**
 * List all Financial Years spanning the earliest loan start through final payoff across portfolio.
 */
export function getAvailableFinancialYears(loans: LoanAccount[], referenceMonth: string): number[] {
  let minFy = getFyStartYearForMonth(referenceMonth);
  let maxFy = minFy + 2;

  for (const loan of loans) {
    const startFy = getFyStartYearForMonth(loan.startMonth);
    if (startFy < minFy) minFy = startFy;
    const sched = generateLoanSchedule(loan, referenceMonth);
    const last = sched[sched.length - 1];
    if (last) {
      const endFy = getFyStartYearForMonth(last.monthKey);
      if (endFy > maxFy) maxFy = endFy;
    }
  }

  const years: number[] = [];
  for (let y = minFy; y <= maxFy; y++) {
    years.push(y);
  }
  return years;
}

/**
 * 1. Indian Financial Year (Apr–Mar) Tax & Interest Certificate Summary
 * Aggregates exact monthly principal & interest for Apr YYYY to Mar YYYY+1 across all loans,
 * calculates Section 24(b) & 80C deductions (Old vs New regime), and true post-tax effective ROI.
 */
export function buildFyTaxSummary(
  loans: LoanAccount[],
  fyStartYear: number,
  eligibleLoanIds: string[],
  taxRegime: TaxRegime,
  taxSlabPercent: number,
  referenceMonth: string
): FyTaxSummary {
  const startKey = `${fyStartYear}-04`;
  const endKey = `${fyStartYear + 1}-03`;
  const eligibleSet = new Set(eligibleLoanIds);
  const effectiveTaxRate =
    taxRegime === 'old' ? (Math.max(0, taxSlabPercent) / 100) * HEALTH_EDUCATION_CESS : 0;

  const breakdowns: FyLoanBreakdown[] = [];
  let totalInterestAllLoans = 0;
  let totalPrincipalAllLoans = 0;
  let eligibleInterest = 0;
  let eligiblePrincipal = 0;

  for (const loan of loans) {
    const sched = generateLoanSchedule(loan, referenceMonth);
    const fyRows = sched.filter((r) => r.monthKey >= startKey && r.monthKey <= endKey);

    let principalPaid = 0;
    let prepaymentsPaid = 0;
    let interestPaid = 0;
    let roiWeightedSum = 0;
    let emiMonths = 0;

    for (const r of fyRows) {
      if (r.isPreEmi) {
        interestPaid += r.interestPaid;
      } else {
        principalPaid += r.principalPaid;
        prepaymentsPaid += r.prepayment;
        interestPaid += r.interestPaid;
        roiWeightedSum += r.roi;
        emiMonths += 1;
      }
    }

    const totalPrincipalOutflow = principalPaid + prepaymentsPaid;
    const totalPaid = totalPrincipalOutflow + interestPaid;
    const openingBalance = fyRows.length > 0 ? fyRows[0].openingBalance : 0;
    const closingBalance = fyRows.length > 0 ? fyRows[fyRows.length - 1].closingBalance : 0;
    const avgRoi = emiMonths > 0 ? roiWeightedSum / emiMonths : loan.initialRoi;
    const isEligible = eligibleSet.has(loan.id);

    totalInterestAllLoans += interestPaid;
    totalPrincipalAllLoans += totalPrincipalOutflow;
    if (isEligible) {
      eligibleInterest += interestPaid;
      eligiblePrincipal += totalPrincipalOutflow;
    }

    // Preliminary effective rate; updated below once Sec 24(b) cap proportion is known
    breakdowns.push({
      loanId: loan.id,
      accountNumber: loan.accountNumber,
      name: loan.name,
      shortName: loan.shortName,
      category: loan.category,
      eligibleForTax: isEligible,
      monthsInFy: emiMonths,
      openingBalance: Math.round(openingBalance),
      closingBalance: Math.round(closingBalance),
      principalPaid: Math.round(principalPaid),
      prepaymentsPaid: Math.round(prepaymentsPaid),
      totalPrincipalOutflow: Math.round(totalPrincipalOutflow),
      interestPaid: Math.round(interestPaid),
      totalPaid: Math.round(totalPaid),
      avgRoi: Number(avgRoi.toFixed(2)),
      effectivePostTaxRoi: Number(avgRoi.toFixed(2)),
    });
  }

  const sec24bClaimable =
    taxRegime === 'old' ? Math.min(SEC_24B_CAP, Math.round(eligibleInterest)) : 0;
  const sec80cClaimable =
    taxRegime === 'old' ? Math.min(SEC_80C_CAP, Math.round(eligiblePrincipal)) : 0;

  // Compute effective post-tax ROI on eligible loans (pro-rated if eligible interest exceeds ₹2L cap)
  const interestBenefitRatio =
    taxRegime === 'old' && eligibleInterest > 0
      ? Math.min(1, SEC_24B_CAP / eligibleInterest)
      : 0;

  for (const item of breakdowns) {
    if (item.eligibleForTax && taxRegime === 'old' && effectiveTaxRate > 0) {
      const eff = item.avgRoi * (1 - effectiveTaxRate * interestBenefitRatio);
      item.effectivePostTaxRoi = Number(Math.max(0, eff).toFixed(2));
    } else {
      item.effectivePostTaxRoi = item.avgRoi;
    }
  }

  const estimatedTaxSaved = Math.round(
    (sec24bClaimable + sec80cClaimable) * effectiveTaxRate
  );

  const shortEndYear = String((fyStartYear + 1) % 100).padStart(2, '0');
  return {
    fyStartYear,
    fyLabel: `FY ${fyStartYear}–${shortEndYear}`,
    periodLabel: `Apr ${fyStartYear} – Mar ${fyStartYear + 1}`,
    taxRegime,
    taxSlabPercent,
    totalInterestAllLoans: Math.round(totalInterestAllLoans),
    totalPrincipalAllLoans: Math.round(totalPrincipalAllLoans),
    eligibleInterest: Math.round(eligibleInterest),
    eligiblePrincipal: Math.round(eligiblePrincipal),
    sec24bClaimable,
    sec24bCap: SEC_24B_CAP,
    sec24bUnused: Math.max(0, SEC_24B_CAP - sec24bClaimable),
    sec80cClaimable,
    sec80cCap: SEC_80C_CAP,
    sec80cUnused: Math.max(0, SEC_80C_CAP - sec80cClaimable),
    estimatedTaxSaved,
    loans: breakdowns,
  };
}

/**
 * Export FY Tax Certificate Summary to clean CSV for CA / ITR / bank certificate cross-check.
 */
export function exportFyTaxToCsv(summary: FyTaxSummary): string {
  const headers = [
    'Financial Year',
    'Loan Account',
    'Account Number',
    'Category',
    'Tax Eligible',
    'Opening Balance (INR)',
    'Principal Paid (INR)',
    'Prepayments (INR)',
    'Total Principal (INR)',
    'Interest Paid (INR)',
    'Closing Balance (INR)',
    'Avg ROI (%)',
    'Effective Post-Tax ROI (%)',
  ];

  const rows = summary.loans.map((l) => [
    summary.fyLabel,
    `"${l.name}"`,
    l.accountNumber,
    l.category,
    l.eligibleForTax ? 'Yes' : 'No',
    l.openingBalance,
    l.principalPaid,
    l.prepaymentsPaid,
    l.totalPrincipalOutflow,
    l.interestPaid,
    l.closingBalance,
    l.avgRoi.toFixed(2),
    l.effectivePostTaxRoi.toFixed(2),
  ]);

  rows.push([]);
  rows.push(['Summary', summary.fyLabel, summary.periodLabel]);
  rows.push(['Tax Regime', summary.taxRegime === 'old' ? 'Old Regime' : 'New Regime']);
  rows.push(['Tax Slab (%)', `${summary.taxSlabPercent}% + 4% Cess`]);
  rows.push(['Eligible Interest (Sec 24b)', summary.eligibleInterest, 'Claimable', summary.sec24bClaimable]);
  rows.push(['Eligible Principal (Sec 80C)', summary.eligiblePrincipal, 'Claimable', summary.sec80cClaimable]);
  rows.push(['Estimated Tax Saved (INR)', summary.estimatedTaxSaved]);

  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

/**
 * Compute Indian post-tax investment corpus given gross corpus, total principal invested,
 * asset type, holding months, and income slab rate.
 */
function computePostTaxCorpus(
  grossCorpus: number,
  totalInvested: number,
  assetType: InvestmentAssetType,
  holdingMonths: number,
  taxSlabPercent: number
): { postTax: number; taxPaid: number } {
  const gains = Math.max(0, grossCorpus - totalInvested);
  if (gains <= 0) {
    return { postTax: grossCorpus, taxPaid: 0 };
  }

  if (assetType === 'tax_free') {
    return { postTax: grossCorpus, taxPaid: 0 };
  }

  if (assetType === 'equity_mf') {
    if (holdingMonths >= 12) {
      const taxableGains = Math.max(0, gains - EQUITY_LTCG_EXEMPTION);
      const taxPaid = taxableGains * EQUITY_LTCG_RATE * HEALTH_EDUCATION_CESS;
      return { postTax: grossCorpus - taxPaid, taxPaid };
    }
    const taxPaid = gains * EQUITY_STCG_RATE * HEALTH_EDUCATION_CESS;
    return { postTax: grossCorpus - taxPaid, taxPaid };
  }

  // debt_fd: taxed at income slab + 4% cess
  const slabRate = (Math.max(0, taxSlabPercent) / 100) * HEALTH_EDUCATION_CESS;
  const taxPaid = gains * slabRate;
  return { postTax: grossCorpus - taxPaid, taxPaid };
}

/**
 * Internal helper to run Prepay vs Invest at a specific expectedAnnualReturn so we can
 * both generate exact metrics and binary-search the exact break-even return %.
 */
function runPrepayVsInvestAtReturn(
  baseRows: ReturnType<typeof generateLoanSchedule>,
  prepayRows: ReturnType<typeof generateLoanSchedule>,
  inputs: PrepayVsInvestInputs,
  expectedAnnualReturn: number,
  collectCurve: boolean
): {
  horizonMonths: number;
  totalCashDeployed: number;
  guaranteedInterestSaved: number;
  prepayPostTax: number;
  prepayTaxPaid: number;
  investGross: number;
  investTaxPaid: number;
  investPostTax: number;
  curve: PrepayVsInvestPoint[];
} {
  const monthlyReturnRate = Math.pow(1 + Math.max(0, expectedAnnualReturn) / 100, 1 / 12) - 1;
  const horizonMonths = baseRows.length;
  const effectiveTaxShieldRate = inputs.applyLoanTaxShield
    ? (Math.max(0, inputs.taxSlabPercent) / 100) * HEALTH_EDUCATION_CESS
    : 0;

  let investGross = 0;
  let investInvested = 0;
  let prepayCorpusGross = 0;
  let prepayCorpusInvested = 0;
  let baseInterestFromStart = 0;
  let prepayInterestFromStart = 0;

  const yearMap = new Map<number, PrepayVsInvestPoint>();

  for (let i = 0; i < horizonMonths; i++) {
    const baseRow = baseRows[i];
    const prepayRow = i < prepayRows.length ? prepayRows[i] : null;

    // Track interest saved (net of any lost Old Regime Sec 24(b) tax deduction if toggled on)
    baseInterestFromStart += baseRow.interestPaid;
    if (prepayRow) {
      prepayInterestFromStart += prepayRow.interestPaid;
    }

    // Path B (Invest): contribute lump sum at month 0 + monthlySurplus every month
    const investContrib = (i === 0 ? inputs.lumpSumAmount : 0) + inputs.monthlySurplus;
    investGross = (investGross + investContrib) * (1 + monthlyReturnRate);
    investInvested += investContrib;

    // Path A (Prepay):
    // Both paths have IDENTICAL total monthly cash budget = baseRow.emi + investContrib.
    // Whatever cash is NOT needed by the prepaid loan (after it closes early or on its final smaller EMI)
    // is invested into the exact same asset until the baseline payoff month!
    const totalMonthBudget = baseRow.emi + investContrib;
    const prepayLoanOutflow = prepayRow ? prepayRow.emi + prepayRow.prepayment : 0;
    // Also adjust for lost annual tax benefit on lower interest if Old Regime shield is active
    const monthInterestDiff = baseRow.interestPaid - (prepayRow ? prepayRow.interestPaid : 0);
    const lostTaxShieldThisMonth = Math.max(0, monthInterestDiff) * effectiveTaxShieldRate;

    const freedCashToInvest = Math.max(0, totalMonthBudget - prepayLoanOutflow - lostTaxShieldThisMonth);
    prepayCorpusGross = (prepayCorpusGross + freedCashToInvest) * (1 + monthlyReturnRate);
    prepayCorpusInvested += freedCashToInvest;

    if (collectCurve) {
      const year = Number(baseRow.monthKey.slice(0, 4));
      const monthsSoFar = i + 1;
      const prepayPT = computePostTaxCorpus(
        prepayCorpusGross,
        prepayCorpusInvested,
        inputs.assetType,
        monthsSoFar,
        inputs.taxSlabPercent
      ).postTax;
      const investPT = computePostTaxCorpus(
        investGross,
        investInvested,
        inputs.assetType,
        monthsSoFar,
        inputs.taxSlabPercent
      ).postTax;

      // Net wealth at this point = Post-tax Investment Corpus − Remaining Loan Principal
      const prepayRemainingDebt = prepayRow ? prepayRow.closingBalance : 0;
      const baseRemainingDebt = baseRow.closingBalance;

      yearMap.set(year, {
        year,
        prepayNetWealth: Math.round(prepayPT - prepayRemainingDebt),
        investNetWealth: Math.round(investPT - baseRemainingDebt),
      });
    }
  }

  const prepayPostTaxObj = computePostTaxCorpus(
    prepayCorpusGross,
    prepayCorpusInvested,
    inputs.assetType,
    horizonMonths,
    inputs.taxSlabPercent
  );
  const investPostTaxObj = computePostTaxCorpus(
    investGross,
    investInvested,
    inputs.assetType,
    horizonMonths,
    inputs.taxSlabPercent
  );

  const rawInterestSaved = Math.max(0, baseInterestFromStart - prepayInterestFromStart);
  const guaranteedInterestSaved = rawInterestSaved * (1 - effectiveTaxShieldRate);

  return {
    horizonMonths,
    totalCashDeployed: Math.round(investInvested),
    guaranteedInterestSaved: Math.round(guaranteedInterestSaved),
    prepayPostTax: Math.round(prepayPostTaxObj.postTax),
    prepayTaxPaid: Math.round(prepayPostTaxObj.taxPaid),
    investGross: Math.round(investGross),
    investTaxPaid: Math.round(investPostTaxObj.taxPaid),
    investPostTax: Math.round(investPostTaxObj.postTax),
    curve: Array.from(yearMap.values()).sort((a, b) => a.year - b.year),
  };
}

/**
 * 2. Prepay Loan vs. Invest (SIP / FD / PPF) Arbitrage Wealth Calculator
 * Apples-to-apples over the exact remaining tenure of the selected loan:
 * Path A prepays the loan and invests freed EMIs after early closure;
 * Path B keeps the loan running and invests the lump sum & monthly surplus immediately.
 */
export function simulatePrepayVsInvest(
  loan: LoanAccount,
  inputs: PrepayVsInvestInputs,
  referenceMonth: string
): PrepayVsInvestResult {
  const baseFull = generateLoanSchedule(loan, referenceMonth);
  const baseRows = baseFull.filter((r) => !r.isPreEmi && r.monthKey >= inputs.startMonth);

  const startRow = baseRows[0] || baseFull[baseFull.length - 1];
  const loanRoi = startRow ? startRow.roi : loan.initialRoi;
  const effectiveLoanRoi = inputs.applyLoanTaxShield
    ? Number(
        (loanRoi * (1 - (Math.max(0, inputs.taxSlabPercent) / 100) * HEALTH_EDUCATION_CESS)).toFixed(2)
      )
    : loanRoi;

  // Build prepaid loan variant
  const prepaidLoan: LoanAccount = {
    ...loan,
    roiChanges: { ...loan.roiChanges },
    emiChanges: { ...loan.emiChanges },
    singleMonthEmiOverrides: loan.singleMonthEmiOverrides ? { ...loan.singleMonthEmiOverrides } : undefined,
    prepayments: { ...loan.prepayments },
    balanceOverrides: loan.balanceOverrides ? { ...loan.balanceOverrides } : undefined,
  };

  if (inputs.lumpSumAmount > 0) {
    prepaidLoan.prepayments[inputs.startMonth] =
      (prepaidLoan.prepayments[inputs.startMonth] || 0) + inputs.lumpSumAmount;
  }

  if (inputs.monthlySurplus > 0 && startRow) {
    // Add monthly surplus on top of current & any future EMI changes from startMonth onward
    prepaidLoan.emiChanges[inputs.startMonth] = Math.round(startRow.emi + inputs.monthlySurplus);
    for (const [k, v] of Object.entries(loan.emiChanges)) {
      if (k > inputs.startMonth) {
        prepaidLoan.emiChanges[k] = Math.round(v + inputs.monthlySurplus);
      }
    }
  }

  const prepayFull = generateLoanSchedule(prepaidLoan, referenceMonth);
  const prepayRows = prepayFull.filter((r) => !r.isPreEmi && r.monthKey >= inputs.startMonth);

  const run = runPrepayVsInvestAtReturn(
    baseRows,
    prepayRows,
    inputs,
    inputs.expectedAnnualReturn,
    true
  );

  // Binary search exact pre-tax return % where Invest Post-Tax == Prepay Post-Tax
  let lo = 0;
  let hi = 30;
  for (let iter = 0; iter < 24; iter++) {
    const mid = (lo + hi) / 2;
    const probe = runPrepayVsInvestAtReturn(baseRows, prepayRows, inputs, mid, false);
    if (probe.investPostTax < probe.prepayPostTax) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const breakevenPreTaxReturn = Number(((lo + hi) / 2).toFixed(2));

  const investAdvantageRupees = run.investPostTax - run.prepayPostTax;
  const winner: 'invest' | 'prepay' | 'tie' =
    Math.abs(investAdvantageRupees) < 500
      ? 'tie'
      : investAdvantageRupees > 0
        ? 'invest'
        : 'prepay';

  const baseLast = baseRows[baseRows.length - 1];
  const prepayLast = prepayRows[prepayRows.length - 1];

  return {
    loanName: loan.name,
    accountNumber: loan.accountNumber,
    loanRoi,
    effectiveLoanRoi,
    horizonMonths: run.horizonMonths,
    basePayoffLabel: baseLast ? baseLast.monthLabel : formatMonthLabel(inputs.startMonth),
    prepayPayoffLabel: prepayLast ? prepayLast.monthLabel : formatMonthLabel(inputs.startMonth),
    monthsSavedByPrepay: Math.max(0, baseRows.length - prepayRows.length),
    totalCashDeployed: run.totalCashDeployed,
    guaranteedInterestSaved: run.guaranteedInterestSaved,
    prepayPathPostTaxCorpus: run.prepayPostTax,
    prepayPathTaxPaid: run.prepayTaxPaid,
    investPathGrossCorpus: run.investGross,
    investPathTaxPaid: run.investTaxPaid,
    investPathPostTaxCorpus: run.investPostTax,
    investAdvantageRupees,
    winner,
    breakevenPreTaxReturn,
    yearlyCurve: run.curve,
  };
}

/**
 * 3. ROI Conversion Fee / Balance Transfer Break-Even Calculator
 * Compares paying an upfront conversion/processing fee (+ optional 18% GST) to reduce ROI
 * across 1 loan or multiple floating loans simultaneously.
 */
export function calculateConversionBreakeven(
  loans: LoanAccount[],
  inputs: ConversionInputs,
  referenceMonth: string
): ConversionResult {
  const selectedLoans = loans.filter((l) => inputs.loanIds.includes(l.id));
  const gstAmount = inputs.includeGst18 ? Math.round(inputs.upfrontFee * 0.18) : 0;
  const totalFeeWithGst = Math.round(inputs.upfrontFee + gstAmount);

  const loanBreakdowns: ConversionLoanBreakdown[] = [];
  const monthlyInterestSavings = new Map<string, number>();

  let grossInterestSaved = 0;
  let totalMonthlyEmiSaved = 0;
  let maxMonthsSaved = 0;

  for (const loan of selectedLoans) {
    const baseFull = generateLoanSchedule(loan, referenceMonth);
    const baseFuture = baseFull.filter((r) => !r.isPreEmi && r.monthKey >= inputs.effectiveMonth);
    if (baseFuture.length === 0) continue;

    const firstRow = baseFuture[0];
    const currentRoi = firstRow.roi;
    const newRoi = Number(Math.max(0.5, currentRoi - Math.max(0, inputs.rateDropPercent)).toFixed(2));

    const convertedLoan: LoanAccount = {
      ...loan,
      roiChanges: { ...loan.roiChanges, [inputs.effectiveMonth]: newRoi },
      emiChanges: { ...loan.emiChanges },
      singleMonthEmiOverrides: loan.singleMonthEmiOverrides
        ? { ...loan.singleMonthEmiOverrides }
        : undefined,
      prepayments: { ...loan.prepayments },
      balanceOverrides: loan.balanceOverrides ? { ...loan.balanceOverrides } : undefined,
    };

    // Strip any future ROI changes after effectiveMonth so the proposed rate applies cleanly
    for (const k of Object.keys(convertedLoan.roiChanges)) {
      if (k > inputs.effectiveMonth) {
        delete convertedLoan.roiChanges[k];
      }
    }

    let newEmi = Math.round(firstRow.emi);
    if (inputs.mode === 'reduceEmi') {
      const remainingTenure = baseFuture.length;
      newEmi = Math.round(calculateBaselinePMT(firstRow.openingBalance, newRoi, remainingTenure));
      convertedLoan.emiChanges[inputs.effectiveMonth] = newEmi;
      for (const k of Object.keys(convertedLoan.emiChanges)) {
        if (k > inputs.effectiveMonth) {
          delete convertedLoan.emiChanges[k];
        }
      }
    }

    const newFull = generateLoanSchedule(convertedLoan, referenceMonth);
    const newFuture = newFull.filter((r) => !r.isPreEmi && r.monthKey >= inputs.effectiveMonth);

    const baseInt = baseFuture.reduce((sum, r) => sum + r.interestPaid, 0);
    const newInt = newFuture.reduce((sum, r) => sum + r.interestPaid, 0);
    const saved = Math.max(0, baseInt - newInt);
    const monthsSaved = Math.max(0, baseFuture.length - newFuture.length);
    const monthlyEmiSaved = Math.max(0, Math.round(firstRow.emi) - newEmi);

    grossInterestSaved += saved;
    totalMonthlyEmiSaved += monthlyEmiSaved;
    if (monthsSaved > maxMonthsSaved) maxMonthsSaved = monthsSaved;

    // Accumulate month-by-month interest savings for exact portfolio break-even month
    const baseByMonth = new Map(baseFuture.map((r) => [r.monthKey, r.interestPaid]));
    const newByMonth = new Map(newFuture.map((r) => [r.monthKey, r.interestPaid]));
    const allMonths = new Set([...baseByMonth.keys(), ...newByMonth.keys()]);

    for (const mKey of allMonths) {
      const diff = (baseByMonth.get(mKey) || 0) - (newByMonth.get(mKey) || 0);
      monthlyInterestSavings.set(mKey, (monthlyInterestSavings.get(mKey) || 0) + diff);
    }

    const baseLast = baseFuture[baseFuture.length - 1];
    const newLast = newFuture[newFuture.length - 1];

    loanBreakdowns.push({
      loanId: loan.id,
      accountNumber: loan.accountNumber,
      name: loan.name,
      currentRoi,
      newRoi,
      remainingBalance: Math.round(firstRow.openingBalance),
      currentEmi: Math.round(firstRow.emi),
      newEmi,
      monthlyEmiSaved,
      grossInterestSaved: Math.round(saved),
      monthsSaved,
      basePayoffLabel: baseLast ? baseLast.monthLabel : formatMonthLabel(inputs.effectiveMonth),
      newPayoffLabel: newLast ? newLast.monthLabel : formatMonthLabel(inputs.effectiveMonth),
    });
  }

  // Find exact month when cumulative interest saved >= totalFeeWithGst
  const sortedMonths = Array.from(monthlyInterestSavings.keys()).sort();
  let cumulativeSaved = 0;
  let breakevenMonths: number | null = totalFeeWithGst === 0 && grossInterestSaved > 0 ? 1 : null;
  let breakevenMonthLabel: string | null =
    totalFeeWithGst === 0 && grossInterestSaved > 0
      ? formatMonthLabel(inputs.effectiveMonth)
      : null;

  if (totalFeeWithGst > 0) {
    for (let i = 0; i < sortedMonths.length; i++) {
      cumulativeSaved += monthlyInterestSavings.get(sortedMonths[i]) || 0;
      if (cumulativeSaved >= totalFeeWithGst) {
        breakevenMonths = i + 1;
        breakevenMonthLabel = formatMonthLabel(sortedMonths[i]);
        break;
      }
    }
  }

  const roundedGross = Math.round(grossInterestSaved);
  const netProfitAfterFee = roundedGross - totalFeeWithGst;
  const roiMultipleOnFee =
    totalFeeWithGst > 0 ? Number((roundedGross / totalFeeWithGst).toFixed(1)) : roundedGross > 0 ? 99 : 0;

  let verdict: ConversionResult['verdict'] = 'skip';
  let verdictTitle = 'Skip Conversion';
  let verdictReason = 'Upfront fee outweighs or barely matches the remaining interest savings.';

  if (netProfitAfterFee <= 0 || breakevenMonths === null) {
    verdict = 'skip';
    verdictTitle = 'Skip — Fee Exceeds Savings';
    verdictReason =
      'You will not recover the conversion fee over the remaining tenure. Negotiate a lower fee or larger rate cut.';
  } else if (breakevenMonths <= 12 && roiMultipleOnFee >= 3) {
    verdict = 'strong_go';
    verdictTitle = 'Strong Go — Fast Payback';
    verdictReason = `You recover the ₹${totalFeeWithGst.toLocaleString('en-IN')} fee in ${breakevenMonths} months and pocket ${roiMultipleOnFee}x in interest savings.`;
  } else if (breakevenMonths <= 24 && netProfitAfterFee >= 5000) {
    verdict = 'go';
    verdictTitle = 'Go — Worth Converting';
    verdictReason = `Fee breaks even in ${breakevenMonths} months (${breakevenMonthLabel}), yielding solid net savings if you plan to hold the loan past break-even.`;
  } else {
    verdict = 'borderline';
    verdictTitle = 'Borderline — Long Payback';
    verdictReason = `Payback takes ${breakevenMonths} months (${breakevenMonthLabel}). Only convert if you do not plan to close or refinance the loan before then.`;
  }

  return {
    effectiveMonth: inputs.effectiveMonth,
    totalFeeWithGst,
    gstAmount,
    grossInterestSaved: roundedGross,
    netProfitAfterFee,
    roiMultipleOnFee,
    breakevenMonths,
    breakevenMonthLabel,
    totalMonthlyEmiSaved,
    maxMonthsSaved,
    verdict,
    verdictTitle,
    verdictReason,
    loanBreakdowns,
  };
}

export function getDefaultNextMonth(referenceMonth: string): string {
  return addMonths(referenceMonth, 1);
}
