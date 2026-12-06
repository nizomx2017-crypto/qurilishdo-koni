/**
 * Telegram webhook:  POST /api/telegram/webhook
 *  - X-Telegram-Bot-Api-Secret-Token sarlavhasi TELEGRAM_WEBHOOK_SECRET bilan timing-safe solishtiriladi;
 *    mos kelmasa (yoki secret sozlanmagan bo'lsa) — 403.
 *  - Mos kelsa — DARHOL 200, update esa fonda qayta ishlanadi (Telegram javobni kutib qolmasin,
 *    xato bo'lsa ham qayta-qayta yubormasin).
 * Buyruqlar: /start — chat ID'ni aytadi; /buyurtmalar — oxirgi 5 ta buyurtma (faqat admin chatlarga).
 * app.js da umumiy rate-limit'dan OLDIN ulanadi: to'g'ri secret bilan kelgan so'rovlar cheklanmaydi,
 * faqat noto'g'ri secret bilan keladiganlar alohida limiter bilan cheklanadi.
 */
const express = require('express');
const telegram = require('../../modules/telegram/telegram.service');
const orders = require('../../modules/orders/orders.service');
const limits = require('../middleware/rateLimits');

const router = express.Router();
const SECRET_HEADER = 'x-telegram-bot-api-secret-token';
const RECENT_LIMIT = 5;

const hasValidSecret = (req) => telegram.verifyWebhookSecret(req.get(SECRET_HEADER));

/** "/buyurtmalar@MyBot arg" -> "/buyurtmalar" */
function commandOf(text) {
  const first = String(text || '').trim().split(/\s+/)[0] || '';
  if (!first.startsWith('/')) return '';
  return first.split('@')[0].toLowerCase();
}

async function recentOrdersText() {
  const rows = await orders.recent(RECENT_LIMIT);
  if (!rows.length) return "Hozircha buyurtmalar yo'q";
  const lines = rows.map((o) =>
    `#${o.id} · ${o.customer_name} · ${telegram.formatMoney(o.total_amount)} · ${orders.STATUS_LABELS[o.status] || o.status}`);
  return [`Oxirgi ${rows.length} ta buyurtma:`, ...lines].join('\n');
}

async function handleUpdate(update) {
  const message = update && (update.message || update.edited_message);
  const chatId = message && message.chat && message.chat.id;
  if (chatId === undefined || chatId === null) return;

  switch (commandOf(message.text)) {
    case '/start':
      await telegram.sendMessage(chatId, `Sizning chat ID: ${chatId}`);
      break;
    case '/buyurtmalar':
      if (!telegram.isAdminChat(chatId)) {
        await telegram.sendMessage(chatId, "Ruxsat yo'q");
        break;
      }
      await telegram.sendMessage(chatId, await recentOrdersText());
      break;
    default:
      // Boshqa xabarlarga javob berilmaydi
  }
}

router.post('/webhook', limits.telegramInvalid(hasValidSecret), (req, res) => {
  if (!hasValidSecret(req)) {
    return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Ruxsat yo\'q' } });
  }
  res.sendStatus(200);
  // Javobdan keyin, fonda. Xatolar faqat log'ga
  Promise.resolve()
    .then(() => handleUpdate(req.body))
    .catch((err) => console.error(`[telegram] webhook update xatosi: ${err && err.message}`));
  return undefined;
});

module.exports = router;
