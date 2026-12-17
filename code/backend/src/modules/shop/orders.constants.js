// Buyurtma holatlari — orders.service va Telegram bot uchun umumiy (aylanma require bo'lmasligi uchun alohida fayl)

const STATUSES = ['new', 'confirmed', 'shipped', 'delivered', 'cancelled'];

// Qaysi holatdan qaysi holatga o'tish mumkin
const TRANSITIONS = {
  new:       ['confirmed', 'cancelled'],
  confirmed: ['shipped', 'cancelled'],
  shipped:   ['delivered', 'cancelled'],
  delivered: [],
  cancelled: [],
};

// Holatlarning o'zbekcha nomi (frontend'dagi VALUE_LABELS bilan bir xil)
const STATUS_LABELS = {
  new: 'Yangi',
  confirmed: 'Tasdiqlangan',
  shipped: 'Tayyor',
  delivered: 'Topshirildi',
  cancelled: 'Bekor qilingan',
};

module.exports = { STATUSES, TRANSITIONS, STATUS_LABELS };
