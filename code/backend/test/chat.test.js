// Saytdagi savol-javob: mijoz -> adminlar Telegram'i -> Reply -> sayt. Telegram mock (test/telegramMock.js).
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const t = require('./telegramMock');

const ADMIN = Number(t.ADMIN_CHAT);
const BOT = { id: Number(t.TOKEN.split(':')[0]), is_bot: true };
let seq = 500;

before(async () => { await h.setup(); t.install(); });
after(h.teardown);
beforeEach(() => { t.reset(); t.enableBot(); });

async function ask(body, client = h.api()) {
  t.state.calls = [];
  return client.post('/api/chat/messages').send(body);
}
const poll = async (token) => (await h.api().post('/api/chat/poll').send({ token }));
const replyTo = (text, { chatId = ADMIN, to, from = BOT, messageId = (seq += 1), key = 'message', extra } = {}) => ({
  update_id: 9,
  [key]: {
    message_id: messageId, chat: { id: chatId }, from: { id: 42, first_name: 'Sardor' }, text,
    reply_to_message: { message_id: 1, from, text: to }, ...extra,
  },
});
const sentTo = (chatId) => t.calls('sendMessage').map((c) => c.body).filter((b) => String(b.chat_id) === String(chatId));

test('savol adminlarga boradi, Reply javobi saytda chiqadi, admin ismi mijozga ko\'rinmaydi', async () => {
  const r = await ask({ text: 'Truba 15x1,5 <b>bormi</b>?', name: 'Ali', phone: '+998 90 111 22 33' });
  assert.equal(r.status, 201);
  await t.waitForCalls(2, 'sendMessage');
  const q = sentTo(ADMIN)[0];
  assert.match(q.text, /^❓ <b>Savol #\d+<\/b>/);
  assert.ok(q.text.includes('&lt;b&gt;bormi&lt;/b&gt;') && q.text.includes('+998 90 111 22 33'));
  const id = /#(\d+)/.exec(q.text)[1];

  t.state.calls = [];
  const update = replyTo('Ha, bor', { to: `❓ Savol #${id}\n👤 Ali` });
  await t.webhook(update);
  await t.waitForCalls(2, 'sendMessage');
  assert.match(sentTo(ADMIN)[0].text, /yuborildi/);
  assert.match(sentTo(t.ADMIN_CHAT_2)[0].text, /Sardor/);
  await t.webhook(update); // Telegram qayta yubordi
  await t.settle();
  const { messages } = (await poll(r.body.token)).body;
  assert.deepEqual(messages.map((m) => [m.sender, m.text]), [['customer', 'Truba 15x1,5 <b>bormi</b>?'], ['admin', 'Ha, bor']]);
  assert.ok(!JSON.stringify(messages).includes('Sardor'));
});

test('tugma -> force_reply -> javob; /savollar faqat javobsizlarni ko\'rsatadi', async () => {
  const r = await ask({ text: 'List narxi?' });
  await t.waitForCalls(2, 'sendMessage');
  const cb = sentTo(ADMIN)[0].reply_markup.inline_keyboard[0][0].callback_data;
  const id = cb.split(':')[1];
  assert.ok((await t.command(ADMIN, '/savollar')).text.includes('List narxi?'));
  t.state.calls = [];
  await t.webhook(t.callback(ADMIN, cb));
  await t.waitForCalls(1, 'sendMessage');
  const prompt = sentTo(ADMIN)[0];
  assert.equal(prompt.reply_markup.force_reply, true);
  await t.webhook(replyTo('530 000', { to: prompt.text.replace(/<[^>]+>/g, '') }));
  await t.waitForCalls(3, 'sendMessage');
  assert.equal((await poll(r.body.token)).body.messages.length, 2);
  assert.ok(!(await t.command(ADMIN, '/savollar')).text.includes(`#${id} `));
});

test('begona chat, boshqa odamning xabari, tahrir va rasm javob bo\'lib ketmaydi', async () => {
  const r = await ask({ text: 'Savol' });
  await t.waitForCalls(2, 'sendMessage');
  const to = `❓ Savol #${/#(\d+)/.exec(sentTo(ADMIN)[0].text)[1]}\nMijoz`;
  await t.webhook(replyTo('xaker', { to, chatId: t.OTHER_CHAT }));
  await t.webhook(replyTo('soxta', { to, from: { id: 77 } }));
  await t.webhook(replyTo('tahrir', { to, key: 'edited_message' }));
  await t.webhook(replyTo(undefined, { to, extra: { photo: [{}] } }));
  await t.webhook(t.callback(t.OTHER_CHAT, 'ch:1'));
  await t.settle(300);
  assert.equal((await poll(r.body.token)).body.messages.length, 1);
  assert.ok(sentTo(ADMIN).some((b) => /faqat matn/.test(b.text)));
  assert.equal(sentTo(t.OTHER_CHAT).length, 0);
});

test('tekshiruvlar: bo\'sh, uzun, noto\'g\'ri token; kutayotgan xabarlar va yangi suhbatlar soni cheklangan', async () => {
  assert.equal((await ask({ text: '  ' })).status, 400);
  assert.equal((await ask({ text: 'a'.repeat(1001) })).status, 400);
  assert.equal((await ask({ text: 'a', phone: 'abc' })).status, 400);
  assert.equal((await ask({ text: 'a', token: 'x'.repeat(43) })).status, 404);
  assert.equal((await poll('x'.repeat(43))).status, 404);
  assert.equal((await poll({ a: 1 })).status, 404);
  const c = h.api();
  const { token } = (await ask({ text: '1' }, c)).body;
  for (let i = 2; i <= 10; i += 1) assert.equal((await ask({ text: String(i), token }, c)).status, 201);
  assert.equal((await ask({ text: '11', token }, c)).body.error.code, 'CHAT_WAIT');
  const spam = h.api();
  for (let i = 0; i < 5; i += 1) assert.equal((await ask({ text: 'spam' }, spam)).status, 201);
  assert.equal((await ask({ text: 'spam' }, spam)).status, 429);
});
