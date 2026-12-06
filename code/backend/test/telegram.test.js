// Telegram bot: webhook himoyasi, rate-limit, bildirishnomalar, transport (HTML, bo'lish), env tekshiruvi.
// Telegram API'ga haqiqiy so'rov YUBORILMAYDI: globalThis.fetch mock qilinadi (test/telegramMock.js).
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const t = require('./telegramMock');
const telegram = require('../src/modules/telegram/telegram.service');

before(async () => {
  await h.setup();
  t.install();
});
after(h.teardown);
beforeEach(() => {
  t.reset();
  t.enableBot();
});

test('webhook: secret noto\'g\'ri yoki yo\'q bo\'lsa 403, Telegram\'ga hech narsa yuborilmaydi', async () => {
  assert.equal((await t.webhook(t.msg(t.OTHER_CHAT, '/start'), 'wrong-secret')).status, 403);
  assert.equal((await t.webhook(t.msg(t.OTHER_CHAT, '/start'), null)).status, 403);
  assert.equal((await t.webhook(t.msg(t.OTHER_CHAT, '/start'), `${t.SECRET}x`)).status, 403);
  // Server'da secret sozlanmagan bo'lsa — har qanday sarlavha bilan 403
  delete process.env.TELEGRAM_WEBHOOK_SECRET;
  assert.equal((await t.webhook(t.msg(t.OTHER_CHAT, '/start'), '')).status, 403);
  assert.equal((await t.webhook(t.msg(t.OTHER_CHAT, '/start'))).status, 403);
  await t.settle();
  assert.equal(t.calls().length, 0);
});

test('webhook: to\'g\'ri secret bilan 200; /start chat ID\'ni aytadi (HTML)', async () => {
  const res = await t.webhook(t.msg(t.OTHER_CHAT, '/start'));
  assert.equal(res.status, 200);
  await t.waitForCalls(1);
  const [call] = t.calls();
  assert.equal(call.url, `https://api.telegram.org/bot${t.TOKEN}/sendMessage`);
  assert.equal(call.body.chat_id, t.OTHER_CHAT);
  assert.equal(call.body.text, `Sizning chat ID: ${t.OTHER_CHAT}`);
  assert.equal(call.body.parse_mode, 'HTML');
});

test('webhook: /buyurtmalar — admin bo\'lmasa "Ruxsat yo\'q", admin uchun oxirgi buyurtmalar', async () => {
  const { order } = await t.placeOrder();
  await t.waitForCalls(2); // yangi buyurtma bildirishnomasi ikki admin chatga

  assert.equal((await t.command(t.OTHER_CHAT, '/buyurtmalar')).text, "Ruxsat yo'q");

  const { text } = await t.command(Number(t.ADMIN_CHAT), '/buyurtmalar@MyShopBot');
  assert.match(text, /^Oxirgi \d ta buyurtma:/);
  assert.ok(text.includes(`#${order.id} · Telegram Testov ·`), text);
  assert.ok(text.includes('Yangi'), text);
  assert.ok(text.split('\n').length <= 6, 'ko\'pi bilan 5 ta buyurtma');
});

test('webhook: oddiy matn va bo\'sh update ham 200, javob yuborilmaydi', async () => {
  assert.equal((await t.webhook(t.msg(t.OTHER_CHAT, 'salom'))).status, 200);
  assert.equal((await t.webhook({ update_id: 2 })).status, 200);
  await t.settle();
  assert.equal(t.calls().length, 0);
});

test('webhook: Telegram\'dan (to\'g\'ri secret) kelgan so\'rovlar rate-limit bilan bloklanmaydi', async () => {
  const c = h.api(); // hammasi bitta IP'dan; umumiy limit (300) va noto'g'ri-secret limiti (30) dan ko'p
  for (let i = 0; i < 310; i += 1) {
    assert.equal((await t.webhook({ update_id: i }, t.SECRET, c)).status, 200, `so'rov #${i + 1}`);
  }
});

test('webhook: noto\'g\'ri secret bilan ko\'p urinish 429 bilan cheklanadi, to\'g\'risi esa o\'tadi', async () => {
  const c = h.api();
  let last;
  for (let i = 0; i < 31; i += 1) last = await t.webhook({ update_id: i }, 'guess', c);
  assert.equal(last.status, 429);
  assert.equal((await t.webhook({ update_id: 99 }, t.SECRET, c)).status, 200);
});

