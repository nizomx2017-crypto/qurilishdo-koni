/**
 * Mijozning kirishi — faqat Telegram orqali (parol va SMS yo'q):
 *  1) "Telegram orqali kirish" -> server bir martalik kirish so'rovini beradi;
 *  2) t.me/<bot>?start=login_<token> ochiladi: botda raqam yuboriladi (birinchi marta) yoki "Kirishni tasdiqlash";
 *  3) bu sahifa har 2 soniyada holatni so'raydi va tasdiqlangach o'zi kiradi.
 * Akkaunt ixtiyoriy — akkauntsiz ham buyurtma berish mumkin. Xodimlar uchun alohida kirish: /panel/login.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { useCustomer } from '../context/CustomerContext';
import { useToast } from '../context/ToastContext';
import { AuthCard } from '../components/forms/AuthForm';

const POLL_MS = 2000;

export default function CustomerLoginPage() {
  const { customer, isLoading, finishLogin } = useCustomer();
  const notify = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const backTo = location.state?.from || '/buyurtmalarim';

  const [bot, setBot] = useState(undefined); // undefined — yuklanmoqda, null — Telegram o'chiq
  const [link, setLink] = useState('');
  const [phase, setPhase] = useState('idle'); // idle | starting | waiting | opened | expired
  const [error, setError] = useState('');
  const timer = useRef(null);
  const active = useRef(true);

  useEffect(() => {
    active.current = true;
    api.customer.telegramInfo()
      .then((r) => setBot(r.enabled ? r.botUsername : null))
      .catch(() => setBot(null));
    return () => {
      active.current = false;
      clearTimeout(timer.current);
    };
  }, []);

  const pollLoop = useCallback((loginToken) => {
    const tick = async () => {
      if (!active.current) return;
      try {
        const r = await api.customer.pollLogin(loginToken);
        if (!active.current) return;
        if (r.status === 'confirmed') {
          finishLogin(r);
          notify(`Xush kelibsiz, ${r.customer.fullName}!`);
          navigate(backTo, { replace: true });
          return;
        }
        if (r.started) setPhase('opened');
      } catch (e) {
        if (!active.current) return;
        if (e.status === 410 || e.status === 400) {
          setPhase('expired');
          return;
        }
        // Tarmoq uzilishi va h.k. — biroz kutib qayta urinamiz
      }
      timer.current = setTimeout(tick, POLL_MS);
    };
    timer.current = setTimeout(tick, POLL_MS);
  }, [finishLogin, navigate, notify, backTo]);

  async function start() {
    if (!bot) return;
    clearTimeout(timer.current);
    setError('');
    setPhase('starting');
    // Oynani DARHOL ochamiz (await'dan keyin brauzer popup'ni bloklashi mumkin), manzilini keyin beramiz
    const win = window.open('about:blank', '_blank');
    if (win) win.opener = null;
    try {
      const { loginToken } = await api.customer.startLogin();
      const url = `https://t.me/${bot}?start=login_${loginToken}`;
      setLink(url);
      if (win) win.location.href = url;
      setPhase('waiting');
      pollLoop(loginToken);
    } catch (e) {
      if (win) win.close();
      setError(e.message);
      setPhase('idle');
    }
  }

  if (isLoading) return <div className="state">Yuklanmoqda…</div>;
  if (customer) return <Navigate to={backTo} replace />;

  const footer = (
    <>
      Akkauntsiz ham buyurtma berish mumkin — <Link to="/savatcha">savatchaga o‘tish</Link>.
      <br />
      Xodimmisiz? <Link to="/panel/login">Panelga kirish</Link>
    </>
  );

  return (
    <AuthCard title="Kirish" footer={footer}>
      <p className="dim">
        Parol kerak emas. Telegram orqali kiring — buyurtmalaringiz tarixini ko‘rasiz, keyingi buyurtmada
        ism va telefon o‘zi to‘ladi.
      </p>

      {bot === undefined && <div className="state">Yuklanmoqda…</div>}
      {bot === null && (
        <div className="alert warn">Telegram orqali kirish hozircha ishlamayapti. Keyinroq urinib ko‘ring.</div>
      )}
      {error && <div className="alert">{error}</div>}

      {bot && (phase === 'idle' || phase === 'starting' || phase === 'expired') && (
        <>
          {phase === 'expired' && <div className="alert warn">Kirish havolasi eskirdi. Qaytadan bosing.</div>}
          <button className="btn primary block tg-btn" onClick={start} disabled={phase === 'starting'}>
            {phase === 'starting' ? 'Ochilmoqda…' : '✈️ Telegram orqali kirish'}
          </button>
        </>
      )}

      {bot && (phase === 'waiting' || phase === 'opened') && (
        <div className="tg-wait">
          <div className="spinner" aria-hidden="true" />
          {phase === 'waiting' ? (
            <p>Telegram’da <b>@{bot}</b> ochildi. <b>«Start»</b> ni bosing.</p>
          ) : (
            <p>Botda <b>«📱 Raqamni yuborish»</b> yoki <b>«✅ Kirishni tasdiqlash»</b> ni bosing.</p>
          )}
          <p className="dim small-text">Tasdiqlaganingizdan keyin bu sahifa o‘zi davom etadi.</p>
          <a className="btn ghost block" href={link} target="_blank" rel="noopener noreferrer">
            Telegram ochilmadimi? Shu yerni bosing
          </a>
        </div>
      )}
    </AuthCard>
  );
}
