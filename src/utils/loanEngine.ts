import {
  DebitDayGroup,
  LoanAccount,
  LoanExpense,
  LoanRolloverOutcome,
  LoanSummary,
  PortfolioRolloverResult,
  PortfolioSummary,
  RolloverInputs,
  RolloverMilestone,
  ScheduleRow,
  StrategyOutcome,
  WhatIfComparison,
  WhatIfInputs,
} from '../types/loan';
import { DEFAULT_REFERENCE_MONTH } from '../data/seedLoans';

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export function formatShortMonth(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  return `${MONTH_NAMES[m - 1]}-${String(y).slice(-2)}`;
}

export function addMonths(monthKey: string, offset: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const total = Number(yStr) * 12 + (Number(mStr) - 1) + offset;
  const newY = Math.floor(total / 12);
  const newM = (total % 12) + 1;
  return `${newY}-${String(newM).padStart(2, '0')}`;
}

export function compareMonthKeys(a: string, b: string): number {
  return a.localeCompare(b);
}

export function getOrdinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

export function formatINR(value: number, showSign = false): string {
  const rounded = Math.round(value);
  const abs = Math.abs(rounded);
  const formatted = abs.toLocaleString('en-IN');
  if (rounded < 0) return `-₹${formatted}`;
  if (showSign && rounded > 0) return `+₹${formatted}`;
  return `₹${formatted}`;
}

export function formatINRCompact(value: number, showSign = false): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : showSign && value > 0 ? '+' : '';
  if (abs >= 1e7) {
    return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
  }
  if (abs >= 1e5) {
    return `${sign}₹${(abs / 1e5).toFixed(2)} L`;
  }
  return `${sign}₹${Math.round(abs).toLocaleString('en-IN')}`;
}

export function formatDuration(months: number): string {
  const m = Math.max(0, Math.round(months));
  const years = Math.floor(m / 12);
  const rem = m % 12;
  if (years === 0) return `${rem}m`;
  if (rem === 0) return `${years}y`;
  return `${years}y ${rem}m`;
}

/**
 * Standard reducing-balance PMT formula matching Excel/Google Sheets =PMT(rate/12, nper, -pv)
 */
export function calculateBaselinePMT(
  principal: number,
  annualRoiPercent: number,
  tenureMonths: number
): number {
  if (principal <= 0 || tenureMonths <= 0) return 0;
  const r = annualRoiPercent / 1200;
  if (r === 0) return principal / tenureMonths;
  const factor = Math.pow(1 + r, tenureMonths);
  return (principal * r * factor) / (factor - 1);
}

/**
 * Exact spreadsheet baseline formula:
 * Original Total Interest = (PMT(initialRoi/12, N, P) * N) - P + Pre-EMI
 */
export function calculateOriginalInterest(loan: LoanAccount): number {
  const pmt = calculateBaselinePMT(
    loan.principal,
    loan.initialRoi,
    loan.originalTenureMonths
  );
  const totalPayment = pmt * loan.originalTenureMonths;
  return Math.round(totalPayment - loan.principal + (loan.preEmiAmount || 0));
}

function resolveEffectiveMapValue(
  map: Record<string, number> | undefined,
  monthKey: string,
  fallback: number
): { value: number; changed: boolean } {
  if (!map) return { value: fallback, changed: false };
  const keys = Object.keys(map).sort(compareMonthKeys);
  let current = fallback;
  let changed = false;
  for (const k of keys) {
    if (k <= monthKey) {
      if (k === monthKey && map[k] !== current) {
        changed = true;
      }
      current = map[k];
    } else {
      break;
    }
  }
  return { value: current, changed };
}

/**
 * Generates the exact month-by-month floating-rate reducing-balance amortization schedule.
 * - Includes Pre-EMI row (Month 0) when preEmiAmount > 0
 * - Supports interest-only moratorium months (principal = 0, balance unchanged)
 * - Supports floating ROI changes, stepped EMI changes, single-month overrides, and lump-sum prepayments
 * - Cleanly caps closing balance at ₹0 on the final payoff month (eliminating trailing negative balances)
 */