test('yangi buyurtma: adminlarga to\'liq karta va holat tugmalari', async () => {
  const { order, product } = await t.placeOrder({ quantity: 2 });
  await t.waitForCalls(2);
  const sent = t.calls('sendMessage');
  assert.deepEqual(sent.map((c) => String(c.body.chat_id)).sort(), [t.ADMIN_CHAT_2, t.ADMIN_CHAT].sort());
  const { text, reply_markup: markup, parse_mode: mode } = sent[0].body;
  assert.equal(mode, 'HTML');
  assert.ok(text.includes(`Yangi buyurtma #${order.id}`), text);
  assert.ok(text.includes('Mijoz: Telegram Testov'), text);
  assert.ok(text.includes('Telefon: +998 90 123 45 67'), text);
  assert.ok(text.includes(`1. ${product.name} — 2`), text);
  assert.ok(text.includes(`Jami: ${telegram.formatMoney(order.total_amount)}`), text);
  assert.deepEqual(markup.inline_keyboard, [[
    { text: '✅ Tasdiqlash', callback_data: `st:${order.id}:confirmed` },
    { text: '❌ Bekor qilish', callback_data: `st:${order.id}:cancelled` },
  ]]);
});

test('panelda holat o\'zgarganda: raqam va o\'zbekcha holat; o\'zgarmasa xabar yo\'q', async () => {
  const { order } = await t.placeOrder();
  await t.waitForCalls(2);
  const { accessToken } = await h.tokenFor(h.ADMIN);
  t.state.calls = [];

  const res = await h.api().patch(`/api/admin/orders/${order.id}/status`).set(h.bearer(accessToken))
    .send({ status: 'confirmed' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  await t.waitForCalls(2);
  assert.ok(t.calls()[0].body.text.includes(`Buyurtma #${order.id}`));
  assert.ok(t.calls()[0].body.text.includes('Tasdiqlangan'));

  t.state.calls = [];
  const same = await h.api().patch(`/api/admin/orders/${order.id}/status`).set(h.bearer(accessToken))
    .send({ status: 'confirmed' });
  assert.equal(same.status, 200);
  await t.settle();
  assert.equal(t.calls().length, 0);
});

test('token bo\'lmasa: bildirishnoma xatosiz o\'tkazib yuboriladi, buyurtma ishlaydi', async () => {
  t.disableBot();
  assert.equal(await telegram.sendMessage(123, 'x'), false);
  assert.equal(await telegram.notifyAdmins('x'), 0);
  await t.placeOrder();
  await t.settle();
  assert.equal(t.calls().length, 0);
});

test('Telegram API xatosi yoki tarmoq uzilishi buyurtmani buzmaydi (faqat log)', async () => {
  const origError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args.join(' '));
  try {
    t.state.impl = async () => { throw new Error('network down'); };
    await t.placeOrder();
    await t.waitForCalls(2);
    await t.settle();

    t.state.impl = async () => new Response(JSON.stringify({ ok: false, description: 'Forbidden: bot was blocked' }), { status: 403 });
    assert.equal(await telegram.sendMessage(1, 'x'), false);
  } finally {
    console.error = origError;
  }
  assert.ok(logged.some((l) => l.includes('network down')));
  assert.ok(logged.some((l) => l.includes('HTTP 403')));
  assert.ok(logged.every((l) => !l.includes(t.TOKEN)), 'token log\'ga tushmasin');
});

test('HTML-escape: mijoz ismi va izohidagi teglar xabarni buzmaydi', async () => {
  const { order } = await t.placeOrder({ customer_name: '<b>Ali</b> & "Co"', note: '<script>x</script> 1 < 2' });
  await t.waitForCalls(2);
  const { text } = t.calls('sendMessage')[0].body;
  assert.ok(text.includes('Mijoz: &lt;b&gt;Ali&lt;/b&gt; &amp; &quot;Co&quot;'), text);
  assert.ok(text.includes('Izoh: &lt;script&gt;x&lt;/script&gt; 1 &lt; 2'), text);
  assert.ok(!text.includes('<b>Ali'), text);
  assert.ok(!text.includes('<script>'), text);
  // /buyurtma va /qidir javoblarida ham
  const card = await t.command(Number(t.ADMIN_CHAT), `/buyurtma ${order.id}`);
  assert.ok(card.text.includes('&lt;b&gt;Ali&lt;/b&gt;') && !card.text.includes('<b>Ali'), card.text);
  const found = await t.command(Number(t.ADMIN_CHAT), '/qidir <b>Ali');
  assert.ok(found.text.includes('&lt;b&gt;Ali') && !found.text.includes('<b>Ali'), found.text);
  assert.equal(telegram.escapeHtml(`<a href="x">&'</a>`), '&lt;a href=&quot;x&quot;&gt;&amp;\'&lt;/a&gt;');
});

test('uzun xabar 4096 belgidan oshmaydigan qismlarga bo\'linadi, tugmalar oxirgisida', async () => {
  const line = `${'x'.repeat(90)} &amp; <b>q</b>`;
  const text = Array.from({ length: 120 }, (_, i) => `${i}: ${line}`).join('\n');
  const parts = telegram.splitMessage(text);
  assert.ok(parts.length >= 3);
  parts.forEach((p) => assert.ok(p.length <= 4096));
  assert.equal(parts.join('\n'), text, 'qator chegarasida bo\'lingan, hech narsa yo\'qolmagan');

  // Bitta juda uzun qator: entity (&amp;) o'rtasidan kesilmaydi
  const long = `${'a'.repeat(4094)}&amp;${'b'.repeat(5000)}`;
  const longParts = telegram.splitMessage(long);
  assert.equal(longParts.join(''), long);
  longParts.forEach((p) => {
    assert.ok(p.length <= 4096);
    assert.ok(!/&[a-z]*$/.test(p), 'entity kesilmagan');
  });

  const keyboard = { inline_keyboard: [[{ text: 'ok', callback_data: 'st:1:confirmed' }]] };
  assert.equal(await telegram.sendMessage(5, text, { reply_markup: keyboard }), true);
  const sent = t.calls('sendMessage');
  assert.equal(sent.length, parts.length);
  sent.forEach((c, i) => {
    assert.equal(c.body.text, parts[i]);
    assert.equal(c.body.parse_mode, 'HTML');
    assert.equal(Boolean(c.body.reply_markup), i === sent.length - 1);
  });
  // Tahrirlashda bo'lib bo'lmaydi — 4096 ga sig'diriladi
  assert.ok(telegram.fitMessage(text).length <= 4096);
});

test('formatlash: summa, Asia/Tashkent sana, chat ID ro\'yxati', () => {
  assert.equal(telegram.formatMoney('1250000.00'), "1 250 000 so'm");
  assert.equal(telegram.formatMoney(1500.5), "1 500.5 so'm");
  assert.equal(telegram.formatDateTime('2026-12-06T15:05:00Z'), '06.12.2026 20:05');
  assert.equal(telegram.formatDateTime('2026-12-31T19:30:00Z'), '01.01.2027 00:30');
  assert.deepEqual(telegram.parseChatIds(' 1, -100,abc,, 2 '), ['1', '-100', '2']);
});

test('env tekshiruvi: Telegram ixtiyoriy, lekin berilgan qiymat formati tekshiriladi', () => {
  const { validateEnv } = require('../src/config/env');
  t.disableBot();
  assert.deepEqual(validateEnv(), [], 'Telegram sozlanmagan bo\'lsa xato yo\'q');
  process.env.TELEGRAM_BOT_TOKEN = 'notogri token';
  process.env.TELEGRAM_WEBHOOK_SECRET = 'bosh joy bor';
  process.env.TELEGRAM_ADMIN_CHAT_IDS = '123,abc';
  process.env.TELEGRAM_LOW_STOCK_THRESHOLD = '-1';
  process.env.TELEGRAM_DAILY_REPORT_TIME = '24:00';
  process.env.TELEGRAM_DAILY_REPORT_ENABLED = 'ha';
  assert.equal(validateEnv().filter((e) => e.startsWith('TELEGRAM_')).length, 6);
  t.enableBot({ TELEGRAM_LOW_STOCK_THRESHOLD: '10', TELEGRAM_DAILY_REPORT_TIME: '08:30', TELEGRAM_DAILY_REPORT_ENABLED: 'false' });
  assert.deepEqual(validateEnv(), []);
  const cfg = telegram.config();
  assert.equal(cfg.lowStockThreshold, 10);
  assert.equal(cfg.dailyReportTime, '08:30');
  assert.equal(cfg.dailyReportEnabled, false);
  t.disableBot();
  process.env.TELEGRAM_BOT_TOKEN = t.TOKEN;
  const defaults = telegram.config();
  assert.equal(defaults.lowStockThreshold, 5);
  assert.equal(defaults.dailyReportTime, '20:00');
  assert.equal(defaults.dailyReportEnabled, true);
});
