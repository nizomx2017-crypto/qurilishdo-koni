/**
 * Kirgan mijozning savatchasi (mijoz tokeni bilan). Akkauntsiz savatcha — brauzerda, bu yerga kelmaydi.
 *   GET  /api/cart          -> { items: [{ product_id, quantity }] }
 *   PUT  /api/cart          { items } — butunlay almashtirish (har o'zgarishdan keyin)
 *   POST /api/cart/merge    { items } — kirishda brauzerdagi savatchani qo'shish (kattaroq miqdor olinadi)
 */
const express = require('express');
const cart = require('./cart.service');
const { wrap } = require('../../core/routeHelpers');
const { authenticateCustomer } = require('../user').api;

const router = express.Router();
router.use(authenticateCustomer);

router.get('/', wrap(async (req, res) => res.json(await cart.getCart(req.customer.id))));
router.put('/', wrap(async (req, res) => res.json(await cart.replaceCart(req.customer.id, req.body && req.body.items))));
router.post('/merge', wrap(async (req, res) => res.json(await cart.mergeCart(req.customer.id, req.body && req.body.items))));

module.exports = router;
