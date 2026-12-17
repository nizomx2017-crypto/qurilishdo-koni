// AI yordamchi va ovozli javob. Telegram ham, Gemini ham mock.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const t = require('./telegramMock');
const geminiApi = require('../src/core/gemini');

const ADMIN = Number(t.ADMIN_CHAT);
const BOT = { id: Number(t.TOKEN.split(':')[0]), is_bot: true };
const KEY = 'AIzaTEST_key_0123456789012345';
let ai; // Gemini qaytaradigan matn yoki funksiya
let seq = 900;

before(async () => { await h.setup(); t.install(); });
after(h.teardown);
beforeEach(async () => {
  await h.bus.drain();
  t.reset(); t.enableBot();
  process.env.GEMINI_API_KEY = KEY;
  delete process.env.GEMINI_TIMEOUT_MS;
  geminiApi.resetCooldown();
  ai = JSON.stringify({ can_answer: false, answer: '' });
  t.state.impl = async (url, opts) => {
    const u = String(url);
    if (u.includes('generativelanguage')) {
      const text = typeof ai === 'function' ? await ai(JSON.parse(opts.body)) : ai;
      if (text === null) return new Response(JSON.stringify({ error: { message: 'quota' } }), { status: 429 });
      return new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] }), { status: 200 });
    }
    if (u.endsWith('/getFile')) return new Response(JSON.stringify({ ok: true, result: { file_path: 'voice/file_1.oga' } }), { status: 200 });
    if (u.includes('/file/bot')) return new Response(Buffer.from('OggS-audio'), { status: 200 });
    return t.okResponse();
  };
});

const ask = async (body) => (await h.api().post('/api/chat/messages').send(body)).body;
const poll = async (token) => (await h.api().post('/api/chat/poll').send({ token })).body.messages;
const sent = (chatId = ADMIN) => t.calls('sendMessage').map((c) => c.body).filter((b) => String(b.chat_id) === String(chatId));
const plain = (s) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const gemini = () => t.state.calls.filter((c) => c.url.includes('generativelanguage'));
const replyTo = (to, extra) => t.webhook({
  update_id: 1, message: { message_id: (seq += 1), chat: { id: ADMIN }, from: { id: 42, first_name: 'Sardor' }, reply_to_message: { message_id: 1, from: BOT, text: to }, ...extra },
});

test('AI javob beradi, adminga xabar boradi, admin Reply bilan to\'g\'rilaydi; ism va telefon Gemini\'ga ketmaydi', async () => {
  ai = '```json\n{"can_answer": true, "answer": "Ha, bor. 1 metri 8 000 so\'m"}\n```';
  const { token } = await ask({ text: 'Truba bormi? Telefonim +998 90 111 22 33', name: 'Maxfiyjon', phone: '+998901112233' });
  await t.waitFor(() => sent().some((b) => b.text.startsWith('🤖')));
  const req = JSON.stringify(gemini()[0].body);
  assert.ok(!req.includes('Maxfiyjon') && !req.includes('111 22 33') && req.includes('[telefon]') && !gemini()[0].url.includes(KEY));
  assert.ok(req.includes('Sement M400'), 'katalog beriladi');
  assert.deepEqual((await poll(token)).map((m) => m.sender), ['customer', 'ai']);
  const card = sent().find((b) => b.text.startsWith('🤖'));
  assert.match(card.text, /8 000/);

  await replyTo(plain(card.text), { text: "Yo'q, 9 000 so'm" });
  await t.waitFor(() => sent().some((b) => /yuborildi/.test(b.text)));
  const msgs = await poll(token);
  assert.deepEqual(msgs.map((m) => [m.sender, m.corrected]), [['customer', false], ['ai', true], ['admin', false]]);

  // Xodim qo'shilgan suhbatga AI aralashmaydi
  t.state.calls = [];
  await ask({ text: 'Rahmat, yana savol', token });
  await t.settle(300);
  assert.equal(gemini().length, 0);
});

test('AI bilmasa, buzuq javob yoki xato bersa, admin ulgursa — mijozga AI xabari chiqmaydi', async () => {
  for (const bad of [JSON.stringify({ can_answer: false, answer: 'taxmin' }), 'JSON emas', null]) {
    t.state.calls = [];
    ai = bad;
    const { token } = await ask({ text: 'Chegirma bormi?' });
    await t.waitFor(() => gemini().length > 0 && sent().length > 0);
    await t.settle(80);
    assert.equal((await poll(token)).length, 1);
    assert.match(sent()[0].text, /^❓/);
  }
  let release;
  ai = () => new Promise((r) => { release = () => r('{"can_answer":true,"answer":"kech"}'); });
  t.state.calls = [];
  const { token } = await ask({ text: 'Tez savol' });
  await t.waitFor(() => release && sent().length > 0);
  await replyTo(plain(sent()[0].text), { text: 'Admin javobi' });
  await t.waitFor(() => sent().some((b) => /yuborildi/.test(b.text)));
  release();
  await t.settle(100);
  assert.deepEqual((await poll(token)).map((m) => m.sender), ['customer', 'admin']);
});

