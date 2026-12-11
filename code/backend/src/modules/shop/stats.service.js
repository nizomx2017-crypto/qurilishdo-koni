/**
 * Savdo statistikasi (faqat o'qish). Avval telegram.reports.js ichida edi — orders/products jadvallari
 * shop moduliga tegishli bo'lgani uchun SQL shu yerga ko'chdi; Telegram faqat matnni formatlaydi.
 * Davrlar Asia/Tashkent bo'yicha: bugun — 00:00 dan, hafta — dushanbadan, oy — 1-sanadan.
 * Tushum va o'rtacha chekda bekor qilingan buyurtmalar hisobga olinmaydi.
 */
const db = require('../../core/db');
const { STATUSES } = require('./orders.constants');

const TIME_ZONE = 'Asia/Tashkent';
const UNITS = { today: 'day', week: 'week', month: 'month' };

/** -> { start, count, byStatus: { new: n, ... }, revenue, average } */
async function periodStats(period) {
  const unit = UNITS[period];
  if (!unit) throw new Error(`Noma'lum davr: ${period}`);
  const { rows } = await db.query(
    `WITH b AS (SELECT date_trunc($1::text, NOW() AT TIME ZONE '${TIME_ZONE}') AT TIME ZONE '${TIME_ZONE}' AS start)
     SELECT b.start, o.status, COUNT(o.id)::int AS cnt, COALESCE(SUM(o.total_amount), 0) AS amount
     FROM b LEFT JOIN orders o ON o.created_at >= b.start
     GROUP BY b.start, o.status`,
    [unit]
  );
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  let count = 0;
  let revenue = 0;
  let paidCount = 0;
  for (const r of rows) {
    if (!r.status) continue;
    byStatus[r.status] = r.cnt;
    count += r.cnt;
    if (r.status !== 'cancelled') {
      revenue += Number(r.amount);
      paidCount += r.cnt;
    }
  }
  return {
    start: rows[0] && rows[0].start,
    count,
    byStatus,
    revenue: Math.round(revenue * 100) / 100,
    average: paidCount ? Math.round((revenue / paidCount) * 100) / 100 : 0,
  };
}

/** Oxirgi N kunda eng ko'p sotilgan mahsulotlar (bekor qilinganlarsiz) */
async function topProducts(days = 7, limit = 10) {
  const { rows } = await db.query(
    `SELECT MAX(oi.product_name) AS name, MAX(oi.unit) AS unit,
            SUM(oi.quantity)::int AS quantity, SUM(oi.total_price) AS amount
     FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.created_at >= NOW() - make_interval(days => $1) AND o.status <> 'cancelled'
     GROUP BY COALESCE(oi.product_id::text, 'name:' || oi.product_name)
     ORDER BY quantity DESC, amount DESC
     LIMIT $2`,
    [days, limit]
  );
  return rows;
}

/** stock_quantity <= chegara bo'lgan mahsulotlar, kamidan ko'piga */
async function lowStockProducts(threshold) {
  const { rows } = await db.query(
    `SELECT id, name, unit, stock_quantity, status FROM products
     WHERE stock_quantity <= $1 ORDER BY stock_quantity, name, id`,
    [threshold]
  );
  return rows;
}

module.exports = { periodStats, topProducts, lowStockProducts };
