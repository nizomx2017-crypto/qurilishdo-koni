/**
 * Saytdagi savol-javob (ochiq, akkaunt ixtiyoriy). Token URL'da emas, tanada yuboriladi (log'larga tushmasin).
 *   POST /api/chat/messages  { text, token?, name?, phone? } -> 201 { token, message }   (token yo'q — yangi suhbat)
 *   POST /api/chat/poll      { token } -> { messages }
 */
const express = require('express');
const service = require('./chat.service');
const limits = require('../../core/rateLimits');
const { wrap } = require('../../core/routeHelpers');
const { optionalCustomer } = require('../user').api;

const router = express.Router();
const hasToken = (req) => Boolean(req.body && req.body.token);

router.post('/messages', limits.chatSend, limits.chatStart(hasToken), optionalCustomer, wrap(async (req, res) => {
  res.status(201).json(await service.ask(req.body || {}, req.customer));
}));

router.post('/poll', limits.chatPoll, wrap(async (req, res) => {
  res.json({ messages: await service.history(req.body && req.body.token) });
}));

module.exports = router;
