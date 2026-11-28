import React, { useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { ExpenseCategory, LoanAccount, LoanCategory, LoanExpense, ScheduleRow } from '../types/loan';
import { addMonths, calculateBaselinePMT, formatINR } from '../utils/loanEngine';

function ModalBackdrop({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-white dark:bg-[#131122] border-t sm:border border-[#E7E5F2] dark:border-[#25213B] rounded-t-2xl sm:rounded-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#E7E5F2] dark:border-[#25213B] flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F8F7FC]">{title}</h2>
            {subtitle && (
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] dark:hover:text-[#F8F7FC] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

/* 1. Bulk ROI Update Modal */
export function BulkRoiModal({
  loans,
  referenceMonth,
  onApply,
  onClose,
}: {
  loans: LoanAccount[];
  referenceMonth: string;
  onApply: (selectedIds: string[], effectiveMonth: string, deltaPercent: number) => void;
  onClose: () => void;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>(loans.map((l) => l.id));
  const [effectiveMonth, setEffectiveMonth] = useState<string>(addMonths(referenceMonth, 1));
  const [delta, setDelta] = useState<string>('-0.25');

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numDelta = Number(delta);
    if (!Number.isFinite(numDelta) || numDelta === 0 || selectedIds.length === 0) return;
    onApply(selectedIds, effectiveMonth, numDelta);
    onClose();
  };

  return (
    <ModalBackdrop
      title="Bulk Floating ROI Update"
      subtitle="Apply an RBI repo-rate delta across selected loan accounts from any effective month."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
              Effective Month
            </label>
            <input
              type="month"
              value={effectiveMonth}
              onChange={(e) => setEffectiveMonth(e.target.value)}
              required
              className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
              Rate Delta (%)
            </label>
            <input
              type="number"
              step="0.05"
              value={delta}
              onChange={(e) => setDelta(e.target.value)}
              required
              className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          {['-0.50', '-0.25', '+0.25', '+0.50'].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setDelta(preset)}
              className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-[#334155] dark:text-[#CBD5E1] hover:border-[#6D28D9] cursor-pointer"
            >
              {preset}%
            </button>
          ))}
        </div>

        <div>
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-2">
            Apply to Accounts ({selectedIds.length}/{loans.length})
          </p>
          <div className="divide-y divide-[#E7E5F2] dark:divide-[#25213B] border border-[#E7E5F2] dark:border-[#25213B] rounded-lg">
            {loans.map((loan) => (
              <label
                key={loan.id}
                className="flex items-center justify-between px-3 py-2.5 text-xs cursor-pointer hover:bg-[#F8F7FC] dark:hover:bg-[#25213B]/40"
              >
                <span className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(loan.id)}
                    onChange={() => toggleId(loan.id)}
                    className="accent-[#6D28D9] w-4 h-4"
                  />
                  <span className="font-medium text-[#0F172A] dark:text-[#F8F7FC]">
                    {loan.name}
                  </span>
                </span>
                <span className="font-mono text-[#64748B]">Acc {loan.accountNumber}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-xs font-semibold text-[#64748B] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={selectedIds.length === 0}
            className="px-4 py-2.5 rounded-lg bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] disabled:opacity-40 cursor-pointer"
          >
            Apply {Number(delta) > 0 ? `+${delta}%` : `${delta}%`} Delta
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

/* 2. Schedule Row Override Modal (ROI, EMI Ongoing/Single-Month, Prepayment, Bank Statement Balance Pin) */
export function RowOverrideModal({
  loan,
  row,
  onSave,
  onClose,
}: {
  loan: LoanAccount;
  row: ScheduleRow;
  onSave: (overrides: {
    roi?: number | null;
    emi?: number | null;
    emiScope?: 'ongoing' | 'single';
    prepayment?: number | null;
    reconciledBalance?: number | null;
  }) => void;
  onClose: () => void;
}) {
  const existingPin = loan.balanceOverrides?.[row.monthKey];
  const [roi, setRoi] = useState(String(row.displayRoi));
  const [emi, setEmi] = useState(String(Math.round(row.emi)));
  const [emiScope, setEmiScope] = useState<'ongoing' | 'single'>(
    row.isSingleMonthEmi ? 'single' : 'ongoing'
  );
  const [prepayment, setPrepayment] = useState(String(Math.round(row.prepayment)));
  const [reconciledBalance, setReconciledBalance] = useState(
    existingPin !== undefined ? String(existingPin) : ''
  );

  const formulaClosing = Math.round(row.closingBalance - (row.reconciliationDelta || 0));
  const previewPinNum = reconciledBalance.trim() !== '' ? Number(reconciledBalance) : null;
  const previewDelta =
    previewPinNum !== null && Number.isFinite(previewPinNum)
      ? Math.round(previewPinNum - formulaClosing)
      : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numRoi = Number(roi);
    const numEmi = Number(emi);
    const numPrepay = Number(prepayment);

    const overrides: {
      roi?: number | null;
      emi?: number | null;
      emiScope?: 'ongoing' | 'single';
      prepayment?: number | null;
      reconciledBalance?: number | null;
    } = {};

    if (Number.isFinite(numRoi) && Math.abs(numRoi - row.displayRoi) > 1e-4) {
      overrides.roi = numRoi;
    }

    const emiChanged =
      Number.isFinite(numEmi) &&
      (Math.abs(numEmi - Math.round(row.emi)) >= 1 ||
        (row.isSingleMonthEmi && emiScope === 'ongoing') ||
        (!row.isSingleMonthEmi && emiScope === 'single'));
    if (emiChanged) {
      overrides.emi = numEmi;
      overrides.emiScope = emiScope;
    }

    if (Number.isFinite(numPrepay) && numPrepay !== Math.round(row.prepayment)) {
      overrides.prepayment = numPrepay > 0 ? numPrepay : null;
    }

    if (reconciledBalance.trim() === '') {
      if (existingPin !== undefined) {
        overrides.reconciledBalance = null;
      }
    } else {
      const pinVal = Number(reconciledBalance);
      if (Number.isFinite(pinVal) && pinVal >= 0 && pinVal !== existingPin) {
        overrides.reconciledBalance = Math.round(pinVal);
      }
    }

    onSave(overrides);
    onClose();
  };

  return (
    <ModalBackdrop
      title={`Edit ${row.monthLabel} · ${loan.shortName}`}
      subtitle={`Opening ${formatINR(row.openingBalance)} · Formula Closing ${formatINR(formulaClosing)}`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
              Floating ROI (%)
            </label>
            <input
              type="number"
              step="0.05"
              min="0.5"
              max="30"
              value={roi}
              onChange={(e) => setRoi(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
            <p className="text-[11px] text-[#64748B] mt-1">Applies from {row.monthLabel} onward</p>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
              Monthly EMI (₹)
            </label>
            <input
              type="number"
              step="1"
              min="0"
              value={emi}
              onChange={(e) => setEmi(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>
        </div>

        {/* One-Month-Only vs Ongoing EMI Scope Toggle */}
        <div>
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1.5">
            EMI Change Scope
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="emi-scope-ongoing"
              onClick={() => setEmiScope('ongoing')}
              className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                emiScope === 'ongoing'
                  ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                  : 'border-[#E7E5F2] dark:border-[#25213B] text-[#475569] dark:text-[#CBD5E1]'
              }`}
            >
              From {row.monthLabel} onward
            </button>
            <button
              type="button"
              data-testid="emi-scope-single"
              onClick={() => setEmiScope('single')}
              className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                emiScope === 'single'
                  ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                  : 'border-[#E7E5F2] dark:border-[#25213B] text-[#475569] dark:text-[#CBD5E1]'
              }`}
            >
              This month only ({row.monthLabel})
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
            Lump-Sum Prepayment in {row.monthLabel} (₹)
          </label>
          <input
            type="number"
            step="100"
            min="0"
            value={prepayment}
            onChange={(e) => setPrepayment(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
          />
        </div>

        {/* Bank Statement Balance Reconciliation Pin */}
        <div className="pt-3 border-t border-[#E7E5F2] dark:border-[#25213B]">
          <div className="flex items-center justify-between gap-2 mb-1">
            <label className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
              Pin Actual Bank Statement Closing Balance (₹)
            </label>
            {reconciledBalance.trim() !== '' && (
              <button
                type="button"
                onClick={() => setReconciledBalance('')}
                className="text-[11px] font-semibold text-[#E11D48] hover:underline cursor-pointer"
              >
                Clear Pin
              </button>
            )}
          </div>
          <input
            type="number"
            step="1"
            min="0"
            data-testid="reconcile-balance-input"
            placeholder={`Optional · Formula closing is ${formatINR(formulaClosing)}`}
            value={reconciledBalance}
            onChange={(e) => setReconciledBalance(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
          />
          <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-1">
            {previewDelta !== null
              ? `Pins ${row.monthLabel} closing to ${formatINR(previewPinNum!)} (${formatINR(previewDelta, true)} vs formula). All future months recalculate from this exact statement balance.`
              : 'Leave empty to use formula closing balance. Enter your actual bank statement balance once a quarter to remove daily-interest rounding drift.'}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-xs font-semibold text-[#64748B] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2.5 rounded-lg bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] cursor-pointer"
          >
            Save Month Override
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

/* 3. Add / Edit Loan Modal */
export function LoanFormModal({
  initialLoan,
  onSave,
  onDelete,
  onClose,
}: {
  initialLoan?: LoanAccount | null;
  onSave: (loan: LoanAccount) => void;
  onDelete?: (loanId: string) => void;
  onClose: () => void;
}) {
  const isEdit = Boolean(initialLoan);
  const [name, setName] = useState(initialLoan?.name || '');
  const [accountNumber, setAccountNumber] = useState(initialLoan?.accountNumber || '');
  const [lender, setLender] = useState(initialLoan?.lender || '');
  const [category, setCategory] = useState<LoanCategory>(initialLoan?.category || 'Home Top-Up');
  const [debitDay, setDebitDay] = useState(String(initialLoan?.debitDay || 10));
  const [principal, setPrincipal] = useState(String(initialLoan?.principal || 500000));
  const [initialRoi, setInitialRoi] = useState(String(initialLoan?.initialRoi || 8.25));
  const [tenureYears, setTenureYears] = useState(
    String(initialLoan ? Math.round(initialLoan.originalTenureMonths / 12) : 10)
  );
  const [startMonth, setStartMonth] = useState(initialLoan?.startMonth || '2026-12');
  const [preEmiAmount, setPreEmiAmount] = useState(String(initialLoan?.preEmiAmount || 0));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const p = Math.max(1000, Number(principal) || 0);
    const r = Math.max(0.5, Number(initialRoi) || 8);
    const months = Math.max(6, Math.round((Number(tenureYears) || 10) * 12));
    const day = Math.min(28, Math.max(1, Number(debitDay) || 10));
    const preEmi = Math.max(0, Math.round(Number(preEmiAmount) || 0));
    const defaultEmi = Math.round(calculateBaselinePMT(p, r, months));

    const loan: LoanAccount = initialLoan
      ? {
          ...initialLoan,
          name: name.trim() || initialLoan.name,
          shortName: (name.trim() || initialLoan.name).slice(0, 14),
          accountNumber: accountNumber.trim() || initialLoan.accountNumber,
          lender: lender.trim() || 'Bank',
          category,
          debitDay: day,
          principal: p,
          initialRoi: r,
          originalTenureMonths: months,
          startMonth,
          preEmiAmount: preEmi,
        }
      : {
          id: `loan-${Date.now().toString(36)}`,
          accountNumber: accountNumber.trim() || `ACC${Date.now().toString().slice(-6)}`,
          name: name.trim() || 'New Loan',
          shortName: (name.trim() || 'New Loan').slice(0, 14),
          category,
          lender: lender.trim() || 'Bank',
          debitDay: day,
          principal: p,
          initialRoi: r,
          originalTenureMonths: months,
          preEmiMonth: addMonths(startMonth, -1),
          preEmiAmount: preEmi,
          startMonth,
          roiChanges: { [startMonth]: r },
          emiChanges: { [startMonth]: defaultEmi },
          prepayments: {},
          accentColor: '#6D28D9',
        };

    onSave(loan);
    onClose();
  };

  return (
    <ModalBackdrop
      title={isEdit ? `Edit ${initialLoan?.name}` : 'Add New Loan Account'}
      subtitle="Stored locally on this device in Indian Rupees (INR)."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#64748B] mb-1">Loan Name</label>
            <input
              type="text"
              required
              placeholder="e.g., Top-Up ₹5L"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#64748B] mb-1">Account Number</label>
            <input
              type="text"
              required
              placeholder="e.g., 712345678"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#64748B] mb-1">Lender</label>
            <input
              type="text"
              value={lender}
              onChange={(e) => setLender(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#64748B] mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as LoanCategory)}
              className="w-full px-2.5 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm text-[#0F172A] dark:text-[#F8F7FC]"
            >
              <option value="Home Loan">Home Loan</option>
              <option value="Home Top-Up">Home Top-Up</option>
              <option value="Car Loan">Car Loan</option>
              <option value="Personal Loan">Personal Loan</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#64748B] mb-1">Debit Day</label>
            <input
              type="number"
              min="1"
              max="28"
              value={debitDay}
              onChange={(e) => setDebitDay(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#64748B] mb-1">Principal (₹)</label>
            <input
              type="number"
              min="1000"
              value={principal}
              onChange={(e) => setPrincipal(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#64748B] mb-1">Initial ROI (%)</label>
            <input
              type="number"
              step="0.05"
              value={initialRoi}
              onChange={(e) => setInitialRoi(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#64748B] mb-1">Tenure (Yrs)</label>
            <input
              type="number"
              min="1"
              max="35"
              value={tenureYears}
              onChange={(e) => setTenureYears(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#64748B] mb-1">First EMI Month</label>
            <input
              type="month"
              value={startMonth}
              onChange={(e) => setStartMonth(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#64748B] mb-1">Pre-EMI Paid (₹)</label>
            <input
              type="number"
              min="0"
              value={preEmiAmount}
              onChange={(e) => setPreEmiAmount(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-3">
          {isEdit && initialLoan && onDelete ? (
            <button
              type="button"
              onClick={() => {
                onDelete(initialLoan.id);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E11D48] hover:underline cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Loan</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-xs font-semibold text-[#64748B] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2.5 rounded-lg bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] cursor-pointer"
            >
              {isEdit ? 'Save Changes' : 'Add Loan'}
            </button>
          </div>
        </div>
      </form>
    </ModalBackdrop>
  );
}

/* 4. Add / Edit Charge or Credit Reversal Modal */
export function AddChargeModal({
  loans,
  referenceMonth,
  initialExpense,
  onSave,
  onDelete,
  onClose,
}: {
  loans: LoanAccount[];
  referenceMonth: string;
  initialExpense?: LoanExpense | null;
  onSave: (expense: LoanExpense) => void;
  onDelete?: (expenseId: string) => void;
  onClose: () => void;
}) {
  const isEdit = Boolean(initialExpense);
  const normalizeMonth = (raw?: string) => {
    if (!raw) return referenceMonth;
    const match = raw.match(/^(\d{4}-\d{2})/);
    return match ? match[1] : referenceMonth;
  };

  const [loanId, setLoanId] = useState(initialExpense?.loanId || loans[0]?.id || '');
  const [title, setTitle] = useState(initialExpense?.title || '');
  const [category, setCategory] = useState<ExpenseCategory>(
    initialExpense?.category || 'Conversion Fee'
  );
  const [entryType, setEntryType] = useState<'charge' | 'credit'>(
    initialExpense && initialExpense.amount < 0 ? 'credit' : 'charge'
  );
  const [amount, setAmount] = useState(
    initialExpense ? String(Math.abs(initialExpense.amount)) : ''
  );
  const [date, setDate] = useState(normalizeMonth(initialExpense?.date));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const absAmt = Math.abs(Number(amount) || 0);
    if (!title.trim() || absAmt <= 0 || !loanId) return;
    onSave({
      ...(initialExpense || {}),
      id: initialExpense?.id || `exp-${Date.now().toString(36)}`,
      loanId,
      title: title.trim(),
      category,
      amount: entryType === 'credit' ? -Math.round(absAmt) : Math.round(absAmt),
      date,
    });
    onClose();
  };

  return (
    <ModalBackdrop
      title={isEdit ? 'Edit Loan Charge / Credit' : 'Log Loan Charge or Credit Reversal'}
      subtitle="Supports positive fees (processing, stamp duty, conversion) and negative credits (EMI reversal)."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[#64748B] mb-1">Loan Account</label>
          <select
            value={loanId}
            onChange={(e) => setLoanId(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm text-[#0F172A] dark:text-[#F8F7FC]"
          >
            {loans.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.accountNumber})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setEntryType('charge')}
            className={`py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
              entryType === 'charge'
                ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                : 'border-[#E7E5F2] dark:border-[#25213B] text-[#64748B]'
            }`}
          >
            Fee / Charge (+)
          </button>
          <button
            type="button"
            onClick={() => {
              setEntryType('credit');
              if (!isEdit) setCategory('EMI Reverse');
            }}
            className={`py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
              entryType === 'credit'
                ? 'bg-[#059669] border-[#059669] text-white'
                : 'border-[#E7E5F2] dark:border-[#25213B] text-[#64748B]'
            }`}
          >
            Credit / Reversal (−)
          </button>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#64748B] mb-1">Description</label>
          <input
            type="text"
            required
            data-testid="charge-title-input"
            placeholder="e.g., Bank ROI Conversion Fee"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm text-[#0F172A] dark:text-[#F8F7FC]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#64748B] mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="w-full px-2.5 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-xs text-[#0F172A] dark:text-[#F8F7FC]"
            >
              <option value="Loan Fee">Loan Fee</option>
              <option value="Conversion Fee">Conversion Fee</option>
              <option value="Stamp Duty">Stamp Duty</option>
              <option value="Late Penalty">Late Penalty</option>
              <option value="EMI Reverse">EMI Reverse</option>
              <option value="Other Charge">Other Charge</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#64748B] mb-1">Amount (₹)</label>
            <input
              type="number"
              required
              min="1"
              data-testid="charge-amount-input"
              placeholder="2950"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#64748B] mb-1">Month</label>
            <input
              type="month"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-2.5 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-xs font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2">
          {isEdit && initialExpense && onDelete ? (
            <button
              type="button"
              onClick={() => {
                onDelete(initialExpense.id);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E11D48] hover:underline cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Entry</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-xs font-semibold text-[#64748B] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="charge-save-btn"
              className="px-4 py-2.5 rounded-lg bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] cursor-pointer"
            >
              {isEdit ? 'Save Changes' : 'Save Entry'}
            </button>
          </div>
        </div>
      </form>
    </ModalBackdrop>
  );
}
