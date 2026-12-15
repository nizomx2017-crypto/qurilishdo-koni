// Kirish nuqtasi: .env ni o'qiydi, majburiy sozlamalarni tekshiradi, yangi migratsiyalarni qo'llaydi,
// modullarning fon vazifalarini va hodisalar navbatini (core/bus) ishga tushiradi, keyin serverni ochadi.
require('dotenv').config();
const { validateEnv } = require('./core/env');

const envErrors = validateEnv();
if (envErrors.length) {
  console.error('❌ Server ishga tushmadi — sozlamalar yetarli emas (.env yoki Render Environment):');
  envErrors.forEach((e) => console.error(`   • ${e}`));
  process.exit(1);
}

const { Client } = require('pg');
const { pool, connectionConfig } = require('./core/db');
const bus = require('./core/bus');
const { runMigrations } = require('../scripts/db-migrate');

const PORT = process.env.PORT || 5000;

// Kutilmagan xatolar jarayonni jimgina o'ldirmasin: log'ga yozamiz.
// unhandledRejection — faqat log (bitta so'rovdagi xato butun do'konni to'xtatmasin);
// uncaughtException — jarayon holati noaniq, log yozib chiqamiz, PM2/Docker darhol qayta ishga tushiradi.
process.on('unhandledRejection', (reason) => {
  console.error('⚠️ Ushlanmagan promise xatosi:', reason && reason.stack ? reason.stack : reason);
});
process.on('uncaughtException', (err) => {
  console.error('❌ Ushlanmagan xato, server qayta ishga tushadi:', err && err.stack ? err.stack : err);
  process.exit(1);
});

/**
 * Bazaga ulanish — qayta urinish bilan. Server (VPS) qayta yonganda PostgreSQL backend'dan keyinroq
 * tayyor bo'lishi mumkin: darhol yiqilish o'rniga ~2 daqiqa kutamiz (2s, 4s, 6s ... 10s).
 * Parol/baza nomi xato bo'lsa (28P01, 3D000) kutish foydasiz — darhol to'xtaymiz.
 */
async function connectWithRetry(maxWaitMs = Number(process.env.DB_STARTUP_WAIT_MS) || 120 * 1000) {
  const started = Date.now();
  for (let attempt = 1; ; attempt += 1) {
    const client = new Client({ ...connectionConfig(), connectionTimeoutMillis: 10 * 1000 });
    try {
      await client.connect();
      return client;
    } catch (err) {
      await client.end().catch(() => {});
      const fatal = ['28P01', '3D000', '28000'].includes(err.code);
      if (fatal || Date.now() - started > maxWaitMs) throw err;
      const delay = Math.min(10, attempt * 2) * 1000;
      console.warn(`⏳ Bazaga ulanib bo'lmadi (${err.code || err.message}). ${delay / 1000}s dan keyin qayta urinaman...`);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}

(async () => {
  // Yangi migratsiyalar (masalan 006 — event_outbox) server ochilishidan OLDIN qo'llanadi: jadval bo'lmasa
  // buyurtma tranzaksiyasi xato berardi. Faqat hali bajarilmaganlari, mavjud ma'lumotga tegmaydi.
  const client = await connectWithRetry();
  try {
    await runMigrations(client, (m) => console.log(`   ${m}`));
  } finally {
    await client.end();
  }

  const app = require('./app');
  const { modules } = app.locals;

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`✅ API ishga tushdi: http://localhost:${PORT}/api`);
    console.log(`   Tekshirish:      http://localhost:${PORT}/api/health`);
    console.log(`   Modullar:        ${modules.map((m) => m.name).join(', ')}`);
  });

  bus.start();
  modules.forEach((m) => m.start && m.start({ log: console }));

  // Deploy/restart'da SIGTERM (Docker) yoki SIGINT (PM2) keladi: yangi so'rov qabul qilmay,
  // ochiqlarini tugatib chiqamiz
  let stopping = false;
  const shutdown = (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`${signal} — server to'xtatilmoqda...`);
    bus.stop();
    modules.forEach((m) => m.stop && m.stop());
    server.close(() => pool.end().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 10 * 1000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
})().catch((err) => {
  console.error('❌ Ishga tushirishda xato:', err.message);
  process.exit(1);
});
