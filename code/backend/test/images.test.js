// Mahsulot rasmlari: paneldan yuklash, ochiq berish (kesh), huquqlar va himoya.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

// Eng kichik haqiqiy PNG (1x1) va JPEG boshlanishi
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'
);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);

let admin;
let manager;
let productId;

before(async () => {
  await h.setup();
  admin = (await h.tokenFor(h.ADMIN)).accessToken;
  const m = await h.createStaff(admin, { username: 'rasm_menejer', roleName: 'Menejer' });
  manager = (await h.tokenFor(m)).accessToken;
  productId = (await h.api().get('/api/products?limit=1')).body.data[0].id;
});
after(h.teardown);

const upload = (id, body, type = 'image/png', token = admin) =>
  h.api().put(`/api/admin/products/${id}/image`).set(h.bearer(token)).set('Content-Type', type).send(body);

test('yuklash: image_url yangilanadi, rasm ochiq beriladi, uzoq keshlanadi va 304 ishlaydi', async () => {
  const res = await upload(productId, PNG);
  assert.equal(res.status, 200);
  assert.match(res.body.image_url, new RegExp(`^/api/products/${productId}/image\\?v=[0-9a-f]{12}$`));

  const product = await h.api().get(`/api/products/${productId}`);
  assert.equal(product.body.image_url, res.body.image_url);

  const img = await h.api().get(res.body.image_url).buffer(true).parse((r, cb) => {
    const chunks = [];
    r.on('data', (c) => chunks.push(c));
    r.on('end', () => cb(null, Buffer.concat(chunks)));
  });
  assert.equal(img.status, 200);
  assert.equal(img.headers['content-type'], 'image/png');
  assert.match(img.headers['cache-control'], /max-age=31536000, immutable/);
  assert.ok(Buffer.compare(img.body, PNG) === 0, 'baytlar aynan o\'zi');

  const again = await h.api().get(res.body.image_url).set('If-None-Match', img.headers.etag);
  assert.equal(again.status, 304);
});

test('almashtirish: manzil (hash) o\'zgaradi; o\'chirish: image_url bo\'shaydi, rasm 404', async () => {
  const first = (await upload(productId, PNG)).body.image_url;
  const second = (await upload(productId, JPEG, 'image/jpeg')).body.image_url;
  assert.notEqual(first, second);
  assert.equal((await h.api().get(second)).headers['content-type'], 'image/jpeg');

  const del = await h.api().delete(`/api/admin/products/${productId}/image`).set(h.bearer(admin));
  assert.deepEqual(del.body, { image_url: null });
  assert.equal((await h.api().get(`/api/products/${productId}`)).body.image_url, null);
  assert.equal((await h.api().get(`/api/products/${productId}/image`)).status, 404);
});

test('himoya: soxta rasm 415, 2 MB dan katta 413, boshqa tur 400, mahsulot yo\'q 404', async () => {
  const fake = await upload(productId, Buffer.from('bu rasm emas, matn 12345'), 'image/png');
  assert.equal(fake.status, 415);
  assert.equal(fake.body.error.code, 'IMAGE_TYPE');

  const big = await upload(productId, Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]));
  assert.equal(big.status, 413);

  const text = await upload(productId, 'salom', 'text/plain');
  assert.equal(text.status, 400);
  assert.equal(text.body.error.code, 'IMAGE_REQUIRED');

  assert.equal((await upload(999999, PNG)).status, 404);
});

test('huquqlar: tokensiz 401, PRODUCT_UPDATE yo\'q menejer 403', async () => {
  assert.equal((await h.api().put(`/api/admin/products/${productId}/image`).set('Content-Type', 'image/png').send(PNG)).status, 401);
  const denied = await upload(productId, PNG, 'image/png', manager);
  assert.equal(denied.status, 403);
  assert.deepEqual(denied.body.error.requiredAccess, ['PRODUCT_UPDATE']);
  assert.equal((await h.api().delete(`/api/admin/products/${productId}/image`).set(h.bearer(manager))).status, 403);
  // Rasm marshruti boshqa /api/admin/products so'rovlariga aralashmaydi: ro'yxat avvalgidek PRODUCT_VIEW talab qiladi
  const list = await h.api().get('/api/admin/products').set(h.bearer(manager));
  assert.deepEqual(list.body.error.requiredAccess, ['PRODUCT_VIEW']);
});

test('rasm so\'rovlari umumiy rate-limit\'ga hisoblanmaydi (katalogda bir sahifada ko\'p rasm)', async () => {
  const url = (await upload(productId, PNG)).body.image_url;
  const client = h.api('203.0.113.77');
  for (let i = 0; i < 320; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const r = await client.get(url);
    assert.equal(r.status, 200, `so'rov #${i + 1}`);
  }
  assert.equal((await client.get('/api/categories')).status, 200);
});
