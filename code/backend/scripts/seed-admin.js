/**
 * Boshlang'ich admin:  npm run db:seed-admin [-- --reset] [-- --only-with-env]
 *   ADMIN_USERNAME         — username (bo'sh bo'lsa: admin)
 *   ADMIN_INITIAL_PASSWORD — admin paroli (kamida 8 belgi, harf + raqam). MAJBURIY: skript tasodifiy parol
 *                            yaratmaydi (aks holda parol loglar orasida yo'qolib, admin kira olmay qoladi).
 *
 *   (flagsiz)        shu username bilan xodim bor bo'lsa — hech narsa o'zgartirilmaydi;
 *   --reset          bor bo'lsa — qulf ochiladi (failed_attempts = 0, locked_until = NULL), faollashtiriladi,
 *                    parol env'dagi parolga almashtiriladi, token_version++ va barcha sessiyalar yopiladi;
 *   --only-with-env  ADMIN_INITIAL_PASSWORD berilmagan bo'lsa xato emas, shunchaki hech narsa qilmaydi
 *                    (Render start'i va db:init uchun).
 * Parol DOIMIY: kirishda almashtirish talab qilinmaydi (xohlasa panelda o'zi almashtiradi).
 * Bazada faqat bcrypt hash saqlanadi; parol konsolga chiqarilmaydi.
 */
require('dotenv').config();
const { Client } = require('pg');
const { connectionConfig } = require('../src/core/db');
const {
  normalizeUsername, isValidUsername, passwordProblem, hashPassword,
} = require('../src/modules/user/password');

async function seedAdmin(client, { reset = false, onlyWithEnv = false, log = console.log } = {}) {
  const username = normalizeUsername(process.env.ADMIN_USERNAME || process.env.ADMIN_LOGIN || 'admin');
  if (!isValidUsername(username)) throw new Error('ADMIN_USERNAME: 3–32 belgi, faqat a-z, 0-9, _ va .');

  const given = process.env.ADMIN_INITIAL_PASSWORD || '';
  if (given) {
    const problem = passwordProblem(given, username);
    if (problem) throw new Error(`ADMIN_INITIAL_PASSWORD: ${problem}`);
  }

  const existing = (await client.query('SELECT id FROM users WHERE LOWER(username) = $1', [username])).rows[0];
  if (existing && !reset) {
    log(`ℹ️  "${username}" allaqachon mavjud — o'zgartirilmadi (parolni almashtirish: npm run db:seed-admin -- --reset)`);
    return null;
  }
  if (!given) {
    if (onlyWithEnv) {
      log(`⚠️  ADMIN_INITIAL_PASSWORD bo'sh — admin ${existing ? "o'zgartirilmadi" : 'yaratilmadi'}. `
        + '.env ga parol yozing va: npm run db:seed-admin' + (existing ? ' -- --reset' : ''));
      return null;
    }
    throw new Error('ADMIN_INITIAL_PASSWORD .env da berilmagan. Parol yozing (kamida 8 belgi, harf + raqam) '
      + `va qayta ishga tushiring: npm run db:seed-admin${existing ? ' -- --reset' : ''}`);
  }

  const password = given;
  const passwordHash = await hashPassword(password);

  if (existing) {
    await client.query('BEGIN');
    try {
      await client.query(
        `UPDATE users SET password_hash = $1, password_changed_at = NOW(), token_version = token_version + 1,
           failed_attempts = 0, locked_until = NULL, is_active = TRUE, updated_at = NOW()
         WHERE id = $2`,
        [passwordHash, existing.id]
      );
      await client.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [existing.id]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }
    log(`✅ "${username}": qulf ochildi, parol almashtirildi, barcha sessiyalar yopildi.`);
  } else {
    const role = (await client.query("SELECT id FROM roles WHERE type = 'ADMIN' ORDER BY id LIMIT 1")).rows[0];
    if (!role) throw new Error('ADMIN turidagi role topilmadi. Avval: npm run db:migrate');
    await client.query(
      `INSERT INTO users (full_name, username, password_hash, password_changed_at, role_id, is_active)
       VALUES ($1, $2, $3, NOW(), $4, TRUE)`,
      ['Administrator', username, passwordHash, role.id]
    );
    log(`✅ Admin yaratildi. Username: ${username}`);
  }

  log('🔑 Parol: .env dagi ADMIN_INITIAL_PASSWORD (doimiy). Kirish: /panel/login');
  return { username, password, reset: Boolean(existing) };
}

module.exports = { seedAdmin };

if (require.main === module) {
  (async () => {
    const client = new Client(connectionConfig());
    await client.connect();
    try {
      await seedAdmin(client, {
        reset: process.argv.includes('--reset'),
        onlyWithEnv: process.argv.includes('--only-with-env'),
      });
    } finally {
      await client.end();
    }
  })().catch((err) => {
    console.error('❌ Xato:', err.message);
    process.exit(1);
  });
}
