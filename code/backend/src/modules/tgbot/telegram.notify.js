/**
 * Buyurtma bildirishnomalari — shop modulining hodisalariga obuna (core/bus, tgbot/index.js ulaydi):
 *   shop.order_created        -> yangi buyurtma kartasi (+ holat tugmalari) va kam qoldiq ogohlantirishi
 *   shop.order_status_changed -> holat o'zgardi
 * Hodisa buyurtma bilan bitta tranzaksiyada saqlanadi, shu sababli server o'chib qolsa ham bildirishnoma yo'qolmaydi.
 * Handler'lar hech qachon throw qilmaydi: Telegram xatolari (avvalgidek) faqat log'ga, qayta yuborilmaydi —
 * adminlarga bir xil xabar ikki marta bormasin.
 */
const tg = require('./telegram.service');
const msg = require('./telegram.messages');

async function send(name, build) {
  try {
    if (!tg.isEnabled()) return;
    const result = build();
    if (result) await tg.notifyAdmins(result.text, result.opts);
  } catch (err) {
    tg.logError(`${name}: bildirishnoma xatosi: ${err && err.message}`);
  }
}

/** Yangi buyurtma: to'liq karta + holat tugmalari */
function notifyNewOrder(order) {
  return send('notifyNewOrder', () => ({
    text: msg.newOrderMessage(order),
    opts: { reply_markup: msg.statusKeyboard(order) },
  }));
}

/** Holat o'zgardi. opts.exceptChatId — tugmani bosgan admin chatiga takror yuborilmaydi; opts.actor — kim */
function notifyStatusChange(order, opts = {}) {
  return send('notifyStatusChange', () => ({
    text: msg.statusChangeMessage(order, opts.actor),
    opts: { exceptChatId: opts.exceptChatId },
  }));
}

/**
 * Kam qoldiq: faqat shu buyurtmada chegarani KESIB O'TGAN mahsulotlar (oldin > chegara, keyin <= chegara).
 * Allaqachon chegaradan past bo'lgan mahsulot keyingi buyurtmalarda qayta xabar bermaydi.
 * changes: [{ id, name, unit, before, after }]
 */
function notifyLowStock(changes) {
  return send('notifyLowStock', () => {
    const threshold = tg.config().lowStockThreshold;
    const crossed = (changes || []).filter((c) => c.before > threshold && c.after <= threshold);
    if (!crossed.length) return null;
    return { text: msg.lowStockMessage(crossed, threshold), opts: {} };
  });
}

/** bus — core/bus. Tartib muhim: yangi buyurtma kartasi kam qoldiq xabaridan oldin keladi */
function register(bus) {
  bus.subscribe('tgbot', 'newOrder', 'shop.order_created', (p) => notifyNewOrder(p.order));
  bus.subscribe('tgbot', 'lowStock', 'shop.order_created', (p) => notifyLowStock(p.stockChanges));
  bus.subscribe('tgbot', 'statusChange', 'shop.order_status_changed', (p) => notifyStatusChange(p.order, p.notify || {}));
}

module.exports = { notifyNewOrder, notifyStatusChange, notifyLowStock, register };
