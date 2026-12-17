// Savol-javob: suhbat brauzerdagi tasodifiy token bilan topiladi (bazada faqat hash'i)
const crypto = require('crypto');
const db = require('../../core/db');
const bus = require('../../core/bus');
const HttpError = require('../../core/httpError');

const MAX_QUESTION = 1000;
const MAX_ANSWER = 4096;
const MAX_WAITING = 10; // javob kelmaguncha ketma-ket shuncha xabar
const HISTORY = 100;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const PHONE_RE = /^\+?[\d\s()-]{7,30}$/;

const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');
const clean = (v) => (typeof v === 'string' ? v.trim() : '');
const notFound = () => new HttpError(404, 'Suhbat topilmadi', undefined, 'CHAT_NOT_FOUND');
// Mijozga admin ismi qaytarilmaydi
const publicMessage = (r) => ({ id: r.id, sender: r.sender, text: r.body, created_at: r.created_at, corrected: Boolean(r.corrected_at) });

function readQuestion(body) {
  const text = clean(body.text);
  const name = clean(body.name);
  const phone = clean(body.phone);
  const errors = {};
  if (!text) errors.text = 'Savolingizni yozing';
  else if (text.length > MAX_QUESTION) errors.text = `Savol ${MAX_QUESTION} ta belgidan oshmasin`;
  if (name.length > 100) errors.name = 'Ism 100 ta belgidan oshmasin';
  if (phone && !PHONE_RE.test(phone)) errors.phone = "Telefon raqami noto'g'ri";
  const first = Object.values(errors)[0];
  if (first) throw new HttpError(400, first, errors);
  return { text, name: name || null, phone: phone || null };
}

/** Mijoz savoli. customer — kirgan mijoz yoki null */
async function ask(body, customer) {
  const q = readQuestion(body);
  let token = body.token || null;
  if (token && !TOKEN_RE.test(String(token))) throw notFound();

  return db.withTransaction(async (client) => {
    let thread;
    if (token) {
      const { rows } = await client.query('SELECT * FROM chat_threads WHERE token_hash = $1 FOR UPDATE', [hash(token)]);
      [thread] = rows;
      // Boshqa akkauntga bog'langan suhbat davom ettirilmaydi
      if (!thread || (thread.customer_id && thread.customer_id !== (customer && customer.id))) throw notFound();
      const { rows: [w] } = await client.query(
        `SELECT COUNT(*)::int AS n FROM chat_messages WHERE thread_id = $1 AND sender = 'customer'
           AND id > COALESCE((SELECT MAX(id) FROM chat_messages WHERE thread_id = $1 AND sender <> 'customer'), 0)`, [thread.id]);
      if (w.n >= MAX_WAITING) throw new HttpError(429, 'Savollaringiz yuborilgan. Iltimos, javobni kuting', undefined, 'CHAT_WAIT');
    } else {
      token = crypto.randomBytes(32).toString('base64url');
      const { rows } = await client.query('INSERT INTO chat_threads (token_hash) VALUES ($1) RETURNING *', [hash(token)]);
      [thread] = rows;
    }
    const { rows: [saved] } = await client.query(
      `UPDATE chat_threads SET customer_id = COALESCE($2, customer_id), name = COALESCE($3, name), phone = COALESCE($4, phone)
       WHERE id = $1 RETURNING *`,
      [thread.id, customer ? customer.id : null, customer ? String(customer.fullName).slice(0, 100) : q.name, customer ? `+${customer.phone}` : q.phone]);
    const { rows: [message] } = await client.query(
      `INSERT INTO chat_messages (thread_id, sender, body) VALUES ($1, 'customer', $2) RETURNING *`, [thread.id, q.text]);
    await bus.publish(client, 'chat.question_asked', {
      threadId: thread.id, messageId: message.id, text: q.text, name: saved.name, phone: saved.phone, hasAccount: Boolean(saved.customer_id),
    });
    return { token, message: publicMessage(message) };
  });
}

