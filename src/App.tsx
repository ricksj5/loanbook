import React, { useEffect, useState } from 'react';
import {
  CalendarRange,
  LayoutDashboard,
  Moon,
  ReceiptIndianRupee,
  Scale,
  Settings,
  Sparkles,
  Sun,
} from 'lucide-react';
import { ActiveTab, LoanAccount, LoanExpense, ScheduleRow } from './types/loan';
import { useLoanStore } from './hooks/useLoanStore';
import { useAuth } from './hooks/useAuth';
import { useSpeechBriefing } from './hooks/useSpeechBriefing';
import { OfflineIndicator, PWAInstallButton } from './components/PWAStatus';
import { OverviewView } from './components/OverviewView';
import { ScheduleView } from './components/ScheduleView';
import { PlannersView } from './components/PlannersView';
import { ChargesView } from './components/ChargesView';
import { AdvisorView } from './components/AdvisorView';
import { SettingsView } from './components/SettingsView';
import {
  AddChargeModal,
  AddLoanMode,
  BulkRoiModal,
  LoanFormModal,
  RowOverrideModal,
} from './components/LoanModals';
import { formatINR, getOrdinalDay } from './utils/loanEngine';
import { APP_VERSION } from './data/version';

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'schedule', label: 'Schedule', icon: CalendarRange },
  { id: 'planners', label: 'Planners', icon: Scale },
  { id: 'charges', label: 'Charges', icon: ReceiptIndianRupee },
  { id: 'advisor', label: 'Advisor', icon: Sparkles },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const MOBILE_NAV_ITEMS = NAV_ITEMS.filter((item) => item.id !== 'advisor');

const TAB_LABELS: Record<ActiveTab, string> = {
  overview: 'Overview',
  schedule: 'Schedule',
  planners: 'Planners',
  charges: 'Charges',
  advisor: 'Advisor',
  settings: 'Settings',
};

