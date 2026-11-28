import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const distDir = path.resolve(__dirname, 'dist');
const isProd =
  process.env.NODE_ENV === 'production' ||
  (process.env.npm_lifecycle_event === 'start' && fs.existsSync(path.join(distDir, 'index.html')));

const PLACEHOLDER_KEYS = new Set([
  'MY_GEMINI_API_KEY',
  'YOUR_GEMINI_API_KEY',
  'YOUR_API_KEY',
  'GEMINI_API_KEY',
]);

function getSanitizedApiKey(): string | null {
  const raw = process.env.GEMINI_API_KEY;
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^["']|["']$/g, '');
  if (!cleaned || PLACEHOLDER_KEYS.has(cleaned.toUpperCase())) {
    return null;
  }
  return cleaned;
}

function getAIClient(apiVersion?: string): GoogleGenAI | null {
  const apiKey = getSanitizedApiKey();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface ParsedGeminiError {
  httpStatus: number;
  code: string;
  message: string;
  retryable: boolean;
}

function parseGeminiError(err: unknown): ParsedGeminiError {
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  const numericStatus =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : undefined;

  let extractedMessage = rawMessage;
  let extractedCode = numericStatus;
  let extractedStatusText = '';
  let extractedReason = '';

  // @google/genai ApiError often embeds JSON payload inside err.message
  const jsonStart = rawMessage.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(rawMessage.slice(jsonStart)) as {
        error?: {
          code?: number;
          message?: string;
          status?: string;
          details?: Array<{ reason?: string }>;
        };
      };
      if (parsed?.error) {
        extractedCode = parsed.error.code ?? extractedCode;
        extractedMessage = parsed.error.message || extractedMessage;
        extractedStatusText = parsed.error.status || '';
        extractedReason =
          parsed.error.details?.find((d) => typeof d?.reason === 'string')?.reason || '';
      }
    } catch {
      // Keep rawMessage fallback
    }
  }

  const combined = `${extractedReason} ${extractedStatusText} ${extractedMessage}`.toUpperCase();

  if (
    extractedReason === 'API_KEY_INVALID' ||
    combined.includes('API_KEY_INVALID') ||
    combined.includes('API KEY NOT VALID') ||
    extractedCode === 403 ||
    combined.includes('PERMISSION_DENIED')
  ) {
    return {
      httpStatus: 401,
      code: 'API_KEY_INVALID',
      message:
        'Your Gemini API key is invalid or lacks permission. Please verify or select a valid API key in the Settings > Secrets panel, then try again. All local loan calculators and charts remain fully functional.',
      retryable: false,
    };
  }

  if (extractedCode === 429 || combined.includes('RESOURCE_EXHAUSTED')) {
    return {
      httpStatus: 429,
      code: 'RESOURCE_EXHAUSTED',
      message:
        'Gemini API quota or rate limit reached. Please wait a moment and retry, or select a billing-enabled API key in the Settings > Secrets panel.',
      retryable: true,
    };
  }

  if (extractedCode === 404 || combined.includes('NOT_FOUND')) {
    return {
      httpStatus: 502,
      code: 'MODEL_NOT_FOUND',
      message: 'The configured Gemini model could not be reached. Please try again shortly.',
      retryable: false,
    };
  }

  if (extractedCode === 500 || extractedCode === 503 || combined.includes('UNAVAILABLE')) {
    return {
      httpStatus: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Gemini is temporarily busy. Please try again in a few seconds.',
      retryable: true,
    };
  }

  return {
    httpStatus: 502,
    code: 'UPSTREAM_ERROR',
    message: extractedMessage || 'Failed to reach Gemini advisor. Please try again.',
    retryable: false,
  };
}

