import { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_REFERENCE_MONTH, DEMO_EXPENSES, DEMO_LOANS } from '../data/seedLoans';
import { APP_VERSION } from '../data/version';
import { LoanAccount, LoanExpense } from '../types/loan';
import { applyBulkRoiDelta, summarizePortfolio } from '../utils/loanEngine';

const STORAGE_KEY_LOANS = 'kistbook.loans.v1';
const STORAGE_KEY_EXPENSES = 'kistbook.expenses.v1';
const STORAGE_KEY_REF_MONTH = 'kistbook.refMonth.v1';

const LEGACY_ACCENT_MAP: Record<string, string> = {
  '#0F766E': '#6D28D9',
  '#2563EB': '#4F46E5',
  '#7C3AED': '#9333EA',
  '#DC2626': '#E11D48',
};

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed as T;
  } catch {
    return fallback;
  }
}

/**
 * Automatically upgrades legacy palette accent colors (e.g. old teal #0F766E)
 * when loading existing localStorage data or restoring an older JSON backup.
 */
function migrateStoredLoans(loans: LoanAccount[]): LoanAccount[] {
  return loans.map((loan) => {
    const mappedAccent = loan.accentColor ? LEGACY_ACCENT_MAP[loan.accentColor.toUpperCase()] : undefined;
    if (mappedAccent) {
      return { ...loan, accentColor: mappedAccent };
    }
    return loan;
  });
}

