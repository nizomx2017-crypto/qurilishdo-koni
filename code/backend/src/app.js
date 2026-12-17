// Express ilovasi: xavfsizlik middleware'lari shu yerda, marshrutlar esa modullardan (core/modules.js):
//   user  -> /api/auth, /api/users, /api/roles, /api/accesses, /api/login-attempts
//   shop  -> /api/categories, /api/products, /api/orders, /api/admin
//   chat  -> /api/chat (umumiy rate-limit'dan oldin, o'z limiti bilan)
//   tgbot -> /api/telegram (umumiy rate-limit'dan oldin)
//   ops   -> /api/health, /api/ops
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const { corsOrigins, isProduction } = require('./core/env');
const limits = require('./core/rateLimits');
const { loadModules } = require('./core/modules');
const { notFound, errorHandler } = require('./core/errorHandler');
const { clientIp } = require('./core/clientIp');

const app = express();

// Render proksi ortida haqiqiy IP'ni olish (rate-limit va login_attempts to'g'ri ishlashi uchun)
app.set('trust proxy', 1);
app.disable('x-powered-by');
// Cloudflare ortidagi haqiqiy mijoz IP'si (core/clientIp.js) — rate-limit'lardan OLDIN bo'lishi shart
app.use(clientIp);

// API faqat JSON qaytaradi. helmet standart sarlavhalari (CSP, nosniff, frameguard...) frontend'ning
// fetch so'rovlariga xalaqit bermaydi: Cross-Origin-Resource-Policy CORS so'rovlariga ta'sir qilmaydi.
app.use(helmet());
// Production'da FRONTEND_URL bo'sh bo'lsa hech qaysi begona domenga ruxsat yo'q
app.use(cors({
  origin: corsOrigins.length ? corsOrigins : !isProduction,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 600,
}));
app.use(express.json({ limit: '100kb' }));
const modules = loadModules();
const routes = modules.flatMap((m) => m.routes());

// Telegram webhook umumiy limiter'dan OLDIN: Telegram'dan (to'g'ri secret bilan) kelgan so'rovlar bloklanmaydi.
// Noto'g'ri secret bilan keladiganlarni route'ning o'z limiter'i cheklaydi.
routes.filter((r) => r.beforeRateLimit).forEach((r) => app.use(r.path, r.router));
app.use('/api', limits.general);
routes.filter((r) => !r.beforeRateLimit).forEach((r) => app.use(r.path, r.router));

app.use(notFound);
app.use(errorHandler);

app.locals.modules = modules;

module.exports = app;
