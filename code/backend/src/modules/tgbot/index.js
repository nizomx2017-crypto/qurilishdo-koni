/**
 * TGBOT moduli — Telegram bot (webhook): buyurtma bildirishnomalari, admin buyruqlari, inline tugmalar,
 * hisobotlar va kunlik hisobot.
 *
 * Marshrut:    POST /api/telegram/webhook  (umumiy rate-limit'dan OLDIN ulanadi)
 * Jadval:      telegram_state
 * Bog'liq:     shop (buyurtmalar, holat o'zgartirish, statistika — faqat public API orqali)
 * Tinglaydi:   shop.order_created, shop.order_status_changed  (telegram.notify.js)
 *
 * Public API (require('../tgbot').api):
 *   notifyAdmins(text, opts) — boshqa modullar adminlarga xabar yuborishi uchun (hech qachon throw qilmaydi)
 */
const bus = require('../../core/bus');
const telegram = require('./telegram.service');
const notify = require('./telegram.notify');

notify.register(bus);

let reportTimer = null;

module.exports = {
  name: 'tgbot',
  dependsOn: ['shop'],
  tables: ['telegram_state'],

  routes: () => [
    { path: '/api/telegram', router: require('./telegram.routes'), beforeRateLimit: true },
  ],

  api: {
    notifyAdmins: telegram.notifyAdmins,
  },

  /** server.js chaqiradi (token bo'lsa): buyruqlar menyusi va kunlik hisobot. Xatolar faqat log'ga. */
  start({ log = console } = {}) {
    if (!telegram.isEnabled()) return;
    require('./telegram.bot').setupCommands();
    reportTimer = require('./telegram.reports').startDailyReportScheduler();
    log.log('   Telegram bot:    yoqilgan');
  },

  stop() {
    if (reportTimer) clearInterval(reportTimer);
    reportTimer = null;
  },
};
