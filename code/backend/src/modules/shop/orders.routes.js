/**
 * Mijoz buyurtmasi:
 *   POST /api/orders  { customer_name, phone, address?, note?, items: [{ product_id, quantity }], captchaId?, captchaAnswer? }
 *     - akkauntsiz: captcha MAJBURIY;
 *     - mijoz tokeni bilan (Authorization: Bearer — Telegram orqali kirgan): captcha so'ralmaydi,
 *       buyurtma akkauntga bog'lanadi. Token eskirgan bo'lsa 401 (sayt yangilab qayta yuboradi).
 *   GET  /api/orders/my        — "Mening buyurtmalarim" (?limit=&offset=), faqat mijoz tokeni bilan
 *   GET  /api/orders/my/:id    — bitta buyurtma, faqat egasiga
 * Himoya: IP bo'yicha rate-limit. Narx va qoldiq serverda qayta hisoblanadi.
 */
const express = require('express');
const orders = require('./orders.service');
const { verifyCaptcha, optionalCustomer, authenticateCustomer } = require('../user').api;
const HttpError = require('../../core/httpError');
const limits = require('../../core/rateLimits');
const { wrap, idOf } = require('../../core/routeHelpers');

const router = express.Router();

router.post('/', limits.publicOrder, optionalCustomer, wrap(async (req, res) => {
  // Avval maydonlar: xato bo'lsa captcha behuda yonib ketmasin
  const data = orders.validateCheckout(req.body);
  if (!req.customer) {
    const { captchaId, captchaAnswer } = req.body || {};
    if (!captchaId || !captchaAnswer) {
      throw new HttpError(400, 'Rasmdagi belgilarni kiriting', undefined, 'CAPTCHA_REQUIRED');
    }
    if (!(await verifyCaptcha(captchaId, captchaAnswer))) {
      throw new HttpError(400, 'Rasmdagi belgilar noto\'g\'ri. Yangi rasm bilan qayta urinib ko\'ring', undefined, 'CAPTCHA_INVALID');
    }
  }
  res.status(201).json(await orders.checkout(data, { customerId: req.customer ? req.customer.id : null }));
}));

router.get('/my', authenticateCustomer, wrap(async (req, res) => {
  res.json(await orders.listForCustomer(req.customer.id, req.query));
}));

router.get('/my/:id', authenticateCustomer, wrap(async (req, res) => {
  res.json(await orders.findForCustomer(req.customer.id, idOf(req)));
}));

module.exports = router;
