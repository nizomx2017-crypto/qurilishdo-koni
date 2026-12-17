/**
 * CHAT moduli — saytdagi savol-javob. Mijoz saytda yozadi, savol adminlar Telegram'iga tushadi (tgbot),
 * admin Reply bilan javob beradi, javob mijozga saytda (kirgan bo'lsa — Telegram'da ham) ko'rinadi.
 *
 * Marshrut:   /api/chat  (chat.routes.js, ochiq; o'z limiter'lari bilan)
 * Jadvallar:  chat_threads, chat_messages
 * Bog'liq:    user (mijoz tokeni)
 *
 * Public API (require('../chat').api):
 *   addAnswer({ threadId, text, author, chatId, messageId }) -> { status: 'ok' | 'duplicate' | 'not_found' }
 *   unanswered(limit) — javob kutayotgan suhbatlar
 *
 * Hodisalar:
 *   chat.question_asked  { threadId, text, name, phone, hasAccount }
 *   chat.answered        { threadId, customerId, text, author, exceptChatId }
 */
const service = require('./chat.service');

module.exports = {
  name: 'chat',
  dependsOn: ['user'],
  tables: ['chat_threads', 'chat_messages'],

  routes: () => [
    // Sayt har bir necha soniyada so'raydi — umumiy limit (300) tugab, katalog to'xtab qolmasin
    { path: '/api/chat', router: require('./chat.routes'), beforeRateLimit: true },
  ],

  api: {
    addAnswer: service.addAnswer,
    unanswered: service.unanswered,
  },
};
