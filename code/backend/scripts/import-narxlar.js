/**
 * Narxlar ro'yxatini (database/seed/narxlar.json) saytga joylaydi:
 *   node scripts/import-narxlar.js --qoldiq=1000 [--namuna-yashir]
 *  - mahsulot SKU bo'yicha topiladi: bor bo'lsa nomi, narxi, birligi va kategoriyasi yangilanadi (QOLDIG'I va rasmi saqlanadi),
 *    yo'q bo'lsa --qoldiq dagi qoldiq bilan qo'shiladi. Qayta ishga tushirish xavfsiz.
 *  - --namuna-yashir: dastlabki 29 ta namuna mahsulot va ularning bo'shab qolgan kategoriyalari "inactive" bo'ladi.
 *    Hech narsa o'chirilmaydi — paneldan qaytarsa bo'ladi.
 * Hammasi bitta tranzaksiyada: xato chiqsa, hech narsa o'zgarmaydi.
 */
require('dotenv').config();
const path = require('path');
const { Client } = require('pg');
const { connectionConfig } = require('../src/core/db');
const items = require(path.join('..', '..', 'database', 'seed', 'narxlar.json'));

const CATEGORIES = {
  'Dumaloq truba': ['truba', 'Dumaloq po\'lat trubalar'],
  'Kvadrat profil': ['kvadrat', 'Kvadrat kesimli profil trubalar'],
  "To'rtburchak profil": ['tortburchak', "To'g'ri to'rtburchak kesimli profil trubalar"],
  Ugolok: ['ugolok', "Po'lat burchaklik"],
  Shveller: ['shveller', "Po'lat shvellerlar"],
  'List metall': ['list', "Po'lat listlar"],
  Sim: ['sim', "Po'lat sim"],
};
const SAMPLE_SKUS = ['SEM-400', 'SEM-500', 'GIP-30', 'YEL-25', 'GSH-QZL', 'GZB-200', 'PNB-100', 'ARM-12', 'ARM-10', 'PRF-4020',
  'SIM-1', 'BOY-EM20', 'BOY-FS15', 'GRN-10', 'PPR-20', 'PPR-25', 'KRN-12', 'SMS-OSH', 'KBL-325', 'RZT-2', 'AVT-16', 'LED-12',
  'PRF-800', 'SHR-18', 'RUL-5', 'BLG-500', 'FNR-18', 'OSB-9', 'TXT-50'];

async function main() {
  const arg = process.argv.find((a) => a.startsWith('--qoldiq='));
  const stock = arg ? Number(arg.split('=')[1]) : NaN;
  if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) throw new Error('--qoldiq=<butun son> yozing, masalan --qoldiq=1000');

  const client = new Client(connectionConfig());
  await client.connect();
  try {
    await client.query('BEGIN');
    const ids = {};
    for (const [name, [, description]] of Object.entries(CATEGORIES)) {
      const { rows } = await client.query(
        `INSERT INTO categories (name, description) VALUES ($1, $2)
         ON CONFLICT (name) DO UPDATE SET status = 'active' RETURNING id`, [name, description]);
      ids[name] = rows[0].id;
    }
    let added = 0;
    // Katalogda "Avval yangilari" (id DESC) turadi: teskari tartibda qo'shsak, ro'yxat saytda o'z tartibida chiqadi
    for (const it of [...items].reverse()) {
      const { rows } = await client.query(
        `INSERT INTO products (name, category_id, sku, description, unit, price, stock_quantity, image_url)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name, category_id = EXCLUDED.category_id, unit = EXCLUDED.unit,
           price = EXCLUDED.price, description = EXCLUDED.description, status = 'active',
           image_url = COALESCE(products.image_url, EXCLUDED.image_url)
         RETURNING (xmax = 0) AS inserted`,
        [it.name, ids[it.category], it.sku, `${it.name}. Narx 1 ${it.unit} uchun.`, it.unit, it.price, stock, `/katalog/${CATEGORIES[it.category][0]}.svg`]);
      if (rows[0].inserted) added += 1;
    }
    let hidden = 0;
    if (process.argv.includes('--namuna-yashir')) {
      const r = await client.query(`UPDATE products SET status = 'inactive' WHERE sku = ANY($1) AND status = 'active' RETURNING category_id`, [SAMPLE_SKUS]);
      hidden = r.rowCount;
      await client.query(
        `UPDATE categories c SET status = 'inactive' WHERE c.id = ANY($1::int[])
         AND NOT EXISTS (SELECT 1 FROM products p WHERE p.category_id = c.id AND p.status = 'active')`, [r.rows.map((x) => x.category_id)]);
    }
    await client.query('COMMIT');
    console.log(`✅ Qo'shildi: ${added}, yangilandi: ${items.length - added}, yashirilgan namuna: ${hidden}`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => { console.error(`❌ ${err.message}`); process.exit(1); });
