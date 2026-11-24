// Xodimning kirish ma'lumotlari (doimiy parol) — saqlangandan keyin nusxa olish uchun.
// Server parolni saqlamaydi (faqat hash) va qaytarmaydi: bu oyna yopilgach uni qayta ko'rib bo'lmaydi.
import { useState } from 'react';
import Modal from './Modal';

export default function CredentialsModal({ user, password, title = 'Kirish ma‘lumotlari', onClose }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`Username: ${user.username}\nParol: ${password}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Modal title={title} onClose={onClose} width={460}>
      <div className="modal-body">
        <p><b>{user.fullName}</b> — username: <code>{user.username}</code></p>
        <div className="code-box" aria-label="Parol">{password}</div>
        <div className="alert warn">
          Bu parol doimiy — xodim shu parol bilan har doim kiradi. Uni xodimga xavfsiz yo‘l bilan bering.
          Oyna yopilgach parolni qayta ko‘rib bo‘lmaydi; yo‘qolsa — “Parolni o‘zgartirish”.
        </div>
      </div>
      <div className="modal-foot">
        <button type="button" className="btn ghost" onClick={copy}>{copied ? 'Nusxa olindi ✓' : 'Nusxa olish'}</button>
        <button type="button" className="btn primary" onClick={onClose}>Yopish</button>
      </div>
    </Modal>
  );
}
