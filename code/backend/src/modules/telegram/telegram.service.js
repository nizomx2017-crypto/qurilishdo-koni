/**
 * TELEGRAM BOT (tashqi kutubxonasiz, Node'ning o'zidagi fetch bilan).
 *  sendMessage(chatId, text) — bitta chatga xabar;
 *  notifyAdmins(text)        — TELEGRAM_ADMIN_CHAT_IDS dagi hammaga;
 *  notifyNewOrder / notifyStatusChange — buyurtma bildirishnomalari.
 *
 * Qoidalar:
 *  - TELEGRAM_BOT_TOKEN bo'lmasa bot o'chiq: hech narsa yuborilmaydi, xato ham bo'lmaydi.
 *  - Bu funksiyalar HECH QACHON throw/reject qilmaydi — xatolar faqat log'ga yoziladi
 *    (bildirishnoma buyurtma jarayonini buzmasligi kerak).
 *  - Token log'ga yozilmaydi.
 * Sozlamalar har chaqiruvda process.env dan o'qiladi (testlar va qayta sozlash uchun).
 */
const crypto = require('crypto');

const API_BASE = 'https://api.telegram.org';
const MAX_TEXT = 4096; // Telegram xabar uzunligi chegarasi
const TIMEOUT_MS = 10 * 1000;

function config() {
  return {
    token: String(process.env.TELEGRAM_BOT_TOKEN || '').trim(),
    webhookSecret: String(process.env.TELEGRAM_WEBHOOK_SECRET || '').trim(),
    adminChatIds: parseChatIds(process.env.TELEGRAM_ADMIN_CHAT_IDS),
  };
}

/** "123, -100456" -> ['123', '-100456'] (noto'g'ri qiymatlar tashlab yuboriladi) */
function parseChatIds(raw) {
  return String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^-?\d{1,20}$/.test(s));
}

const isEnabled = () => Boolean(config().token);

function isAdminChat(chatId) {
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

/** Xabar yuboradi. Natija: true — yuborildi, false — bot o'chiq yoki xato (log'ga yozilgan). Hech qachon reject qilmaydi. */
async function sendMessage(chatId, text) {
  try {
    const { token } = config();
    if (!token) return false;
    let body = String(text ?? '');
    if (body.length > MAX_TEXT) body = `${body.slice(0, MAX_TEXT - 1)}…`;

    const res = await fetch(`${API_BASE}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: body, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      let description = '';
      try { description = (await res.json()).description || ''; } catch { /* javob JSON emas */ }
      logError(`sendMessage(${chatId}) muvaffaqiyatsiz: HTTP ${res.status} ${description}`.trim());
      return false;
    }
    return true;
  } catch (err) {
    logError(`sendMessage(${chatId}) xatosi: ${err && err.message}`);
    return false;
  }
}

/** Barcha admin chatlarga yuboradi. Natija: muvaffaqiyatli yuborilganlar soni. Hech qachon reject qilmaydi. */
async function notifyAdmins(text) {
  try {
    const { token, adminChatIds } = config();
    if (!token || !adminChatIds.length) return 0;
    const results = await Promise.all(adminChatIds.map((id) => sendMessage(id, text)));
    return results.filter(Boolean).length;
  } catch (err) {
    logError(`notifyAdmins xatosi: ${err && err.message}`);
    return 0;
  }
}

/** 1250000.5 -> "1 250 000.5 so'm" */
function formatMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return `${value} so'm`;
  const [int, frac] = (Math.round(n * 100) / 100).toString().split('.');
  return `${int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${frac ? `.${frac}` : ''} so'm`;
}

function formatNewOrder(order, customer) {
  const items = (order.items || []).map((it, i) =>
    `${i + 1}. ${it.product_name} — ${it.quantity} ${it.unit || ''} × ${formatMoney(it.unit_price)} = ${formatMoney(it.total_price)}`
      .replace(/\s+×/, ' ×'));
  return [
    `🆕 Yangi buyurtma #${order.id}`,
    `Mijoz: ${customer.customer_name}`,
    `Telefon: ${customer.phone}`,
    '',
    'Mahsulotlar:',
    ...items,
    '',
    `Jami: ${formatMoney(order.total_amount)}`,
  ].join('\n');
}

/**
 * Bildirishnomani fonda yuboradi — chaqiruvchi await QILMAYDI (tranzaksiya commit bo'lgandan keyin chaqiring).
 * Matn tuzishdagi kutilmagan xato ham shu yerda ushlanadi.
 */
function fireAndForget(buildText) {
  try {
    if (!isEnabled()) return;
    notifyAdmins(buildText());
  } catch (err) {
    logError(`bildirishnoma tayyorlashda xato: ${err && err.message}`);
  }
}

function notifyNewOrder(order, customer) {
  fireAndForget(() => formatNewOrder(order, customer));
}

function notifyStatusChange(orderId, statusLabel) {
  fireAndForget(() => `🔄 Buyurtma #${orderId}: holati «${statusLabel}» ga o'zgardi`);
}

module.exports = {
  config,
  parseChatIds,
  isEnabled,
  isAdminChat,
  verifyWebhookSecret,
  sendMessage,
  notifyAdmins,
  notifyNewOrder,
  notifyStatusChange,
  formatMoney,
};
