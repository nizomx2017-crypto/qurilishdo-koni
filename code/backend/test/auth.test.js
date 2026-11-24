// Xodimlar paneli: username + parol, captcha, qulf, JWT sessiya (token_version), RBAC va ierarxiya
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const h = require('./helpers');
const users = require('../src/modules/users/users.service');
const { seedAdmin } = require('../scripts/seed-admin');
const { connectionConfig } = require('../src/config/db');

const SAME_MESSAGE = 'Username yoki parol noto\'g\'ri';
let admin; // { accessToken, refreshToken }

before(async () => {
  await h.setup();
  admin = await h.tokenFor(h.ADMIN);
});
after(h.teardown);

describe('himoyalangan endpointlar', () => {
  test('panel endpointlari tokensiz -> 401 (yagona xato formati)', async () => {
    const c = h.api();
    const urls = [
      ['get', '/api/auth/me'], ['post', '/api/auth/change-password'], ['get', '/api/admin/meta'],
      ['get', '/api/admin/orders'], ['get', '/api/admin/products'], ['post', '/api/admin/products'],
      ['put', '/api/admin/products/1'], ['delete', '/api/admin/categories/1'], ['patch', '/api/admin/orders/1/status'],
      ['get', '/api/users'], ['post', '/api/users'], ['put', '/api/users/1/password'], ['get', '/api/roles'],
      ['put', '/api/roles/1/accesses'], ['get', '/api/accesses'], ['get', '/api/login-attempts'],
    ];
    for (const [m, url] of urls) {
      const res = await c[m](url);
      assert.equal(res.status, 401, `${m} ${url}`);
      assert.equal(typeof res.body.error.code, 'string');
      assert.equal(typeof res.body.error.message, 'string');
    }
  });

  test('buzilgan yoki boshqa kalit bilan imzolangan token -> 401', async () => {
    const jwt = require('jsonwebtoken');
    const forged = jwt.sign({ sub: '1', rt: 'ADMIN', tv: 0 }, 'boshqa-kalit-boshqa-kalit-boshqa-kalit');
    assert.equal((await h.api().get('/api/users').set(h.bearer(forged))).status, 401);
    const none = await h.api().get('/api/users').set(h.bearer(`${admin.accessToken.split('.').slice(0, 2).join('.')}.`));
    assert.equal(none.status, 401);
  });

  test('eski regenerate-code va reset-password (vaqtinchalik parol) endpointlari yo\'q', async () => {
    assert.equal((await h.api().post('/api/users/1/regenerate-code').set(h.bearer(admin.accessToken))).status, 404);
    assert.equal((await h.api().post('/api/users/1/reset-password').set(h.bearer(admin.accessToken))).status, 404);
  });
});

