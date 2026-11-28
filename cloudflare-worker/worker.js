/**
 * LoanBook AI Advisor Proxy for Cloudflare Workers (Free Tier)
 *
 * Keeps your GEMINI_API_KEY 100% secret on Cloudflare's edge servers while
 * serving /api/health, /api/chat, and /api/tts to your GitHub Pages PWA.
 *
 * Required Cloudflare Worker Settings -> Variables and Secrets:
 *   1. GEMINI_API_KEY (Secret): Your free Gemini API key from Google AI Studio
 *   2. ALLOWED_ORIGIN (Text, optional): e.g. https://<your-github-username>.github.io
 */

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

function buildCorsHeaders(request, env) {
  const requestOrigin = request.headers.get('Origin') || '';
  const configured = (env.ALLOWED_ORIGIN || '').trim();
  let allowOrigin = '*';

  if (configured) {
    const allowedList = configured
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean);
    if (allowedList.includes(requestOrigin)) {
      allowOrigin = requestOrigin;
    } else {
      allowOrigin = allowedList[0] || '';
    }
  } else if (requestOrigin) {
    allowOrigin = requestOrigin;
  }

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(payload, status, corsHeaders) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders,
    },
  });
}

function checkOriginAllowed(request, env) {
  const configured = (env.ALLOWED_ORIGIN || '').trim();
  if (!configured) return true;
  const requestOrigin = request.headers.get('Origin') || '';
  if (!requestOrigin) return true; // Direct curl/health checks
  const allowedList = configured
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return allowedList.includes(requestOrigin);
}

async function callGemini(apiKey, model, body) {
  const res = await fetch(`${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data?.error?.message || `Gemini upstream error (${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }
  return data;
}

export default {
  async fetch(request, env) {
    const corsHeaders = buildCorsHeaders(request, env);
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (!checkOriginAllowed(request, env)) {
      return jsonResponse({ code: 'FORBIDDEN_ORIGIN', error: 'Origin not allowed.' }, 403, corsHeaders);
    }

    const apiKey = (env.GEMINI_API_KEY || '').trim();

    if (url.pathname === '/api/health' && request.method === 'GET') {
      return jsonResponse({ ok: true, aiConfigured: Boolean(apiKey) }, 200, corsHeaders);
    }

    if (url.pathname === '/api/chat' && request.method === 'POST') {
      if (!apiKey) {
        return jsonResponse(
          {
            code: 'API_KEY_MISSING',
            error: 'GEMINI_API_KEY secret is not configured in Cloudflare Worker settings.',
          },
          503,
          corsHeaders
        );
      }

      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ code: 'BAD_REQUEST', error: 'Invalid JSON payload.' }, 400, corsHeaders);
      }

      const { messages, portfolioContext, mode } = body || {};
      if (!Array.isArray(messages) || messages.length === 0) {
        return jsonResponse({ error: 'At least one message is required.' }, 400, corsHeaders);
      }

      const systemInstructionText = `You are LoanBook Advisor, a concise, practical Indian personal loan strategist helping the user manage their home, top-up, personal, and car loans in Indian Rupees (INR).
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

      const candidateModels =
        mode === 'fast'
          ? ['gemini-3.1-flash-lite']
          : ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];

      let lastErr = null;
      for (const model of candidateModels) {
        try {
          const data = await callGemini(apiKey, model, {
            systemInstruction: { parts: [{ text: systemInstructionText }] },
            contents,
          });
          const parts = data?.candidates?.[0]?.content?.parts || [];
          const reply = parts
            .map((p) => p?.text || '')
            .join('')
            .trim();
          if (reply) {
            return jsonResponse({ reply, model }, 200, corsHeaders);
          }
        } catch (err) {
          lastErr = err;
          if (err.status === 401 || err.status === 403 || err.status === 429) {
            break;
          }
        }
      }

      const status = lastErr?.status === 429 ? 429 : lastErr?.status === 403 ? 401 : 502;
      return jsonResponse(
        { error: lastErr?.message || 'Unable to reach Gemini advisor right now.' },
        status,
        corsHeaders
      );
    }

    if (url.pathname === '/api/tts' && request.method === 'POST') {
      if (!apiKey) {
        return jsonResponse(
          { code: 'API_KEY_MISSING', error: 'GEMINI_API_KEY secret is not configured.' },
          503,
          corsHeaders
        );
      }

      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ code: 'BAD_REQUEST', error: 'Invalid JSON payload.' }, 400, corsHeaders);
      }

      const cleanedText = String(body?.text || '').trim().slice(0, 1800);
      if (!cleanedText) {
        return jsonResponse({ error: 'Text is required for speech synthesis.' }, 400, corsHeaders);
      }

      const ttsModels = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
      let lastErr = null;
      for (const model of ttsModels) {
        try {
          const data = await callGemini(apiKey, model, {
            contents: [{ role: 'user', parts: [{ text: cleanedText }] }],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: body?.voiceName || 'Kore',
                  },
                },
              },
            },
          });
          const parts = data?.candidates?.[0]?.content?.parts || [];
          const inlineData = parts.find((p) => p?.inlineData?.data)?.inlineData;
          if (inlineData?.data) {
            return jsonResponse(
              {
                audioBase64: inlineData.data,
                mimeType: inlineData.mimeType || 'audio/wav',
              },
              200,
              corsHeaders
            );
          }
        } catch (err) {
          lastErr = err;
          if (err.status === 401 || err.status === 403 || err.status === 429) {
            break;
          }
        }
      }

      return jsonResponse(
        { error: lastErr?.message || 'Speech synthesis unavailable.' },
        502,
        corsHeaders
      );
    }

    return jsonResponse({ code: 'NOT_FOUND', error: 'API endpoint not found.' }, 404, corsHeaders);
  },
};
