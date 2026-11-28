import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Database,
  Download,
  FileSpreadsheet,
  Moon,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { LoanAccount, LoanExpense } from '../types/loan';
import { getCurrentCalendarMonthKey } from '../data/seedLoans';
import { formatMonthLabel } from '../utils/loanEngine';
import {
  downloadExcelTemplate,
  parseCsvText,
  parseExcelArrayBuffer,
} from '../utils/sheetParser';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface SettingsViewProps {
  loans: LoanAccount[];
  expenses: LoanExpense[];
  referenceMonth: string;
  onChangeReferenceMonth: (monthKey: string) => void;
  darkMode: boolean;
  onSetDarkMode: (dark: boolean) => void;
  onImportPortfolio: (
    loans: LoanAccount[],
    expenses: LoanExpense[],
    mode: 'merge' | 'replace',
    referenceMonth?: string
  ) => void;
  onExportJson: () => string;
  onClearAll: () => void;
  onLoadDemo: () => void;
}

export function SettingsView({
  loans,
  expenses,
  referenceMonth,
  onChangeReferenceMonth,
  darkMode,
  onSetDarkMode,
  onImportPortfolio,
  onExportJson,
  onClearAll,
  onLoadDemo,
}: SettingsViewProps) {
  const [pasteCsv, setPasteCsv] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmDemo, setConfirmDemo] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const { canInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();

  const estimatedStorageKb = useMemo(() => {
    try {
      const payload = JSON.stringify({ loans, expenses, referenceMonth });
      return Math.max(1, Math.round((payload.length * 2) / 1024));
    } catch {
      return 1;
    }
  }, [loans, expenses, referenceMonth]);

  const handleExcelOrCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
        const text = await file.text();
        const res = parseCsvText(text, file.name.replace(/\.[^.]+$/, ''));
        if (res.loans.length === 0) {
          setStatusMessage(res.warnings[0] || 'Could not detect a loan table in that CSV.');
        } else {
          onImportPortfolio(res.loans, res.expenses, 'merge');
          setStatusMessage(`Imported ${res.loans.length} loan account(s) from ${file.name}.`);
        }
      } else {
        const buffer = await file.arrayBuffer();
        const res = parseExcelArrayBuffer(buffer);
        if (res.loans.length === 0) {
          setStatusMessage(res.warnings[0] || 'No valid loan sheets found in workbook.');
        } else {
          onImportPortfolio(res.loans, res.expenses, 'merge');
          setStatusMessage(
            `Imported ${res.loans.length} loan tab(s) from ${file.name}.${res.warnings.length > 0 ? ` (${res.warnings.length} sheet(s) skipped)` : ''}`
          );
        }
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to parse spreadsheet.');
    } finally {
      e.target.value = '';
    }
  };

  const handlePasteImport = () => {
    if (!pasteCsv.trim()) return;
    const res = parseCsvText(pasteCsv, 'Pasted Loan Sheet');
    if (res.loans.length === 0) {
      setStatusMessage(res.warnings[0] || 'Could not detect Opening Balance / EMI columns.');
    } else {
      onImportPortfolio(res.loans, res.expenses, 'merge');
      setPasteCsv('');
      setStatusMessage(`Imported "${res.loans[0].name}" from pasted table.`);
    }
  };

  const handleDownloadBackup = () => {
    const json = onExportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `loanbook-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage('Downloaded complete local JSON backup.');
  };

  const handleRestoreJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
        setStatusMessage('Invalid LoanBook backup file: missing loans array.');
      } else {
        onImportPortfolio(
          parsed.loans,
          Array.isArray(parsed.expenses) ? parsed.expenses : [],
          'replace',
          parsed.referenceMonth
        );
        setStatusMessage(
          `Restored ${parsed.loans.length} loan(s) and ${parsed.expenses?.length || 0} charge(s) from backup.`
        );
      }
    } catch {
      setStatusMessage('Could not parse JSON backup file.');
    } finally {
      e.target.value = '';
    }
  };

  const todayMonth = getCurrentCalendarMonthKey();

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            Backup &amp; Restore · Workbook Import · Preferences · Device Storage
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] mt-0.5">
            Settings
          </h1>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8] font-mono tabular-nums">
          <ShieldCheck className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0" />
          <span>
            {loans.length} loans · {expenses.length} charges · ~{estimatedStorageKb} KB local
          </span>
        </div>
      </div>

      {/* Inline Feedback Banner */}
      {statusMessage && (
        <div
          role="status"
          data-testid="settings-status-banner"
          className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#F5F3FF] dark:bg-[#6D28D9]/20 border border-[#6D28D9]/30 text-xs font-medium text-[#6D28D9] dark:text-[#A78BFA]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Check className="w-4 h-4 shrink-0" />
            <span className="truncate">{statusMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-[11px] font-semibold hover:underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1. Backup, Restore & Spreadsheet Import */}
      <section
        data-testid="settings-backup-section"
        className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E7E5F2] dark:border-[#25213B]">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" />
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
              Backup, Restore &amp; Workbook Import
            </h2>
          </div>
          <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            100% On-Device Storage · Zero Cloud Account Required
          </span>
        </div>

        {/* Backup, Restore & Excel Template Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            data-testid="settings-backup-json-btn"
            onClick={handleDownloadBackup}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Backup Portfolio (.json)</span>
          </button>

          <input
            ref={jsonInputRef}
            type="file"
            accept=".json"
            onChange={(e) => void handleRestoreJson(e)}
            className="hidden"
          />
          <button
            type="button"
            data-testid="settings-restore-json-btn"
            onClick={() => jsonInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-xs font-semibold text-[#0F172A] dark:text-[#F8F7FC] hover:border-[#6D28D9] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0" />
            <span>Restore JSON Backup</span>
          </button>

          <button
            type="button"
            data-testid="settings-download-template-btn"
            onClick={() => {
              downloadExcelTemplate();
              setStatusMessage(
                'Downloaded loanbook-import-template.xlsx — fill your loans and import it here.'
              );
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-xs font-semibold text-[#0F172A] dark:text-[#F8F7FC] hover:border-[#6D28D9] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0" />
            <span>Excel Template (.xlsx)</span>
          </button>

          <input
            ref={excelInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.tsv"
            onChange={(e) => void handleExcelOrCsvFile(e)}
            className="hidden"
          />
          <button
            type="button"
            data-testid="settings-import-excel-btn"
            onClick={() => excelInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-xs font-semibold text-[#0F172A] dark:text-[#F8F7FC] hover:border-[#6D28D9] transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0" />
            <span>Import Excel (.xlsx) / CSV</span>
          </button>
        </div>

        {/* Paste CSV / Google Sheet rows */}
        <div className="pt-3 border-t border-[#E7E5F2] dark:border-[#25213B]">
          <label
            htmlFor="settings-paste-sheet"
            className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1.5"
          >
            Paste a Google Sheet tab (CSV / Tab-Separated) to append a loan account
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <textarea
              id="settings-paste-sheet"
              rows={2}
              value={pasteCsv}
              onChange={(e) => setPasteCsv(e.target.value)}
              placeholder="Paste rows copied directly from Google Sheets (including Opening Balance, EMI, ROI headers)..."
              className="flex-1 px-3 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-xs font-mono text-[#0F172A] dark:text-[#F8F7FC]"
            />
            <button
              type="button"
              onClick={handlePasteImport}
              disabled={!pasteCsv.trim()}
              className="px-4 py-2 min-h-[42px] rounded-lg border border-[#6D28D9] text-[#6D28D9] dark:text-[#A78BFA] text-xs font-semibold hover:bg-[#F5F3FF] dark:hover:bg-[#6D28D9]/20 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer self-end sm:self-stretch"
            >
              Parse &amp; Add Loan
            </button>
          </div>
        </div>
      </section>

      {/* 2. Preferences & App Installation (2-Column Balanced Split) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Appearance & Ledger Preferences */}
        <div className="lg:col-span-6 bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="pb-3 border-b border-[#E7E5F2] dark:border-[#25213B]">
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                Appearance &amp; Ledger Preferences
              </h2>
            </div>

            {/* Theme Selector */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8F7FC]">
                  Color Theme
                </p>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                  Royal Violet light canvas or Midnight Indigo dark mode
                </p>
              </div>
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F8F7FC] dark:bg-[#0B0A14] border border-[#E7E5F2] dark:border-[#25213B]">
                <button
                  type="button"
                  data-testid="settings-theme-light"
                  onClick={() => onSetDarkMode(false)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    !darkMode
                      ? 'bg-white dark:bg-[#25213B] text-[#6D28D9] shadow-xs'
                      : 'text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>Light</span>
                </button>
                <button
                  type="button"
                  data-testid="settings-theme-dark"
                  onClick={() => onSetDarkMode(true)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    darkMode
                      ? 'bg-[#6D28D9] text-white shadow-xs'
                      : 'text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>Dark</span>
                </button>
              </div>
            </div>

            {/* Snapshot Month */}
            <div className="pt-4 border-t border-[#E7E5F2] dark:border-[#25213B] flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8F7FC]">
                  Viewing Month
                </p>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                  View balances at any month across all tabs
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <input
                  type="month"
                  aria-label="Default snapshot month"
                  value={referenceMonth}
                  onChange={(e) => {
                    if (e.target.value) onChangeReferenceMonth(e.target.value);
                  }}
                  className="flex-1 sm:flex-none sm:w-[176px] min-w-0 px-3 py-2 min-h-[40px] rounded-lg border border-[#CBD5E1] dark:border-[#332E52] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm font-mono font-semibold text-[#0F172A] dark:text-[#F8F7FC]"
                />
                {referenceMonth !== todayMonth && (
                  <button
                    type="button"
                    onClick={() => onChangeReferenceMonth(todayMonth)}
                    className="px-3 py-2 min-h-[40px] rounded-lg bg-[#F5F3FF] dark:bg-[#6D28D9]/20 border border-[#6D28D9]/30 text-xs font-semibold text-[#6D28D9] dark:text-[#A78BFA] hover:bg-[#EDE9FE] dark:hover:bg-[#6D28D9]/30 whitespace-nowrap cursor-pointer"
                  >
                    Today ({formatMonthLabel(todayMonth)})
                  </button>
                )}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] pt-3 border-t border-[#E7E5F2] dark:border-[#25213B]">
            Currency format: Indian Rupee (₹) with Lakh / Crore grouping · Indian Financial Year (Apr–Mar).
          </p>
        </div>

        {/* Device & App Installation + Demo / Reset */}
        <div className="lg:col-span-6 bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E7E5F2] dark:border-[#25213B]">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" />
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                  Device Storage, Demo &amp; Install
                </h2>
              </div>
              <span className="font-mono text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                {loans.length} accounts · {expenses.length} charges
              </span>
            </div>

            {/* PWA Install Status */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8F7FC] flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#A78BFA]" />
                  <span>Install on Phone / Desktop</span>
                </p>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                  {isInstalled
                    ? 'Running as an installed standalone app with offline support.'
                    : canInstall
                      ? 'Ready to install for full-screen offline access.'
                      : isIOS
                        ? 'In Safari, tap Share → Add to Home Screen to install.'
                        : 'Open in Chrome (Android/Desktop) menu → Add to Home Screen.'}
                </p>
              </div>
              {canInstall && (
                <button
                  type="button"
                  onClick={() => void promptInstall()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] rounded-lg bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Install App</span>
                </button>
              )}
              {isInstalled && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#059669] dark:text-[#34D399]">
                  <Check className="w-3.5 h-3.5" />
                  <span>Installed</span>
                </span>
              )}
            </div>

            {/* Demo Mode & Clear All Data */}
            <div className="pt-4 border-t border-[#E7E5F2] dark:border-[#25213B] space-y-3">
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                Load 3 anonymous sample loans to test calculators, or wipe all local data from this device.
              </p>

              <div className="flex flex-wrap items-center gap-2.5">
                {!confirmDemo ? (
                  <button
                    type="button"
                    data-testid="load-sample-demo-btn"
                    onClick={() => {
                      setConfirmDemo(true);
                      setConfirmClear(false);
                    }}
                    className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[40px] rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-xs font-semibold text-[#0F172A] dark:text-[#F8F7FC] hover:text-[#6D28D9] hover:border-[#6D28D9]/40 whitespace-nowrap cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#A78BFA]" />
                    <span>Load Sample Demo</span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="confirm-load-demo-btn"
                      onClick={() => {
                        onLoadDemo();
                        setConfirmDemo(false);
                        setStatusMessage('Loaded 3 anonymous sample demo loans & 4 sample charges.');
                      }}
                      className="px-3.5 py-2 min-h-[40px] rounded-lg bg-[#6D28D9] text-white text-xs font-semibold cursor-pointer"
                    >
                      Confirm Load Demo
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDemo(false)}
                      className="px-3 py-2 min-h-[40px] rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-xs font-medium text-[#64748B] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {!confirmClear ? (
                  <button
                    type="button"
                    data-testid="clear-all-data-btn"
                    onClick={() => {
                      setConfirmClear(true);
                      setConfirmDemo(false);
                    }}
                    className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[40px] rounded-lg border border-[#E11D48]/30 text-xs font-semibold text-[#E11D48] dark:text-[#FB7185] hover:bg-[#FEF2F2] dark:hover:bg-[#7F1D1D]/20 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear All Data</span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="confirm-clear-all-btn"
                      onClick={() => {
                        onClearAll();
                        setConfirmClear(false);
                        setStatusMessage('Cleared all local loans and charges from this device.');
                      }}
                      className="px-3.5 py-2 min-h-[40px] rounded-lg bg-[#E11D48] text-white text-xs font-semibold cursor-pointer"
                    >
                      Confirm Clear All
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="px-3 py-2 min-h-[40px] rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-xs font-medium text-[#64748B] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] pt-3 border-t border-[#E7E5F2] dark:border-[#25213B]">
            Tip: Always download a fresh <span className="font-mono">.json</span> backup before clearing data or switching phones.
          </p>
        </div>
      </section>
    </div>
  );
}
