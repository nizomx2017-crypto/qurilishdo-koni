/**
 * Rasmni yuklashdan OLDIN brauzerning o'zida kichraytiradi: eng uzun tomoni MAX_SIDE gacha,
 * WebP (brauzer qo'llamasa — JPEG) formatida. Telefon rasmi (4–8 MB) odatda 100–300 KB bo'ladi.
 * -> Blob ('image/webp' yoki 'image/jpeg')
 */
const MAX_SIDE = 1200;
const QUALITY = 0.85;
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Rasmni ochib bo\'lmadi. JPEG, PNG yoki WebP tanlang')); };
    img.src = url;
  });
}

const toBlob = (canvas, type) => new Promise((resolve) => canvas.toBlob(resolve, type, QUALITY));

export async function resizeImage(file) {
  if (!file || !/^image\//.test(file.type)) throw new Error('Rasm fayli tanlang (JPEG, PNG yoki WebP)');
  const img = await loadImage(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // shaffof PNG -> JPEG bo'lsa qora fon chiqmasin
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  let blob = await toBlob(canvas, 'image/webp');
  if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg');
  if (!blob) throw new Error('Rasmni tayyorlab bo\'lmadi');
  if (blob.size > MAX_UPLOAD_BYTES) throw new Error('Rasm juda katta — boshqasini tanlang');
  return blob;
}
