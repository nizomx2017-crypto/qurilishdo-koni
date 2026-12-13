/**
 * USER moduli — xodimlar, autentifikatsiya (username + parol, JWT + refresh), rollar va access'lar (RBAC),
 * captcha, kirish jurnali.
 *
 * Marshrutlar:  /api/auth/*  (auth.routes.js)
 *               /api/users, /api/roles, /api/accesses, /api/login-attempts  (management.routes.js)
 * Jadvallar:    users, roles, pages, accesses, role_accesses, refresh_tokens, captchas, login_attempts
 *
 * Boshqa modullar uchun public API (require('../user').api):
 *   authenticate                    — Express middleware, req.user ni to'ldiradi
 *   requireAccess(...codes), requireAnyAccess(...codes), assertAccess(user, codes, mode)
 *   hasFullAccess(user), requireRoleType(...types)
 *   verifyCaptcha(id, answer)       — ochiq formalar (masalan buyurtma) uchun
 */
const { authenticate } = require('./authenticate');
const { requireAccess, requireAnyAccess, assertAccess, hasFullAccess } = require('./requireAccess');
const requireRoleType = require('./requireRoleType');
const { verifyCaptcha } = require('./captcha');
const { cleanupExpired } = require('./maintenance');

const CLEANUP_EVERY_MS = 10 * 60 * 1000;
const timers = [];

module.exports = {
  name: 'user',
  dependsOn: [],
  tables: ['users', 'roles', 'pages', 'accesses', 'role_accesses', 'refresh_tokens', 'captchas', 'login_attempts'],

  routes: () => [
    { path: '/api/auth', router: require('./auth.routes') },
    { path: '/api', router: require('./management.routes') },
  ],

  api: {
    authenticate,
    requireAccess,
    requireAnyAccess,
    assertAccess,
    hasFullAccess,
    requireRoleType,
    verifyCaptcha,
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
