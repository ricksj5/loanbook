import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  Layers,
  Plus,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Volume2,
  Square,
  Loader2,
  TrendingDown,
  Zap,
} from 'lucide-react';
import { LoanAccount, LoanExpense, LoanSummary, PortfolioSummary } from '../types/loan';
import { downloadExcelTemplate } from '../utils/sheetParser';
import { getCurrentCalendarMonthKey } from '../data/seedLoans';
import {
  addMonths,
  buildSpokenBriefingScript,
  formatDuration,
  formatINR,
  formatINRCompact,
  formatMonthLabel,
  generateLoanSchedule,
  getOrdinalDay,
} from '../utils/loanEngine';

interface OverviewViewProps {
  portfolio: PortfolioSummary;
  referenceMonth: string;
  onChangeReferenceMonth: (monthKey: string) => void;
  onSelectLoanSchedule: (loanId: string) => void;
  onOpenBulkRoi: () => void;
  onOpenAddLoan: () => void;
  onOpenScanLoan: () => void;
  onEditLoan: (loanId: string) => void;
  onImportPortfolio: (
    loans: LoanAccount[],
    expenses: LoanExpense[],
    mode: 'merge' | 'replace',
    referenceMonth?: string
  ) => void;
  onLoadDemo: () => void;
  onOpenSettings: () => void;
  speech: {
    speak: (text: string, id?: string) => Promise<void>;
    stop: () => void;
    isLoading: boolean;
    isPlaying: boolean;
    activeId: string | null;
    sourceLabel: string | null;
  };
}

