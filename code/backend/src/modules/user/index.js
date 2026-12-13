/**
 * USER moduli — xodimlar (username + parol, JWT + refresh), rollar va access'lar (RBAC), captcha, kirish jurnali;
 * mijoz akkauntlari (Telegram orqali kirish, customers.service.js).
 *
 * Marshrutlar:  /api/auth/*  (auth.routes.js)
 *               /api/users, /api/roles, /api/accesses, /api/login-attempts  (management.routes.js)
 *               /api/customer/*  (customer.routes.js — mijoz kirishi va profili)
 * Jadvallar:    users, roles, pages, accesses, role_accesses, refresh_tokens, captchas, login_attempts,
 *               customers, customer_sessions, customer_login_requests
 *
 * Boshqa modullar uchun public API (require('../user').api):
 *   authenticate                    — Express middleware, req.user ni to'ldiradi
 *   requireAccess(...codes), requireAnyAccess(...codes), assertAccess(user, codes, mode)
 *   hasFullAccess(user), requireRoleType(...types)
 *   verifyCaptcha(id, answer)       — ochiq formalar (masalan buyurtma) uchun
 *   authenticateCustomer, optionalCustomer — mijoz tokeni (req.customer)
 *   normalizePhone(raw)             — "+998 90 123-45-67" -> "998901234567"
 *   customerLogin.attachTelegramUser / confirmLogin / verifyContact — tgbot uchun (Telegram orqali kirish)
 *   customerTelegramChat(customerId) — mijozga bildirishnoma yuborish uchun chat ID (yoki null)
 *
 * Hodisa: user.customer_verified { customerId, phone } — mijoz telefoni Telegram orqali tasdiqlandi
 */
const { authenticate } = require('./authenticate');
const { requireAccess, requireAnyAccess, assertAccess, hasFullAccess } = require('./requireAccess');
const requireRoleType = require('./requireRoleType');
const { verifyCaptcha } = require('./captcha');
const { cleanupExpired } = require('./maintenance');
const { authenticateCustomer, optionalCustomer } = require('./customerAuth');
const customers = require('./customers.service');

const CLEANUP_EVERY_MS = 10 * 60 * 1000;
const timers = [];

module.exports = {
  name: 'user',
  dependsOn: [],
  tables: [
    'users', 'roles', 'pages', 'accesses', 'role_accesses', 'refresh_tokens', 'captchas', 'login_attempts',
    'customers', 'customer_sessions', 'customer_login_requests',
  ],

  routes: () => [
    { path: '/api/auth', router: require('./auth.routes') },
    { path: '/api', router: require('./management.routes') },
    { path: '/api/customer', router: require('./customer.routes') },
  ],

  api: {
    authenticate,
    requireAccess,
    requireAnyAccess,
    assertAccess,
    hasFullAccess,
    requireRoleType,
    verifyCaptcha,
    authenticateCustomer,
    optionalCustomer,
    normalizePhone: customers.normalizePhone,
    customerTelegramChat: customers.telegramChatOf,
    customerLogin: {
      attachTelegramUser: customers.attachTelegramUser,
      confirmLogin: customers.confirmLogin,
      verifyContact: customers.verifyContact,
    },
  },

  /** server.js chaqiradi: muddati o'tgan captcha/tokenlar va eski kirish jurnalini davriy tozalash */
  start({ log = console } = {}) {
    const run = () => cleanupExpired().catch((err) => log.error('Tozalashda xato:', err.message));
    const first = setTimeout(run, 30 * 1000);
    const every = setInterval(run, CLEANUP_EVERY_MS);
    first.unref();
    every.unref();
    timers.push(first, every);
  },

  stop() {
    timers.splice(0).forEach((t) => { clearTimeout(t); clearInterval(t); });
  },
};
