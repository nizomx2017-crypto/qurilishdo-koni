/**
 * Telegram bot: buyruqlar, inline tugmalar (callback_query) va buyruqlar menyusi (setMyCommands).
 * Admin = TELEGRAM_ADMIN_CHAT_IDS dagi chat. Boshqalar faqat /start va /yordam ni ishlata oladi.
 * Mijozning saytga kirishi (/start login_..., kontakt, "Kirishni tasdiqlash") — telegram.login.js, hamma uchun.
 * Holat o'zgartirish faqat orders.service.changeStatus orqali (o'tish qoidalari va qoldiqni qaytarish o'sha yerda).
 */
const tg = require('./telegram.service');
const msg = require('./telegram.messages');
const reports = require('./telegram.reports');
const login = require('./telegram.login');
const chat = require('./telegram.chat');
const { orders } = require('../shop').api;
const HttpError = require('../../core/httpError');

const { escapeHtml: esc } = tg;

const NEW_LIST_LIMIT = 20;
const SEARCH_LIMIT = 10;
const RECENT_LIMIT = 5;

// Menyu va /yordam uchun. public — hamma uchun; qolganlari faqat adminlarga.
const COMMANDS = [
  { command: 'start', description: "Chat ID'ni bilish", public: true },
  { command: 'yordam', description: "Buyruqlar ro'yxati", public: true },
  { command: 'yangi', description: 'Yangi (tasdiqlanmagan) buyurtmalar' },
  { command: 'buyurtma', description: 'Buyurtma tafsiloti: /buyurtma <raqam>' },
  { command: 'buyurtmalar', description: 'Oxirgi 5 ta buyurtma' },
  { command: 'savollar', description: 'Saytdan kelgan, javob kutayotgan savollar' },
  { command: 'ai', description: "AI yordamchini yoqish yoki o'chirish" },
  { command: 'qidir', description: 'Qidirish: /qidir <telefon yoki ism>' },
  { command: 'bugun', description: 'Bugungi statistika' },
  { command: 'hafta', description: 'Shu hafta statistikasi' },
  { command: 'oy', description: 'Shu oy statistikasi' },
  { command: 'top', description: "7 kunda eng ko'p sotilgan 10 ta mahsulot" },
  { command: 'qoldiq', description: 'Kam qoldiqdagi mahsulotlar' },
  { command: 'holat', description: 'Server va baza holati' },
];
const PUBLIC = new Set(COMMANDS.filter((c) => c.public).map((c) => c.command));
const KNOWN = new Set(COMMANDS.map((c) => c.command));

const menu = (list) => list.map(({ command, description }) => ({ command, description }));

/** "/buyurtma@MyBot 12" -> { command: 'buyurtma', args: '12' }; buyruq bo'lmasa null */
function parseCommand(text) {
  const m = /^\/([A-Za-z0-9_]{1,32})(?:@[A-Za-z0-9_]{1,64})?(?:\s+([\s\S]*))?$/.exec(String(text || '').trim());
  if (!m) return null;
  return { command: m[1].toLowerCase(), args: (m[2] || '').trim() };
}

