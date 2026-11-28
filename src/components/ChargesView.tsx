import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { LoanAccount, LoanExpense, PortfolioSummary } from '../types/loan';
import { formatINR, formatINRCompact, formatMonthLabel } from '../utils/loanEngine';

interface ChargesViewProps {
  portfolio: PortfolioSummary;
  loans: LoanAccount[];
  expenses: LoanExpense[];
  onOpenAddCharge: () => void;
  onEditExpense: (expense: LoanExpense) => void;
  onDeleteExpense: (expenseId: string) => void;
}

export function ChargesView({
  portfolio,
  loans,
  expenses,
  onOpenAddCharge,
  onEditExpense,
  onDeleteExpense,
}: ChargesViewProps) {
  const [selectedLoanFilter, setSelectedLoanFilter] = useState<string>('all');

  const loanMap = useMemo(() => {
    const map = new Map<string, LoanAccount>();
    for (const l of loans) map.set(l.id, l);
    return map;
  }, [loans]);

  const filteredExpenses = useMemo(() => {
    if (selectedLoanFilter === 'all') return expenses;
    return expenses.filter((e) => e.loanId === selectedLoanFilter);
  }, [expenses, selectedLoanFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            Processing Fees · Conversion Charges · Stamp Duty · Penalties &amp; Reversals
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] mt-0.5">
            Loan Charges &amp; True Cost
          </h1>
        </div>

        <button
          type="button"
          onClick={onOpenAddCharge}
          disabled={loans.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Charge / Credit</span>
        </button>
      </div>

      {/* 3-Metric Charges Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div
          data-testid="charges-net-total"
          className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5"
        >
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            Net Loan Charges Paid
          </p>
          <p className="font-mono text-2xl font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-1.5">
            {formatINR(portfolio.totalNetCharges)}
          </p>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-2 tabular-nums">
            {expenses.length} ledger entries across {loans.length} accounts
          </p>
        </div>

        <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5">
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            Gross Fees vs. Reversals
          </p>
          <p className="font-mono text-2xl font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-1.5">
            {formatINR(portfolio.totalGrossCharges)}
          </p>
          <p className="text-xs text-[#059669] dark:text-[#34D399] font-mono mt-2 tabular-nums">
            Credits / Reversals: {formatINR(portfolio.totalCreditsReversals)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5">
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            True Cost of Borrowing
          </p>
          <p className="font-mono text-2xl font-bold text-[#6D28D9] dark:text-[#A78BFA] tabular-nums mt-1.5">
            {formatINRCompact(portfolio.totalTrueCostOfBorrowing)}
          </p>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-2 tabular-nums">
            Principal + Projected Interest + Net Charges
          </p>
        </div>
      </section>

      {/* Per-Loan True Cost & Charges Breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5">
          <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC] pb-3 border-b border-[#E7E5F2] dark:border-[#25213B]">
            True Cost Breakdown by Loan
          </h2>
          {portfolio.loanSummaries.length > 0 ? (
            <div className="divide-y divide-[#E7E5F2] dark:divide-[#25213B] mt-1">
              {portfolio.loanSummaries.map((s) => (
                <div key={s.loan.id} className="py-3 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0F172A] dark:text-[#F8F7FC] truncate">
                      {s.loan.name}
                    </p>
                    <p className="text-[#64748B] dark:text-[#94A3B8] tabular-nums mt-0.5">
                      Acc {s.loan.accountNumber} · Int {formatINRCompact(s.updatedTotalInterest)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums">
                      {formatINR(s.netCharges)}
                    </p>
                    <p className="font-mono text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                      Total {formatINRCompact(s.trueCostOfBorrowing)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="py-6 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
              Add a loan account or restore a backup in Settings to view per-loan True Cost.
            </p>
          )}
        </div>

        {/* Itemized Charges & Credits Ledger */}
        <div className="lg:col-span-7 bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl overflow-hidden flex flex-col">
          <div className="p-4 border-b border-[#E7E5F2] dark:border-[#25213B] flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
              Charges &amp; Credits Ledger ({filteredExpenses.length})
            </h2>
            <select
              aria-label="Filter charges by loan"
              value={selectedLoanFilter}
              onChange={(e) => setSelectedLoanFilter(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-[#0F172A] dark:text-[#F8F7FC]"
            >
              <option value="all">All Loans ({loans.length})</option>
              {loans.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.shortName} ({l.accountNumber})
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-[#E7E5F2] dark:divide-[#25213B] max-h-[480px] overflow-y-auto thin-scrollbar">
            {filteredExpenses.map((exp) => {
              const loan = loanMap.get(exp.loanId);
              const isCredit = exp.amount < 0;
              return (
                <div
                  key={exp.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F8F7FC] dark:hover:bg-[#25213B]/40 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#0F172A] dark:text-[#F8F7FC] truncate">
                      {exp.title}
                    </p>
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5 truncate">
                      {loan ? `${loan.shortName} · Acc ${loan.accountNumber}` : 'Portfolio'} · {exp.category} · {formatMonthLabel(exp.date)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                    <span
                      className={`font-mono text-sm font-bold tabular-nums mr-1 ${
                        isCredit
                          ? 'text-[#059669] dark:text-[#34D399]'
                          : 'text-[#0F172A] dark:text-[#F8F7FC]'
                      }`}
                    >
                      {formatINR(exp.amount)}
                    </span>
                    <button
                      type="button"
                      data-testid={`edit-charge-${exp.id}`}
                      onClick={() => onEditExpense(exp)}
                      aria-label={`Edit ${exp.title}`}
                      className="p-2 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[#64748B] hover:text-[#6D28D9] dark:hover:text-[#A78BFA] hover:bg-[#F5F3FF] dark:hover:bg-[#6D28D9]/15 transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteExpense(exp.id)}
                      aria-label={`Delete ${exp.title}`}
                      className="p-2 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[#94A3B8] hover:text-[#E11D48] hover:bg-[#FEF2F2] dark:hover:bg-[#7F1D1D]/20 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
            {filteredExpenses.length === 0 && (
              <p className="p-6 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
                No charges logged for this filter.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
