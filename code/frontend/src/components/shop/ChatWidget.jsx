/**
 * "Savol berish" oynasi (ochiq sahifalarda, pastki o'ng burchak). Savol adminlar Telegram'iga tushadi, javobi shu yerda chiqadi
 * (AI yoqilgan bo'lsa avval AI javob beradi, xodim to'g'rilashi mumkin).
 * Suhbat tokeni shu brauzerda (qd_chat). Oyna ochiq — har 4 s, yopiq — har 30 s tekshiriladi; tab ko'rinmasa — tekshirilmaydi.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../services/api';
import { useCustomer } from '../../context/CustomerContext';
import { formatDate } from '../../utils/format';
import { STORE } from '../../utils/store';

const SENDER = { ai: '🤖 AI yordamchi', admin: '👤 Do‘kon xodimi' };
const TOKEN_KEY = 'qd_chat';
const SEEN_KEY = 'qd_chat_seen';
const read = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const write = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* taqiqlangan */ } };

export default function ChatWidget() {
  const { customer, isLoading } = useCustomer();
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState(() => read(TOKEN_KEY));
  const [messages, setMessages] = useState([]);
  const [seen, setSeen] = useState(() => Number(read(SEEN_KEY)) || 0);
  const [form, setForm] = useState({ text: '', name: '', phone: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const tokenRef = useRef(token);
  const hadCustomer = useRef(false);

  const reset = useCallback(() => {
    tokenRef.current = '';
    write(TOKEN_KEY, '');
    write(SEEN_KEY, '');
    setToken('');
    setSeen(0);
    setMessages([]);
  }, []);

  // Akkauntdan chiqilsa suhbat ham shu brauzerdan olinadi (umumiy kompyuterda boshqalar o'qimasin)
  useEffect(() => {
    if (customer) hadCustomer.current = true;
    else if (hadCustomer.current) { hadCustomer.current = false; reset(); }
  }, [customer, reset]);

  useEffect(() => {
    if (!token) return undefined;
    const load = async () => {
      if (document.hidden) return;
      try {
        const r = await api.chat.poll(token);
        if (tokenRef.current !== token) return;
        // So'rov ketayotganda yuborilgan o'z xabarimiz yo'qolib qolmasin
        setMessages((prev) => {
          const last = r.messages.length ? r.messages[r.messages.length - 1].id : 0;
          return [...r.messages, ...prev.filter((m) => m.id > last)];
        });
      } catch (e) {
        if (e.status === 404 && tokenRef.current === token) reset();
      }
    };
    load();
    const timer = setInterval(load, open ? 4000 : 30000);
    document.addEventListener('visibilitychange', load);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', load); };
  }, [token, open, reset]);

  const lastAnswer = messages.reduce((id, m) => (m.sender !== 'customer' ? m.id : id), 0);
  const unread = messages.filter((m) => m.sender !== 'customer' && m.id > seen).length;

  useEffect(() => {
    if (open && lastAnswer > seen) {
      setSeen(lastAnswer);
      write(SEEN_KEY, String(lastAnswer));
    }
  }, [open, lastAnswer, seen]);

  useEffect(() => {
    if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [open, messages.length]);

  useEffect(() => {
    if (!open) return undefined;
    inputRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    if (busy || isLoading || !form.text.trim()) return;
    setBusy(true);
    setError('');
    const data = { text: form.text };
    if (!customer && !token) Object.assign(data, { name: form.name, phone: form.phone });
    try {
      let r;
      try {
        r = await api.chat.send(token ? { ...data, token } : data, Boolean(customer));
      } catch (err) {
        if (err.code !== 'CHAT_NOT_FOUND' || !token) throw err;
        reset(); // eski suhbat topilmadi — yangisini boshlaymiz
        r = await api.chat.send(data, Boolean(customer));
      }
      tokenRef.current = r.token;
      write(TOKEN_KEY, r.token);
      setToken(r.token);
      setMessages((prev) => (prev.some((m) => m.id === r.message.id) ? prev : [...prev, r.message]));
      setForm((f) => ({ ...f, text: '' }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  if (!open) {
    return (
      <button className="chat-fab" onClick={() => setOpen(true)} aria-label={unread ? `Savol berish, ${unread} ta yangi javob` : 'Savol berish'}>
        💬 <span>{unread ? 'Javob keldi' : 'Savol berish'}</span>
        {unread > 0 && <b className="chat-badge">{unread}</b>}
      </button>
    );
  }

  const last = messages[messages.length - 1];
  const waiting = last?.sender === 'customer';
  return (
    <section className="chat-box" role="dialog" aria-label="Savol berish">
      <div className="chat-head">
        <div><b>Savolingiz bormi?</b><div>AI yordamchi yoki do‘kon xodimi javob beradi</div></div>
        <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Yopish">✕</button>
      </div>
      <div className="chat-list" ref={listRef} aria-live="polite">
        <div className="chat-msg admin">Assalomu alaykum! Mahsulot, narx yoki buyurtma bo‘yicha savolingizni yozing.</div>
        {messages.map((m) => (
          <div key={m.id} className={`chat-msg ${m.sender} ${m.corrected ? 'corrected' : ''}`}>
            {SENDER[m.sender] && <b className="chat-from">{SENDER[m.sender]}</b>}
            <span className="chat-text">{m.text}</span>
            {m.corrected && <small>⚠️ Bu javob xato edi — xodim to‘g‘riladi, pastda o‘qing</small>}
            <time>{formatDate(m.created_at)}</time>
          </div>
        ))}
        {last?.sender === 'ai' && (
          <div className="chat-note">AI xato qilishi mumkin. Xodim ham ko‘radi va kerak bo‘lsa to‘g‘rilaydi.</div>
        )}
        {waiting && (
          <div className="chat-note">
            ✓ Savolingiz yuborildi. {customer ? 'Javob shu yerga va Telegram’ingizga keladi.' : 'Javob shu yerda chiqadi — keyinroq shu telefondan qayta kirib ko‘ring.'}
            {' '}Shoshilinch bo‘lsa: <a href={STORE.phoneHref}>{STORE.phone}</a>
          </div>
        )}
      </div>
      <form className="chat-form" onSubmit={submit}>
        {!customer && !token && (
          <div className="chat-who">
            <input value={form.name} onChange={set('name')} placeholder="Ismingiz (ixtiyoriy)" aria-label="Ismingiz" autoComplete="name" maxLength={100} />
            <input type="tel" value={form.phone} onChange={set('phone')} placeholder="Telefon (ixtiyoriy)" aria-label="Telefon" autoComplete="tel" maxLength={30} />
          </div>
        )}
        {error && <div className="form-error">{error}</div>}
        <div className="chat-send">
          <textarea ref={inputRef} rows={2} value={form.text} onChange={set('text')} placeholder="Savolingizni yozing…" aria-label="Savol" maxLength={1000}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) submit(e); }} />
          <button className="btn primary" disabled={busy || isLoading || !form.text.trim()}>{busy ? '…' : 'Yuborish'}</button>
        </div>
      </form>
    </section>
  );
}
