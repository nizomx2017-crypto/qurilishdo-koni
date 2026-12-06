// Telegram bot: webhook himoyasi, buyruqlar va buyurtma bildirishnomalari.
// Telegram API'ga haqiqiy so'rov YUBORILMAYDI: globalThis.fetch mock qilinadi.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const telegram = require('../src/modules/telegram/telegram.service');

const TOKEN = '123456:TEST_token-abc';
const SECRET = 'test_webhook-secret_0123456789';
const ADMIN_CHAT = '111222333';
const OTHER_CHAT = 999888777;
const HEADER = 'X-Telegram-Bot-Api-Secret-Token';

let calls = [];
let fetchImpl;

function enableBot() {
  process.env.TELEGRAM_BOT_TOKEN = TOKEN;
  process.env.TELEGRAM_WEBHOOK_SECRET = SECRET;
  process.env.TELEGRAM_ADMIN_CHAT_IDS = `${ADMIN_CHAT}, -100555`;
}

function disableBot() {
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_WEBHOOK_SECRET;
  delete process.env.TELEGRAM_ADMIN_CHAT_IDS;
}

/** Fondagi yuborishlar tugashini kutish (bildirishnomalar await qilinmaydi) */
async function waitForCalls(n, ms = 2000) {
  const start = Date.now();
  while (calls.length < n) {
    if (Date.now() - start > ms) throw new Error(`fetch ${n} marta kutilgandi, ${calls.length} marta chaqirildi`);
    await new Promise((r) => setTimeout(r, 10));
  }
}
const settle = () => new Promise((r) => setTimeout(r, 100));

before(async () => {
  await h.setup();
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), body: JSON.parse(opts.body) });
    return fetchImpl(url, opts);
  };
});
after(h.teardown);
beforeEach(() => {
  calls = [];
  fetchImpl = async () => new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
  enableBot();
});

const webhook = (body, secret = SECRET, client = h.api()) => {
  const req = client.post('/api/telegram/webhook');
  if (secret !== null) req.set(HEADER, secret);
  return req.send(body);
};
const msg = (chatId, text) => ({ update_id: 1, message: { message_id: 1, chat: { id: chatId }, text } });