export function generateLoanSchedule(
  loan: LoanAccount,
  referenceMonthKey: string = DEFAULT_REFERENCE_MONTH
): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  const interestOnlySet = new Set(loan.interestOnlyMonths || []);
  const maxMonths = Math.max(loan.originalTenureMonths + 240, 600);

  let balance = loan.principal;
  let cumulativeInterest = 0;
  let cumulativePrincipal = 0;

  // Month 0: Pre-EMI row
  if (loan.preEmiAmount > 0) {
    cumulativeInterest += loan.preEmiAmount;
    const preRoi = resolveEffectiveMapValue(loan.roiChanges, loan.preEmiMonth, loan.initialRoi).value;
    const preDisplayRoi = resolveEffectiveMapValue(
      loan.displayRoiChanges || loan.roiChanges,
      loan.preEmiMonth,
      loan.initialRoi
    ).value;
    rows.push({
      monthIndex: 0,
      monthKey: loan.preEmiMonth,
      monthLabel: formatMonthLabel(loan.preEmiMonth),
      openingBalance: balance,
      emi: loan.preEmiAmount,
      roi: preRoi,
      displayRoi: preDisplayRoi,
      principalPaid: 0,
      interestPaid: loan.preEmiAmount,
      prepayment: 0,
      closingBalance: balance,
      cumulativeInterest,
      cumulativePrincipal: 0,
      isPreEmi: true,
      isInterestOnly: true,
      isRoiChange: false,
      isEmiChange: false,
      isSingleMonthEmi: false,
      isPrepayment: false,
      isReconciled: false,
      reconciliationDelta: 0,
      isPast: compareMonthKeys(loan.preEmiMonth, referenceMonthKey) < 0,
      isCurrent: loan.preEmiMonth === referenceMonthKey,
    });
  }

  const defaultEmi = Math.round(
    calculateBaselinePMT(loan.principal, loan.initialRoi, loan.originalTenureMonths)
  );

  let prevRoi = loan.initialRoi;
  let prevDisplayRoi = loan.initialRoi;
  let prevOngoingEmi = resolveEffectiveMapValue(loan.emiChanges, loan.startMonth, defaultEmi).value;

  for (let i = 1; i <= maxMonths && balance > 0.5; i++) {
    const monthKey = addMonths(loan.startMonth, i - 1);
    const openingBalance = balance;

    const roi = resolveEffectiveMapValue(loan.roiChanges, monthKey, loan.initialRoi).value;
    const displayRoi = resolveEffectiveMapValue(
      loan.displayRoiChanges || loan.roiChanges,
      monthKey,
      loan.initialRoi
    ).value;
    const ongoingEmi = resolveEffectiveMapValue(loan.emiChanges, monthKey, defaultEmi).value;
    const singleMonthEmi = loan.singleMonthEmiOverrides?.[monthKey];
    const isSingleMonthEmi = singleMonthEmi !== undefined;
    const scheduledEmi = isSingleMonthEmi ? singleMonthEmi : ongoingEmi;
    const rawPrepayment = loan.prepayments?.[monthKey] || 0;

    const isRoiChange = i > 1 && Math.abs(displayRoi - prevDisplayRoi) > 1e-6;
    const isEmiChange =
      isSingleMonthEmi || (i > 1 && Math.abs(ongoingEmi - prevOngoingEmi) > 1e-6);

    const monthlyInterest = (openingBalance * roi) / 1200;
    const isInterestOnly = interestOnlySet.has(monthKey);

    let actualEmi = scheduledEmi;
    let interestPaid = monthlyInterest;
    let principalFromEmi = 0;
    let prepayment = rawPrepayment;

    if (isInterestOnly) {
      principalFromEmi = 0;
      interestPaid = monthlyInterest;
      actualEmi = scheduledEmi;
    } else {
      const totalDue = openingBalance + monthlyInterest;
      if (scheduledEmi >= totalDue) {
        actualEmi = totalDue;
        principalFromEmi = openingBalance;
        prepayment = 0;
      } else {
        principalFromEmi = scheduledEmi - monthlyInterest;
        const remainingAfterEmi = Math.max(0, openingBalance - principalFromEmi);
        prepayment = Math.min(rawPrepayment, remainingAfterEmi);
      }
    }

    const formulaClosingBalance = Math.max(0, openingBalance - principalFromEmi - prepayment);
    const pinnedBalance = loan.balanceOverrides?.[monthKey];
    const isReconciled = pinnedBalance !== undefined && Number.isFinite(pinnedBalance);
    const closingBalance = isReconciled ? Math.max(0, pinnedBalance) : formulaClosingBalance;
    const reconciliationDelta = isReconciled ? Math.round(closingBalance - formulaClosingBalance) : 0;

    const totalPrincipalReduction = Math.max(0, openingBalance - closingBalance);

    cumulativeInterest += interestPaid;
    cumulativePrincipal += totalPrincipalReduction;
    balance = closingBalance;

    rows.push({
      monthIndex: i,
      monthKey,
      monthLabel: formatMonthLabel(monthKey),
      openingBalance,
      emi: actualEmi,
      roi,
      displayRoi,
      principalPaid: principalFromEmi,
      interestPaid,
      prepayment,
      closingBalance,
      cumulativeInterest,
      cumulativePrincipal,
      isPreEmi: false,
      isInterestOnly,
      isRoiChange,
      isEmiChange,
      isSingleMonthEmi,
      isPrepayment: prepayment > 0,
      isReconciled,
      reconciliationDelta,
      isPast: compareMonthKeys(monthKey, referenceMonthKey) < 0,
      isCurrent: monthKey === referenceMonthKey,
    });

    prevRoi = roi;
    prevDisplayRoi = displayRoi;
    prevOngoingEmi = ongoingEmi;

    // Prevent runaway loop if EMI does not cover interest after 50 years
    if (i === maxMonths && balance > 0) {
      break;
    }
  }

  return rows;
}

