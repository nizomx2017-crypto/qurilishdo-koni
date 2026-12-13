/**
 * Mijoz autentifikatsiyasi (xodimlarnikidan alohida, boshqa kalit bilan imzolangan token):
 *   authenticateCustomer — "Authorization: Bearer <mijoz tokeni>" majburiy; req.customer = { id, fullName, phone, ... }
 *   optionalCustomer     — token bo'lsa va to'g'ri bo'lsa req.customer, aks holda req.customer = null (xato emas)
 */
const asyncHandler = require('../../core/asyncHandler');
const HttpError = require('../../core/httpError');
const { resolveAccessToken } = require('./customers.service');

function bearer(req) {
  const [scheme, token] = String(req.headers.authorization || '').split(' ');
  return scheme === 'Bearer' && token ? token : null;
}

const authenticateCustomer = asyncHandler(async (req, res, next) => {
  const token = bearer(req);
  if (!token) throw new HttpError(401, 'Avval Telegram orqali kiring', undefined, 'UNAUTHORIZED');
  req.customer = await resolveAccessToken(token);
  next();
});

/**
 * Ochiq formalar uchun (masalan buyurtma): token YO'Q bo'lsa — akkauntsiz (req.customer = null).
 * Token BOR bo'lsa — to'g'ri bo'lishi shart (eskirgan bo'lsa 401: sayt tokenni yangilab qayta yuboradi,
 * buyurtma jimgina akkauntsiz ketib qolmaydi).
 */
const optionalCustomer = asyncHandler(async (req, res, next) => {
  const token = bearer(req);
  req.customer = token ? await resolveAccessToken(token) : null;
  next();
});

module.exports = { authenticateCustomer, optionalCustomer };