async function placeOrder(quantity = 1) {
  const c = h.api();
  const product = (await c.get('/api/products?limit=50')).body.data.find((p) => p.stock_quantity >= 5);
  const res = await c.post('/api/orders').send({
    customer_name: 'Telegram Testov',
    phone: '+998 90 123 45 67',
    address: 'Toshkent, Chilonzor 1',
    items: [{ product_id: product.id, quantity }],
    ...(await h.knownCaptcha()),
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { order: res.body, product };
}

test('webhook: secret noto\'g\'ri yoki yo\'q bo\'lsa 403, Telegram\'ga hech narsa yuborilmaydi', async () => {
  assert.equal((await webhook(msg(OTHER_CHAT, '/start'), 'wrong-secret')).status, 403);
  assert.equal((await webhook(msg(OTHER_CHAT, '/start'), null)).status, 403);
  assert.equal((await webhook(msg(OTHER_CHAT, '/start'), `${SECRET}x`)).status, 403);
  // Server'da secret sozlanmagan bo'lsa — har qanday sarlavha bilan 403
  delete process.env.TELEGRAM_WEBHOOK_SECRET;
  assert.equal((await webhook(msg(OTHER_CHAT, '/start'), '')).status, 403);
  assert.equal((await webhook(msg(OTHER_CHAT, '/start'))).status, 403);
  await settle();
  assert.equal(calls.length, 0);
});

test('webhook: to\'g\'ri secret bilan 200; /start chat ID\'ni aytadi', async () => {
  const res = await webhook(msg(OTHER_CHAT, '/start'));
  assert.equal(res.status, 200);
  await waitForCalls(1);
  assert.equal(calls[0].url, `https://api.telegram.org/bot${TOKEN}/sendMessage`);
  assert.equal(calls[0].body.chat_id, OTHER_CHAT);
  assert.equal(calls[0].body.text, `Sizning chat ID: ${OTHER_CHAT}`);
});

test('webhook: /buyurtmalar — admin bo\'lmasa "Ruxsat yo\'q", admin uchun oxirgi buyurtmalar', async () => {
  const { order } = await placeOrder();
  await waitForCalls(2); // yangi buyurtma bildirishnomasi ikki admin chatga
  calls = [];

  assert.equal((await webhook(msg(OTHER_CHAT, '/buyurtmalar'))).status, 200);
  await waitForCalls(1);
  assert.equal(calls[0].body.text, "Ruxsat yo'q");

  calls = [];
  assert.equal((await webhook(msg(Number(ADMIN_CHAT), '/buyurtmalar@MyShopBot'))).status, 200);
  await waitForCalls(1);
  const text = calls[0].body.text;
  assert.match(text, /^Oxirgi \d ta buyurtma:/);
  assert.ok(text.includes(`#${order.id} · Telegram Testov ·`), text);
  assert.ok(text.includes('Yangi'), text);
  assert.ok(text.split('\n').length <= 6, 'ko\'pi bilan 5 ta buyurtma');
});

test('webhook: boshqa xabar va bo\'sh update ham 200, javob yuborilmaydi', async () => {
  assert.equal((await webhook(msg(OTHER_CHAT, 'salom'))).status, 200);
  assert.equal((await webhook({ update_id: 2 })).status, 200);
  await settle();
  assert.equal(calls.length, 0);
});

test('webhook: Telegram\'dan (to\'g\'ri secret) kelgan so\'rovlar rate-limit bilan bloklanmaydi', async () => {
  const c = h.api(); // hammasi bitta IP'dan; umumiy limit (300) va noto'g'ri-secret limiti (30) dan ko'p
  for (let i = 0; i < 310; i += 1) {
    assert.equal((await webhook({ update_id: i }, SECRET, c)).status, 200, `so'rov #${i + 1}`);
  }
});

test('webhook: noto\'g\'ri secret bilan ko\'p urinish 429 bilan cheklanadi, to\'g\'risi esa o\'tadi', async () => {
  const c = h.api();
  let last;
  for (let i = 0; i < 31; i += 1) last = await webhook({ update_id: i }, 'guess', c);
  assert.equal(last.status, 429);
  assert.equal((await webhook({ update_id: 99 }, SECRET, c)).status, 200);
});

test('yangi buyurtma: commit\'dan keyin adminlarga raqam, mijoz, telefon, mahsulotlar va jami summa', async () => {
  const { order, product } = await placeOrder(2);
  await waitForCalls(2);
  assert.deepEqual(calls.map((c) => String(c.body.chat_id)).sort(), ['-100555', ADMIN_CHAT].sort());
  const { text } = calls[0].body;
  assert.ok(text.includes(`Yangi buyurtma #${order.id}`), text);
  assert.ok(text.includes('Mijoz: Telegram Testov'), text);
  assert.ok(text.includes('Telefon: +998 90 123 45 67'), text);
  assert.ok(text.includes(`1. ${product.name} — 2`), text);
  assert.ok(text.includes(`Jami: ${telegram.formatMoney(order.total_amount)}`), text);
});

test('holat o\'zgarganda: raqam va o\'zbekcha holat; o\'zgarmasa xabar yo\'q', async () => {
  const { order } = await placeOrder();
  await waitForCalls(2);
  const { accessToken } = await h.tokenFor(h.ADMIN);
  calls = [];

  const res = await h.api().patch(`/api/admin/orders/${order.id}/status`).set(h.bearer(accessToken))
    .send({ status: 'confirmed' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  await waitForCalls(2);
  assert.ok(calls[0].body.text.includes(`Buyurtma #${order.id}`));
  assert.ok(calls[0].body.text.includes('Tasdiqlangan'));

  calls = [];
  const same = await h.api().patch(`/api/admin/orders/${order.id}/status`).set(h.bearer(accessToken))
    .send({ status: 'confirmed' });
  assert.equal(same.status, 200);
  await settle();
  assert.equal(calls.length, 0);
});

test('token bo\'lmasa: bildirishnoma xatosiz o\'tkazib yuboriladi, buyurtma ishlaydi', async () => {
  disableBot();
  assert.equal(await telegram.sendMessage(123, 'x'), false);
  assert.equal(await telegram.notifyAdmins('x'), 0);
  await placeOrder();
  await settle();
  assert.equal(calls.length, 0);
});

test('Telegram API xatosi yoki tarmoq uzilishi buyurtmani buzmaydi (faqat log)', async () => {
  const origError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args.join(' '));
  try {
    fetchImpl = async () => { throw new Error('network down'); };
    await placeOrder();
    await waitForCalls(2);
    await settle();

    fetchImpl = async () => new Response(JSON.stringify({ ok: false, description: 'Forbidden: bot was blocked' }), { status: 403 });
    assert.equal(await telegram.sendMessage(1, 'x'), false);
  } finally {
    console.error = origError;
  }
  assert.ok(logged.some((l) => l.includes('network down')));
  assert.ok(logged.some((l) => l.includes('HTTP 403')));
  assert.ok(logged.every((l) => !l.includes(TOKEN)), 'token log\'ga tushmasin');
});

test('formatMoney va chat ID ro\'yxatini o\'qish', () => {
  assert.equal(telegram.formatMoney('1250000.00'), "1 250 000 so'm");
  assert.equal(telegram.formatMoney(1500.5), "1 500.5 so'm");
  assert.deepEqual(telegram.parseChatIds(' 1, -100,abc,, 2 '), ['1', '-100', '2']);
});

test('env tekshiruvi: Telegram ixtiyoriy, lekin berilgan qiymat formati tekshiriladi', () => {
  const { validateEnv } = require('../src/config/env');
  disableBot();
  assert.deepEqual(validateEnv(), [], 'Telegram sozlanmagan bo\'lsa xato yo\'q');
  process.env.TELEGRAM_BOT_TOKEN = 'notogri token';
  process.env.TELEGRAM_WEBHOOK_SECRET = 'bosh joy bor';
  process.env.TELEGRAM_ADMIN_CHAT_IDS = '123,abc';
  assert.equal(validateEnv().filter((e) => e.startsWith('TELEGRAM_')).length, 3);
  enableBot();
  assert.deepEqual(validateEnv(), []);
});
