import React, { useState } from 'react';
import { FileSpreadsheet, Percent, Scale } from 'lucide-react';
import { LoanAccount } from '../types/loan';
import { FyTaxCertificatePanel } from './FyTaxCertificatePanel';
import { PrepayVsInvestPanel } from './PrepayVsInvestPanel';
import { ConversionBreakevenPanel } from './ConversionBreakevenPanel';

interface PlannersViewProps {
  loans: LoanAccount[];
  referenceMonth: string;
}

type PlannerTab = 'fy_tax' | 'prepay_vs_invest' | 'roi_conversion';

const PLANNER_META: Record<PlannerTab, { eyebrow: string; title: string }> = {
  fy_tax: {
    eyebrow: 'Indian Financial Year (Apr–Mar) · Sec 24(b) & 80C',
    title: 'FY Tax & Interest Certificate',
  },
  prepay_vs_invest: {
    eyebrow: 'SIP · Bank FD · PPF Arbitrage vs. Floating Loan ROI',
    title: 'Prepay Loan vs. Invest',
  },
  roi_conversion: {
    eyebrow: 'Bank Rate Conversion Fee & Balance Transfer Break-Even',
    title: 'ROI Conversion Break-Even',
  },
};

export function PlannersView({ loans, referenceMonth }: PlannersViewProps) {
  const [activeTool, setActiveTool] = useState<PlannerTab>('fy_tax');
  const meta = PLANNER_META[activeTool];

  return (
    <div className="space-y-6">
      {/* Header & 3-Tool Segmented Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            {meta.eyebrow}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] mt-0.5">
            {meta.title}
          </h1>
        </div>

        <div
          role="tablist"
          aria-label="Financial planning calculators"
          className="inline-flex rounded-lg bg-[#E7E5F2]/70 dark:bg-[#25213B] p-1 self-start md:self-auto max-w-full overflow-x-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTool === 'fy_tax'}
            data-testid="planner-tab-fy-tax"
            onClick={() => setActiveTool('fy_tax')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTool === 'fy_tax'
                ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F8F7FC] shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8F7FC]'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#6D28D9] shrink-0" />
            <span>FY Tax</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTool === 'prepay_vs_invest'}
            data-testid="planner-tab-prepay-invest"
            onClick={() => setActiveTool('prepay_vs_invest')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTool === 'prepay_vs_invest'
                ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F8F7FC] shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8F7FC]'
            }`}
          >
            <Scale className="w-3.5 h-3.5 text-[#6D28D9] shrink-0" />
            <span>Prepay vs Invest</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTool === 'roi_conversion'}
            data-testid="planner-tab-roi-conversion"
            onClick={() => setActiveTool('roi_conversion')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTool === 'roi_conversion'
                ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F8F7FC] shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8F7FC]'
            }`}
          >
            <Percent className="w-3.5 h-3.5 text-[#6D28D9] shrink-0" />
            <span>ROI Conversion</span>
          </button>
        </div>
      </div>

      {loans.length === 0 ? (
        <div className="bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-8 text-center text-sm text-[#64748B]">
          Add at least one loan account from the Overview tab to run financial planners.
        </div>
      ) : (
        <>
          {activeTool === 'fy_tax' && (
            <FyTaxCertificatePanel loans={loans} referenceMonth={referenceMonth} />
          )}
          {activeTool === 'prepay_vs_invest' && (
            <PrepayVsInvestPanel loans={loans} referenceMonth={referenceMonth} />
          )}
          {activeTool === 'roi_conversion' && (
            <ConversionBreakevenPanel loans={loans} referenceMonth={referenceMonth} />
          )}
        </>
      )}
    </div>
  );
}
