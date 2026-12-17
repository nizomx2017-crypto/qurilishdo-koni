/**
 * "Mening buyurtmalarim" — Telegram orqali kirgan mijoz uchun. Kirmagan bo'lsa — /kirish ga.
 * Shu telefon raqami bilan avval akkauntsiz berilgan buyurtmalar ham shu yerda (raqam Telegram orqali tasdiqlangan).
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { api } from '../services/api';
import { useCustomer } from '../context/CustomerContext';
import { formatDate, formatMoney, formatPhone } from '../utils/format';
import StatusBadge from '../components/shop/StatusBadge';
import PickupInfo from '../components/shop/PickupInfo';
import OrderItems from '../components/shop/OrderItems';

const PAGE = 10;

export default function MyOrdersPage() {
  const { customer, isLoading, logout } = useCustomer();
  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (offset) => {
    setLoading(true);
    setError('');
    try {
      const r = await api.customer.orders({ limit: PAGE, offset });
      setOrders((prev) => (offset ? [...prev, ...r.data] : r.data));
      setTotal(r.total);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (customer) load(0);
  }, [customer, load]);

  if (isLoading) return <div className="state">Yuklanmoqda…</div>;
  if (!customer) return <Navigate to="/kirish" replace state={{ from: '/buyurtmalarim' }} />;

  return (
    <div className="my-orders">
      <div className="account-head card">
        <div>
          <div className="account-name">{customer.fullName}</div>
          <div className="dim">{formatPhone(customer.phone)}</div>
        </div>
        <button className="btn ghost small" onClick={logout}>Chiqish</button>
      </div>

      <h1>Mening buyurtmalarim</h1>
      {error && <div className="alert">{error}</div>}
      {!loading && !error && !orders.length && (
        <div className="state card">
          <p>Hali buyurtma yo‘q.</p>
          <Link to="/" className="btn primary">Katalogga o‘tish</Link>
        </div>
      )}

      {orders.map((o, i) => (
        <details key={o.id} className="card order" open={i === 0}>
          <summary className="order-head">
            <span className="order-id">№{o.id}</span>
            <span className="dim">{formatDate(o.created_at)}</span>
            <StatusBadge value={o.status} />
            <b className="order-sum">{formatMoney(o.total_amount)}</b>
          </summary>
          <div className="order-body">
            <div className="order-meta">
              <div><span className="dim">Qabul qiluvchi:</span> {o.customer_name}, {o.phone}</div>
              <div><span className="dim">Olish:</span> {o.address}</div>
              {o.note && <div><span className="dim">Izoh:</span> {o.note}</div>}
            </div>
            {!['delivered', 'cancelled'].includes(o.status) && <PickupInfo />}
            <OrderItems order={o} />
          </div>
        </details>
      ))}

      {orders.length < total && (
        <button className="btn ghost block" disabled={loading} onClick={() => load(orders.length)}>
          {loading ? 'Yuklanmoqda…' : 'Yana ko‘rsatish'}
        </button>
      )}
      {loading && !orders.length && <div className="state">Yuklanmoqda…</div>}
    </div>
  );
}
