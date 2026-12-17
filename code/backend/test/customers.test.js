// Mijoz akkaunti: Telegram orqali kirish, "Mening buyurtmalarim", akkauntsiz buyurtmalarni bog'lash.
// Telegram API'ga haqiqiy so'rov YUBORILMAYDI: globalThis.fetch mock qilinadi (test/telegramMock.js).
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const t = require('./telegramMock');

const ALI = { id: 501, first_name: 'Ali', last_name: 'Valiyev', username: 'ali_v' };
const VALI = { id: 502, first_name: 'Vali' };
const ALI_PHONE = '998907776655';

let staffToken;
let updateId = 1000;

before(async () => {
  await h.setup();
  t.install();
  staffToken = (await h.tokenFor(h.ADMIN)).accessToken;
});
after(h.teardown);
beforeEach(async () => {
  await h.bus.drain();
  t.reset();
  t.enableBot({ TELEGRAM_BOT_USERNAME: 'jnsavdo_test_bot' });
});

const bearer = (token) => ({ Authorization: `Bearer ${token}` });
const privateChat = (from) => ({ id: from.id, type: 'private' });

/** Webhook orqali xabar yuboradi va bot javobini (oxirgi sendMessage/editMessageText) kutadi */
async function send(update, method = 'sendMessage') {
  t.state.calls = [];
  const res = await t.webhook({ update_id: (updateId += 1), ...update });
  assert.equal(res.status, 200);
  await t.waitForCalls(1, method);
  await t.settle(30);
  const list = t.calls(method);
  return list[list.length - 1].body;
}
const startCmd = (from, token) => send({ message: { message_id: 1, chat: privateChat(from), from, text: `/start login_${token}` } });
const shareContact = (from, contact) => send({ message: { message_id: 2, chat: privateChat(from), from, contact } });
const pressConfirm = (from, token) => send({
  callback_query: { id: `cb-${updateId}`, from, data: `lg:${token}`, message: { message_id: 9, chat: privateChat(from) } },
}, 'editMessageText');

async function startLogin() {
  const res = await h.api().post('/api/customer/auth/start');
  assert.equal(res.status, 201);
  assert.match(res.body.loginToken, /^[A-Za-z0-9_-]{43}$/);
  return res.body.loginToken;
}
const poll = (loginToken) => h.api().post('/api/customer/auth/poll').send({ loginToken });

async function guestOrder(phone) {
  const product = await t.pickProduct();
  const res = await h.api().post('/api/orders').send({
    customer_name: 'Mehmon', phone, address: 'Toshkent, Yunusobod 4',
    items: [{ product_id: product.id, quantity: 1 }], ...(await h.knownCaptcha()),
  });
  assert.equal(res.status, 201);
  await h.bus.drain(); // adminlarga ketadigan xabarlar keyingi bot javobiga aralashmasin
  return res.body;
}

let aliTokens; // { accessToken, refreshToken, customer }
let aliGuestOrderId;

test('sayt bot username\'ini oladi: GET /api/telegram/info', async () => {
  const res = await h.api().get('/api/telegram/info');
  assert.deepEqual(res.body, { enabled: true, botUsername: 'jnsavdo_test_bot' });
  t.disableBot();
  assert.deepEqual((await h.api().get('/api/telegram/info')).body, { enabled: false, botUsername: null });
});

test('birinchi kirish: /start -> raqamni yuborish -> sayt sessiyani BIR MARTA oladi; eski buyurtmalar bog\'lanadi', async () => {
  aliGuestOrderId = (await guestOrder('+998 (90) 777-66-55')).id; // akkauntdan OLDIN berilgan
  const otherGuest = await guestOrder('+998 91 000 00 00');

  const token = await startLogin();
  assert.deepEqual((await poll(token)).body, { status: 'pending', started: false });

  const askContact = await startCmd(ALI, token);
  assert.equal(askContact.reply_markup.keyboard[0][0].request_contact, true);
  assert.deepEqual((await poll(token)).body, { status: 'pending', started: true });

  // Boshqa odamning raqami — rad
  const foreign = await shareContact(ALI, { phone_number: '998901112233', first_name: 'Begona', user_id: 777 });
  assert.match(foreign.text, /o'zingizning raqamingizni/);
  assert.equal((await poll(token)).body.status, 'pending');

  const ok = await shareContact(ALI, { phone_number: `+${ALI_PHONE}`, first_name: 'Ali', last_name: 'Valiyev', user_id: ALI.id });
  assert.match(ok.text, /Saytga qayting/);
  assert.deepEqual(ok.reply_markup, { remove_keyboard: true });

  const res = await poll(token);
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'confirmed');
  assert.deepEqual(res.body.customer, { id: res.body.customer.id, fullName: 'Ali Valiyev', phone: ALI_PHONE, telegramUsername: 'ali_v' });
  aliTokens = res.body;
  assert.equal((await poll(token)).status, 410, 'sessiya faqat bir marta beriladi');

  await h.bus.drain(); // user.customer_verified -> shop bog'laydi
  const my = await h.api().get('/api/orders/my').set(bearer(aliTokens.accessToken));
  assert.equal(my.status, 200);
  assert.deepEqual(my.body.data.map((o) => o.id), [aliGuestOrderId]);
  assert.ok(my.body.data[0].items.length > 0);
  assert.ok(!my.body.data.some((o) => o.id === otherGuest.id), 'boshqa raqamdagi buyurtma bog\'lanmaydi');
});

