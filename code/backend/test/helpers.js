/**
 * Test muhiti: alohida baza (standart: qurilish_dokoni_test), har bir test fayli boshida noldan quriladi.
 * XAVFSIZLIK: .env dagi DATABASE_URL (masalan Supabase) testda HECH QACHON ishlatilmaydi —
 * aks holda testlar ishlab turgan bazani tozalab yuborardi. Bulut test bazasi kerak bo'lsa: TEST_DATABASE_URL.
 */
process.env.NODE_ENV = 'test';
process.env.DB_NAME = process.env.TEST_DB_NAME || 'qurilish_dokoni_test';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
else delete process.env.DATABASE_URL;
if (!process.env.DATABASE_URL && !/test/i.test(process.env.DB_NAME)) {
  throw new Error('Test bazasi nomida "test" bo\'lishi shart (TEST_DB_NAME)');
}

process.env.JWT_ACCESS_SECRET = 'test-access-secret-0123456789-0123456789-abcdef';
process.env.CAPTCHA_SECRET = 'test-captcha-secret-0123456789-0123456789-abcdef';
process.env.ADMIN_USERNAME = 'admin';
process.env.ADMIN_INITIAL_PASSWORD = 'Boshlang1ch';
delete process.env.ADMIN_LOGIN;
delete process.env.ADMIN_INITIAL_CODE;
delete process.env.FRONTEND_URL;
delete process.env.CORS_ORIGIN;
// Telegram: .env dagi haqiqiy token testga kirmasin va Telegram API'ga haqiqiy so'rov umuman ketmasin
delete process.env.TELEGRAM_BOT_TOKEN;
delete process.env.TELEGRAM_WEBHOOK_SECRET;
delete process.env.TELEGRAM_ADMIN_CHAT_IDS;
delete process.env.TELEGRAM_LOW_STOCK_THRESHOLD;
delete process.env.TELEGRAM_DAILY_REPORT_TIME;
delete process.env.TELEGRAM_DAILY_REPORT_ENABLED;
delete process.env.GEMINI_API_KEY;
delete process.env.GEMINI_MODEL;
delete process.env.AI_DAILY_LIMIT;
globalThis.fetch = async () => { throw new Error('Testda tashqi so\'rov taqiqlangan (fetch mock qilinmagan)'); };

const supertest = require('supertest');
const { resetDatabase } = require('../scripts/db-init');
const app = require('../src/app');
const db = require('../src/core/db');
const bus = require('../src/core/bus');
const { hashAnswer } = require('../src/modules/user/captcha');

// Parol doimiy: seed-admin qo'ygan parol bilan admin darhol to'liq ishlaydi
const ADMIN = { username: 'admin', password: 'Boshlang1ch' };
let ipSeq = 0;

/** Har bir ssenariy o'z IP'sidan — rate-limit va captcha hisoblagichlari bir-biriga aralashmasin */
function newIp() {
  ipSeq += 1;
  return `10.${Math.floor(ipSeq / 250) % 250}.${ipSeq % 250}.${process.pid % 250}`;
}

function api(ip = newIp()) {
  const wrap = (method) => (url) => supertest(app)[method](url).set('X-Forwarded-For', ip);
  return { ip, get: wrap('get'), post: wrap('post'), put: wrap('put'), patch: wrap('patch'), delete: wrap('delete') };
}

async function setup() {
  await resetDatabase({ log: () => {} });
  // Modullar orasidagi hodisalar (masalan buyurtma -> Telegram) testda ham server'dagidek yetkaziladi, tezroq
  bus.start({ pollMs: 20 });
}

async function teardown() {
  bus.stop();
  await bus.drain().catch(() => {});
  await db.pool.end();
}

async function login(creds, extra = {}, client = api()) {
  return client.post('/api/auth/login').send({ ...creds, ...extra });
}

async function tokenFor(creds) {
  const res = await login(creds);
  if (res.status !== 200) throw new Error(`login ${creds.username}: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

const bearer = (token) => ({ Authorization: `Bearer ${token}` });

/** Javobi ma'lum captcha (test bazaga to'g'ridan-to'g'ri yoziladi — ilovada "orqa eshik" yo'q) */
async function knownCaptcha(answer = 'abcde') {
  const { rows } = await db.query(
    `INSERT INTO captchas (answer_hash, expires_at) VALUES ($1, NOW() + INTERVAL '2 minutes') RETURNING id`,
    [hashAnswer(answer)]
  );
  return { captchaId: rows[0].id, captchaAnswer: answer };
}

async function roleIdByName(name) {
  const { rows } = await db.query('SELECT id FROM roles WHERE name = $1', [name]);
  return rows[0].id;
}

/** Admin token bilan xodim yaratadi (doimiy parol bilan) -> { id, username, password } */
async function createStaff(adminToken, { fullName = 'Test Xodim', username, roleName, password = 'Doimiy2026' }) {
  const res = await api().post('/api/users').set(bearer(adminToken))
    .send({ fullName, username, password, roleId: await roleIdByName(roleName) });
  if (res.status !== 201) throw new Error(`createStaff: ${res.status} ${JSON.stringify(res.body)}`);
  return { id: res.body.user.id, username, password };
}

module.exports = {
  app, db, bus, api, newIp, setup, teardown, login, tokenFor, bearer, knownCaptcha, roleIdByName, createStaff, ADMIN,
};
