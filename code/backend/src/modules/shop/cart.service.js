/**
 * Kirgan mijozning savatchasi (customer_cart_items) — hamma qurilmada bir xil.
 * Faqat { product_id, quantity }: narx va qoldiq har safar katalogdan olinadi, buyurtmada server qayta hisoblaydi.
 * Savatcha mahsulotni BAND QILMAYDI — qoldiq faqat buyurtma tasdiqlanganda kamayadi.
 *
 *  getCart      — joriy savatcha
 *  replaceCart  — butunlay almashtirish (sayt har o'zgarishdan keyin yuboradi; oxirgi yozgan "yutadi")
 *  mergeCart    — kirishda: brauzerdagi (akkauntsiz) savatcha qo'shiladi; bir xil mahsulotda KATTAROQ miqdor olinadi
 *                 (bir nechta tab bir vaqtda birlashtirsa ham miqdor ikki barobar bo'lib ketmaydi)
 *  removeOrdered — buyurtma berilganda o'sha mahsulotlar savatchadan olinadi (buyurtma tranzaksiyasida)
 * Mavjud bo'lmagan mahsulot ID'lari jimgina tashlab yuboriladi (o'chirilgan mahsulot savatchani buzmasin).
 */
const db = require('../../core/db');
const HttpError = require('../../core/httpError');

const MAX_LINES = 50;
const MAX_QTY = 10000;

/** [{ product_id, quantity }] -> tekshirilgan, takrorlari birlashtirilgan Map(productId -> qty). Bo'sh ro'yxat ham mumkin */
function normalize(raw) {
  if (!Array.isArray(raw)) throw new HttpError(400, 'Savatcha noto\'g\'ri', { items: 'Ro\'yxat bo\'lishi kerak' });
  if (raw.length > MAX_LINES) throw new HttpError(400, `Savatchada ${MAX_LINES} tadan ko'p mahsulot bo'lmasin`);
  const map = new Map();
  for (const it of raw) {
    const id = Number(it && it.product_id);
    const qty = Number(it && it.quantity);
    if (!Number.isInteger(id) || id <= 0 || id > 2147483647 || !Number.isInteger(qty) || qty < 1) {
      throw new HttpError(400, 'Savatchadagi mahsulot yoki miqdor noto\'g\'ri', { items: 'Noto\'g\'ri' });
    }
    map.set(id, Math.min(MAX_QTY, Math.max(map.get(id) || 0, qty)));
  }
  return map;
}

async function getCart(customerId, client = db) {
  const { rows } = await client.query(
    `SELECT product_id, quantity FROM customer_cart_items WHERE customer_id = $1 ORDER BY updated_at, product_id`,
    [customerId]
  );
  return { items: rows };
}

/** Faqat mavjud mahsulotlar yoziladi */
async function upsert(client, customerId, map, mode) {
  if (!map.size) return;
  const ids = [...map.keys()];
  const qtys = ids.map((id) => map.get(id));
  const onConflict = mode === 'merge'
    ? 'quantity = GREATEST(customer_cart_items.quantity, EXCLUDED.quantity)'
    : 'quantity = EXCLUDED.quantity';
  await client.query(
    `INSERT INTO customer_cart_items (customer_id, product_id, quantity)
     SELECT $1, v.id, v.qty FROM unnest($2::int[], $3::int[]) AS v(id, qty)
     JOIN products p ON p.id = v.id
     ON CONFLICT (customer_id, product_id) DO UPDATE SET ${onConflict}, updated_at = NOW()`,
    [customerId, ids, qtys]
  );
}

async function replaceCart(customerId, rawItems) {
  const map = normalize(rawItems);
  return db.withTransaction(async (client) => {
    await client.query(
      'DELETE FROM customer_cart_items WHERE customer_id = $1 AND NOT (product_id = ANY($2::int[]))',
      [customerId, [...map.keys()]]
    );
    await upsert(client, customerId, map, 'replace');
    return getCart(customerId, client);
  });
}

async function mergeCart(customerId, rawItems) {
  const map = normalize(rawItems);
  return db.withTransaction(async (client) => {
    await upsert(client, customerId, map, 'merge');
    // Birlashgandan keyin ham chegaradan oshmasin: eng eskilari qoladi
    await client.query(
      `DELETE FROM customer_cart_items WHERE customer_id = $1 AND product_id IN (
         SELECT product_id FROM customer_cart_items WHERE customer_id = $1
         ORDER BY updated_at, product_id OFFSET $2)`,
      [customerId, MAX_LINES]
    );
    return getCart(customerId, client);
  });
}

/** Buyurtma tranzaksiyasi ichida: buyurtma qilingan mahsulotlar savatchadan olinadi */
async function removeOrdered(client, customerId, productIds) {
  if (!customerId || !productIds.length) return;
  await client.query(
    'DELETE FROM customer_cart_items WHERE customer_id = $1 AND product_id = ANY($2::int[])', [customerId, productIds]
  );
}

module.exports = { getCart, replaceCart, mergeCart, removeOrdered, MAX_LINES, MAX_QTY };