test('mijoz va xodim tokenlari aralashmaydi', async () => {
  assert.equal((await h.api().get('/api/auth/me').set(bearer(aliTokens.accessToken))).status, 401);
  assert.equal((await h.api().get('/api/admin/orders').set(bearer(aliTokens.accessToken))).status, 401);
  assert.equal((await h.api().get('/api/customer/me').set(bearer(staffToken))).status, 401);
  assert.equal((await h.api().get('/api/orders/my')).status, 401);
  const me = await h.api().get('/api/customer/me').set(bearer(aliTokens.accessToken));
  assert.equal(me.body.phone, ALI_PHONE);
});

test('akkaunt bilan buyurtma: captcha so\'ralmaydi, akkauntga bog\'lanadi; begona buyurtma 404', async () => {
  const product = await t.pickProduct();
  const body = { customer_name: 'Ali Valiyev', phone: ALI_PHONE, address: 'Toshkent, Chilonzor 5', items: [{ product_id: product.id, quantity: 1 }] };

  assert.equal((await h.api().post('/api/orders').send(body)).body.error.code, 'CAPTCHA_REQUIRED', 'akkauntsiz — captcha shart');
  assert.equal((await h.api().post('/api/orders').set(bearer('noto.gri.token')).send(body)).status, 401,
    'buzuq token bilan jimgina akkauntsiz ketib qolmaydi');

  const res = await h.api().post('/api/orders').set(bearer(aliTokens.accessToken)).send(body);
  assert.equal(res.status, 201);
  const my = await h.api().get('/api/orders/my').set(bearer(aliTokens.accessToken));
  assert.deepEqual(my.body.data.map((o) => o.id), [res.body.id, aliGuestOrderId]);
  assert.equal((await h.api().get(`/api/orders/my/${res.body.id}`).set(bearer(aliTokens.accessToken))).body.id, res.body.id);

  const stranger = await guestOrder('+998 93 333 33 33');
  assert.equal((await h.api().get(`/api/orders/my/${stranger.id}`).set(bearer(aliTokens.accessToken))).status, 404);
});

test('qayta kirish: "Kirishni tasdiqlash" tugmasi; boshqa Telegram foydalanuvchisi tasdiqlay olmaydi', async () => {
  const token = await startLogin();
  const ask = await startCmd(ALI, token);
  assert.match(ask.text, /\+998 90 \*\*\* \*\* 55/);
  assert.equal(ask.reply_markup.inline_keyboard[0][0].callback_data, `lg:${token}`);

  // Vali shu havolani o'ziga ochib ko'radi — so'rov allaqachon Ali'ga bog'langan
  assert.match((await startCmd(VALI, token)).text, /eskirgan/);
  assert.match((await pressConfirm(VALI, token)).text, /eskirgan/);
  assert.equal((await poll(token)).body.status, 'pending');

  assert.match((await pressConfirm(ALI, token)).text, /Kirish tasdiqlandi/);
  const res = await poll(token);
  assert.equal(res.body.status, 'confirmed');
  assert.equal(res.body.customer.phone, ALI_PHONE);
});

test('eskirgan kirish so\'rovi va noto\'g\'ri token', async () => {
  const token = await startLogin();
  await h.db.query(`UPDATE customer_login_requests SET expires_at = NOW() - INTERVAL '1 minute'`);
  assert.match((await startCmd(ALI, token)).text, /eskirgan/);
  assert.equal((await poll(token)).status, 410);
  assert.equal((await poll('qisqa')).status, 400);
});

