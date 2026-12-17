// Muhit o'zgaruvchilaridan olinadigan umumiy sozlamalar.
// Majburiy qiymatlar validateEnv() da tekshiriladi — server.js ishga tushishdan oldin chaqiradi.
const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test';

// Eski nomlar (JWT_SECRET, CORS_ORIGIN) ham o'qiladi — Render'dagi mavjud deploy buzilmasligi uchun
const jwtAccessSecret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || '';
const captchaSecret = process.env.CAPTCHA_SECRET || '';

// CORS: vergul bilan bir nechta manzil yozish mumkin (masalan Vercel preview). Oxiridagi "/" olib tashlanadi
// (brauzer Origin sarlavhasini "/" siz yuboradi). Bo'sh bo'lsa — lokalda hammaga ruxsat,
// production'da esa boshqa domendan keladigan so'rovlarga ruxsat berilmaydi.
const corsOrigins = String(process.env.FRONTEND_URL || process.env.CORS_ORIGIN || '')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const MIN_SECRET_BYTES = 32;

// Telegram bot — IXTIYORIY. TELEGRAM_BOT_TOKEN bo'lmasa bot o'chiq turadi (xato emas).
// Berilgan qiymatlar formati tekshiriladi: xato yozilgan sozlama jimgina ishlamay qolmasin.
const TELEGRAM_TOKEN_RE = /^\d+:[A-Za-z0-9_-]+$/;
const TELEGRAM_SECRET_RE = /^[A-Za-z0-9_-]{1,256}$/; // Telegram secret_token talabi
function validateTelegram(errors) {
  const token = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const secret = String(process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  const ids = String(process.env.TELEGRAM_ADMIN_CHAT_IDS || '').trim();
  if (token && !TELEGRAM_TOKEN_RE.test(token)) {
    errors.push('TELEGRAM_BOT_TOKEN formati noto\'g\'ri (BotFather bergan "123456:ABC..." ko\'rinishida bo\'lsin)');
  }
  if (secret && !TELEGRAM_SECRET_RE.test(secret)) {
    errors.push('TELEGRAM_WEBHOOK_SECRET faqat A-Z a-z 0-9 _ - belgilaridan, 1–256 ta bo\'lsin');
  }
  if (ids && ids.split(',').some((s) => !/^-?\d{1,20}$/.test(s.trim()))) {
    errors.push('TELEGRAM_ADMIN_CHAT_IDS — vergul bilan ajratilgan butun sonlar bo\'lsin (masalan 123456789,-100987654)');
  }
  const username = String(process.env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, '');
  if (username && !/^[A-Za-z0-9_]{5,64}$/.test(username)) {
    errors.push('TELEGRAM_BOT_USERNAME — bot username\'i, masalan jnsavdo_bot (ixtiyoriy: bo\'lmasa getMe dan olinadi)');
  }
  const threshold = String(process.env.TELEGRAM_LOW_STOCK_THRESHOLD || '').trim();
  if (threshold && !/^\d{1,7}$/.test(threshold)) {
    errors.push('TELEGRAM_LOW_STOCK_THRESHOLD — 0 yoki musbat butun son bo\'lsin (standart 5)');
  }
  const reportTime = String(process.env.TELEGRAM_DAILY_REPORT_TIME || '').trim();
  if (reportTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(reportTime)) {
    errors.push('TELEGRAM_DAILY_REPORT_TIME — HH:MM formatida bo\'lsin, masalan 20:00 (Asia/Tashkent)');
  }
  const reportEnabled = String(process.env.TELEGRAM_DAILY_REPORT_ENABLED || '').trim().toLowerCase();
  if (reportEnabled && !['true', 'false', '1', '0', 'yes', 'no', 'on', 'off'].includes(reportEnabled)) {
    errors.push('TELEGRAM_DAILY_REPORT_ENABLED — true yoki false bo\'lsin (standart true)');
  }
}

// AI yordamchi va ovozli javob (Google Gemini) — IXTIYORIY
function validateGemini(errors) {
  const key = String(process.env.GEMINI_API_KEY || '').trim();
  if (key && !/^[A-Za-z0-9._-]{20,300}$/.test(key)) errors.push("GEMINI_API_KEY formati noto'g'ri (aistudio.google.com dagi kalitni to'liq nusxalang)");
  const limit = String(process.env.AI_DAILY_LIMIT || '').trim();
  if (limit && !/^[1-9]\d{0,5}$/.test(limit)) errors.push("AI_DAILY_LIMIT — musbat butun son bo'lsin (standart 200)");
}

/** Yetishmayotgan yoki zaif sozlamalar ro'yxati (bo'sh massiv — hammasi joyida) */
function validateEnv() {
  const errors = [];
  const gen = 'node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"';
  if (Buffer.byteLength(jwtAccessSecret) < MIN_SECRET_BYTES) {
    errors.push(`JWT_ACCESS_SECRET kamida ${MIN_SECRET_BYTES} bayt bo'lsin. Yaratish: ${gen}`);
  }
  if (Buffer.byteLength(captchaSecret) < MIN_SECRET_BYTES) {
    errors.push(`CAPTCHA_SECRET kamida ${MIN_SECRET_BYTES} bayt bo'lsin. Yaratish: ${gen}`);
  }
  if (jwtAccessSecret && jwtAccessSecret === captchaSecret) {
    errors.push('JWT_ACCESS_SECRET va CAPTCHA_SECRET har xil bo\'lsin');
  }
  validateTelegram(errors);
  validateGemini(errors);
  if (isProduction) {
    if (!process.env.DATABASE_URL) errors.push('DATABASE_URL o\'rnatilmagan (Supabase -> Connect -> Session pooler)');
    if (!corsOrigins.length) errors.push('FRONTEND_URL o\'rnatilmagan (masalan https://qurilishdokoni.vercel.app)');
  }
  return errors;
}

module.exports = {
  isProduction,
  isTest,
  jwtAccessSecret,
  captchaSecret,
  corsOrigins,
  validateEnv,
};
