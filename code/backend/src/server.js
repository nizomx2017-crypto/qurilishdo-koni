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

(async () => {
  // Yangi migratsiyalar (masalan 006 — event_outbox) server ochilishidan OLDIN qo'llanadi: jadval bo'lmasa
  // buyurtma tranzaksiyasi xato berardi. Faqat hali bajarilmaganlari, mavjud ma'lumotga tegmaydi.
  const client = new Client(connectionConfig());
  await client.connect();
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

  // Deploy/restart'da SIGTERM keladi: yangi so'rov qabul qilmay, ochiqlarini tugatib chiqamiz
  process.on('SIGTERM', () => {
    bus.stop();
    modules.forEach((m) => m.stop && m.stop());
    server.close(() => pool.end().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 10 * 1000).unref();
  });
})().catch((err) => {
  console.error('❌ Ishga tushirishda xato:', err.message);
  process.exit(1);
});