describe('login', () => {
  test('username + to\'g\'ri parol -> tokenlar; username katta-kichik harfga sezgir emas', async () => {
    const res = await h.login({ username: '  ADMIN ', password: h.ADMIN.password });
    assert.equal(res.status, 200);
    assert.ok(res.body.accessToken && res.body.refreshToken);
    assert.equal(res.body.mustChangePassword, undefined);
    assert.equal(res.body.user.username, 'admin');
    assert.equal(res.body.user.role.type, 'ADMIN');
    assert.equal(res.body.user.password_hash, undefined);
  });

  test('parol katta-kichik harfga sezgir', async () => {
    const res = await h.login({ username: 'admin', password: h.ADMIN.password.toUpperCase() });
    assert.equal(res.status, 401);
  });

  test('noto\'g\'ri parol va mavjud bo\'lmagan username -> bir xil umumiy xabar', async () => {
    const wrong = await h.login({ username: 'admin', password: 'Notogri123' });
    const noUser = await h.login({ username: 'hech.kim', password: 'Notogri123' });
    assert.equal(wrong.status, 401);
    assert.equal(noUser.status, 401);
    assert.equal(wrong.body.error.message, SAME_MESSAGE);
    assert.equal(noUser.body.error.message, SAME_MESSAGE);
    assert.equal(wrong.body.error.code, noUser.body.error.code);
  });

  test('3 xatodan keyin captcha\'siz -> CAPTCHA_REQUIRED; ishlatilgan captcha qayta qabul qilinmaydi', async () => {
    const staff = await h.createStaff(admin.accessToken, { username: 'captcha.user', roleName: 'Menejer' });
    const c = h.api();
    for (let i = 0; i < 3; i += 1) {
      assert.equal((await h.login({ username: staff.username, password: 'Notogri123' }, {}, c)).status, 401);
    }
    const blocked = await h.login(staff, {}, c);
    assert.equal(blocked.status, 400);
    assert.equal(blocked.body.error.code, 'CAPTCHA_REQUIRED');

    // Boshqa IP'dan ham — username bo'yicha hisoblanadi
    assert.equal((await h.login(staff)).body.error.code, 'CAPTCHA_REQUIRED');

    const captcha = await h.knownCaptcha();
    const ok = await h.login(staff, captcha, c);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));

    const reused = await h.login(staff, captcha, c);
    assert.equal(reused.status, 400);
    assert.equal(reused.body.error.code, 'CAPTCHA_INVALID');

    const wrongAnswer = await h.login(staff, { ...(await h.knownCaptcha('abcde')), captchaAnswer: 'xxxxx' }, c);
    assert.equal(wrongAnswer.body.error.code, 'CAPTCHA_INVALID');
  });

  test('captcha rasmi: GET /api/auth/captcha -> { captchaId, svg }', async () => {
    const res = await h.api().get('/api/auth/captcha');
    assert.equal(res.status, 200);
    assert.match(res.body.captchaId, /^[0-9a-f-]{36}$/);
    assert.match(res.body.svg, /^<svg/);
    assert.equal(res.headers['cache-control'], 'no-store');
  });

  test('5 xatodan keyin akkaunt bloklanadi, to\'g\'ri parol bilan ham kirib bo\'lmaydi', async () => {
    const staff = await h.createStaff(admin.accessToken, { username: 'lock.user', roleName: 'Menejer' });
    const c = h.api();
    let last;
    for (let i = 0; i < 5; i += 1) {
      last = await h.login({ username: staff.username, password: 'Notogri123' }, i >= 3 ? await h.knownCaptcha() : {}, c);
    }
    assert.equal(last.status, 423);
    assert.equal(last.body.error.code, 'ACCOUNT_LOCKED');

    const correct = await h.login(staff, await h.knownCaptcha(), c);
    assert.equal(correct.status, 423);
    assert.ok(correct.body.error.retryAfterSeconds > 0 && correct.body.error.retryAfterSeconds <= 15 * 60);

    // Admin faollashtirsa qulf ochiladi
    const unlock = await h.api().patch(`/api/users/${staff.id}/status`).set(h.bearer(admin.accessToken)).send({ isActive: true });
    assert.equal(unlock.status, 200);
    assert.equal(unlock.body.lockedUntil, null);
  });

  test('har bir urinish login_attempts ga yoziladi; jurnal faqat ADMIN uchun', async () => {
    const res = await h.api().get('/api/login-attempts?username=lock.user&success=false').set(h.bearer(admin.accessToken));
    assert.equal(res.status, 200);
    assert.ok(res.body.total >= 5);
    assert.ok(res.body.data.some((r) => r.reason === 'LOCKED'));
    assert.ok(res.body.data.every((r) => r.username === 'lock.user'));
  });
});

