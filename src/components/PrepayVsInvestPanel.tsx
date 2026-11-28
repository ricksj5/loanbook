import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Landmark,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { InvestmentAssetType, LoanAccount } from '../types/loan';
import {
  addMonths,
  formatDuration,
  formatINR,
  formatINRCompact,
} from '../utils/loanEngine';
import { simulatePrepayVsInvest } from '../utils/planningCalculators';

interface PrepayVsInvestPanelProps {
  loans: LoanAccount[];
  referenceMonth: string;
}

const ASSET_PRESETS: Array<{
  id: InvestmentAssetType;
  label: string;
  defaultReturn: number;
  taxNote: string;
}> = [
  {
    id: 'equity_mf',
    label: 'Equity MF / SIP',
    defaultReturn: 12,
    taxNote: '12.5% LTCG (+4% cess) above ₹1.25 L gains',
  },
  {
    id: 'debt_fd',
    label: 'Bank FD / Debt',
    defaultReturn: 7.5,
    taxNote: 'Gains taxed at your income slab + 4% cess',
  },
  {
    id: 'tax_free',
    label: 'PPF / EPF (EEE)',
    defaultReturn: 7.1,
    taxNote: '0% tax on maturity (Exempt-Exempt-Exempt)',
  },
];

export function PrepayVsInvestPanel({
  loans,
  referenceMonth,
}: PrepayVsInvestPanelProps) {
  // Default to highest-ROI loan (Top-Up ₹6L at 8.15%)
  const defaultLoanId = useMemo(() => {
    const sorted = [...loans].sort((a, b) => {
      const aRates = Object.values(a.roiChanges);
      const bRates = Object.values(b.roiChanges);
      const aLatest = aRates[aRates.length - 1] ?? a.initialRoi;
      const bLatest = bRates[bRates.length - 1] ?? b.initialRoi;
      return bLatest - aLatest;
    });
    return sorted[0]?.id || loans[0]?.id || '';
  }, [loans]);

  const [loanId, setLoanId] = useState<string>(defaultLoanId);
  const [startMonth, setStartMonth] = useState<string>(() => addMonths(referenceMonth, 1));
  const [lumpSum, setLumpSum] = useState<number>(100000);
  const [monthlySurplus, setMonthlySurplus] = useState<number>(3000);
  const [assetType, setAssetType] = useState<InvestmentAssetType>('equity_mf');
  const [expectedReturn, setExpectedReturn] = useState<number>(12);
  const [taxSlab, setTaxSlab] = useState<number>(30);
  const [applyTaxShield, setApplyTaxShield] = useState<boolean>(false);

  const selectedLoan = useMemo(
    () => loans.find((l) => l.id === loanId) || loans[0],
    [loans, loanId]
  );

  const result = useMemo(() => {
    if (!selectedLoan) return null;
    return simulatePrepayVsInvest(
      selectedLoan,
      {
        loanId: selectedLoan.id,
        startMonth,
        lumpSumAmount: lumpSum,
        monthlySurplus,
        assetType,
        expectedAnnualReturn: expectedReturn,
        taxSlabPercent: taxSlab,
        applyLoanTaxShield: applyTaxShield,
      },
      referenceMonth
    );
  }, [
    selectedLoan,
    startMonth,
    lumpSum,
    monthlySurplus,
    assetType,
    expectedReturn,
    taxSlab,
    applyTaxShield,
    referenceMonth,
  ]);

  if (!selectedLoan || !result) return null;

  const activePreset = ASSET_PRESETS.find((p) => p.id === assetType) || ASSET_PRESETS[0];
  const absAdvantage = Math.abs(result.investAdvantageRupees);

  // Build Dual-Curve SVG Chart
  const chartData = result.yearlyCurve;
  const chartW = 620;
  const chartH = 220;
  const padL = 56;
  const padR = 20;
  const padT = 16;
  const padB = 30;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const allVals = chartData.flatMap((d) => [d.prepayNetWealth, d.investNetWealth]);
  const minVal = Math.min(0, ...allVals);
  const maxVal = Math.max(100000, ...allVals);
  const span = Math.max(1, maxVal - minVal);

  const getX = (idx: number) =>
    chartData.length <= 1 ? padL : padL + (idx / (chartData.length - 1)) * plotW;
  const getY = (val: number) => padT + plotH - ((val - minVal) / span) * plotH;

  const prepayPath = chartData
    .map((d, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(d.prepayNetWealth).toFixed(1)}`)
    .join(' ');
  const investPath = chartData
    .map((d, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(d.investNetWealth).toFixed(1)}`)
    .join(' ');

  const zeroY = getY(0);

  return (
    <div className="space-y-6">
      {/* Verdict Hero Strip */}
      <div
        data-testid="arbitrage-verdict-banner"
        className={`rounded-xl border p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4 ${
          result.winner === 'prepay'
            ? 'bg-[#F5F3FF] dark:bg-[#6D28D9]/15 border-[#6D28D9]/40'
            : result.winner === 'invest'
              ? 'bg-[#F0F9FF] dark:bg-[#0C4A6E]/20 border-[#0284C7]/35'
              : 'bg-white dark:bg-[#131122] border-[#E7E5F2] dark:border-[#25213B]'
        }`}
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
            {result.winner === 'prepay' ? (
              <>
                <ShieldCheck className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" />
                <span className="text-[#6D28D9] dark:text-[#A78BFA]">
                  Prepaying {result.loanName} Wins · 100% Risk-Free
                </span>
              </>
            ) : result.winner === 'invest' ? (
              <>
                <TrendingUp className="w-4 h-4 text-[#0284C7] dark:text-[#38BDF8]" />
                <span className="text-[#0284C7] dark:text-[#38BDF8]">
                  Investing in {activePreset.label} Wins · Market-Linked
                </span>
              </>
            ) : (
              <>
                <ArrowRightLeft className="w-4 h-4 text-[#64748B]" />
                <span className="text-[#64748B]">Virtual Tie</span>
              </>
            )}
          </div>
          <h2
            data-testid="arbitrage-verdict-amount"
            className="font-display text-xl sm:text-2xl font-extrabold text-[#0F172A] dark:text-[#F8F7FC]"
          >
            {result.winner === 'prepay'
              ? `Prepay beats ${activePreset.label} by +${formatINR(absAdvantage)}`
              : result.winner === 'invest'
                ? `${activePreset.label} beats Prepay by +${formatINR(absAdvantage)}`
                : 'Both paths end at nearly identical net wealth'}
          </h2>
          <p className="text-xs text-[#475569] dark:text-[#CBD5E1]">
            Compared apples-to-apples over {formatDuration(result.horizonMonths)} (until {result.basePayoffLabel}), reinvesting freed EMIs after early loan closure.
          </p>
        </div>

        <div className="shrink-0 bg-white dark:bg-[#0B0A14] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl px-4 py-3 min-w-[200px]">
          <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
            Break-Even Return Needed
          </p>
          <p
            data-testid="arbitrage-breakeven-rate"
            className="font-mono text-2xl font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-0.5"
          >
            {result.breakevenPreTaxReturn.toFixed(2)}%{' '}
            <span className="text-xs font-normal text-[#64748B]">p.a.</span>
          </p>
          <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
            vs. {result.effectiveLoanRoi.toFixed(2)}% effective loan ROI
          </p>
        </div>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Controls */}
        <div className="lg:col-span-5 bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5 space-y-5">
          <div>
            <label
              htmlFor="arbitrage-loan-select"
              className="block text-xs font-semibold text-[#0F172A] dark:text-[#F8F7FC] mb-1.5"
            >
              Target Loan Account
            </label>
            <select
              id="arbitrage-loan-select"
              data-testid="arbitrage-loan-select"
              value={loanId}
              onChange={(e) => setLoanId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-medium text-[#0F172A] dark:text-[#F8F7FC]"
            >
              {loans.map((l) => {
                const rates = Object.values(l.roiChanges);
                const latestRoi = rates[rates.length - 1] ?? l.initialRoi;
                return (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.accountNumber}) · {latestRoi.toFixed(2)}%
                  </option>
                );
              })}
            </select>
          </div>

          {/* Lump-Sum Bonus */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-[#64748B] dark:text-[#94A3B8]">
                One-Time Cash / Bonus
              </span>
              <span className="font-mono font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums">
                {formatINR(lumpSum)}
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="1000000"
              step="25000"
              value={lumpSum}
              onChange={(e) => setLumpSum(Number(e.target.value))}
              className="w-full accent-[#6D28D9] cursor-pointer"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {[0, 100000, 200000, 500000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setLumpSum(amt)}
                  className={`px-2.5 py-1 text-[11px] font-mono rounded-md border cursor-pointer ${
                    lumpSum === amt
                      ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                      : 'border-[#E7E5F2] dark:border-[#25213B] text-[#475569] dark:text-[#CBD5E1]'
                  }`}
                >
                  {amt === 0 ? '₹0' : formatINRCompact(amt)}
                </button>
              ))}
            </div>
          </div>

          {/* Monthly Extra Surplus */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-[#64748B] dark:text-[#94A3B8]">
                Monthly Surplus (Extra EMI vs. SIP)
              </span>
              <span className="font-mono font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums">
                {formatINR(monthlySurplus)}/mo
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="25000"
              step="500"
              value={monthlySurplus}
              onChange={(e) => setMonthlySurplus(Number(e.target.value))}
              className="w-full accent-[#6D28D9] cursor-pointer"
            />
          </div>

          {/* Investment Vehicle Presets */}
          <div className="pt-3 border-t border-[#E7E5F2] dark:border-[#25213B] space-y-3">
            <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8F7FC]">
              Alternative Investment Vehicle
            </p>
            <div className="grid grid-cols-3 gap-2">
              {ASSET_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`asset-preset-${preset.id}`}
                  onClick={() => {
                    setAssetType(preset.id);
                    setExpectedReturn(preset.defaultReturn);
                  }}
                  className={`px-2 py-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer text-center ${
                    assetType === preset.id
                      ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                      : 'border-[#E7E5F2] dark:border-[#25213B] text-[#475569] dark:text-[#CBD5E1] hover:border-[#6D28D9]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              Tax rule: {activePreset.taxNote}
            </p>

            {/* Expected Return Slider */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Expected Pre-Tax Return
                </span>
                <span className="font-mono font-bold text-[#0284C7] dark:text-[#38BDF8] tabular-nums">
                  {expectedReturn.toFixed(1)}% p.a.
                </span>
              </div>
              <input
                type="range"
                min="4"
                max="18"
                step="0.5"
                value={expectedReturn}
                onChange={(e) => setExpectedReturn(Number(e.target.value))}
                className="w-full accent-[#0284C7] cursor-pointer"
              />
            </div>

            {/* Income Slab & Optional Loan Tax Shield */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
                  Income Tax Slab
                </label>
                <select
                  value={taxSlab}
                  onChange={(e) => setTaxSlab(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-xs font-mono text-[#0F172A] dark:text-[#F8F7FC]"
                >
                  <option value={0}>0% (No tax)</option>
                  <option value={5}>5% + 4% cess</option>
                  <option value={20}>20% + 4% cess</option>
                  <option value={30}>30% + 4% cess</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
                  Start Month
                </label>
                <input
                  type="month"
                  value={startMonth}
                  onChange={(e) => setStartMonth(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-xs font-mono text-[#0F172A] dark:text-[#F8F7FC]"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 pt-1 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={applyTaxShield}
                onChange={(e) => setApplyTaxShield(e.target.checked)}
                className="accent-[#6D28D9] w-4 h-4 mt-0.5 rounded cursor-pointer"
              />
              <span className="text-[#475569] dark:text-[#CBD5E1] leading-snug">
                Apply Old Regime Sec 24(b) loan tax shield (reduces effective loan ROI from{' '}
                {result.loanRoi.toFixed(2)}% to{' '}
                {(result.loanRoi * (1 - (taxSlab / 100) * 1.04)).toFixed(2)}%)
              </span>
            </label>
          </div>
        </div>

        {/* Right Comparison Cards + Chart */}
        <div className="lg:col-span-7 space-y-5">
          {/* Side-by-Side Path A vs Path B */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Path A: Prepay Loan */}
            <div
              className={`bg-white dark:bg-[#131122] rounded-xl p-5 border ${
                result.winner === 'prepay'
                  ? 'border-[#6D28D9] ring-1 ring-[#6D28D9]/20'
                  : 'border-[#E7E5F2] dark:border-[#25213B]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6D28D9] dark:text-[#A78BFA]">
                  <Landmark className="w-4 h-4" />
                  <span>Path A · Prepay Loan</span>
                </span>
                {result.winner === 'prepay' && (
                  <CheckCircle2 className="w-4 h-4 text-[#059669]" />
                )}
              </div>

              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                Net Debt-Free Wealth by {result.basePayoffLabel}
              </p>
              <p
                data-testid="arbitrage-prepay-corpus"
                className="font-mono text-2xl font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-0.5"
              >
                {formatINR(result.prepayPathPostTaxCorpus)}
              </p>

              <div className="mt-4 pt-3 border-t border-[#E7E5F2] dark:border-[#25213B] space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#64748B] dark:text-[#94A3B8]">Guaranteed Interest Saved</span>
                  <span className="font-mono font-semibold text-[#059669] dark:text-[#34D399] tabular-nums">
                    +{formatINR(result.guaranteedInterestSaved)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#64748B] dark:text-[#94A3B8]">Loan Closes Early</span>
                  <span className="font-mono font-semibold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums">
                    {result.prepayPayoffLabel} ({formatDuration(result.monthsSavedByPrepay)} saved)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#64748B] dark:text-[#94A3B8]">Tax on Reinvested EMIs</span>
                  <span className="font-mono text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                    −{formatINR(result.prepayPathTaxPaid)}
                  </span>
                </div>
              </div>
            </div>

            {/* Path B: Keep Loan & Invest */}
            <div
              className={`bg-white dark:bg-[#131122] rounded-xl p-5 border ${
                result.winner === 'invest'
                  ? 'border-[#0284C7] ring-1 ring-[#0284C7]/20'
                  : 'border-[#E7E5F2] dark:border-[#25213B]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0284C7] dark:text-[#38BDF8]">
                  <TrendingUp className="w-4 h-4" />
                  <span>Path B · Invest ({activePreset.label})</span>
                </span>
                {result.winner === 'invest' && (
                  <CheckCircle2 className="w-4 h-4 text-[#0284C7]" />
                )}
              </div>

              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                Post-Tax Corpus by {result.basePayoffLabel}
              </p>
              <p
                data-testid="arbitrage-invest-corpus"
                className="font-mono text-2xl font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-0.5"
              >
                {formatINR(result.investPathPostTaxCorpus)}
              </p>

              <div className="mt-4 pt-3 border-t border-[#E7E5F2] dark:border-[#25213B] space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#64748B] dark:text-[#94A3B8]">Gross Corpus (Pre-Tax)</span>
                  <span className="font-mono font-semibold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums">
                    {formatINR(result.investPathGrossCorpus)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#64748B] dark:text-[#94A3B8]">Total Cash Invested</span>
                  <span className="font-mono text-[#475569] dark:text-[#CBD5E1] tabular-nums">
                    {formatINR(result.totalCashDeployed)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#64748B] dark:text-[#94A3B8]">Est. Capital Gains / Slab Tax</span>
                  <span className="font-mono font-semibold text-[#E11D48] dark:text-[#FB7185] tabular-nums">
                    −{formatINR(result.investPathTaxPaid)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Dual-Curve Net Wealth Trajectory SVG Chart */}
          <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
              <div>
                <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                  Net Wealth Trajectory (Corpus − Remaining Loan Principal)
                </h3>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  Both paths spend the exact same monthly rupees; higher curve means more net worth.
                </p>
              </div>
              <div className="flex items-center gap-4 text-[11px] font-semibold shrink-0">
                <span className="inline-flex items-center gap-1.5 text-[#6D28D9] dark:text-[#A78BFA]">
                  <span className="w-3 h-0.5 bg-[#6D28D9] inline-block" />
                  Prepay Path
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#0284C7] dark:text-[#38BDF8]">
                  <span className="w-3 h-0.5 bg-[#0284C7] inline-block" />
                  Invest Path
                </span>
              </div>
            </div>

            {chartData.length > 1 ? (
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full h-auto"
                role="img"
                aria-label="Prepay versus Invest net wealth comparison chart"
              >
                {/* Horizontal reference grid */}
                {[minVal, (minVal + maxVal) / 2, maxVal].map((v, idx) => {
                  const y = getY(v);
                  return (
                    <g key={idx}>
                      <line
                        x1={padL}
                        x2={chartW - padR}
                        y1={y}
                        y2={y}
                        stroke="currentColor"
                        className="text-[#E7E5F2] dark:text-[#25213B]"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={padL - 8}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-[#64748B] text-[10px] font-mono"
                      >
                        {formatINRCompact(v).replace('₹', '')}
                      </text>
                    </g>
                  );
                })}

                {/* Zero line */}
                {minVal < 0 && maxVal > 0 && (
                  <line
                    x1={padL}
                    x2={chartW - padR}
                    y1={zeroY}
                    y2={zeroY}
                    stroke="currentColor"
                    className="text-[#94A3B8]"
                    strokeWidth="1"
                  />
                )}

                {/* Invest curve */}
                <path
                  d={investPath}
                  fill="none"
                  stroke="#0284C7"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Prepay curve */}
                <path
                  d={prepayPath}
                  fill="none"
                  stroke="#6D28D9"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* X-axis year labels */}
                {chartData.map((pt, idx) => {
                  const step = Math.max(1, Math.ceil(chartData.length / 6));
                  if (idx !== 0 && idx !== chartData.length - 1 && idx % step !== 0) return null;
                  return (
                    <text
                      key={pt.year}
                      x={getX(idx)}
                      y={chartH - 8}
                      textAnchor="middle"
                      className="fill-[#64748B] text-[10px] font-mono"
                    >
                      {pt.year}
                    </text>
                  );
                })}
              </svg>
            ) : (
              <p className="text-xs text-[#64748B] py-8 text-center">
                Select a loan with at least 12 remaining months to plot the multi-year wealth curve.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
