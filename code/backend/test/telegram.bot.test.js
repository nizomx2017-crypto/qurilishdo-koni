// Telegram bot: buyruqlar, inline tugmalar (callback_query), kam qoldiq, kunlik hisobot, menyu.
// Telegram API'ga haqiqiy so'rov YUBORILMAYDI: globalThis.fetch mock qilinadi (test/telegramMock.js).
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const t = require('./telegramMock');
const telegram = require('../src/modules/telegram/telegram.service');
const reports = require('../src/modules/telegram/telegram.reports');
const bot = require('../src/modules/telegram/telegram.bot');

const ADMIN = Number(t.ADMIN_CHAT);
const ADMIN_COMMANDS = ['yangi', 'buyurtma 1', 'buyurtmalar', 'qidir Ali', 'bugun', 'hafta', 'oy', 'top', 'qoldiq', 'holat'];

before(async () => {
  await h.setup();
  t.install();
});
after(h.teardown);
beforeEach(() => {
  t.reset();
  t.enableBot();
});

async function statusOf(orderId) {
  return (await h.db.query('SELECT status FROM orders WHERE id = $1', [orderId])).rows[0].status;
}
async function stockOf(productId) {
  return (await h.db.query('SELECT stock_quantity FROM products WHERE id = $1', [productId])).rows[0].stock_quantity;
}
/** Buyurtma yaratadi va uning bildirishnomalari tugashini kutadi, so'ng chaqiruvlar tozalanadi */
async function freshOrder(opts) {
  const res = await t.placeOrder(opts);
  await t.waitForCalls(2, 'sendMessage');
  await t.settle(50);
  t.state.calls = [];
  return res;
}
/** Callback yuboradi va answerCallbackQuery'ni kutadi */
async function click(chatId, data, from) {
  t.state.calls = [];
  assert.equal((await t.webhook(t.callback(chatId, data, from))).status, 200);
  await t.waitForCalls(1, 'answerCallbackQuery');
  await t.settle(100);
  return {
    answer: t.calls('answerCallbackQuery')[0].body,
    edits: t.calls('editMessageText').map((c) => c.body),
    sent: t.calls('sendMessage').map((c) => c.body),
  };
}

// ---------------------------------------------------------------- huquqlar va /yordam

test('admin bo\'lmagan foydalanuvchi: /start va /yordam ishlaydi, qolgan hammasiga "Ruxsat yo\'q"', async () => {
  const help = await t.command(t.OTHER_CHAT, '/yordam');
  assert.ok(help.text.includes('/start') && help.text.includes('/yordam'), help.text);
  assert.ok(!help.text.includes('/buyurtma'), 'admin buyruqlari ko\'rsatilmaydi');

  for (const cmd of [...ADMIN_COMMANDS, 'nomalum']) {
    assert.equal((await t.command(t.OTHER_CHAT, `/${cmd}`)).text, "Ruxsat yo'q", `/${cmd}`);
  }
});

test('/yordam admin uchun barcha buyruqlar; noma\'lum buyruq /yordam ga yo\'naltiradi', async () => {
  const help = await t.command(ADMIN, '/yordam');
  for (const c of bot.COMMANDS) assert.ok(help.text.includes(`/${c.command} — `), `/${c.command}`);
  assert.equal(help.parse_mode, 'HTML');

  const unknown = await t.command(ADMIN, '/salom');
  assert.ok(unknown.text.includes("Noma'lum buyruq") && unknown.text.includes('/yordam'), unknown.text);
});

// ---------------------------------------------------------------- buyruqlar

