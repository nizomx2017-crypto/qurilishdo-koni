# Arxitektura

Bu hujjat ilovaning asosiy qismlarini ko‘rsatadi.

- Frontend — mijoz uchun ochiq sayt va xodimlar paneli `/panel` (React + Vite, `code/frontend/`).
- Backend — katalog, buyurtma, xodimlar autentifikatsiyasi (username + parol, JWT) va huquqlar (RBAC) qoidalari (Node.js + Express REST API, `code/backend/`).
- Ma’lumotlar bazasi — kategoriya, mahsulot, buyurtma, xodim, role, huquq va sessiya ma’lumotlari (PostgreSQL, `code/database/`).

Frontend backend bilan faqat REST API (JSON) orqali ulanadi. Texnologiyalar bo‘yicha qaror: [08-texnologik-qarorlar.md](08-texnologik-qarorlar.md).

## Backend modullari

Backend — **modulli monolit**: bitta server va bitta baza, lekin kod mustaqil modullarga bo‘lingan. Modul boshqa modulning
ichki fayllariga va jadvallariga tegmaydi, faqat uning public API’si (`require('../<modul>').api`) yoki hodisalar orqali
gaplashadi. Bu qoidalarni `npm run check:boundaries` tekshiradi (testlar ham ishga tushiradi).

| Modul | Vazifasi | Jadvallari | Bog‘liq |
|---|---|---|---|
| `user` | xodimlar, auth (JWT + refresh), rollar va access’lar, captcha, kirish jurnali; mijoz akkauntlari (Telegram orqali kirish) | users, roles, pages, accesses, role_accesses, refresh_tokens, captchas, login_attempts, customers, customer_sessions, customer_login_requests | — |
| `shop` | katalog, mahsulot rasmlari, mijoz savatchasi, mijoz buyurtmasi, «Mening buyurtmalarim», panel CRUD va buyurtmalar, statistika | categories, products, product_images, customer_cart_items, cart_items (eski, ishlatilmaydi), orders, order_items | user |
| `tgbot` | Telegram bot: bildirishnomalar (adminlarga va mijozga), buyruqlar, tugmalar, hisobotlar, mijozning kirishi | telegram_state | user, shop |
| `ops` | `/api/health`, hodisalar navbati nazorati (`/api/ops/outbox`) | event_outbox | user |

Umumiy qism `src/core/`: baza ulanishi, sozlamalar, xatolar, rate-limit, validatsiya, modullar ro‘yxati
(`modules.js`) va hodisalar navbati (`bus.js`). API manzillari modullarga bo‘lishdan oldingidek qolgan.

## Hodisalar (transactional outbox)

Modul boshqa modulni to‘g‘ridan-to‘g‘ri chaqirish o‘rniga hodisa e’lon qiladi. Masalan, buyurtma yozilganda shop moduli
`shop.order_created` hodisasini **o‘sha tranzaksiyada** `event_outbox` jadvaliga yozadi, tgbot esa uni fonda o‘qib
adminlarga xabar yuboradi. Buyurtma saqlansa — hodisa ham saqlanadi: server shu soniyada o‘chib qolsa ham, qayta
ishga tushganda bildirishnoma yuboriladi.

| Hodisa | Kim e’lon qiladi | Kim tinglaydi |
|---|---|---|
| `shop.order_created` | shop (buyurtma) | tgbot — adminlarga yangi buyurtma kartasi, kam qoldiq; mijozga «qabul qilindi» (akkaunt bilan bo‘lsa) |
| `shop.order_status_changed` | shop (panel yoki Telegram tugmasi) | tgbot — adminlarga holat o‘zgargani; mijozga «tasdiqlandi / yo‘lga chiqdi / …» |
| `user.customer_verified` | user (mijoz raqami Telegram orqali tasdiqlandi) | shop — shu raqamli akkauntsiz buyurtmalarni akkauntga bog‘laydi |

Yetkazib bo‘lmagan hodisa (handler xato bersa) qayta urinib ko‘riladi, 8 marta muvaffaqiyatsiz bo‘lsa — `dead`.
Ularni admin `GET /api/ops/outbox?status=dead` da ko‘radi va `POST /api/ops/outbox/:id/retry` bilan qayta yuboradi.

## Yangi modul qo‘shish

1. `src/modules/<nom>/index.js`: `name`, `dependsOn`, `tables`, `routes()`, `api`, kerak bo‘lsa `start()`/`stop()`.
2. `src/core/modules.js` dagi `ORDER` ro‘yxatiga qo‘shish (bog‘liq modullaridan keyin).
3. Jadvallar — yangi migratsiya fayli `code/database/migrations/00N_*.sql`.
4. `npm run check:boundaries && npm test`.
