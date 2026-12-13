/**
 * MIJOZ AKKAUNTLARI — Telegram orqali kirish (parol va SMS'siz).
 *
 * Oqim:
 *  1. Sayt:  POST /api/customer/auth/start            -> { loginToken }  (10 daqiqa)
 *            t.me/<bot>?start=login_<loginToken> ni ochadi va har 2 soniyada /auth/poll qiladi.
 *  2. Bot:   /start login_<token>  -> attachTelegramUser(): so'rov shu Telegram foydalanuvchisiga bog'lanadi.
 *            - akkaunti bor bo'lsa: "✅ Kirishni tasdiqlash" tugmasi -> confirmLogin()
 *            - yo'q bo'lsa: "📱 Raqamni yuborish" (request_contact) -> verifyContact():
 *              Telegram raqamni o'zi tasdiqlaydi (contact.user_id === from.id), akkaunt yaratiladi/bog'lanadi.
 *  3. Sayt:  POST /api/customer/auth/poll { loginToken } -> tasdiqlangan bo'lsa BIR MARTA sessiya beradi.
 *
 * Tokenlar xodimlarnikidan ALOHIDA kalit bilan imzolanadi: mijoz tokeni bilan panelga kirib bo'lmaydi
 * (va aksincha). Refresh token bazada faqat sha256 ko'rinishida, har refresh'da almashtiriladi.
 *
 * Hodisa: user.customer_verified { customerId, phone } — telefon Telegram orqali tasdiqlanganda
 *         (shop moduli shu raqam bilan berilgan akkauntsiz buyurtmalarni akkauntga bog'laydi).
 */
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const db = require('../../core/db');
const bus = require('../../core/bus');
const HttpError = require('../../core/httpError');
const { jwtAccessSecret } = require('../../core/env');
const { generateRefreshToken, sha256 } = require('./tokens');

const ACCESS_TTL = '15m';
const REFRESH_TTL_DAYS = 30;
const LOGIN_TTL_MINUTES = 10;
const LOGIN_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/; // 32 bayt base64url

// Xodim tokenlaridan farqli kalit: HMAC(JWT_ACCESS_SECRET, maqsad). Yangi sozlama kerak emas.
const customerSecret = () => crypto.createHmac('sha256', jwtAccessSecret).update('customer-access-v1').digest('hex');

/** Telefonni faqat raqamlarga keltiradi: "+998 90 123-45-67" -> "998901234567"; 9 xonali -> 998 qo'shiladi */
function normalizePhone(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length === 9) return `998${d}`;
  return d.length >= 7 && d.length <= 15 ? d : null;
}

function toCustomer(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    phone: row.phone,
    telegramUsername: row.telegram_username,
    tokenVersion: row.token_version,
  };
}

const publicCustomer = ({ tokenVersion, ...c }) => c;

async function findActive(id, client = db) {
  const { rows } = await client.query('SELECT * FROM customers WHERE id = $1 AND is_active', [id]);
  return rows[0] ? toCustomer(rows[0]) : null;
}

async function findByTelegram(telegramUserId, client = db) {
  const { rows } = await client.query('SELECT * FROM customers WHERE telegram_user_id = $1 AND is_active', [telegramUserId]);
  return rows[0] ? toCustomer(rows[0]) : null;
}

// ---------------------------------------------------------------- tokenlar

function signAccess(customer) {
  return jwt.sign({ sub: String(customer.id), tv: customer.tokenVersion, typ: 'customer' }, customerSecret(), {
    algorithm: 'HS256', expiresIn: ACCESS_TTL,
  });
}

