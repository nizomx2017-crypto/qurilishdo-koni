/**
 * Mahsulot rasmlari (product_images jadvali, BYTEA).
 *  setImage    — panel: rasm yuklash/almashtirish. Turi fayl ichidagi "sehrli baytlar" bo'yicha tekshiriladi
 *                (brauzer aytgan Content-Type ga ishonilmaydi). products.image_url yangilanadi:
 *                /api/products/<id>/image?v=<hash> — hash o'zgargani uchun keshni tozalash shart emas.
 *  removeImage — panel: rasmni o'chirish (image_url bo'shatiladi).
 *  getImage    — ochiq: rasmni berish (uzoq muddat keshlanadi).
 */
const crypto = require('crypto');
const db = require('../../core/db');
const HttpError = require('../../core/httpError');

const MAX_BYTES = 2 * 1024 * 1024;
const MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Fayl boshidagi baytlar bo'yicha haqiqiy turi (yoki null) */
function sniffMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

const imageUrl = (productId, sha) => `/api/products/${productId}/image?v=${sha.slice(0, 12)}`;

async function setImage(productId, buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    throw new HttpError(400, 'Rasm yuborilmadi (JPEG, PNG yoki WebP)', undefined, 'IMAGE_REQUIRED');
  }
  if (buffer.length > MAX_BYTES) throw new HttpError(413, 'Rasm 2 MB dan katta', undefined, 'IMAGE_TOO_LARGE');
  const mime = sniffMime(buffer);
  if (!mime) throw new HttpError(415, 'Faqat JPEG, PNG yoki WebP rasm yuklash mumkin', undefined, 'IMAGE_TYPE');

  const sha = crypto.createHash('sha256').update(buffer).digest('hex');
  return db.withTransaction(async (client) => {
    const { rowCount } = await client.query('SELECT 1 FROM products WHERE id = $1 FOR UPDATE', [productId]);
    if (!rowCount) throw new HttpError(404, 'Mahsulot topilmadi');
    await client.query(
      `INSERT INTO product_images (product_id, mime, data, size, sha256) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (product_id) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, size = EXCLUDED.size,
         sha256 = EXCLUDED.sha256, updated_at = NOW()`,
      [productId, mime, buffer, buffer.length, sha]
    );
    const url = imageUrl(productId, sha);
    await client.query('UPDATE products SET image_url = $2 WHERE id = $1', [productId, url]);
    return { image_url: url, size: buffer.length, mime };
  });
}

async function removeImage(productId) {
  return db.withTransaction(async (client) => {
    const { rowCount } = await client.query('SELECT 1 FROM products WHERE id = $1 FOR UPDATE', [productId]);
    if (!rowCount) throw new HttpError(404, 'Mahsulot topilmadi');
    await client.query('DELETE FROM product_images WHERE product_id = $1', [productId]);
    await client.query('UPDATE products SET image_url = NULL WHERE id = $1', [productId]);
    return { image_url: null };
  });
}

async function getImage(productId) {
  const { rows } = await db.query('SELECT mime, data, size, sha256 FROM product_images WHERE product_id = $1', [productId]);
  return rows[0] || null;
}

module.exports = { setImage, removeImage, getImage, sniffMime, MIME_TYPES, MAX_BYTES };