export function useLoanStore() {
  const [loans, setLoans] = useState<LoanAccount[]>(() => {
    const stored = loadFromStorage<LoanAccount[] | null>(STORAGE_KEY_LOANS, null);
    return Array.isArray(stored) ? migrateStoredLoans(stored) : [];
  });

  const [expenses, setExpenses] = useState<LoanExpense[]>(() => {
    const stored = loadFromStorage<LoanExpense[] | null>(STORAGE_KEY_EXPENSES, null);
    return Array.isArray(stored) ? stored : [];
  });

  const [referenceMonth, setReferenceMonth] = useState<string>(() =>
    loadFromStorage<string>(STORAGE_KEY_REF_MONTH, DEFAULT_REFERENCE_MONTH)
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_LOANS, JSON.stringify(loans));
    } catch {
      // Ignore quota errors
    }
  }, [loans]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_EXPENSES, JSON.stringify(expenses));
    } catch {
      // Ignore quota errors
    }
  }, [expenses]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_REF_MONTH, JSON.stringify(referenceMonth));
    } catch {
      // Ignore quota errors
    }
  }, [referenceMonth]);

  const portfolio = useMemo(
    () => summarizePortfolio(loans, expenses, referenceMonth),
    [loans, expenses, referenceMonth]
  );

  const addLoan = useCallback((loan: LoanAccount) => {
    setLoans((prev) => [...prev, loan]);
  }, []);

  const updateLoan = useCallback((updated: LoanAccount) => {
    setLoans((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
  }, []);

  const deleteLoan = useCallback((loanId: string) => {
    setLoans((prev) => prev.filter((l) => l.id !== loanId));
    setExpenses((prev) => prev.filter((e) => e.loanId !== loanId));
  }, []);

  const applyRowOverride = useCallback(
    (
      loanId: string,
      monthKey: string,
      overrides: {
        roi?: number | null;
        emi?: number | null;
        emiScope?: 'ongoing' | 'single';
        prepayment?: number | null;
        reconciledBalance?: number | null;
      }
    ) => {
      setLoans((prev) =>
        prev.map((loan) => {
          if (loan.id !== loanId) return loan;
          const nextRoi = { ...loan.roiChanges };
          const nextDisplayRoi = loan.displayRoiChanges ? { ...loan.displayRoiChanges } : undefined;
          const nextEmi = { ...loan.emiChanges };
          const nextSingleEmi = { ...(loan.singleMonthEmiOverrides || {}) };
          const nextPrepay = { ...loan.prepayments };
          const nextBalances = { ...(loan.balanceOverrides || {}) };

          if (overrides.roi !== undefined) {
            if (overrides.roi === null) {
              delete nextRoi[monthKey];
              if (nextDisplayRoi) delete nextDisplayRoi[monthKey];
            } else {
              nextRoi[monthKey] = Number(overrides.roi.toFixed(2));
              if (nextDisplayRoi) nextDisplayRoi[monthKey] = Number(overrides.roi.toFixed(2));
            }
          }

          if (overrides.emi !== undefined) {
            const scope = overrides.emiScope || 'ongoing';
            if (scope === 'single') {
              if (overrides.emi === null) {
                delete nextSingleEmi[monthKey];
              } else {
                nextSingleEmi[monthKey] = Math.round(overrides.emi);
              }
            } else {
              delete nextSingleEmi[monthKey];
              if (overrides.emi === null) {
                delete nextEmi[monthKey];
              } else {
                nextEmi[monthKey] = Math.round(overrides.emi);
              }
            }
          }

          if (overrides.prepayment !== undefined) {
            if (overrides.prepayment === null || overrides.prepayment <= 0) {
              delete nextPrepay[monthKey];
            } else {
              nextPrepay[monthKey] = Math.round(overrides.prepayment);
            }
          }

          if (overrides.reconciledBalance !== undefined) {
            if (overrides.reconciledBalance === null) {
              delete nextBalances[monthKey];
            } else {
              nextBalances[monthKey] = Math.max(0, Math.round(overrides.reconciledBalance));
            }
          }

          return {
            ...loan,
            roiChanges: nextRoi,
            displayRoiChanges: nextDisplayRoi,
            emiChanges: nextEmi,
            singleMonthEmiOverrides:
              Object.keys(nextSingleEmi).length > 0 ? nextSingleEmi : undefined,
            prepayments: nextPrepay,
            balanceOverrides: Object.keys(nextBalances).length > 0 ? nextBalances : undefined,
          };
        })
      );
    },
    []
  );

  const bulkUpdateRoi = useCallback(
    (selectedLoanIds: string[], effectiveMonth: string, deltaPercent: number) => {
      setLoans((prev) => applyBulkRoiDelta(prev, selectedLoanIds, effectiveMonth, deltaPercent));
    },
    []
  );

  const addExpense = useCallback((expense: LoanExpense) => {
    setExpenses((prev) => [expense, ...prev]);
  }, []);

  const updateExpense = useCallback((updated: LoanExpense) => {
    setExpenses((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
  }, []);

  const deleteExpense = useCallback((expenseId: string) => {
    setExpenses((prev) => prev.filter((e) => e.id !== expenseId));
  }, []);

  const importPortfolio = useCallback(
    (
      incomingLoans: LoanAccount[],
      incomingExpenses: LoanExpense[],
      mode: 'merge' | 'replace',
      incomingReferenceMonth?: string
    ) => {
      const migrated = migrateStoredLoans(incomingLoans);
      if (mode === 'replace') {
        setLoans(migrated);
        setExpenses(incomingExpenses);
        if (incomingReferenceMonth && /^\d{4}-\d{2}$/.test(incomingReferenceMonth)) {
          setReferenceMonth(incomingReferenceMonth);
        }
      } else {
        setLoans((prev) => [...prev, ...migrated]);
        if (incomingExpenses.length > 0) {
          setExpenses((prev) => [...incomingExpenses, ...prev]);
        }
      }
    },
    []
  );

  const clearAllData = useCallback(() => {
    setLoans([]);
    setExpenses([]);
    try {
      localStorage.removeItem('kistbook.advisorChat.v1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const loadDemoPortfolio = useCallback(() => {
    setLoans(DEMO_LOANS);
    setExpenses(DEMO_EXPENSES);
    setReferenceMonth(DEFAULT_REFERENCE_MONTH);
  }, []);

  const exportJsonBackup = useCallback(() => {
    return JSON.stringify(
      {
        app: 'LoanBook',
        appVersion: APP_VERSION,
        version: 2,
        exportedAt: new Date().toISOString(),
        referenceMonth,
        loans,
        expenses,
      },
      null,
      2
    );
  }, [loans, expenses, referenceMonth]);

  return {
    loans,
    expenses,
    referenceMonth,
    setReferenceMonth,
    portfolio,
    addLoan,
    updateLoan,
    deleteLoan,
    applyRowOverride,
    bulkUpdateRoi,
    addExpense,
    updateExpense,
    deleteExpense,
    importPortfolio,
    clearAllData,
    loadDemoPortfolio,
    exportJsonBackup,
  };
}