describe('doimiy parol va parol siyosati', () => {
  test('yaratilgan parol darhol to\'liq ishlaydi; har kirishda parol, hash va token_version o\'zgarmaydi', async () => {
    const staff = await h.createStaff(admin.accessToken, { username: 'yangi.xodim', roleName: 'Direktor', password: 'Doimiy7parol' });
    const state = async () => (await h.db.query(
      'SELECT password_hash, token_version FROM users WHERE id = $1', [staff.id])).rows[0];
    const initial = await state();

    for (let i = 0; i < 3; i += 1) {
      const s = await h.tokenFor(staff);
      assert.equal(s.mustChangePassword, undefined);
      assert.equal(s.temporaryPassword, undefined);
      assert.equal(s.user.mustChangePassword, undefined);
      const t = h.bearer(s.accessToken);
      for (const url of ['/api/admin/products', '/api/admin/orders', '/api/users', '/api/roles']) {
        assert.equal((await h.api().get(url).set(t)).status, 200, url);
      }
      // Refresh ham hech narsani generatsiya qilmaydi
      const r = await h.api().post('/api/auth/refresh').send({ refreshToken: s.refreshToken });
      assert.equal(r.status, 200);
      assert.deepEqual(Object.keys(r.body).sort(), ['accessToken', 'refreshToken']);
    }
    assert.deepEqual(await state(), initial);
  });

  test('zaif parol -> 400 (o\'zgartirishda ham, yaratishda ham)', async () => {
    const staff = await h.createStaff(admin.accessToken, { username: 'zaif.parol', roleName: 'Menejer' });
    const s = await h.tokenFor(staff);
    const c = h.api();
    const weak = ['qisqa1', 'faqatharflar', '1234567890', 'zaif.parol', 'Zaif.Parol', `a1${'x'.repeat(71)}`, `ыы1${'ы'.repeat(35)}`];
    for (const newPassword of weak) {
      const res = await c.post('/api/auth/change-password').set(h.bearer(s.accessToken))
        .send({ currentPassword: staff.password, newPassword });
      assert.equal(res.status, 400, newPassword);
      assert.equal(res.body.error.code, 'WEAK_PASSWORD', newPassword);
      assert.ok(res.body.error.message.length > 5);
    }
    // Eski bilan bir xil
    const same = await c.post('/api/auth/change-password').set(h.bearer(s.accessToken))
      .send({ currentPassword: staff.password, newPassword: staff.password });
    assert.equal(same.status, 400);
    // Joriy parol noto'g'ri
    const wrongCurrent = await c.post('/api/auth/change-password').set(h.bearer(s.accessToken))
      .send({ currentPassword: 'Notogri123', newPassword: 'Mustahkam2026' });
    assert.equal(wrongCurrent.status, 400);
    assert.equal(wrongCurrent.body.error.code, 'INVALID_CURRENT_PASSWORD');

    const create = await c.post('/api/users').set(h.bearer(admin.accessToken))
      .send({ fullName: 'Zaif', username: 'zaif2', password: '12345678', roleId: await h.roleIdByName('Menejer') });
    assert.equal(create.status, 400);
    assert.ok(create.body.error.details.password);
  });

  test('parol berilmasa xodim yaratilmaydi — server parol generatsiya qilmaydi', async () => {
    const res = await h.api().post('/api/users').set(h.bearer(admin.accessToken))
      .send({ fullName: 'Parolsiz', username: 'gen.user', roleId: await h.roleIdByName('Menejer') });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'WEAK_PASSWORD');
    assert.ok(res.body.error.details.password);
    assert.equal(res.body.temporaryPassword, undefined);
    assert.equal((await h.db.query("SELECT 1 FROM users WHERE username = 'gen.user'")).rowCount, 0);

    const ok = await h.api().post('/api/users').set(h.bearer(admin.accessToken))
      .send({ fullName: 'Parolli', username: 'gen.user', password: 'Berilgan2026', roleId: await h.roleIdByName('Menejer') });
    assert.equal(ok.status, 201);
    assert.deepEqual(Object.keys(ok.body), ['user']);
    assert.equal(ok.body.user.mustChangePassword, undefined);
    const list = await h.api().get('/api/users?search=gen.user').set(h.bearer(admin.accessToken));
    assert.equal(list.body.data[0].password_hash, undefined);
    assert.equal((await h.login({ username: 'GEN.USER', password: 'Berilgan2026' })).status, 200);
  });

  test('xodim o\'z parolini ixtiyoriy almashtiradi: eski access/refresh darhol 401, yangi parol doimiy', async () => {
    const staff = await h.createStaff(admin.accessToken, { username: 'tv.user', roleName: 'Direktor' });
    const ready = await h.tokenFor(staff);           // 1-qurilma
    const other = await h.tokenFor(staff);           // 2-qurilma
    assert.equal((await h.api().get('/api/users').set(h.bearer(other.accessToken))).status, 200);

    const changed = await h.api().post('/api/auth/change-password').set(h.bearer(ready.accessToken))
      .send({ currentPassword: staff.password, newPassword: 'Boshqa2026parol' });
    assert.equal(changed.status, 200);
    assert.equal(changed.body.mustChangePassword, undefined);

    for (const s of [ready, other]) {
      const res = await h.api().get('/api/users').set(h.bearer(s.accessToken));
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, 'TOKEN_REVOKED');
      assert.equal((await h.api().post('/api/auth/refresh').send({ refreshToken: s.refreshToken })).status, 401);
    }
    assert.equal((await h.api().get('/api/users').set(h.bearer(changed.body.accessToken))).status, 200);
    assert.equal((await h.login({ username: staff.username, password: staff.password })).status, 401);
    for (let i = 0; i < 2; i += 1) {
      assert.equal((await h.login({ username: staff.username, password: 'Boshqa2026parol' })).status, 200);
    }
  });
});

