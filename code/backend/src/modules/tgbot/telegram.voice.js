// Admin ovozli xabarini matnga aylantirish: Telegram'dan faylni olish -> Gemini. Xatoda throw (token xabarga tushmaydi)
const tg = require('./telegram.service');
const gemini = require('../../core/gemini');

const MAX_SECONDS = 180;
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_TEXT = 3000;
const PROMPT = `Bu metall mahsulotlar do'koni xodimining mijozga ovozli javobi. Uni matnga aylantir.
- Aytilganini aynan yoz: hech narsa qo'shma, tushirib qoldirma, tarjima qilma, savollarga javob berma.
- O'zbekcha bo'lsa lotin yozuvida yoz. Faqat "e-e", "hm" kabi tovushlarni olib tashla, tinish belgilarini qo'y.
- Son, narx va o'lchamlarni raqam bilan yoz (masalan: 27 000 so'm, 40x20x1,5, 12 metr).
- Tushunarsiz joyga [tushunarsiz] deb yoz. Nutq bo'lmasa faqat [bo'sh] deb yoz.
Faqat matnning o'zini qaytar.`;

async function transcribe(voice) {
  const file = await tg.callApi('getFile', { file_id: voice.file_id }, 'voice');
  if (!file || !/^[\w./-]+$/.test(String(file.file_path || ''))) throw new Error('fayl olinmadi');
  let audio;
  try {
    const res = await fetch(`https://api.telegram.org/file/bot${tg.config().token}/${file.file_path}`, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    audio = Buffer.from(await res.arrayBuffer());
  } catch (err) {
    throw new Error(`faylni yuklab bo'lmadi: ${err.name === 'TimeoutError' ? 'vaqt tugadi' : 'tarmoq xatosi'}`);
  }
  if (!audio.length || audio.length > MAX_BYTES) throw new Error("fayl hajmi noto'g'ri");
  const text = await gemini.generate({
    contents: [{
      role: 'user',
      parts: [{ text: PROMPT }, { inline_data: { mime_type: voice.mime_type || 'audio/ogg', data: audio.toString('base64') } }],
    }],
    timeoutMs: 60000,
  });
  return /^\[bo['‘’`]?sh\]\.?$/i.test(text) ? '' : text.slice(0, MAX_TEXT);
}

module.exports = { transcribe, isEnabled: gemini.isEnabled, MAX_SECONDS };
