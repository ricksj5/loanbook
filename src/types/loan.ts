export type LoanCategory = 'Home Loan' | 'Home Top-Up' | 'Car Loan' | 'Personal Loan';

export type ExpenseCategory =
  | 'Loan Fee'
  | 'Conversion Fee'
  | 'Stamp Duty'
  | 'Late Penalty'
  | 'EMI Reverse'
  | 'Other Charge';

export interface LoanExpense {
  id: string;
  loanId: string;
  title: string;
  category: ExpenseCategory;
  /** Positive for charges/fees paid; negative for reversals/credits (e.g., -725) */
  amount: number;
  date: string; // YYYY-MM or YYYY-MM-DD
  note?: string;
}

export interface LoanAccount {
  id: string;
  accountNumber: string;
  name: string;
  shortName: string;
  category: LoanCategory;
  lender: string;
  /** Day of month EMI is auto-debited: 5, 10, 20, etc. */
  debitDay: number;
  principal: number;
  /** Optional original sanctioned loan amount when tracking a running loan from today's remaining balance */
  originalSanctionedAmount?: number;
  initialRoi: number;
  originalTenureMonths: number;
  /** Pre-EMI month in YYYY-MM (Month 0) */
  preEmiMonth: string;
  preEmiAmount: number;
  /** First EMI month in YYYY-MM (Month 1) */
  startMonth: string;
  /** Map of YYYY-MM -> annual ROI % effective from that month onward */
  roiChanges: Record<string, number>;
  /** Optional display ROI override for a month when rate change is announced before effective interest reset */
  displayRoiChanges?: Record<string, number>;
  /** Map of YYYY-MM -> monthly EMI ₹ effective from that month onward */
  emiChanges: Record<string, number>;
  /** Map of YYYY-MM -> one-off monthly EMI ₹ applying ONLY to that single month */
  singleMonthEmiOverrides?: Record<string, number>;
  /** Map of YYYY-MM -> lump-sum prepayment ₹ paid in that month */
  prepayments: Record<string, number>;
  /** Map of YYYY-MM -> pinned actual bank statement closing balance ₹ */
  balanceOverrides?: Record<string, number>;
  /** Months where only interest is paid and principal repayment is 0 (moratorium / pre-amortization) */
  interestOnlyMonths?: string[];
  accentColor?: string;
  notes?: string;
}

export interface ScheduleRow {
  monthIndex: number; // 0 for Pre-EMI, 1..N for EMI months
  monthKey: string; // YYYY-MM
  monthLabel: string; // e.g. "Nov 2026"
  openingBalance: number;
  emi: number;
  roi: number;
  displayRoi: number;
  principalPaid: number;
  interestPaid: number;
  prepayment: number;
  closingBalance: number;
  cumulativeInterest: number;
  cumulativePrincipal: number;
  isPreEmi: boolean;
  isInterestOnly: boolean;
  isRoiChange: boolean;
  isEmiChange: boolean;
  isSingleMonthEmi: boolean;
  isPrepayment: boolean;
  isReconciled: boolean;
  reconciliationDelta: number;
  isPast: boolean;
  isCurrent: boolean;
}

export interface LoanSummary {
  loan: LoanAccount;
  baselineEmi: number;
  originalTotalInterest: number;
  updatedTotalInterest: number;
  interestSaved: number; // Positive = saved, Negative = extra interest paid
  currentMonthKey: string;
  currentRow: ScheduleRow | null;
  remainingBalance: number;
  principalPaidToDate: number;
  interestPaidToDate: number;
  totalPrepayments: number;
  currentEmi: number;
  currentRoi: number;
  monthsElapsed: number;
  remainingMonths: number;
  totalActualMonths: number;
  monthsSaved: number;
  payoffMonthKey: string;
  payoffLabel: string;
  netCharges: number;
  grossCharges: number;
  creditsReversals: number;
  trueCostOfBorrowing: number; // Principal + Updated Total Interest + Net Charges
  progressPercent: number;
}

