/**
 * HODISALAR SHINASI (transactional outbox) — modullar bir-birini to'g'ridan-to'g'ri chaqirmasligi uchun.
 *
 *   E'lon qilish (tranzaksiya ichida, o'sha client bilan):
 *     await bus.publish(client, 'shop.order_created', { order, stockChanges });
 *   Obuna (modulning index.js ida):
 *     bus.subscribe('tgbot', 'newOrder', 'shop.order_created', async (payload) => { ... });
 *
 * Hodisa event_outbox jadvaliga HAR BIR obunachi uchun alohida qator bo'lib, buyurtma bilan BITTA tranzaksiyada yoziladi:
 * buyurtma saqlansa — hodisa ham albatta saqlanadi, server shu soniyada o'chsa ham yo'qolmaydi.
 * Dispatcher (server.js start() qiladi) navbatni o'qib obunachiga yetkazadi:
 *   - handler xato bersa — qayta urinish (5s, 10s, 20s, ... 1 soatgacha), MAX_ATTEMPTS dan keyin status = 'dead';
 *   - 'dead' qatorlar: GET /api/ops/outbox, qayta yuborish: POST /api/ops/outbox/:id/retry.
 * Shuning uchun handler'lar IDEMPOTENT bo'lishi kerak (bir hodisa ikki marta kelishi mumkin).
 */
const db = require('./db');

const MAX_ATTEMPTS = 8;
const BATCH = 20;
const STUCK_MINUTES = 5;
const NAME_RE = /^[a-z]+\.[a-z_]+$/;

const handlers = new Map(); // 'tgbot.newOrder' -> { module, pattern, fn }
let timer = null;
let running = false;
const kickTimers = new Set();
let logger = console;
let lastErrorLogAt = 0;

function subscribe(module, name, pattern, fn) {
  const key = `${module}.${name}`;
  if (handlers.has(key)) throw new Error(`Obunachi takrorlandi: ${key}`);
  handlers.set(key, { module, pattern, fn });
}

function subscribersFor(event) {
  return [...handlers.entries()]
    .filter(([, h]) => h.pattern === '*' || h.pattern === event)
    .map(([key]) => key);
}

/** executor — tranzaksiya client'i (tavsiya) yoki db. Obunachi bo'lmasa hech narsa yozilmaydi. */
async function publish(executor, event, payload = {}) {
  if (!NAME_RE.test(event)) throw new Error(`Hodisa nomi noto'g'ri: ${event}`);
  const subs = subscribersFor(event);
  if (!subs.length) return 0;
  await executor.query(
    `INSERT INTO event_outbox (event, payload, subscriber)
     SELECT $1, $2::jsonb, s FROM unnest($3::text[]) AS s`,
    [event, JSON.stringify(payload), subs]
  );
  kick();
  return subs.length;
}

/** Commit'dan keyin tezroq yetkazish: bir necha qisqa kechikish bilan navbatni tekshiradi */
function kick() {
  if (!timer) return;
  for (const ms of [30, 250]) {
    const t = setTimeout(() => { kickTimers.delete(t); tick(); }, ms);
    t.unref();
    kickTimers.add(t);
  }
}

function start({ pollMs = Number(process.env.OUTBOX_POLL_MS) || 500, log = console } = {}) {
  if (timer) return;
  logger = log;
  timer = setInterval(tick, pollMs);
  timer.unref();
}

function stop() {
  clearInterval(timer);
  timer = null;
  kickTimers.forEach(clearTimeout);
  kickTimers.clear();
}

async function tick() {
  if (running) return;
  running = true;
  try {
    while ((await processBatch()) > 0) { /* navbat bo'shaguncha */ }
  } catch (err) {
    // Baza o'chiq paytda har 0.5s da bir xil xato log'ni to'ldirib yubormasin — daqiqasiga ko'pi bilan bittasi
    const now = Date.now();
    if (timer && now - lastErrorLogAt > 60 * 1000) {
      lastErrorLogAt = now;
      logger.error(`[bus] dispatcher xatosi: ${err.message}`);
    }
  } finally {
    running = false;
  }
}

/** Testlar uchun: navbat bo'shaguncha kutish */
async function drain() {
  while (running) await new Promise((r) => setTimeout(r, 5));
  running = true;
  try {
    while ((await processBatch()) > 0) { /* bo'shaguncha */ }
  } finally {
    running = false;
  }
}

async function processBatch() {
  // Jarayon yiqilib 'processing' da qolib ketganlari qaytariladi
  await db.query(
    `UPDATE event_outbox SET status = 'pending'
     WHERE status = 'processing' AND locked_at < NOW() - make_interval(mins => $1)`, [STUCK_MINUTES]
  );
  const { rows } = await db.query(
    `UPDATE event_outbox SET status = 'processing', attempts = attempts + 1, locked_at = NOW()
     WHERE id IN (
       SELECT id FROM event_outbox
       WHERE status = 'pending' AND next_attempt_at <= NOW()
       ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED)
     RETURNING id, event, payload, subscriber, attempts`, [BATCH]
  );
  rows.sort((a, b) => Number(a.id) - Number(b.id)); // yetkazish tartibi = yozilish tartibi
  for (const row of rows) await deliver(row);
  return rows.length;
}

async function deliver(row) {
  const h = handlers.get(row.subscriber);
  try {
    if (!h) throw new Error(`Obunachi topilmadi: ${row.subscriber}`);
    await h.fn(row.payload, { event: row.event, eventId: Number(row.id) });
    await db.query(`UPDATE event_outbox SET status = 'done', processed_at = NOW(), last_error = NULL WHERE id = $1`, [row.id]);
  } catch (err) {
    const dead = row.attempts >= MAX_ATTEMPTS;
    const delaySec = Math.min(3600, 2 ** row.attempts * 5);
    await db.query(
      `UPDATE event_outbox SET status = $2, last_error = $3, next_attempt_at = NOW() + make_interval(secs => $4)
       WHERE id = $1`,
      [row.id, dead ? 'dead' : 'pending', String(err && err.message).slice(0, 1000), delaySec]
    );
    logger.error(`[bus] ${row.event} -> ${row.subscriber} (urinish ${row.attempts}${dead ? ', DEAD' : ''}): ${err && err.message}`);
  }
}

module.exports = { subscribe, publish, start, stop, drain, kick, subscribersFor, MAX_ATTEMPTS };