describe('RBAC', () => {
  let director;
  let manager;
  let managerTokens;

  before(async () => {
    const d = await h.createStaff(admin.accessToken, { username: 'direktor', roleName: 'Direktor' });
    director = { ...d, tokens: await h.tokenFor(d) };
    manager = await h.createStaff(director.tokens.accessToken, { username: 'menejer', roleName: 'Menejer' });
    managerTokens = await h.tokenFor(manager);
  });

  test('MANAGER access\'siz -> 403; director access bergach QAYTA LOGIN\'SIZ -> 200', async () => {
    const c = h.api();
    const denied = await c.get('/api/admin/products').set(h.bearer(managerTokens.accessToken));
    assert.equal(denied.status, 403);
    assert.equal(denied.body.error.code, 'FORBIDDEN');
    assert.deepEqual(denied.body.error.requiredAccess, ['PRODUCT_VIEW']);

    const groups = (await c.get('/api/accesses').set(h.bearer(director.tokens.accessToken))).body;
    const productView = groups.pages.find((p) => p.code === 'PRODUCT').accesses.find((a) => a.action === 'VIEW');
    const roleId = await h.roleIdByName('Menejer');
    const grant = await c.put(`/api/roles/${roleId}/accesses`).set(h.bearer(director.tokens.accessToken))
      .send({ accessIds: [productView.id] });
    assert.equal(grant.status, 200, JSON.stringify(grant.body));

    assert.equal((await c.get('/api/admin/products').set(h.bearer(managerTokens.accessToken))).status, 200);
    const me = await c.get('/api/auth/me').set(h.bearer(managerTokens.accessToken));
    assert.deepEqual(me.body.accesses, ['PRODUCT_VIEW']);
    assert.equal(me.body.fullAccess, false);

    assert.equal((await c.post('/api/admin/products').set(h.bearer(managerTokens.accessToken)).send({})).status, 403);
    assert.equal((await c.delete('/api/admin/products/1').set(h.bearer(managerTokens.accessToken))).status, 403);
    assert.equal((await c.get('/api/admin/orders').set(h.bearer(managerTokens.accessToken))).status, 403);

    await c.put(`/api/roles/${roleId}/accesses`).set(h.bearer(director.tokens.accessToken)).send({ accessIds: [] });
    assert.equal((await c.get('/api/admin/products').set(h.bearer(managerTokens.accessToken))).status, 403);
  });

  test('status o\'zgartirish (arxivlash) uchun *_ARCHIVE kerak', async () => {
    const c = h.api();
    const groups = (await c.get('/api/accesses').set(h.bearer(admin.accessToken))).body;
    const cat = groups.pages.find((p) => p.code === 'CATEGORY').accesses;
    const id = (a) => cat.find((x) => x.action === a).id;
    const roleId = await h.roleIdByName('Menejer');
    await c.put(`/api/roles/${roleId}/accesses`).set(h.bearer(admin.accessToken)).send({ accessIds: [id('VIEW'), id('UPDATE')] });

    const t = h.bearer(managerTokens.accessToken);
    assert.equal((await c.put('/api/admin/categories/1').set(t).send({ description: 'yangi tavsif' })).status, 200);
    assert.equal((await c.put('/api/admin/categories/1').set(t).send({ status: 'active', description: 'x' })).status, 200);
    const archive = await c.put('/api/admin/categories/1').set(t).send({ status: 'inactive' });
    assert.equal(archive.status, 403);
    assert.deepEqual(archive.body.error.requiredAccess, ['CATEGORY_ARCHIVE']);
    await c.put(`/api/roles/${roleId}/accesses`).set(h.bearer(admin.accessToken)).send({ accessIds: [] });
  });

  test('ADMIN va DIRECTOR access tekshiruvisiz barcha endpointlarga kiradi', async () => {
    const c = h.api();
    for (const tokens of [admin, director.tokens]) {
      const t = h.bearer(tokens.accessToken);
      for (const url of ['/api/admin/meta', '/api/admin/orders', '/api/admin/products', '/api/admin/categories',
        '/api/admin/categories/options', '/api/users', '/api/roles', '/api/accesses']) {
        assert.equal((await c.get(url).set(t)).status, 200, url);
      }
    }
    assert.equal((await c.get('/api/login-attempts').set(h.bearer(director.tokens.accessToken))).status, 403);
  });

  test('MANAGER boshqaruv API\'siga kira olmaydi', async () => {
    const c = h.api();
    const t = h.bearer(managerTokens.accessToken);
    for (const [m, url] of [['get', '/api/users'], ['post', '/api/users'], ['get', '/api/roles'],
      ['get', '/api/accesses'], ['get', '/api/login-attempts'], ['put', `/api/users/${director.id}/password`]]) {
      assert.equal((await c[m](url).set(t)).status, 403, url);
    }
  });

  test('DIRECTOR ADMIN/DIRECTOR yarata olmaydi, o\'zgartira olmaydi, parolini o\'zgartira olmaydi -> 403', async () => {
    const c = h.api();
    const t = h.bearer(director.tokens.accessToken);
    for (const roleName of ['admin', 'Direktor']) {
      const res = await c.post('/api/users').set(t)
        .send({ fullName: 'Yangi', username: `yangi.${roleName.toLowerCase()}`, password: 'Doimiy2026', roleId: await h.roleIdByName(roleName) });
      assert.equal(res.status, 403, roleName);
    }
    const adminId = (await c.get('/api/auth/me').set(h.bearer(admin.accessToken))).body.id;
    const otherDirector = await h.createStaff(admin.accessToken, { username: 'direktor2', roleName: 'Direktor' });
    assert.equal((await c.patch(`/api/users/${adminId}`).set(t).send({ fullName: 'Buzildi' })).status, 403);
    assert.equal((await c.patch(`/api/users/${adminId}/status`).set(t).send({ isActive: false })).status, 403);
    for (const id of [adminId, otherDirector.id]) {
      const set = await c.put(`/api/users/${id}/password`).set(t).send({ password: 'Buzilgan2026' });
      assert.equal(set.status, 403);
    }
    // Menejerni yuqori role'ga ko'tara olmaydi
    assert.equal((await c.patch(`/api/users/${manager.id}`).set(t).send({ roleId: await h.roleIdByName('Direktor') })).status, 403);
    assert.equal((await c.post('/api/roles').set(t).send({ name: 'Bosh', type: 'ADMIN' })).status, 403);
    assert.equal((await c.put(`/api/roles/${await h.roleIdByName('admin')}`).set(t).send({ name: 'Boshqa nom' })).status, 403);
    assert.equal((await c.put(`/api/roles/${await h.roleIdByName('Menejer')}`).set(t).send({ type: 'DIRECTOR' })).status, 403);
    assert.equal((await c.post('/api/roles').set(t).send({ name: 'Omborchi', type: 'MANAGER' })).status, 201);
  });

  test('o\'zini bloklab / o\'z role\'ini o\'zgartirib / o\'z parolini boshqaruvdan o\'zgartirib bo\'lmaydi; oxirgi faol ADMIN himoyalangan', async () => {
    const c = h.api();
    const me = (await c.get('/api/auth/me').set(h.bearer(admin.accessToken))).body;
    assert.equal((await c.patch(`/api/users/${me.id}/status`).set(h.bearer(admin.accessToken)).send({ isActive: false })).status, 403);
    assert.equal((await c.patch(`/api/users/${me.id}`).set(h.bearer(admin.accessToken)).send({ roleId: await h.roleIdByName('Menejer') })).status, 403);
    assert.equal((await c.put(`/api/roles/${me.role.id}`).set(h.bearer(admin.accessToken)).send({ type: 'MANAGER' })).status, 403);
    const selfSet = await c.put(`/api/users/${me.id}/password`).set(h.bearer(admin.accessToken)).send({ password: 'Ozim2026parol' });
    assert.equal(selfSet.status, 403);
    assert.equal(selfSet.body.error.code, 'SELF_PASSWORD_SET');

    const phantomAdmin = { id: 999999, roleType: 'ADMIN', roleId: -1 };
    await assert.rejects(users.setStatus(phantomAdmin, me.id, { isActive: false }), (e) => e.code === 'LAST_ADMIN');
    await assert.rejects(
      users.update(phantomAdmin, me.id, { roleId: await h.roleIdByName('Menejer') }),
      (e) => e.code === 'LAST_ADMIN'
    );
  });

  test('validatsiya -> 400', async () => {
    const c = h.api();
    const t = h.bearer(admin.accessToken);
    const res = await c.post('/api/users').set(t).send({ fullName: 'A', username: 'yomon-username!', roleId: 'x' });
    assert.equal(res.status, 400);
    assert.ok(res.body.error.details.fullName && res.body.error.details.username && res.body.error.details.roleId);
    assert.equal((await c.post('/api/users').set(t).send({ fullName: 'Uzun', username: 'a'.repeat(33), roleId: 1 })).status, 400);
    assert.equal((await c.put('/api/roles/1/accesses').set(t).send({ accessIds: ['1'] })).status, 400);
    assert.equal((await c.patch(`/api/users/${manager.id}/status`).set(t).send({ isActive: 'no' })).status, 400);
    const dup = await c.post('/api/users').set(t)
      .send({ fullName: 'Takror', username: 'MENEJER', password: 'Doimiy2026', roleId: await h.roleIdByName('Menejer') });
    assert.equal(dup.status, 409);
  });
});