export interface DebitDayGroup {
  debitDay: number;
  label: string;
  totalEmi: number;
  loans: Array<{
    id: string;
    accountNumber: string;
    name: string;
    shortName: string;
    emi: number;
    roi: number;
  }>;
}

export interface PortfolioSummary {
  referenceMonthKey: string;
  totalSanctioned: number;
  totalRemainingBalance: number;
  totalPrincipalPaidToDate: number;
  totalMonthlyEmi: number;
  weightedAvgRoi: number;
  totalOriginalInterest: number;
  totalUpdatedInterest: number;
  totalInterestSaved: number;
  totalNetCharges: number;
  totalGrossCharges: number;
  totalCreditsReversals: number;
  totalTrueCostOfBorrowing: number;
  totalPrepayments: number;
  finalDebtFreeMonthKey: string;
  finalDebtFreeLabel: string;
  debitGroups: DebitDayGroup[];
  loanSummaries: LoanSummary[];
}

export interface WhatIfInputs {
  loanId: string;
  startMonth: string; // YYYY-MM
  lumpSumPrepayment: number;
  monthlyExtraEmi: number;
  roiDelta: number; // e.g. -0.5 or +0.25
}

export interface StrategyOutcome {
  label: string;
  newEmi: number;
  totalInterest: number;
  interestSavedVsCurrent: number;
  monthsRemaining: number;
  monthsSavedVsCurrent: number;
  payoffLabel: string;
  schedule: ScheduleRow[];
}

export interface WhatIfComparison {
  baseline: StrategyOutcome;
  reduceTenure: StrategyOutcome;
  reduceEmi: StrategyOutcome;
  tenureAdvantageRupees: number;
  tenureAdvantageMonths: number;
}

export type RolloverStrategy = 'avalanche' | 'snowball' | 'homeFirst';

export interface RolloverInputs {
  startMonth: string; // YYYY-MM
  strategy: RolloverStrategy;
  rolloverFreedEmis: boolean;
  extraMonthlyBudget: number;
  oneTimePoolPrepayment: number;
}

export interface LoanRolloverOutcome {
  loanId: string;
  accountNumber: string;
  name: string;
  currentRoi: number;
  startingBalance: number;
  basePayoffMonthKey: string;
  basePayoffLabel: string;
  newPayoffMonthKey: string;
  newPayoffLabel: string;
  monthsSaved: number;
  baseRemainingInterest: number;
  newRemainingInterest: number;
  interestSaved: number;
}

export interface RolloverMilestone {
  monthKey: string;
  monthLabel: string;
  closedLoanName: string;
  freedEmi: number;
  redirectedToName: string | null;
}

export interface PortfolioRolloverResult {
  startMonth: string;
  monthlyBudgetBaseline: number;
  monthlyBudgetOptimized: number;
  baseRemainingInterest: number;
  newRemainingInterest: number;
  totalInterestSaved: number;
  baseDebtFreeMonthKey: string;
  baseDebtFreeLabel: string;
  newDebtFreeMonthKey: string;
  newDebtFreeLabel: string;
  monthsSaved: number;
  loanOutcomes: LoanRolloverOutcome[];
  milestones: RolloverMilestone[];
  yearlyCurve: Array<{
    year: number;
    baselineBalance: number;
    optimizedBalance: number;
  }>;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  model?: string;
  timestamp: number;
}

export type TaxRegime = 'old' | 'new';

export interface FyLoanBreakdown {
  loanId: string;
  accountNumber: string;
  name: string;
  shortName: string;
  category: LoanCategory;
  eligibleForTax: boolean;
  monthsInFy: number;
  openingBalance: number;
  closingBalance: number;
  principalPaid: number;
  prepaymentsPaid: number;
  totalPrincipalOutflow: number;
  interestPaid: number;
  totalPaid: number;
  avgRoi: number;
  effectivePostTaxRoi: number;
}