export default function App() {
  const store = useLoanStore();
  const auth = useAuth();
  const speech = useSpeechBriefing(auth.getIdToken);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [previousTab, setPreviousTab] = useState<ActiveTab>('overview');
  const [selectedLoanId, setSelectedLoanId] = useState<string>(
    store.loans[0]?.id || ''
  );
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('kistbook.theme') === 'dark';
    } catch {
      return false;
    }
  });

  // Modals state
  const [showBulkRoi, setShowBulkRoi] = useState(false);
  const [showAddLoan, setShowAddLoan] = useState(false);
  const [addLoanMode, setAddLoanMode] = useState<AddLoanMode>('quick');
  const [editingLoan, setEditingLoan] = useState<LoanAccount | null>(null);
  const [showAddCharge, setShowAddCharge] = useState(false);
  const [editingExpense, setEditingExpense] = useState<LoanExpense | null>(null);
  const [rowOverrideTarget, setRowOverrideTarget] = useState<{
    loan: LoanAccount;
    row: ScheduleRow;
  } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('kistbook.theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [darkMode]);

  const hasOpenModal = Boolean(
    showBulkRoi ||
      showAddLoan ||
      editingLoan ||
      showAddCharge ||
      editingExpense ||
      rowOverrideTarget
  );

  const navigateToTab = (nextTab: ActiveTab) => {
    if (nextTab === 'advisor' && activeTab !== 'advisor') {
      setPreviousTab(activeTab);
    }
    setActiveTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenLoanSchedule = (loanId: string) => {
    setSelectedLoanId(loanId);
    setActiveTab('schedule');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleApplyWhatIf = (
    loanId: string,
    startMonth: string,
    strategy: 'reduceTenure' | 'reduceEmi',
    lumpSum: number,
    newEmi: number | null,
    newRoi: number | null
  ) => {
    store.applyRowOverride(loanId, startMonth, {
      prepayment: lumpSum > 0 ? lumpSum : undefined,
      emi: strategy === 'reduceTenure' && newEmi ? newEmi : undefined,
      roi: newRoi ?? undefined,
    });
    if (strategy === 'reduceEmi' && newEmi) {
      const targetMonth = lumpSum > 0 ? (() => {
        const [y, m] = startMonth.split('-').map(Number);
        const total = y * 12 + (m - 1) + 1;
        return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
      })() : startMonth;
      store.applyRowOverride(loanId, targetMonth, { emi: newEmi });
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F7FC] dark:bg-[#0B0A14] text-[#0F172A] dark:text-[#F8F7FC] flex flex-col lg:flex-row">
      {/* Desktop Fixed Left Sidebar (248px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[248px] lg:fixed lg:inset-y-0 bg-white dark:bg-[#131122] border-r border-[#E7E5F2] dark:border-[#25213B] z-30">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-[#E7E5F2] dark:border-[#25213B]">
          <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="LoanBook" className="w-8 h-8 rounded-lg shrink-0" />
          <div className="min-w-0">
            <p className="font-display text-base font-extrabold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] leading-none">
              LoanBook
            </p>
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-1">
              Loan &amp; EMI Tracker
            </p>
          </div>
        </div>

        <nav aria-label="Main navigation" className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`nav-desktop-${item.id}`}
                onClick={() => navigateToTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 min-h-[42px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#F5F3FF] dark:bg-[#6D28D9]/20 text-[#6D28D9] dark:text-[#A78BFA]'
                    : 'text-[#475569] dark:text-[#94A3B8] hover:bg-[#F8F7FC] dark:hover:bg-[#25213B]/60'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Compact Sidebar Portfolio Footer */}
        <div className="p-4 border-t border-[#E7E5F2] dark:border-[#25213B] space-y-3">
          <div className="text-xs space-y-1">
            <p className="text-[#64748B] dark:text-[#94A3B8]">Monthly Outflow</p>
            <p className="font-mono text-base font-bold text-[#0F172A] dark:text-[#F8F7FC] tabular-nums">
              {formatINR(store.portfolio.totalMonthlyEmi)}/mo
            </p>
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate">
              {store.portfolio.debitGroups.length > 0
                ? `${store.portfolio.debitGroups.map((g) => getOrdinalDay(g.debitDay)).join(' · ')} Auto-Debit`
                : 'No active EMIs'}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E7E5F2] dark:border-[#25213B]">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              title="Open Settings"
              className="font-mono text-[11px] text-[#94A3B8] hover:text-[#6D28D9] dark:hover:text-[#A78BFA] transition-colors cursor-pointer"
            >
              v{APP_VERSION}
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Toggle color theme"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-xs font-medium text-[#475569] dark:text-[#CBD5E1] hover:border-[#6D28D9] cursor-pointer ml-auto"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{darkMode ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-[248px] flex flex-col min-w-0">
        <OfflineIndicator />

        {/* Mobile Compact Sticky Top Bar (52px — strictly <=15% total sticky chrome with 64px bottom nav) */}
        <header className="lg:hidden sticky top-0 z-30 h-[52px] px-4 bg-white/95 dark:bg-[#131122]/95 backdrop-blur border-b border-[#E7E5F2] dark:border-[#25213B] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="LoanBook" className="w-7 h-7 rounded-md shrink-0" />
            <span className="font-display text-base font-extrabold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] truncate">
              LoanBook
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Toggle color theme"
              className="p-2 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-[#E7E5F2] dark:border-[#25213B] text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Main Viewport Canvas */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-36 lg:pb-24">
          {activeTab === 'overview' && (
            <OverviewView
              portfolio={store.portfolio}
              referenceMonth={store.referenceMonth}
              onChangeReferenceMonth={store.setReferenceMonth}
              onSelectLoanSchedule={handleOpenLoanSchedule}
              onOpenBulkRoi={() => setShowBulkRoi(true)}
              onOpenAddLoan={() => {
                setAddLoanMode('quick');
                setShowAddLoan(true);
              }}
              onOpenScanLoan={() => {
                setAddLoanMode('scan');
                setShowAddLoan(true);
              }}
              onEditLoan={(id) => {
                const found = store.loans.find((l) => l.id === id);
                if (found) setEditingLoan(found);
              }}
              onImportPortfolio={store.importPortfolio}
              onLoadDemo={store.loadDemoPortfolio}
              onOpenSettings={() => setActiveTab('settings')}
              speech={speech}
            />
          )}

          {activeTab === 'schedule' && (
            <ScheduleView
              loans={store.loans}
              expenses={store.expenses}
              referenceMonth={store.referenceMonth}
              selectedLoanId={selectedLoanId}
              onSelectLoanId={setSelectedLoanId}
              onOpenRowOverride={(loan, row) => setRowOverrideTarget({ loan, row })}
              onApplyWhatIf={handleApplyWhatIf}
            />
          )}

          {activeTab === 'planners' && (
            <PlannersView
              loans={store.loans}
              referenceMonth={store.referenceMonth}
            />
          )}

          {activeTab === 'charges' && (
            <ChargesView
              portfolio={store.portfolio}
              loans={store.loans}
              expenses={store.expenses}
              onOpenAddCharge={() => setShowAddCharge(true)}
              onEditExpense={(exp) => setEditingExpense(exp)}
              onDeleteExpense={store.deleteExpense}
            />
          )}

          {activeTab === 'advisor' && (
            <AdvisorView
              portfolio={store.portfolio}
              speech={speech}
              auth={auth}
              backLabel={TAB_LABELS[previousTab]}
              onBack={() => navigateToTab(previousTab)}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              loans={store.loans}
              expenses={store.expenses}
              referenceMonth={store.referenceMonth}
              onChangeReferenceMonth={store.setReferenceMonth}
              darkMode={darkMode}
              onSetDarkMode={setDarkMode}
              onImportPortfolio={store.importPortfolio}
              onExportJson={store.exportJsonBackup}
              onClearAll={store.clearAllData}
              onLoadDemo={store.loadDemoPortfolio}
            />
          )}
        </main>

        {/* Floating Advisor Action Button — visible everywhere except Advisor itself & while modals are open */}
        {activeTab !== 'advisor' && !hasOpenModal && (
          <button
            type="button"
            data-testid="fab-advisor"
            aria-label="Open Loan Advisor"
            onClick={() => navigateToTab('advisor')}
            className="fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-40 inline-flex items-center gap-2 h-12 px-4 rounded-2xl bg-[#6D28D9] hover:bg-[#5B21B6] active:scale-95 text-white text-xs font-bold shadow-lg shadow-[#6D28D9]/30 ring-1 ring-white/15 transition-all cursor-pointer"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>Advisor</span>
          </button>
        )}

        {/* Mobile Fixed Bottom Navigation (64px · 5 spacious primary tabs) */}
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-white/95 dark:bg-[#131122]/95 backdrop-blur border-t border-[#E7E5F2] dark:border-[#25213B] grid grid-cols-5 px-1"
        >
          {MOBILE_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`nav-mobile-${item.id}`}
                onClick={() => navigateToTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'text-[#6D28D9] dark:text-[#A78BFA]'
                    : 'text-[#64748B] dark:text-[#94A3B8]'
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Modals */}
      {showBulkRoi && (
        <BulkRoiModal
          loans={store.loans}
          referenceMonth={store.referenceMonth}
          onApply={store.bulkUpdateRoi}
          onClose={() => setShowBulkRoi(false)}
        />
      )}

      {(showAddLoan || editingLoan) && (
        <LoanFormModal
          initialLoan={editingLoan}
          initialMode={addLoanMode}
          referenceMonth={store.referenceMonth}
          auth={auth}
          onSave={(loan) => {
            if (editingLoan) {
              store.updateLoan(loan);
            } else {
              store.addLoan(loan);
            }
          }}
          onDelete={store.deleteLoan}
          onClose={() => {
            setShowAddLoan(false);
            setEditingLoan(null);
          }}
        />
      )}

      {(showAddCharge || editingExpense) && (
        <AddChargeModal
          loans={store.loans}
          referenceMonth={store.referenceMonth}
          initialExpense={editingExpense}
          onSave={(expense) => {
            if (editingExpense) {
              store.updateExpense(expense);
            } else {
              store.addExpense(expense);
            }
          }}
          onDelete={store.deleteExpense}
          onClose={() => {
            setShowAddCharge(false);
            setEditingExpense(null);
          }}
        />
      )}

      {rowOverrideTarget && (
        <RowOverrideModal
          loan={rowOverrideTarget.loan}
          row={rowOverrideTarget.row}
          onSave={(overrides) =>
            store.applyRowOverride(
              rowOverrideTarget.loan.id,
              rowOverrideTarget.row.monthKey,
              overrides
            )
          }
          onClose={() => setRowOverrideTarget(null)}
        />
      )}
    </div>
  );
}
