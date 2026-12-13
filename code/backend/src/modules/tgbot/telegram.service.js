/**
 * TELEGRAM — transport va umumiy yordamchilar (tashqi kutubxonasiz, Node'ning o'zidagi fetch bilan).
 *  callApi(method, payload)        — Bot API chaqiruvi;
 *  sendMessage(chatId, text, extra) — HTML xabar, 4096 belgidan uzuni bo'lib yuboriladi;
 *  editMessageText / answerCallbackQuery / setMyCommands;
 *  notifyAdmins(text, opts)         — TELEGRAM_ADMIN_CHAT_IDS dagi hammaga (opts.exceptChatId dan tashqari).
 *
 * Qoidalar:
 *  - TELEGRAM_BOT_TOKEN bo'lmasa bot o'chiq: hech narsa yuborilmaydi, xato ham bo'lmaydi.
 *  - Bu funksiyalar HECH QACHON throw/reject qilmaydi — xatolar faqat log'ga yoziladi
 *    (bildirishnoma buyurtma jarayonini buzmasligi kerak). Token log'ga yozilmaydi.
 *  - Barcha xabarlar parse_mode=HTML: foydalanuvchi kiritgan matn escapeHtml() dan o'tishi SHART.
 * Sozlamalar har chaqiruvda process.env dan o'qiladi (testlar va qayta sozlash uchun).
 */
const crypto = require('crypto');

const API_BASE = 'https://api.telegram.org';
const MAX_TEXT = 4096; // Telegram xabar uzunligi chegarasi
const TIMEOUT_MS = 10 * 1000;
const TIME_ZONE = 'Asia/Tashkent';

const DEFAULT_LOW_STOCK = 5;
const DEFAULT_REPORT_TIME = '20:00';
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "123, -100456" -> ['123', '-100456'] (noto'g'ri qiymatlar tashlab yuboriladi) */
function parseChatIds(raw) {
  return String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^-?\d{1,20}$/.test(s));
}

function config() {
  const env = process.env;
  const threshold = String(env.TELEGRAM_LOW_STOCK_THRESHOLD || '').trim();
  const reportTime = String(env.TELEGRAM_DAILY_REPORT_TIME || '').trim();
  const reportEnabled = String(env.TELEGRAM_DAILY_REPORT_ENABLED || '').trim().toLowerCase();
  return {
    token: String(env.TELEGRAM_BOT_TOKEN || '').trim(),
    webhookSecret: String(env.TELEGRAM_WEBHOOK_SECRET || '').trim(),
    botUsername: String(env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, ''),
    adminChatIds: parseChatIds(env.TELEGRAM_ADMIN_CHAT_IDS),
    lowStockThreshold: /^\d{1,7}$/.test(threshold) ? Number(threshold) : DEFAULT_LOW_STOCK,
    dailyReportTime: TIME_RE.test(reportTime) ? reportTime : DEFAULT_REPORT_TIME,
    dailyReportEnabled: !['false', '0', 'no', 'off'].includes(reportEnabled),
  };
}

const isEnabled = () => Boolean(config().token);

function isAdminChat(chatId) {
  if (chatId === undefined || chatId === null) return false;
  return config().adminChatIds.includes(String(chatId));
}

/** Sarlavhadagi secret'ni TELEGRAM_WEBHOOK_SECRET bilan timing-safe solishtiradi. Secret sozlanmagan bo'lsa — false. */
function verifyWebhookSecret(received) {
  const expected = config().webhookSecret;
  if (!expected || typeof received !== 'string' || !received) return false;
  // Uzunliklar har xil bo'lsa ham vaqt bir xil bo'lishi uchun avval hash olinadi
  const a = crypto.createHash('sha256').update(received).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function logError(message) {
  console.error(`[telegram] ${message}`);
}

// ---------------------------------------------------------------- formatlash

/** HTML parse_mode uchun: foydalanuvchi kiritgan har qanday matn shu orqali */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 1250000.5 -> "1 250 000.5 so'm" */
function formatMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return `${value} so'm`;
  const [int, frac] = (Math.round(n * 100) / 100).toString().split('.');
  return `${int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${frac ? `.${frac}` : ''} so'm`;
}

const partsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** Asia/Tashkent bo'yicha: { date: 'YYYY-MM-DD', time: 'HH:MM', minutes: daqiqa (0–1439) } */
function tashkentParts(value = new Date()) {
  const p = Object.fromEntries(partsFormatter.formatToParts(new Date(value)).map((x) => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    time: `${p.hour}:${p.minute}`,
    minutes: Number(p.hour) * 60 + Number(p.minute),
    day: p.day,
    month: p.month,
    year: p.year,
  };
}

/** "06.12.2026 20:15" (Asia/Tashkent) */
function formatDateTime(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const p = tashkentParts(d);
  return `${p.day}.${p.month}.${p.year} ${p.time}`;
}

/**
 * Uzun xabarni Telegram chegarasidan oshmaydigan qismlarga bo'ladi — iloji boricha qator chegarasida.
 * Bitta qatorning o'zi juda uzun bo'lsa, u HTML teg yoki entity (&amp;) o'rtasidan kesilmaydi.
 */
function splitMessage(text, max = MAX_TEXT) {
  const source = String(text ?? '');
  if (source.length <= max) return [source];
  const chunks = [];
  let current = '';
  const flush = () => {
    if (current.trim()) chunks.push(current);
    current = '';
  };

  for (const line of source.split('\n')) {
    let rest = line;
    if (rest.length > max) {
      flush();
      while (rest.length > max) {
        const piece = rest.slice(0, max);
        let cut = max;
        const amp = piece.lastIndexOf('&');
        if (amp > piece.lastIndexOf(';')) cut = amp;
        const lt = piece.lastIndexOf('<');
        if (lt > piece.lastIndexOf('>')) cut = Math.min(cut, lt);
        if (cut <= 0) cut = max;
        chunks.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
    }
    const candidate = current ? `${current}\n${rest}` : rest;
    if (candidate.length > max) {
      flush();
      current = rest;
    } else {
      current = candidate;
    }
  }
  flush();
  return chunks.length ? chunks : [source.slice(0, max)];
}

/** Bitta xabarga sig'dirish (tahrirlashda bo'lib bo'lmaydi): ortiqcha qatorlar "…" bilan qisqartiriladi */
function fitMessage(text, max = MAX_TEXT) {
  const source = String(text ?? '');
  if (source.length <= max) return source;
  const first = splitMessage(source, max - 2)[0];
  return `${first}\n…`;
}

// ---------------------------------------------------------------- Bot API

/**
 * Bot API chaqiruvi. Natija: muvaffaqiyatda `result` (yoki true), aks holda null. Hech qachon reject qilmaydi.
 * label — log uchun (masalan chat ID); token log'ga tushmaydi.
 */
async function callApi(method, payload, label = '') {
  try {
    const { token } = config();
    if (!token) return null;
    const res = await fetch(`${API_BASE}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    let data = null;
    try { data = await res.json(); } catch { /* javob JSON emas */ }
    if (!res.ok || !data || data.ok !== true) {
      const description = (data && data.description) || '';
      // Tugma ikki marta bosilganda va h.k. — xato emas
      if (/message is not modified/i.test(description)) return true;
      logError(`${method}(${label}) muvaffaqiyatsiz: HTTP ${res.status} ${description}`.trim());
      return null;
    }
    return data.result ?? true;
  } catch (err) {
    logError(`${method}(${label}) xatosi: ${err && err.message}`);
    return null;
  }
}

/**
 * HTML xabar yuboradi; 4096 belgidan uzuni bir nechta xabarga bo'linadi (tugmalar — oxirgisida).
 * Natija: true — hammasi yuborildi, false — bot o'chiq yoki xato (log'ga yozilgan). Hech qachon reject qilmaydi.
 */
async function sendMessage(chatId, text, extra = {}) {
  try {
    if (!isEnabled()) return false;
    const chunks = splitMessage(text);
    let ok = true;
    for (let i = 0; i < chunks.length; i += 1) {
      const last = i === chunks.length - 1;
      const payload = { chat_id: chatId, text: chunks[i], parse_mode: 'HTML', disable_web_page_preview: true };
      if (last && extra.reply_markup) payload.reply_markup = extra.reply_markup;
      // eslint-disable-next-line no-await-in-loop -- qismlar tartib bilan borishi kerak
      if (!(await callApi('sendMessage', payload, chatId))) ok = false;
    }
    return ok;
  } catch (err) {
    logError(`sendMessage(${chatId}) xatosi: ${err && err.message}`);
    return false;
  }
}

/** Mavjud xabarni yangilaydi (matn 4096 ga sig'diriladi). reply_markup bo'lmasa tugmalar olib tashlanadi. */
async function editMessageText(chatId, messageId, text, extra = {}) {
  const payload = {
    chat_id: chatId,
    message_id: messageId,
    text: fitMessage(text),
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: extra.reply_markup || { inline_keyboard: [] },
  };
  return Boolean(await callApi('editMessageText', payload, chatId));
}

async function answerCallbackQuery(callbackQueryId, text, showAlert = false) {
  const payload = { callback_query_id: callbackQueryId };
  if (text) payload.text = String(text).slice(0, 200);
  if (showAlert) payload.show_alert = true;
  return Boolean(await callApi('answerCallbackQuery', payload, 'callback'));
}

let cachedUsername = null;

/**
 * Bot username'i (saytdagi t.me/<bot> havolasi uchun): TELEGRAM_BOT_USERNAME yoki bir marta getMe dan olinadi.
 * Bot o'chiq yoki aniqlab bo'lmasa — null.
 */
async function botUsername() {
  const cfg = config();
  if (!cfg.token) return null;
  if (cfg.botUsername) return cfg.botUsername;
  if (!cachedUsername) {
    const me = await callApi('getMe', {}, 'getMe');
    if (me && typeof me.username === 'string' && /^[A-Za-z0-9_]{5,64}$/.test(me.username)) cachedUsername = me.username;
  }
  return cachedUsername;
}

async function setMyCommands(commands, scope) {
  return Boolean(await callApi('setMyCommands', { commands, scope }, scope && scope.chat_id ? scope.chat_id : scope.type));
}

/**
 * Barcha admin chatlarga yuboradi (opts.exceptChatId — bu chatga yuborilmaydi; opts.reply_markup — tugmalar).
 * Natija: muvaffaqiyatli yuborilganlar soni. Hech qachon reject qilmaydi.
 */
async function notifyAdmins(text, opts = {}) {
  try {
    const { token, adminChatIds } = config();
    if (!token) return 0;
    const except = opts.exceptChatId === undefined || opts.exceptChatId === null ? null : String(opts.exceptChatId);
    const targets = adminChatIds.filter((id) => id !== except);
    const results = await Promise.all(targets.map((id) => sendMessage(id, text, { reply_markup: opts.reply_markup })));
    return results.filter(Boolean).length;
  } catch (err) {
    logError(`notifyAdmins xatosi: ${err && err.message}`);
    return 0;
  }
}

module.exports = {
  TIME_ZONE,
  MAX_TEXT,
  TIME_RE,
  config,
  parseChatIds,
  isEnabled,
  isAdminChat,
  verifyWebhookSecret,
  logError,
  escapeHtml,
  formatMoney,
  formatDateTime,
  tashkentParts,
  splitMessage,
  fitMessage,
  callApi,
  sendMessage,
  editMessageText,
  answerCallbackQuery,
  setMyCommands,
  notifyAdmins,
  botUsername,
};
