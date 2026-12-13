/**
 * Telegram webhook:  POST /api/telegram/webhook
 *  - X-Telegram-Bot-Api-Secret-Token sarlavhasi TELEGRAM_WEBHOOK_SECRET bilan timing-safe solishtiriladi;
 *    mos kelmasa (yoki secret sozlanmagan bo'lsa) — 403.
 *  - Mos kelsa — DARHOL 200, update esa fonda qayta ishlanadi (Telegram javobni kutib qolmasin,
 *    xato bo'lsa ham qayta-qayta yubormasin). Buyruqlar va tugmalar: modules/telegram/telegram.bot.js.
 * app.js da umumiy rate-limit'dan OLDIN ulanadi: to'g'ri secret bilan kelgan so'rovlar cheklanmaydi,
 * faqat noto'g'ri secret bilan keladiganlar alohida limiter bilan cheklanadi.
 */
const express = require('express');
const telegram = require('./telegram.service');
const bot = require('./telegram.bot');
const limits = require('../../core/rateLimits');

const router = express.Router();
const SECRET_HEADER = 'x-telegram-bot-api-secret-token';

const hasValidSecret = (req) => telegram.verifyWebhookSecret(req.get(SECRET_HEADER));

router.post('/webhook', limits.telegramInvalid(hasValidSecret), (req, res) => {
  if (!hasValidSecret(req)) {
    return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Ruxsat yo\'q' } });
  }
  res.sendStatus(200);
  // Javobdan keyin, fonda. Xatolar faqat log'ga
  Promise.resolve()
    .then(() => bot.handleUpdate(req.body))
    .catch((err) => telegram.logError(`webhook update xatosi: ${err && err.message}`));
  return undefined;
});

/**
 * Sayt uchun ochiq ma'lumot (umumiy rate-limit ostida):  GET /api/telegram/info -> { enabled, botUsername }
 * "Telegram orqali kirish" havolasi shu username bilan tuziladi: https://t.me/<botUsername>?start=login_<token>
 */
const info = express.Router();
info.get('/', (req, res, next) => {
  telegram.botUsername()
    .then((botUsername) => res.json({ enabled: Boolean(botUsername), botUsername }))
    .catch(next);
});

module.exports = router;
module.exports.info = info;