describe('sessiya', () => {
  test('admin yangi doimiy parol o\'rnatadi: token_version++, qulf ochiladi, eski parol/access/refresh ishlamaydi', async () => {
    const staff = await h.createStaff(admin.accessToken, { username: 'reset.user', roleName: 'Menejer' });
    const old = await h.tokenFor(staff);
    const tv = async () => (await h.db.query('SELECT token_version FROM users WHERE id = $1', [staff.id])).rows[0].token_version;
    const before = await tv();
    await h.db.query("UPDATE users SET locked_until = NOW() + INTERVAL '10 minutes' WHERE id = $1", [staff.id]);

    const url = `/api/users/${staff.id}/password`;
    const missing = await h.api().put(url).set(h.bearer(admin.accessToken)).send({});
    assert.equal(missing.status, 400);
    assert.equal(missing.body.error.code, 'WEAK_PASSWORD');
    assert.equal(await tv(), before);

    const res = await h.api().put(url).set(h.bearer(admin.accessToken)).send({ password: 'Yangi2026doimiy' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(Object.keys(res.body), ['user']);
    assert.ok(!JSON.stringify(res.body).includes('Yangi2026doimiy'));
    assert.equal(res.body.user.lockedUntil, null);
    assert.equal(await tv(), before + 1);

    const revoked = await h.api().get('/api/auth/me').set(h.bearer(old.accessToken));
    assert.equal(revoked.status, 401);
    assert.equal(revoked.body.error.code, 'TOKEN_REVOKED');
    assert.equal((await h.api().post('/api/auth/refresh').send({ refreshToken: old.refreshToken })).status, 401);
    assert.equal((await h.login(staff)).status, 401);
    for (let i = 0; i < 2; i += 1) {
      const fresh = await h.login({ username: staff.username, password: 'Yangi2026doimiy' });
      assert.equal(fresh.status, 200);
      assert.equal(fresh.body.mustChangePassword, undefined);
    }
    assert.equal(await tv(), before + 1);
  });

  test('refresh rotatsiyasi; eski refresh qayta ishlatilsa barcha sessiyalar bekor bo\'ladi', async () => {
    const staff = await h.createStaff(admin.accessToken, { username: 'rotate.user', roleName: 'Menejer' });
    const first = await h.tokenFor(staff);
    const other = await h.tokenFor(staff);

    const r1 = await h.api().post('/api/auth/refresh').send({ refreshToken: first.refreshToken });
    assert.equal(r1.status, 200);
    assert.notEqual(r1.body.refreshToken, first.refreshToken);
    assert.equal((await h.api().get('/api/auth/me').set(h.bearer(r1.body.accessToken))).status, 200);

    const reuse = await h.api().post('/api/auth/refresh').send({ refreshToken: first.refreshToken });
    assert.equal(reuse.status, 401);
    assert.equal(reuse.body.error.code, 'REFRESH_REUSED');
    assert.equal((await h.api().post('/api/auth/refresh').send({ refreshToken: r1.body.refreshToken })).status, 401);
    assert.equal((await h.api().post('/api/auth/refresh').send({ refreshToken: other.refreshToken })).status, 401);
  });

  test('logout refresh tokenni bekor qiladi', async () => {
    const s = await h.tokenFor(h.ADMIN);
    assert.equal((await h.api().post('/api/auth/logout').send({ refreshToken: s.refreshToken })).status, 204);
    assert.equal((await h.api().post('/api/auth/refresh').send({ refreshToken: s.refreshToken })).status, 401);
  });

  test('bloklangan userning amaldagi access tokeni ham darhol 401', async () => {
    const staff = await h.createStaff(admin.accessToken, { username: 'block.user', roleName: 'Menejer' });
    const s = await h.tokenFor(staff);
    assert.equal((await h.api().get('/api/auth/me').set(h.bearer(s.accessToken))).status, 200);

    const block = await h.api().patch(`/api/users/${staff.id}/status`).set(h.bearer(admin.accessToken)).send({ isActive: false });
    assert.equal(block.status, 200);
    assert.equal((await h.api().get('/api/auth/me').set(h.bearer(s.accessToken))).status, 401);
    assert.equal((await h.api().post('/api/auth/refresh').send({ refreshToken: s.refreshToken })).status, 401);
    const relogin = await h.login(staff);
    assert.equal(relogin.status, 401);
    assert.equal(relogin.body.error.message, SAME_MESSAGE);
  });

  test('eski email/parolli akkauntlar kira olmaydi', async () => {
    assert.equal((await h.login({ username: 'admin@qurilish.uz', password: 'admin123' })).status, 401);
  });
});

describe('seed-admin', () => {
  // Regressiya: bo'sh ADMIN_INITIAL_PASSWORD bilan tasodifiy parol yaratilib, loglarda yo'qolib ketardi —
  // admin "Username yoki parol noto'g'ri" deb kira olmasdi.
  test('ADMIN_INITIAL_PASSWORD bo\'sh — tasodifiy parol yaratilmaydi: yaratish/--reset xato beradi, hash o\'zgarmaydi', async () => {
    const client = new Client(connectionConfig());
    await client.connect();
    const prevPassword = process.env.ADMIN_INITIAL_PASSWORD;
    const prevUsername = process.env.ADMIN_USERNAME;
    try {
      const hashOf = async (u) => (await h.db.query('SELECT password_hash FROM users WHERE username = $1', [u])).rows[0];
      delete process.env.ADMIN_INITIAL_PASSWORD;

      // Yangi admin: xato, hech kim yaratilmaydi; onlyWithEnv (db:init, Render) — null, xatosiz
      process.env.ADMIN_USERNAME = 'yangi.admin';
      await assert.rejects(seedAdmin(client, { log: () => {} }), /ADMIN_INITIAL_PASSWORD/);
      assert.equal(await seedAdmin(client, { onlyWithEnv: true, log: () => {} }), null);
      assert.equal(await hashOf('yangi.admin'), undefined);

      // Mavjud admin --reset: xato, parol o'zgarmaydi
      process.env.ADMIN_USERNAME = 'admin';
      const before = (await hashOf('admin')).password_hash;
      await assert.rejects(seedAdmin(client, { reset: true, log: () => {} }), /ADMIN_INITIAL_PASSWORD/);
      assert.equal((await hashOf('admin')).password_hash, before);

      // Env'dagi parol bilan yaratilgan admin aynan shu parol bilan kiradi
      process.env.ADMIN_USERNAME = 'yangi.admin';
      process.env.ADMIN_INITIAL_PASSWORD = 'EnvParol2026';
      const created = await seedAdmin(client, { log: () => {} });
      assert.equal(created.password, 'EnvParol2026');
      assert.equal((await h.login({ username: 'Yangi.Admin', password: 'EnvParol2026' })).status, 200);
    } finally {
      process.env.ADMIN_INITIAL_PASSWORD = prevPassword;
      process.env.ADMIN_USERNAME = prevUsername;
      await client.end();
    }
  });

  test('flagsiz — mavjud adminni o\'zgartirmaydi; --reset — parolni almashtiradi va sessiyalarni yopadi', async () => {
    const client = new Client(connectionConfig());
    await client.connect();
    try {
      const before = await h.tokenFor(h.ADMIN);
      assert.equal(await seedAdmin(client, { log: () => {} }), null);
      assert.equal((await h.login(h.ADMIN)).status, 200);

      const prev = process.env.ADMIN_INITIAL_PASSWORD;
      process.env.ADMIN_INITIAL_PASSWORD = 'Tiklangan2026';
      try {
        const res = await seedAdmin(client, { reset: true, log: () => {} });
        assert.equal(res.reset, true);
      } finally {
        process.env.ADMIN_INITIAL_PASSWORD = prev;
      }

      assert.equal((await h.api().get('/api/auth/me').set(h.bearer(before.accessToken))).status, 401);
      assert.equal((await h.api().post('/api/auth/refresh').send({ refreshToken: before.refreshToken })).status, 401);
      assert.equal((await h.login(h.ADMIN)).status, 401);
      // Oldingi testlardagi xatolar tufayli 'admin' uchun captcha talab qilinadi — bu ham to'g'ri xatti-harakat
      const fresh = await h.login({ username: 'admin', password: 'Tiklangan2026' }, await h.knownCaptcha());
      assert.equal(fresh.status, 200);

      // --only-with-env: parol berilmasa hech narsa qilmaydi
      delete process.env.ADMIN_INITIAL_PASSWORD;
      try {
        assert.equal(await seedAdmin(client, { reset: true, onlyWithEnv: true, log: () => {} }), null);
      } finally {
        process.env.ADMIN_INITIAL_PASSWORD = prev;
      }
      assert.equal((await h.login({ username: 'admin', password: 'Tiklangan2026' }, await h.knownCaptcha())).status, 200);
    } finally {
      await client.end();
    }
  });
});

describe('seed-admin --reset', () => {
  test('qulflangan/bloklangan admin: --reset qulfni ochadi, env paroli doimiy ishlaydi, sessiyalar yopiladi', async () => {
    const client = new Client(connectionConfig());
    await client.connect();
    const prev = process.env.ADMIN_INITIAL_PASSWORD;
    try {
      const row = async () => (await h.db.query(
        "SELECT is_active, failed_attempts, locked_until, token_version FROM users WHERE username = 'admin'")).rows[0];
      await h.db.query(
        "UPDATE users SET failed_attempts = 4, locked_until = NOW() + INTERVAL '15 minutes', is_active = FALSE WHERE username = 'admin'"
      );
      const before = await row();
      process.env.ADMIN_INITIAL_PASSWORD = 'Qulfdan2026';
      assert.equal((await h.login({ username: 'admin', password: 'Qulfdan2026' }, await h.knownCaptcha())).status, 423);

      const res = await seedAdmin(client, { reset: true, log: () => {} });
      assert.equal(res.reset, true);
      const after = await row();
      assert.equal(after.is_active, true);
      assert.equal(after.failed_attempts, 0);
      assert.equal(after.locked_until, null);
      assert.equal(after.token_version, before.token_version + 1);
      assert.equal((await h.db.query(
        "SELECT COUNT(*)::int AS n FROM refresh_tokens rt JOIN users u ON u.id = rt.user_id WHERE u.username = 'admin' AND rt.revoked_at IS NULL"
      )).rows[0].n, 0);

      // Doimiy: bir necha marta kiriladi, hech narsa o'zgarmaydi va to'liq huquq bilan ishlaydi
      for (let i = 0; i < 3; i += 1) {
        const s = await h.login({ username: 'admin', password: 'Qulfdan2026' }, await h.knownCaptcha());
        assert.equal(s.status, 200, JSON.stringify(s.body));
        assert.equal((await h.api().get('/api/users').set(h.bearer(s.body.accessToken))).status, 200);
      }
      assert.equal((await row()).token_version, after.token_version);
    } finally {
      process.env.ADMIN_INITIAL_PASSWORD = prev;
      await client.end();
    }
  });
});

describe('migratsiya 004', () => {
  test('must_change_password ustuni yo\'q; 004 qayta bajarilsa xato bermaydi, parollar o\'zgarmaydi', async () => {
    const fs = require('fs');
    const path = require('path');
    const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'migrations', '004_permanent_password.sql'), 'utf8');
    const column = async () => (await h.db.query(
      `SELECT 1 FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'must_change_password'`
    )).rowCount;
    const hashes = async () => (await h.db.query('SELECT id, password_hash FROM users ORDER BY id')).rows;

    assert.equal(await column(), 0);
    const before = await hashes();
    await h.db.query(sql);
    await h.db.query(sql);
    assert.equal(await column(), 0);
    assert.deepEqual(await hashes(), before);
  });
});
