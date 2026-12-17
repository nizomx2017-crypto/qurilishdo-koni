/**
 * Saytdagi savol-javobning Telegram tomoni (ma'lumotlar — chat modulida).
 *   chat.question_asked -> adminlarga savol + "✍️ Javob yozish" tugmasi
 *   Admin savol xabariga (yoki tugma chiqargan xabarga) Reply qiladi -> chat.addAnswer
 *   Ovozli Reply -> matnga aylantiriladi va "✅ Mijozga yuborish" tugmasi bilan ko'rsatiladi (tekshirilmagan matn ketmaydi)
 *   chat.ai_answered    -> adminlarga AI nima deb javob bergani; shu xabarga Reply = to'g'rilash
 *   chat.answered       -> kirgan mijozga Telegram'da javob; qolgan adminlarga kim javob bergani
 * Suhbat raqami bot xabarining BIRINCHI qatoridan olinadi ("❓ Savol #12"); mijoz matni u yerga tushmaydi.
 */
const tg = require('./telegram.service');
const voice = require('./telegram.voice');
const msg = require('./telegram.messages');
const chat = require('../chat').api;
const { customerTelegramChat } = require('../user').api;

const { escapeHtml: esc } = tg;
const THREAD_RE = /^(?:❓|✍|🤖|🎙)\uFE0F? Savol #([1-9]\d{0,9})(?!\d)(?: \(AI #([1-9]\d{0,9})\))?/u;
const CALLBACK_RE = /^ch:([1-9]\d{0,9})(?::([1-9]\d{0,9}))?$/;
const SEND_VOICE = 'cv';
const VOICE_HINT = "Xato bo'lsa, shu xabarga Reply qilib to'g'ri matnni yozing.";