/** Suhbatning oxirgi xabarlari, eskidan yangiga */
async function history(token) {
  if (!TOKEN_RE.test(String(token || ''))) throw notFound();
  const { rows: [thread] } = await db.query('SELECT id FROM chat_threads WHERE token_hash = $1', [hash(token)]);
  if (!thread) throw notFound();
  const { rows } = await db.query('SELECT * FROM chat_messages WHERE thread_id = $1 ORDER BY id DESC LIMIT $2', [thread.id, HISTORY]);
  return rows.reverse().map(publicMessage);
}

/** Admin javobi (Telegram). chatId + messageId — bir xabar ikki marta yozilmasligi uchun; correctsId — to'g'rilanayotgan AI javobi */
async function addAnswer({ threadId, text, author, chatId, messageId, correctsId = null }) {
  return db.withTransaction(async (client) => {
    const { rows: [thread] } = await client.query('SELECT id, customer_id FROM chat_threads WHERE id = $1 FOR UPDATE', [threadId]);
    if (!thread) return { status: 'not_found' };
    const body = clean(text).slice(0, MAX_ANSWER);
    const { rowCount } = await client.query(
      `INSERT INTO chat_messages (thread_id, sender, body, author, tg_chat_id, tg_message_id)
       VALUES ($1, 'admin', $2, $3, $4, $5) ON CONFLICT (tg_chat_id, tg_message_id) DO NOTHING`,
      [thread.id, body, String(author || '').slice(0, 200), chatId, messageId]);
    if (!rowCount) return { status: 'duplicate' };
    const fixed = correctsId ? await client.query(
      `UPDATE chat_messages SET corrected_at = NOW() WHERE id = $1 AND thread_id = $2 AND sender = 'ai'`, [correctsId, thread.id]) : null;
    await bus.publish(client, 'chat.answered', {
      threadId: thread.id, customerId: thread.customer_id, text: body, author, exceptChatId: chatId, corrected: Boolean(fixed && fixed.rowCount),
    });
    return { status: 'ok' };
  });
}

/** Oxirgi xabari mijozdan bo'lgan suhbatlar, eng uzoq kutgani birinchi */
async function unanswered(limit = 10) {
  const { rows } = await db.query(
    `SELECT * FROM (
       SELECT DISTINCT ON (m.thread_id) m.thread_id AS "threadId", m.sender, m.body AS text, m.created_at, t.name, t.phone
       FROM chat_messages m JOIN chat_threads t ON t.id = m.thread_id
       ORDER BY m.thread_id, m.id DESC) x
     WHERE sender = 'customer' ORDER BY created_at LIMIT $1`, [limit]);
  return rows;
}

/** Eng oxirgi savol (admin Reply qilmay ovoz yuborsa). Oxirgi javob AI'niki bo'lsa — correctsId bilan */
async function latestQuestion() {
  const { rows: [q] } = await db.query(
    `SELECT q.thread_id AS "threadId", q.body AS text,
            (SELECT CASE WHEN l.sender = 'ai' THEN l.id END FROM chat_messages l WHERE l.thread_id = q.thread_id ORDER BY l.id DESC LIMIT 1) AS "correctsId"
     FROM chat_messages q WHERE q.sender = 'customer' AND q.created_at > NOW() - INTERVAL '1 day' ORDER BY q.id DESC LIMIT 1`);
  return q || null;
}

/** Suhbatdagi oxirgi savol matni */
async function lastQuestionOf(threadId) {
  const { rows: [q] } = await db.query(
    `SELECT body FROM chat_messages WHERE thread_id = $1 AND sender = 'customer' ORDER BY id DESC LIMIT 1`, [threadId]);
  return q ? q.body : '';
}

module.exports = { ask, history, addAnswer, unanswered, latestQuestion, lastQuestionOf };
