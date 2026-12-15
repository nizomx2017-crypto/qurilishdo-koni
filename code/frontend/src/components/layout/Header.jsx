// Ochiq qism sarlavhasi: logotip, katalog, savatcha soni; mijoz kirgan bo'lsa — "Buyurtmalarim",
// aks holda "Kirish" (Telegram orqali); xodim kirgan bo'lsa — "Panelga o'tish". Mobil ekranda ☰ orqali ochiladi.
import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useCustomer } from '../../context/CustomerContext';

export default function Header() {
  const { user } = useAuth();
  const { count } = useCart();
  const { customer } = useCustomer();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <header className="header">
      <div className="header-inner">
        <Link to="/" className="brand">
          <img className="brand-logo" src="/logo.svg" alt="Qurilishdo‘koni logotipi" />
          <span>
            <span className="brand-name">Qurilishdo‘koni</span>
            <span className="brand-sub">qurilish materiallari</span>
          </span>
        </Link>

        <button className="icon-btn menu-btn" onClick={() => setOpen((o) => !o)} aria-label="Menyu" aria-expanded={open}>
          ☰
        </button>

        <nav className={`nav ${open ? 'is-open' : ''}`}>
          <NavLink to="/" end>Katalog</NavLink>
          <NavLink to="/savatcha">
            Savatcha {count > 0 && <span className="pill">{count}</span>}
          </NavLink>
          {customer && <NavLink to="/buyurtmalarim">Buyurtmalarim</NavLink>}
          <span className="nav-sep" />
          {user && <Link to="/panel" className="btn primary small">Panelga o‘tish</Link>}
          {!customer && !user && <Link to="/kirish" className="btn ghost small">Kirish</Link>}
          {customer && <span className="nav-user" title={customer.fullName}>👤 {customer.fullName.split(' ')[0]}</span>}
        </nav>
      </div>
    </header>
  );
}
