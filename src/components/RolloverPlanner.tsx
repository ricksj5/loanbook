import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Flame,
  Home,
  Repeat,
  Snowflake,
  Sparkles,
  TrendingDown,
} from 'lucide-react';
import { LoanAccount, RolloverStrategy } from '../types/loan';
import {
  addMonths,
  formatDuration,
  formatINR,
  formatINRCompact,
  simulatePortfolioRollover,
} from '../utils/loanEngine';

interface RolloverPlannerProps {
  loans: LoanAccount[];
  referenceMonth: string;
}

const STRATEGIES: Array<{
  id: RolloverStrategy;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'avalanche',
    label: 'Avalanche (Highest ROI)',
    desc: 'Targets 8.15% Top-Ups first for maximum interest savings.',
    icon: Flame,
  },
  {
    id: 'snowball',
    label: 'Snowball (Smallest First)',
    desc: 'Closes smallest balances first for fast monthly cashflow wins.',
    icon: Snowflake,
  },
  {
    id: 'homeFirst',
    label: 'Home Loan Priority',
    desc: 'Redirects freed EMIs directly into your 2049 Home Loan.',
    icon: Home,
  },
];

export function RolloverPlanner({ loans, referenceMonth }: RolloverPlannerProps) {
  const [startMonth, setStartMonth] = useState<string>(addMonths(referenceMonth, 1));
  const [strategy, setStrategy] = useState<RolloverStrategy>('avalanche');
  const [rolloverFreedEmis, setRolloverFreedEmis] = useState<boolean>(true);
  const [extraMonthlyBudget, setExtraMonthlyBudget] = useState<number>(0);
  const [oneTimePoolPrepayment, setOneTimePoolPrepayment] = useState<number>(0);

  const result = useMemo(
    () =>
      simulatePortfolioRollover(loans, {
        startMonth,
        strategy,
        rolloverFreedEmis,
        extraMonthlyBudget,
        oneTimePoolPrepayment,
      }),
    [loans, startMonth, strategy, rolloverFreedEmis, extraMonthlyBudget, oneTimePoolPrepayment]
  );

  // Dual-curve SVG (Baseline vs Optimized)
  const curve = result.yearlyCurve;
  const maxVal = Math.max(
    1,
    ...curve.map((c) => Math.max(c.baselineBalance, c.optimizedBalance))
  );
  const chartW = 640;
  const chartH = 190;
  const padX = 46;
  const padY = 18;
  const innerW = chartW - padX * 2;
  const innerH = chartH - padY * 2;

  const toX = (idx: number) =>
    padX + (curve.length <= 1 ? 0 : (idx / (curve.length - 1)) * innerW);
  const toY = (val: number) => padY + (1 - val / maxVal) * innerH;

  const basePoints = curve
    .map((pt, i) => `${toX(i).toFixed(1)},${toY(pt.baselineBalance).toFixed(1)}`)
    .join(' ');
  const optPoints = curve
    .map((pt, i) => `${toX(i).toFixed(1)},${toY(pt.optimizedBalance).toFixed(1)}`)
    .join(' ');

  return (
    <section data-testid="rollover-planner-section" className="space-y-5">
      {/* Top Hero Impact Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-4">
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            New Debt-Free Target
          </p>
          <p
            data-testid="rollover-new-debtfree"
            className="font-mono text-xl font-bold text-[#6D28D9] dark:text-[#A78BFA] tabular-nums mt-1"
          >
            {result.newDebtFreeLabel}
          </p>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1 tabular-nums">
            vs. {result.baseDebtFreeLabel} current
          </p>
        </div>

        <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-4">
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            Time Cut Off Debt
          </p>
          <p
            data-testid="rollover-time-saved"
            className="font-mono text-xl font-bold text-[#059669] dark:text-[#34D399] tabular-nums mt-1"
          >
            {formatDuration(result.monthsSaved)} faster
          </p>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1 tabular-nums">
            {result.monthsSaved} monthly EMIs eliminated
          </p>
        </div>

        <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-4">
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            Total Interest Saved
          </p>
          <p
            data-testid="rollover-interest-saved"
            className="font-mono text-xl font-bold text-[#059669] dark:text-[#34D399] tabular-nums mt-1"
          >
            {formatINR(result.totalInterestSaved, true)}
          </p>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1 tabular-nums">
            Remaining int: {formatINRCompact(result.newRemainingInterest)} vs.{' '}
            {formatINRCompact(result.baseRemainingInterest)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-4">
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            Monthly Outflow Cap
          </p>
          <p className="font-mono text-xl font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-1">
            {formatINR(result.monthlyBudgetOptimized)}/mo
          </p>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1 tabular-nums">
            {extraMonthlyBudget === 0
              ? 'Zero extra pocket spend (same EMI budget)'
              : `${formatINR(result.monthlyBudgetBaseline)} base + ${formatINR(extraMonthlyBudget)} extra`}
          </p>
        </div>
      </div>

      {/* Controls + Dual Trajectory Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Controls */}
        <div className="lg:col-span-5 bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5 space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-[#E7E5F2] dark:border-[#25213B]">
            <Repeat className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" />
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
              6-Loan Rollover Strategy
            </h2>
          </div>

          <div className="space-y-2">
            {STRATEGIES.map((s) => {
              const Icon = s.icon;
              const active = strategy === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStrategy(s.id)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'border-[#6D28D9] bg-[#F5F3FF] dark:bg-[#6D28D9]/20'
                      : 'border-[#E7E5F2] dark:border-[#25213B] hover:border-[#6D28D9]/50'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[#6D28D9] dark:text-[#A78BFA]' : 'text-[#64748B]'
                      }`}
                    />
                    <span className="text-xs font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                      {s.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-1 pl-6">
                    {s.desc}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Auto-Rollover Toggle */}
          <label className="flex items-start justify-between gap-3 pt-1 cursor-pointer">
            <div>
              <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8F7FC]">
                Auto-Rollover Freed EMIs
              </p>
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                When Car Loan closes, roll its ₹12,000/mo (and every closed loan’s EMI) into the next loan.
              </p>
            </div>
            <input
              type="checkbox"
              checked={rolloverFreedEmis}
              onChange={(e) => setRolloverFreedEmis(e.target.checked)}
              className="accent-[#6D28D9] w-4 h-4 mt-0.5 shrink-0"
            />
          </label>

          {/* Start Month */}
          <div>
            <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1.5">
              Plan Start Month
            </label>
            <input
              type="month"
              value={startMonth}
              onChange={(e) => setStartMonth(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>

          {/* Extra Monthly Budget */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-[#64748B] dark:text-[#94A3B8]">
                Extra Monthly Top-Up Budget
              </span>
              <span className="font-mono font-bold text-[#6D28D9] dark:text-[#A78BFA] tabular-nums">
                {formatINR(extraMonthlyBudget, true)}/mo
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={30000}
              step={1000}
              value={extraMonthlyBudget}
              onChange={(e) => setExtraMonthlyBudget(Number(e.target.value))}
              className="w-full accent-[#6D28D9]"
            />
          </div>

          {/* One-Time Prepayment Pool */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-[#64748B] dark:text-[#94A3B8]">
                One-Time Bonus / Prepayment Pool
              </span>
              <span className="font-mono font-bold text-[#6D28D9] dark:text-[#A78BFA] tabular-nums">
                {formatINR(oneTimePoolPrepayment)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1000000}
              step={25000}
              value={oneTimePoolPrepayment}
              onChange={(e) => setOneTimePoolPrepayment(Number(e.target.value))}
              className="w-full accent-[#6D28D9]"
            />
            <div className="flex items-center gap-2 mt-2">
              {[0, 100000, 200000, 500000].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setOneTimePoolPrepayment(p)}
                  className="px-2.5 py-1 text-[11px] font-mono rounded border border-[#E7E5F2] dark:border-[#25213B] text-[#475569] dark:text-[#CBD5E1] hover:border-[#6D28D9] cursor-pointer"
                >
                  {p === 0 ? '₹0' : formatINRCompact(p)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Side: Dual Curve Chart + Closure Milestones */}
        <div className="lg:col-span-7 space-y-5">
          {/* Dual Curve Chart */}
          <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E7E5F2] dark:border-[#25213B]">
              <div className="flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" />
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                  Combined 6-Loan Payoff Curve: Current vs. Rollover
                </h2>
              </div>
              <div className="flex items-center gap-4 text-[11px] font-medium">
                <span className="inline-flex items-center gap-1.5 text-[#64748B]">
                  <span className="w-3 h-0.5 bg-[#94A3B8] inline-block" />
                  Current ({result.baseDebtFreeLabel})
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#6D28D9] dark:text-[#A78BFA]">
                  <span className="w-3 h-0.5 bg-[#6D28D9] dark:bg-[#7C3AED] inline-block" />
                  Rollover ({result.newDebtFreeLabel})
                </span>
              </div>
            </div>

            <div className="mt-4 w-full overflow-hidden">
              <svg
                viewBox={`0 0 ${chartW} ${chartH + 22}`}
                className="w-full h-auto"
                role="img"
                aria-label="Current vs Rollover combined loan payoff trajectory"
              >
                {[0, 0.5, 1].map((frac) => {
                  const y = padY + frac * innerH;
                  const val = maxVal * (1 - frac);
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

                {basePoints && (
                  <polyline
                    fill="none"
                    stroke="#94A3B8"
                    strokeWidth="2"
                    strokeDasharray="5 4"
                    points={basePoints}
                  />
                )}
                {optPoints && (
                  <polyline
                    fill="none"
                    stroke="#6D28D9"
                    strokeWidth="2.8"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={optPoints}
                  />
                )}

                {curve.map((pt, idx) => {
                  const showLabel =
                    idx === 0 ||
                    idx === curve.length - 1 ||
                    idx % Math.max(1, Math.floor(curve.length / 6)) === 0;
                  if (!showLabel) return null;
                  return (
                    <text
                      key={pt.year}
                      x={toX(idx)}
                      y={chartH + 14}
                      textAnchor="middle"
                      className="fill-[#64748B] dark:fill-[#94A3B8] text-[10px] font-mono"
                    >
                      {pt.year}
                    </text>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Per-Loan Acceleration Table */}
          <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E7E5F2] dark:border-[#25213B] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" />
                <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                  Loan-by-Loan Payoff Acceleration
                </h3>
              </div>
              <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                Sorted by payoff impact
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F8F7FC] dark:bg-[#0F172A] border-b border-[#E7E5F2] dark:border-[#25213B] text-[#64748B] dark:text-[#94A3B8]">
                    <th className="py-2.5 px-4 text-left font-semibold">Loan Account</th>
                    <th className="py-2.5 px-3 text-right font-semibold">ROI</th>
                    <th className="py-2.5 px-3 text-right font-semibold">Current Payoff</th>
                    <th className="py-2.5 px-3 text-right font-semibold text-[#6D28D9] dark:text-[#A78BFA]">
                      New Payoff
                    </th>
                    <th className="py-2.5 px-4 text-right font-semibold">Interest Saved</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E5F2] dark:divide-[#25213B] font-mono tabular-nums">
                  {result.loanOutcomes.map((o) => (
                    <tr key={o.loanId}>
                      <td className="py-3 px-4 font-sans">
                        <p className="font-semibold text-[#0F172A] dark:text-[#F8F7FC]">{o.name}</p>
                        <p className="text-[11px] text-[#64748B]">Acc {o.accountNumber}</p>
                      </td>
                      <td className="py-3 px-3 text-right text-[#475569] dark:text-[#CBD5E1]">
                        {o.currentRoi.toFixed(2)}%
                      </td>
                      <td className="py-3 px-3 text-right text-[#64748B] dark:text-[#94A3B8]">
                        {o.basePayoffLabel}
                      </td>
                      <td className="py-3 px-3 text-right font-semibold text-[#6D28D9] dark:text-[#A78BFA]">
                        {o.newPayoffLabel}
                        {o.monthsSaved > 0 && (
                          <span className="block text-[10px] font-normal text-[#059669] dark:text-[#34D399]">
                            −{formatDuration(o.monthsSaved)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-[#059669] dark:text-[#34D399]">
                        {formatINR(o.interestSaved, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Chronological EMI Rollover Cascade */}
          {result.milestones.length > 0 && (
            <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5">
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC] pb-3 border-b border-[#E7E5F2] dark:border-[#25213B]">
                EMI Rollover Cascade Timeline
              </h3>
              <div className="divide-y divide-[#E7E5F2] dark:divide-[#25213B] mt-1">
                {result.milestones.map((m, idx) => (
                  <div
                    key={`${m.monthKey}-${m.closedLoanName}-${idx}`}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono font-bold text-[#6D28D9] dark:text-[#A78BFA] shrink-0">
                        {m.monthLabel}
                      </span>
                      <span className="font-semibold text-[#0F172A] dark:text-[#F8F7FC] truncate">
                        {m.closedLoanName} closes
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[#64748B] dark:text-[#94A3B8]">
                      {m.redirectedToName && rolloverFreedEmis ? (
                        <>
                          <span className="font-mono font-semibold text-[#059669] dark:text-[#34D399]">
                            +{formatINR(m.freedEmi)}/mo
                          </span>
                          <ArrowRight className="w-3 h-3 shrink-0" />
                          <span className="font-medium text-[#0F172A] dark:text-[#F8F7FC]">
                            {m.redirectedToName}
                          </span>
                        </>
                      ) : (
                        <span className="font-semibold text-[#059669] dark:text-[#34D399]">
                          100% Debt-Free
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