function helpMessage(isAdmin) {
  const list = isAdmin ? COMMANDS : COMMANDS.filter((c) => c.public);
  const lines = ['<b>Buyruqlar:</b>', ...list.map((c) => `/${c.command} — ${esc(c.description)}`)];
  if (isAdmin) {
    lines.push('', 'Yangi buyurtma xabari ostidagi tugmalar bilan holatni shu yerning o\'zida o\'zgartirish mumkin.');
  } else {
    lines.push('', 'Boshqa buyruqlar faqat do\'kon adminlari uchun.');
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------- admin buyruqlari

async function cmdNew() {
  const rows = await orders.listByStatus('new', NEW_LIST_LIMIT + 1);
  if (!rows.length) return "🆕 Yangi buyurtmalar yo'q";
  const shown = rows.slice(0, NEW_LIST_LIMIT);
  const lines = [`🆕 <b>Yangi buyurtmalar</b> (${shown.length}${rows.length > shown.length ? '+' : ''} ta):`, ...shown.map(msg.orderLine)];
  if (rows.length > shown.length) lines.push(`… faqat birinchi ${NEW_LIST_LIMIT} tasi ko'rsatildi`);
  lines.push('', 'Tafsilot va tugmalar: /buyurtma &lt;raqam&gt;');
  return lines.join('\n');
}

async function cmdOrder(args) {
  const m = /^#?(\d{1,10})$/.exec(args);
  const id = m ? Number(m[1]) : 0;
  if (!id || id > 2147483647) return { text: 'Foydalanish: /buyurtma &lt;raqam&gt;, masalan /buyurtma 12' };
  const order = await orders.findById(id);
  if (!order) return { text: `Buyurtma #${id} topilmadi` };
  return { text: msg.orderCard(order), reply_markup: msg.statusKeyboard(order) };
}

async function cmdRecent() {
  const rows = await orders.recent(RECENT_LIMIT);
  if (!rows.length) return "Hozircha buyurtmalar yo'q";
  return [`Oxirgi ${rows.length} ta buyurtma:`, ...rows.map(msg.orderLine)].join('\n');
}

async function cmdSearch(args) {
  if (!args) return 'Foydalanish: /qidir &lt;telefon yoki ism&gt;, masalan /qidir 901234 yoki /qidir Ali';
  const rows = await orders.search(args, SEARCH_LIMIT);
  if (!rows.length) return `«${esc(args.slice(0, 100))}» bo'yicha hech narsa topilmadi`;
  return [
    `🔎 «${esc(args.slice(0, 100))}» — oxirgi ${rows.length} ta:`,
    ...rows.map(msg.orderLine),
    '',
    'Tafsilot: /buyurtma &lt;raqam&gt;',
  ].join('\n');
}

const ADMIN_HANDLERS = {
  yangi: () => cmdNew(),
  buyurtma: (args) => cmdOrder(args),
  buyurtmalar: () => cmdRecent(),
  savollar: () => chat.unansweredMessage(),
  ai: () => chat.aiMessage(),
  qidir: (args) => cmdSearch(args),
  bugun: () => reports.periodMessage('today'),
  hafta: () => reports.periodMessage('week'),
  oy: () => reports.periodMessage('month'),
  top: () => reports.topMessage(),
  qoldiq: () => reports.lowStockListMessage(),
  holat: () => reports.healthMessage(),
};

async function reply(chatId, result) {
  if (typeof result === 'string') return tg.sendMessage(chatId, result);
  return tg.sendMessage(chatId, result.text, { reply_markup: result.reply_markup });
}

async function handleMessage(message, edited = false) {
  const chatId = message.chat && message.chat.id;
  if (chatId === undefined || chatId === null) return;
  if (message.contact) return login.handleContact(message);
  const parsed = parseCommand(message.text);
  const isAdmin = tg.isAdminChat(chatId);
  if (!parsed && isAdmin && (await chat.handleReply(message, edited))) return undefined; // saytdagi savolga javob
  if (!parsed) return undefined; // oddiy matnga javob berilmaydi

  const { command, args } = parsed;

  if (command === 'start') {
    if (await login.handleStart(message, args)) return undefined;
    return reply(chatId, `Sizning chat ID: ${chatId}`);
  }
  if (command === 'yordam' || command === 'help') return reply(chatId, helpMessage(isAdmin));
  if (!isAdmin) return reply(chatId, "Ruxsat yo'q");
  if (!KNOWN.has(command) || PUBLIC.has(command)) {
    return reply(chatId, "Noma'lum buyruq. Buyruqlar ro'yxati: /yordam");
  }
  return reply(chatId, await ADMIN_HANDLERS[command](args));
}

// ---------------------------------------------------------------- inline tugmalar

async function showCurrent(chatId, messageId, orderId, footer) {
  const order = await orders.findById(orderId);
  if (!order) {
    await tg.editMessageText(chatId, messageId, `Buyurtma #${orderId} topilmadi`);
    return null;
  }
  await tg.editMessageText(chatId, messageId, msg.orderCard(order, { footer }), { reply_markup: msg.statusKeyboard(order) });
  return order;
}

async function handleCallback(cq) {
  const chatId = cq.message && cq.message.chat && cq.message.chat.id;
  const messageId = cq.message && cq.message.message_id;

  if (await login.handleCallback(cq)) return; // mijozning "Kirishni tasdiqlash" tugmasi — hamma uchun
  if (!tg.isAdminChat(chatId)) {
    await tg.answerCallbackQuery(cq.id, "Ruxsat yo'q", true);
    return;
  }
  if (messageId && (await chat.handleCallback(cq))) return; // "Javob yozish"
  const parsed = msg.parseCallbackData(cq.data);
  if (!parsed || !messageId) {
    await tg.answerCallbackQuery(cq.id, "Noto'g'ri so'rov");
    return;
  }

  const actor = msg.actorName(cq.from);
  let result;
  try {
    result = await orders.changeStatus(parsed.orderId, parsed.status, {
      notify: { exceptChatId: chatId, actor },
    });
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) {
      await tg.answerCallbackQuery(cq.id, 'Buyurtma topilmadi', true);
      await tg.editMessageText(chatId, messageId, `Buyurtma #${parsed.orderId} topilmadi`);
      return;
    }
    if (err instanceof HttpError && err.status === 400) {
      // Masalan, boshqa admin allaqachon o'zgartirgan: joriy holatni ko'rsatamiz
      await tg.answerCallbackQuery(cq.id, 'Holat allaqachon o\'zgargan', true);
      await showCurrent(chatId, messageId, parsed.orderId);
      return;
    }
    throw err;
  }

  if (!result.changed) {
    await tg.answerCallbackQuery(cq.id, 'Holat allaqachon o\'zgargan', true);
    await showCurrent(chatId, messageId, parsed.orderId);
    return;
  }

  await tg.answerCallbackQuery(cq.id, `Holat: ${msg.statusLabel(result.order.status)}`);
  await tg.editMessageText(
    chatId,
    messageId,
    msg.orderCard(result.order, { footer: msg.changedFooter(actor) }),
    { reply_markup: msg.statusKeyboard(result.order) }
  );
}

/** Webhook'dan kelgan bitta update. Xato bo'lsa — log (chaqiruvchi ushlaydi), callback'ga javob beriladi. */
async function handleUpdate(update) {
  if (!update || typeof update !== 'object') return;
  if (update.callback_query) {
    const cq = update.callback_query;
    try {
      await handleCallback(cq);
    } catch (err) {
      await tg.answerCallbackQuery(cq.id, 'Xatolik yuz berdi. Keyinroq urinib ko\'ring', true);
      throw err;
    }
    return;
  }
  const message = update.message || update.edited_message;
  if (message) await handleMessage(message, !update.message);
}

/** Server ishga tushganda (token bo'lsa): umumiy menyu — start, yordam; har bir admin chatga — hammasi. Xato — faqat log. */
async function setupCommands() {
  try {
    const cfg = tg.config();
    if (!cfg.token) return false;
    await tg.setMyCommands(menu(COMMANDS.filter((c) => c.public)), { type: 'default' });
    for (const chatId of cfg.adminChatIds) {
      // eslint-disable-next-line no-await-in-loop -- Telegram'ga ketma-ket, oz sonli so'rov
      await tg.setMyCommands(menu(COMMANDS), { type: 'chat', chat_id: Number(chatId) });
    }
    return true;
  } catch (err) {
    tg.logError(`setMyCommands xatosi: ${err && err.message}`);
    return false;
  }
}

module.exports = { COMMANDS, parseCommand, handleUpdate, setupCommands };
