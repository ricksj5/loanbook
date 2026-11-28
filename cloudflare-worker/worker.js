const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

function buildCorsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const configured = (env.ALLOWED_ORIGIN || '').trim();
  let allowOrigin = origin || '*';
  if (configured) {
    const list = configured.split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
    allowOrigin = list.includes(origin) ? origin : (list[0] || '');
  }
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonRes(payload, status, cors) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors },
  });
}

function isOriginAllowed(request, env) {
  const configured = (env.ALLOWED_ORIGIN || '').trim();
  const origin = request.headers.get('Origin') || '';
  if (!configured || !origin) return true;
  return configured.split(',').map((s) => s.trim().replace(/\/+$/, '')).includes(origin);
}

async function callGemini(apiKey, model, body) {
  const res = await fetch(`${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Gemini error (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export default {
  async fetch(request, env) {
    const cors = buildCorsHeaders(request, env);
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!isOriginAllowed(request, env)) return jsonRes({ error: 'Origin not allowed.' }, 403, cors);

    const apiKey = (env.GEMINI_API_KEY || '').trim();
    if (url.pathname === '/api/health' && request.method === 'GET') {
      return jsonRes({ ok: true, aiConfigured: Boolean(apiKey) }, 200, cors);
    }

    if (url.pathname === '/api/chat' && request.method === 'POST') {
      if (!apiKey) return jsonRes({ error: 'GEMINI_API_KEY secret is not configured.' }, 503, cors);
      let body;
      try { body = await request.json(); } catch { return jsonRes({ error: 'Invalid JSON.' }, 400, cors); }
      const { messages, portfolioContext, mode } = body || {};
      if (!Array.isArray(messages) || !messages.length) return jsonRes({ error: 'Message required.' }, 400, cors);

      const sys = `You are LoanBook Advisor, a concise Indian personal loan strategist. Use INR (₹) with Indian numbering, prioritize highest-ROI prepayments, and ground answers in:\n${portfolioContext || 'No portfolio supplied.'}`;
      const contents = messages.slice(-16).map((m) => ({
        role: m.role === 'model' ? 'model' : 'user',
        parts: [{ text: String(m.text || '').slice(0, 4000) }],
      }));
      const models = mode === 'fast' ? ['gemini-3.1-flash-lite'] : ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
      let lastErr = null;
      for (const model of models) {
        try {
          const data = await callGemini(apiKey, model, { systemInstruction: { parts: [{ text: sys }] }, contents });
          const reply = (data?.candidates?.[0]?.content?.parts || []).map((p) => p?.text || '').join('').trim();
          if (reply) return jsonRes({ reply, model }, 200, cors);
        } catch (err) {
          lastErr = err;
          if (err.status === 401 || err.status === 403 || err.status === 429) break;
        }
      }
      return jsonRes({ error: lastErr?.message || 'Advisor unavailable.' }, lastErr?.status === 429 ? 429 : 502, cors);
    }

    if (url.pathname === '/api/tts' && request.method === 'POST') {
      if (!apiKey) return jsonRes({ error: 'GEMINI_API_KEY secret is not configured.' }, 503, cors);
      let body;
      try { body = await request.json(); } catch { return jsonRes({ error: 'Invalid JSON.' }, 400, cors); }
      const text = String(body?.text || '').trim().slice(0, 1800);
      if (!text) return jsonRes({ error: 'Text required.' }, 400, cors);
      let lastErr = null;
      for (const model of ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts']) {
        try {
          const data = await callGemini(apiKey, model, {
            contents: [{ role: 'user', parts: [{ text }] }],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: body?.voiceName || 'Kore' } } },
            },
          });
          const inline = (data?.candidates?.[0]?.content?.parts || []).find((p) => p?.inlineData?.data)?.inlineData;
          if (inline?.data) return jsonRes({ audioBase64: inline.data, mimeType: inline.mimeType || 'audio/wav' }, 200, cors);
        } catch (err) {
          lastErr = err;
          if (err.status === 401 || err.status === 403 || err.status === 429) break;
        }
      }
      return jsonRes({ error: lastErr?.message || 'TTS unavailable.' }, 502, cors);
    }

    return jsonRes({ error: 'API endpoint not found.' }, 404, cors);
  },
};
