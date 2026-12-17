/**
 * Google Gemini API (tashqi kutubxonasiz, fetch). GEMINI_API_KEY bo'lmasa — o'chiq.
 *   generate({ system, contents, json }) -> matn. Xatoda throw (kalit xabarga tushmaydi).
 * Model band (503), limiti tugagan (429) yoki javob bermayotgan bo'lsa — navbatdagi zaxira model sinaladi;
 * band model 2 daqiqa navbat oxiriga o'tkaziladi, keyingi mijoz uni kutib o'tirmaydi.
 */
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_MODELS = 'gemini-3.8-flash,gemini-3.6-flash,gemini-3.5-flash-lite';
const COOLDOWN_MS = 2 * 60 * 1000;
const TIMEOUT_MS = 20 * 1000; // bitta model uchun

const busyUntil = new Map();

const key = () => String(process.env.GEMINI_API_KEY || '').trim();
const isEnabled = () => Boolean(key());

function models() {
  const list = (String(process.env.GEMINI_MODEL || '').trim() || DEFAULT_MODELS).split(',').map((s) => s.trim()).filter(Boolean);
  const busy = (m) => (busyUntil.get(m) || 0) > Date.now();
  return [...list.filter((m) => !busy(m)), ...list.filter(busy)];
}

/** Xatoda err.fatal = true — boshqa model ham yordam bermaydi (kalit yoki so'rov noto'g'ri) */
async function callModel(model, body) {
  const res = await fetch(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key() },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(Number(process.env.GEMINI_TIMEOUT_MS) || TIMEOUT_MS),
  });
  const data = await res.json().catch((err) => { if (err && err.name === 'TimeoutError') throw err; return null; });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}: ${String((data && data.error && data.error.message) || '').slice(0, 200)}`);
    err.fatal = [400, 401, 403].includes(res.status);
    throw err;
  }
  const candidate = data && data.candidates && data.candidates[0];
  const text = ((candidate && candidate.content && candidate.content.parts) || [])
    .filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
  // Yarim qolgan yoki bloklangan javob ishlatilmaydi
  if (!text || (candidate.finishReason && candidate.finishReason !== 'STOP')) {
    throw new Error(`javob to'liq emas (${(candidate && candidate.finishReason) || 'bo\'sh'})`);
  }
  return text;
}

async function generate({ system, contents, json = false }) {
  const body = { contents, generationConfig: { maxOutputTokens: 8192, ...(json ? { responseMimeType: 'application/json' } : {}) } };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  const errors = [];
  for (const model of models()) {
    try {
      // eslint-disable-next-line no-await-in-loop -- zaxira model faqat oldingisi ishlamasa
      const text = await callModel(model, body);
      busyUntil.delete(model);
      return text;
    } catch (err) {
      errors.push(`${model}: ${err && err.message}`);
      if (err.fatal) break;
      busyUntil.set(model, Date.now() + COOLDOWN_MS);
    }
  }
  throw new Error(`Gemini: ${errors.join(' | ')}`);
}

module.exports = { isEnabled, generate, resetCooldown: () => busyUntil.clear() };
