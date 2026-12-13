/**
 * Savatcha: [{ product_id, quantity }]. Narx va qoldiq bu yerda saqlanmaydi: savatcha sahifasi ularni har safar
 * serverdan oladi, buyurtmada esa server o'zi qayta hisoblaydi.
 *
 *  - Akkauntsiz: brauzerda (localStorage) — faqat shu qurilma/brauzerda.
 *  - Telegram orqali kirgan mijoz: SERVERDA (/api/cart) — telefon va kompyuterda bir xil, brauzer tozalansa ham qoladi.
 *      * kirishda akkauntsiz savatcha serverdagisiga qo'shiladi (merge; bir xil mahsulotda kattaroq miqdor);
 *      * har o'zgarish ~0.4 soniyadan keyin serverga yoziladi; oyna fokusga qaytsa — serverdan yangilanadi
 *        (boshqa qurilmadagi o'zgarishlar ko'rinadi);
 *      * chiqishda bu brauzerdagi nusxa tozalanadi (umumiy kompyuterda keyingi odam ko'rmasin).
 *    Brauzerdagi nusxa "kimniki" belgisi bilan saqlanadi (qd_cart_owner): sahifa yangilanganda mijozning o'z nusxasi
 *    akkauntsiz savatcha deb qayta birlashtirilmaydi (aks holda boshqa qurilmada kamaytirilgan miqdor qaytib qolardi).
 * Boshqa tablar bilan sinxron.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../services/api';
import { useCustomer } from './CustomerContext';

const KEY = 'qd_cart';
const OWNER_KEY = 'qd_cart_owner';
const MAX_LINES = 50;
const MAX_QTY = 10000;
const SAVE_DELAY_MS = 400;
const CartContext = createContext(null);

function clean(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((it) => it && Number.isInteger(it.product_id) && it.product_id > 0
      && Number.isInteger(it.quantity) && it.quantity > 0)
    .map((it) => ({ product_id: it.product_id, quantity: Math.min(it.quantity, MAX_QTY) }))
    .slice(0, MAX_LINES);
}

function readCart() {
  try {
    return clean(JSON.parse(localStorage.getItem(KEY) || '[]'));
  } catch {
    return [];
  }
}

const readOwner = () => {
  try { return localStorage.getItem(OWNER_KEY) || ''; } catch { return ''; }
};

function writeLocal(items, owner) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
    if (owner) localStorage.setItem(OWNER_KEY, String(owner));
    else localStorage.removeItem(OWNER_KEY);
  } catch { /* saqlab bo'lmadi */ }
}

export function CartProvider({ children }) {
  const { customer, isLoading } = useCustomer();
  const customerId = customer ? customer.id : null;
  const [items, setItems] = useState(readCart);
  const [synced, setSynced] = useState(false); // server savatchasi yuklandimi (kirgan mijoz uchun)
  const saveTimer = useRef(null);
  const pendingSave = useRef(false);
  const prevCustomer = useRef(null);

  // 1) Mijoz kirdi / chiqdi
  useEffect(() => {
    if (isLoading) return undefined;
    const prev = prevCustomer.current;
    prevCustomer.current = customerId;

    if (!customerId) {
      setSynced(false);
      if (prev) { // chiqdi: bu brauzerdagi nusxa tozalanadi
        clearTimeout(saveTimer.current);
        pendingSave.current = false;
        setItems([]);
        writeLocal([], null);
      }
      return undefined;
    }

    let cancelled = false;
    const local = readCart();
    const guestItems = readOwner() === String(customerId) ? [] : local; // o'z nusxasi — birlashtirilmaydi
    const load = guestItems.length ? api.cart.merge(guestItems) : api.cart.get();
    load
      .then((res) => {
        if (cancelled) return;
        setItems(clean(res.items));
        setSynced(true);
      })
      .catch(() => { if (!cancelled) setSynced(false); }); // tarmoq xatosi: brauzerdagi nusxa bilan davom etamiz
    return () => { cancelled = true; };
  }, [customerId, isLoading]);

  // 2) Brauzerga yozish (har doim) va kirgan mijoz bo'lsa — serverga (kechiktirib)
  useEffect(() => {
    writeLocal(items, customerId && synced ? customerId : null);
    if (!customerId || !synced) return;
    pendingSave.current = true;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      api.cart.replace(items)
        .catch(() => { /* keyingi o'zgarish yoki fokusda qayta urinadi */ })
        .finally(() => { pendingSave.current = false; });
    }, SAVE_DELAY_MS);
  }, [items, customerId, synced]);

  // 3) Oyna fokusga qaytsa — boshqa qurilmadagi o'zgarishlarni olamiz (yozilmagan o'zgarish bo'lmasa)
  useEffect(() => {
    if (!customerId || !synced) return undefined;
    const refresh = () => {
      if (pendingSave.current || document.visibilityState === 'hidden') return;
      api.cart.get().then((res) => { if (!pendingSave.current) setItems(clean(res.items)); }).catch(() => {});
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [customerId, synced]);

  // 4) Boshqa tablar
  useEffect(() => {
    const onStorage = (e) => { if (e.key === KEY) setItems(readCart()); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  /** Qo'shadi; max berilsa (qoldiq) undan oshirmaydi */
  const add = useCallback((productId, qty = 1, max = MAX_QTY) => {
    setItems((list) => {
      const found = list.find((it) => it.product_id === productId);
      const limit = Math.min(max, MAX_QTY);
      if (found) {
        const quantity = Math.min(found.quantity + qty, limit);
        return list.map((it) => (it.product_id === productId ? { ...it, quantity } : it));
      }
      if (list.length >= MAX_LINES) return list;
      return [...list, { product_id: productId, quantity: Math.min(qty, limit) }];
    });
  }, []);

  const setQuantity = useCallback((productId, qty) => {
    const q = Math.max(1, Math.min(MAX_QTY, Math.floor(qty)));
    setItems((list) => list.map((it) => (it.product_id === productId ? { ...it, quantity: q } : it)));
  }, []);

  const remove = useCallback((productId) => {
    setItems((list) => list.filter((it) => it.product_id !== productId));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const value = useMemo(() => ({
    items,
    count: items.reduce((sum, it) => sum + it.quantity, 0),
    synced: Boolean(customerId && synced), // true — savatcha akkauntda saqlanmoqda
    add,
    setQuantity,
    remove,
    clear,
  }), [items, customerId, synced, add, setQuantity, remove, clear]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export const useCart = () => useContext(CartContext);
