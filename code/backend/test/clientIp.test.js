// Cloudflare ortida haqiqiy mijoz IP'si: limitlar har mijozga alohida, soxta sarlavha esa internetdan ishlamaydi
const test = require('node:test');
const assert = require('node:assert');
const { clientIp, isPrivateAddress } = require('../src/core/clientIp');

function run(remoteAddress, headers, fallbackIp = '172.18.0.1') {
  const req = { headers, socket: { remoteAddress }, ip: fallbackIp };
  clientIp(req, {}, () => {});
  return req.ip;
}

test('lokal/ichki manzillar to\'g\'ri aniqlanadi', () => {
  for (const a of ['127.0.0.1', '::1', '::ffff:127.0.0.1', '10.1.2.3', '172.18.0.5', '192.168.1.1', 'fd00::1']) {
    assert.equal(isPrivateAddress(a), true, a);
  }
  for (const a of ['8.8.8.8', '172.32.0.1', '::ffff:1.2.3.4', '2a00:1450::1', '', undefined]) {
    assert.equal(isPrivateAddress(a), false, String(a));
  }
});

test('nginx/cloudflared orqali kelgan so\'rovda CF-Connecting-IP olinadi', () => {
  assert.equal(run('172.18.0.3', { 'cf-connecting-ip': '213.230.1.5' }), '213.230.1.5');
  assert.equal(run('::ffff:127.0.0.1', { 'cf-connecting-ip': '2a02:4780::7' }), '2a02:4780::7');
});

test('internetdan to\'g\'ridan-to\'g\'ri kelgan so\'rov IP\'ni soxtalashtira olmaydi', () => {
  assert.equal(run('5.6.7.8', { 'cf-connecting-ip': '1.1.1.1' }, '5.6.7.8'), '5.6.7.8');
});

test('sarlavha yo\'q yoki noto\'g\'ri bo\'lsa — avvalgi IP qoladi', () => {
  assert.equal(run('127.0.0.1', {}), '172.18.0.1');
  assert.equal(run('127.0.0.1', { 'cf-connecting-ip': 'salom' }), '172.18.0.1');
  assert.equal(run('127.0.0.1', { 'cf-connecting-ip': ['1.2.3.4', '5.6.7.8'] }), '172.18.0.1');
});

test('ochiq buyurtma limiti har mijozga alohida (hamma bitta IP bo\'lib qolmaydi)', async () => {
  const supertest = require('supertest');
  const express = require('express');
  const limits = require('../src/core/rateLimits');
  const app = express();
  app.set('trust proxy', 1);
  app.use(clientIp);
  app.post('/x', limits.publicOrder, (req, res) => res.json({ ip: req.ip }));
  // Bitta mijoz 10 tadan keyin to'xtaydi...
  for (let i = 0; i < 10; i += 1) {
    await supertest(app).post('/x').set('CF-Connecting-IP', '91.1.1.1').expect(200);
  }
  await supertest(app).post('/x').set('CF-Connecting-IP', '91.1.1.1').expect(429);
  // ...boshqa mijoz esa bemalol buyurtma bera oladi
  const r = await supertest(app).post('/x').set('CF-Connecting-IP', '91.2.2.2').expect(200);
  assert.equal(r.body.ip, '91.2.2.2');
});