async function withBackoffRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      const info = parseGeminiError(err);
      if (!info.retryable || attempt >= maxRetries) {
        throw err;
      }
      const delayMs = 400 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (_req, res) => {
    const hasKey = Boolean(getSanitizedApiKey());
    res.json({ ok: true, aiConfigured: hasKey });
  });

  // Multi-turn loan advisor chat using 100% free-tier models only:
  // - Standard: gemini-4-hydrogen (no temperature/topP/topK/thinkingBudget)
  // - Fast: gemini-3.1-flash-lite
  app.post('/api/chat', async (req, res) => {
    try {
      const ai = getAIClient();
      if (!ai) {
        return res.status(503).json({
          code: 'API_KEY_MISSING',
          error:
            'Gemini API key is not configured. Select a valid API key in the Settings > Secrets panel to enable the AI advisor. All offline calculators and charts continue to work normally.',
        });
      }

      const { messages, portfolioContext, mode } = req.body as {
        messages?: Array<{ role: 'user' | 'model'; text: string }>;
        portfolioContext?: string;
        mode?: 'standard' | 'fast';
      };

      if (!Array.isArray(messages) || messages.length === 0) {
        return res.status(400).json({ error: 'At least one message is required.' });
      }

      const candidateModels =
        mode === 'fast'
          ? ['gemini-3.1-flash-lite']
          : ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];

      const systemInstruction = `You are LoanBook Advisor, a concise, practical Indian personal loan strategist helping the user manage their home, top-up, personal, and car loans in Indian Rupees (INR).
Rules:
- Ground every recommendation in the user's exact loan accounts, ROI, remaining balance, EMI, auto-debit dates, and charges provided below.
- Format Indian currency cleanly using ₹ and Indian numbering (Lakhs/Crores, e.g., ₹13,24,838 or ₹13.25 L).
- Prioritize highest-ROI loans first for prepayment (avalanche method) while noting tenure vs. EMI tradeoffs.
- Keep responses crisp, structured with short bullet points, and directly actionable. Avoid filler or generic disclaimers.

LIVE PORTFOLIO SNAPSHOT:
${portfolioContext || 'No portfolio context supplied.'}`;

      const contents = messages.slice(-16).map((m) => ({
        role: m.role === 'model' ? 'model' : 'user',
        parts: [{ text: String(m.text || '').slice(0, 4000) }],
      }));

      let response;
      let usedModel = candidateModels[0];
      let lastErr: unknown = null;
      for (const candidateModel of candidateModels) {
        try {
          usedModel = candidateModel;
          response = await withBackoffRetry(() =>
            ai.models.generateContent({
              model: candidateModel,
              contents,
              config: {
                systemInstruction,
              },
            })
          );
          break;
        } catch (err: unknown) {
          lastErr = err;
          const parsed = parseGeminiError(err);
          if (parsed.code === 'API_KEY_INVALID' || parsed.code === 'RESOURCE_EXHAUSTED') {
            throw err;
          }
        }
      }

      if (!response) {
        throw lastErr || new Error('Advisor request failed across configured models.');
      }

      const reply = response.text?.trim();
      if (!reply) {
        return res.status(502).json({ error: 'The advisor returned an empty response. Please try again.' });
      }

      return res.json({ reply, model: usedModel });
    } catch (err: unknown) {
      const parsed = parseGeminiError(err);
      console.warn(`[/api/chat] ${parsed.code} (${parsed.httpStatus})`);
      return res.status(parsed.httpStatus).json({ code: parsed.code, error: parsed.message });
    }
  });

  // Free-tier Text-to-Speech using gemini-3.8-flash-lite-tts on v1beta (unary returns complete WAV audio/wav)
  app.post('/api/tts', async (req, res) => {
    try {
      const ai = getAIClient('v1beta');
      if (!ai) {
        return res.status(503).json({
          code: 'API_KEY_MISSING',
          error: 'Gemini API key is not configured on the server. Falling back to device voice.',
        });
      }

      const { text, voiceName } = req.body as { text?: string; voiceName?: string };
      const cleanedText = String(text || '').trim().slice(0, 1800);
      if (!cleanedText) {
        return res.status(400).json({ error: 'Text is required for speech synthesis.' });
      }

      const ttsModels = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
      let response;
      let lastErr: unknown = null;
      for (const model of ttsModels) {
        try {
          response = await withBackoffRetry(() =>
            ai.models.generateContent({
              model,
              contents: [
                {
                  role: 'user',
                  parts: [{ text: cleanedText }],
                },
              ],
              config: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: {
                      voiceName: voiceName || 'Kore',
                    },
                  },
                },
              },
            })
          );
          break;
        } catch (err: unknown) {
          lastErr = err;
          const parsed = parseGeminiError(err);
          if (parsed.code === 'API_KEY_INVALID' || parsed.code === 'RESOURCE_EXHAUSTED') {
            throw err;
          }
        }
      }

      if (!response) {
        throw lastErr || new Error('TTS synthesis failed across configured models.');
      }

      const parts = response.candidates?.[0]?.content?.parts || [];
      const inlineData = parts.find((p) => p.inlineData?.data)?.inlineData;
      if (!inlineData?.data) {
        return res.status(502).json({
          code: 'EMPTY_AUDIO',
          error: 'No audio returned from speech synthesizer.',
        });
      }

      return res.json({
        audioBase64: inlineData.data,
        mimeType: inlineData.mimeType || 'audio/wav',
      });
    } catch (err: unknown) {
      const parsed = parseGeminiError(err);
      console.warn(`[/api/tts] ${parsed.code} (${parsed.httpStatus})`);
      return res.status(parsed.httpStatus).json({ code: parsed.code, error: parsed.message });
    }
  });

  // Guarantee JSON responses for unmatched /api/* routes and Express body-parser errors
  app.all('/api/*', (_req, res) => {
    res.status(404).json({
      code: 'NOT_FOUND',
      error: 'API endpoint not found.',
    });
  });

  app.use(
    '/api',
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      const status =
        typeof (err as { status?: unknown })?.status === 'number'
          ? (err as { status: number }).status
          : 400;
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Invalid API request payload.';
      res.status(status).json({
        code: 'BAD_REQUEST',
        error: message,
      });
    }
  );

  const httpServer = http.createServer(app);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: !disableHmr,
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`LoanBook server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