test('/yangi: faqat "new" holatidagilar, oxirida /buyurtma ga ishora', async () => {
  const { order: a } = await freshOrder({ customer_name: 'Yangi Bir' });
  const { order: b } = await freshOrder({ customer_name: 'Tasdiqlangan Ikki' });
  await click(ADMIN, `st:${b.id}:confirmed`);

  const { text } = await t.command(ADMIN, '/yangi');
  assert.ok(text.includes(`#${a.id} · Yangi Bir`), text);
  assert.ok(!text.includes(`#${b.id} ·`), text);
  assert.ok(text.trim().endsWith('/buyurtma &lt;raqam&gt;'), text);
  const lines = text.split('\n').filter((l) => l.startsWith('#'));
  assert.ok(lines.length <= 20);
});

test('/buyurtma <id>: to\'liq tafsilot va tugmalar; noto\'g\'ri va mavjud bo\'lmagan raqam', async () => {
  const { order, product } = await freshOrder({ quantity: 3, note: 'Tezroq' });
  const reply = await t.command(ADMIN, `/buyurtma ${order.id}`);
  const { text } = reply;
  for (const part of [`Buyurtma #${order.id}`, 'Mijoz: Telegram Testov', 'Telefon: +998 90 123 45 67',
    'Izoh: Tezroq', `1. ${product.name} — 3`, `Jami: ${telegram.formatMoney(order.total_amount)}`, 'Holat: <b>Yangi</b>',
    `Sana: ${telegram.formatDateTime(order.created_at)}`]) {
    assert.ok(text.includes(part), `${part}\n${text}`);
  }
  assert.deepEqual(reply.reply_markup.inline_keyboard[0].map((b) => b.callback_data),
    [`st:${order.id}:confirmed`, `st:${order.id}:cancelled`]);

  assert.ok((await t.command(ADMIN, '/buyurtma abc')).text.startsWith('Foydalanish'));
  assert.ok((await t.command(ADMIN, '/buyurtma')).text.startsWith('Foydalanish'));
  assert.equal((await t.command(ADMIN, '/buyurtma 999999')).text, 'Buyurtma #999999 topilmadi');
});

test('/qidir: telefon raqami qismi (faqat raqamlar) va mijoz ismi bo\'yicha, ko\'pi bilan 10 ta', async () => {
  const { order } = await freshOrder({ customer_name: 'Qidiruv Qahramonov', phone: '+998 (93) 777-66-55' });

  const byPhone = await t.command(ADMIN, '/qidir 93 777 66');
  assert.ok(byPhone.text.includes(`#${order.id} · Qidiruv Qahramonov`), byPhone.text);
  const byPhone2 = await t.command(ADMIN, '/qidir 7776655');
  assert.ok(byPhone2.text.includes(`#${order.id} ·`), byPhone2.text);
  const byName = await t.command(ADMIN, '/qidir qahramon');
  assert.ok(byName.text.includes(`#${order.id} ·`), byName.text);

  // LIKE maxsus belgilari hamma narsaga mos kelmaydi
  assert.ok((await t.command(ADMIN, '/qidir %')).text.includes('hech narsa topilmadi'));
  assert.ok((await t.command(ADMIN, '/qidir')).text.startsWith('Foydalanish'));

  for (let i = 0; i < 11; i += 1) await freshOrder({ customer_name: `Ommaviy Mijoz ${i}` });
  const many = await t.command(ADMIN, '/qidir Ommaviy');
  assert.equal(many.text.split('\n').filter((l) => l.startsWith('#')).length, 10);
  assert.ok(many.text.includes('Ommaviy Mijoz 10'), 'eng oxirgilari birinchi');
});