export function summarizeLoan(
  loan: LoanAccount,
  expenses: LoanExpense[],
  referenceMonthKey: string = DEFAULT_REFERENCE_MONTH
): LoanSummary {
  const schedule = generateLoanSchedule(loan, referenceMonthKey);
  const emiRows = schedule.filter((r) => !r.isPreEmi);
  const baselineEmi = Math.round(
    calculateBaselinePMT(loan.principal, loan.initialRoi, loan.originalTenureMonths)
  );
  const originalTotalInterest = calculateOriginalInterest(loan);
  const updatedTotalInterest = Math.round(
    schedule.reduce((acc, r) => acc + r.interestPaid, 0)
  );
  const interestSaved = originalTotalInterest - updatedTotalInterest;

  // Find current month row (or latest row <= referenceMonthKey)
  let currentRow = schedule.find((r) => r.monthKey === referenceMonthKey) || null;
  if (!currentRow) {
    const pastRows = schedule.filter(
      (r) => compareMonthKeys(r.monthKey, referenceMonthKey) <= 0
    );
    currentRow = pastRows.length > 0 ? pastRows[pastRows.length - 1] : schedule[0] || null;
  }

  const lastRow = emiRows[emiRows.length - 1] || schedule[schedule.length - 1];
  const firstEmiRow = emiRows[0] || null;
  const isBeforeStart =
    firstEmiRow !== null && compareMonthKeys(referenceMonthKey, firstEmiRow.monthKey) < 0;
  const isAlreadyPaidOff =
    currentRow !== null &&
    lastRow !== undefined &&
    compareMonthKeys(referenceMonthKey, lastRow.monthKey) > 0;

  const sanctionedAmount = Math.max(
    loan.principal,
    loan.originalSanctionedAmount && loan.originalSanctionedAmount > 0
      ? loan.originalSanctionedAmount
      : loan.principal
  );

  const remainingBalance = isAlreadyPaidOff
    ? 0
    : isBeforeStart
      ? Math.round(loan.principal)
      : currentRow
        ? Math.round(currentRow.closingBalance)
        : loan.principal;

  const principalPaidToDate = Math.max(0, sanctionedAmount - remainingBalance);
  const interestPaidToDate =
    isBeforeStart ? 0 : currentRow ? Math.round(currentRow.cumulativeInterest) : 0;
  const totalPrepayments = Math.round(
    schedule.reduce((acc, r) => acc + r.prepayment, 0)
  );

  const currentEmi = isAlreadyPaidOff
    ? 0
    : isBeforeStart && firstEmiRow
      ? Math.round(firstEmiRow.emi)
      : currentRow
        ? Math.round(currentRow.emi)
        : baselineEmi;

  const currentRoi =
    isBeforeStart && firstEmiRow
      ? firstEmiRow.displayRoi
      : currentRow
        ? currentRow.displayRoi
        : loan.initialRoi;
  const monthsElapsed = emiRows.filter(
    (r) => compareMonthKeys(r.monthKey, referenceMonthKey) <= 0
  ).length;
  const totalActualMonths = emiRows.length;
  const remainingMonths = Math.max(0, totalActualMonths - monthsElapsed);
  const monthsSaved = loan.originalTenureMonths - totalActualMonths;

  const payoffMonthKey = lastRow ? lastRow.monthKey : loan.startMonth;
  const payoffLabel = formatMonthLabel(payoffMonthKey);

  const loanExpenses = expenses.filter((e) => e.loanId === loan.id);
  const grossCharges = loanExpenses
    .filter((e) => e.amount > 0)
    .reduce((acc, e) => acc + e.amount, 0);
  const creditsReversals = loanExpenses
    .filter((e) => e.amount < 0)
    .reduce((acc, e) => acc + e.amount, 0);
  const netCharges = grossCharges + creditsReversals;
  const trueCostOfBorrowing = loan.principal + updatedTotalInterest + netCharges;
  const progressPercent =
    sanctionedAmount > 0
      ? Math.min(100, Math.max(0, (principalPaidToDate / sanctionedAmount) * 100))
      : 0;

  return {
    loan,
    baselineEmi,
    originalTotalInterest,
    updatedTotalInterest,
    interestSaved,
    currentMonthKey: referenceMonthKey,
    currentRow,
    remainingBalance,
    principalPaidToDate,
    interestPaidToDate,
    totalPrepayments,
    currentEmi,
    currentRoi,
    monthsElapsed,
    remainingMonths,
    totalActualMonths,
    monthsSaved,
    payoffMonthKey,
    payoffLabel,
    netCharges,
    grossCharges,
    creditsReversals,
    trueCostOfBorrowing,
    progressPercent,
  };
}

export function computeDebitCalendar(loanSummaries: LoanSummary[]): DebitDayGroup[] {
  const byDay = new Map<number, DebitDayGroup>();
  for (const s of loanSummaries) {
    if (s.currentEmi <= 0) continue;
    const day = s.loan.debitDay;
    const existing = byDay.get(day) || {
      debitDay: day,
      label: `${getOrdinalDay(day)} of Month`,
      totalEmi: 0,
      loans: [],
    };
    existing.totalEmi += s.currentEmi;
    existing.loans.push({
      id: s.loan.id,
      accountNumber: s.loan.accountNumber,
      name: s.loan.name,
      shortName: s.loan.shortName,
      emi: s.currentEmi,
      roi: s.currentRoi,
    });
    byDay.set(day, existing);
  }
  return Array.from(byDay.values()).sort((a, b) => a.debitDay - b.debitDay);
}

