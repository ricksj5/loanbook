# Changelog

All notable changes to **LoanBook** are documented in this file.

## [1.1.0] - 2026-11-23
### Added
- **Dedicated Settings Tab**: Added a top-level **Settings** view accessible from both desktop sidebar and mobile navigation.
- **Centralized Preferences & Device Tools**: Grouped Theme Mode (Light/Dark), Default Snapshot Month, PWA Install status, on-device storage telemetry summary, JSON Backup & Restore, Excel/CSV/Google Sheets import, Sample Demo loader, Clear All Data, and App Version & Release History inside Settings.

### Changed
- Streamlined the **Charges** tab (`Loan Charges & True Cost`) to focus strictly on fees, credit reversals, and per-loan True Cost of Borrowing.

## [1.0.0] - 2026-11-23
### Added
- **Clean Public-Ready Onboarding**: New visitors start with an empty local-first ledger with options to **Restore JSON Backup**, **Add First Loan**, **Import Excel/CSV**, or **Try Sample Demo** (3 anonymous sample loans).
- **App Versioning**: Added semantic versioning (`v1.0.0`), `CHANGELOG.md`, JSON backup `appVersion` tagging, and an in-app **Version & Release History** panel under Charges & Data Tools.
- **Financial Planners Suite**:
  - Indian Financial Year (Apr–Mar) Tax & Interest Certificate with Section 24(b) & 80C tracking and CSV export.
  - Prepay Loan vs. Invest (Equity SIP / Bank FD / PPF) post-tax arbitrage comparator.
  - ROI Conversion Fee & Balance Transfer Break-Even calculator.
- **Amortization & Reconciliation Engine**: Progress rings per loan, Snapshot Month switcher, single-month EMI override, bank statement balance reconciliation pin, Reduce Tenure vs. Reduce EMI simulator, and Multi-Loan Avalanche/Snowball Rollover Planner.
- **Advisor & Offline 4K Milestone Studio**: Free-tier Gemini Advisor chat with structured error handling + retry, voice briefings with offline Web Speech fallback, and 1K/2K/4K PNG Milestone Card Studio.

### Changed
- Rebranded app, PWA manifest, icons, exports, and prompts to **LoanBook** with a **Royal Violet & Midnight Indigo** light/dark palette.
- Enabled `useCredentials: true` on the PWA manifest link and regenerated 192px/512px/maskable PNG icons for Android Chrome installability.

### Removed
- Permanently removed all personal preloaded loan accounts and personal charges from the application source bundle.