/** -> { threadId, correctsId? } yoki null. correctsId — to'g'rilanayotgan AI javobi */
function toRef(m) {
  if (!m || Number(m[1]) > 2147483647 || Number(m[2] || 0) > 2147483647) return null;
  return { threadId: Number(m[1]), correctsId: m[2] ? Number(m[2]) : null };
}
const heading = (icon, ref) => `${icon} <b>Savol #${ref.threadId}</b>${ref.correctsId ? ` (AI #${ref.correctsId})` : ''}`;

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

async function onAiAnswer(a) {
  const ref = { threadId: a.threadId, correctsId: a.aiMessageId };
  await tg.notifyAdmins([
    `${heading('🤖', ref)} — sun'iy intellekt javob berdi`,
    '',
    `<b>Mijoz:</b> ${esc(a.question)}`,
    '',
    `<b>AI javobi:</b> ${esc(a.text)}`,
    '',
    "<i>To'g'ri bo'lsa, hech narsa qilmang. Xato bo'lsa, shu xabarga Reply qilib to'g'risini yozing.</i>",
  ].join('\n'), {
    reply_markup: { inline_keyboard: [[{ text: "✏️ To'g'rilash", callback_data: `ch:${ref.threadId}:${ref.correctsId}` }]] },
  });
}

async function onAiAnswerCustomer(a) {
  const chatId = a.customerId && (await customerTelegramChat(a.customerId));
  if (chatId) await tg.sendMessage(chatId, `🤖 <b>AI yordamchi javobi</b>\n\n${esc(a.text)}\n\n<i>Xodim ham tekshiradi, xato bo'lsa to'g'rilaydi.</i>${siteLink()}`);
}

async function onAnswerCustomer(a) {
  if (!a.customerId) return;
  const chatId = await customerTelegramChat(a.customerId);
  if (chatId) await tg.sendMessage(chatId, `💬 <b>${a.corrected ? "Xodim javobni to'g'riladi" : 'Savolingizga javob keldi'}</b>\n\n${esc(a.text)}${siteLink()}`);
}

async function onAnswerAdmins(a) {
  await tg.notifyAdmins(`💬 #${a.threadId}-savolga <b>${esc(a.author)}</b> javob berdi:\n\n${esc(a.text)}`, { exceptChatId: a.exceptChatId });
}

/** Admin Reply qildimi? true — bu savolga javob edi (qayta ishlandi) */
async function handleReply(message, edited) {
  const to = message.reply_to_message;
  const botId = tg.config().token.split(':')[0];
  // Faqat shu botning o'z xabari: guruhda birov "❓ Savol #..." deb yozib chalg'ita olmaydi
  const chatId = message.chat.id;
  const ref = to && to.from && String(to.from.id) === botId ? toRef(THREAD_RE.exec(String(to.text || ''))) : null;
  if (!ref) return handleLooseVoice(message, edited);

  if (edited) {
    await tg.sendMessage(chatId, "⚠️ Yuborilgan javob o'zgarmaydi. Tuzatishni savolga yangi Reply qilib yozing.");
    return true;
  }
  if (message.voice && voice.isEnabled()) {
    await previewVoice(chatId, ref, message.voice);
    return true;
  }
  if (!String(message.text || '').trim()) {
    await tg.sendMessage(chatId, `⚠️ Mijozga yuborilmadi: ${voice.isEnabled() ? 'matn yoki ovozli xabar' : 'faqat matn'} bilan javob berish mumkin.`);
    return true;
  }
  const { status } = await chat.addAnswer({
    ...ref, text: message.text, author: msg.actorName(message.from), chatId, messageId: message.message_id,
  });
  if (status === 'ok') await tg.sendMessage(chatId, `✅ #${ref.threadId}-savolga javobingiz mijozga yuborildi`);
  if (status === 'not_found') await tg.sendMessage(chatId, `#${ref.threadId}-savol topilmadi`);
  return true;
}

/**
 * Savolga Reply qilinmagan ovozli xabar (faqat bot bilan shaxsiy chatda): jim qoldirmaymiz.
 * Eng oxirgi savolga javob deb olamiz — tasdiqlash xabarida savol matni ko'rinadi, boshqa mijozga ketib qolmaydi.
 */
async function handleLooseVoice(message, edited) {
  const chatId = message.chat.id;
  if (edited || !message.voice || Number(chatId) < 0) return false;
  if (!voice.isEnabled()) {
    await tg.sendMessage(chatId, "⚠️ Ovozli javob ulanmagan (serverda GEMINI_API_KEY yo'q). Savolga Reply qilib, matn bilan yozing.");
    return true;
  }
  const q = await chat.latestQuestion();
  if (!q) {
    await tg.sendMessage(chatId, "⚠️ Oxirgi bir kunda savol bo'lmagan. Ovozli javob uchun savol xabariga Reply qiling.");
    return true;
  }
  await previewVoice(chatId, { threadId: q.threadId, correctsId: q.correctsId }, message.voice);
  return true;
}

/** Ovoz -> matn. Darhol yuborilmaydi: narx yoki o'lcham xato eshitilgan bo'lishi mumkin, admin bir marta tasdiqlaydi */
async function previewVoice(chatId, ref, v) {
  if (v.duration > voice.MAX_SECONDS) {
    await tg.sendMessage(chatId, `⚠️ Ovozli xabar ${voice.MAX_SECONDS / 60} daqiqadan oshmasin. Qisqaroq qilib qayta yuboring.`);
    return;
  }
  await tg.callApi('sendChatAction', { chat_id: chatId, action: 'typing' }, chatId);
  let text = '';
  try {
    text = await voice.transcribe(v);
  } catch (err) {
    tg.logError(`ovozni matnga aylantirish: ${err && err.message}`);
    await tg.sendMessage(chatId, "⚠️ Ovozni matnga aylantirib bo'lmadi (sun'iy intellekt xizmati hozir band), mijozga hech narsa ketmadi. Birozdan keyin qayta yuboring yoki matn bilan yozing.");
    return;
  }
  if (!text) {
    await tg.sendMessage(chatId, '⚠️ Ovozli xabarda gap eshitilmadi. Qayta yuboring yoki matn bilan yozing.');
    return;
  }
  // Bitta qatorda: birinchi bo'sh qatordan keyin faqat yuboriladigan matn turadi
  const question = (await chat.lastQuestionOf(ref.threadId)).replace(/\s+/g, ' ').slice(0, 200);
  await tg.sendMessage(chatId, `${heading('🎙', ref)}\n<b>Mijoz so'ragan:</b> ${esc(question)}\n<b>Ovozingiz shunday yozildi:</b>\n\n${esc(text)}\n\n<i>${esc(VOICE_HINT)}</i>`, {
    reply_markup: { inline_keyboard: [[{ text: '✅ Mijozga yuborish', callback_data: SEND_VOICE }]] },
  });
}

/** "✅ Mijozga yuborish": matn va suhbat raqami botning o'z xabaridan olinadi */
async function sendVoiceText(cq) {
  const source = String(cq.message.text || '');
  const ref = toRef(THREAD_RE.exec(source));
  const start = source.indexOf('\n\n');
  const end = source.lastIndexOf(`\n\n${VOICE_HINT}`);
  const text = start > 0 && end > start ? source.slice(start + 2, end).trim() : '';
  if (!ref || !text) {
    await tg.answerCallbackQuery(cq.id, 'Xabar eskirgan. Qayta yuboring', true);
    return;
  }
  const chatId = cq.message.chat.id;
  const { status } = await chat.addAnswer({ ...ref, text, author: msg.actorName(cq.from), chatId, messageId: cq.message.message_id });
  await tg.answerCallbackQuery(cq.id, { ok: 'Yuborildi', duplicate: 'Allaqachon yuborilgan', not_found: 'Savol topilmadi' }[status]);
  if (status === 'ok') await tg.editMessageText(chatId, cq.message.message_id, `✅ #${ref.threadId}-savolga javob yuborildi:\n\n${esc(text)}`);
}

/** "✍️ Javob yozish": Reply oynasini o'zi ochadigan xabar. Admin ekanini telegram.bot.js tekshiradi */
async function handleCallback(cq) {
  if (cq.data === SEND_VOICE) {
    await sendVoiceText(cq);
    return true;
  }
  if (cq.data === 'ai:on' || cq.data === 'ai:off') {
    await chat.ai.setOn(cq.data === 'ai:on');
    await tg.answerCallbackQuery(cq.id, cq.data === 'ai:on' ? 'AI yoqildi' : "AI o'chirildi");
    const r = await aiMessage();
    await tg.editMessageText(cq.message.chat.id, cq.message.message_id, r.text, { reply_markup: r.reply_markup });
    return true;
  }
  const ref = toRef(CALLBACK_RE.exec(String(cq.data || '')));
  if (!ref) return false;
  await tg.answerCallbackQuery(cq.id);
  await tg.sendMessage(cq.message.chat.id, `${heading('✍️', ref)} — ${ref.correctsId ? "to'g'ri javobni" : 'javobingizni'} yozing${voice.isEnabled() ? ' yoki ovozli xabar yuboring' : ''}:`, {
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

/** /ai — holat va yoqish/o'chirish tugmasi */
async function aiMessage() {
  if (!chat.ai.isConfigured()) return { text: "🤖 AI yordamchi ulanmagan (serverda GEMINI_API_KEY yo'q)" };
  const on = await chat.ai.isOn();
  return {
    text: on
      ? '🤖 AI yordamchi <b>yoqilgan</b>: saytdagi savollarga birinchi bo\'lib javob beradi, har bir javobi shu yerga keladi.'
      : "🤖 AI yordamchi <b>o'chirilgan</b>: savollarga faqat xodimlar javob beradi.",
    reply_markup: { inline_keyboard: [[on ? { text: "⏸ O'chirish", callback_data: 'ai:off' } : { text: '▶️ Yoqish', callback_data: 'ai:on' }]] },
  };
}

function register(bus) {
  bus.subscribe('tgbot', 'chatAi', 'chat.ai_answered', onAiAnswer);
  bus.subscribe('tgbot', 'chatAiCustomer', 'chat.ai_answered', onAiAnswerCustomer);
  bus.subscribe('tgbot', 'chatQuestion', 'chat.question_asked', onQuestion);
  bus.subscribe('tgbot', 'chatAnswerCustomer', 'chat.answered', onAnswerCustomer);
  bus.subscribe('tgbot', 'chatAnswerAdmins', 'chat.answered', onAnswerAdmins);
}

module.exports = { register, handleReply, handleCallback, unansweredMessage, aiMessage };