test('/bugun, /hafta, /oy: son, holatlar kesimi, tushum (bekor qilinganlarsiz), o\'rtacha chek', async () => {
  await freshOrder({ quantity: 2 });
  const { order: cancelled } = await freshOrder({ quantity: 1 });
  await click(ADMIN, `st:${cancelled.id}:cancelled`);

  const { rows: [exp] } = await h.db.query(
    `SELECT COUNT(*)::int AS cnt,
            COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
            COUNT(*) FILTER (WHERE status = 'new')::int AS fresh,
            COALESCE(SUM(total_amount) FILTER (WHERE status <> 'cancelled'), 0) AS revenue,
            COUNT(*) FILTER (WHERE status <> 'cancelled')::int AS paid
     FROM orders WHERE created_at >= date_trunc('day', NOW() AT TIME ZONE 'Asia/Tashkent') AT TIME ZONE 'Asia/Tashkent'`
  );
  assert.ok(exp.cancelled >= 1);

  const today = await t.command(ADMIN, '/bugun');
  assert.ok(today.text.includes(`Buyurtmalar: <b>${exp.cnt}</b>`), today.text);
  assert.ok(today.text.includes(`Bekor qilingan: ${exp.cancelled}`), today.text);
  assert.ok(today.text.includes(`Yangi: ${exp.fresh}`), today.text);
  assert.ok(today.text.includes(`Tushum: <b>${telegram.formatMoney(exp.revenue)}</b>`), today.text);
  const avg = Math.round((Number(exp.revenue) / exp.paid) * 100) / 100;
  assert.ok(today.text.includes(`O'rtacha chek: ${telegram.formatMoney(avg)}`), today.text);

  for (const [cmd, title] of [['hafta', 'Shu hafta'], ['oy', 'Shu oy']]) {
    const r = await t.command(ADMIN, `/${cmd}`);
    assert.ok(r.text.includes(title), r.text);
    const stats = await reports.periodStats(cmd === 'hafta' ? 'week' : 'month');
    assert.ok(stats.count >= exp.cnt);
    assert.ok(r.text.includes(`Tushum: <b>${telegram.formatMoney(stats.revenue)}</b>`), r.text);
  }
});

test('/top: oxirgi 7 kundagi eng ko\'p sotilganlar, bekor qilingan buyurtmalar hisobga olinmaydi', async () => {
  const list = (await h.api().get('/api/products?limit=50')).body.data;
  const [a, b] = list;
  await h.db.query('UPDATE products SET stock_quantity = 5000 WHERE id = ANY($1::int[])', [[a.id, b.id]]);
  await freshOrder({ product: a, quantity: 900 });
  const { order: big } = await freshOrder({ product: b, quantity: 2000 });
  await click(ADMIN, `st:${big.id}:cancelled`);

  const { text } = await t.command(ADMIN, '/top');
  const lines = text.split('\n').slice(1);
  assert.ok(lines.length <= 10);
  assert.ok(lines[0].startsWith(`1. ${a.name} — 900`), text);
  const top = await reports.topProducts(7, 10);
  assert.ok(top.every((r) => r.quantity < 2000), 'bekor qilingan 2000 ta kirmagan');
});

test('/qoldiq: chegaradan kam yoki teng mahsulotlar, kamidan ko\'piga', async () => {
  t.enableBot({ TELEGRAM_LOW_STOCK_THRESHOLD: '3' });
  const list = (await h.api().get('/api/products?limit=50')).body.data;
  const [p0, p2, p9] = list.slice(-3);
  await h.db.query('UPDATE products SET stock_quantity = 100 WHERE stock_quantity <= 3');
  await h.db.query('UPDATE products SET stock_quantity = 2 WHERE id = $1', [p2.id]);
  await h.db.query('UPDATE products SET stock_quantity = 0 WHERE id = $1', [p0.id]);
  await h.db.query('UPDATE products SET stock_quantity = 9 WHERE id = $1', [p9.id]);

  const { text } = await t.command(ADMIN, '/qoldiq');
  assert.ok(text.includes('chegara: 3') && text.includes('2 ta'), text);
  const i0 = text.indexOf(`${p0.name} — 0`);
  const i2 = text.indexOf(`${p2.name} — 2`);
  assert.ok(i0 > 0 && i2 > i0, text);
  assert.ok(!text.includes(`${p9.name} — 9`), text);
});

