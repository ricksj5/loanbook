import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Percent,
  XCircle,
} from 'lucide-react';
import { ConversionMode, LoanAccount } from '../types/loan';
import {
  addMonths,
  formatDuration,
  formatINR,
  formatINRCompact,
} from '../utils/loanEngine';
import { calculateConversionBreakeven } from '../utils/planningCalculators';

interface ConversionBreakevenPanelProps {
  loans: LoanAccount[];
  referenceMonth: string;
}

export function ConversionBreakevenPanel({
  loans,
  referenceMonth,
}: ConversionBreakevenPanelProps) {
  const floatingLoanIds = useMemo(
    () => loans.filter((l) => l.category !== 'Car Loan').map((l) => l.id),
    [loans]
  );

  // Default to the first loan so user sees realistic single-loan conversion math immediately
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    loans[0] ? [loans[0].id] : []
  );
  const [effectiveMonth, setEffectiveMonth] = useState<string>(() =>
    addMonths(referenceMonth, 1)
  );
  const [rateDrop, setRateDrop] = useState<number>(0.5);
  const [upfrontFee, setUpfrontFee] = useState<number>(2500);
  const [includeGst18, setIncludeGst18] = useState<boolean>(true);
  const [mode, setMode] = useState<ConversionMode>('reduceTenure');

  const result = useMemo(
    () =>
      calculateConversionBreakeven(
        loans,
        {
          loanIds: selectedIds,
          effectiveMonth,
          rateDropPercent: rateDrop,
          upfrontFee,
          includeGst18,
          mode,
        },
        referenceMonth
      ),
    [loans, selectedIds, effectiveMonth, rateDrop, upfrontFee, includeGst18, mode, referenceMonth]
  );

  const toggleLoan = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((x) => x !== id)
          : prev
        : [...prev, id]
    );
  };

  const verdictStyle =
    result.verdict === 'strong_go' || result.verdict === 'go'
      ? 'bg-[#F5F3FF] dark:bg-[#6D28D9]/15 border-[#6D28D9]/40 text-[#6D28D9] dark:text-[#A78BFA]'
      : result.verdict === 'borderline'
        ? 'bg-[#FFFBEB] dark:bg-[#78350F]/20 border-[#D97706]/40 text-[#B45309] dark:text-[#FBBF24]'
        : 'bg-[#FEF2F2] dark:bg-[#7F1D1D]/20 border-[#E11D48]/40 text-[#E11D48] dark:text-[#FB7185]';

  return (
    <div className="space-y-6">
      {/* Verdict Banner */}
      <div
        data-testid="conversion-verdict-banner"
        className={`rounded-xl border p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4 ${verdictStyle}`}
      >
        <div className="flex items-start gap-3">
          {result.verdict === 'strong_go' || result.verdict === 'go' ? (
            <CheckCircle2 className="w-6 h-6 shrink-0 mt-0.5" />
          ) : result.verdict === 'borderline' ? (
            <AlertTriangle className="w-6 h-6 shrink-0 mt-0.5" />
          ) : (
            <XCircle className="w-6 h-6 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="text-xs font-bold uppercase tracking-wider">
              ROI Conversion / Balance Transfer Verdict
            </p>
            <h2
              data-testid="conversion-verdict-title"
              className="font-display text-xl font-extrabold text-[#0F172A] dark:text-[#F8F7FC] mt-0.5"
            >
              {result.verdictTitle}
            </h2>
            <p className="text-xs text-[#334155] dark:text-[#CBD5E1] mt-1">
              {result.verdictReason}
            </p>
          </div>
        </div>

        <div className="shrink-0 bg-white dark:bg-[#0B0A14] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl px-4 py-3 min-w-[190px]">
          <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
            Fee Recovery (Break-Even)
          </p>
          <p
            data-testid="conversion-breakeven-months"
            className="font-mono text-2xl font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-0.5"
          >
            {result.breakevenMonths !== null
              ? `${result.breakevenMonths} ${result.breakevenMonths === 1 ? 'month' : 'months'}`
              : 'Never'}
          </p>
          <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
            {result.breakevenMonthLabel
              ? `Breaks even by ${result.breakevenMonthLabel}`
              : 'Savings do not cover fee'}
          </p>
        </div>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Inputs Card */}
        <div className="lg:col-span-5 bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5 space-y-5">
          {/* Loan Selection */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8F7FC]">
                Accounts to Convert ({selectedIds.length}/{loans.length})
              </p>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  data-testid="conversion-select-floating"
                  onClick={() => setSelectedIds(floatingLoanIds)}
                  className="font-semibold text-[#6D28D9] dark:text-[#A78BFA] hover:underline cursor-pointer"
                >
                  All Floating ({floatingLoanIds.length})
                </button>
                <span className="text-[#CBD5E1]">·</span>
                <button
                  type="button"
                  onClick={() => loans[0] && setSelectedIds([loans[0].id])}
                  className="font-semibold text-[#64748B] hover:underline cursor-pointer"
                >
                  Home Only
                </button>
              </div>
            </div>

            <div className="divide-y divide-[#E7E5F2] dark:divide-[#25213B] border border-[#E7E5F2] dark:border-[#25213B] rounded-lg max-h-[220px] overflow-y-auto">
              {loans.map((loan) => {
                const rates = Object.values(loan.roiChanges);
                const currentRoi = rates[rates.length - 1] ?? loan.initialRoi;
                return (
                  <label
                    key={loan.id}
                    className="flex items-center justify-between px-3 py-2 text-xs cursor-pointer hover:bg-[#F8F7FC] dark:hover:bg-[#25213B]/40"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(loan.id)}
                        onChange={() => toggleLoan(loan.id)}
                        className="accent-[#6D28D9] w-4 h-4 shrink-0 cursor-pointer"
                      />
                      <span className="font-medium text-[#0F172A] dark:text-[#F8F7FC] truncate">
                        {loan.name}
                      </span>
                    </span>
                    <span className="font-mono text-[#64748B] shrink-0 ml-2">
                      {currentRoi.toFixed(2)}%
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Proposed Rate Reduction */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-[#64748B] dark:text-[#94A3B8]">
                Proposed Rate Reduction
              </span>
              <span className="font-mono font-bold text-[#6D28D9] dark:text-[#A78BFA] tabular-nums">
                −{rateDrop.toFixed(2)}%
              </span>
            </div>
            <input
              type="range"
              min="0.05"
              max="1.5"
              step="0.05"
              value={rateDrop}
              onChange={(e) => setRateDrop(Number(e.target.value))}
              className="w-full accent-[#6D28D9] cursor-pointer"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {[0.15, 0.25, 0.5, 0.75, 1.0].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setRateDrop(d)}
                  className={`px-2.5 py-1 text-[11px] font-mono rounded-md border cursor-pointer ${
                    Math.abs(rateDrop - d) < 0.001
                      ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                      : 'border-[#E7E5F2] dark:border-[#25213B] text-[#475569] dark:text-[#CBD5E1]'
                  }`}
                >
                  −{d.toFixed(2)}%
                </button>
              ))}
            </div>
          </div>

          {/* Upfront Fee + GST */}
          <div className="space-y-2.5 pt-2 border-t border-[#E7E5F2] dark:border-[#25213B]">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="conversion-fee-input"
                className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]"
              >
                Conversion / BT Fee (₹)
              </label>
              <span className="text-[11px] font-mono text-[#64748B]">
                Total: <strong className="text-[#0F172A] dark:text-[#F8F7FC]">{formatINR(result.totalFeeWithGst)}</strong>
              </span>
            </div>
            <input
              id="conversion-fee-input"
              data-testid="conversion-fee-input"
              type="number"
              min="0"
              step="100"
              value={upfrontFee}
              onChange={(e) => setUpfrontFee(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: '₹2,500 (Bank Std)', val: 2500 },
                { label: '₹5,000', val: 5000 },
                { label: '₹10,000 (BT/MODT)', val: 10000 },
              ].map((p) => (
                <button
                  key={p.val}
                  type="button"
                  onClick={() => setUpfrontFee(p.val)}
                  className={`px-2.5 py-1 text-[11px] font-mono rounded-md border cursor-pointer ${
                    upfrontFee === p.val
                      ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                      : 'border-[#E7E5F2] dark:border-[#25213B] text-[#475569] dark:text-[#CBD5E1]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#CBD5E1] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={includeGst18}
                onChange={(e) => setIncludeGst18(e.target.checked)}
                className="accent-[#6D28D9] w-4 h-4 rounded cursor-pointer"
              />
              <span>
                Add 18% GST ({formatINR(result.gstAmount)}) — standard on bank conversion fees
              </span>
            </label>
          </div>

          {/* Bank Reset Mode & Effective Month */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E7E5F2] dark:border-[#25213B]">
            <div>
              <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
                Post-Conversion Reset
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setMode('reduceTenure')}
                  className={`py-2 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                    mode === 'reduceTenure'
                      ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                      : 'border-[#E7E5F2] dark:border-[#25213B] text-[#475569] dark:text-[#CBD5E1]'
                  }`}
                >
                  Cut Tenure
                </button>
                <button
                  type="button"
                  onClick={() => setMode('reduceEmi')}
                  className={`py-2 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                    mode === 'reduceEmi'
                      ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                      : 'border-[#E7E5F2] dark:border-[#25213B] text-[#475569] dark:text-[#CBD5E1]'
                  }`}
                >
                  Cut EMI
                </button>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
                Effective Month
              </label>
              <input
                type="month"
                value={effectiveMonth}
                onChange={(e) => setEffectiveMonth(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-xs font-mono text-[#0F172A] dark:text-[#F8F7FC]"
              />
            </div>
          </div>
        </div>

        {/* Right KPI Grid & Per-Loan Impact Table */}
        <div className="lg:col-span-7 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5">
              <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Net Profit (After Fee + GST)
              </p>
              <p
                data-testid="conversion-net-profit"
                className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                  result.netProfitAfterFee >= 0
                    ? 'text-[#059669] dark:text-[#34D399]'
                    : 'text-[#E11D48] dark:text-[#FB7185]'
                }`}
              >
                {result.netProfitAfterFee >= 0
                  ? `+${formatINR(result.netProfitAfterFee)}`
                  : formatINR(result.netProfitAfterFee)}
              </p>
              <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                Gross saved {formatINR(result.grossInterestSaved)} − Fee {formatINR(result.totalFeeWithGst)}
              </p>
            </div>

            <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5">
              <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                {mode === 'reduceTenure' ? 'Tenure Cut & Fee Return' : 'Monthly Cashflow Freed'}
              </p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-[#6D28D9] dark:text-[#A78BFA] tabular-nums">
                {mode === 'reduceTenure'
                  ? result.maxMonthsSaved > 0
                    ? formatDuration(result.maxMonthsSaved)
                    : '0m'
                  : `${formatINR(result.totalMonthlyEmiSaved)}/mo`}
              </p>
              <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                Return on upfront fee: <strong className="font-mono">{result.roiMultipleOnFee}x</strong>
              </p>
            </div>
          </div>

          {/* Per-Loan Conversion Breakdown */}
          <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E7E5F2] dark:border-[#25213B] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Percent className="w-4 h-4 text-[#6D28D9]" />
                <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                  Account-Wise Conversion Impact ({result.loanBreakdowns.length})
                </h3>
              </div>
              <span className="text-[11px] font-mono text-[#64748B]">
                Total Gross: {formatINRCompact(result.grossInterestSaved)}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8F7FC] dark:bg-[#0B0A14] border-b border-[#E7E5F2] dark:border-[#25213B] text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider">
                    <th className="py-2.5 px-4">Loan Account</th>
                    <th className="py-2.5 px-4 text-right">Rate Reset</th>
                    <th className="py-2.5 px-4 text-right">Balance</th>
                    <th className="py-2.5 px-4 text-right">
                      {mode === 'reduceTenure' ? 'New Payoff' : 'New EMI'}
                    </th>
                    <th className="py-2.5 px-4 text-right">Gross Saved</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E5F2] dark:divide-[#25213B] text-xs">
                  {result.loanBreakdowns.map((item) => (
                    <tr key={item.loanId} className="hover:bg-[#F8F7FC] dark:hover:bg-[#25213B]/40">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#0F172A] dark:text-[#F8F7FC] whitespace-nowrap">
                          {item.name}
                        </p>
                        <p className="text-[11px] font-mono text-[#64748B]">
                          Acc {item.accountNumber}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="text-[#64748B]">{item.currentRoi.toFixed(2)}%</span>
                        <span className="mx-1 text-[#94A3B8]">→</span>
                        <span className="font-bold text-[#6D28D9] dark:text-[#A78BFA]">
                          {item.newRoi.toFixed(2)}%
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#475569] dark:text-[#CBD5E1] whitespace-nowrap">
                        {formatINRCompact(item.remainingBalance)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {mode === 'reduceTenure' ? (
                          <div>
                            <p className="font-semibold text-[#0F172A] dark:text-[#F8F7FC]">
                              {item.newPayoffLabel}
                            </p>
                            {item.monthsSaved > 0 && (
                              <p className="text-[10px] text-[#059669] dark:text-[#34D399]">
                                −{formatDuration(item.monthsSaved)}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div>
                            <p className="font-semibold text-[#0F172A] dark:text-[#F8F7FC]">
                              {formatINR(item.newEmi)}/mo
                            </p>
                            {item.monthlyEmiSaved > 0 && (
                              <p className="text-[10px] text-[#059669] dark:text-[#34D399]">
                                −{formatINR(item.monthlyEmiSaved)}/mo
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#059669] dark:text-[#34D399] whitespace-nowrap">
                        +{formatINR(item.grossInterestSaved)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
