import { PortfolioSummary } from '../types/loan';
import { formatINR, formatINRCompact, formatMonthLabel, getOrdinalDay } from './loanEngine';

export type MilestoneResolution = '1K' | '2K' | '4K';
export type MilestoneAspect = '1:1' | '3:4' | '16:9';
export type MilestoneTheme = 'emerald' | 'obsidian' | 'ivory';

export interface MilestoneCardOptions {
  resolution: MilestoneResolution;
  aspect: MilestoneAspect;
  theme: MilestoneTheme;
  customTitle?: string;
}

export function getCanvasDimensions(
  resolution: MilestoneResolution,
  aspect: MilestoneAspect
): { width: number; height: number } {
  const longEdge = resolution === '4K' ? 3840 : resolution === '2K' ? 2048 : 1024;
  if (aspect === '1:1') {
    return { width: longEdge, height: longEdge };
  }
  if (aspect === '3:4') {
    return { width: Math.round(longEdge * 0.75), height: longEdge };
  }
  // 16:9
  return { width: longEdge, height: Math.round((longEdge * 9) / 16) };
}

interface Palette {
  bgStart: string;
  bgEnd: string;
  panel: string;
  panelBorder: string;
  textPrimary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  gold: string;
  barTrack: string;
}

const THEMES: Record<MilestoneTheme, Palette> = {
  emerald: {
    bgStart: '#3B0764',
    bgEnd: '#1E1B4B',
    panel: 'rgba(255, 255, 255, 0.06)',
    panelBorder: 'rgba(196, 181, 253, 0.22)',
    textPrimary: '#F8FAFC',
    textMuted: '#DDD6FE',
    accent: '#A78BFA',
    accentSoft: 'rgba(167, 139, 250, 0.22)',
    gold: '#FBBF24',
    barTrack: 'rgba(255,255,255,0.12)',
  },
  obsidian: {
    bgStart: '#131122',
    bgEnd: '#07060D',
    panel: 'rgba(255, 255, 255, 0.05)',
    panelBorder: 'rgba(167, 139, 250, 0.22)',
    textPrimary: '#F8FAFC',
    textMuted: '#A5A3B8',
    accent: '#8B5CF6',
    accentSoft: 'rgba(139, 92, 246, 0.18)',
    gold: '#FBBF24',
    barTrack: 'rgba(167,139,250,0.18)',
  },
  ivory: {
    bgStart: '#F8F7FC',
    bgEnd: '#EDE9FE',
    panel: 'rgba(255, 255, 255, 0.92)',
    panelBorder: 'rgba(109, 40, 217, 0.18)',
    textPrimary: '#0F172A',
    textMuted: '#475569',
    accent: '#6D28D9',
    accentSoft: 'rgba(109, 40, 217, 0.10)',
    gold: '#D97706',
    barTrack: 'rgba(15, 23, 42, 0.10)',
  },
};

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * 100% Free & Offline HTML5 Canvas generator producing crisp 1K / 2K / 4K
 * Debt-Free Milestone & Portfolio Summary Posters.
 */