test('/holat: uptime, baza (SELECT 1 va vaqt), Node versiyasi, xotira', async () => {
  const { text } = await t.command(ADMIN, '/holat');
  assert.match(text, /Ishlash vaqti: .*soat/);
  assert.match(text, /Baza: ✅ ulangan \(SELECT 1: [\d.]+ ms\)/);
  assert.ok(text.includes(`Node: ${process.version}`));
  assert.match(text, /Xotira: RSS [\d.]+ MB/);
});

// ---------------------------------------------------------------- inline tugmalar

test('tugma: tasdiqlash — holat o\'zgaradi, xabar yangilanadi, boshqa adminga xabar, bosganga takror yo\'q', async () => {
  const { order } = await freshOrder();
  const { answer, edits } = await click(ADMIN, `st:${order.id}:confirmed`,
    { id: 5, first_name: '<Sardor>', username: 'sardor' });

  assert.equal(await statusOf(order.id), 'confirmed');
  assert.equal(answer.text, 'Holat: Tasdiqlangan');
  assert.equal(edits.length, 1);
  const edit = edits[0];
  assert.equal(edit.chat_id, ADMIN);
  assert.equal(edit.message_id, 77);
  assert.equal(edit.parse_mode, 'HTML');
  assert.ok(edit.text.includes('Holat: <b>Tasdiqlangan</b>'), edit.text);
  assert.match(edit.text, /O'zgartirdi: &lt;Sardor&gt;, \d{2}\.\d{2}\.\d{4} \d{2}:\d{2}/);
  assert.deepEqual(edit.reply_markup.inline_keyboard[0].map((b) => [b.text, b.callback_data]), [
    ["🚚 Yo'lga chiqdi", `st:${order.id}:shipped`],
    ['❌ Bekor qilish', `st:${order.id}:cancelled`],
  ]);

  await t.waitForCalls(1, 'sendMessage');
  await t.settle();
  const notified = t.calls('sendMessage').map((c) => String(c.body.chat_id));
  assert.deepEqual(notified, [t.ADMIN_CHAT_2], 'faqat boshqa admin');
  const note = t.calls('sendMessage')[0].body.text;
  assert.ok(note.includes(`Buyurtma #${order.id}`) && note.includes('Tasdiqlangan') && note.includes('&lt;Sardor&gt;'), note);
});

test('tugma: zanjir new → confirmed → shipped → delivered, yakunda tugma yo\'q', async () => {
  const { order } = await freshOrder();
  await click(ADMIN, `st:${order.id}:confirmed`);
  const shipped = await click(ADMIN, `st:${order.id}:shipped`);
  assert.deepEqual(shipped.edits[0].reply_markup.inline_keyboard[0].map((b) => b.text), ['📦 Yetkazildi', '❌ Bekor qilish']);
  const delivered = await click(ADMIN, `st:${order.id}:delivered`);
  assert.equal(await statusOf(order.id), 'delivered');
  assert.deepEqual(delivered.edits[0].reply_markup, { inline_keyboard: [] });
  assert.ok(delivered.edits[0].text.includes('Holat: <b>Yetkazildi</b>'));
});

test('tugma: bekor qilish qoldiqni mavjud orders.service orqali qaytaradi', async () => {
  const product = await t.pickProduct(50);
  const { order } = await freshOrder({ product, quantity: 7 });
  assert.equal(await stockOf(product.id), 43);

  const { answer, edits } = await click(ADMIN, `st:${order.id}:cancelled`);
  assert.equal(answer.text, 'Holat: Bekor qilingan');
  assert.equal(await statusOf(order.id), 'cancelled');
  assert.equal(await stockOf(product.id), 50);
  assert.deepEqual(edits[0].reply_markup, { inline_keyboard: [] });
});

test('tugma: eskirgan holat — "Holat allaqachon o\'zgargan", xabar joriy holat bilan yangilanadi', async () => {
  const product = await t.pickProduct(50);
  const { order } = await freshOrder({ product, quantity: 5 });
  await click(ADMIN, `st:${order.id}:cancelled`); // birinchi admin bekor qildi
  assert.equal(await stockOf(product.id), 50);

  // Ikkinchi admin eski xabardagi "Tasdiqlash" ni bosadi
  const stale = await click(Number(t.ADMIN_CHAT_2), `st:${order.id}:confirmed`);
  assert.equal(stale.answer.text, 'Holat allaqachon o\'zgargan');
  assert.equal(await statusOf(order.id), 'cancelled');
  assert.equal(stale.edits.length, 1);
  assert.ok(stale.edits[0].text.includes('Holat: <b>Bekor qilingan</b>'));
  assert.deepEqual(stale.edits[0].reply_markup, { inline_keyboard: [] });

  // Xuddi shu holatga qayta bosish ham eskirgan deb qaraladi, qoldiq ikki marta qaytmaydi
  const again = await click(ADMIN, `st:${order.id}:cancelled`);
  assert.equal(again.answer.text, 'Holat allaqachon o\'zgargan');
  assert.equal(await stockOf(product.id), 50);
  assert.equal(again.sent.length, 0, 'bildirishnoma yo\'q');
});

test('tugma: noto\'g\'ri yoki soxta callback_data rad etiladi, holat o\'zgarmaydi', async () => {
  const { order } = await freshOrder();
  const bad = [
    `st:${order.id}:hacked`, `st:${order.id}:new`, `st:abc:confirmed`, `st:-${order.id}:confirmed`,
    `st:0${order.id}:confirmed`, `st:99999999999:confirmed`, `st:${order.id}:confirmed;DROP`,
    `st:${order.id}:Confirmed`, `xx:${order.id}:confirmed`, `st:${order.id}`, '', `st:${order.id}:confirmed `,
  ];
  for (const data of bad) {
    const r = await click(ADMIN, data);
    assert.equal(r.answer.text, "Noto'g'ri so'rov", data);
    assert.equal(r.edits.length, 0, data);
  }
  const r = await click(ADMIN, 12345);
  assert.equal(r.answer.text, "Noto'g'ri so'rov");
  assert.equal(await statusOf(order.id), 'new');

  // Mavjud bo'lmagan buyurtma
  const missing = await click(ADMIN, 'st:2147483647:confirmed');
  assert.equal(missing.answer.text, 'Buyurtma topilmadi');
});

test('tugma: admin bo\'lmagan chatdan — "Ruxsat yo\'q", holat o\'zgarmaydi', async () => {
  const { order } = await freshOrder();
  const r = await click(t.OTHER_CHAT, `st:${order.id}:confirmed`);
  assert.equal(r.answer.text, "Ruxsat yo'q");
  assert.equal(r.edits.length, 0);
  assert.equal(await statusOf(order.id), 'new');
});

// ---------------------------------------------------------------- avtomatik xabarlar

test('kam qoldiq: faqat chegarani kesib o\'tganda bir marta, keyingi buyurtmalarda takrorlanmaydi', async () => {
  t.enableBot({ TELEGRAM_LOW_STOCK_THRESHOLD: '5' });
  const product = await t.pickProduct(8);
  const lowStockCalls = () => t.calls('sendMessage').filter((c) => c.body.text.includes('Kam qoldiq'));

  t.state.calls = [];
  await t.placeOrder({ product, quantity: 2 }); // 8 -> 6: chegaradan yuqorida
  await t.waitForCalls(2, 'sendMessage');
  await t.settle();
  assert.equal(lowStockCalls().length, 0);

  t.state.calls = [];
  await t.placeOrder({ product, quantity: 2 }); // 6 -> 4: kesib o'tdi
  await t.waitFor(() => lowStockCalls().length >= 2);
  await t.settle();
  assert.equal(lowStockCalls().length, 2, 'ikki admin chatga bittadan');
  assert.ok(lowStockCalls()[0].body.text.includes(`${product.name} — 4`));

  t.state.calls = [];
  await t.placeOrder({ product, quantity: 1 }); // 4 -> 3: allaqachon past
  await t.waitForCalls(2, 'sendMessage');
  await t.settle();
  assert.equal(lowStockCalls().length, 0);

  t.state.calls = [];
  await t.placeOrder({ product, quantity: 3 }); // 3 -> 0: baribir takrorlanmaydi
  await t.waitForCalls(2, 'sendMessage');
  await t.settle();
  assert.equal(lowStockCalls().length, 0);
});

test('kunlik hisobot: belgilangan vaqtda bir marta, qayta ishga tushsa ham takrorlanmaydi', async () => {
  await h.db.query('DELETE FROM telegram_state');
  t.enableBot({ TELEGRAM_DAILY_REPORT_TIME: '20:00' });
  // Asia/Tashkent = UTC+5
  const at = (iso) => new Date(iso);

  assert.equal(await reports.runDailyReportTick(at('2026-03-10T14:59:00Z')), false, '19:59 — hali erta');
  assert.equal(t.calls().length, 0);

  assert.equal(await reports.runDailyReportTick(at('2026-03-10T15:00:00Z')), true, '20:00 — yuboriladi');
  const sent = t.calls('sendMessage');
  assert.equal(sent.length, 2);
  assert.ok(sent[0].body.text.includes('Kun yakuni') && sent[0].body.text.includes('Kam qoldiqdagi mahsulotlar'));
  assert.ok(sent[0].body.text.includes('Tushum'));

  t.state.calls = [];
  assert.equal(await reports.runDailyReportTick(at('2026-03-10T15:00:30Z')), false, 'xuddi shu daqiqa (restart)');
  assert.equal(await reports.runDailyReportTick(at('2026-03-10T15:02:00Z')), false, 'oyna ichida, lekin yuborilgan');
  assert.equal(await reports.runDailyReportTick(at('2026-03-10T15:10:00Z')), false, 'oynadan keyin');
  assert.equal(t.calls().length, 0);

  assert.equal(await reports.runDailyReportTick(at('2026-03-11T15:01:00Z')), true, 'ertasi kuni');

  t.state.calls = [];
  t.enableBot({ TELEGRAM_DAILY_REPORT_ENABLED: 'false' });
  assert.equal(await reports.runDailyReportTick(at('2026-03-12T15:00:00Z')), false, 'o\'chirilgan');
  t.disableBot();
  assert.equal(await reports.runDailyReportTick(at('2026-03-12T15:00:00Z')), false, 'token yo\'q');
  assert.equal(t.calls().length, 0);
});

test('menyu: umumiy scope — start va yordam, har bir admin chatga — barcha buyruqlar', async () => {
  assert.equal(await bot.setupCommands(), true);
  const sets = t.calls('setMyCommands').map((c) => c.body);
  assert.equal(sets.length, 3);
  assert.deepEqual(sets[0].scope, { type: 'default' });
  assert.deepEqual(sets[0].commands.map((c) => c.command), ['start', 'yordam']);
  for (const [i, chat] of [[1, t.ADMIN_CHAT], [2, t.ADMIN_CHAT_2]]) {
    assert.deepEqual(sets[i].scope, { type: 'chat', chat_id: Number(chat) });
    assert.deepEqual(sets[i].commands.map((c) => c.command), bot.COMMANDS.map((c) => c.command));
    sets[i].commands.forEach((c) => assert.ok(c.description.length >= 3 && c.description.length <= 256));
  }

  // Xato bo'lsa — faqat log, throw yo'q
  const origError = console.error;
  console.error = () => {};
  try {
    t.state.impl = async () => { throw new Error('offline'); };
    assert.equal(await bot.setupCommands(), true);
  } finally {
    console.error = origError;
  }
  t.disableBot();
  assert.equal(await bot.setupCommands(), false);
});
