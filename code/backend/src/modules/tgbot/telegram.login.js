/**
 * Mijozning saytga Telegram orqali kirishi (bot tomoni). Hamma uchun ochiq, faqat shaxsiy chatda.
 *
 *  /start login_<token>  — saytdagi "Telegram orqali kirish" havolasi:
 *     akkaunti bor -> "✅ Kirishni tasdiqlash" tugmasi (callback lg:<token>)
 *     yo'q         -> "📱 Raqamni yuborish" (request_contact) tugmasi
 *  contact               — faqat O'Z raqami (contact.user_id === from.id): akkaunt yaratiladi/bog'lanadi,
 *                          kutayotgan kirish so'rovi tasdiqlanadi. Raqamni Telegram tasdiqlaydi — soxtalashtirib bo'lmaydi.
 * Ma'lumotlar va qoidalar user modulida (require('../user').api.customerLogin); bu yerda faqat Telegram dialogi.
 */
const tg = require('./telegram.service');
const { customerLogin } = require('../user').api;

const { escapeHtml: esc } = tg;
const START_PREFIX = 'login_';
const CALLBACK_RE = /^lg:([A-Za-z0-9_-]{43})$/;

const isPrivate = (chat) => !chat || !chat.type || chat.type === 'private';

/** "998901234567" -> "+998 90 *** ** 67" */
function maskPhone(phone) {
  const d = String(phone || '');
  if (d.length !== 12) return `+${d.slice(0, 3)}…${d.slice(-2)}`;
  return `+${d.slice(0, 3)} ${d.slice(3, 5)} *** ** ${d.slice(-2)}`;
}

function displayName(from) {
  return [from && from.first_name, from && from.last_name].filter(Boolean).join(' ').trim();
}

const EXPIRED_TEXT = '⏳ Kirish havolasi eskirgan yoki allaqachon ishlatilgan.\nSaytda «Telegram orqali kirish» tugmasini qaytadan bosing.';
const CONTACT_KEYBOARD = {
  keyboard: [[{ text: '📱 Raqamni yuborish', request_contact: true }]],
  resize_keyboard: true,
  one_time_keyboard: true,
};
const REMOVE_KEYBOARD = { remove_keyboard: true };

/** /start login_<token> -> true (qayta ishlandi) | false (bu login emas) */
async function handleStart(message, args) {
  if (!String(args || '').startsWith(START_PREFIX)) return false;
  const chatId = message.chat.id;
  if (!isPrivate(message.chat) || !message.from) {
    await tg.sendMessage(chatId, 'Saytga kirish faqat bot bilan shaxsiy chatda ishlaydi.');
    return true;
  }
  const token = args.slice(START_PREFIX.length);
  const res = await customerLogin.attachTelegramUser(token, message.from.id);
  if (!res.ok) {
    await tg.sendMessage(chatId, EXPIRED_TEXT);
    return true;
  }
  if (res.customer) {
    await tg.sendMessage(chatId, [
      `👋 <b>${esc(res.customer.fullName)}</b>, saytga kirishni tasdiqlaysizmi?`,
      `📱 ${maskPhone(res.customer.phone)}`,
      '',
      '<i>Agar hozir o\'zingiz saytda «Telegram orqali kirish» ni bosmagan bo\'lsangiz — tasdiqlamang.</i>',
    ].join('\n'), {
      reply_markup: { inline_keyboard: [[{ text: '✅ Kirishni tasdiqlash', callback_data: `lg:${token}` }]] },
    });
    return true;
  }
  await tg.sendMessage(chatId, [
    '👋 Assalomu alaykum! Saytga kirish uchun telefon raqamingizni yuboring — pastdagi',
    '<b>«📱 Raqamni yuborish»</b> tugmasini bosing.',
    '',
    '<i>Raqam faqat buyurtmalaringizni ko\'rsatish va siz bilan bog\'lanish uchun ishlatiladi.</i>',
  ].join('\n'), { reply_markup: CONTACT_KEYBOARD });
  return true;
}

/** Foydalanuvchi kontakt yubordi */
async function handleContact(message) {
  const chatId = message.chat.id;
  const { contact, from } = message;
  if (!isPrivate(message.chat) || !from) return;
  if (!contact.user_id || Number(contact.user_id) !== Number(from.id)) {
    await tg.sendMessage(chatId, 'Faqat o\'zingizning raqamingizni «📱 Raqamni yuborish» tugmasi orqali yuboring.', {
      reply_markup: CONTACT_KEYBOARD,
    });
    return;
  }
  let result;
  try {
    result = await customerLogin.verifyContact({
      telegramUserId: from.id,
      chatId,
      username: from.username,
      phone: contact.phone_number,
      fullName: displayName(contact) || displayName(from),
    });
  } catch (err) {
    if (err && err.status === 400) {
      await tg.sendMessage(chatId, 'Telefon raqamini tanib bo\'lmadi. Qaytadan urinib ko\'ring.', { reply_markup: REMOVE_KEYBOARD });
      return;
    }
    throw err;
  }
  const text = result.loginConfirmed
    ? '✅ Raqamingiz tasdiqlandi. Saytga qayting — kirish avtomatik davom etadi.'
    : '✅ Raqamingiz tasdiqlandi va akkauntingiz tayyor.\nSaytda «Telegram orqali kirish» tugmasini bosing.';
  await tg.sendMessage(chatId, text, { reply_markup: REMOVE_KEYBOARD });
}

/** "Kirishni tasdiqlash" tugmasi. true — bu login callback'i edi (qayta ishlandi) */
async function handleCallback(cq) {
  const m = CALLBACK_RE.exec(String(cq.data || ''));
  if (!m) return false;
  const chatId = cq.message && cq.message.chat && cq.message.chat.id;
  const messageId = cq.message && cq.message.message_id;
  const ok = cq.from ? await customerLogin.confirmLogin(m[1], cq.from.id) : false;
  await tg.answerCallbackQuery(cq.id, ok ? 'Tasdiqlandi' : 'Havola eskirgan', !ok);
  if (chatId && messageId) {
    await tg.editMessageText(chatId, messageId, ok ? '✅ Kirish tasdiqlandi. Saytga qayting.' : EXPIRED_TEXT);
  }
  return true;
}

module.exports = { handleStart, handleContact, handleCallback, maskPhone, CALLBACK_RE };
