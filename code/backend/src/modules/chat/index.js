/**
 * CHAT moduli — saytdagi savol-javob. Mijoz saytda yozadi, savol adminlar Telegram'iga tushadi (tgbot),
 * admin Reply bilan javob beradi, javob mijozga saytda (kirgan bo'lsa — Telegram'da ham) ko'rinadi.
 *
 * Marshrut:   /api/chat  (chat.routes.js, ochiq; o'z limiter'lari bilan)
 * Jadvallar:  chat_threads, chat_messages, chat_settings
 * Bog'liq:    user (mijoz tokeni), shop (AI yordamchi uchun katalog)
 * AI:         assistant.js — GEMINI_API_KEY bo'lsa, admindan oldin javob beradi
 *
 * Public API (require('../chat').api):
 *   addAnswer({ threadId, text, author, chatId, messageId, correctsId }) -> { status: 'ok' | 'duplicate' | 'not_found' }
 *   unanswered(limit) — javob kutayotgan suhbatlar
 *   latestQuestion(), lastQuestionOf(threadId) — ovozli javobni tasdiqlash oynasi uchun
 *   ai.isConfigured(), ai.isOn(), ai.setOn(bool)
 *
 * Hodisalar:
 *   chat.question_asked  { threadId, messageId, text, name, phone, hasAccount }
 *   chat.answered        { threadId, customerId, text, author, exceptChatId, corrected }
 *   chat.ai_answered     { threadId, aiMessageId, customerId, question, text }
 */
const bus = require('../../core/bus');
const service = require('./chat.service');
const assistant = require('./assistant');

bus.subscribe('chat', 'assistant', 'chat.question_asked', async (p) => assistant.answerInBackground(p));

module.exports = {
  name: 'chat',
  dependsOn: ['user', 'shop'],
  tables: ['chat_threads', 'chat_messages', 'chat_settings'],

  routes: () => [
    // Sayt har bir necha soniyada so'raydi — umumiy limit (300) tugab, katalog to'xtab qolmasin
    { path: '/api/chat', router: require('./chat.routes'), beforeRateLimit: true },
  ],

  api: {
    addAnswer: service.addAnswer,
    unanswered: service.unanswered,
    latestQuestion: service.latestQuestion,
    lastQuestionOf: service.lastQuestionOf,
    ai: { isConfigured: assistant.isConfigured, isOn: assistant.isOn, setOn: assistant.setOn },
  },
};