export function summarizePortfolio(
  loans: LoanAccount[],
  expenses: LoanExpense[],
  referenceMonthKey: string = DEFAULT_REFERENCE_MONTH
): PortfolioSummary {
  const loanSummaries = loans.map((l) => summarizeLoan(l, expenses, referenceMonthKey));

  const totalSanctioned = loanSummaries.reduce(
    (acc, s) =>
      acc +
      Math.max(
        s.loan.principal,
        s.loan.originalSanctionedAmount && s.loan.originalSanctionedAmount > 0
          ? s.loan.originalSanctionedAmount
          : s.loan.principal
      ),
    0
  );
  const totalRemainingBalance = loanSummaries.reduce((acc, s) => acc + s.remainingBalance, 0);
  const totalPrincipalPaidToDate = loanSummaries.reduce((acc, s) => acc + s.principalPaidToDate, 0);
  const totalMonthlyEmi = loanSummaries.reduce((acc, s) => acc + s.currentEmi, 0);

  const weightedRoiNumerator = loanSummaries.reduce(
    (acc, s) => acc + s.remainingBalance * s.currentRoi,
    0
  );
  const weightedAvgRoi =
    totalRemainingBalance > 0
      ? Number((weightedRoiNumerator / totalRemainingBalance).toFixed(2))
      : 0;

  const totalOriginalInterest = loanSummaries.reduce((acc, s) => acc + s.originalTotalInterest, 0);
  const totalUpdatedInterest = loanSummaries.reduce((acc, s) => acc + s.updatedTotalInterest, 0);
  const totalInterestSaved = totalOriginalInterest - totalUpdatedInterest;
  const totalPrepayments = loanSummaries.reduce((acc, s) => acc + s.totalPrepayments, 0);

  // Include all expenses (even if orphaned, though normally attached to loans)
  const totalGrossCharges = expenses
    .filter((e) => e.amount > 0)
    .reduce((acc, e) => acc + e.amount, 0);
  const totalCreditsReversals = expenses
    .filter((e) => e.amount < 0)
    .reduce((acc, e) => acc + e.amount, 0);
  const totalNetCharges = totalGrossCharges + totalCreditsReversals;
  const totalTrueCostOfBorrowing = totalSanctioned + totalUpdatedInterest + totalNetCharges;

  const latestPayoff = loanSummaries.reduce(
    (max, s) => (compareMonthKeys(s.payoffMonthKey, max) > 0 ? s.payoffMonthKey : max),
    referenceMonthKey
  );

  return {
    referenceMonthKey,
    totalSanctioned,
    totalRemainingBalance,
    totalPrincipalPaidToDate,
    totalMonthlyEmi,
    weightedAvgRoi,
    totalOriginalInterest,
    totalUpdatedInterest,
    totalInterestSaved,
    totalNetCharges,
    totalGrossCharges,
    totalCreditsReversals,
    totalTrueCostOfBorrowing,
    totalPrepayments,
    finalDebtFreeMonthKey: latestPayoff,
    finalDebtFreeLabel: formatMonthLabel(latestPayoff),
    debitGroups: computeDebitCalendar(loanSummaries),
    loanSummaries,
  };
}

/**
 * Applies a repo-rate delta (e.g. -0.25% or +0.25%) across selected loans from an effective month onward.
 * Preserves all historical ROI entries before `effectiveMonth` and shifts any future entries by delta.
 */
export function applyBulkRoiDelta(
  loans: LoanAccount[],
  selectedLoanIds: string[],
  effectiveMonth: string,
  deltaPercent: number
): LoanAccount[] {
  const idSet = new Set(selectedLoanIds);
  return loans.map((loan) => {
    if (!idSet.has(loan.id)) return loan;
    const currentEffective = resolveEffectiveMapValue(
      loan.roiChanges,
      effectiveMonth,
      loan.initialRoi
    ).value;
    const newRoi = Number(Math.max(0.5, currentEffective + deltaPercent).toFixed(2));
    const nextRoiChanges: Record<string, number> = { ...loan.roiChanges };
    // Shift any future entries strictly after effectiveMonth as well
    for (const k of Object.keys(nextRoiChanges)) {
      if (compareMonthKeys(k, effectiveMonth) > 0) {
        nextRoiChanges[k] = Number(Math.max(0.5, nextRoiChanges[k] + deltaPercent).toFixed(2));
      }
    }
    nextRoiChanges[effectiveMonth] = newRoi;

    let nextDisplayRoiChanges = loan.displayRoiChanges ? { ...loan.displayRoiChanges } : undefined;
    if (nextDisplayRoiChanges) {
      const currDisplay = resolveEffectiveMapValue(
        nextDisplayRoiChanges,
        effectiveMonth,
        loan.initialRoi
      ).value;
      for (const k of Object.keys(nextDisplayRoiChanges)) {
        if (compareMonthKeys(k, effectiveMonth) > 0) {
          nextDisplayRoiChanges[k] = Number(
            Math.max(0.5, nextDisplayRoiChanges[k] + deltaPercent).toFixed(2)
          );
        }
      }
      nextDisplayRoiChanges[effectiveMonth] = Number(
        Math.max(0.5, currDisplay + deltaPercent).toFixed(2)
      );
    }

    return {
      ...loan,
      roiChanges: nextRoiChanges,
      displayRoiChanges: nextDisplayRoiChanges,
    };
  });
}

/**
 * Page 25 inspired What-If & Reduce Tenure vs. Reduce EMI Comparator.
 * Compares:
 * 1) Baseline (current trajectory)
 * 2) Reduce Tenure (apply prepayment + optional extra EMI + optional ROI delta, keep EMI at least current level)
 * 3) Reduce EMI (apply prepayment + optional ROI delta, recalibrate EMI downward to keep the same remaining tenure)
 */
