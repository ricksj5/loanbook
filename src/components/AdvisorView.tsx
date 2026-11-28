import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Download,
  History,
  Image as ImageIcon,
  Loader2,
  LogIn,
  LogOut,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { ChatMessage, PortfolioSummary } from '../types/loan';
import { AuthState } from '../hooks/useAuth';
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

interface AdvisorQuotaInfo {
  role: 'owner' | 'user';
  email: string;
  unlimited: boolean;
  limit: number | null;
  used: number;
  remaining: number | null;
  globalRemaining: number | null;
  resetsAt: string;
}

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
  auth: AuthState;
  backLabel?: string;
  onBack?: () => void;
}

const SUGGESTED_PROMPTS = [
  'Which of my active loans should I prepay first with ₹2,00,000?',
  'Explain how my monthly EMI auto-debit dates affect my cashflow.',
  'Should I reduce tenure or reduce EMI after making a lump-sum prepayment?',
  'If RBI cuts repo rate by 0.50%, how much interest do I save across all loans?',
];

const ADVISOR_CHAT_STORAGE_KEY = 'kistbook.advisorChat.v1';
const MAX_STORED_SESSIONS = 20;
const MAX_STORED_MESSAGES = 40;

interface AdvisorSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  mode: 'standard' | 'fast';
  messages: ChatMessage[];
}

interface StoredAdvisorState {
  activeSessionId: string;
  sessions: AdvisorSession[];
  draft: string;
}

function createWelcomeMessage(): ChatMessage {
  return {
    id: 'welcome',
    role: 'model',
    text: 'I have your active loan accounts, floating ROIs, debit dates, and logged charges loaded. Ask anything about prepayment priority, EMI step-ups, or RBI repo rate changes.',
    model: 'gemini-4-hydrogen',
    timestamp: Date.now(),
  };
}

function createNewSession(mode: 'standard' | 'fast' = 'standard'): AdvisorSession {
  const now = Date.now();
  return {
    id: `chat-${now}-${Math.random().toString(36).slice(2, 6)}`,
    title: 'New Chat',
    createdAt: now,
    updatedAt: now,
    mode,
    messages: [createWelcomeMessage()],
  };
}

function deriveSessionTitle(prompt: string): string {
  const cleaned = prompt.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New Chat';
  return cleaned.length > 44 ? `${cleaned.slice(0, 43)}…` : cleaned;
}

function formatSessionTimestamp(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  }
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function sanitizeMessages(rawMessages: unknown): ChatMessage[] {
  if (!Array.isArray(rawMessages)) return [createWelcomeMessage()];
  const valid = rawMessages.filter(
    (m): m is ChatMessage =>
      Boolean(m) &&
      typeof m === 'object' &&
      typeof (m as ChatMessage).id === 'string' &&
      ((m as ChatMessage).role === 'user' || (m as ChatMessage).role === 'model') &&
      typeof (m as ChatMessage).text === 'string'
  );
  return valid.length > 0 ? valid : [createWelcomeMessage()];
}

function trimSessionMessages(messages: ChatMessage[]): ChatMessage[] {
  if (messages.length <= MAX_STORED_MESSAGES) return messages;
  return [messages[0], ...messages.slice(-(MAX_STORED_MESSAGES - 1))];
}

