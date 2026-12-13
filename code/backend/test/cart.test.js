// Kirgan mijozning savatchasi: hamma qurilmada bir xil, kirishda birlashtirish, buyurtmadan keyin tozalash.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const customers = require('../src/modules/user/customers.service');

let tgSeq = 7000;
/** Telegram oqimini servis darajasida bajarib, mijoz sessiyasini oladi (bot oqimi customers.test.js da) */
async function customerSession(phone) {
  tgSeq += 1;
  const { loginToken } = await customers.createLoginRequest();
  await customers.attachTelegramUser(loginToken, tgSeq);
  await customers.verifyContact({ telegramUserId: tgSeq, chatId: tgSeq, phone, fullName: 'Savatcha Test' });
  return customers.pollLogin(loginToken);
}

let ali;
let vali;
let products;

before(async () => {
  await h.setup();
  ali = await customerSession('998901110001');
  vali = await customerSession('998901110002');
  products = (await h.api().get('/api/products?limit=10')).body.data.filter((p) => p.stock_quantity >= 5);
});
after(h.teardown);

const as = (session, ip) => {
  const c = h.api(ip);
  const auth = (req) => req.set(h.bearer(session.accessToken));
  return {
    get: () => auth(c.get('/api/cart')),
    put: (items) => auth(c.put('/api/cart')).send({ items }),
    merge: (items) => auth(c.post('/api/cart/merge')).send({ items }),
    order: (items) => auth(c.post('/api/orders')).send({ customer_name: 'Ali', phone: '998901110001', address: 'Toshkent, Sergeli 3', items }),
  };
};
const sorted = (items) => [...items].sort((a, b) => a.product_id - b.product_id);

test('tokensiz 401, xodim tokeni bilan ham 401', async () => {
  assert.equal((await h.api().get('/api/cart')).status, 401);
  const staff = (await h.tokenFor(h.ADMIN)).accessToken;
  assert.equal((await h.api().get('/api/cart').set(h.bearer(staff))).status, 401);
});

test('telefonda qo\'shilgan mahsulot kompyuterda ham ko\'rinadi', async () => {
  const phone = as(ali, '198.51.100.1');
  const laptop = as(ali, '198.51.100.2');
  assert.deepEqual((await laptop.get()).body, { items: [] });

  const [a, b] = products;
  assert.equal((await phone.put([{ product_id: a.id, quantity: 2 }, { product_id: b.id, quantity: 1 }])).status, 200);
  assert.deepEqual(sorted((await laptop.get()).body.items), sorted([{ product_id: a.id, quantity: 2 }, { product_id: b.id, quantity: 1 }]));

  // Kompyuterda o'zgartirildi -> telefonda ham
  await laptop.put([{ product_id: a.id, quantity: 5 }]);
  assert.deepEqual((await phone.get()).body.items, [{ product_id: a.id, quantity: 5 }]);
});

test('kirishda brauzerdagi savatcha qo\'shiladi; qayta birlashtirish miqdorni ikki barobar qilmaydi', async () => {
  const [a, , c] = products;
  const s = as(ali);
  await s.put([{ product_id: a.id, quantity: 2 }]);
  const merged = await s.merge([{ product_id: a.id, quantity: 1 }, { product_id: c.id, quantity: 3 }]);
  const expected = sorted([{ product_id: a.id, quantity: 2 }, { product_id: c.id, quantity: 3 }]);
  assert.deepEqual(sorted(merged.body.items), expected);
  assert.deepEqual(sorted((await s.merge([{ product_id: c.id, quantity: 3 }])).body.items), expected, 'ikkinchi tab ham birlashtirsa');
});

test('mijozlar savatchalari bir-biriga aralashmaydi', async () => {
  await as(vali).put([{ product_id: products[3].id, quantity: 7 }]);
  const aliItems = (await as(ali).get()).body.items;
  assert.ok(!aliItems.some((i) => i.product_id === products[3].id && i.quantity === 7));
  assert.deepEqual((await as(vali).get()).body.items, [{ product_id: products[3].id, quantity: 7 }]);
});

test('tekshiruv: noto\'g\'ri miqdor 400, 50 dan ortiq qator 400, mavjud bo\'lmagan mahsulot tashlab yuboriladi, bo\'sh — tozalaydi', async () => {
  const s = as(ali);
  assert.equal((await s.put([{ product_id: products[0].id, quantity: 0 }])).status, 400);
  assert.equal((await s.put('salom')).status, 400);
  const many = Array.from({ length: 51 }, (_, i) => ({ product_id: i + 1, quantity: 1 }));
  assert.equal((await s.put(many)).status, 400);

  const res = await s.put([{ product_id: 999999, quantity: 1 }, { product_id: products[0].id, quantity: 20000 }]);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.items, [{ product_id: products[0].id, quantity: 10000 }], 'noma\'lum ID tashlandi, miqdor chegaralandi');

  assert.deepEqual((await s.put([])).body, { items: [] });
});

test('buyurtma berilganda buyurtma qilingan mahsulotlar savatchadan olinadi, qolganlari qoladi', async () => {
  const [a, b] = products;
  const s = as(ali);
  await s.put([{ product_id: a.id, quantity: 1 }, { product_id: b.id, quantity: 2 }]);
  const res = await s.order([{ product_id: a.id, quantity: 1 }]);
  assert.equal(res.status, 201);
  assert.deepEqual((await s.get()).body.items, [{ product_id: b.id, quantity: 2 }]);
});
