import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Info,
  ShieldCheck,
} from 'lucide-react';
import { LoanAccount, TaxRegime } from '../types/loan';
import { formatINR, formatINRCompact } from '../utils/loanEngine';
import {
  buildFyTaxSummary,
  exportFyTaxToCsv,
  getAvailableFinancialYears,
  getFyStartYearForMonth,
} from '../utils/planningCalculators';

interface FyTaxCertificatePanelProps {
  loans: LoanAccount[];
  referenceMonth: string;
}

export function FyTaxCertificatePanel({
  loans,
  referenceMonth,
}: FyTaxCertificatePanelProps) {
  const availableYears = useMemo(
    () => getAvailableFinancialYears(loans, referenceMonth),
    [loans, referenceMonth]
  );

  const [fyStartYear, setFyStartYear] = useState<number>(() =>
    getFyStartYearForMonth(referenceMonth)
  );
  const [taxRegime, setTaxRegime] = useState<TaxRegime>('old');
  const [taxSlab, setTaxSlab] = useState<number>(30);
  const [eligibleLoanIds, setEligibleLoanIds] = useState<string[]>(() =>
    loans.filter((l) => l.category !== 'Car Loan').map((l) => l.id)
  );

  const summary = useMemo(
    () =>
      buildFyTaxSummary(
        loans,
        fyStartYear,
        eligibleLoanIds,
        taxRegime,
        taxSlab,
        referenceMonth
      ),
    [loans, fyStartYear, eligibleLoanIds, taxRegime, taxSlab, referenceMonth]
  );

  const toggleEligible = (loanId: string) => {
    setEligibleLoanIds((prev) =>
      prev.includes(loanId) ? prev.filter((id) => id !== loanId) : [...prev, loanId]
    );
  };

  const handleExportCsv = () => {
    const csv = exportFyTaxToCsv(summary);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `loanbook-fy-${fyStartYear}-${String((fyStartYear + 1) % 100).padStart(2, '0')}-tax-certificate.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const minFy = availableYears[0] ?? fyStartYear;
  const maxFy = availableYears[availableYears.length - 1] ?? fyStartYear;
  const sec24bPct = Math.min(100, (summary.sec24bClaimable / summary.sec24bCap) * 100);
  const sec80cPct = Math.min(100, (summary.sec80cClaimable / summary.sec80cCap) * 100);

  return (
    <div className="space-y-6">
      {/* Controls Bar */}
      <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          {/* Financial Year Stepper */}
          <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
            <button
              type="button"
              aria-label="Previous financial year"
              disabled={fyStartYear <= minFy}
              onClick={() => setFyStartYear((y) => Math.max(minFy, y - 1))}
              className="p-2 min-h-[38px] min-w-[38px] shrink-0 inline-flex items-center justify-center rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-[#334155] dark:text-[#CBD5E1] hover:border-[#6D28D9] disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <select
              aria-label="Select Financial Year"
              data-testid="fy-year-select"
              value={fyStartYear}
              onChange={(e) => setFyStartYear(Number(e.target.value))}
              className="flex-1 sm:flex-none min-w-0 max-w-full px-2.5 py-2 min-h-[38px] rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-xs sm:text-sm font-mono font-semibold text-[#0F172A] dark:text-[#F8F7FC]"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  FY {y}–{String((y + 1) % 100).padStart(2, '0')} · Apr {y}–Mar {y + 1}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label="Next financial year"
              disabled={fyStartYear >= maxFy}
              onClick={() => setFyStartYear((y) => Math.min(maxFy, y + 1))}
              className="p-2 min-h-[38px] min-w-[38px] shrink-0 inline-flex items-center justify-center rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-[#334155] dark:text-[#CBD5E1] hover:border-[#6D28D9] disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Old vs New Regime Toggle */}
          <div className="inline-flex rounded-lg bg-[#F1F5F9] dark:bg-[#25213B] p-1">
            <button
              type="button"
              data-testid="tax-regime-old"
              onClick={() => setTaxRegime('old')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                taxRegime === 'old'
                  ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F8F7FC] shadow-xs'
                  : 'text-[#64748B] dark:text-[#94A3B8]'
              }`}
            >
              Old Regime
            </button>
            <button
              type="button"
              data-testid="tax-regime-new"
              onClick={() => setTaxRegime('new')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                taxRegime === 'new'
                  ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F8F7FC] shadow-xs'
                  : 'text-[#64748B] dark:text-[#94A3B8]'
              }`}
            >
              New Regime
            </button>
          </div>

          {/* Tax Slab Selector */}
          <div className="inline-flex items-center gap-1.5">
            <span className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">
              Slab:
            </span>
            {[5, 20, 30].map((slab) => (
              <button
                key={slab}
                type="button"
                onClick={() => setTaxSlab(slab)}
                className={`px-2.5 py-1.5 text-xs font-mono font-semibold rounded-lg border transition-colors cursor-pointer ${
                  taxSlab === slab
                    ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                    : 'border-[#E7E5F2] dark:border-[#25213B] text-[#475569] dark:text-[#CBD5E1] hover:border-[#6D28D9]'
                }`}
              >
                {slab}%
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[38px] rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-white dark:bg-[#0B0A14] text-xs font-semibold text-[#0F172A] dark:text-[#F8F7FC] hover:border-[#6D28D9] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#6D28D9]" />
          <span>Export FY CSV</span>
        </button>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5">
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            Total Interest ({summary.fyLabel})
          </p>
          <p
            data-testid="fy-total-interest"
            className="mt-1.5 font-mono text-2xl font-bold text-[#E11D48] dark:text-[#FB7185] tabular-nums"
          >
            {formatINR(summary.totalInterestAllLoans)}
          </p>
          <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
            Eligible: {formatINR(summary.eligibleInterest)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5">
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            Total Principal Repaid ({summary.fyLabel})
          </p>
          <p
            data-testid="fy-total-principal"
            className="mt-1.5 font-mono text-2xl font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums"
          >
            {formatINR(summary.totalPrincipalAllLoans)}
          </p>
          <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
            Eligible: {formatINR(summary.eligiblePrincipal)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5">
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            Claimable Deductions (24b + 80C)
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#6D28D9] dark:text-[#A78BFA] tabular-nums">
            {formatINR(summary.sec24bClaimable + summary.sec80cClaimable)}
          </p>
          <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
            {taxRegime === 'old'
              ? `24(b) ${formatINRCompact(summary.sec24bClaimable)} · 80C ${formatINRCompact(summary.sec80cClaimable)}`
              : 'Not available under New Tax Regime'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5">
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            Est. Income Tax Saved
          </p>
          <p
            data-testid="fy-tax-saved"
            className="mt-1.5 font-mono text-2xl font-bold text-[#059669] dark:text-[#34D399] tabular-nums"
          >
            {summary.estimatedTaxSaved > 0 ? `+${formatINR(summary.estimatedTaxSaved)}` : '₹0'}
          </p>
          <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
            {taxRegime === 'old'
              ? `At ${taxSlab}% slab + 4% cess`
              : 'Switch to Old Regime to compare'}
          </p>
        </div>
      </div>

      {/* Section 24(b) & Section 80C Deduction Meters */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#6D28D9] shrink-0" />
              <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                Section 24(b) · Home Loan Interest
              </h3>
            </div>
            <span className="font-mono text-xs font-semibold text-[#6D28D9] dark:text-[#A78BFA] tabular-nums">
              {formatINR(summary.sec24bClaimable)} / ₹2,00,000
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[#E7E5F2] dark:bg-[#25213B] overflow-hidden">
            <div
              className="h-full bg-[#6D28D9] rounded-full transition-all duration-300"
              style={{ width: `${sec24bPct}%` }}
            />
          </div>
          <p className="mt-2.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
            {taxRegime === 'new'
              ? 'Self-occupied home loan interest deduction (Sec 24b) is ₹0 under the New Regime.'
              : summary.sec24bUnused === 0
                ? `Fully utilized! Eligible interest (${formatINR(summary.eligibleInterest)}) exceeds the ₹2.00 L self-occupied cap by ${formatINR(summary.eligibleInterest - summary.sec24bCap)}.`
                : `${formatINR(summary.sec24bUnused)} headroom remaining under the ₹2.00 L Section 24(b) cap.`}
          </p>
        </div>

        <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#059669] shrink-0" />
              <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                Section 80C · Principal Repayment
              </h3>
            </div>
            <span className="font-mono text-xs font-semibold text-[#059669] dark:text-[#34D399] tabular-nums">
              {formatINR(summary.sec80cClaimable)} / ₹1,50,000
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[#E7E5F2] dark:bg-[#25213B] overflow-hidden">
            <div
              className="h-full bg-[#059669] rounded-full transition-all duration-300"
              style={{ width: `${sec80cPct}%` }}
            />
          </div>
          <p className="mt-2.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
            {taxRegime === 'new'
              ? 'Section 80C principal repayment deduction is ₹0 under the New Regime.'
              : summary.sec80cUnused === 0
                ? `Fully utilized! Principal paid (${formatINR(summary.eligiblePrincipal)}) covers your full ₹1.50 L Section 80C limit.`
                : `${formatINR(summary.sec80cUnused)} remaining in Section 80C (can be filled via EPF, PPF, ELSS, or home loan prepayment).`}
          </p>
        </div>
      </div>

      {/* Per-Loan FY Certificate & Effective Post-Tax ROI Table */}
      <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E7E5F2] dark:border-[#25213B] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
              Account-Wise Interest Certificate · {summary.fyLabel} ({summary.periodLabel})
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
              Check accounts used for home purchase or home improvement to include in Sec 24(b) &amp; 80C. Car loans are excluded by default.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8F7FC] dark:bg-[#0B0A14] border-b border-[#E7E5F2] dark:border-[#25213B] text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider">
                <th className="py-3 px-4">Tax Eligible</th>
                <th className="py-3 px-4">Loan Account</th>
                <th className="py-3 px-4 text-right">Opening Bal</th>
                <th className="py-3 px-4 text-right">Principal Paid</th>
                <th className="py-3 px-4 text-right">Interest Paid</th>
                <th className="py-3 px-4 text-right">Closing Bal</th>
                <th className="py-3 px-4 text-right">Nominal ROI</th>
                <th className="py-3 px-4 text-right">Post-Tax ROI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7E5F2] dark:divide-[#25213B] text-xs">
              {summary.loans.map((item) => {
                const hasTaxCut = item.effectivePostTaxRoi < item.avgRoi - 0.01;
                return (
                  <tr
                    key={item.loanId}
                    className="hover:bg-[#F8F7FC] dark:hover:bg-[#25213B]/40 transition-colors"
                  >
                    <td className="py-3.5 px-4">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.eligibleForTax}
                          onChange={() => toggleEligible(item.loanId)}
                          aria-label={`Mark ${item.name} tax eligible`}
                          className="accent-[#6D28D9] w-4 h-4 rounded cursor-pointer"
                        />
                        <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                          {item.eligibleForTax ? 'Yes' : 'No'}
                        </span>
                      </label>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-[#0F172A] dark:text-[#F8F7FC] whitespace-nowrap">
                        {item.name}
                      </p>
                      <p className="text-[11px] font-mono text-[#64748B] dark:text-[#94A3B8]">
                        Acc {item.accountNumber} · {item.monthsInFy}m active
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#475569] dark:text-[#CBD5E1] whitespace-nowrap">
                      {formatINR(item.openingBalance)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#059669] dark:text-[#34D399] whitespace-nowrap">
                      {formatINR(item.totalPrincipalOutflow)}
                      {item.prepaymentsPaid > 0 && (
                        <span className="block text-[10px] font-normal text-[#64748B]">
                          incl. {formatINRCompact(item.prepaymentsPaid)} prepay
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#E11D48] dark:text-[#FB7185] whitespace-nowrap">
                      {formatINR(item.interestPaid)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#0F172A] dark:text-[#F8F7FC] whitespace-nowrap">
                      {formatINR(item.closingBalance)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#475569] dark:text-[#CBD5E1] whitespace-nowrap">
                      {item.avgRoi.toFixed(2)}%
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                      <span
                        className={
                          hasTaxCut
                            ? 'text-[#6D28D9] dark:text-[#A78BFA]'
                            : 'text-[#0F172A] dark:text-[#F8F7FC]'
                        }
                      >
                        {item.effectivePostTaxRoi.toFixed(2)}%
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-[#F8F7FC] dark:bg-[#0B0A14] border-t border-[#E7E5F2] dark:border-[#25213B] font-semibold text-xs">
                <td colSpan={3} className="py-3 px-4 text-[#0F172A] dark:text-[#F8F7FC]">
                  All 6 Accounts Total ({summary.fyLabel})
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-[#059669] dark:text-[#34D399]">
                  {formatINR(summary.totalPrincipalAllLoans)}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-[#E11D48] dark:text-[#FB7185]">
                  {formatINR(summary.totalInterestAllLoans)}
                </td>
                <td colSpan={3} className="py-3 px-4 text-right text-[11px] font-normal text-[#64748B] dark:text-[#94A3B8]">
                  Tax-Eligible Total: {formatINR(summary.eligiblePrincipal)} P · {formatINR(summary.eligibleInterest)} I
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="px-5 py-3 bg-[#F8F7FC] dark:bg-[#0B0A14] border-t border-[#E7E5F2] dark:border-[#25213B] flex items-start gap-2 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
          <Info className="w-3.5 h-3.5 text-[#6D28D9] shrink-0 mt-0.5" />
          <p>
            Under Indian Income Tax rules, Top-Up loan interest qualifies under Sec 24(b) only if funds were used for home repair, renovation, or construction (capped at ₹30,000 for repair within the overall ₹2,00,000 self-occupied limit). Verify final figures against your lender&apos;s Provisional/Final Interest Certificate before filing ITR.
          </p>
        </div>
      </div>
    </div>
  );
}
