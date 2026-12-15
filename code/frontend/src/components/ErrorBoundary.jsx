/**
 * Kutilmagan xato (sahifa chizilayotganda) bo'lsa butun sayt oq ekran bo'lib qolmasin:
 * mijozga tushunarli xabar va "Sahifani yangilash" tugmasi ko'rsatiladi, xato konsolga yoziladi.
 */
import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    // eslint-disable-next-line no-console
    console.error('Sahifada kutilmagan xato:', error, info && info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="state" role="alert" style={{ minHeight: '60vh', display: 'grid', placeContent: 'center', gap: 12 }}>
        <img src="/logo.svg" alt="" width="64" height="64" style={{ margin: '0 auto' }} />
        <h1>Nimadir xato ketdi</h1>
        <p>Sahifani yangilab ko'ring. Savatchangiz saqlanib qoladi.</p>
        <div>
          <button className="btn primary" onClick={() => window.location.reload()}>Sahifani yangilash</button>
        </div>
      </div>
    );
  }
}
