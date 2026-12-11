/**
 * Telegram hisobotlari: davr statistikasi (/bugun, /hafta, /oy), /top, /qoldiq, /holat va kunlik hisobot.
 * Davrlar Asia/Tashkent bo'yicha: bugun — 00:00 dan, hafta — dushanbadan, oy — 1-sanadan.
 * Tushum va o'rtacha chekda bekor qilingan buyurtmalar hisobga olinmaydi.
 * Ma'lumot (SQL) shop modulida (shop/stats.service.js) — bu yerda faqat matn formatlanadi.
 */
const db = require('../../core/db');
const tg = require('./telegram.service');
const msg = require('./telegram.messages');
const shop = require('../shop').api;

const { STATUSES } = shop;

const { escapeHtml: esc, formatMoney, formatDateTime, TIME_ZONE } = tg;

const PERIODS = {
  today: { unit: 'day', title: 'Bugun' },
  week: { unit: 'week', title: 'Shu hafta (dushanbadan)' },
  month: { unit: 'month', title: 'Shu oy' },
};

const DAILY_KEY = 'daily_report_date';
const REPORT_WINDOW_MIN = 5; // interval bir daqiqani "o'tkazib yuborsa" ham hisobot qolib ketmasin
const LOW_STOCK_LIST_LIMIT = 100;

/** -> { start, count, byStatus: { new: n, ... }, revenue, average } */
const periodStats = (period) => shop.stats.periodStats(period);

function statsMessage(title, stats) {
  const lines = [
    `📊 <b>${esc(title)}</b>`,
    `Boshlanishi: ${formatDateTime(stats.start)}`,
    '',
    `Buyurtmalar: <b>${stats.count}</b>`,
    ...STATUSES.map((s) => `  • ${esc(msg.statusLabel(s))}: ${stats.byStatus[s]}`),
    '',
    `Tushum: <b>${formatMoney(stats.revenue)}</b>`,
    `O'rtacha chek: ${formatMoney(stats.average)}`,
    '<i>Bekor qilinganlar tushum va o\'rtacha chekka kirmaydi</i>',
  ];
  return lines.join('\n');
}

async function periodMessage(period) {
  return statsMessage(PERIODS[period].title, await periodStats(period));
}

/** Oxirgi N kunda eng ko'p sotilgan mahsulotlar (bekor qilinganlarsiz) */
const topProducts = (days = 7, limit = 10) => shop.stats.topProducts(days, limit);

async function topMessage() {
  const rows = await topProducts(7, 10);
  if (!rows.length) return "🏆 Oxirgi 7 kunda sotuv yo'q";
  return [
    '🏆 <b>Oxirgi 7 kunda eng ko\'p sotilganlar</b>',
    ...rows.map((r, i) => `${i + 1}. ${esc(r.name)} — ${r.quantity} ${esc(r.unit || '')} · ${formatMoney(r.amount)}`),
  ].join('\n');
}

/** stock_quantity <= chegara bo'lgan mahsulotlar, kamidan ko'piga */
const lowStockProducts = (threshold = tg.config().lowStockThreshold) => shop.stats.lowStockProducts(threshold);

async function lowStockListMessage() {
  const threshold = tg.config().lowStockThreshold;
  const rows = await lowStockProducts(threshold);
  if (!rows.length) return `✅ Qoldig'i ${threshold} va undan kam mahsulot yo'q`;
  const shown = rows.slice(0, LOW_STOCK_LIST_LIMIT);
  const lines = [
    `📉 <b>Kam qoldiq</b> (chegara: ${threshold}) — ${rows.length} ta`,
    ...shown.map((p) => `• ${esc(p.name)} — ${p.stock_quantity} ${esc(p.unit || '')}${p.status !== 'active' ? ' (nofaol)' : ''}`),
  ];
  if (rows.length > shown.length) lines.push(`… va yana ${rows.length - shown.length} ta`);
  return lines.join('\n');
}

