export const APP_VERSION = '1.1.0';
export const APP_RELEASE_DATE = '2026-11-23';

export interface ReleaseNote {
  version: string;
  date: string;
  title: string;
  highlights: string[];
}

export const RELEASE_HISTORY: ReleaseNote[] = [
  {
    version: '1.1.0',
    date: '2026-11-23',
    title: 'Dedicated Settings Tab & Workspace Cleanup',
    highlights: [
      'Added a dedicated Settings tab across desktop sidebar and mobile bottom navigation.',
      'Moved JSON Backup & Restore, Excel/CSV & Google Sheets import, Sample Demo loader, Clear All Data, Theme selector, Snapshot Month control, PWA installation status, and Release History into Settings.',
      'Streamlined the Charges tab to focus exclusively on loan fees, reversals, and True Cost of Borrowing.',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-11-23',
    title: 'LoanBook Public Release',
    highlights: [
      'Clean local-first start with zero preloaded personal data and optional 3-loan anonymous Demo Mode.',
      'Royal Violet & Midnight Indigo Light/Dark theme with refreshed Android & iOS PWA icons.',
      'Full JSON Backup & Restore (loans, charges, and snapshot month) plus Excel/CSV import.',
      'Financial Planners suite: FY Tax & Interest Certificate (Sec 24(b)/80C), Prepay vs. Invest Arbitrage, and ROI Conversion Break-Even.',
      'PWA installability fix (credentialed manifest) and structured Gemini Advisor error handling.',
    ],
  },
];
