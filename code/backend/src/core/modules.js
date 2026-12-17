/**
 * MODULLAR RO'YXATI VA YUKLOVCHI
 *
 * Har modul — src/modules/<nom>/index.js:
 *   name        — papka nomi bilan bir xil
 *   dependsOn   — qaysi modullarning public API'sidan foydalanadi (require('../<nom>').api)
 *   tables      — modulga tegishli jadvallar (boshqa modul bu jadvallarga SQL yozmaydi)
 *   routes()    — [{ path, router, beforeRateLimit? }]
 *   api         — boshqa modullar uchun public API
 *   start()/stop() — fon vazifalari (server.js chaqiradi; testlarda chaqirilmaydi)
 *
 * Qoidalar `npm run check:boundaries` bilan tekshiriladi:
 *   - modul boshqa modulning faqat index.js iga murojaat qiladi va u dependsOn da yozilgan bo'lishi shart;
 *   - modul boshqa modul jadvallariga SQL yozmaydi;
 *   - hodisa nomi e'lon qiluvchi modul nomi bilan boshlanadi (shop.* faqat shop'dan).
 */
const ORDER = ['user', 'shop', 'chat', 'tgbot', 'ops'];

function loadModules() {
  const mods = ORDER.map((name) => {
    // eslint-disable-next-line global-require, import/no-dynamic-require
    const m = require(`../modules/${name}`);
    if (m.name !== name) throw new Error(`Modul nomi papka nomiga teng bo'lsin: ${name} != ${m.name}`);
    return m;
  });
  // Bog'liqlik tartibi: har modul o'zi bog'liq modullardan keyin turishi kerak
  mods.forEach((m, i) => {
    for (const dep of m.dependsOn) {
      const j = ORDER.indexOf(dep);
      if (j === -1) throw new Error(`"${m.name}" noma'lum modulga bog'liq: ${dep}`);
      if (j >= i) throw new Error(`"${m.name}" moduli "${dep}" dan keyin turishi kerak (core/modules.js ORDER)`);
    }
  });
  return mods;
}

module.exports = { ORDER, loadModules };