function formatDuration(seconds) {
  const s = Math.floor(seconds);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${d ? `${d} kun ` : ''}${h} soat ${m} daqiqa`;
}

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

async function healthMessage() {
  let dbLine;
  const started = process.hrtime.bigint();
  try {
    await db.query('SELECT 1');
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    dbLine = `✅ ulangan (SELECT 1: ${ms.toFixed(1)} ms)`;
  } catch (err) {
    dbLine = `❌ xato: ${esc(err && err.message)}`;
  }
  const mem = process.memoryUsage();
  return [
    '🖥 <b>Server holati</b>',
    `Ishlash vaqti: ${formatDuration(process.uptime())}`,
    `Baza: ${dbLine}`,
    `Node: ${esc(process.version)}`,
    `Xotira: RSS ${mb(mem.rss)}, heap ${mb(mem.heapUsed)} / ${mb(mem.heapTotal)}`,
  ].join('\n');
}

// ---------------------------------------------------------------- kunlik hisobot

async function dailyReportMessage() {
  const stats = await periodStats('today');
  const low = await lowStockProducts();
  return [
    statsMessage('Kun yakuni', stats),
    '',
    `📉 Kam qoldiqdagi mahsulotlar: <b>${low.length}</b> ta (batafsil: /qoldiq)`,
  ].join('\n');
}

/**
 * Bugungi sanani atomar "band qiladi": true — shu chaqiruv birinchi (yuborish kerak), false — allaqachon yuborilgan.
 * Server qayta ishga tushsa yoki bir nechta nusxa ishlasa ham hisobot bir kunda bir marta ketadi.
 */
async function claimReportDate(date) {
  const { rowCount } = await db.query(
    `INSERT INTO telegram_state (key, value, updated_at) VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
     WHERE telegram_state.value <> EXCLUDED.value`,
    [DAILY_KEY, date]
  );
  return rowCount === 1;
}

/**
 * Har daqiqada chaqiriladi. Belgilangan vaqtdan keyingi REPORT_WINDOW_MIN daqiqa ichida bo'lsa va
 * shu kun uchun hali yuborilmagan bo'lsa — hisobot yuboradi. Natija: true — yuborildi. Hech qachon reject qilmaydi.
 */
async function runDailyReportTick(now = new Date()) {
  try {
    const cfg = tg.config();
    if (!cfg.token || !cfg.dailyReportEnabled || !cfg.adminChatIds.length) return false;
    const [hh, mm] = cfg.dailyReportTime.split(':').map(Number);
    const target = hh * 60 + mm;
    const nowParts = tg.tashkentParts(now);
    const late = (nowParts.minutes - target + 1440) % 1440;
    if (late >= REPORT_WINDOW_MIN) return false;
    // Hisobot qaysi kunniki: belgilangan vaqt kelgan kun (yarim tundan o'tib ketgan bo'lsa ham)
    const reportDate = tg.tashkentParts(new Date(new Date(now).getTime() - late * 60 * 1000)).date;
    if (!(await claimReportDate(reportDate))) return false;
    await tg.notifyAdmins(await dailyReportMessage());
    return true;
  } catch (err) {
    tg.logError(`kunlik hisobot xatosi: ${err && err.message}`);
    return false;
  }
}

/** server.js chaqiradi. Oddiy setInterval (har daqiqa), cron kutubxonasisiz. */
function startDailyReportScheduler() {
  const tick = () => { runDailyReportTick(); };
  const timer = setInterval(tick, 60 * 1000);
  timer.unref();
  setTimeout(tick, 5 * 1000).unref();
  return timer;
}

module.exports = {
  PERIODS,
  periodStats,
  periodMessage,
  topProducts,
  topMessage,
  lowStockProducts,
  lowStockListMessage,
  healthMessage,
  dailyReportMessage,
  runDailyReportTick,
  startDailyReportScheduler,
};
