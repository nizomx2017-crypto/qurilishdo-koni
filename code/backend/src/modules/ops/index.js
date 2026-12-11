/**
 * OPS moduli — operatsion qism: sog'liq tekshiruvi va hodisalar navbati (event_outbox) nazorati.
 *
 *   GET  /api/health                  ochiq: server va baza ishlayaptimi (Docker/uptime monitor shuni tekshiradi)
 *   GET  /api/ops/outbox              faqat ADMIN: navbat statistikasi + oxirgi xatolar (?status=dead|pending|done)
 *   POST /api/ops/outbox/:id/retry    faqat ADMIN: "dead" hodisani qayta yuborish
 *
 * Jadval:  event_outbox (core/bus yuritadi; ops faqat o'qiydi va qayta navbatga qo'yadi)
 * Bog'liq: user (authenticate, requireRoleType)
 */
const express = require('express');
const db = require('../../core/db');
const bus = require('../../core/bus');
const HttpError = require('../../core/httpError');
const { wrap, idOf } = require('../../core/routeHelpers');
const { authenticate, requireRoleType } = require('../user').api;

const health = express.Router();
// Server va baza ishlayaptimi (javob shakli avvalgidek)
health.get('/', wrap(async (req, res) => {
  await db.query('SELECT 1');
  res.json({ status: 'ok', db: 'connected' });
}));

const ops = express.Router();
ops.use(authenticate, requireRoleType('ADMIN'));

ops.get('/outbox', wrap(async (req, res) => {
  const status = ['pending', 'processing', 'done', 'dead'].includes(req.query.status) ? req.query.status : 'dead';
  const { rows: [counts] } = await db.query(`SELECT
      COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
      COUNT(*) FILTER (WHERE status = 'processing')::int AS processing,
      COUNT(*) FILTER (WHERE status = 'dead')::int AS dead,
      COUNT(*) FILTER (WHERE status = 'done')::int AS done
    FROM event_outbox`);
  const { rows } = await db.query(
    `SELECT id, event, subscriber, status, attempts, last_error, created_at, next_attempt_at, processed_at
     FROM event_outbox WHERE status = $1 ORDER BY id DESC LIMIT 50`, [status]
  );
  res.json({ counts, items: rows });
}));

ops.post('/outbox/:id/retry', wrap(async (req, res) => {
  const { rows } = await db.query(
    `UPDATE event_outbox SET status = 'pending', attempts = 0, next_attempt_at = NOW()
     WHERE id = $1 AND status = 'dead' RETURNING id`, [idOf(req)]
  );
  if (!rows.length) throw new HttpError(404, '"dead" holatdagi bunday hodisa yo\'q');
  bus.kick();
  res.json({ id: rows[0].id, status: 'pending' });
}));

/** Bajarilgan hodisalarni 14 kundan keyin tozalash (jadval o'sib ketmasin) */
async function cleanupOutbox() {
  const { rowCount } = await db.query(
    `DELETE FROM event_outbox WHERE status = 'done' AND processed_at < NOW() - INTERVAL '14 days'`
  );
  return rowCount;
}

let timer = null;

module.exports = {
  name: 'ops',
  dependsOn: ['user'],
  tables: ['event_outbox'],

  routes: () => [
    { path: '/api/health', router: health },
    { path: '/api/ops', router: ops },
  ],

  api: { cleanupOutbox },

  start({ log = console } = {}) {
    const run = () => cleanupOutbox().catch((err) => log.error('Outbox tozalashda xato:', err.message));
    timer = setInterval(run, 6 * 60 * 60 * 1000);
    timer.unref();
  },

  stop() {
    clearInterval(timer);
    timer = null;
  },
};