test('/ai: o\'chirilsa AI chaqirilmaydi, savol adminga boradi', async () => {
  assert.match((await t.command(ADMIN, '/ai')).text, /yoqilgan/);
  await t.webhook(t.callback(ADMIN, 'ai:off'));
  await t.waitForCalls(1, 'editMessageText');
  t.state.calls = [];
  await ask({ text: 'Savol' });
  await t.waitFor(() => sent().length > 0);
  await t.settle(100);
  assert.equal(gemini().length, 0);
  await t.webhook(t.callback(t.OTHER_CHAT, 'ai:on'));
  await t.settle(100);
  assert.match((await t.command(ADMIN, '/ai')).text, /o'chirilgan/);
});

test('ovozli javob: matn ko\'rsatiladi, faqat tugma bosilgach BIR marta yuboriladi', async () => {
  const { token } = await ask({ text: 'Narxi?' }); // AI oldingi testda o'chirilgan
  await t.waitFor(() => sent().length > 0);
  const card = plain(sent()[0].text);
  ai = 'Ha, bor.\n\n40x20x1,5 — <14 000> so\'m';
  await replyTo(card, { voice: { file_id: 'f1', duration: 5, mime_type: 'audio/ogg' } });
  await t.waitFor(() => sent().some((b) => b.text.startsWith('🎙')));
  assert.equal((await poll(token)).length, 1, 'tasdiqsiz ketmaydi');
  const preview = sent().find((b) => b.text.startsWith('🎙'));
  const inline = gemini()[0].body.contents[0].parts[1].inline_data;
  assert.equal(Buffer.from(inline.data, 'base64').toString(), 'OggS-audio');
  const press = { update_id: 3, callback_query: { id: 'x', from: { id: 42, first_name: 'Sardor' }, data: preview.reply_markup.inline_keyboard[0][0].callback_data,
    message: { message_id: 7001, chat: { id: ADMIN }, text: plain(preview.text) } } };
  await t.webhook(press);
  await t.waitForCalls(1, 'editMessageText');
  await t.webhook(press);
  await t.settle(100);
  assert.deepEqual((await poll(token)).map((m) => m.text), ['Narxi?', ai]);
});

test('ovoz: uzun, bo\'sh yoki xato bo\'lsa admin ogohlantiriladi; kalit yo\'q bo\'lsa faqat matn', async () => {
  const { token } = await ask({ text: 'Savol' });
  await t.waitFor(() => sent().length > 0);
  const card = plain(sent()[0].text);
  const say = async (re, voice = { file_id: 'f', duration: 3 }) => {
    t.state.calls = [];
    await replyTo(card, { voice });
    await t.waitFor(() => sent().some((b) => re.test(b.text)));
  };
  await say(/daqiqadan oshmasin/, { file_id: 'f', duration: 999 });
  ai = "[bo'sh]"; await say(/eshitilmadi/);
  ai = null; await say(/aylantirib bo'lmadi/);
  delete process.env.GEMINI_API_KEY; await say(/faqat matn/);
  assert.equal((await poll(token)).length, 1);
});

test('Reply qilinmagan ovoz oxirgi savolga tayyorlanadi; ✍ belgisi FE0F\'siz kelsa ham taniladi; guruhda aralashmaydi', async () => {
  const { token } = await ask({ text: 'Shveller\n\nbormi?' });
  await t.waitFor(() => sent().length > 0);
  const id = /#(\d+)/.exec(sent()[0].text)[1];
  ai = 'Bor, keling';
  const loose = (chatId) => t.webhook({ update_id: 5, message: { message_id: (seq += 1), chat: { id: chatId }, from: { id: 42, first_name: 'S' }, voice: { file_id: 'f', duration: 2 } } });
  await loose(Number(t.ADMIN_CHAT_2));
  await loose(t.OTHER_CHAT);
  await t.settle(100);
  assert.equal(gemini().length, 0);
  await loose(ADMIN);
  await t.waitFor(() => sent().some((b) => b.text.startsWith('🎙')));
  const preview = sent().find((b) => b.text.startsWith('🎙'));
  assert.ok(preview.text.includes('Shveller bormi?') && preview.text.includes(`#${id}`));
  await t.webhook({ update_id: 6, callback_query: { id: 'y', from: { id: 42, first_name: 'S' }, data: 'cv', message: { message_id: 7100, chat: { id: ADMIN }, text: plain(preview.text) } } });
  await t.waitForCalls(1, 'editMessageText');
  await replyTo(`✍ Savol #${id} — javobingizni yozing`, { text: 'Yana' });
  await t.waitFor(() => sent().some((b) => /yuborildi/.test(b.text)));
  assert.deepEqual((await poll(token)).map((m) => m.text), ['Shveller\n\nbormi?', 'Bor, keling', 'Yana']);
});

test('model band yoki javob bermasa zaxira model ishlaydi, band model keyingi safar kutilmaydi; kalit xatosida urinilmaydi', async () => {
  process.env.GEMINI_TIMEOUT_MS = '50';
  const tried = [];
  let mode = 'busy';
  t.state.impl = async (url, opts) => {
    const model = /models\/([^:]+)/.exec(String(url))[1];
    tried.push(model);
    if (mode === 'key') return new Response(JSON.stringify({ error: { message: 'API key not valid' } }), { status: 400 });
    if (model === 'gemini-3.8-flash') return new Response(JSON.stringify({ error: { message: 'high demand' } }), { status: 503 });
    if (model === 'gemini-3.6-flash') return new Promise((_, no) => { opts.signal.addEventListener('abort', () => no(opts.signal.reason)); setTimeout(() => {}, 200); });
    return new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'ok' }] } }] }), { status: 200 });
  };
  const contents = [{ role: 'user', parts: [{ text: 'a' }] }];
  assert.equal(await geminiApi.generate({ contents }), 'ok');
  assert.deepEqual(tried.splice(0), ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']);
  assert.equal(await geminiApi.generate({ contents }), 'ok');
  assert.deepEqual(tried.splice(0), ['gemini-3.5-flash-lite']);
  mode = 'key';
  await assert.rejects(geminiApi.generate({ contents }), (e) => /not valid/.test(e.message) && !e.message.includes(KEY));
  assert.equal(tried.length, 1);
});