function persistAdvisorState(state: StoredAdvisorState): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmedSessions = state.sessions
      .slice(0, MAX_STORED_SESSIONS)
      .map((s) => ({ ...s, messages: trimSessionMessages(s.messages) }));
    window.localStorage.setItem(
      ADVISOR_CHAT_STORAGE_KEY,
      JSON.stringify({
        activeSessionId: state.activeSessionId,
        sessions: trimmedSessions,
        draft: state.draft,
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function loadSavedAdvisorState(): StoredAdvisorState {
  const initialSession = createNewSession('standard');
  const fallback: StoredAdvisorState = {
    activeSessionId: initialSession.id,
    sessions: [initialSession],
    draft: '',
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(ADVISOR_CHAT_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as {
      activeSessionId?: unknown;
      sessions?: unknown;
      mode?: unknown;
      messages?: unknown;
      draft?: unknown;
    };
    const draft = typeof parsed.draft === 'string' ? parsed.draft : '';

    // Multi-session v2 format
    if (Array.isArray(parsed.sessions) && parsed.sessions.length > 0) {
      const validSessions: AdvisorSession[] = parsed.sessions
        .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === 'object')
        .map((s) => {
          const msgs = sanitizeMessages(s.messages);
          const firstUserMsg = msgs.find((m) => m.role === 'user')?.text;
          const now = Date.now();
          return {
            id: typeof s.id === 'string' && s.id ? s.id : `chat-${now}-${Math.random().toString(36).slice(2, 6)}`,
            title:
              typeof s.title === 'string' && s.title.trim()
                ? s.title.trim()
                : firstUserMsg
                  ? deriveSessionTitle(firstUserMsg)
                  : 'New Chat',
            createdAt: typeof s.createdAt === 'number' ? s.createdAt : now,
            updatedAt: typeof s.updatedAt === 'number' ? s.updatedAt : now,
            mode: s.mode === 'fast' ? 'fast' : 'standard',
            messages: msgs,
          };
        });

      if (validSessions.length > 0) {
        const activeId =
          typeof parsed.activeSessionId === 'string' &&
          validSessions.some((s) => s.id === parsed.activeSessionId)
            ? parsed.activeSessionId
            : validSessions[0].id;
        return { activeSessionId: activeId, sessions: validSessions, draft };
      }
    }

    // Seamless migration from single-thread v1 format
    if (Array.isArray(parsed.messages)) {
      const msgs = sanitizeMessages(parsed.messages);
      const firstUserMsg = msgs.find((m) => m.role === 'user')?.text;
      const now = Date.now();
      const migrated: AdvisorSession = {
        id: `chat-${now}`,
        title: firstUserMsg ? deriveSessionTitle(firstUserMsg) : 'New Chat',
        createdAt: msgs[0]?.timestamp || now,
        updatedAt: msgs[msgs.length - 1]?.timestamp || now,
        mode: parsed.mode === 'fast' ? 'fast' : 'standard',
        messages: msgs,
      };
      return {
        activeSessionId: migrated.id,
        sessions: [migrated],
        draft,
      };
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function AdvisorView({
  portfolio,
  speech,
  auth,
  backLabel,
  onBack,
}: AdvisorViewProps) {
  const initialState = useMemo(() => loadSavedAdvisorState(), []);
  const [sessions, setSessions] = useState<AdvisorSession[]>(initialState.sessions);
  const [activeSessionId, setActiveSessionId] = useState<string>(initialState.activeSessionId);
  const [showHistory, setShowHistory] = useState(false);
  const [input, setInput] = useState(initialState.draft);
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [needsSessionRefresh, setNeedsSessionRefresh] = useState(false);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [quota, setQuota] = useState<AdvisorQuotaInfo | null>(null);
  const threadContainerRef = useRef<HTMLDivElement | null>(null);

  // 1K / 2K / 4K Offline Milestone Card Studio state
  const [resolution, setResolution] = useState<MilestoneResolution>('2K');
  const [aspect, setAspect] = useState<MilestoneAspect>('1:1');
  const [theme, setTheme] = useState<MilestoneTheme>('emerald');
  const [customTitle, setCustomTitle] = useState('Debt-Free Journey Milestone');
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || sessions[0],
    [sessions, activeSessionId]
  );

  const mode = activeSession.mode;
  const messages = activeSession.messages;
  const savedChatsCount = useMemo(
    () => sessions.filter((s) => s.messages.some((m) => m.role === 'user')).length,
    [sessions]
  );

  const portfolioContext = useMemo(
    () => buildPortfolioPromptContext(portfolio),
    [portfolio]
  );

  // Persist all chat sessions, active selection, and draft across tab switches & reloads
  useEffect(() => {
    persistAdvisorState({ activeSessionId, sessions, draft: input });
  }, [activeSessionId, sessions, input]);

  // Fetch signed-in user's daily quota status (Unlimited for Owner vs 5/day for Public)
  useEffect(() => {
    let cancelled = false;
    if (!auth.user || isStaticHostWithoutApi()) {
      setQuota(null);
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    (async () => {
      try {
        const idToken = await auth.getIdToken();
        if (!idToken || cancelled) return;
        const res = await fetch(buildApiUrl('/api/quota'), {
          method: 'GET',
          credentials: getApiFetchCredentials(),
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
        });
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) return;
        const data = (await res.json()) as { quota?: AdvisorQuotaInfo };
        if (!cancelled && data.quota) {
          setQuota(data.quota);
        }
      } catch {
        // Non-blocking quota prefetch
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [auth.user, auth.getIdToken]);

  useEffect(() => {
    const container = threadContainerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [activeSessionId, messages.length, isSending]);

  const setMode = (nextMode: 'standard' | 'fast') => {
    setSessions((prev) =>
      prev.map((s) => (s.id === activeSession.id ? { ...s, mode: nextMode } : s))
    );
  };

  const handleNewChat = () => {
    if (isSending) return;
    speech.stop();
    setChatError(null);
    setNeedsSessionRefresh(false);
    setLastFailedPrompt(null);
    setShowHistory(false);

    // If an empty "New Chat" already exists, switch to it instead of duplicating empty chats
    const existingEmpty = sessions.find((s) => !s.messages.some((m) => m.role === 'user'));
    if (existingEmpty) {
      setActiveSessionId(existingEmpty.id);
      return;
    }

    const fresh = createNewSession(mode);
    setSessions((prev) => [fresh, ...prev].slice(0, MAX_STORED_SESSIONS));
    setActiveSessionId(fresh.id);
  };

  const handleSelectSession = (sessionId: string) => {
    if (sessionId === activeSession.id) {
      setShowHistory(false);
      return;
    }
    speech.stop();
    setActiveSessionId(sessionId);
    setChatError(null);
    setNeedsSessionRefresh(false);
    setLastFailedPrompt(null);
    setShowHistory(false);
  };

  const handleDeleteSession = (sessionId: string) => {
    speech.stop();
    setChatError(null);
    setNeedsSessionRefresh(false);
    setLastFailedPrompt(null);

    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== sessionId);
      if (remaining.length === 0) {
        const fresh = createNewSession(mode);
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (sessionId === activeSession.id) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleClearAllChats = () => {
    if (isSending) return;
    speech.stop();
    const fresh = createNewSession(mode);
    setSessions([fresh]);
    setActiveSessionId(fresh.id);
    setInput('');
    setChatError(null);
    setNeedsSessionRefresh(false);
    setLastFailedPrompt(null);
    setShowHistory(false);
    try {
      window.localStorage.removeItem(ADVISOR_CHAT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  };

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

    const targetSessionId = activeSession.id;
    const targetMode = activeSession.mode;
    const now = Date.now();
    const nextHistory = isRetry
      ? activeSession.messages
      : [
          ...activeSession.messages,
          {
            id: `user-${now}`,
            role: 'user' as const,
            text: trimmed,
            timestamp: now,
          },
        ];

    const hasPriorUserMessage = activeSession.messages.some((m) => m.role === 'user');
    const nextTitle =
      !hasPriorUserMessage || activeSession.title === 'New Chat'
        ? deriveSessionTitle(trimmed)
        : activeSession.title;

    if (!isRetry) {
      setSessions((prev) => {
        const updated = prev.map((s) =>
          s.id === targetSessionId
            ? { ...s, title: nextTitle, updatedAt: now, messages: nextHistory }
            : s
        );
        return updated.sort((a, b) => b.updatedAt - a.updatedAt);
      });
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

    if (!auth.user) {
      setLastFailedPrompt(trimmed);
      setChatError('Please sign in with Google to use the AI Advisor.');
      return;
    }

    setIsSending(true);

    try {
      const executeChatRequest = async (forceRefreshToken: boolean) => {
        const idToken = await auth.getIdToken(forceRefreshToken);
        if (!idToken) {
          throw new Error('Your Google sign-in expired. Please sign in again.');
        }
        return fetch(buildApiUrl('/api/chat'), {
          method: 'POST',
          credentials: getApiFetchCredentials(),
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            mode: quota && !quota.unlimited ? 'fast' : targetMode,
            portfolioContext,
            messages: nextHistory
              .filter((m) => m.id !== 'welcome')
              .map((m) => ({ role: m.role, text: m.text })),
          }),
        });
      };

      let res = await executeChatRequest(false);
      if (res.status === 401) {
        res = await executeChatRequest(true);
      }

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

      let data: {
        reply?: string;
        model?: string;
        error?: string;
        quota?: AdvisorQuotaInfo;
      } = {};
      if (trimmedBody) {
        try {
          data = JSON.parse(trimmedBody) as {
            reply?: string;
            model?: string;
            error?: string;
            quota?: AdvisorQuotaInfo;
          };
        } catch {
          throw new Error(
            `The Advisor returned an unexpected non-JSON response (HTTP ${res.status}). Please refresh the app and try again.`
          );
        }
      }

      if (data.quota) {
        setQuota(data.quota);
      }

      if (!res.ok || !data.reply) {
        throw new Error(data.error || `Advisor request failed (HTTP ${res.status}).`);
      }

      const replyNow = Date.now();
      const replyMessage: ChatMessage = {
        id: `model-${replyNow}`,
        role: 'model',
        text: data.reply!,
        model: data.model,
        timestamp: replyNow,
      };
      const updatedThread = [...nextHistory, replyMessage];

      // Persist directly against latest localStorage state so replies survive tab switches
      const latestSaved = loadSavedAdvisorState();
      const mergedSessions = latestSaved.sessions
        .map((s) =>
          s.id === targetSessionId
            ? { ...s, title: nextTitle, updatedAt: replyNow, messages: updatedThread }
            : s
        )
        .sort((a, b) => b.updatedAt - a.updatedAt);
      persistAdvisorState({
        activeSessionId: latestSaved.activeSessionId,
        sessions: mergedSessions,
        draft: latestSaved.draft,
      });

      setSessions((prev) =>
        prev
          .map((s) =>
            s.id === targetSessionId
              ? { ...s, title: nextTitle, updatedAt: replyNow, messages: updatedThread }
              : s
          )
          .sort((a, b) => b.updatedAt - a.updatedAt)
      );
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            100% Free-Tier Gemini Chat · Offline-Capable Spoken Briefings &amp; 4K Milestone Poster Studio
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8F7FC] mt-0.5">
            Loan Advisor &amp; Milestone Studio
          </h1>
        </div>

        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-white dark:bg-[#131122] text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] hover:border-[#6D28D9] hover:text-[#6D28D9] dark:hover:text-[#A78BFA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to {backLabel || 'Overview'}</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Multi-Turn Free-Tier Gemini Loan Advisor */}
        <section className="xl:col-span-7 bg-white dark:bg-[#131122] border border-[#E7E5F2] dark:border-[#25213B] rounded-xl flex flex-col overflow-hidden">
          <div className="p-4 border-b border-[#E7E5F2] dark:border-[#25213B] space-y-3">
            {/* Header Row 1: Title + History & New Chat controls */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0" />
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8F7FC] truncate">
                  Portfolio Strategy Chat
                </h2>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowHistory((open) => !open)}
                  aria-expanded={showHistory}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                    showHistory
                      ? 'bg-[#F5F3FF] dark:bg-[#6D28D9]/20 border-[#6D28D9]/40 text-[#6D28D9] dark:text-[#A78BFA]'
                      : 'border-[#E7E5F2] dark:border-[#25213B] text-[#475569] dark:text-[#CBD5E1] hover:border-[#6D28D9]/50'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  <span>
                    History{savedChatsCount > 0 ? ` (${savedChatsCount})` : ''}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleNewChat}
                  disabled={isSending}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-[#6D28D9] text-white hover:bg-[#5B21B6] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Chat</span>
                </button>
              </div>
            </div>

            {/* Header Row 2: Account & Daily Quota Bar (when signed in) */}
            {auth.user && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E7E5F2]/70 dark:border-[#25213B]/70">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] font-medium text-[#475569] dark:text-[#CBD5E1] truncate max-w-[180px] sm:max-w-[240px]">
                    {auth.user.email}
                  </span>
                  {quota && (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold whitespace-nowrap ${
                        quota.unlimited
                          ? 'bg-[#ECFDF5] dark:bg-[#064E3B]/40 text-[#047857] dark:text-[#34D399]'
                          : (quota.remaining ?? 0) > 0
                            ? 'bg-[#F5F3FF] dark:bg-[#6D28D9]/20 text-[#6D28D9] dark:text-[#A78BFA]'
                            : 'bg-[#FEF2F2] dark:bg-[#450A0A]/40 text-[#BE123C] dark:text-[#FCA5A5]'
                      }`}
                    >
                      {quota.unlimited
                        ? 'Unlimited · Owner'
                        : `${quota.remaining ?? 0}/${quota.limit ?? 5} left today`}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setQuota(null);
                    void auth.signOut();
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8] hover:text-[#E11D48] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Sign out</span>
                </button>
              </div>
            )}

            {/* Header Row 3: Active chat label + Model switcher */}
            {auth.user && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] truncate min-w-0 flex-1">
                  {activeSession.title}
                </p>

                {quota && !quota.unlimited ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F1F5F9] dark:bg-[#0B0A14] border border-[#E7E5F2] dark:border-[#25213B] text-[11px] font-semibold text-[#6D28D9] dark:text-[#A78BFA] whitespace-nowrap shrink-0">
                    <Zap className="w-3 h-3" />
                    <span>Fast Q&amp;A (Free)</span>
                  </span>
                ) : (
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F1F5F9] dark:bg-[#0B0A14] border border-[#E7E5F2] dark:border-[#25213B] shrink-0">
                    <button
                      type="button"
                      onClick={() => setMode('standard')}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        mode === 'fast'
                          ? 'bg-white dark:bg-[#25213B] text-[#6D28D9] dark:text-[#A78BFA]'
                          : 'text-[#64748B]'
                      }`}
                    >
                      <Zap className="w-3 h-3" />
                      <span>Fast Q&amp;A</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Collapsible Multi-Chat History Panel */}
          {showHistory && (
            <div className="border-b border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 px-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                  Saved Chats ({sessions.length}/{MAX_STORED_SESSIONS})
                </p>
                <div className="flex items-center gap-2">
                  {savedChatsCount > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAllChats}
                      disabled={isSending}
                      className="text-[11px] font-semibold text-[#E11D48] hover:underline cursor-pointer disabled:opacity-40"
                    >
                      Clear all
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowHistory(false)}
                    aria-label="Close chat history"
                    className="p-1 rounded text-[#64748B] hover:text-[#0F172A] dark:hover:text-[#F8F7FC] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="max-h-[210px] overflow-y-auto thin-scrollbar space-y-1.5">
                {sessions.map((session) => {
                  const isActive = session.id === activeSession.id;
                  const userTurns = session.messages.filter((m) => m.role === 'user').length;
                  return (
                    <div
                      key={session.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                        isActive
                          ? 'bg-white dark:bg-[#131122] border-[#6D28D9]/50'
                          : 'bg-white/60 dark:bg-[#131122]/60 border-[#E7E5F2] dark:border-[#25213B] hover:border-[#6D28D9]/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectSession(session.id)}
                        className="flex items-start gap-2 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <MessageSquare
                          className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                            isActive
                              ? 'text-[#6D28D9] dark:text-[#A78BFA]'
                              : 'text-[#94A3B8]'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-xs font-semibold truncate ${
                              isActive
                                ? 'text-[#6D28D9] dark:text-[#A78BFA]'
                                : 'text-[#0F172A] dark:text-[#F8F7FC]'
                            }`}
                          >
                            {session.title}
                          </p>
                          <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                            {userTurns === 0
                              ? 'No messages yet'
                              : `${userTurns} ${userTurns === 1 ? 'question' : 'questions'}`}
                            {' · '}
                            {formatSessionTimestamp(session.updatedAt)}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteSession(session.id)}
                        disabled={isSending && isActive}
                        aria-label={`Delete chat ${session.title}`}
                        title="Delete chat"
                        className="p-1.5 rounded-md text-[#94A3B8] hover:text-[#E11D48] hover:bg-[#FEF2F2] dark:hover:bg-[#450A0A]/40 transition-colors shrink-0 cursor-pointer disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Scrollable Thread */}
          <div
            ref={threadContainerRef}
            className="p-4 space-y-4 max-h-[420px] min-h-[280px] overflow-y-auto thin-scrollbar"
          >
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
          </div>

          {/* Sign-In Gate vs Authenticated Chat Input */}
          {!auth.user ? (
            <div className="p-5 border-t border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] space-y-3">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-xs font-bold text-[#0F172A] dark:text-[#F8F7FC]">
                    Sign in with Google to ask the AI Advisor
                  </p>
                  <p className="text-[11px] leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                    Includes 5 free questions per day to protect shared AI capacity. Your loan accounts and schedules always remain 100% private on your device.
                  </p>
                </div>
              </div>

              {auth.authError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-lg bg-[#FEF2F2] dark:bg-[#450A0A]/40 border border-[#E11D48]/30 text-[11px] text-[#991B1B] dark:text-[#FCA5A5] leading-relaxed"
                >
                  {auth.authError}
                </div>
              )}

              <button
                type="button"
                onClick={() => void auth.signInWithGoogle()}
                disabled={auth.loading || auth.isSigningIn}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                {auth.isSigningIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogIn className="w-4 h-4" />
                )}
                <span>{auth.isSigningIn ? 'Signing in...' : 'Continue with Google'}</span>
              </button>
            </div>
          ) : (
            <>
              {/* Suggested Prompts */}
              <div className="px-4 py-2.5 border-t border-[#E7E5F2] dark:border-[#25213B] flex items-center gap-2 overflow-x-auto no-scrollbar">
                {SUGGESTED_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendMessage(q)}
                    disabled={
                      isSending || Boolean(quota && !quota.unlimited && (quota.remaining ?? 0) <= 0)
                    }
                    className="px-3 py-1.5 rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-[11px] font-medium text-[#334155] dark:text-[#CBD5E1] hover:border-[#6D28D9] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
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
                  disabled={Boolean(quota && !quota.unlimited && (quota.remaining ?? 0) <= 0)}
                  placeholder={
                    quota && !quota.unlimited && (quota.remaining ?? 0) <= 0
                      ? 'Daily limit reached — resets at midnight UTC'
                      : 'Ask about your loans, prepayments, or ROI strategy...'
                  }
                  className="flex-1 px-3.5 py-2.5 min-h-[42px] rounded-lg border border-[#E7E5F2] dark:border-[#25213B] bg-[#F8F7FC] dark:bg-[#0B0A14] text-sm text-[#0F172A] dark:text-[#F8F7FC] focus:outline-none focus:border-[#6D28D9] disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={
                    !input.trim() ||
                    isSending ||
                    Boolean(quota && !quota.unlimited && (quota.remaining ?? 0) <= 0)
                  }
                  aria-label="Send message"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-lg bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Ask</span>
                </button>
              </form>
            </>
          )}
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
