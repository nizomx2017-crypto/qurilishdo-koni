// PostgreSQL ulanishi (connection pool)
//  - DATABASE_URL berilsa (masalan Supabase), shu ishlatiladi;
//  - aks holda lokal DB_HOST / DB_PORT / DB_NAME / DB_USER / DB_PASSWORD.
const { Pool, types } = require('pg');

// NUMERIC ustunlarni JS'da son sifatida olish (default'da string keladi)
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));

/**
 * SSL kerakmi? DB_SSL=true|false aniq yozilsa — shunisi.
 * Yozilmasa: DATABASE_URL'da supabase bo'lsa yoqiladi, lokal bazada o'chiq.
 * Supabase pooler sertifikati o'z-o'zidan imzolangan, shuning uchun rejectUnauthorized: false.
 */
function sslOption(url) {
  const flag = String(process.env.DB_SSL || '').toLowerCase();
  const enabled = flag ? flag === 'true' : /supabase\.(co|com)/.test(url || '');
  return enabled ? { rejectUnauthorized: false } : false;
}

/** Ulanish sozlamalari. database berilsa — shu baza nomi bilan (faqat lokal rejimda). */
function connectionConfig(database) {
  const url = process.env.DATABASE_URL;
  if (url) return { connectionString: url, ssl: sslOption(url) };
  return {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    database: database || process.env.DB_NAME || 'qurilish_dokoni',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    ssl: sslOption(''),
  };
}

// Vaqt chegaralari: baza "qotib" qolsa so'rovlar cheksiz osilib turmasin (aks holda pool to'lib, sayt butunlay to'xtaydi)
//  - connectionTimeoutMillis: pool'dan ulanish olish yoki yangi ulanish ochish uchun ko'pi bilan 10s;
//  - statement_timeout: bitta SQL so'rov ko'pi bilan 30s (DB_STATEMENT_TIMEOUT_MS bilan o'zgartiriladi);
//  - idle_in_transaction_session_timeout: tranzaksiya ochiq qolib ketsa qulflarni 60s da bo'shatadi.
const pool = new Pool({
  ...connectionConfig(),
  max: Number(process.env.DB_POOL_MAX || 10),
  connectionTimeoutMillis: 10 * 1000,
  idleTimeoutMillis: 30 * 1000,
  statement_timeout: Number(process.env.DB_STATEMENT_TIMEOUT_MS || 30 * 1000),
  idle_in_transaction_session_timeout: 60 * 1000,
});

// Bo'sh turgan ulanish uzilsa (masalan Supabase pooler uni yopsa) pool 'error' chiqaradi.
// Handler bo'lmasa Node jarayoni yiqiladi — shuning uchun faqat logga yozamiz, pool o'zi yangi ulanish ochadi.
pool.on('error', (err) => {
  console.error('PostgreSQL: bo\'sh ulanishda xato:', err.code || '', err.message);
});

/** Oddiy so'rov */
function query(text, params) {
  return pool.query(text, params);
}

/**
 * Tranzaksiya: ichidagi barcha so'rovlar yoki birga bajariladi, yoki birortasi ham bajarilmaydi.
 * Masalan: buyurtma yozilib, mahsulot qoldig'i kamaymay qolishi mumkin emas.
 */
async function withTransaction(fn) {
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    // ROLLBACK ham xato bersa (ulanish uzilgan), asl xatoni yo'qotmaymiz va ulanishni pool'ga qaytarmaymiz
    try {
      await client.query('ROLLBACK');
    } catch {
      broken = true;
    }
    throw err;
  } finally {
    client.release(broken);
  }
}

module.exports = { pool, query, withTransaction, connectionConfig };
