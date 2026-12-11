/**
 * Buyurtma bildirishnomalari. orders.service ularni tranzaksiya COMMIT bo'lgandan KEYIN, await qilmasdan chaqiradi.
 * Hech qachon throw qilmaydi: xatolar (shu jumladan matn tuzishdagi) faqat log'ga.
 */
const tg = require('./telegram.service');
const msg = require('./telegram.messages');

function fireAndForget(name, build) {
  try {
    if (!tg.isEnabled()) return;
    const result = build();
    if (result) Promise.resolve(tg.notifyAdmins(result.text, result.opts)).catch(() => {});
  } catch (err) {
    tg.logError(`${name}: bildirishnoma tayyorlashda xato: ${err && err.message}`);
  }
}

/** Yangi buyurtma: to'liq karta + holat tugmalari */
function notifyNewOrder(order) {
  fireAndForget('notifyNewOrder', () => ({
    text: msg.newOrderMessage(order),
    opts: { reply_markup: msg.statusKeyboard(order) },
  }));
}

/** Holat o'zgardi. opts.exceptChatId — tugmani bosgan admin chatiga takror yuborilmaydi; opts.actor — kim */
function notifyStatusChange(order, opts = {}) {
  fireAndForget('notifyStatusChange', () => ({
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
  fireAndForget('notifyLowStock', () => {
    const threshold = tg.config().lowStockThreshold;
    const crossed = (changes || []).filter((c) => c.before > threshold && c.after <= threshold);
    if (!crossed.length) return null;
    return { text: msg.lowStockMessage(crossed, threshold), opts: {} };
  });
}

module.exports = { notifyNewOrder, notifyStatusChange, notifyLowStock };
