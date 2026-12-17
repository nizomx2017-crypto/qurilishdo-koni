/**
 * SHOP moduli — katalog (kategoriya, mahsulot), mijoz buyurtmasi (akkauntsiz yoki akkaunt bilan),
 * "Mening buyurtmalarim", panel CRUD va buyurtmalar.
 *
 * Marshrutlar:  /api/categories, /api/products  (catalog.routes.js, ochiq)
 *               /api/orders                     (orders.routes.js: ochiq + captcha yoki mijoz tokeni; /my — mijoz)
 *               /api/admin/*                    (admin.routes.js, xodimlar)
 *               /api/products/:id/image, /api/admin/products/:id/image  (images.routes.js — mahsulot rasmlari)
 *               /api/cart                       (cart.routes.js — kirgan mijozning savatchasi, hamma qurilmada bir xil)
 * Jadvallar:    categories, products, cart_items, orders, order_items
 * Bog'liq:      user (authenticate, access tekshiruvi, captcha, mijoz tokeni)
 * Tinglaydi:    user.customer_verified -> shu telefon bilan berilgan akkauntsiz buyurtmalarni akkauntga bog'laydi
 *
 * Public API (require('../shop').api):
 *   orders.changeStatus(id, status, { notify })   — holat o'zgartirishning YAGONA yo'li (o'tish qoidalari, qoldiq)
 *   orders.findById, orders.recent, orders.listByStatus, orders.search
 *   stats.periodStats, stats.topProducts, stats.lowStockProducts
 *   listForAssistant() — sotuvdagi mahsulotlar: nomi, narxi, birligi, bor/yo'q (AI yordamchi uchun)
 *   STATUSES, TRANSITIONS, STATUS_LABELS
 *
 * E'lon qiladigan hodisalar (core/bus):
 *   shop.order_created         { order, stockChanges: [{ id, name, unit, before, after }] }
 *   shop.order_status_changed  { order, notify: { exceptChatId?, actor? } }
 */
const bus = require('../../core/bus');
const orders = require('./orders.service');
const catalog = require('./catalog.service');
const stats = require('./stats.service');
const { STATUSES, TRANSITIONS, STATUS_LABELS } = require('./orders.constants');

// Idempotent: faqat hali bog'lanmagan buyurtmalar o'zgaradi
bus.subscribe('shop', 'linkGuestOrders', 'user.customer_verified', (p) => orders.linkGuestOrders(p.customerId, p.phone));

module.exports = {
  name: 'shop',
  dependsOn: ['user'],
  tables: ['categories', 'products', 'cart_items', 'customer_cart_items', 'orders', 'order_items', 'product_images'],

  routes: () => [
    // Rasm: umumiy rate-limit'dan oldin (katalogda bir sahifada 12+ rasm)
    { path: '/api/products', router: require('./images.routes').publicRouter, beforeRateLimit: true },
    { path: '/api', router: require('./catalog.routes') },
    { path: '/api/orders', router: require('./orders.routes') },
    { path: '/api/cart', router: require('./cart.routes') },
    // Umumiy CRUD (/api/admin/:resource/:id) dan OLDIN
    { path: '/api/admin/products', router: require('./images.routes').adminRouter },
    { path: '/api/admin', router: require('./admin.routes') },
  ],

  api: {
    orders: {
      changeStatus: orders.changeStatus,
      findById: orders.findById,
      recent: orders.recent,
      listByStatus: orders.listByStatus,
      search: orders.search,
    },
    listForAssistant: catalog.listForAssistant,
    stats,
    STATUSES,
    TRANSITIONS,
    STATUS_LABELS,
  },
};