test('refresh rotatsiyasi; eski refresh qayta kelsa barcha sessiyalar yopiladi; logout', async () => {
  const r1 = await h.api().post('/api/customer/auth/refresh').send({ refreshToken: aliTokens.refreshToken });
  assert.equal(r1.status, 200);
  assert.ok(r1.body.accessToken && r1.body.refreshToken !== aliTokens.refreshToken);

  const reuse = await h.api().post('/api/customer/auth/refresh').send({ refreshToken: aliTokens.refreshToken });
  assert.equal(reuse.body.error.code, 'SESSION_REVOKED');
  assert.equal((await h.api().post('/api/customer/auth/refresh').send({ refreshToken: r1.body.refreshToken })).status, 401);
});

test('ism o\'zgartirish va Telegram raqami o\'zgarsa akkaunt yangilanadi', async () => {
  const token = await startLogin();
  await startCmd(ALI, token);
  await pressConfirm(ALI, token);
  const session = (await poll(token)).body;

  const renamed = await h.api().patch('/api/customer/me').set(bearer(session.accessToken)).send({ fullName: 'Alisher Valiyev' });
  assert.equal(renamed.body.fullName, 'Alisher Valiyev');

  await shareContact(ALI, { phone_number: '998935554433', first_name: 'Ali', user_id: ALI.id });
  const me = await h.api().get('/api/customer/me').set(bearer(session.accessToken));
  assert.equal(me.body.phone, '998935554433');
  const { rows } = await h.db.query('SELECT COUNT(*)::int AS n FROM customers');
  assert.equal(rows[0].n, 1, 'yangi akkaunt ochilmaydi — o\'sha akkaunt yangilanadi');
});

test('mijozga Telegram xabari: akkaunt bilan buyurtma qabul qilindi va holat o\'zgardi; akkauntsizga — yo\'q', async () => {
  // Ali (telegram 501) — yuqoridagi testlarda akkaunt ochgan; yangi sessiya olamiz
  const token = await startLogin();
  await startCmd(ALI, token);
  await pressConfirm(ALI, token);
  const session = (await poll(token)).body;
  const product = await t.pickProduct();

  t.state.calls = [];
  const res = await h.api().post('/api/orders').set(bearer(session.accessToken)).send({
    customer_name: 'Ali', phone: '998935554433', address: 'Toshkent, Olmazor 7', items: [{ product_id: product.id, quantity: 2 }],
  });
  assert.equal(res.status, 201);
  await t.waitFor(() => t.calls('sendMessage').some((c) => String(c.body.chat_id) === String(ALI.id)));
  const created = t.calls('sendMessage').find((c) => String(c.body.chat_id) === String(ALI.id)).body.text;
  assert.match(created, new RegExp(`Buyurtmangiz №${res.body.id} qabul qilindi`));
  assert.match(created, /— 2 /);

  t.state.calls = [];
  const st = await h.api().patch(`/api/admin/orders/${res.body.id}/status`).set(bearer(staffToken)).send({ status: 'shipped' }).catch(() => null);
  // new -> shipped o'tishi yo'q: avval tasdiqlaymiz
  assert.equal(st.status, 400);
  await h.api().patch(`/api/admin/orders/${res.body.id}/status`).set(bearer(staffToken)).send({ status: 'confirmed' });
  await t.waitFor(() => t.calls('sendMessage').some((c) => String(c.body.chat_id) === String(ALI.id)));
  const toAli = t.calls('sendMessage').filter((c) => String(c.body.chat_id) === String(ALI.id));
  assert.equal(toAli.length, 1);
  assert.match(toAli[0].body.text, new RegExp(`№${res.body.id} <b>tasdiqlandi</b>`));
  assert.ok(!/O'zgartirdi/.test(toAli[0].body.text), 'mijozga kim o\'zgartirgani ko\'rsatilmaydi');

  // Akkauntsiz buyurtma: mijozga hech narsa yuborilmaydi (faqat adminlarga)
  t.state.calls = [];
  await guestOrder('+998 90 444 44 44');
  await t.waitForCalls(2, 'sendMessage');
  await h.bus.drain();
  await t.settle(50);
  const admins = new Set([t.ADMIN_CHAT, t.ADMIN_CHAT_2]);
  assert.ok(t.calls('sendMessage').every((c) => admins.has(String(c.body.chat_id))));
});
