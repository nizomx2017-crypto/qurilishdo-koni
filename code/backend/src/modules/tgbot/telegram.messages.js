/**
 * Telegram xabarlari matni va inline tugmalar (HTML). Foydalanuvchi kiritgan har bir qiymat esc() dan o'tadi.
 * Faqat formatlash — bazaga ham, Bot API'ga ham murojaat qilmaydi.
 */
const { STATUSES, TRANSITIONS, STATUS_LABELS } = require('../shop').api;
const { escapeHtml: esc, formatMoney, formatDateTime } = require('./telegram.service');

const { STORE } = require('../../core/store');

const MAX_ORDER_ID = 2147483647;

// Tugma matni — qaysi holatga o'tkazadi
const BUTTON_LABELS = {
  confirmed: '✅ Tasdiqlash',
  shipped: "📦 Tayyor",
  delivered: '🤝 Topshirildi',
  cancelled: '❌ Bekor qilish',
};

const statusLabel = (status) => STATUS_LABELS[status] || status;

/** Faqat ruxsat etilgan keyingi holatlar uchun tugmalar; yakuniy holatda — undefined (tugma yo'q) */
function statusKeyboard(order) {
  const next = TRANSITIONS[order.status] || [];
  if (!next.length) return undefined;
  return {
    inline_keyboard: [next.map((status) => ({ text: BUTTON_LABELS[status], callback_data: `st:${order.id}:${status}` }))],
  };
}

/** "st:<orderId>:<status>" ni QAT'IY tekshiradi -> { orderId, status } yoki null */
function parseCallbackData(data) {
  if (typeof data !== 'string' || data.length > 64) return null;
  const m = /^st:([1-9]\d{0,9}):([a-z]{1,20})$/.exec(data);
  if (!m) return null;
  const orderId = Number(m[1]);
  if (!Number.isSafeInteger(orderId) || orderId > MAX_ORDER_ID) return null;
  if (!STATUSES.includes(m[2]) || m[2] === 'new') return null; // "new" ga qaytib bo'lmaydi
  return { orderId, status: m[2] };
}

/** Telegram foydalanuvchisi nomi (escape qilinmagan): "Ali Valiyev" yoki "@ali" yoki "ID 123" */
function actorName(from) {
  if (!from) return "Noma'lum";
  const full = [from.first_name, from.last_name].filter(Boolean).join(' ').trim();
  if (full) return full;
  if (from.username) return `@${from.username}`;
  return `ID ${from.id}`;
}

function itemLine(it, i) {
  const unit = it.unit ? ` ${esc(it.unit)}` : '';
  return `${i + 1}. ${esc(it.product_name)} — ${it.quantity}${unit} × ${formatMoney(it.unit_price)} = ${formatMoney(it.total_price)}`;
}

/**
 * To'liq buyurtma kartasi: mijoz, telefon, manzil, izoh, sana, holat, mahsulotlar, jami.
 * opts.title — sarlavha (standart "📦 Buyurtma #id"); opts.footer — qo'shimcha qator (escape qilingan HTML).
 */
function orderCard(order, opts = {}) {
  const title = opts.title || `📦 Buyurtma #${order.id}`;
  const lines = [
    `<b>${title}</b>`,
    `👤 Mijoz: ${esc(order.customer_name)}`,
    `📞 Telefon: ${esc(order.phone)}`,
  ];
  if (order.address) lines.push(`📍 Olish: ${esc(order.address)}`);
  if (order.note) lines.push(`💬 Izoh: ${esc(order.note)}`);
  if (order.created_at) lines.push(`🕒 Sana: ${formatDateTime(order.created_at)}`);
  lines.push(`📌 Holat: <b>${esc(statusLabel(order.status))}</b>`);
  lines.push('', '<b>Mahsulotlar:</b>', ...(order.items || []).map(itemLine), '');
  lines.push(`<b>Jami: ${formatMoney(order.total_amount)}</b>`);
  if (opts.footer) lines.push('', opts.footer);
  return lines.join('\n');
}

function newOrderMessage(order) {
  return orderCard(order, { title: `🆕 Yangi buyurtma #${order.id}` });
}

