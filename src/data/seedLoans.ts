import { LoanAccount, LoanExpense } from '../types/loan';

export function getCurrentCalendarMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export const DEFAULT_REFERENCE_MONTH = '2026-11';

/**
 * Anonymous sample portfolio used ONLY when a user clicks "Try Sample Demo"
 * (and by automated calculation unit tests). New users always start with an empty ledger.
 */
export const DEMO_LOANS: LoanAccount[] = [
  {
    id: 'demo-home-loan',
    accountNumber: 'DEMO-HL-001',
    name: 'Sample Home Loan ₹25L',
    shortName: 'Home ₹25L',
    category: 'Home Loan',
    lender: 'Sample Bank',
    debitDay: 10,
    principal: 2500000,
    initialRoi: 8.25,
    originalTenureMonths: 240,
    preEmiMonth: '2022-12',
    preEmiAmount: 8400,
    startMonth: '2023-01',
    roiChanges: {
      '2023-01': 8.25,
      '2024-06': 8.5,
      '2025-08': 8.0,
      '2026-11': 7.75,
    },
    emiChanges: {
      '2023-01': 21300,
      '2025-01': 22500,
    },
    prepayments: {
      '2024-12': 150000,
    },
    accentColor: '#6D28D9',
    notes: 'Sample 20-year floating home loan with a ₹1.50 L prepayment and step-up EMI.',
  },
  {
    id: 'demo-topup-loan',
    accountNumber: 'DEMO-TU-002',
    name: 'Sample Top-Up Loan ₹4L',
    shortName: 'Top-Up ₹4L',
    category: 'Home Top-Up',
    lender: 'Sample Bank',
    debitDay: 5,
    principal: 400000,
    initialRoi: 8.85,
    originalTenureMonths: 120,
    preEmiMonth: '2024-03',
    preEmiAmount: 1950,
    startMonth: '2024-04',
    interestOnlyMonths: ['2024-04', '2024-05'],
    roiChanges: {
      '2024-04': 8.85,
      '2025-08': 8.4,
      '2026-11': 8.15,
    },
    emiChanges: {
      '2024-04': 5100,
    },
    prepayments: {},
    accentColor: '#4F46E5',
    notes: 'Sample 10-year home top-up loan with 2 interest-only moratorium months.',
  },
  {
    id: 'demo-car-loan',
    accountNumber: 'DEMO-CL-003',
    name: 'Sample Car Loan ₹6L',
    shortName: 'Car ₹6L',
    category: 'Car Loan',
    lender: 'Sample Bank',
    debitDay: 20,
    principal: 600000,
    initialRoi: 8.6,
    originalTenureMonths: 60,
    preEmiMonth: '2024-12',
    preEmiAmount: 0,
    startMonth: '2025-01',
    roiChanges: {
      '2025-01': 8.6,
    },
    emiChanges: {
      '2025-01': 12350,
    },
    prepayments: {},
    accentColor: '#E11D48',
    notes: 'Sample 5-year fixed-rate auto loan debited on the 20th of each month.',
  },
];

export const DEMO_EXPENSES: LoanExpense[] = [
  {
    id: 'demo-exp-1',
    loanId: 'demo-home-loan',
    date: '2023-01',
    title: 'Home Loan Processing Fee (incl. GST)',
    amount: 5900,
    category: 'Loan Fee',
  },
  {
    id: 'demo-exp-2',
    loanId: 'demo-home-loan',
    date: '2025-08',
    title: 'ROI Conversion Fee',
    amount: 3540,
    category: 'Conversion Fee',
  },
  {
    id: 'demo-exp-3',
    loanId: 'demo-topup-loan',
    date: '2024-04',
    title: 'MODT & Stamp Duty',
    amount: 2400,
    category: 'Stamp Duty',
  },
  {
    id: 'demo-exp-4',
    loanId: 'demo-car-loan',
    date: '2025-02',
    title: 'Processing Fee Cashback Credit',
    amount: -1000,
    category: 'EMI Reverse',
  },
];
