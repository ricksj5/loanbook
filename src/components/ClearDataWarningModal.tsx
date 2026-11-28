import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';

interface ClearDataWarningModalProps {
  open: boolean;
  loanCount: number;
  expenseCount: number;
  estimatedStorageKb: number;
  onBackup: () => string;
  onConfirmClear: () => void;
  onClose: () => void;
}

export function ClearDataWarningModal({
  open,
  loanCount,
  expenseCount,
  estimatedStorageKb,
  onBackup,
  onConfirmClear,
  onClose,
}: ClearDataWarningModalProps) {
  const [backupFileName, setBackupFileName] = useState<string | null>(null);
  const [acknowledgeWithoutBackup, setAcknowledgeWithoutBackup] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBackupFileName(null);
    setAcknowledgeWithoutBackup(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const canClear = Boolean(backupFileName) || acknowledgeWithoutBackup;

  const handleBackupClick = () => {
    const fileName = onBackup();
    setBackupFileName(fileName);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#0F172A]/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="clear-data-modal-title"
      aria-describedby="clear-data-modal-desc"
      data-testid="clear-data-warning-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md bg-white dark:bg-[#131122] border-t sm:border border-[#E7E5F2] dark:border-[#25213B] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Mobile bottom-sheet grab bar */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-[#CBD5E1] dark:bg-[#332E52]" />
        </div>

        {/* Header */}
        <div className="px-5 pt-4 sm:pt-5 pb-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#FEF2F2] dark:bg-[#7F1D1D]/30 border border-[#FECDD3] dark:border-[#9F1239]/50 flex items-center justify-center text-[#E11D48] dark:text-[#FB7185] shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="clear-data-modal-title"
                className="text-base sm:text-lg font-bold tracking-tight text-[#0F172A] dark:text-[#F8F7FC]"
              >
                Clear all local data?
              </h2>
              <p
                id="clear-data-modal-desc"
                className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1 leading-relaxed"
              >
                This permanently erases your loan records from this browser and cannot be undone.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close clear data warning"
            className="min-h-[40px] min-w-[40px] -mr-2 -mt-1 flex items-center justify-center rounded-lg text-[#64748B] hover:text-[#0F172A] dark:hover:text-[#F8F7FC] hover:bg-[#F8F7FC] dark:hover:bg-[#1E1A36] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 pb-5 space-y-4">
          {/* Quantitative Impact Summary */}
          <div className="grid grid-cols-3 divide-x divide-[#E7E5F2] dark:divide-[#25213B] rounded-xl bg-[#F8F7FC] dark:bg-[#0B0A14] border border-[#E7E5F2] dark:border-[#25213B] py-3">
            <div className="px-3 text-center">
              <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                Loans
              </p>
              <p className="font-mono text-base font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-0.5">
                {loanCount}
              </p>
            </div>
            <div className="px-3 text-center">
              <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                Charges
              </p>
              <p className="font-mono text-base font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-0.5">
                {expenseCount}
              </p>
            </div>
            <div className="px-3 text-center">
              <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                Stored
              </p>
              <p className="font-mono text-base font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums mt-0.5">
                ~{estimatedStorageKb} KB
              </p>
            </div>
          </div>

          {/* Recommended Backup Card */}
          {!backupFileName ? (
            <div className="rounded-xl bg-[#F5F3FF] dark:bg-[#6D28D9]/15 border border-[#6D28D9]/25 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                    Save a backup first (Recommended)
                  </p>
                  <p className="text-[11px] text-[#475569] dark:text-[#CBD5E1] mt-0.5 leading-relaxed">
                    Download a complete <span className="font-mono">.json</span> copy so you can restore your loans and schedule edits anytime.
                  </p>
                </div>
              </div>

              <button
                type="button"
                data-testid="clear-modal-backup-btn"
                onClick={handleBackupClick}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-semibold shadow-xs transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Download JSON Backup</span>
              </button>
            </div>
          ) : (
            <div
              role="status"
              data-testid="clear-modal-backup-confirmed"
              className="rounded-xl bg-[#ECFDF5] dark:bg-[#064E3B]/25 border border-[#059669]/30 p-3.5 flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-[#059669] dark:text-[#34D399] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#065F46] dark:text-[#6EE7B7]">
                    Backup saved to your device
                  </p>
                  <p className="text-[11px] text-[#047857] dark:text-[#A7F3D0] font-mono truncate mt-0.5">
                    {backupFileName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleBackupClick}
                className="text-[11px] font-semibold text-[#059669] dark:text-[#34D399] hover:underline whitespace-nowrap shrink-0 cursor-pointer py-1"
              >
                Save again
              </button>
            </div>
          )}

          {/* Skip-backup confirmation checkbox */}
          {!backupFileName && (
            <label
              htmlFor="clear-without-backup-check"
              className="flex items-start gap-2.5 py-1.5 min-h-[44px] cursor-pointer select-none"
            >
              <input
                id="clear-without-backup-check"
                data-testid="clear-without-backup-checkbox"
                type="checkbox"
                checked={acknowledgeWithoutBackup}
                onChange={(e) => setAcknowledgeWithoutBackup(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-[#CBD5E1] dark:border-[#332E52] accent-[#E11D48] cursor-pointer shrink-0"
              />
              <span className="text-xs text-[#475569] dark:text-[#CBD5E1] leading-snug">
                I want to permanently clear all data without downloading a backup.
              </span>
            </label>
          )}

          {/* Action Footer */}
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 pt-2 border-t border-[#E7E5F2] dark:border-[#25213B]">
            <button
              type="button"
              data-testid="clear-modal-cancel-btn"
              onClick={onClose}
              className="flex-1 inline-flex items-center justify-center px-4 py-2.5 min-h-[44px] rounded-xl border border-[#E7E5F2] dark:border-[#25213B] bg-white dark:bg-[#131122] text-xs font-semibold text-[#0F172A] dark:text-[#F8F7FC] hover:bg-[#F8F7FC] dark:hover:bg-[#1E1A36] transition-colors whitespace-nowrap cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="confirm-clear-all-btn"
              disabled={!canClear}
              onClick={onConfirmClear}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#E11D48] hover:bg-[#BE123C] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-[#E11D48]"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>Clear All Data</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