/** Ro'yxatlar uchun qisqa qator: "#12 · Ali · 20 000 so'm · Yangi · 06.12.2026 14:30" */
function orderLine(order) {
  const parts = [`#${order.id}`, esc(order.customer_name), formatMoney(order.total_amount), esc(statusLabel(order.status))];
  if (order.created_at) parts.push(formatDateTime(order.created_at));
  return parts.join(' · ');
}

function statusChangeMessage(order, actor) {
  const lines = [`🔄 Buyurtma #${order.id}: holati «${esc(statusLabel(order.status))}» ga o'zgardi`];
  if (actor) lines.push(`👤 O'zgartirdi: ${esc(actor)} (Telegram)`);
  return lines.join('\n');
}

function changedFooter(actor, when = new Date()) {
  return `✏️ O'zgartirdi: ${esc(actor)}, ${formatDateTime(when)}`;
}

function lowStockMessage(products, threshold) {
  return [
    `⚠️ <b>Kam qoldiq</b> (chegara: ${threshold})`,
    ...products.map((p) => `• ${esc(p.name)} — ${p.after} ${esc(p.unit || '')}${p.after === 0 ? ' (tugadi)' : ''}`.trimEnd()),
  ].join('\n');
}

// ---------------------------------------------------------------- mijozning o'ziga (akkaunt bilan buyurtma)

/** Saytdagi "Buyurtmalarim" havolasi (FRONTEND_URL dagi birinchi manzil; bo'lmasa — havolasiz) */
function myOrdersLink() {
  const base = String(process.env.FRONTEND_URL || '').split(',')[0].trim().replace(/\/+$/, '');
  return /^https?:\/\//.test(base) ? `\n\nBarcha buyurtmalaringiz: ${base}/buyurtmalarim` : '';
}

/** Qayerdan olib ketish (yetkazib berish yo'q) */
const pickupText = () => `\n\n📍 Olib ketish manzili: ${esc(STORE.address)}\n📞 ${esc(STORE.phone)} (${esc(STORE.phoneOwner)})`;

/** Mijozga: buyurtmasi qabul qilindi */
function customerOrderCreatedMessage(order) {
  const lines = (order.items || []).slice(0, 10).map((it) => `• ${esc(it.product_name)} — ${it.quantity} ${esc(it.unit)}`);
  const more = (order.items || []).length > 10 ? `\n• … yana ${order.items.length - 10} ta` : '';
  return `🛒 <b>Buyurtmangiz №${order.id} qabul qilindi</b>\n\n${lines.join('\n')}${more}\n\n`
    + `Jami: <b>${esc(formatMoney(order.total_amount))}</b>\n`
    + 'Holati o\'zgarganda shu yerga xabar beramiz.' + pickupText() + myOrdersLink();
}

const CUSTOMER_STATUS_TEXT = {
  confirmed: (id) => `✅ Buyurtmangiz №${id} <b>tasdiqlandi</b>. Tayyor bo'lganda xabar beramiz.${pickupText()}`,
  shipped: (id) => `📦 Buyurtmangiz №${id} <b>tayyor</b>. Olib ketishingiz mumkin.${pickupText()}`,
  delivered: (id) => `🤝 Buyurtmangiz №${id} <b>topshirildi</b>. Xaridingiz uchun rahmat!`,
  cancelled: (id) => `❌ Buyurtmangiz №${id} <b>bekor qilindi</b>. Savolingiz bo'lsa, do'konga murojaat qiling.`,
};

/** Mijozga: holat o'zgardi (kim o'zgartirgani ko'rsatilmaydi). Noma'lum holat — null */
function customerStatusMessage(order) {
  const build = CUSTOMER_STATUS_TEXT[order.status];
  return build ? build(order.id) + myOrdersLink() : null;
}

module.exports = {
  customerOrderCreatedMessage,
  customerStatusMessage,
  BUTTON_LABELS,
  statusLabel,
  statusKeyboard,
  parseCallbackData,
  actorName,
  orderCard,
  newOrderMessage,
  orderLine,
  statusChangeMessage,
  changedFooter,
  lowStockMessage,
};
