import React, { useMemo, useRef, useState } from 'react';
import {
  Calculator,
  Check,
  Crosshair,
  Download,
  PencilLine,
  Repeat,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { LoanAccount, LoanExpense, ScheduleRow } from '../types/loan';
import {
  addMonths,
  compareReduceTenureVsReduceEmi,
  formatDuration,
  formatINR,
  formatINRCompact,
  formatMonthLabel,
  generateLoanSchedule,
  getOrdinalDay,
  summarizeLoan,
} from '../utils/loanEngine';
import { exportScheduleToCsv } from '../utils/sheetParser';
import { RolloverPlanner } from './RolloverPlanner';

interface ScheduleViewProps {
  loans: LoanAccount[];
  expenses: LoanExpense[];
  referenceMonth: string;
  selectedLoanId: string;
  onSelectLoanId: (loanId: string) => void;
  onOpenRowOverride: (loan: LoanAccount, row: ScheduleRow) => void;
  onApplyWhatIf: (
    loanId: string,
    startMonth: string,
    strategy: 'reduceTenure' | 'reduceEmi',
    lumpSum: number,
    newEmi: number | null,
    newRoi: number | null
  ) => void;
}

type ScheduleFilter = 'all' | 'upcoming' | 'past' | 'events';

export function ScheduleView({
  loans,
  expenses,
  referenceMonth,
  selectedLoanId,
  onSelectLoanId,
  onOpenRowOverride,
  onApplyWhatIf,
}: ScheduleViewProps) {
  const activeLoan = useMemo(
    () => loans.find((l) => l.id === selectedLoanId) || loans[0],
    [loans, selectedLoanId]
  );

  const [subMode, setSubMode] = useState<'ledger' | 'simulator' | 'rollover'>('ledger');
  const [filter, setFilter] = useState<ScheduleFilter>('all');
  const currentRowRef = useRef<HTMLTableRowElement | null>(null);

  // What-If & Reduce Tenure vs. Reduce EMI state
  const [simStartMonth, setSimStartMonth] = useState<string>(addMonths(referenceMonth, 1));
  const [simLumpSum, setSimLumpSum] = useState<number>(100000);
  const [simExtraEmi, setSimExtraEmi] = useState<number>(2000);
  const [simRoiDelta, setSimRoiDelta] = useState<number>(0);
  const [appliedToast, setAppliedToast] = useState<string | null>(null);

  const summary = useMemo(
    () => (activeLoan ? summarizeLoan(activeLoan, expenses, referenceMonth) : null),
    [activeLoan, expenses, referenceMonth]
  );

  const schedule = useMemo(
    () => (activeLoan ? generateLoanSchedule(activeLoan, referenceMonth) : []),
    [activeLoan, referenceMonth]
  );

  const filteredRows = useMemo(() => {
    switch (filter) {
      case 'upcoming':
        return schedule.filter((r) => !r.isPast);
      case 'past':
        return schedule.filter((r) => r.isPast || r.isCurrent);
      case 'events':
        return schedule.filter(
          (r) =>
            r.isPreEmi ||
            r.isRoiChange ||
            r.isEmiChange ||
            r.isPrepayment ||
            r.isReconciled ||
            r.isCurrent
        );
      default:
        return schedule;
    }
  }, [schedule, filter]);

  const comparison = useMemo(() => {
    if (!activeLoan) return null;
    return compareReduceTenureVsReduceEmi(
      activeLoan,
      {
        loanId: activeLoan.id,
        startMonth: simStartMonth,
        lumpSumPrepayment: simLumpSum,
        monthlyExtraEmi: simExtraEmi,
        roiDelta: simRoiDelta,
      },
      referenceMonth
    );
  }, [activeLoan, simStartMonth, simLumpSum, simExtraEmi, simRoiDelta, referenceMonth]);

  if (!activeLoan || !summary) {
    return (
      <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-8 text-center text-sm text-[#64748B]">
        No loan accounts available. Add a loan from the Overview tab.
      </div>
    );
  }

  const handleJumpCurrent = () => {
    setFilter('all');
    setTimeout(() => {
      currentRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const handleExportCsv = () => {
    const csv = exportScheduleToCsv(activeLoan, schedule);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `loanbook-${activeLoan.accountNumber}-schedule.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleApplyStrategy = (strategy: 'reduceTenure' | 'reduceEmi') => {
    if (!comparison) return;
    const outcome = strategy === 'reduceTenure' ? comparison.reduceTenure : comparison.reduceEmi;
    const startRow = schedule.find((r) => r.monthKey >= simStartMonth);
    const baseRoi = startRow ? startRow.roi : activeLoan.initialRoi;
    const newRoi =
      simRoiDelta !== 0 ? Number(Math.max(0.5, baseRoi + simRoiDelta).toFixed(2)) : null;
    const newEmi =
      strategy === 'reduceEmi'
        ? outcome.newEmi
        : simExtraEmi !== 0
          ? outcome.newEmi
          : null;
    onApplyWhatIf(activeLoan.id, simStartMonth, strategy, simLumpSum, newEmi, newRoi);
    setAppliedToast(
      `Applied ${strategy === 'reduceTenure' ? 'Reduce Tenure' : 'Reduce EMI'} plan to ${activeLoan.shortName} from ${formatMonthLabel(simStartMonth)}.`
    );
    setTimeout(() => setAppliedToast(null), 4000);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            {subMode === 'rollover'
              ? `All ${loans.length} Loan Accounts · EMI Rollover, Avalanche & Snowball Planner`
              : `${activeLoan.lender} · Acc ${activeLoan.accountNumber} · Debited ${getOrdinalDay(activeLoan.debitDay)} · Orig. ${formatINRCompact(activeLoan.originalSanctionedAmount ?? activeLoan.principal)} @ ${activeLoan.initialRoi}%`}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] mt-0.5">
            {subMode === 'rollover'
              ? `${loans.length}-Loan Rollover & Avalanche Planner`
              : activeLoan.name}
          </h1>
        </div>

        {/* Sub-mode Switcher: Schedule Ledger vs Single-Loan What-If vs Rollover */}
        <div className="grid grid-cols-3 sm:inline-flex items-center p-1 rounded-lg bg-[#E7E5F2]/70 dark:bg-[#25213B] w-full sm:w-auto sm:self-start xl:self-auto">
          <button
            type="button"
            onClick={() => setSubMode('ledger')}
            className={`inline-flex items-center justify-center px-2 sm:px-3 py-2 min-h-[38px] text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              subMode === 'ledger'
                ? 'bg-white dark:bg-[#131122] text-[#0F172A] dark:text-[#F8F7FC] shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8]'
            }`}
          >
            Ledger ({schedule.length})
          </button>
          <button
            type="button"
            data-testid="tab-whatif-simulator"
            onClick={() => setSubMode('simulator')}
            className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 min-h-[38px] text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              subMode === 'simulator'
                ? 'bg-white dark:bg-[#131122] text-[#0F172A] dark:text-[#F8F7FC] shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8]'
            }`}
          >
            <Calculator className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#A78BFA] shrink-0" />
            <span>Tenure vs EMI</span>
          </button>
          <button
            type="button"
            data-testid="tab-rollover-planner"
            onClick={() => setSubMode('rollover')}
            className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 min-h-[38px] text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              subMode === 'rollover'
                ? 'bg-white dark:bg-[#131122] text-[#0F172A] dark:text-[#F8F7FC] shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8]'
            }`}
          >
            <Repeat className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#A78BFA] shrink-0" />
            <span className="sm:hidden">Rollover</span>
            <span className="hidden sm:inline">{loans.length}-Loan Rollover</span>
          </button>
        </div>
      </div>

      {subMode !== 'rollover' && (
        <>
          {/* Horizontal 6-Loan Account Switcher */}
          <div
            role="tablist"
            aria-label="Select loan account"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
          >
            {loans.map((l) => {
              const active = l.id === activeLoan.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectLoanId(l.id)}
                  className={`px-3.5 py-2 min-h-[40px] rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                      : 'bg-white dark:bg-[#131122] border-[#E7E5F2] dark:border-[#25213B] text-[#334155] dark:text-[#CBD5E1] hover:border-[#6D28D9]/60'
                  }`}
                >
                  {l.shortName} · {l.accountNumber.slice(-4)}
                </button>
              );
            })}
          </div>

          {/* Selected Loan Summary Card */}
          <div
            data-testid="schedule-summary-card"
            className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl overflow-hidden"
          >
            {/* 6 Dedicated Metrics: 2x3 on mobile, 3x2 on tablet, 6x1 on desktop */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-[#E7E5F2] dark:bg-[#25213B]">
              <div className="bg-white dark:bg-[#131122] p-3.5 sm:p-4">
                <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] truncate">
                  Remaining ({formatMonthLabel(referenceMonth)})
                </p>
                <p className="font-mono text-base font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-1 whitespace-nowrap">
                  {formatINR(summary.remainingBalance)}
                </p>
              </div>
              <div className="bg-white dark:bg-[#131122] p-3.5 sm:p-4">
                <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] truncate">
                  Monthly EMI
                </p>
                <p className="font-mono text-base font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-1 whitespace-nowrap">
                  {formatINR(summary.currentEmi)}
                </p>
              </div>
              <div className="bg-white dark:bg-[#131122] p-3.5 sm:p-4">
                <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] truncate">
                  Current ROI
                </p>
                <p className="font-mono text-base font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-1 whitespace-nowrap">
                  {summary.currentRoi.toFixed(2)}%
                </p>
              </div>
              <div className="bg-white dark:bg-[#131122] p-3.5 sm:p-4">
                <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] truncate">
                  Payoff Date
                </p>
                <p className="font-mono text-base font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-1 whitespace-nowrap">
                  {summary.payoffLabel}
                </p>
              </div>
              <div className="bg-white dark:bg-[#131122] p-3.5 sm:p-4">
                <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] truncate">
                  Original Interest
                </p>
                <p className="font-mono text-base font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-1 whitespace-nowrap">
                  {formatINR(summary.originalTotalInterest)}
                </p>
              </div>
              <div className="bg-white dark:bg-[#131122] p-3.5 sm:p-4">
                <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] truncate">
                  Updated Interest
                </p>
                <p className="font-mono text-base font-bold text-[#6D28D9] dark:text-[#A78BFA] tabular-nums mt-1 whitespace-nowrap">
                  {formatINR(summary.updatedTotalInterest)}
                </p>
              </div>
            </div>

            {/* Balanced Bottom Strip: Interest Saved + Remaining Tenure */}
            <div className="px-4 py-3 bg-[#F8F7FC]/80 dark:bg-[#0B0A14]/60 border-t border-[#E7E5F2] dark:border-[#25213B] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Interest Saved
                </p>
                <p
                  className={`font-mono text-base font-bold tabular-nums mt-0.5 whitespace-nowrap ${
                    summary.interestSaved >= 0
                      ? 'text-[#059669] dark:text-[#34D399]'
                      : 'text-[#E11D48] dark:text-[#FB7185]'
                  }`}
                >
                  {formatINR(summary.interestSaved, true)}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Remaining Tenure
                </p>
                <p className="font-mono text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-0.5 whitespace-nowrap">
                  {summary.remainingMonths > 0
                    ? `${formatDuration(summary.remainingMonths)} · ${summary.remainingMonths} EMIs`
                    : 'Paid Off'}
                </p>
              </div>
            </div>
          </div>
        </>
      )}

      {subMode === 'rollover' ? (
        <RolloverPlanner loans={loans} referenceMonth={referenceMonth} />
      ) : subMode === 'ledger' ? (
        <section className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl overflow-hidden">
          {/* Ledger Toolbar */}
          <div className="p-3.5 sm:p-4 border-b border-[#E7E5F2] dark:border-[#25213B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="grid grid-cols-4 sm:flex items-center gap-1 sm:gap-1.5 w-full sm:w-auto">
              {(
                [
                  { id: 'all', mobileLabel: 'All', desktopLabel: 'All Months' },
                  { id: 'upcoming', mobileLabel: 'Upcoming', desktopLabel: 'Upcoming' },
                  { id: 'past', mobileLabel: 'Paid', desktopLabel: 'Paid to Date' },
                  { id: 'events', mobileLabel: 'Events', desktopLabel: 'Rate / EMI / Prepay Events' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`px-2 sm:px-3 py-1.5 min-h-[36px] rounded-md text-xs font-semibold whitespace-nowrap text-center transition-colors cursor-pointer ${
                    filter === f.id
                      ? 'bg-[#6D28D9]/12 text-[#6D28D9] dark:bg-[#7C3AED]/20 dark:text-[#A78BFA]'
                      : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8F7FC]'
                  }`}
                >
                  <span className="sm:hidden">{f.mobileLabel}</span>
                  <span className="hidden sm:inline">{f.desktopLabel}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleJumpCurrent}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-[#0F172A] dark:text-[#F8F7FC] hover:border-[#6D28D9] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#A78BFA]" />
                <span>Jump to {formatMonthLabel(referenceMonth)}</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-[#0F172A] dark:text-[#F8F7FC] hover:border-[#6D28D9] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
            </div>
          </div>

          <p className="px-4 py-2 text-xs text-[#64748B] dark:text-[#94A3B8] bg-[#F8F7FC] dark:bg-[#0B0A14]/60 border-b border-[#E7E5F2] dark:border-[#25213B]">
            Tap any month row to edit ROI, set an ongoing or 1-month-only EMI, log a prepayment, or pin your actual bank statement closing balance.
          </p>

          {/* Amortization Table */}
          <div className="overflow-x-auto max-h-[560px] thin-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-[#F8F7FC] dark:bg-[#0F172A] border-b border-[#E7E5F2] dark:border-[#25213B] text-[11px] uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                <tr>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap">#</th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Month</th>
                  <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">Opening</th>
                  <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">EMI</th>
                  <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">ROI</th>
                  <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">Principal</th>
                  <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">Interest</th>
                  <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">Prepay</th>
                  <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">Closing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5F2] dark:divide-[#25213B] text-xs font-mono tabular-nums">
                {filteredRows.map((row) => {
                  const rowHighlight = row.isCurrent
                    ? 'bg-[#F5F3FF] dark:bg-[#6D28D9]/20'
                    : row.isPrepayment
                      ? 'bg-[#ECFDF5]/60 dark:bg-[#064E3B]/20'
                      : 'hover:bg-[#F8F7FC] dark:hover:bg-[#25213B]/40';

                  return (
                    <tr
                      key={`${row.monthIndex}-${row.monthKey}`}
                      ref={row.isCurrent ? currentRowRef : null}
                      onClick={() => onOpenRowOverride(activeLoan, row)}
                      className={`${rowHighlight} transition-colors cursor-pointer`}
                    >
                      <td className="py-3 px-4 text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">
                        {row.isPreEmi ? 'M0' : row.monthIndex}
                      </td>
                      <td className="py-3 px-3 font-sans font-medium text-[#0F172A] dark:text-[#F8F7FC] whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span>{row.monthLabel}</span>
                          {row.isCurrent && (
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#6D28D9] dark:text-[#A78BFA]">
                              · Current
                            </span>
                          )}
                          {row.isPreEmi && (
                            <span className="text-[10px] font-semibold text-[#D97706]">
                              · Pre-EMI
                            </span>
                          )}
                          {!row.isPreEmi && row.isInterestOnly && (
                            <span className="text-[10px] font-semibold text-[#D97706]">
                              · Int-Only
                            </span>
                          )}
                          {row.isSingleMonthEmi && (
                            <span className="text-[10px] font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                              · 1m EMI
                            </span>
                          )}
                          {row.isReconciled && (
                            <span className="text-[10px] font-semibold text-[#7C3AED] dark:text-[#A78BFA]">
                              · Synced
                            </span>
                          )}
                          <PencilLine className="w-3 h-3 text-[#94A3B8] opacity-60 ml-0.5" />
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right text-[#475569] dark:text-[#CBD5E1] whitespace-nowrap">
                        {formatINR(row.openingBalance)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right whitespace-nowrap ${
                          row.isEmiChange
                            ? 'font-bold text-[#6D28D9] dark:text-[#A78BFA]'
                            : 'text-[#0F172A] dark:text-[#F8F7FC]'
                        }`}
                      >
                        {formatINR(row.emi)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right whitespace-nowrap ${
                          row.isRoiChange
                            ? 'font-bold text-[#D97706] dark:text-[#FBBF24]'
                            : 'text-[#475569] dark:text-[#CBD5E1]'
                        }`}
                      >
                        {row.displayRoi.toFixed(2)}%
                      </td>
                      <td className="py-3 px-3 text-right text-[#059669] dark:text-[#34D399] whitespace-nowrap">
                        {formatINR(row.principalPaid)}
                      </td>
                      <td className="py-3 px-3 text-right text-[#E11D48] dark:text-[#FB7185] whitespace-nowrap">
                        {formatINR(row.interestPaid)}
                      </td>
                      <td className="py-3 px-3 text-right font-semibold text-[#059669] dark:text-[#34D399] whitespace-nowrap">
                        {row.prepayment > 0 ? formatINR(row.prepayment) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-[#0F172A] dark:text-[#F8F7FC] whitespace-nowrap">
                        {formatINR(row.closingBalance)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        /* What-If Simulator + Reduce Tenure vs Reduce EMI Comparator (PDF Page 25) */
        <section className="space-y-5">
          {appliedToast && (
            <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-[#ECFDF5] dark:bg-[#064E3B]/40 border border-[#059669]/30 text-xs font-medium text-[#065F46] dark:text-[#A7F3D0]">
              <Check className="w-4 h-4 shrink-0" />
              <span>{appliedToast}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Simulator Controls */}
            <div className="lg:col-span-5 bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5 space-y-5">
              <div className="flex items-center gap-2 pb-3 border-b border-[#E7E5F2] dark:border-[#25213B]">
                <Sliders className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" />
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                  Prepayment &amp; Rate Shock Controls
                </h2>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1.5">
                  Effective Month
                </label>
                <input
                  type="month"
                  value={simStartMonth}
                  onChange={(e) => setSimStartMonth(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-[#64748B] dark:text-[#94A3B8]">
                    One-Time Lump-Sum Prepayment
                  </span>
                  <span className="font-mono font-bold text-[#6D28D9] dark:text-[#A78BFA] tabular-nums">
                    {formatINR(simLumpSum)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(200000, Math.min(summary.remainingBalance, 1000000))}
                  step={10000}
                  value={simLumpSum}
                  onChange={(e) => setSimLumpSum(Number(e.target.value))}
                  className="w-full accent-[#6D28D9]"
                />
                <div className="flex items-center gap-2 mt-2">
                  {[0, 50000, 100000, 200000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setSimLumpSum(preset)}
                      className="px-2.5 py-1 text-[11px] font-mono rounded border border-[#E7E5F2] dark:border-[#25213B] text-[#475569] dark:text-[#CBD5E1] hover:border-[#6D28D9] cursor-pointer"
                    >
                      {preset === 0 ? '₹0' : formatINRCompact(preset)}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-[#64748B] dark:text-[#94A3B8]">
                    Extra Monthly EMI (Reduce Tenure Plan)
                  </span>
                  <span className="font-mono font-bold text-[#6D28D9] dark:text-[#A78BFA] tabular-nums">
                    {formatINR(simExtraEmi, true)}/mo
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={15000}
                  step={500}
                  value={simExtraEmi}
                  onChange={(e) => setSimExtraEmi(Number(e.target.value))}
                  className="w-full accent-[#6D28D9]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-[#64748B] dark:text-[#94A3B8]">
                    Floating ROI Change (Repo Rate Shock)
                  </span>
                  <span className="font-mono font-bold text-[#D97706] dark:text-[#FBBF24] tabular-nums">
                    {simRoiDelta > 0 ? `+${simRoiDelta.toFixed(2)}%` : `${simRoiDelta.toFixed(2)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={-1.5}
                  max={1.5}
                  step={0.25}
                  value={simRoiDelta}
                  onChange={(e) => setSimRoiDelta(Number(e.target.value))}
                  className="w-full accent-[#6D28D9]"
                />
                <div className="flex justify-between text-[11px] font-mono text-[#64748B] mt-1">
                  <span>-1.50%</span>
                  <span>0.00%</span>
                  <span>+1.50%</span>
                </div>
              </div>
            </div>

            {/* Reduce Tenure vs. Reduce EMI Side-by-Side Comparison */}
            {comparison && (
              <div className="lg:col-span-7 bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5 flex flex-col justify-between space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E7E5F2] dark:border-[#25213B]">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" />
                    <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                      Reduce Tenure vs. Reduce EMI Comparator
                    </h2>
                  </div>
                  <span className="text-xs font-medium text-[#059669] dark:text-[#34D399] tabular-nums">
                    Reduce Tenure saves {formatINR(Math.max(0, comparison.tenureAdvantageRupees))} extra
                  </span>
                </div>

                {/* Comparison Matrix Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#E7E5F2] dark:border-[#25213B] text-[#64748B] dark:text-[#94A3B8]">
                        <th className="py-2.5 pr-3 text-left font-medium">Metric</th>
                        <th className="py-2.5 px-3 text-right font-medium">Current</th>
                        <th className="py-2.5 px-3 text-right font-semibold text-[#6D28D9] dark:text-[#A78BFA]">
                          Reduce Tenure
                        </th>
                        <th className="py-2.5 pl-3 text-right font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                          Reduce EMI
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7E5F2] dark:divide-[#25213B] font-mono tabular-nums">
                      <tr>
                        <td className="py-3 pr-3 font-sans text-[#475569] dark:text-[#CBD5E1]">
                          Monthly EMI
                        </td>
                        <td className="py-3 px-3 text-right text-[#0F172A] dark:text-[#F8F7FC]">
                          {formatINR(comparison.baseline.newEmi)}
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-[#6D28D9] dark:text-[#A78BFA]">
                          {formatINR(comparison.reduceTenure.newEmi)}
                        </td>
                        <td className="py-3 pl-3 text-right font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                          {formatINR(comparison.reduceEmi.newEmi)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-3 pr-3 font-sans text-[#475569] dark:text-[#CBD5E1]">
                          Total Interest
                        </td>
                        <td className="py-3 px-3 text-right text-[#0F172A] dark:text-[#F8F7FC]">
                          {formatINR(comparison.baseline.totalInterest)}
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-[#6D28D9] dark:text-[#A78BFA]">
                          {formatINR(comparison.reduceTenure.totalInterest)}
                        </td>
                        <td className="py-3 pl-3 text-right font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                          {formatINR(comparison.reduceEmi.totalInterest)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-3 pr-3 font-sans text-[#475569] dark:text-[#CBD5E1]">
                          Interest Saved vs Current
                        </td>
                        <td className="py-3 px-3 text-right text-[#64748B]">₹0</td>
                        <td className="py-3 px-3 text-right font-bold text-[#059669] dark:text-[#34D399]">
                          {formatINR(comparison.reduceTenure.interestSavedVsCurrent, true)}
                        </td>
                        <td className="py-3 pl-3 text-right font-semibold text-[#059669] dark:text-[#34D399]">
                          {formatINR(comparison.reduceEmi.interestSavedVsCurrent, true)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-3 pr-3 font-sans text-[#475569] dark:text-[#CBD5E1]">
                          Remaining Tenure
                        </td>
                        <td className="py-3 px-3 text-right text-[#0F172A] dark:text-[#F8F7FC]">
                          {formatDuration(comparison.baseline.monthsRemaining)}
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-[#6D28D9] dark:text-[#A78BFA]">
                          {formatDuration(comparison.reduceTenure.monthsRemaining)}
                        </td>
                        <td className="py-3 pl-3 text-right text-[#0F172A] dark:text-[#F8F7FC]">
                          {formatDuration(comparison.reduceEmi.monthsRemaining)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-3 pr-3 font-sans text-[#475569] dark:text-[#CBD5E1]">
                          Payoff Date
                        </td>
                        <td className="py-3 px-3 text-right text-[#0F172A] dark:text-[#F8F7FC]">
                          {comparison.baseline.payoffLabel}
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-[#6D28D9] dark:text-[#A78BFA]">
                          {comparison.reduceTenure.payoffLabel}
                        </td>
                        <td className="py-3 pl-3 text-right text-[#0F172A] dark:text-[#F8F7FC]">
                          {comparison.reduceEmi.payoffLabel}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Visual Interest Comparison Bars */}
                <div className="space-y-2.5 pt-2">
                  {[
                    {
                      label: 'Current Plan Interest',
                      val: comparison.baseline.totalInterest,
                      color: 'bg-[#94A3B8]',
                    },
                    {
                      label: 'Reduce EMI Interest',
                      val: comparison.reduceEmi.totalInterest,
                      color: 'bg-[#0284C7]',
                    },
                    {
                      label: 'Reduce Tenure Interest (Best)',
                      val: comparison.reduceTenure.totalInterest,
                      color: 'bg-[#6D28D9]',
                    },
                  ].map((bar) => {
                    const maxVal = Math.max(
                      1,
                      comparison.baseline.totalInterest,
                      comparison.reduceEmi.totalInterest,
                      comparison.reduceTenure.totalInterest
                    );
                    const pct = Math.min(100, Math.max(4, (bar.val / maxVal) * 100));
                    return (
                      <div key={bar.label}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-[#475569] dark:text-[#CBD5E1]">{bar.label}</span>
                          <span className="font-mono font-semibold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums">
                            {formatINR(bar.val)}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-[#E7E5F2] dark:bg-[#25213B] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${bar.color}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* One-Tap Apply Buttons */}
                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => handleApplyStrategy('reduceTenure')}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Apply Reduce Tenure to Schedule
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyStrategy('reduceEmi')}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg border border-[#0284C7] text-[#0284C7] dark:text-[#38BDF8] text-xs font-semibold hover:bg-[#0284C7]/10 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Apply Reduce EMI to Schedule
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
