/**
 * Mijozning HAQIQIY IP manzili (rate-limit, login urinishlari va captcha shunga tayanadi).
 *
 * Sayt Cloudflare (Tunnel) orqali ishlaydi: so'rov  Cloudflare -> cloudflared -> nginx -> backend.
 * Bunda X-Forwarded-For'ning oxirgi qiymati cloudflared/Docker manzili bo'ladi va BARCHA mijozlar
 * bitta IP bo'lib ko'rinadi — limitlar hammaga birga hisoblanib, do'kon hammaga 429 qaytarardi.
 * Cloudflare mijoz IP'sini CF-Connecting-IP sarlavhasida beradi — shuni olamiz.
 *
 * Xavfsizlik: sarlavha FAQAT so'rov lokal/ichki tarmoqdan (nginx, cloudflared, Docker) kelganda
 * hisobga olinadi. Internetdan to'g'ridan-to'g'ri backend'ga kelgan so'rov uni soxtalashtira olmaydi.
 */
const net = require('net');

function isPrivateAddress(addr) {
  if (!addr) return false;
  let a = String(addr);
  if (a.startsWith('::ffff:')) a = a.slice(7);
  if (net.isIPv4(a)) {
    const [p1, p2] = a.split('.').map(Number);
    return p1 === 127 || p1 === 10 || (p1 === 172 && p2 >= 16 && p2 <= 31) || (p1 === 192 && p2 === 168);
  }
  if (net.isIPv6(a)) {
    const l = a.toLowerCase();
    return l === '::1' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80');
  }
  return false;
}

function clientIp(req, res, next) {
  const cf = req.headers['cf-connecting-ip'];
  if (typeof cf === 'string' && net.isIP(cf.trim()) && isPrivateAddress(req.socket && req.socket.remoteAddress)) {
    const ip = cf.trim();
    Object.defineProperty(req, 'ip', { configurable: true, enumerable: true, get: () => ip });
  }
  next();
}

module.exports = { clientIp, isPrivateAddress };
