import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Loader2,
  LogIn,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { ExpenseCategory, LoanAccount, LoanCategory, LoanExpense, ScheduleRow } from '../types/loan';
import {
  addMonths,
  calculateBaselinePMT,
  formatDuration,
  formatINR,
  formatMonthLabel,
} from '../utils/loanEngine';
import {
  buildQuickSnapshotLoan,
  estimateRemainingMonths,
  sanitizeExtractedLoanDraft,
} from '../utils/loanQuickBuilder';
import { buildApiUrl, getApiFetchCredentials } from '../utils/apiUrl';
import type { AuthState } from '../hooks/useAuth';

export type AddLoanMode = 'quick' | 'scan' | 'full';

async function prepareFileForExtraction(
  file: File
): Promise<{ mimeType: string; dataBase64: string }> {
  const mime = (file.type || '').toLowerCase();
  const isPdf = mime === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  const isImage =
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/webp' ||
    /\.(png|jpe?g|webp)$/i.test(file.name);

  if (!isPdf && !isImage) {
    throw new Error('Please upload a PNG, JPG, WebP screenshot or a PDF loan statement.');
  }

  if (isPdf) {
    if (file.size > 4.5 * 1024 * 1024) {
      throw new Error('PDF is over 4.5 MB. Please upload a smaller summary PDF or take a screenshot.');
    }
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(new Error('Failed to read PDF file.'));
      reader.readAsDataURL(file);
    });
    return { mimeType: 'application/pdf', dataBase64: base64 };
  }

  // Downscale large phone screenshots cleanly in-browser for fast, reliable upload
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  if (file.size <= 1.5 * 1024 * 1024 && (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp')) {
    const idx = dataUrl.indexOf(',');
    return {
      mimeType: mime || 'image/jpeg',
      dataBase64: idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl,
    };
  }

  const resized = await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1800;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not process image in browser.'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.86));
    };
    img.onerror = () => reject(new Error('Could not decode image screenshot.'));
    img.src = dataUrl;
  });

  const idx = resized.indexOf(',');
  return {
    mimeType: 'image/jpeg',
    dataBase64: idx >= 0 ? resized.slice(idx + 1) : resized,
  };
}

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
const BULK_ROI_PRESETS: Array<{ label: string; value: string; numeric: number }> = [
  { label: '-0.50%', value: '-0.50', numeric: -0.5 },
  { label: '-0.25%', value: '-0.25', numeric: -0.25 },
  { label: '+0.25%', value: '0.25', numeric: 0.25 },
  { label: '+0.50%', value: '0.50', numeric: 0.5 },
];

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

  const parsedDelta = Number(delta);
  const isValidDelta = delta.trim() !== '' && Number.isFinite(parsedDelta) && parsedDelta !== 0;

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidDelta || selectedIds.length === 0) return;
    onApply(selectedIds, effectiveMonth, parsedDelta);
    onClose();
  };

  const formattedDeltaLabel = isValidDelta
    ? `${parsedDelta > 0 ? '+' : ''}${Number(parsedDelta.toFixed(2))}%`
    : '0%';

  return (
    <ModalBackdrop
      title="Bulk Floating ROI Update"
      subtitle="Apply an RBI repo-rate delta across selected loan accounts from any effective month."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="bulk-roi-month"
              className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1"
            >
              Effective Month
            </label>
            <input
              id="bulk-roi-month"
              type="month"
              value={effectiveMonth}
              onChange={(e) => setEffectiveMonth(e.target.value)}
              required
              className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>
          <div>
            <label
              htmlFor="bulk-roi-delta"
              className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1"
            >
              Rate Delta (%)
            </label>
            <input
              id="bulk-roi-delta"
              data-testid="bulk-roi-delta-input"
              type="number"
              step="0.05"
              value={delta}
              onChange={(e) => setDelta(e.target.value.replace(/^\+/, ''))}
              required
              className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          {BULK_ROI_PRESETS.map((preset) => {
            const isActive = isValidDelta && Math.abs(parsedDelta - preset.numeric) < 1e-6;
            return (
              <button
                key={preset.label}
                type="button"
                aria-pressed={isActive}
                onClick={() => setDelta(preset.value)}
                className={`px-2.5 py-1.5 min-h-[36px] text-xs font-mono font-semibold rounded-lg border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                    : 'border-[#E7E5F2] dark:border-[#25213B] text-[#334155] dark:text-[#CBD5E1] hover:border-[#6D28D9]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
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
            data-testid="bulk-roi-submit-btn"
            disabled={selectedIds.length === 0 || !isValidDelta}
            className="px-4 py-2.5 rounded-lg bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] disabled:opacity-40 cursor-pointer"
          >
            Apply {formattedDeltaLabel} Delta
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

/* 3. Add / Edit Loan Modal (Quick Add Snapshot · Scan Bank PDF/Screenshot · Full History) */
export function LoanFormModal({
  initialLoan,
  initialMode = 'quick',
  referenceMonth = '2026-11',
  auth,
  onSave,
  onDelete,
  onClose,
}: {
  initialLoan?: LoanAccount | null;
  initialMode?: AddLoanMode;
  referenceMonth?: string;
  auth?: AuthState;
  onSave: (loan: LoanAccount) => void;
  onDelete?: (loanId: string) => void;
  onClose: () => void;
}) {
  const isEdit = Boolean(initialLoan);
  const [mode, setMode] = useState<AddLoanMode>(isEdit ? 'full' : initialMode);

  // Shared identity fields
  const [name, setName] = useState(initialLoan?.name || '');
  const [accountNumber, setAccountNumber] = useState(initialLoan?.accountNumber || '');
  const [lender, setLender] = useState(initialLoan?.lender || '');
  const [category, setCategory] = useState<LoanCategory>(initialLoan?.category || 'Home Loan');
  const [debitDay, setDebitDay] = useState(String(initialLoan?.debitDay || 10));

  // Quick Add (Today's Snapshot) fields
  const [remainingBalance, setRemainingBalance] = useState('');
  const [quickRoi, setQuickRoi] = useState('8.25');
  const [quickEmi, setQuickEmi] = useState('');
  const [originalSanctioned, setOriginalSanctioned] = useState(
    initialLoan?.originalSanctionedAmount ? String(initialLoan.originalSanctionedAmount) : ''
  );

  // Full History / Edit fields
  const [principal, setPrincipal] = useState(String(initialLoan?.principal || 500000));
  const [initialRoi, setInitialRoi] = useState(String(initialLoan?.initialRoi || 8.25));
  const [tenureYears, setTenureYears] = useState(
    String(initialLoan ? Math.max(1, Math.round(initialLoan.originalTenureMonths / 12)) : 10)
  );
  const [startMonth, setStartMonth] = useState(initialLoan?.startMonth || referenceMonth);
  const [preEmiAmount, setPreEmiAmount] = useState(String(initialLoan?.preEmiAmount || 0));

  // Scan PDF / Screenshot state
  const scanFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanBanner, setScanBanner] = useState<string | null>(null);

  const quickEstimate = useMemo(() => {
    const bal = Number(remainingBalance);
    const roi = Number(quickRoi);
    const emi = Number(quickEmi);
    if (!remainingBalance.trim() || !quickEmi.trim()) return null;
    return estimateRemainingMonths(bal, roi, emi, referenceMonth);
  }, [remainingBalance, quickRoi, quickEmi, referenceMonth]);

  const handleScanFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError(null);
    setScanBanner(null);

    if (!auth?.user) {
      setScanError('Please sign in with Google first to scan a PDF or screenshot.');
      e.target.value = '';
      return;
    }

    setIsScanning(true);
    try {
      const prepared = await prepareFileForExtraction(file);
      const runRequest = async (forceRefresh = false) => {
        const token = await auth.getIdToken(forceRefresh);
        if (!token) throw new Error('Could not verify your Google session. Please sign in again.');
        return fetch(buildApiUrl('/api/extract-loan'), {
          method: 'POST',
          credentials: getApiFetchCredentials(),
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            mimeType: prepared.mimeType,
            dataBase64: prepared.dataBase64,
            fileName: file.name,
          }),
        });
      };

      let res = await runRequest(false);
      if (res.status === 401) {
        res = await runRequest(true);
      }

      const raw = await res.text();
      let data: {
        extracted?: unknown;
        error?: string;
      } = {};
      try {
        data = JSON.parse(raw);
      } catch {
        throw new Error('Could not reach the document scanner service. Please try again.');
      }

      if (!res.ok || !data.extracted) {
        throw new Error(data.error || 'Could not extract loan details from that file.');
      }

      const draft = sanitizeExtractedLoanDraft(data.extracted);
      if (draft.name) setName(draft.name);
      if (draft.lender) setLender(draft.lender);
      if (draft.accountNumber) setAccountNumber(draft.accountNumber);
      setCategory(draft.category);
      if (draft.debitDay) setDebitDay(String(draft.debitDay));
      if (draft.currentRoi) {
        setQuickRoi(String(draft.currentRoi));
        setInitialRoi(String(draft.currentRoi));
      }
      if (draft.monthlyEmi) setQuickEmi(String(draft.monthlyEmi));

      const effectiveBalance = draft.remainingBalance || draft.sanctionedPrincipal;
      if (effectiveBalance) {
        setRemainingBalance(String(effectiveBalance));
        setPrincipal(String(draft.sanctionedPrincipal || effectiveBalance));
      }
      if (draft.sanctionedPrincipal) {
        setOriginalSanctioned(String(draft.sanctionedPrincipal));
      }
      if (draft.startMonth) setStartMonth(draft.startMonth);
      if (draft.tenureMonths) {
        setTenureYears(String(Math.max(1, Math.round(draft.tenureMonths / 12))));
      }

      setScanBanner(
        draft.notes ||
          'Auto-filled from your bank document. Please verify each number below before saving.'
      );
      setMode('quick');
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Failed to scan document. Please try again.'
      );
    } finally {
      setIsScanning(false);
      e.target.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!isEdit && mode === 'quick') {
      const bal = Number(remainingBalance);
      const roi = Number(quickRoi);
      const emi = Number(quickEmi);
      const est = estimateRemainingMonths(bal, roi, emi, referenceMonth);
      if (!est.ok) return;

      const sanctionedNum = originalSanctioned.trim() ? Number(originalSanctioned) : null;
      const loan = buildQuickSnapshotLoan({
        name,
        lender,
        accountNumber,
        category,
        debitDay: Number(debitDay) || 10,
        remainingBalance: bal,
        currentRoi: roi,
        monthlyEmi: emi,
        referenceMonth,
        originalSanctionedAmount:
          sanctionedNum && Number.isFinite(sanctionedNum) ? sanctionedNum : null,
      });
      onSave(loan);
      onClose();
      return;
    }

    const p = Math.max(1000, Number(principal) || 0);
    const r = Math.max(0.5, Number(initialRoi) || 8);
    const months = Math.max(6, Math.round((Number(tenureYears) || 10) * 12));
    const day = Math.min(28, Math.max(1, Number(debitDay) || 10));
    const preEmi = Math.max(0, Math.round(Number(preEmiAmount) || 0));
    const defaultEmi = Math.round(calculateBaselinePMT(p, r, months));
    const sanctionedVal = originalSanctioned.trim() ? Math.round(Number(originalSanctioned)) : 0;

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
          originalSanctionedAmount: sanctionedVal > p ? sanctionedVal : undefined,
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
      title={isEdit ? `Edit ${initialLoan?.name}` : 'Add Loan Account'}
      subtitle={
        isEdit
          ? 'Stored locally on this device in Indian Rupees (INR).'
          : 'Start from today’s balance in 30 seconds, scan a bank PDF/screenshot, or enter full history.'
      }
      onClose={onClose}
    >
      {/* 3-Tab Mode Selector when creating a new loan */}
      {!isEdit && (
        <div
          role="tablist"
          aria-label="Add loan method"
          className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F8F7FC] dark:bg-[#0B0A14] border border-[#E7E5F2] dark:border-[#25213B] mb-4"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'quick'}
            data-testid="add-loan-tab-quick"
            onClick={() => setMode('quick')}
            className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'quick'
                ? 'bg-white dark:bg-[#1C1833] text-[#6D28D9] dark:text-[#C4B5FD] shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8F7FC]'
            }`}
          >
            <Zap className="w-3.5 h-3.5 shrink-0" />
            <span>Quick Add</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === 'scan'}
            data-testid="add-loan-tab-scan"
            onClick={() => setMode('scan')}
            className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'scan'
                ? 'bg-white dark:bg-[#1C1833] text-[#6D28D9] dark:text-[#C4B5FD] shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8F7FC]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Scan PDF</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === 'full'}
            data-testid="add-loan-tab-full"
            onClick={() => setMode('full')}
            className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'full'
                ? 'bg-white dark:bg-[#1C1833] text-[#6D28D9] dark:text-[#C4B5FD] shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8F7FC]'
            }`}
          >
            <span>Full History</span>
          </button>
        </div>
      )}

      {/* SCAN BANK PDF / SCREENSHOT TAB */}
      {!isEdit && mode === 'scan' ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-dashed border-[#CBD5E1] dark:border-[#332E52] bg-[#F8F7FC] dark:bg-[#0B0A14] p-5 text-center space-y-3">
            <div className="w-11 h-11 rounded-xl bg-[#F5F3FF] dark:bg-[#6D28D9]/20 text-[#6D28D9] dark:text-[#A78BFA] mx-auto flex items-center justify-center">
              {isScanning ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <FileUp className="w-5 h-5" />
              )}
            </div>

            <div className="space-y-1">
              <p className="text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                Upload Bank Loan Screenshot or Statement PDF
              </p>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                Works with HDFC, SBI YONO, ICICI iMobile, Axis, Kotak, or LIC HFL loan summary screens and provisional interest certificates.
              </p>
            </div>

            <input
              ref={scanFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf"
              onChange={(e) => void handleScanFile(e)}
              className="hidden"
            />

            {auth && !auth.user ? (
              <div className="pt-1 space-y-2">
                <button
                  type="button"
                  data-testid="scan-google-signin-btn"
                  disabled={auth.isSigningIn}
                  onClick={() => void auth.signInWithGoogle()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                >
                  {auth.isSigningIn ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <LogIn className="w-4 h-4" />
                  )}
                  <span>Continue with Google to Scan</span>
                </button>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  Uses your daily free AI allowance. No sign-in needed for Quick Add.
                </p>
              </div>
            ) : (
              <div className="pt-1">
                <button
                  type="button"
                  data-testid="scan-upload-file-btn"
                  disabled={isScanning}
                  onClick={() => scanFileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isScanning ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Reading Loan Details…</span>
                    </>
                  ) : (
                    <>
                      <FileUp className="w-4 h-4" />
                      <span>Choose Screenshot or PDF</span>
                    </>
                  )}
                </button>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-2">
                  PNG, JPG, WebP, or PDF up to 4.5 MB · Editable preview before saving
                </p>
              </div>
            )}
          </div>

          {scanError && (
            <div
              role="alert"
              className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-[#FEF2F2] dark:bg-[#450A0A]/40 border border-[#E11D48]/30 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{scanError}</span>
            </div>
          )}

          {auth?.authError && (
            <div
              role="alert"
              className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-[#FEF2F2] dark:bg-[#450A0A]/40 border border-[#E11D48]/30 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{auth.authError}</span>
            </div>
          )}

          <div className="flex items-start gap-2 text-[11px] text-[#64748B] dark:text-[#94A3B8] px-1">
            <ShieldCheck className="w-4 h-4 text-[#059669] dark:text-[#34D399] shrink-0 mt-0.5" />
            <span>
              Your file is only read once to pre-fill the form and is never stored. You can blur or crop out your account number before uploading.
            </span>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#E7E5F2] dark:border-[#25213B]">
            <button
              type="button"
              onClick={() => setMode('quick')}
              className="text-xs font-semibold text-[#6D28D9] dark:text-[#A78BFA] hover:underline cursor-pointer"
            >
              Enter 4 numbers manually instead
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-xs font-semibold text-[#64748B] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : !isEdit && mode === 'quick' ? (
        /* QUICK ADD FROM TODAY'S BALANCE (30-SEC MODE) */
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {scanBanner && (
            <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-[#ECFDF5] dark:bg-[#064E3B]/30 border border-[#059669]/30 text-xs text-[#065F46] dark:text-[#6EE7B7]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{scanBanner}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
                Loan Name
              </label>
              <input
                type="text"
                required
                data-testid="quick-loan-name"
                placeholder="e.g., HDFC Home Loan"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm text-[#0F172A] dark:text-[#F8F7FC]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
                Bank / Lender
              </label>
              <input
                type="text"
                data-testid="quick-loan-lender"
                placeholder="e.g., HDFC Bank, SBI"
                value={lender}
                onChange={(e) => setLender(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm text-[#0F172A] dark:text-[#F8F7FC]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
                Remaining Balance (₹)
              </label>
              <input
                type="number"
                required
                min="1000"
                step="1"
                data-testid="quick-loan-balance"
                placeholder="e.g., 1324838"
                value={remainingBalance}
                onChange={(e) => setRemainingBalance(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
                Current ROI (%)
              </label>
              <input
                type="number"
                required
                min="0.1"
                max="40"
                step="0.05"
                data-testid="quick-loan-roi"
                placeholder="7.40"
                value={quickRoi}
                onChange={(e) => setQuickRoi(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
                Monthly EMI (₹)
              </label>
              <input
                type="number"
                required
                min="100"
                step="1"
                data-testid="quick-loan-emi"
                placeholder="e.g., 10153"
                value={quickEmi}
                onChange={(e) => setQuickEmi(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as LoanCategory)}
                className="w-full px-2.5 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-xs sm:text-sm text-[#0F172A] dark:text-[#F8F7FC]"
              >
                <option value="Home Loan">Home Loan</option>
                <option value="Home Top-Up">Home Top-Up</option>
                <option value="Car Loan">Car Loan</option>
                <option value="Personal Loan">Personal Loan</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
                Debit Day
              </label>
              <input
                type="number"
                min="1"
                max="28"
                value={debitDay}
                onChange={(e) => setDebitDay(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
                Acc No (Opt.)
              </label>
              <input
                type="text"
                placeholder="Last 4 digits"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
              Original Sanctioned Amount (₹, optional — for paid % ring)
            </label>
            <input
              type="number"
              min="0"
              step="1"
              data-testid="quick-loan-sanctioned"
              placeholder="e.g., 1800000 (leave blank if unsure)"
              value={originalSanctioned}
              onChange={(e) => setOriginalSanctioned(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
          </div>

          {/* Live Calculated Tenure & Payoff Date Preview */}
          {quickEstimate && (
            <div
              data-testid="quick-estimate-preview"
              className={`px-3.5 py-2.5 rounded-xl border text-xs ${
                quickEstimate.ok
                  ? 'bg-[#F5F3FF] dark:bg-[#6D28D9]/15 border-[#6D28D9]/25 text-[#4C1D95] dark:text-[#DDD6FE]'
                  : 'bg-[#FEF2F2] dark:bg-[#450A0A]/40 border-[#E11D48]/30 text-[#991B1B] dark:text-[#FCA5A5]'
              }`}
            >
              {quickEstimate.ok ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Projected payoff from {formatMonthLabel(addMonths(referenceMonth, 1))}:{' '}
                    <strong className="font-mono">{quickEstimate.payoffLabel}</strong>
                  </span>
                  <span className="font-mono font-semibold">
                    {formatDuration(quickEstimate.months)} ({quickEstimate.months} EMIs left)
                  </span>
                </div>
              ) : (
                <span>{quickEstimate.error}</span>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 min-h-[42px] rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-xs font-semibold text-[#64748B] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="quick-loan-submit-btn"
              disabled={!quickEstimate || !quickEstimate.ok}
              className="px-4 py-2.5 min-h-[42px] rounded-lg bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] disabled:opacity-40 cursor-pointer"
            >
              Add Loan
            </button>
          </div>
        </form>
      ) : (
        /* FULL HISTORY / EDIT LOAN FORM */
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

          {isEdit && (
            <div>
              <label className="block text-xs font-medium text-[#64748B] mb-1">
                Original Sanctioned Amount (₹, optional)
              </label>
              <input
                type="number"
                min="0"
                placeholder="Only needed if tracking from a mid-loan remaining balance"
                value={originalSanctioned}
                onChange={(e) => setOriginalSanctioned(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono text-[#0F172A] dark:text-[#F8F7FC]"
              />
            </div>
          )}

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
      )}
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
