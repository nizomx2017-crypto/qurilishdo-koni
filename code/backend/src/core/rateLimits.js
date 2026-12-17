// So'rovlar sonini cheklash (IP bo'yicha). app.set('trust proxy', 1) tufayli Render ortidagi haqiqiy IP olinadi.
const rateLimit = require('express-rate-limit');

const WINDOW = 15 * 60 * 1000;

const limiter = (limit, message, extra = {}) => rateLimit({
  windowMs: WINDOW,
  limit,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ error: { code: 'TOO_MANY_REQUESTS', message } }),
  ...extra,
});

module.exports = {
  // Umumiy: 15 daqiqada 300 ta
  general: limiter(300, 'So\'rovlar juda ko\'p. Birozdan keyin urinib ko\'ring'),
  // Login: 15 daqiqada 20 ta (kodni taxmin qilishdan himoya)
  login: limiter(20, 'Kirish urinishlari juda ko\'p. 15 daqiqadan keyin qayta urinib ko\'ring'),
  // Captcha rasmi: 15 daqiqada 30 ta
  captcha: limiter(30, 'Juda ko\'p so\'rov. Birozdan keyin urinib ko\'ring'),
  // Refresh: 15 daqiqada 60 ta
  refresh: limiter(60, 'Juda ko\'p so\'rov. Birozdan keyin urinib ko\'ring'),
  // Mijoz: "Telegram orqali kirish" so'rovi — 15 daqiqada 20 ta; holatni so'rash (har 2 soniyada) — 600 ta
  customerLoginStart: limiter(20, 'Kirish urinishlari juda ko\'p. 15 daqiqadan keyin qayta urinib ko\'ring'),
  customerLoginPoll: limiter(600, 'Juda ko\'p so\'rov. Birozdan keyin urinib ko\'ring'),
  // Mijozning ochiq buyurtma formasi: 15 daqiqada 10 ta
  publicOrder: limiter(10, 'Juda ko\'p buyurtma yuborildi. Birozdan keyin urinib ko\'ring'),
  // Savol-javob: xabar — 30 ta, yangi suhbat — 5 ta, javob kelganini so'rash — 900 ta (15 daqiqada)
  chatSend: limiter(30, 'Juda ko\'p xabar yuborildi. Birozdan keyin urinib ko\'ring'),
  chatStart: (hasToken) => limiter(5, 'Juda ko\'p savol yuborildi. Birozdan keyin urinib ko\'ring', { skip: hasToken }),
  chatPoll: limiter(900, 'Juda ko\'p so\'rov. Birozdan keyin urinib ko\'ring'),
  // Telegram webhook: to'g'ri secret bilan kelgan so'rovlar (Telegram'ning o'zi) HISOBLANMAYDI va bloklanmaydi;
  // noto'g'ri secret bilan (secret'ni taxmin qilish) — 15 daqiqada 30 ta
  telegramInvalid: (isValid) => limiter(30, 'Juda ko\'p so\'rov. Birozdan keyin urinib ko\'ring', { skip: isValid }),
};