export function renderMilestoneCardToCanvas(
  canvas: HTMLCanvasElement,
  portfolio: PortfolioSummary,
  options: MilestoneCardOptions
): void {
  const { width, height } = getCanvasDimensions(options.resolution, options.aspect);
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const p = THEMES[options.theme];
  const minDim = Math.min(width, height);
  const unit = minDim / 1000;
  const pad = Math.round(64 * unit);

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, p.bgStart);
  grad.addColorStop(1, p.bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural radial highlight
  const glow = ctx.createRadialGradient(
    width * 0.85,
    height * 0.15,
    0,
    width * 0.85,
    height * 0.15,
    minDim * 0.7
  );
  glow.addColorStop(0, p.accentSoft);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Subtle grid lines
  ctx.strokeStyle = p.panelBorder;
  ctx.lineWidth = Math.max(1, unit);
  const step = Math.round(120 * unit);
  ctx.globalAlpha = 0.25;
  for (let gx = pad; gx < width; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Header brand line
  ctx.fillStyle = p.accent;
  ctx.font = `700 ${Math.round(24 * unit)}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText('LOANBOOK · PERSONAL DEBT LEDGER', pad, pad + Math.round(26 * unit));

  // Right date stamp
  ctx.textAlign = 'right';
  ctx.fillStyle = p.textMuted;
  ctx.font = `600 ${Math.round(22 * unit)}px "JetBrains Mono", monospace`;
  ctx.fillText(
    `SNAPSHOT · ${formatMonthLabel(portfolio.referenceMonthKey).toUpperCase()}`,
    width - pad,
    pad + Math.round(26 * unit)
  );
  ctx.textAlign = 'left';

  // Main Headline
  const titleText = options.customTitle?.trim() || 'Debt-Free Journey Milestone';
  ctx.fillStyle = p.textPrimary;
  ctx.font = `800 ${Math.round(50 * unit)}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText(titleText, pad, pad + Math.round(92 * unit));

  const paidPct =
    portfolio.totalSanctioned > 0
      ? (portfolio.totalPrincipalPaidToDate / portfolio.totalSanctioned) * 100
      : 0;

  ctx.fillStyle = p.textMuted;
  ctx.font = `500 ${Math.round(22 * unit)}px "DM Sans", system-ui, sans-serif`;
  ctx.fillText(
    `${portfolio.loanSummaries.length} Loan Accounts · ${paidPct.toFixed(1)}% Principal Retired · Target ${portfolio.finalDebtFreeLabel}`,
    pad,
    pad + Math.round(130 * unit)
  );

  // 4 Metric cards
  const isWide = options.aspect === '16:9';
  const cols = isWide ? 4 : 2;
  const gap = Math.round(20 * unit);
  const cardTop = pad + Math.round(160 * unit);
  const cardW = (width - pad * 2 - gap * (cols - 1)) / cols;
  const cardH = Math.round((isWide ? 148 : 126) * unit);

  const metrics = [
    {
      label: 'REMAINING PRINCIPAL',
      value: formatINR(portfolio.totalRemainingBalance),
      sub: `of ${formatINRCompact(portfolio.totalSanctioned)} sanctioned`,
      highlight: false,
    },
    {
      label: 'NET INTEREST SAVED',
      value: formatINR(portfolio.totalInterestSaved, true),
      sub: 'vs. original baseline plan',
      highlight: true,
    },
    {
      label: 'MONTHLY EMI OUTFLOW',
      value: `${formatINR(portfolio.totalMonthlyEmi)}/mo`,
      sub: portfolio.debitGroups
        .map((g) => `${getOrdinalDay(g.debitDay)}: ${formatINR(g.totalEmi)}`)
        .join(' · '),
      highlight: false,
    },
    {
      label: 'DEBT-FREE TARGET',
      value: portfolio.finalDebtFreeLabel,
      sub: `Weighted ROI ${portfolio.weightedAvgRoi.toFixed(2)}%`,
      highlight: false,
    },
  ];

  metrics.forEach((m, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = pad + col * (cardW + gap);
    const y = cardTop + row * (cardH + gap);

    roundRectPath(ctx, x, y, cardW, cardH, Math.round(18 * unit));
    ctx.fillStyle = p.panel;
    ctx.fill();
    ctx.strokeStyle = m.highlight ? p.accent : p.panelBorder;
    ctx.lineWidth = Math.max(1.5, 2 * unit);
    ctx.stroke();

    ctx.fillStyle = p.textMuted;
    ctx.font = `700 ${Math.round(15 * unit)}px "DM Sans", system-ui, sans-serif`;
    ctx.fillText(m.label, x + Math.round(22 * unit), y + Math.round(34 * unit));

    ctx.fillStyle = m.highlight ? p.accent : p.textPrimary;
    ctx.font = `700 ${Math.round(34 * unit)}px "JetBrains Mono", monospace`;
    ctx.fillText(m.value, x + Math.round(22 * unit), y + Math.round(80 * unit));

    ctx.fillStyle = p.textMuted;
    ctx.font = `500 ${Math.round(15 * unit)}px "DM Sans", system-ui, sans-serif`;
    ctx.fillText(m.sub, x + Math.round(22 * unit), y + Math.round(110 * unit));
  });

  // Portfolio progress panel
  const rowsUsed = Math.ceil(metrics.length / cols);
  const progressTop = cardTop + rowsUsed * (cardH + gap) + Math.round(6 * unit);
  const footerReserve = Math.round(48 * unit);
  const progressHeight = Math.max(200 * unit, height - progressTop - pad - footerReserve);

  roundRectPath(ctx, pad, progressTop, width - pad * 2, progressHeight, Math.round(20 * unit));
  ctx.fillStyle = p.panel;
  ctx.fill();
  ctx.strokeStyle = p.panelBorder;
  ctx.lineWidth = Math.max(1.5, 2 * unit);
  ctx.stroke();

  ctx.fillStyle = p.textPrimary;
  ctx.font = `700 ${Math.round(22 * unit)}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText(
    'Account Payoff Progress',
    pad + Math.round(26 * unit),
    progressTop + Math.round(40 * unit)
  );

  // List each loan bar cleanly inside available panel height without any overlap
  const listTop = progressTop + Math.round(64 * unit);
  const listBottom = progressTop + progressHeight - Math.round(18 * unit);
  const availH = Math.max(120 * unit, listBottom - listTop);
  const count = Math.min(6, portfolio.loanSummaries.length);
  const rowH = availH / Math.max(1, count);
  const fontSize = Math.round(Math.min(18 * unit, rowH * 0.34));
  const barH = Math.max(6, Math.round(Math.min(10 * unit, rowH * 0.2)));

  portfolio.loanSummaries.slice(0, 6).forEach((s, idx) => {
    const ry = listTop + idx * rowH;
    const innerX = pad + Math.round(26 * unit);
    const innerW = width - pad * 2 - Math.round(52 * unit);

    ctx.fillStyle = p.textPrimary;
    ctx.font = `600 ${fontSize}px "DM Sans", system-ui, sans-serif`;
    ctx.fillText(
      `${s.loan.name} · ${s.currentRoi.toFixed(2)}% · ${s.payoffLabel}`,
      innerX,
      ry + Math.round(rowH * 0.38)
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = p.textMuted;
    ctx.font = `600 ${Math.round(fontSize * 0.94)}px "JetBrains Mono", monospace`;
    ctx.fillText(
      `${formatINR(s.remainingBalance)} (${s.progressPercent.toFixed(0)}%)`,
      innerX + innerW,
      ry + Math.round(rowH * 0.38)
    );
    ctx.textAlign = 'left';

    const barY = ry + Math.round(rowH * 0.56);
    roundRectPath(ctx, innerX, barY, innerW, barH, barH / 2);
    ctx.fillStyle = p.barTrack;
    ctx.fill();

    const fillW = Math.max(barH, (innerW * Math.min(100, Math.max(2, s.progressPercent))) / 100);
    roundRectPath(ctx, innerX, barY, fillW, barH, barH / 2);
    ctx.fillStyle = idx === 5 ? p.gold : p.accent;
    ctx.fill();
  });

  // Footer (cleanly spaced so left and right never collide)
  const footerY = height - Math.round(32 * unit);
  ctx.fillStyle = p.textMuted;
  ctx.font = `500 ${Math.round(15 * unit)}px "JetBrains Mono", monospace`;
  ctx.fillText(
    `True Cost: ${formatINRCompact(portfolio.totalTrueCostOfBorrowing)} · Charges: ${formatINR(portfolio.totalNetCharges)}`,
    pad,
    footerY
  );
  ctx.textAlign = 'right';
  ctx.fillText(
    `${options.resolution} (${width}×${height}) · Offline`,
    width - pad,
    footerY
  );
  ctx.textAlign = 'left';
}
