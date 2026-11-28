import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Volume2,
  Zap,
} from 'lucide-react';
import { ChatMessage, PortfolioSummary } from '../types/loan';
import {
  buildApiUrl,
  getApiFetchCredentials,
  isStaticHostWithoutApi,
} from '../utils/apiUrl';
import { buildPortfolioPromptContext } from '../utils/loanEngine';
import {
  getCanvasDimensions,
  MilestoneAspect,
  MilestoneResolution,
  MilestoneTheme,
  renderMilestoneCardToCanvas,
} from '../utils/milestoneCanvas';

interface AdvisorViewProps {
  portfolio: PortfolioSummary;
  speech: {
    speak: (text: string, id?: string) => Promise<void>;
    stop: () => void;
    isLoading: boolean;
    isPlaying: boolean;
    activeId: string | null;
    sourceLabel: string | null;
  };
}

const SUGGESTED_PROMPTS = [
  'Which of my active loans should I prepay first with ₹2,00,000?',
  'Explain how my monthly EMI auto-debit dates affect my cashflow.',
  'Should I reduce tenure or reduce EMI after making a lump-sum prepayment?',
  'If RBI cuts repo rate by 0.50%, how much interest do I save across all loans?',
];

export function AdvisorView({ portfolio, speech }: AdvisorViewProps) {
  const [mode, setMode] = useState<'standard' | 'fast'>('standard');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: 'I have your active loan accounts, floating ROIs, debit dates, and logged charges loaded. Ask anything about prepayment priority, EMI step-ups, or RBI repo rate changes.',
      model: 'gemini-4-hydrogen',
      timestamp: Date.now(),
    },
  ]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [needsSessionRefresh, setNeedsSessionRefresh] = useState(false);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  // 1K / 2K / 4K Offline Milestone Card Studio state
  const [resolution, setResolution] = useState<MilestoneResolution>('2K');
  const [aspect, setAspect] = useState<MilestoneAspect>('1:1');
  const [theme, setTheme] = useState<MilestoneTheme>('emerald');
  const [customTitle, setCustomTitle] = useState('Debt-Free Journey Milestone');
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const portfolioContext = useMemo(
    () => buildPortfolioPromptContext(portfolio),
    [portfolio]
  );

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  useEffect(() => {
    if (!previewCanvasRef.current) return;
    // Render crisp preview at 1K for instant live feedback; export renders full chosen 1K/2K/4K
    renderMilestoneCardToCanvas(previewCanvasRef.current, portfolio, {
      resolution: '1K',
      aspect,
      theme,
      customTitle,
    });
  }, [portfolio, aspect, theme, customTitle]);

  const sendMessage = async (promptText: string, isRetry = false) => {
    const trimmed = promptText.trim();
    if (!trimmed || isSending) return;

    const nextHistory = isRetry
      ? messages
      : [
          ...messages,
          {
            id: `user-${Date.now()}`,
            role: 'user' as const,
            text: trimmed,
            timestamp: Date.now(),
          },
        ];

    if (!isRetry) {
      setMessages(nextHistory);
      setInput('');
    }
    setChatError(null);
    setNeedsSessionRefresh(false);
    setLastFailedPrompt(null);

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setLastFailedPrompt(trimmed);
      setChatError(
        'You appear to be offline. Reconnect to the internet to ask the Advisor — all local loan schedules, calculators, and milestone cards still work offline.'
      );
      return;
    }

    if (isStaticHostWithoutApi()) {
      setLastFailedPrompt(trimmed);
      setChatError(
        'AI Advisor proxy is not connected on this GitHub Pages site yet. Add your Cloudflare Worker URL as the VITE_API_BASE_URL repository variable in GitHub and re-run the deploy workflow.'
      );
      return;
    }

    setIsSending(true);

    try {
      const res = await fetch(buildApiUrl('/api/chat'), {
        method: 'POST',
        credentials: getApiFetchCredentials(),
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          mode,
          portfolioContext,
          messages: nextHistory
            .filter((m) => m.id !== 'welcome')
            .map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      const rawText = await res.text();
      const trimmedBody = rawText.trim();
      const looksLikeHtml =
        contentType.includes('text/html') ||
        /^<!doctype\s+html/i.test(trimmedBody) ||
        /^<html[\s>]/i.test(trimmedBody);

      if (looksLikeHtml) {
        if (res.status >= 500) {
          throw new Error(
            'The Advisor service is temporarily busy or restarting. Please wait a few seconds and tap Retry.'
          );
        }
        setNeedsSessionRefresh(true);
        throw new Error(
          'Your preview session expired or the server returned a web page instead of a JSON reply. Tap Refresh App (or reopen in your browser) to reconnect, then tap Retry.'
        );
      }

      let data: { reply?: string; model?: string; error?: string } = {};
      if (trimmedBody) {
        try {
          data = JSON.parse(trimmedBody) as {
            reply?: string;
            model?: string;
            error?: string;
          };
        } catch {
          throw new Error(
            `The Advisor returned an unexpected non-JSON response (HTTP ${res.status}). Please refresh the app and try again.`
          );
        }
      }

      if (!res.ok || !data.reply) {
        throw new Error(data.error || `Advisor request failed (HTTP ${res.status}).`);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `model-${Date.now()}`,
          role: 'model',
          text: data.reply!,
          model: data.model,
          timestamp: Date.now(),
        },
      ]);
    } catch (err) {
      setLastFailedPrompt(trimmed);
      setChatError(
        err instanceof Error
          ? err.message
          : 'Unable to reach Gemini advisor right now. Local calculators and offline milestone cards remain available.'
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleDownloadMilestoneCard = () => {
    const offscreen = document.createElement('canvas');
    renderMilestoneCardToCanvas(offscreen, portfolio, {
      resolution,
      aspect,
      theme,
      customTitle,
    });
    const url = offscreen.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `loanbook-milestone-${resolution.toLowerCase()}-${aspect.replace(':', 'x')}.png`;
    a.click();
  };

  const dims = getCanvasDimensions(resolution, aspect);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
          100% Free-Tier Gemini Chat · Offline-Capable Spoken Briefings &amp; 4K Milestone Poster Studio
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] mt-0.5">
          Loan Advisor &amp; Milestone Studio
        </h1>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Multi-Turn Free-Tier Gemini Loan Advisor */}
        <section className="xl:col-span-7 bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl flex flex-col overflow-hidden">
          <div className="p-4 border-b border-[#E7E5F2] dark:border-[#25213B] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" />
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                Portfolio Strategy Chat
              </h2>
            </div>

            {/* Free-tier model switcher: gemini-4-hydrogen vs gemini-3.1-flash-lite */}
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F1F5F9] dark:bg-[#0B0A14] border border-[#E7E5F2] dark:border-[#25213B]">
              <button
                type="button"
                onClick={() => setMode('standard')}
                className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'standard'
                    ? 'bg-white dark:bg-[#25213B] text-[#6D28D9] dark:text-[#A78BFA]'
                    : 'text-[#64748B]'
                }`}
              >
                Standard Advisor
              </button>
              <button
                type="button"
                onClick={() => setMode('fast')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'fast'
                    ? 'bg-white dark:bg-[#25213B] text-[#6D28D9] dark:text-[#A78BFA]'
                    : 'text-[#64748B]'
                }`}
              >
                <Zap className="w-3 h-3" />
                <span>Fast Q&amp;A</span>
              </button>
            </div>
          </div>

          {/* Scrollable Thread */}
          <div className="p-4 space-y-4 max-h-[420px] min-h-[280px] overflow-y-auto thin-scrollbar">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isSpeakingThis = speech.activeId === msg.id && speech.isPlaying;
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[90%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      isUser
                        ? 'bg-[#6D28D9] text-white'
                        : 'bg-[#F8F7FC] dark:bg-[#0B0A14] border border-[#E7E5F2] dark:border-[#25213B] text-[#0F172A] dark:text-[#F8F7FC]'
                    }`}
                  >
                    {msg.text}
                  </div>
                  {!isUser && (
                    <div className="mt-1.5 flex items-center gap-3 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                      <button
                        type="button"
                        onClick={() => void speech.speak(msg.text, msg.id)}
                        className="inline-flex items-center gap-1 hover:text-[#6D28D9] dark:hover:text-[#A78BFA] cursor-pointer"
                      >
                        {isSpeakingThis ? (
                          <Square className="w-3 h-3 fill-current" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                        <span>{isSpeakingThis ? 'Stop' : 'Read aloud'}</span>
                      </button>
                      {msg.model && <span>· {msg.model}</span>}
                    </div>
                  )}
                </div>
              );
            })}

            {isSending && (
              <div className="flex items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6D28D9]" />
                <span>Analyzing all {portfolio.loanSummaries.length} loans...</span>
              </div>
            )}

            {chatError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-[#FEF2F2] dark:bg-[#450A0A]/40 border border-[#E11D48]/30 text-xs text-[#991B1B] dark:text-[#FCA5A5] flex flex-wrap items-start justify-between gap-3"
              >
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E11D48] dark:text-[#FB7185]" />
                  <p className="leading-relaxed">{chatError}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {needsSessionRefresh && (
                    <button
                      type="button"
                      onClick={() => window.location.reload()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E11D48]/40 bg-white/80 dark:bg-[#131122] text-[11px] font-semibold text-[#991B1B] dark:text-[#FCA5A5] hover:border-[#E11D48] whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Refresh App</span>
                    </button>
                  )}
                  {lastFailedPrompt && (
                    <button
                      type="button"
                      onClick={() => void sendMessage(lastFailedPrompt, true)}
                      disabled={isSending}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E11D48]/40 bg-white/80 dark:bg-[#131122] text-[11px] font-semibold text-[#991B1B] dark:text-[#FCA5A5] hover:border-[#E11D48] whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Retry</span>
                    </button>
                  )}
                </div>
              </div>
            )}
            <div ref={threadEndRef} />
          </div>

          {/* Suggested Prompts */}
          <div className="px-4 py-2.5 border-t border-[#E7E5F2] dark:border-[#25213B] flex items-center gap-2 overflow-x-auto no-scrollbar">
            {SUGGESTED_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void sendMessage(q)}
                disabled={isSending}
                className="px-3 py-1.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-[11px] font-medium text-[#334155] dark:text-[#CBD5E1] hover:border-[#6D28D9] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="p-3 border-t border-[#E7E5F2] dark:border-[#25213B] flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about your loans, prepayments, or ROI strategy..."
              className="flex-1 px-3.5 py-2.5 min-h-[42px] rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm text-[#0F172A] dark:text-[#F8F7FC] focus:outline-none focus:border-[#6D28D9]"
            />
            <button
              type="submit"
              disabled={!input.trim() || isSending}
              aria-label="Send message"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-lg bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Ask</span>
            </button>
          </form>
        </section>

        {/* 100% Free & Offline 1K / 2K / 4K Milestone Card Studio */}
        <section className="xl:col-span-5 bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E7E5F2] dark:border-[#25213B]">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" />
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                4K Milestone Card Studio
              </h2>
            </div>
            <span className="text-[11px] font-medium text-[#059669] dark:text-[#34D399]">
              Free · Offline Canvas
            </span>
          </div>

          {/* Live Preview */}
          <div className="rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] p-2 flex items-center justify-center overflow-hidden">
            <canvas
              ref={previewCanvasRef}
              className="w-full max-h-[300px] object-contain rounded"
            />
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
                Poster Headline
              </label>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                maxLength={44}
                className="w-full px-3 py-2 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-xs font-medium text-[#0F172A] dark:text-[#F8F7FC]"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
                  Resolution
                </p>
                <div className="grid grid-cols-3 gap-1">
                  {(['1K', '2K', '4K'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setResolution(r)}
                      className={`py-1.5 text-[11px] font-mono font-semibold rounded border cursor-pointer ${
                        resolution === r
                          ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                          : 'border-[#E7E5F2] dark:border-[#25213B] text-[#475569] dark:text-[#CBD5E1]'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
                  Aspect
                </p>
                <div className="grid grid-cols-3 gap-1">
                  {(['1:1', '3:4', '16:9'] as const).map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setAspect(a)}
                      className={`py-1.5 text-[11px] font-mono font-semibold rounded border cursor-pointer ${
                        aspect === a
                          ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                          : 'border-[#E7E5F2] dark:border-[#25213B] text-[#475569] dark:text-[#CBD5E1]'
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
                  Theme
                </p>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'emerald', label: 'Violet' },
                      { id: 'obsidian', label: 'Dark' },
                      { id: 'ivory', label: 'Light' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTheme(t.id)}
                      className={`py-1.5 text-[11px] font-semibold rounded border cursor-pointer ${
                        theme === t.id
                          ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                          : 'border-[#E7E5F2] dark:border-[#25213B] text-[#475569] dark:text-[#CBD5E1]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownloadMilestoneCard}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>
                Download {resolution} PNG ({dims.width}×{dims.height})
              </span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
