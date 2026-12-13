/**
 * Mahsulot rasmlari:
 *   GET    /api/products/:id/image          ochiq. Umumiy rate-limit'dan OLDIN ulanadi: katalog sahifasida
 *                                           bir vaqtda 12+ rasm so'raladi, limitga urilmasin. ?v=<hash> bilan
 *                                           1 yil keshlanadi (rasm almashsa hash ham, manzil ham o'zgaradi).
 *   PUT    /api/admin/products/:id/image    PRODUCT_UPDATE. Tana — rasmning o'zi (Content-Type: image/jpeg|png|webp), 2 MB gacha
 *   DELETE /api/admin/products/:id/image    PRODUCT_UPDATE
 */
const express = require('express');
const images = require('./images.service');
const HttpError = require('../../core/httpError');
const { wrap, idOf } = require('../../core/routeHelpers');
const { authenticate, requireAccess } = require('../user').api;

// ---------------------------------------------------------------- ochiq
const publicRouter = express.Router();
publicRouter.get('/:id/image', wrap(async (req, res) => {
  const img = await images.getImage(idOf(req));
  if (!img) throw new HttpError(404, 'Rasm topilmadi');
  const etag = `"${img.sha256.slice(0, 32)}"`;
  res.set({
    'Content-Type': img.mime,
    'Content-Length': String(img.size),
    ETag: etag,
    'Cache-Control': req.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  });
  if (req.get('if-none-match') === etag) return res.status(304).end();
  return res.end(img.data);
}));

// ---------------------------------------------------------------- panel
// Huquq faqat SHU marshrutlarda tekshiriladi (router.use emas!): bu router /api/admin/products ga ulangan,
// router.use bo'lsa ro'yxat (GET /api/admin/products) ham PRODUCT_UPDATE talab qilib qolardi.
const adminRouter = express.Router();
const canEdit = [authenticate, requireAccess('PRODUCT_UPDATE')];

adminRouter.put(
  '/:id/image',
  ...canEdit,
  express.raw({ type: images.MIME_TYPES, limit: images.MAX_BYTES }),
  wrap(async (req, res) => {
    res.json(await images.setImage(idOf(req), Buffer.isBuffer(req.body) ? req.body : null));
  })
);

adminRouter.delete('/:id/image', ...canEdit, wrap(async (req, res) => {
  res.json(await images.removeImage(idOf(req)));
}));

module.exports = { publicRouter, adminRouter };