/** Access token -> faol mijoz yoki xato (401) */
async function resolveAccessToken(token) {
  let payload;
  try {
    payload = jwt.verify(token, customerSecret(), { algorithms: ['HS256'] });
  } catch (err) {
    const expired = err.name === 'TokenExpiredError';
    throw new HttpError(401, expired ? 'Sessiya muddati tugadi' : 'Token noto\'g\'ri', undefined, expired ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID');
  }
  const id = Number(payload.sub);
  const customer = payload.typ === 'customer' && Number.isInteger(id) && id > 0 ? await findActive(id) : null;
  if (!customer || customer.tokenVersion !== payload.tv) {
    throw new HttpError(401, 'Sessiya tugadi. Qaytadan kiring', undefined, 'UNAUTHORIZED');
  }
  return customer;
}

async function issueSession(client, customer, meta = {}) {
  const refreshToken = generateRefreshToken();
  const { rows } = await client.query(
    `INSERT INTO customer_sessions (customer_id, token_hash, expires_at, user_agent, ip)
     VALUES ($1, $2, NOW() + make_interval(days => $3), $4, $5) RETURNING id`,
    [customer.id, sha256(refreshToken), REFRESH_TTL_DAYS,
      meta.userAgent ? String(meta.userAgent).slice(0, 300) : null, meta.ip ? String(meta.ip).slice(0, 64) : null]
  );
  return { sessionId: rows[0].id, accessToken: signAccess(customer), refreshToken, customer: publicCustomer(customer) };
}

// ---------------------------------------------------------------- kirish so'rovi (sayt <-> bot)

async function createLoginRequest(meta = {}) {
  const loginToken = crypto.randomBytes(32).toString('base64url');
  const { rows } = await db.query(
    `INSERT INTO customer_login_requests (token_hash, ip, expires_at)
     VALUES ($1, $2, NOW() + make_interval(mins => $3)) RETURNING expires_at`,
    [sha256(loginToken), meta.ip ? String(meta.ip).slice(0, 64) : null, LOGIN_TTL_MINUTES]
  );
  return { loginToken, expiresAt: rows[0].expires_at };
}

/**
 * Bot: /start login_<token>. So'rovni shu Telegram foydalanuvchisiga bog'laydi (boshqasiga bog'langan bo'lsa — rad).
 * -> { ok: false } | { ok: true, customer | null }
 */
async function attachTelegramUser(loginToken, telegramUserId) {
  if (!LOGIN_TOKEN_RE.test(String(loginToken || ''))) return { ok: false };
  const { rows } = await db.query(
    `UPDATE customer_login_requests SET telegram_user_id = $2
     WHERE token_hash = $1 AND status = 'pending' AND expires_at > NOW()
       AND (telegram_user_id IS NULL OR telegram_user_id = $2)
     RETURNING token_hash`,
    [sha256(loginToken), telegramUserId]
  );
  if (!rows.length) return { ok: false };
  return { ok: true, customer: await findByTelegram(telegramUserId) };
}

/** Bot: akkaunti bor foydalanuvchi "Kirishni tasdiqlash" ni bosdi -> true/false */
async function confirmLogin(loginToken, telegramUserId) {
  if (!LOGIN_TOKEN_RE.test(String(loginToken || ''))) return false;
  const customer = await findByTelegram(telegramUserId);
  if (!customer) return false;
  const { rowCount } = await db.query(
    `UPDATE customer_login_requests SET status = 'confirmed', customer_id = $3
     WHERE token_hash = $1 AND status = 'pending' AND expires_at > NOW() AND telegram_user_id = $2`,
    [sha256(loginToken), telegramUserId, customer.id]
  );
  return rowCount === 1;
}

/**
 * Bot: foydalanuvchi "Raqamni yuborish" orqali O'Z raqamini yubordi (contact.user_id === from.id — bot tekshiradi).
 * Akkaunt topiladi yoki yaratiladi, Telegram'ga bog'lanadi; shu foydalanuvchining kutayotgan kirish so'rovi tasdiqlanadi.
 * -> { customer, loginConfirmed, created }
 */
async function verifyContact({ telegramUserId, chatId, username, phone: rawPhone, fullName }) {
  const phone = normalizePhone(rawPhone);
  if (!phone) throw new HttpError(400, 'Telefon raqami noto\'g\'ri');
  const name = String(fullName || '').trim().slice(0, 150) || 'Mijoz';

  return db.withTransaction(async (client) => {
    let created = false;
    let row = (await client.query('SELECT * FROM customers WHERE telegram_user_id = $1 FOR UPDATE', [telegramUserId])).rows[0];
    if (row && row.phone !== phone) {
      // Telegram'dagi raqam o'zgargan: boshqa akkauntda band bo'lmasa — yangilaymiz
      const taken = await client.query('SELECT 1 FROM customers WHERE phone = $1 AND id <> $2', [phone, row.id]);
      if (!taken.rowCount) {
        row = (await client.query('UPDATE customers SET phone = $2, updated_at = NOW() WHERE id = $1 RETURNING *', [row.id, phone])).rows[0];
      }
    }
    if (!row) {
      row = (await client.query('SELECT * FROM customers WHERE phone = $1 FOR UPDATE', [phone])).rows[0];
      if (row) {
        // Shu raqamli akkaunt bor (masalan Telegram akkaunti almashgan) — yangi Telegram'ga bog'laymiz
        row = (await client.query(
          `UPDATE customers SET telegram_user_id = $2, updated_at = NOW() WHERE id = $1 RETURNING *`, [row.id, telegramUserId]
        )).rows[0];
      } else {
        row = (await client.query(
          `INSERT INTO customers (phone, full_name, telegram_user_id) VALUES ($1, $2, $3) RETURNING *`,
          [phone, name, telegramUserId]
        )).rows[0];
        created = true;
      }
    }
    row = (await client.query(
      `UPDATE customers SET telegram_chat_id = $2, telegram_username = $3, updated_at = NOW() WHERE id = $1 RETURNING *`,
      [row.id, chatId, username ? String(username).slice(0, 64) : null]
    )).rows[0];

    const { rowCount } = await client.query(
      `UPDATE customer_login_requests SET status = 'confirmed', customer_id = $2
       WHERE token_hash = (
         SELECT token_hash FROM customer_login_requests
         WHERE telegram_user_id = $1 AND status = 'pending' AND expires_at > NOW()
         ORDER BY created_at DESC LIMIT 1)`,
      [telegramUserId, row.id]
    );
    await bus.publish(client, 'user.customer_verified', { customerId: row.id, phone: row.phone });
    return { customer: publicCustomer(toCustomer(row)), loginConfirmed: rowCount === 1, created };
  });
}

/** Sayt: tasdiqlangan so'rovni BIR MARTA sessiyaga almashtiradi. Hali tasdiqlanmagan bo'lsa — { status: 'pending' } */
async function pollLogin(loginToken, meta = {}) {
  if (!LOGIN_TOKEN_RE.test(String(loginToken || ''))) {
    throw new HttpError(400, 'Kirish so\'rovi noto\'g\'ri', undefined, 'LOGIN_INVALID');
  }
  return db.withTransaction(async (client) => {
    const { rows } = await client.query(
      'SELECT * FROM customer_login_requests WHERE token_hash = $1 FOR UPDATE', [sha256(loginToken)]
    );
    const req = rows[0];
    if (!req || req.status === 'consumed' || new Date(req.expires_at) <= new Date()) {
      throw new HttpError(410, 'Kirish so\'rovi eskirgan. Qaytadan "Telegram orqali kirish" ni bosing', undefined, 'LOGIN_EXPIRED');
    }
    if (req.status === 'pending') return { status: 'pending', started: req.telegram_user_id !== null };

    const customer = await findActive(req.customer_id, client);
    if (!customer) throw new HttpError(410, 'Akkaunt topilmadi yoki bloklangan', undefined, 'LOGIN_EXPIRED');
    await client.query(`UPDATE customer_login_requests SET status = 'consumed' WHERE token_hash = $1`, [req.token_hash]);
    await client.query('UPDATE customers SET last_login_at = NOW() WHERE id = $1', [customer.id]);
    const { sessionId, ...session } = await issueSession(client, customer, meta);
    return { status: 'confirmed', ...session };
  });
}

async function refresh(refreshToken, meta = {}) {
  if (typeof refreshToken !== 'string' || !refreshToken || refreshToken.length > 200) {
    throw new HttpError(401, 'Sessiya tugadi. Qaytadan kiring', undefined, 'SESSION_EXPIRED');
  }
  const result = await db.withTransaction(async (client) => {
    const { rows } = await client.query('SELECT * FROM customer_sessions WHERE token_hash = $1 FOR UPDATE', [sha256(refreshToken)]);
    const s = rows[0];
    if (!s || new Date(s.expires_at) <= new Date()) {
      throw new HttpError(401, 'Sessiya tugadi. Qaytadan kiring', undefined, 'SESSION_EXPIRED');
    }
    if (s.revoked_at) {
      // Almashtirilgan token qayta keldi — o'g'irlangan bo'lishi mumkin: barcha sessiyalar yopiladi
      await client.query('UPDATE customer_sessions SET revoked_at = NOW() WHERE customer_id = $1 AND revoked_at IS NULL', [s.customer_id]);
      return { reuse: true };
    }
    const customer = await findActive(s.customer_id, client);
    if (!customer) throw new HttpError(401, 'Sessiya tugadi. Qaytadan kiring', undefined, 'SESSION_EXPIRED');
    const { sessionId, ...session } = await issueSession(client, customer, meta);
    await client.query('UPDATE customer_sessions SET revoked_at = NOW(), replaced_by = $2 WHERE id = $1', [s.id, sessionId]);
    return session;
  });
  if (result.reuse) throw new HttpError(401, 'Sessiya yopildi. Qaytadan kiring', undefined, 'SESSION_REVOKED');
  return result;
}

async function logout(refreshToken) {
  if (typeof refreshToken !== 'string' || !refreshToken) return;
  await db.query('UPDATE customer_sessions SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL', [sha256(refreshToken)]);
}

async function updateName(customerId, fullName) {
  const name = String(fullName || '').trim();
  if (name.length < 2 || name.length > 150) throw new HttpError(400, 'Ism 2–150 belgi bo\'lsin', { fullName: 'Noto\'g\'ri' });
  const { rows } = await db.query('UPDATE customers SET full_name = $2, updated_at = NOW() WHERE id = $1 RETURNING *', [customerId, name]);
  return publicCustomer(toCustomer(rows[0]));
}

/** Mijozga Telegram'da yozish uchun: faol mijozning chat ID'si yoki null */
async function telegramChatOf(customerId) {
  const { rows } = await db.query(
    'SELECT telegram_chat_id FROM customers WHERE id = $1 AND is_active AND telegram_chat_id IS NOT NULL', [customerId]
  );
  return rows[0] ? rows[0].telegram_chat_id : null;
}

/** Davriy tozalash (maintenance.js) */
async function cleanupExpired(client = db) {
  await client.query(`DELETE FROM customer_login_requests WHERE expires_at < NOW() - INTERVAL '1 day'`);
  // Bekor qilinganlar muddati tugaguncha saqlanadi — qayta ishlatilsa o'g'irlikni aniqlash uchun
  await client.query(`DELETE FROM customer_sessions WHERE expires_at < NOW() - INTERVAL '1 day'`);
}

module.exports = {
  normalizePhone, resolveAccessToken, createLoginRequest, attachTelegramUser, confirmLogin, verifyContact,
  pollLogin, refresh, logout, updateName, findActive, publicCustomer, cleanupExpired, telegramChatOf, LOGIN_TOKEN_RE,
};
