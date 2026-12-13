/**
 * Mijoz akkaunti (Telegram orqali kirish):
 *   POST  /api/customer/auth/start    -> { loginToken, expiresAt }   (sayt t.me/<bot>?start=login_<token> ni ochadi)
 *   POST  /api/customer/auth/poll     { loginToken } -> { status: 'pending' } | { status: 'confirmed', accessToken, refreshToken, customer }
 *   POST  /api/customer/auth/refresh  { refreshToken }
 *   POST  /api/customer/auth/logout   { refreshToken }
 *   GET   /api/customer/me
 *   PATCH /api/customer/me            { fullName }
 * Mijoz buyurtmalari — shop modulida: GET /api/orders/my
 */
const express = require('express');
const customers = require('./customers.service');
const limits = require('../../core/rateLimits');
const { wrap } = require('../../core/routeHelpers');
const { authenticateCustomer } = require('./customerAuth');

const router = express.Router();
const meta = (req) => ({ ip: req.ip, userAgent: req.get('user-agent') || '' });

router.post('/auth/start', limits.customerLoginStart, wrap(async (req, res) => {
  res.status(201).json(await customers.createLoginRequest(meta(req)));
}));

router.post('/auth/poll', limits.customerLoginPoll, wrap(async (req, res) => {
  res.json(await customers.pollLogin(req.body && req.body.loginToken, meta(req)));
}));

router.post('/auth/refresh', limits.refresh, wrap(async (req, res) => {
  res.json(await customers.refresh(req.body && req.body.refreshToken, meta(req)));
}));

router.post('/auth/logout', wrap(async (req, res) => {
  await customers.logout(req.body && req.body.refreshToken);
  res.status(204).end();
}));

router.get('/me', authenticateCustomer, (req, res) => res.json(customers.publicCustomer(req.customer)));

router.patch('/me', authenticateCustomer, wrap(async (req, res) => {
  res.json(await customers.updateName(req.customer.id, req.body && req.body.fullName));
}));

module.exports = router;
