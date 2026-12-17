/**
 * Saytdagi savol-javobning Telegram tomoni (ma'lumotlar — chat modulida).
 *   chat.question_asked -> adminlarga savol + "✍️ Javob yozish" tugmasi
 *   Admin savol xabariga (yoki tugma chiqargan xabarga) Reply qiladi -> chat.addAnswer
 *   chat.answered       -> kirgan mijozga Telegram'da javob; qolgan adminlarga kim javob bergani
 * Suhbat raqami bot xabarining BIRINCHI qatoridan olinadi ("❓ Savol #12"); mijoz matni u yerga tushmaydi.
 */
const tg = require('./telegram.service');
const msg = require('./telegram.messages');
const chat = require('../chat').api;
const { customerTelegramChat } = require('../user').api;

const { escapeHtml: esc } = tg;
const THREAD_RE = /^(?:❓|✍️) Savol #([1-9]\d{0,9})(?!\d)/u;
const CALLBACK_RE = /^ch:([1-9]\d{0,9})$/;

const toId = (m) => (m && Number(m[1]) <= 2147483647 ? Number(m[1]) : null);

function questionMessage(q) {
  const who = [q.name && `👤 ${esc(q.name)}`, q.phone && `📞 ${esc(q.phone)}`].filter(Boolean);
  return [
    `❓ <b>Savol #${q.threadId}</b>`,
    ...(who.length ? who : ['👤 Saytdagi mijoz']),
    '',
    esc(q.text),
    '',
    '<i>↩️ Javob berish uchun shu xabarga Reply (Ответить) qiling.</i>',
  ].join('\n');
}

async function onQuestion(q) {
  await tg.notifyAdmins(questionMessage(q), {
    reply_markup: { inline_keyboard: [[{ text: '✍️ Javob yozish', callback_data: `ch:${q.threadId}` }]] },
  });
}

function siteLink() {
  const base = String(process.env.FRONTEND_URL || '').split(',')[0].trim().replace(/\/+$/, '');
  return /^https?:\/\//.test(base) ? `\n\nYana savol yozish: ${base}` : '';
}

async function onAnswerCustomer(a) {
  if (!a.customerId) return;
  const chatId = await customerTelegramChat(a.customerId);
  if (chatId) await tg.sendMessage(chatId, `💬 <b>Savolingizga javob keldi</b>\n\n${esc(a.text)}${siteLink()}`);
}

async function onAnswerAdmins(a) {
  await tg.notifyAdmins(`💬 #${a.threadId}-savolga <b>${esc(a.author)}</b> javob berdi:\n\n${esc(a.text)}`, { exceptChatId: a.exceptChatId });
}

/** Admin Reply qildimi? true — bu savolga javob edi (qayta ishlandi) */
async function handleReply(message, edited) {
  const to = message.reply_to_message;
  const botId = tg.config().token.split(':')[0];
  // Faqat shu botning o'z xabari: guruhda birov "❓ Savol #..." deb yozib chalg'ita olmaydi
  if (!to || !to.from || String(to.from.id) !== botId) return false;
  const threadId = toId(THREAD_RE.exec(String(to.text || '')));
  if (!threadId) return false;

  const chatId = message.chat.id;
  if (edited) {
    await tg.sendMessage(chatId, "⚠️ Yuborilgan javob o'zgarmaydi. Tuzatishni savolga yangi Reply qilib yozing.");
    return true;
  }
  if (!String(message.text || '').trim()) {
    await tg.sendMessage(chatId, "⚠️ Mijozga yuborilmadi: hozircha faqat matn bilan javob berish mumkin (rasm, ovoz va fayl yo'q).");
    return true;
  }
  const { status } = await chat.addAnswer({
    threadId, text: message.text, author: msg.actorName(message.from), chatId, messageId: message.message_id,
  });
  if (status === 'ok') await tg.sendMessage(chatId, `✅ #${threadId}-savolga javobingiz mijozga yuborildi`);
  if (status === 'not_found') await tg.sendMessage(chatId, `#${threadId}-savol topilmadi`);
  return true;
}

/** "✍️ Javob yozish": Reply oynasini o'zi ochadigan xabar. Admin ekanini telegram.bot.js tekshiradi */
async function handleCallback(cq) {
  const threadId = toId(CALLBACK_RE.exec(String(cq.data || '')));
  if (!threadId) return false;
  await tg.answerCallbackQuery(cq.id);
  await tg.sendMessage(cq.message.chat.id, `✍️ <b>Savol #${threadId}</b> ga javobingizni yozing:`, {
    reply_markup: { force_reply: true, input_field_placeholder: 'Javob…' },
  });
  return true;
}

async function unansweredMessage() {
  const rows = await chat.unanswered(10);
  if (!rows.length) return "✅ Javobsiz savol yo'q";
  return {
    text: ['❔ <b>Javob kutayotgan savollar:</b>', '', ...rows.map((r) =>
      `#${r.threadId} · ${esc(r.name || 'Mijoz')} · ${tg.formatDateTime(r.created_at)}\n${esc(r.text.length > 150 ? `${r.text.slice(0, 150)}…` : r.text)}\n`)].join('\n'),
    reply_markup: { inline_keyboard: rows.map((r) => [{ text: `✍️ #${r.threadId} ga javob yozish`, callback_data: `ch:${r.threadId}` }]) },
  };
}

function register(bus) {
  bus.subscribe('tgbot', 'chatQuestion', 'chat.question_asked', onQuestion);
  bus.subscribe('tgbot', 'chatAnswerCustomer', 'chat.answered', onAnswerCustomer);
  bus.subscribe('tgbot', 'chatAnswerAdmins', 'chat.answered', onAnswerAdmins);
}

module.exports = { register, handleReply, handleCallback, unansweredMessage };