export function compareReduceTenureVsReduceEmi(
  loan: LoanAccount,
  inputs: WhatIfInputs,
  referenceMonthKey: string = DEFAULT_REFERENCE_MONTH
): WhatIfComparison {
  const baseSchedule = generateLoanSchedule(loan, referenceMonthKey);
  const baseEmiRows = baseSchedule.filter((r) => !r.isPreEmi);
  const baseTotalInterest = Math.round(baseSchedule.reduce((a, r) => a + r.interestPaid, 0));
  const baseStartIdx = baseEmiRows.findIndex(
    (r) => compareMonthKeys(r.monthKey, inputs.startMonth) >= 0
  );
  const effectiveStartIdx = baseStartIdx >= 0 ? baseStartIdx : Math.max(0, baseEmiRows.length - 1);
  const startRow = baseEmiRows[effectiveStartIdx];
  const baseRemainingMonths = Math.max(1, baseEmiRows.length - effectiveStartIdx);
  const baseLastRow = baseEmiRows[baseEmiRows.length - 1];

  const currentEmiAtStart = startRow ? Math.round(startRow.emi) : Math.round(calculateBaselinePMT(loan.principal, loan.initialRoi, loan.originalTenureMonths));
  const currentRoiAtStart = startRow ? startRow.roi : loan.initialRoi;

  // Build Option A: Reduce Tenure (Keep EMI + extra monthly EMI, apply lump-sum prepayment & ROI delta)
  const reduceTenureLoan: LoanAccount = {
    ...loan,
    roiChanges: { ...loan.roiChanges },
    displayRoiChanges: loan.displayRoiChanges ? { ...loan.displayRoiChanges } : undefined,
    emiChanges: { ...loan.emiChanges },
    prepayments: { ...loan.prepayments },
  };

  if (inputs.lumpSumPrepayment > 0) {
    reduceTenureLoan.prepayments[inputs.startMonth] =
      (reduceTenureLoan.prepayments[inputs.startMonth] || 0) + inputs.lumpSumPrepayment;
  }
  if (inputs.monthlyExtraEmi !== 0) {
    reduceTenureLoan.emiChanges[inputs.startMonth] = Math.max(
      500,
      currentEmiAtStart + inputs.monthlyExtraEmi
    );
  }
  if (inputs.roiDelta !== 0) {
    const newRoi = Number(Math.max(0.5, currentRoiAtStart + inputs.roiDelta).toFixed(2));
    reduceTenureLoan.roiChanges[inputs.startMonth] = newRoi;
    if (reduceTenureLoan.displayRoiChanges) {
      reduceTenureLoan.displayRoiChanges[inputs.startMonth] = newRoi;
    }
  }

  const reduceTenureSchedule = generateLoanSchedule(reduceTenureLoan, referenceMonthKey);
  const rtEmiRows = reduceTenureSchedule.filter((r) => !r.isPreEmi);
  const rtTotalInterest = Math.round(
    reduceTenureSchedule.reduce((a, r) => a + r.interestPaid, 0)
  );
  const rtRemainingMonths = Math.max(
    0,
    rtEmiRows.filter((r) => compareMonthKeys(r.monthKey, inputs.startMonth) >= 0).length
  );
  const rtLastRow = rtEmiRows[rtEmiRows.length - 1];

  // Build Option B: Reduce EMI (Keep remaining tenure identical to baseline, lower EMI after prepayment/ROI delta)
  const reduceEmiLoan: LoanAccount = {
    ...loan,
    roiChanges: { ...loan.roiChanges },
    displayRoiChanges: loan.displayRoiChanges ? { ...loan.displayRoiChanges } : undefined,
    emiChanges: { ...loan.emiChanges },
    prepayments: { ...loan.prepayments },
  };

  const simRoi = Number(Math.max(0.5, currentRoiAtStart + inputs.roiDelta).toFixed(2));
  if (inputs.roiDelta !== 0) {
    reduceEmiLoan.roiChanges[inputs.startMonth] = simRoi;
    if (reduceEmiLoan.displayRoiChanges) {
      reduceEmiLoan.displayRoiChanges[inputs.startMonth] = simRoi;
    }
  }
  if (inputs.lumpSumPrepayment > 0) {
    reduceEmiLoan.prepayments[inputs.startMonth] =
      (reduceEmiLoan.prepayments[inputs.startMonth] || 0) + inputs.lumpSumPrepayment;
  }

  // Compute the reduced EMI required to amortize post-prepayment principal over remaining tenure
  const openingAtStart = startRow ? startRow.openingBalance : loan.principal;
  const principalAfterLumpSum = Math.max(0, openingAtStart - inputs.lumpSumPrepayment);
  const recalibratedEmi =
    principalAfterLumpSum <= 0
      ? 0
      : Math.round(calculateBaselinePMT(principalAfterLumpSum, simRoi, baseRemainingMonths));

  const nextMonthAfterStart = addMonths(inputs.startMonth, 1);
  if (recalibratedEmi > 0) {
    // Apply recalibrated EMI from the month following prepayment (or immediately if no prepayment)
    const targetEmiMonth = inputs.lumpSumPrepayment > 0 ? nextMonthAfterStart : inputs.startMonth;
    reduceEmiLoan.emiChanges[targetEmiMonth] = recalibratedEmi;
  }

  const reduceEmiSchedule = generateLoanSchedule(reduceEmiLoan, referenceMonthKey);
  const reEmiRows = reduceEmiSchedule.filter((r) => !r.isPreEmi);
  const reTotalInterest = Math.round(
    reduceEmiSchedule.reduce((a, r) => a + r.interestPaid, 0)
  );
  const reRemainingMonths = Math.max(
    0,
    reEmiRows.filter((r) => compareMonthKeys(r.monthKey, inputs.startMonth) >= 0).length
  );
  const reLastRow = reEmiRows[reEmiRows.length - 1];

  const baseline: StrategyOutcome = {
    label: 'Current Plan',
    newEmi: currentEmiAtStart,
    totalInterest: baseTotalInterest,
    interestSavedVsCurrent: 0,
    monthsRemaining: baseRemainingMonths,
    monthsSavedVsCurrent: 0,
    payoffLabel: baseLastRow ? baseLastRow.monthLabel : formatMonthLabel(loan.startMonth),
    schedule: baseSchedule,
  };

  const reduceTenure: StrategyOutcome = {
    label: 'Reduce Tenure (Keep EMI)',
    newEmi: Math.max(500, currentEmiAtStart + inputs.monthlyExtraEmi),
    totalInterest: rtTotalInterest,
    interestSavedVsCurrent: baseTotalInterest - rtTotalInterest,
    monthsRemaining: rtRemainingMonths,
    monthsSavedVsCurrent: baseRemainingMonths - rtRemainingMonths,
    payoffLabel: rtLastRow ? rtLastRow.monthLabel : formatMonthLabel(loan.startMonth),
    schedule: reduceTenureSchedule,
  };

  const reduceEmi: StrategyOutcome = {
    label: 'Reduce EMI (Keep Tenure)',
    newEmi: recalibratedEmi,
    totalInterest: reTotalInterest,
    interestSavedVsCurrent: baseTotalInterest - reTotalInterest,
    monthsRemaining: reRemainingMonths,
    monthsSavedVsCurrent: baseRemainingMonths - reRemainingMonths,
    payoffLabel: reLastRow ? reLastRow.monthLabel : formatMonthLabel(loan.startMonth),
    schedule: reduceEmiSchedule,
  };

  return {
    baseline,
    reduceTenure,
    reduceEmi,
    tenureAdvantageRupees: reduceEmi.totalInterest - reduceTenure.totalInterest,
    tenureAdvantageMonths: reduceEmi.monthsRemaining - reduceTenure.monthsRemaining,
  };
}

