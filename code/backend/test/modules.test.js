// Modulli tuzilma: chegaralar, hodisalar navbati (event_outbox) va ops endpointlari.
// Telegram API'ga haqiqiy so'rov YUBORILMAYDI: globalThis.fetch mock qilinadi (test/telegramMock.js).
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const t = require('./telegramMock');
const { check } = require('../scripts/check-boundaries');

let adminToken;

before(async () => {
  await h.setup();
  t.install();
  adminToken = (await h.tokenFor(h.ADMIN)).accessToken;
});
after(h.teardown);
beforeEach(async () => {
  await h.bus.drain();
  t.reset();
  t.enableBot();
});

const outbox = async (where = 'TRUE', params = []) => (await h.db.query(
  `SELECT event, subscriber, status, payload FROM event_outbox WHERE ${where} ORDER BY id`, params
)).rows;

test('modul chegaralari toza: ichki fayl, begona jadval va begona hodisa nomi yo\'q', () => {
  assert.deepEqual(check(), []);
});

test('modullar to\'g\'ri tartibda yuklangan va marshrutlar o\'z joyida', async () => {
  assert.deepEqual(h.app.locals.modules.map((m) => m.name), ['user', 'shop', 'chat', 'tgbot', 'ops']);
  const health = await h.api().get('/api/health');
  assert.equal(health.status, 200);
  assert.deepEqual(health.body, { status: 'ok', db: 'connected' });
});

test('buyurtma: hodisa shu tranzaksiyada yoziladi va tgbot obunachilariga yetkaziladi', async () => {
  const { order } = await t.placeOrder();
  await t.waitForCalls(2, 'sendMessage');
  await h.bus.drain();
  const rows = await outbox(`payload->'order'->>'id' = $1`, [String(order.id)]);
  assert.deepEqual(rows.map((r) => r.subscriber), ['tgbot.newOrder', 'tgbot.lowStock', 'tgbot.customerOrderCreated']);
  assert.ok(rows.every((r) => r.event === 'shop.order_created' && r.status === 'done'));
  assert.equal(rows[0].payload.order.customer_name, 'Telegram Testov');
});

test('muvaffaqiyatsiz buyurtma (qoldiq yetmaydi): hodisa ham yozilmaydi', async () => {
  const before = (await h.db.query('SELECT COUNT(*)::int AS n FROM event_outbox')).rows[0].n;
  const product = await t.pickProduct(1);
  const res = await h.api().post('/api/orders').send({
    customer_name: 'Ortiqcha', phone: '+998 90 000 00 00', address: 'Toshkent, Yunusobod',
    items: [{ product_id: product.id, quantity: 5 }], ...(await h.knownCaptcha()),
  });
  assert.equal(res.status, 409);
  const after = (await h.db.query('SELECT COUNT(*)::int AS n FROM event_outbox')).rows[0].n;
  assert.equal(after, before);
});

test('server "o\'chib qolsa" ham bildirishnoma yo\'qolmaydi: qayta ishga tushganda yetkaziladi', async () => {
  h.bus.stop(); // dispatcher to'xtadi (server yiqildi deb faraz qilamiz)
  const { order } = await t.placeOrder();
  await t.settle(100);
  assert.equal(t.calls('sendMessage').length, 0, 'dispatcher ishlamayotganda yuborilmaydi');
  const pending = await outbox(`payload->'order'->>'id' = $1`, [String(order.id)]);
  assert.ok(pending.length > 0 && pending.every((r) => r.status === 'pending'));

  h.bus.start({ pollMs: 20 }); // "server qayta ishga tushdi"
  await t.waitForCalls(2, 'sendMessage');
  assert.ok(t.calls('sendMessage')[0].body.text.includes(`#${order.id}`));
});

test('bot o\'chiq bo\'lsa: hodisa "done" bo\'ladi, Telegram\'ga hech narsa ketmaydi', async () => {
  t.disableBot();
  const { order } = await t.placeOrder();
  await h.bus.drain();
  const rows = await outbox(`payload->'order'->>'id' = $1`, [String(order.id)]);
  assert.ok(rows.length && rows.every((r) => r.status === 'done'));
  assert.equal(t.calls().length, 0);
});

test('panelda holat o\'zgarsa: shop.order_status_changed -> adminlarga xabar', async () => {
  const { order } = await t.placeOrder();
  await t.waitForCalls(2, 'sendMessage');
  t.reset();
  const res = await h.api().patch(`/api/admin/orders/${order.id}/status`)
    .set(h.bearer(adminToken)).send({ status: 'confirmed' });
  assert.equal(res.status, 200);
  await t.waitForCalls(2, 'sendMessage');
  assert.ok(t.calls('sendMessage').every((c) => c.body.text.includes(`#${order.id}`)));
  const rows = await outbox(`event = 'shop.order_status_changed' AND payload->'order'->>'id' = $1`, [String(order.id)]);
  assert.deepEqual(rows.map((r) => r.subscriber), ['tgbot.statusChange', 'tgbot.customerStatus']);
});

test('ops: /api/ops/outbox faqat ADMIN uchun; "dead" hodisani qayta yuborish', async () => {
  assert.equal((await h.api().get('/api/ops/outbox')).status, 401);
  const manager = await h.createStaff(adminToken, { username: 'ops_menejer', roleName: 'Menejer' });
  const managerToken = (await h.tokenFor(manager)).accessToken;
  assert.equal((await h.api().get('/api/ops/outbox').set(h.bearer(managerToken))).status, 403);

  // Yetkazib bo'lmagan hodisani taqlid qilamiz: obunachisi yo'q qator 8 urinishdan keyin "dead" bo'ladi
  const { rows: [row] } = await h.db.query(
    `INSERT INTO event_outbox (event, payload, subscriber, attempts) VALUES ('shop.test', '{}', 'tgbot.yoq', 7) RETURNING id`
  );
  await h.bus.drain();
  const list = await h.api().get('/api/ops/outbox?status=dead').set(h.bearer(adminToken));
  assert.equal(list.status, 200);
  assert.ok(list.body.counts.dead >= 1);
  const dead = list.body.items.find((i) => Number(i.id) === Number(row.id));
  assert.match(dead.last_error, /Obunachi topilmadi/);

  const retry = await h.api().post(`/api/ops/outbox/${row.id}/retry`).set(h.bearer(adminToken));
  assert.equal(retry.status, 200);
  assert.equal((await h.api().post(`/api/ops/outbox/${row.id}/retry`).set(h.bearer(adminToken))).status, 404,
    'faqat "dead" holatdagini qayta yuborish mumkin');
  await h.db.query('DELETE FROM event_outbox WHERE id = $1', [row.id]);
});
