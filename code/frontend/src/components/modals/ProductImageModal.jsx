/**
 * Panel: mahsulot rasmini yuklash / almashtirish / o'chirish (PRODUCT_UPDATE huquqi bilan).
 * Rasm yuborishdan oldin brauzerda kichraytiriladi (utils/resizeImage.js).
 */
import { useEffect, useRef, useState } from 'react';
import Modal from './Modal';
import { api, assetUrl } from '../../services/api';
import { resizeImage } from '../../utils/resizeImage';

const kb = (n) => `${Math.round(n / 1024)} KB`;

export default function ProductImageModal({ product, onClose, onSaved }) {
  const [current, setCurrent] = useState(product.image_url || null);
  const [preview, setPreview] = useState(null); // { url, blob, originalSize }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  async function pick(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const blob = await resizeImage(file);
      setPreview({ url: URL.createObjectURL(blob), blob, originalSize: file.size });
    } catch (err) {
      setError(err.message);
    }
  }

  async function save() {
    if (!preview) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.admin.setProductImage(product.id, preview.blob);
      setCurrent(res.image_url);
      setPreview(null);
      onSaved(res.image_url, 'Rasm saqlandi');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError('');
    try {
      await api.admin.removeProductImage(product.id);
      setCurrent(null);
      onSaved(null, 'Rasm o‘chirildi');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const shown = preview ? preview.url : assetUrl(current);

  return (
    <Modal title={`Rasm: ${product.name}`} onClose={onClose} width={480}>
      <div className="image-modal">
        <div className="image-box">
          {shown ? <img src={shown} alt={product.name} /> : <span className="dim">Rasm yo‘q</span>}
        </div>
        {preview && (
          <p className="dim small-text">
            Yangi rasm: {kb(preview.originalSize)} → {kb(preview.blob.size)} (kichraytirildi). Saqlash uchun «Saqlash» ni bosing.
          </p>
        )}
        {error && <div className="alert">{error}</div>}
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick} />
        <div className="image-actions">
          {current && !preview && (
            <button className="btn ghost danger-text" onClick={remove} disabled={busy}>O‘chirish</button>
          )}
          <button className="btn ghost" onClick={() => input.current.click()} disabled={busy}>
            {current || preview ? 'Boshqa rasm tanlash' : 'Rasm tanlash'}
          </button>
          {preview && (
            <button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Saqlanmoqda…' : 'Saqlash'}</button>
          )}
        </div>
      </div>
    </Modal>
  );
}