function monthDiff(fromMonth: string, toMonth: string): number {
  const [fy, fm] = fromMonth.split('-').map(Number);
  const [ty, tm] = toMonth.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

/**
 * Multi-Loan Portfolio Rollover / Avalanche / Snowball / Home-First Planner.
 * Simulates ALL active loans simultaneously month-by-month from `startMonth` until ₹0:
 * - When any loan closes, its freed EMI rolls over into the highest-priority remaining loan
 *   (if `rolloverFreedEmis` is enabled), keeping total monthly outflow constant while accelerating debt freedom.
 * - Optional extra monthly budget & one-time prepayment pool are directed by the chosen strategy.
 */
export function simulatePortfolioRollover(
  loans: LoanAccount[],
  inputs: RolloverInputs
): PortfolioRolloverResult {
  const startMonth = inputs.startMonth;
  const prevMonth = addMonths(startMonth, -1);

  interface SimState {
    loan: LoanAccount;
    startingBalance: number;
    balance: number;
    baseEmi: number;
    currentRoi: number;
    remainingInterest: number;
    payoffMonthKey: string;
    closed: boolean;
  }

  // First extract each loan's baseline trajectory from startMonth onward
  const baseData = loans.map((loan) => {
    const fullSchedule = generateLoanSchedule(loan, prevMonth);
    const futureRows = fullSchedule.filter(
      (r) => !r.isPreEmi && compareMonthKeys(r.monthKey, startMonth) >= 0
    );
    const firstFuture = futureRows[0];
    const lastFuture = futureRows[futureRows.length - 1];
    const startingBalance = firstFuture ? firstFuture.openingBalance : 0;
    const baseEmi = firstFuture ? Math.round(firstFuture.emi) : 0;
    const currentRoi = firstFuture ? firstFuture.roi : loan.initialRoi;
    const baseRemainingInterest = Math.round(
      futureRows.reduce((acc, r) => acc + r.interestPaid, 0)
    );
    const basePayoffMonthKey = lastFuture ? lastFuture.monthKey : prevMonth;

    // Map year -> closing balance in Dec (or last month of year)
    const yearBalances = new Map<number, number>();
    for (const r of futureRows) {
      yearBalances.set(Number(r.monthKey.slice(0, 4)), r.closingBalance);
    }

    return {
      loan,
      startingBalance,
      baseEmi,
      currentRoi,
      baseRemainingInterest,
      basePayoffMonthKey,
      yearBalances,
    };
  });

  const activeBase = baseData.filter((d) => d.startingBalance > 0.5);
  const monthlyBudgetBaseline = activeBase.reduce((acc, d) => acc + d.baseEmi, 0);
  const monthlyBudgetOptimized = monthlyBudgetBaseline + Math.max(0, inputs.extraMonthlyBudget);

  const states: SimState[] = activeBase.map((d) => ({
    loan: d.loan,
    startingBalance: d.startingBalance,
    balance: d.startingBalance,
    baseEmi: d.baseEmi,
    currentRoi: d.currentRoi,
    remainingInterest: 0,
    payoffMonthKey: startMonth,
    closed: false,
  }));

  const pickPriorityOrder = (list: SimState[]): SimState[] => {
    const open = list.filter((s) => !s.closed && s.balance > 0.5);
    return [...open].sort((a, b) => {
      if (inputs.strategy === 'avalanche') {
        if (Math.abs(b.currentRoi - a.currentRoi) > 1e-6) return b.currentRoi - a.currentRoi;
        return b.balance - a.balance;
      }
      if (inputs.strategy === 'snowball') {
        if (Math.abs(a.balance - b.balance) > 1) return a.balance - b.balance;
        return b.currentRoi - a.currentRoi;
      }
      // homeFirst: Home Loan category first, then largest remaining balance
      const aHome = a.loan.category === 'Home Loan' ? 1 : 0;
      const bHome = b.loan.category === 'Home Loan' ? 1 : 0;
      if (bHome !== aHome) return bHome - aHome;
      return b.balance - a.balance;
    });
  };

  // Apply one-time prepayment pool right at startMonth according to strategy
  let poolLeft = Math.max(0, inputs.oneTimePoolPrepayment);
  if (poolLeft > 0) {
    for (const target of pickPriorityOrder(states)) {
      if (poolLeft <= 0) break;
      const applied = Math.min(poolLeft, target.balance);
      target.balance -= applied;
      poolLeft -= applied;
      if (target.balance <= 0.5) {
        target.balance = 0;
        target.closed = true;
        target.payoffMonthKey = startMonth;
      }
    }
  }

  const milestones: RolloverMilestone[] = [];
  const optimizedYearTotals = new Map<number, number>();
  const startYear = Number(startMonth.slice(0, 4));
  optimizedYearTotals.set(
    startYear - 1,
    Math.round(activeBase.reduce((acc, d) => acc + d.startingBalance, 0))
  );

  let freedEmiPool = 0;
  // Include any loans paid off immediately by one-time pool
  for (const s of states) {
    if (s.closed && inputs.rolloverFreedEmis) {
      freedEmiPool += s.baseEmi;
      const nextTarget = pickPriorityOrder(states)[0] || null;
      milestones.push({
        monthKey: startMonth,
        monthLabel: formatMonthLabel(startMonth),
        closedLoanName: s.loan.name,
        freedEmi: s.baseEmi,
        redirectedToName: nextTarget ? nextTarget.loan.name : null,
      });
    }
  }

  const maxMonths = 480;
  let monthOffset = 0;
  while (monthOffset < maxMonths && states.some((s) => !s.closed && s.balance > 0.5)) {
    const monthKey = addMonths(startMonth, monthOffset);
    let surplusThisMonth =
      Math.max(0, inputs.extraMonthlyBudget) + (inputs.rolloverFreedEmis ? freedEmiPool : 0);

    // Step 1: Pay each open loan's scheduled base EMI + accrue interest
    for (const s of states) {
      if (s.closed || s.balance <= 0.5) continue;
      const roi = resolveEffectiveMapValue(s.loan.roiChanges, monthKey, s.loan.initialRoi).value;
      s.currentRoi = roi;
      const interest = (s.balance * roi) / 1200;
      const scheduledEmi = s.baseEmi;
      const totalDue = s.balance + interest;

      s.remainingInterest += interest;

      if (scheduledEmi >= totalDue) {
        const leftover = scheduledEmi - totalDue;
        s.balance = 0;
        s.closed = true;
        s.payoffMonthKey = monthKey;
        if (inputs.rolloverFreedEmis) {
          surplusThisMonth += leftover;
          freedEmiPool += s.baseEmi;
        }
        const nextTarget = pickPriorityOrder(states)[0] || null;
        milestones.push({
          monthKey,
          monthLabel: formatMonthLabel(monthKey),
          closedLoanName: s.loan.name,
          freedEmi: s.baseEmi,
          redirectedToName: nextTarget ? nextTarget.loan.name : null,
        });
      } else {
        const principal = scheduledEmi - interest;
        s.balance = Math.max(0, s.balance - principal);
      }
    }

    // Step 2: Apply surplus budget (extra monthly + rolled-over freed EMIs) by strategy
    if (surplusThisMonth > 0.5) {
      for (const target of pickPriorityOrder(states)) {
        if (surplusThisMonth <= 0.5) break;
        const applied = Math.min(surplusThisMonth, target.balance);
        target.balance -= applied;
        surplusThisMonth -= applied;
        if (target.balance <= 0.5) {
          target.balance = 0;
          target.closed = true;
          target.payoffMonthKey = monthKey;
          if (inputs.rolloverFreedEmis) {
            freedEmiPool += target.baseEmi;
          }
          const nextTarget = pickPriorityOrder(states)[0] || null;
          milestones.push({
            monthKey,
            monthLabel: formatMonthLabel(monthKey),
            closedLoanName: target.loan.name,
            freedEmi: target.baseEmi,
            redirectedToName: nextTarget ? nextTarget.loan.name : null,
          });
        }
      }
    }

    const yr = Number(monthKey.slice(0, 4));
    const totalRemaining = states.reduce((acc, s) => acc + s.balance, 0);
    optimizedYearTotals.set(yr, Math.round(totalRemaining));

    monthOffset++;
  }

  const loanOutcomes: LoanRolloverOutcome[] = baseData.map((bd) => {
    const st = states.find((s) => s.loan.id === bd.loan.id);
    const newInt = st ? Math.round(st.remainingInterest) : 0;
    const newPayoff = st ? st.payoffMonthKey : bd.basePayoffMonthKey;
    return {
      loanId: bd.loan.id,
      accountNumber: bd.loan.accountNumber,
      name: bd.loan.name,
      currentRoi: bd.currentRoi,
      startingBalance: Math.round(bd.startingBalance),
      basePayoffMonthKey: bd.basePayoffMonthKey,
      basePayoffLabel: formatMonthLabel(bd.basePayoffMonthKey),
      newPayoffMonthKey: newPayoff,
      newPayoffLabel: formatMonthLabel(newPayoff),
      monthsSaved: Math.max(0, monthDiff(newPayoff, bd.basePayoffMonthKey)),
      baseRemainingInterest: bd.baseRemainingInterest,
      newRemainingInterest: newInt,
      interestSaved: Math.max(0, bd.baseRemainingInterest - newInt),
    };
  });

  const baseRemainingInterest = loanOutcomes.reduce((a, o) => a + o.baseRemainingInterest, 0);
  const newRemainingInterest = loanOutcomes.reduce((a, o) => a + o.newRemainingInterest, 0);
  const totalInterestSaved = Math.max(0, baseRemainingInterest - newRemainingInterest);

  const baseDebtFreeMonthKey = loanOutcomes.reduce(
    (max, o) => (compareMonthKeys(o.basePayoffMonthKey, max) > 0 ? o.basePayoffMonthKey : max),
    startMonth
  );
  const newDebtFreeMonthKey = loanOutcomes.reduce(
    (max, o) => (compareMonthKeys(o.newPayoffMonthKey, max) > 0 ? o.newPayoffMonthKey : max),
    startMonth
  );
  const monthsSaved = Math.max(0, monthDiff(newDebtFreeMonthKey, baseDebtFreeMonthKey));

  // Build combined yearly balance curve for baseline vs optimized
  const endYear = Math.max(
    Number(baseDebtFreeMonthKey.slice(0, 4)),
    Number(newDebtFreeMonthKey.slice(0, 4))
  );
  const yearlyCurve: Array<{ year: number; baselineBalance: number; optimizedBalance: number }> = [];
  const totalStart = Math.round(activeBase.reduce((acc, d) => acc + d.startingBalance, 0));
  yearlyCurve.push({
    year: startYear - 1,
    baselineBalance: totalStart,
    optimizedBalance: totalStart,
  });

  for (let y = startYear; y <= endYear; y++) {
    let baseSum = 0;
    for (const bd of baseData) {
      if (bd.yearBalances.has(y)) {
        baseSum += bd.yearBalances.get(y) || 0;
      }
    }
    const optVal = optimizedYearTotals.has(y) ? optimizedYearTotals.get(y)! : 0;
    yearlyCurve.push({
      year: y,
      baselineBalance: Math.round(baseSum),
      optimizedBalance: optVal,
    });
  }

  return {
    startMonth,
    monthlyBudgetBaseline,
    monthlyBudgetOptimized,
    baseRemainingInterest,
    newRemainingInterest,
    totalInterestSaved,
    baseDebtFreeMonthKey,
    baseDebtFreeLabel: formatMonthLabel(baseDebtFreeMonthKey),
    newDebtFreeMonthKey,
    newDebtFreeLabel: formatMonthLabel(newDebtFreeMonthKey),
    monthsSaved,
    loanOutcomes,
    milestones,
    yearlyCurve,
  };
}

/**
 * Builds a concise plain-text snapshot of all loans for the Gemini advisor and TTS briefing.
 */
export function buildPortfolioPromptContext(portfolio: PortfolioSummary): string {
  const lines: string[] = [
    `Reference Month: ${formatMonthLabel(portfolio.referenceMonthKey)}`,
    `Active Loans: ${portfolio.loanSummaries.length}`,
    `Total Sanctioned: ${formatINR(portfolio.totalSanctioned)} | Remaining Principal: ${formatINR(portfolio.totalRemainingBalance)}`,
    `Combined Monthly EMI: ${formatINR(portfolio.totalMonthlyEmi)}/mo | Weighted Avg ROI: ${portfolio.weightedAvgRoi}%`,
    `Monthly Auto-Debit Split: ${portfolio.debitGroups.map((g) => `${getOrdinalDay(g.debitDay)}: ${formatINR(g.totalEmi)}`).join(' · ')}`,
    `Original Interest: ${formatINR(portfolio.totalOriginalInterest)} | Projected Interest: ${formatINR(portfolio.totalUpdatedInterest)} | Net Interest Saved: ${formatINR(portfolio.totalInterestSaved, true)}`,
    `Net Loan Charges Paid: ${formatINR(portfolio.totalNetCharges)} (Gross: ${formatINR(portfolio.totalGrossCharges)}, Reversals: ${formatINR(portfolio.totalCreditsReversals)})`,
    `True Cost of Borrowing: ${formatINR(portfolio.totalTrueCostOfBorrowing)} | Projected Debt-Free Date: ${portfolio.finalDebtFreeLabel}`,
    '',
    'INDIVIDUAL ACCOUNTS:',
  ];

  for (const s of portfolio.loanSummaries) {
    lines.push(
      `- ${s.loan.name} (Acc ${s.loan.accountNumber}, Debit ${getOrdinalDay(s.loan.debitDay)}): Sanctioned ${formatINR(s.loan.principal)}, Remaining ${formatINR(s.remainingBalance)}, EMI ${formatINR(s.currentEmi)}/mo, ROI ${s.currentRoi.toFixed(2)}%, Remaining ${formatDuration(s.remainingMonths)} (Payoff ${s.payoffLabel}), Int Saved ${formatINR(s.interestSaved, true)}, Net Charges ${formatINR(s.netCharges)}`
    );
  }
  return lines.join('\n');
}

export function buildSpokenBriefingScript(portfolio: PortfolioSummary): string {
  const highestRoiLoan = [...portfolio.loanSummaries].sort(
    (a, b) => b.currentRoi - a.currentRoi
  )[0];
  const soonestLoan = [...portfolio.loanSummaries].sort((a, b) =>
    compareMonthKeys(a.payoffMonthKey, b.payoffMonthKey)
  )[0];

  const debitSentence = portfolio.debitGroups
    .map((g) => `${Math.round(g.totalEmi).toLocaleString('en-IN')} rupees on the ${getOrdinalDay(g.debitDay)}`)
    .join(', ');

  return `Here is your LoanBook portfolio briefing for ${formatMonthLabel(portfolio.referenceMonthKey)}. Across your ${portfolio.loanSummaries.length} active loans, your remaining principal is ${(portfolio.totalRemainingBalance / 1e5).toFixed(2)} lakh rupees, with a combined monthly EMI of ${Math.round(portfolio.totalMonthlyEmi).toLocaleString('en-IN')} rupees split as ${debitSentence}. Thanks to your prepayments and EMI step-ups, you are on track to save ${(portfolio.totalInterestSaved / 1e5).toFixed(2)} lakh rupees in interest. Your ${soonestLoan ? soonestLoan.loan.name : 'first loan'} closes first in ${soonestLoan ? soonestLoan.payoffLabel : portfolio.finalDebtFreeLabel}, and your highest interest account is ${highestRoiLoan ? `${highestRoiLoan.loan.name} at ${highestRoiLoan.currentRoi} percent` : 'currently balanced'}, making it the top candidate for your next extra payment.`;
}
