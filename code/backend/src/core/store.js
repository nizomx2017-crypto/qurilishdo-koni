// Do'kon aloqa ma'lumoti (frontend'dagi utils/store.js bilan bir xil). Yetkazib berish yo'q — mijoz o'zi olib ketadi.
const STORE = {
  address: "Qarshi shahri, G'ofur G'ulom mahallasi, Tamaraxonim ko'chasi, 8-uy",
  phone: '+998 90 722 78 18',
  phoneOwner: 'bosh direktor',
};

// orders.address (NOT NULL): mijozdan manzil so'ralmaganda shu yoziladi
const PICKUP_LABEL = "O'zi olib ketadi (ofisdan)";

module.exports = { STORE, PICKUP_LABEL };