export function OverviewView({
  portfolio,
  referenceMonth,
  onChangeReferenceMonth,
  onSelectLoanSchedule,
  onOpenBulkRoi,
  onOpenAddLoan,
  onOpenScanLoan,
  onEditLoan,
  onImportPortfolio,
  onLoadDemo,
  onOpenSettings,
  speech,
}: OverviewViewProps) {
  const isBriefingActive = speech.activeId === 'overview-briefing';
  const briefingScript = useMemo(() => buildSpokenBriefingScript(portfolio), [portfolio]);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [restoreMessage, setRestoreMessage] = useState<string | null>(null);

  const handleQuickRestoreJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        loans?: LoanAccount[];
        expenses?: LoanExpense[];
        referenceMonth?: string;
      };
      if (!Array.isArray(parsed.loans) || parsed.loans.length === 0) {
        setRestoreMessage('Invalid backup file: no loans found inside JSON.');
      } else {
        onImportPortfolio(
          parsed.loans,
          Array.isArray(parsed.expenses) ? parsed.expenses : [],
          'replace',
          parsed.referenceMonth
        );
        setRestoreMessage(null);
      }
    } catch {
      setRestoreMessage('Could not read that JSON backup file. Please select a valid LoanBook backup.');
    } finally {
      e.target.value = '';
    }
  };

  // Compute yearly combined portfolio remaining balance curve from 2026 to final payoff year
  const yearlyTrajectory = useMemo(() => {
    const startYear = Number(portfolio.referenceMonthKey.slice(0, 4)) || 2026;
    const endYear = Number(portfolio.finalDebtFreeMonthKey.slice(0, 4)) || startYear + 10;
    const schedules = portfolio.loanSummaries.map((s) =>
      generateLoanSchedule(s.loan, portfolio.referenceMonthKey)
    );

    const points: Array<{ year: number; remaining: number }> = [];
    const span = Math.max(1, endYear - startYear);
    const step = span > 14 ? 2 : 1;

    for (let y = startYear; y <= endYear; y += step) {
      const probeKey = `${y}-11`;
      let totalRem = 0;
      for (const rows of schedules) {
        const match = rows.find((r) => r.monthKey === probeKey);
        if (match) {
          totalRem += match.closingBalance;
        } else if (rows.length > 0 && probeKey < rows[0].monthKey) {
          totalRem += rows[0].openingBalance;
        }
      }
      points.push({ year: y, remaining: Math.round(totalRem) });
    }
    if (points.length === 0 || points[points.length - 1].year !== endYear) {
      points.push({ year: endYear, remaining: 0 });
    }
    return points;
  }, [portfolio]);

  const maxBal = Math.max(1, ...yearlyTrajectory.map((p) => p.remaining));
  const chartW = 640;
  const chartH = 180;
  const padX = 44;
  const padY = 18;
  const innerW = chartW - padX * 2;
  const innerH = chartH - padY * 2;

  const polylinePoints = yearlyTrajectory
    .map((pt, idx) => {
      const x =
        padX +
        (yearlyTrajectory.length === 1 ? 0 : (idx / (yearlyTrajectory.length - 1)) * innerW);
      const y = padY + (1 - pt.remaining / maxBal) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const areaPath =
    yearlyTrajectory.length > 1
      ? `M ${padX},${padY + innerH} L ${polylinePoints
          .split(' ')
          .join(' L ')} L ${padX + innerW},${padY + innerH} Z`
      : '';

  const overallPaidPct =
    portfolio.totalSanctioned > 0
      ? (portfolio.totalPrincipalPaidToDate / portfolio.totalSanctioned) * 100
      : 0;

  return (
    <div className="space-y-6">
      {/* Page Action Header */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
              Loan Summary · {portfolio.loanSummaries.length} Active {portfolio.loanSummaries.length === 1 ? 'Account' : 'Accounts'}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] mt-1">
              Portfolio Overview
            </h1>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => void speech.speak(briefingScript, 'overview-briefing')}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2.5 min-h-[40px] text-xs font-semibold rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-white dark:bg-[#131122] text-[#0F172A] dark:text-[#F8F7FC] hover:border-[#6D28D9] dark:hover:border-[#7C3AED] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isBriefingActive && speech.isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#6D28D9] dark:text-[#A78BFA]" />
              ) : isBriefingActive && speech.isPlaying ? (
                <Square className="w-3.5 h-3.5 fill-current text-[#6D28D9] dark:text-[#A78BFA]" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" />
              )}
              <span className="sm:hidden">
                {isBriefingActive && speech.isPlaying ? 'Stop' : 'Briefing'}
              </span>
              <span className="hidden sm:inline">
                {isBriefingActive && speech.isPlaying ? 'Stop Briefing' : 'Listen to Briefing'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenBulkRoi}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2.5 min-h-[40px] text-xs font-semibold rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-white dark:bg-[#131122] text-[#0F172A] dark:text-[#F8F7FC] hover:border-[#6D28D9] dark:hover:border-[#7C3AED] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" />
              <span className="sm:hidden">Bulk ROI</span>
              <span className="hidden sm:inline">Bulk ROI Update</span>
            </button>

            <button
              type="button"
              onClick={onOpenAddLoan}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2.5 min-h-[40px] text-xs font-semibold rounded-lg bg-[#6D28D9] text-white hover:bg-[#5B21B6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Loan</span>
            </button>
          </div>
        </div>

        {/* Snapshot Month Switcher Bar */}
        <div
          data-testid="snapshot-month-bar"
          className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3 rounded-xl bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B]"
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8F7FC]">
                Viewing Month
              </p>
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                View balances at any month
              </p>
            </div>
            {referenceMonth !== getCurrentCalendarMonthKey() && (
              <button
                type="button"
                data-testid="snapshot-today-mobile-btn"
                onClick={() => onChangeReferenceMonth(getCurrentCalendarMonthKey())}
                className="sm:hidden px-2.5 py-1.5 min-h-[32px] rounded-lg bg-[#F5F3FF] dark:bg-[#6D28D9]/20 border border-[#6D28D9]/30 text-[11px] font-semibold text-[#6D28D9] dark:text-[#A78BFA] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Today ({formatMonthLabel(getCurrentCalendarMonthKey())})
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => onChangeReferenceMonth(addMonths(referenceMonth, -1))}
              className="p-2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-[#0F172A] dark:text-[#F8F7FC] hover:border-[#6D28D9] shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="month"
              aria-label="Snapshot month"
              data-testid="snapshot-month-input"
              value={referenceMonth}
              onChange={(e) => {
                if (e.target.value) onChangeReferenceMonth(e.target.value);
              }}
              className="flex-1 sm:flex-none sm:w-[176px] min-w-0 px-3 py-2 min-h-[40px] rounded-lg border border-[#CBD5E1] dark:border-[#332E52] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono font-semibold text-[#0F172A] dark:text-[#F8F7FC]"
            />
            <button
              type="button"
              aria-label="Next month"
              onClick={() => onChangeReferenceMonth(addMonths(referenceMonth, 1))}
              className="p-2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-[#0F172A] dark:text-[#F8F7FC] hover:border-[#6D28D9] shrink-0 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            {referenceMonth !== getCurrentCalendarMonthKey() && (
              <button
                type="button"
                data-testid="snapshot-today-desktop-btn"
                onClick={() => onChangeReferenceMonth(getCurrentCalendarMonthKey())}
                className="hidden sm:inline-flex items-center px-3 py-2 min-h-[40px] rounded-lg bg-[#F5F3FF] dark:bg-[#6D28D9]/20 border border-[#6D28D9]/30 text-xs font-semibold text-[#6D28D9] dark:text-[#A78BFA] hover:bg-[#EDE9FE] dark:hover:bg-[#6D28D9]/30 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Today ({formatMonthLabel(getCurrentCalendarMonthKey())})
              </button>
            )}
          </div>
        </div>
      </div>

      {portfolio.loanSummaries.length === 0 ? (
        <section
          data-testid="empty-portfolio-card"
          className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-2xl p-5 sm:p-8 space-y-6"
        >
          <div className="max-w-xl mx-auto text-center space-y-2">
            <div className="w-12 h-12 rounded-xl bg-[#F5F3FF] dark:bg-[#6D28D9]/20 text-[#6D28D9] dark:text-[#A78BFA] mx-auto flex items-center justify-center">
              <Layers className="w-6 h-6" />
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] dark:text-[#F8F7FC]">
              Add your loans in under a minute
            </h2>
            <p className="text-xs sm:text-sm text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
              Your loan ledger stays 100% private on this device. Choose the easiest way to start:
            </p>
          </div>

          {restoreMessage && (
            <div className="max-w-lg mx-auto px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] dark:bg-[#450A0A]/40 border border-[#E11D48]/30 text-xs text-[#991B1B] dark:text-[#FCA5A5] text-center">
              {restoreMessage}
            </div>
          )}

          <input
            ref={restoreInputRef}
            type="file"
            accept=".json"
            onChange={(e) => void handleQuickRestoreJson(e)}
            className="hidden"
          />

          {/* 3 Primary Onboarding Paths */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-left">
            <button
              type="button"
              data-testid="empty-quick-add-btn"
              onClick={onOpenAddLoan}
              className="group p-4 rounded-xl border border-[#6D28D9]/40 bg-[#F5F3FF]/60 dark:bg-[#6D28D9]/15 hover:border-[#6D28D9] transition-colors text-left flex flex-col justify-between gap-3 cursor-pointer"
            >
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6D28D9] dark:text-[#C4B5FD]">
                  <Zap className="w-4 h-4 shrink-0" />
                  <span>Quick Add (30 sec)</span>
                </div>
                <p className="text-xs text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
                  Enter just today’s remaining balance, ROI %, and monthly EMI — no past history needed.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#6D28D9] dark:text-[#C4B5FD]">
                <span>Start Quick Add</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </span>
            </button>

            <button
              type="button"
              data-testid="empty-scan-pdf-btn"
              onClick={onOpenScanLoan}
              className="group p-4 rounded-xl border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] hover:border-[#6D28D9] transition-colors text-left flex flex-col justify-between gap-3 cursor-pointer"
            >
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                  <FileUp className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0" />
                  <span>Scan Bank PDF / Screenshot</span>
                </div>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                  Upload a bank app summary screenshot or interest certificate PDF to auto-fill loan fields.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#6D28D9] dark:text-[#A78BFA]">
                <span>Upload &amp; Auto-Fill</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </span>
            </button>

            <button
              type="button"
              data-testid="empty-download-template-btn"
              onClick={() => downloadExcelTemplate()}
              className="group p-4 rounded-xl border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] hover:border-[#6D28D9] transition-colors text-left flex flex-col justify-between gap-3 cursor-pointer"
            >
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                  <Download className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0" />
                  <span>Excel Template (.xlsx)</span>
                </div>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                  Download our ready-made spreadsheet template with sample rows, fill your loans, and import.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#6D28D9] dark:text-[#A78BFA]">
                <span>Download Template</span>
                <Download className="w-3.5 h-3.5" />
              </span>
            </button>
          </div>

          {/* Secondary Utility Actions */}
          <div className="pt-4 border-t border-[#E7E5F2] dark:border-[#25213B] flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              data-testid="empty-restore-json-btn"
              onClick={() => restoreInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-white dark:bg-[#131122] text-[#0F172A] dark:text-[#F8F7FC] text-xs font-semibold hover:border-[#6D28D9] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#A78BFA]" />
              <span>Restore JSON Backup</span>
            </button>

            <button
              type="button"
              data-testid="empty-open-settings-btn"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-white dark:bg-[#131122] text-[#0F172A] dark:text-[#F8F7FC] text-xs font-semibold hover:border-[#6D28D9] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#A78BFA]" />
              <span>Import Excel / CSV</span>
            </button>

            <button
              type="button"
              data-testid="empty-try-demo-btn"
              onClick={onLoadDemo}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-white dark:bg-[#131122] text-[#475569] dark:text-[#CBD5E1] text-xs font-semibold hover:border-[#6D28D9] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#A78BFA]" />
              <span>Try Sample Demo</span>
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* 4-Card Primary KPI Strip */}
          <section
            aria-label="Portfolio key metrics"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
          >
        <div
          data-testid="kpi-remaining-balance"
          className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5"
        >
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            Total Remaining Balance
          </p>
          <p className="font-mono text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-2">
            {formatINR(portfolio.totalRemainingBalance)}
          </p>
          <div className="mt-3">
            <div className="h-1.5 w-full rounded-full bg-[#E7E5F2] dark:bg-[#25213B] overflow-hidden">
              <div
                className="h-full bg-[#6D28D9] dark:bg-[#7C3AED] rounded-full"
                style={{ width: `${Math.min(100, Math.max(2, overallPaidPct))}%` }}
              />
            </div>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1.5 tabular-nums">
              {overallPaidPct.toFixed(1)}% paid of {formatINRCompact(portfolio.totalSanctioned)} sanctioned
            </p>
          </div>
        </div>

        <div
          data-testid="kpi-monthly-emi"
          className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5"
        >
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            Combined Monthly EMI
          </p>
          <p className="font-mono text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-2">
            {formatINR(portfolio.totalMonthlyEmi)}
            <span className="text-sm font-normal text-[#64748B] dark:text-[#94A3B8]">/mo</span>
          </p>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-3 tabular-nums">
            Weighted ROI {portfolio.weightedAvgRoi.toFixed(2)}% · {portfolio.debitGroups.length} debit dates
          </p>
        </div>

        <div
          data-testid="kpi-interest-saved"
          className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5"
        >
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            Net Interest Saved
          </p>
          <p
            className={`font-mono text-2xl sm:text-[26px] font-bold tracking-tight tabular-nums mt-2 ${
              portfolio.totalInterestSaved >= 0
                ? 'text-[#059669] dark:text-[#34D399]'
                : 'text-[#E11D48] dark:text-[#FB7185]'
            }`}
          >
            {formatINR(portfolio.totalInterestSaved, true)}
          </p>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-3 tabular-nums">
            Projected {formatINRCompact(portfolio.totalUpdatedInterest)} vs. {formatINRCompact(portfolio.totalOriginalInterest)} orig.
          </p>
        </div>

        <div
          data-testid="kpi-charges-debtfree"
          className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5"
        >
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            Debt-Free Target · Net Charges
          </p>
          <p className="font-mono text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-2">
            {portfolio.finalDebtFreeLabel}
          </p>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-3 tabular-nums">
            Charges {formatINR(portfolio.totalNetCharges)} · True Cost {formatINRCompact(portfolio.totalTrueCostOfBorrowing)}
          </p>
        </div>
      </section>

      {/* Monthly Debit Calendar + Debt Paydown Curve */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Monthly Debit Split (5th / 10th / 20th) */}
        <div className="lg:col-span-5 bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E7E5F2] dark:border-[#25213B]">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" />
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                Monthly EMI Auto-Debit Schedule
              </h2>
            </div>
            <span className="font-mono text-xs font-semibold text-[#6D28D9] dark:text-[#A78BFA] tabular-nums">
              {formatINR(portfolio.totalMonthlyEmi)}/mo
            </span>
          </div>

          <div className="divide-y divide-[#E7E5F2] dark:divide-[#25213B] mt-1">
            {portfolio.debitGroups.map((group) => (
              <div key={group.debitDay} className="py-3.5 first:pt-3 last:pb-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8F7FC]">
                    {group.label}
                  </p>
                  <p className="font-mono text-base font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums">
                    {formatINR(group.totalEmi)}
                  </p>
                </div>
                <div className="mt-1.5 space-y-1">
                  {group.loans.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectLoanSchedule(item.id)}
                      className="w-full flex items-center justify-between text-xs text-[#64748B] dark:text-[#94A3B8] hover:text-[#6D28D9] dark:hover:text-[#A78BFA] transition-colors text-left py-0.5 cursor-pointer"
                    >
                      <span className="truncate">
                        {item.name} · Acc {item.accountNumber}
                      </span>
                      <span className="font-mono tabular-nums shrink-0 ml-2">
                        {formatINR(item.emi)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Portfolio Paydown Curve */}
        <div className="lg:col-span-7 bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E7E5F2] dark:border-[#25213B]">
            <div className="flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" />
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                Combined Principal Paydown Trajectory
              </h2>
            </div>
            <span className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
              {formatINRCompact(portfolio.totalRemainingBalance)} → ₹0 by {portfolio.finalDebtFreeLabel}
            </span>
          </div>

          <div className="mt-4 w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${chartW} ${chartH + 22}`}
              className="w-full h-auto"
              role="img"
              aria-label="Combined remaining loan principal paydown curve"
            >
              <defs>
                <linearGradient id="kb-area-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6D28D9" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#6D28D9" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {[0, 0.5, 1].map((frac) => {
                const y = padY + frac * innerH;
                const val = maxBal * (1 - frac);
                return (
                  <g key={frac}>
                    <line
                      x1={padX}
                      x2={chartW - padX}
                      y1={y}
                      y2={y}
                      stroke="currentColor"
                      className="text-[#E7E5F2] dark:text-[#25213B]"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padX - 6}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-[#64748B] dark:fill-[#94A3B8] text-[10px] font-mono"
                    >
                      {(val / 1e5).toFixed(0)}L
                    </text>
                  </g>
                );
              })}

              {areaPath && <path d={areaPath} fill="url(#kb-area-grad)" />}
              {polylinePoints && (
                <polyline
                  fill="none"
                  stroke="#6D28D9"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={polylinePoints}
                />
              )}

              {yearlyTrajectory.map((pt, idx) => {
                const x =
                  padX +
                  (yearlyTrajectory.length === 1
                    ? 0
                    : (idx / (yearlyTrajectory.length - 1)) * innerW);
                const y = padY + (1 - pt.remaining / maxBal) * innerH;
                const showLabel =
                  idx === 0 ||
                  idx === yearlyTrajectory.length - 1 ||
                  idx % Math.max(1, Math.floor(yearlyTrajectory.length / 5)) === 0;
                return (
                  <g key={pt.year}>
                    <circle cx={x} cy={y} r="3" fill="#6D28D9" />
                    {showLabel && (
                      <text
                        x={x}
                        y={chartH + 14}
                        textAnchor="middle"
                        className="fill-[#64748B] dark:fill-[#94A3B8] text-[10px] font-mono"
                      >
                        {pt.year}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="mt-3 pt-3 border-t border-[#E7E5F2] dark:border-[#25213B] flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
            <span>
              Total Prepayments Logged:{' '}
              <strong className="font-mono text-[#0F172A] dark:text-[#F8F7FC] tabular-nums">
                {formatINR(portfolio.totalPrepayments)}
              </strong>
            </span>
            <span>
              Original Interest:{' '}
              <strong className="font-mono text-[#0F172A] dark:text-[#F8F7FC] tabular-nums">
                {formatINR(portfolio.totalOriginalInterest)}
              </strong>{' '}
              → Projected:{' '}
              <strong className="font-mono text-[#6D28D9] dark:text-[#A78BFA] tabular-nums">
                {formatINR(portfolio.totalUpdatedInterest)}
              </strong>
            </span>
          </div>
        </div>
      </section>

      {/* All 6 Loan Accounts Grid */}
      <section aria-label="Individual loan accounts">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0" />
            <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F8F7FC] whitespace-nowrap">
              Loan Accounts ({portfolio.loanSummaries.length})
            </h2>
          </div>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            Tap any account to inspect full monthly amortization &amp; simulator
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {portfolio.loanSummaries.map((summary) => (
            <LoanAccountCard
              key={summary.loan.id}
              summary={summary}
              onOpenSchedule={() => onSelectLoanSchedule(summary.loan.id)}
              onEdit={() => onEditLoan(summary.loan.id)}
            />
          ))}
        </div>
      </section>
        </>
      )}
    </div>
  );
}

function PrincipalProgressRing({
  percent,
  paidAmount,
  totalAmount,
  accountNumber,
  loanName,
}: {
  percent: number;
  paidAmount: number;
  totalAmount: number;
  accountNumber: string;
  loanName: string;
}) {
  const clamped = Math.min(100, Math.max(0, percent));
  const size = 68;
  const strokeWidth = 5.5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div
      role="progressbar"
      aria-valuenow={Number(clamped.toFixed(1))}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`${loanName}: ${clamped.toFixed(1)}% principal paid (${formatINR(paidAmount)} of ${formatINR(totalAmount)})`}
      data-testid={`loan-progress-ring-${accountNumber}`}
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-[#E7E5F2] dark:text-[#25213B]"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="text-[#6D28D9] dark:text-[#7C3AED] transition-[stroke-dashoffset] duration-500 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
        <span className="font-mono text-xs font-bold leading-none text-[#0F172A] dark:text-[#F8F7FC] tabular-nums">
          {clamped.toFixed(1)}%
        </span>
        <span className="text-[10px] font-medium text-[#64748B] dark:text-[#94A3B8] mt-0.5 leading-none">
          paid
        </span>
      </div>
    </div>
  );
}

function LoanAccountCard({
  summary,
  onOpenSchedule,
  onEdit,
}: {
  summary: LoanSummary;
  onOpenSchedule: () => void;
  onEdit: () => void;
}) {
  const { loan } = summary;
  const savedPositive = summary.interestSaved >= 0;
  const sanctionedAmount = Math.max(
    loan.principal,
    loan.originalSanctionedAmount && loan.originalSanctionedAmount > 0
      ? loan.originalSanctionedAmount
      : loan.principal
  );

  return (
    <article
      data-testid={`loan-card-${loan.accountNumber}`}
      className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-2xl p-4 sm:p-5 hover:border-[#6D28D9]/60 dark:hover:border-[#7C3AED]/60 transition-colors flex flex-col justify-between"
    >
      <div>
        {/* Card Header: Loan Title, Metadata, Accessible Edit Action */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] leading-snug">
              {loan.name}
            </h3>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5 leading-relaxed">
              <span>{loan.lender}</span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono text-[11px] tabular-nums">Acc {loan.accountNumber}</span>
              <span aria-hidden="true"> · </span>
              <span>{getOrdinalDay(loan.debitDay)} debit</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Edit ${loan.name}`}
            className="inline-flex items-center justify-center min-h-[36px] px-2.5 -mr-2 -mt-1 rounded-lg text-xs font-semibold text-[#64748B] dark:text-[#94A3B8] hover:text-[#6D28D9] dark:hover:text-[#A78BFA] hover:bg-[#F5F3FF] dark:hover:bg-[#6D28D9]/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Edit
          </button>
        </div>

        {/* Hero Balance & Principal Payoff Progress */}
        <div className="mt-4 flex items-center gap-3.5 sm:gap-4">
          <PrincipalProgressRing
            percent={summary.progressPercent}
            paidAmount={summary.principalPaidToDate}
            totalAmount={sanctionedAmount}
            accountNumber={loan.accountNumber}
            loanName={loan.name}
          />

          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
              Remaining principal
            </p>
            <p className="font-mono text-[22px] sm:text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] tabular-nums leading-tight mt-0.5">
              {formatINR(summary.remainingBalance)}
            </p>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums mt-1 leading-snug">
              <span className="font-mono font-semibold text-[#6D28D9] dark:text-[#A78BFA]">
                {formatINRCompact(summary.principalPaidToDate)}
              </span>{' '}
              paid of{' '}
              <span className="font-mono font-medium text-[#334155] dark:text-[#CBD5E1]">
                {formatINRCompact(sanctionedAmount)}
              </span>
            </p>
          </div>
        </div>

        {/* Dedicated 3x2 Ledger Metrics Grid — Zero Truncation on Mobile */}
        <dl className="mt-4 pt-3.5 border-t border-[#E7E5F2] dark:border-[#25213B] grid grid-cols-3 gap-x-2.5 sm:gap-x-3 gap-y-3.5">
          <div className="min-w-0">
            <dt className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] leading-tight">
              Monthly EMI
            </dt>
            <dd className="font-mono text-[13px] font-semibold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-1 whitespace-nowrap">
              {formatINR(summary.currentEmi)}
            </dd>
          </div>

          <div className="min-w-0">
            <dt className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] leading-tight">
              Interest Rate
            </dt>
            <dd className="font-mono text-[13px] font-semibold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-1 whitespace-nowrap">
              {summary.currentRoi.toFixed(2)}%
            </dd>
          </div>

          <div className="min-w-0">
            <dt className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] leading-tight">
              Payoff Date
            </dt>
            <dd className="font-mono text-[13px] font-semibold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-1 whitespace-nowrap">
              {summary.payoffLabel}
            </dd>
          </div>

          <div className="min-w-0">
            <dt className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] leading-tight">
              {savedPositive ? 'Interest Saved' : 'Extra Interest'}
            </dt>
            <dd
              className={`font-mono text-[13px] font-semibold tracking-tight tabular-nums mt-1 whitespace-nowrap ${
                savedPositive
                  ? 'text-[#059669] dark:text-[#34D399]'
                  : 'text-[#E11D48] dark:text-[#FB7185]'
              }`}
            >
              {formatINR(summary.interestSaved, true)}
            </dd>
          </div>

          <div className="min-w-0">
            <dt className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] leading-tight">
              Tenure Left
            </dt>
            <dd className="font-mono text-[13px] font-semibold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-1 whitespace-nowrap">
              {formatDuration(summary.remainingMonths)}
            </dd>
          </div>

          <div className="min-w-0">
            <dt className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] leading-tight">
              Charges
            </dt>
            <dd className="font-mono text-[13px] font-semibold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-1 whitespace-nowrap">
              {formatINR(summary.netCharges)}
            </dd>
          </div>
        </dl>
      </div>

      <button
        type="button"
        onClick={onOpenSchedule}
        className="mt-4 w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#F5F3FF]/70 dark:bg-[#6D28D9]/15 border border-[#E7E5F2] dark:border-[#2E2751] text-xs font-semibold text-[#6D28D9] dark:text-[#C4B5FD] hover:bg-[#EDE9FE] dark:hover:bg-[#6D28D9]/25 hover:border-[#6D28D9]/40 transition-colors cursor-pointer"
      >
        <span>Open Schedule &amp; Simulator</span>
        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
      </button>
    </article>
  );
}
