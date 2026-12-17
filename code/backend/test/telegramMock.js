/**
 * Telegram testlari uchun umumiy: Bot API (globalThis.fetch) mock'i va bot sozlamalari.
 * Haqiqiy Telegram'ga so'rov KETMAYDI: fetch faqat chaqiruvlarni yozib oladi.
 */
const h = require('./helpers');

const TOKEN = '123456:TEST_token-abc';
const SECRET = 'test_webhook-secret_0123456789';
const ADMIN_CHAT = '111222333';
const ADMIN_CHAT_2 = '-100555';
const OTHER_CHAT = 999888777;
const HEADER = 'X-Telegram-Bot-Api-Secret-Token';

const state = {
  calls: [],
  impl: null,
};

const okResponse = () => new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });

function install() {
  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    state.calls.push({ url: u, method: u.split('/').pop(), body: opts && opts.body ? JSON.parse(opts.body) : {} });
    return state.impl(url, opts);
  };
}

function reset() {
  state.calls = [];
  state.impl = async () => okResponse();
}

function enableBot(extra = {}) {
  process.env.TELEGRAM_BOT_TOKEN = TOKEN;
  process.env.TELEGRAM_WEBHOOK_SECRET = SECRET;
  process.env.TELEGRAM_ADMIN_CHAT_IDS = `${ADMIN_CHAT}, ${ADMIN_CHAT_2}`;
  // Standart: kam qoldiq ogohlantirishi testlarga aralashmasin (alohida testda yoqiladi)
  process.env.TELEGRAM_LOW_STOCK_THRESHOLD = '0';
  delete process.env.TELEGRAM_DAILY_REPORT_TIME;
  delete process.env.TELEGRAM_DAILY_REPORT_ENABLED;
  Object.assign(process.env, extra);
}

function disableBot() {
  for (const k of Object.keys(process.env)) if (k.startsWith('TELEGRAM_')) delete process.env[k];
}

const calls = (method) => state.calls.filter((c) => !method || c.method === method);

/** Fondagi yuborishlar tugashini kutish (webhook va bildirishnomalar await qilinmaydi) */
async function waitFor(predicate, ms = 3000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > ms) {
      throw new Error(`Kutilgan Telegram chaqiruvi bo'lmadi. Bor: ${JSON.stringify(state.calls.map((c) => c.method))}`);
    }
    await new Promise((r) => setTimeout(r, 10));
  }
}
const waitForCalls = (n, method) => waitFor(() => calls(method).length >= n);
const settle = (ms = 150) => new Promise((r) => setTimeout(r, ms));

const webhook = (body, secret = SECRET, client = h.api()) => {
  const req = client.post('/api/telegram/webhook');
  if (secret !== null) req.set(HEADER, secret);
  return req.send(body);
};
const msg = (chatId, text) => ({ update_id: 1, message: { message_id: 1, chat: { id: chatId }, text } });
const callback = (chatId, data, from = { id: 42, first_name: 'Admin', last_name: 'Birinchi' }, messageId = 77) => ({
  update_id: 2,
  callback_query: { id: `cb-${Math.random()}`, from, data, message: { message_id: messageId, chat: { id: chatId } } },
});

/** Webhook orqali buyruq yuboradi va javob(lar)ni kutadi -> oxirgi sendMessage chaqiruvi */
async function command(chatId, text) {
  state.calls = [];
  const res = await webhook(msg(chatId, text));
  if (res.status !== 200) throw new Error(`webhook ${res.status}`);
  await waitForCalls(1, 'sendMessage');
  await settle(30);
  const sent = calls('sendMessage');
  return sent[sent.length - 1].body;
}

/** Sotuvdagi, qoldig'i yetarli mahsulot (kerak bo'lsa qoldig'i o'rnatiladi) */
async function pickProduct(stock) {
  const list = (await h.api().get('/api/products?limit=50')).body.data;
  const product = list.find((p) => p.stock_quantity >= 5);
  if (stock !== undefined) {
    await h.db.query('UPDATE products SET stock_quantity = $1 WHERE id = $2', [stock, product.id]);
    product.stock_quantity = stock;
  }
  return product;
}

async function placeOrder({ quantity = 1, product, customer_name = 'Telegram Testov', phone = '+998 90 123 45 67', note } = {}) {
  const p = product || (await pickProduct());
  const res = await h.api().post('/api/orders').send({
    customer_name,
    phone,
    address: 'Toshkent, Chilonzor 1',
    note,
    items: [{ product_id: p.id, quantity }],
    ...(await h.knownCaptcha()),
  });
  if (res.status !== 201) throw new Error(`placeOrder: ${res.status} ${JSON.stringify(res.body)}`);
  return { order: res.body, product: p };
}

module.exports = {
  TOKEN, SECRET, ADMIN_CHAT, ADMIN_CHAT_2, OTHER_CHAT, HEADER,
  state, install, reset, enableBot, disableBot, calls, waitFor, waitForCalls, settle,
  webhook, msg, callback, command, pickProduct, placeOrder, okResponse,
};