export interface FyTaxSummary {
  fyStartYear: number; // e.g. 2026 => FY 2026-27 (Apr 2026 - Mar 2027)
  fyLabel: string; // e.g. "FY 2026–27"
  periodLabel: string; // e.g. "Apr 2026 – Mar 2027"
  taxRegime: TaxRegime;
  taxSlabPercent: number; // 0, 5, 20, 30
  totalInterestAllLoans: number;
  totalPrincipalAllLoans: number;
  eligibleInterest: number;
  eligiblePrincipal: number;
  sec24bClaimable: number; // capped at ₹2,00,000 under Old Regime
  sec24bCap: number;
  sec24bUnused: number;
  sec80cClaimable: number; // capped at ₹1,50,000 under Old Regime
  sec80cCap: number;
  sec80cUnused: number;
  estimatedTaxSaved: number; // (sec24bClaimable + sec80cClaimable) * slab * 1.04 (4% cess)
  loans: FyLoanBreakdown[];
}

export type InvestmentAssetType = 'equity_mf' | 'debt_fd' | 'tax_free';

export interface PrepayVsInvestInputs {
  loanId: string;
  startMonth: string; // YYYY-MM
  lumpSumAmount: number;
  monthlySurplus: number;
  assetType: InvestmentAssetType;
  expectedAnnualReturn: number; // % p.a., e.g. 12 for Equity SIP, 7.5 for FD, 7.1 for PPF
  taxSlabPercent: number; // 0, 5, 20, 30 (used for FD/Debt tax & optional loan tax shield)
  applyLoanTaxShield: boolean; // If Old Regime Sec 24(b) reduces effective loan rate
}

export interface PrepayVsInvestPoint {
  year: number;
  prepayNetWealth: number;
  investNetWealth: number;
}

export interface PrepayVsInvestResult {
  loanName: string;
  accountNumber: string;
  loanRoi: number;
  effectiveLoanRoi: number;
  horizonMonths: number;
  basePayoffLabel: string;
  prepayPayoffLabel: string;
  monthsSavedByPrepay: number;
  totalCashDeployed: number;
  guaranteedInterestSaved: number;
  /** Path A: Prepay loan -> after early payoff, invest freed EMI + monthly surplus till original payoff */
  prepayPathPostTaxCorpus: number;
  prepayPathTaxPaid: number;
  /** Path B: Keep loan -> invest lump sum + monthly surplus for entire horizon */
  investPathGrossCorpus: number;
  investPathTaxPaid: number;
  investPathPostTaxCorpus: number;
  /** Positive = Invest beats Prepay; Negative = Prepay beats Invest */
  investAdvantageRupees: number;
  winner: 'invest' | 'prepay' | 'tie';
  /** Pre-tax annual return % required in this asset class to break even against prepaying */
  breakevenPreTaxReturn: number;
  yearlyCurve: PrepayVsInvestPoint[];
}

export type ConversionMode = 'reduceTenure' | 'reduceEmi';

export interface ConversionInputs {
  loanIds: string[];
  effectiveMonth: string; // YYYY-MM
  rateDropPercent: number; // positive number e.g. 0.50 means -0.50% ROI reduction
  upfrontFee: number; // ₹ base fee
  includeGst18: boolean; // adds 18% GST on upfrontFee
  mode: ConversionMode;
}

export interface ConversionLoanBreakdown {
  loanId: string;
  accountNumber: string;
  name: string;
  currentRoi: number;
  newRoi: number;
  remainingBalance: number;
  currentEmi: number;
  newEmi: number;
  monthlyEmiSaved: number;
  grossInterestSaved: number;
  monthsSaved: number;
  basePayoffLabel: string;
  newPayoffLabel: string;
}

export interface ConversionResult {
  effectiveMonth: string;
  totalFeeWithGst: number;
  gstAmount: number;
  grossInterestSaved: number;
  netProfitAfterFee: number;
  roiMultipleOnFee: number;
  breakevenMonths: number | null;
  breakevenMonthLabel: string | null;
  totalMonthlyEmiSaved: number;
  maxMonthsSaved: number;
  verdict: 'strong_go' | 'go' | 'borderline' | 'skip';
  verdictTitle: string;
  verdictReason: string;
  loanBreakdowns: ConversionLoanBreakdown[];
}

export type ActiveTab = 'overview' | 'schedule' | 'planners' | 'charges' | 'advisor' | 'settings';
