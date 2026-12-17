/**
 * Google Gemini API (tashqi kutubxonasiz, fetch). GEMINI_API_KEY bo'lmasa — o'chiq.
 *   generate({ system, contents, json, timeoutMs }) -> matn. Xatoda throw (kalit xabarga tushmaydi).
 */
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_MODEL = 'gemini-3.8-flash';

const key = () => String(process.env.GEMINI_API_KEY || '').trim();
const isEnabled = () => Boolean(key());

async function generate({ system, contents, json = false, timeoutMs = 45000 }) {
  const model = String(process.env.GEMINI_MODEL || '').trim() || DEFAULT_MODEL;
  const body = { contents, generationConfig: { maxOutputTokens: 8192, ...(json ? { responseMimeType: 'application/json' } : {}) } };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  const res = await fetch(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key() },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${String((data && data.error && data.error.message) || '').slice(0, 300)}`);
  const candidate = data && data.candidates && data.candidates[0];
  const text = ((candidate && candidate.content && candidate.content.parts) || [])
    .filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
  // Yarim qolgan yoki bloklangan javob ishlatilmaydi
  if (!text || (candidate.finishReason && candidate.finishReason !== 'STOP')) {
    throw new Error(`Gemini javobi to'liq emas (${(candidate && candidate.finishReason) || 'bo\'sh'})`);
  }
  return text;
}

module.exports = { isEnabled, generate };
