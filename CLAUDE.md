# Claude Code ko‘rsatmalari

## Yangi suhbat boshida

Loyiha bilan ishlashni boshlashdan oldin repository holatini va asosiy hujjatlarni tekshiring. Har bir yangi suhbat boshida foydalanuvchiga o‘zbek tilida qisqa loyiha hisoboti bering. Hisobotda quyidagilar bo‘lsin:

- loyiha maqsadi va MVPning asosiy imkoniyatlari;
- hozirgi bosqich hamda kod va konfiguratsiyaning amaldagi holati;
- tasdiqlangan va hali tanlanmagan texnologiyalar;
- keyingi mantiqiy qadam.

Hisobotni README yoki eski xulosaga ko‘r-ko‘rona tayanib bermang: ishchi daraxtni va tegishli hujjatlarni tekshiring. O‘zgarishlar bo‘lsa, ularni amaldagi holat sifatida aks ettiring. Hisobotdan so‘ng foydalanuvchining vazifasini kuting, so‘rov bo‘lmasa o‘zgarish kiritmang.

## Loyiha bilan ishlash

- Loyiha maqsadi, MVP chegarasi va foydalanuvchi huquqlari bo‘yicha tasdiqlangan ma’lumotlarni `docs/umumiy/` ichidagi hujjatlardan tekshiring.
- Texnologiyalar hali tanlanmagan bo‘lsa, taxminni tasdiqlangan qaror sifatida ko‘rsatmang.
- Faqat so‘ralgan doirada o‘zgarish qiling va bevosita tegishli hujjatlarni yangilang.
- Tegishli tekshiruv yoki testlarni bajaring; bajarilmagan tekshiruvlar va qolgan cheklovlarni aniq ayting.

## Deploy

- Loyiha Contabo VPS (Ubuntu 24.04) da ishlaydi.
- Backend PM2 da `qurilish-api` nomi bilan ishga tushirilgan.
- Frontend build nginx orqali `127.0.0.1:8080` da beriladi.
- Domen `jnsavdo.uz` Cloudflare Tunnel orqali ulangan.
- Baza — VPS'dagi lokal PostgreSQL.
- Yangilash tartibi: o‘zgarishlarni GitHub'ga push qilish → serverda `bash ~/deploy.sh`.
- Backup: har kuni soat 03:30 da, `~/backups` papkasiga.
- Bazaga ta’sir qiladigan buyruqlar (`db:init`, `DROP`, `DELETE` va h.k.) serverda faqat loyiha egasining aniq ruxsati bilan bajariladi.

## Modullar (backend)

- Backend — modulli monolit: `code/backend/src/modules/{user,shop,chat,tgbot,ops}`, umumiy qism — `src/core/`. Ro'yxat va tartib: `src/core/modules.js`. Batafsil: `docs/umumiy/05-arxitektura.md`.
- Modul boshqa modulga faqat `require('../<modul>').api` orqali murojaat qiladi (ichki fayllariga emas) va uni `index.js` dagi `dependsOn` ga yozadi.
- Modul faqat o'z jadvallariga SQL yozadi (`index.js` dagi `tables`). Boshqa modul ma'lumoti kerak bo'lsa — uning API'si yoki hodisa.
- Hodisalar: `core/bus.js` (transactional outbox, `event_outbox` jadvali). E'lon — tranzaksiya ichida `bus.publish(client, '<modul>.<nom>', payload)`; obuna — modulning `index.js` ida. Handler'lar idempotent bo'lsin.
- Har o'zgarishdan keyin: `npm run check:boundaries && npm test`.

## Mijoz akkaunti

- Ixtiyoriy: akkauntsiz buyurtma (captcha bilan) saqlanib qoladi. Kirish faqat Telegram orqali (`/kirish`): parol va SMS yo'q.
- Oqim: `POST /api/customer/auth/start` -> `t.me/<bot>?start=login_<token>` -> botda kontakt (faqat o'z raqami: `contact.user_id === from.id`) yoki "Kirishni tasdiqlash" -> sayt `POST /api/customer/auth/poll` bilan sessiyani BIR MARTA oladi. Kod: `user/customers.service.js`, `tgbot/telegram.login.js`, frontend `pages/CustomerLoginPage.jsx`.
- Mijoz tokeni xodimnikidan boshqa kalit bilan imzolanadi (`HMAC(JWT_ACCESS_SECRET, 'customer-access-v1')`) — ularni aralashtirmang. Frontend'da ham alohida: `qd_c_access` / `qd_c_refresh`, `CustomerContext`.
- Savatcha: akkauntsiz — `localStorage` (`qd_cart`); kirgan mijozniki — serverda (`customer_cart_items`, 009 migratsiyasi; `GET/PUT /api/cart`, `POST /api/cart/merge`; kod `shop/cart.*`, frontend `CartContext`). Kirishda akkauntsiz savatcha merge qilinadi (`qd_cart_owner` belgisi o'z nusxani qayta merge qilishdan saqlaydi), chiqishda brauzer nusxasi tozalanadi, `checkout` buyurtma qilingan mahsulotlarni savatchadan o'chiradi.
- `user.customer_verified` hodisasi -> shop shu raqamli akkauntsiz buyurtmalarni bog'laydi (`orders.linkGuestOrders`).
- Bot username: `TELEGRAM_BOT_USERNAME` (ixtiyoriy) yoki `getMe`; sayt uni `GET /api/telegram/info` dan oladi.
- Mijozga Telegram xabari (faqat akkaunt bilan berilgan buyurtma, `orders.customer_id`): "qabul qilindi" va holat o'zgarishi. Obunachilar: `tgbot.customerOrderCreated`, `tgbot.customerStatus` (`telegram.notify.js`); chat ID — `user.api.customerTelegramChat`. Kim o'zgartirgani mijozga ko'rsatilmaydi.

## Savol-javob (chat)

- Saytdagi «Savol berish» oynasi (`frontend/components/shop/ChatWidget.jsx`) -> `POST /api/chat/messages` -> `chat.question_asked` -> adminlar Telegram'i. Admin savolga Reply qiladi (yoki «Javob yozish» tugmasi) -> `tgbot/telegram.chat.js` -> `chat.api.addAnswer` -> sayt `POST /api/chat/poll` bilan oladi; kirgan mijozga Telegram'da ham boradi. `/savollar` — javobsizlar.
- Suhbat raqami bot xabarining birinchi qatoridan olinadi (`❓ Savol #N`) — bu formatni o'zgartirsangiz `THREAD_RE` ni ham o'zgartiring.
- AI yordamchi (`chat/assistant.js`, `core/gemini.js`; `GEMINI_API_KEY` bo'lsa): savolga admindan oldin katalog asosida javob beradi, bilmasa jim turadi; javobi adminlarga boradi, unga Reply = to'g'rilash (`corrected_at`). Xodim yozgandan keyin 30 daqiqa aralashmaydi. `/ai` — yoqish/o'chirish. Ism va telefon Gemini'ga yuborilmaydi — shunday qolsin.
- Adminning ovozli Reply'i (`tgbot/telegram.voice.js`) matnga aylantiriladi va admin «Mijozga yuborish» ni bosgachgina ketadi.
- Jadvallar: `chat_threads`, `chat_messages` (010 migratsiyasi), `chat_settings` (011). Brauzer tokeni (`qd_chat`) bazada faqat hash ko'rinishida.

## Mahsulot rasmlari

- Bazada (`product_images`, BYTEA, 008 migratsiyasi) — kunlik `pg_dump` ga o'zi kiradi. `products.image_url` = `/api/products/<id>/image?v=<hash>`.
- Yuklash: `PUT /api/admin/products/:id/image` (tana — rasmning o'zi, 2 MB gacha), `DELETE` — `PRODUCT_UPDATE`. Turi baytlardan tekshiriladi (JPEG/PNG/WebP). Brauzer oldindan 1200px gacha kichraytiradi (`frontend/src/utils/resizeImage.js`).
- `GET /api/products/:id/image` umumiy rate-limit'dan OLDIN ulanadi va 1 yil keshlanadi. Huquq middleware'ini `images.routes.js` da `router.use` bilan qo'ymang — `/api/admin/products` ro'yxatini ham to'sib qo'yadi (test bor).

## Telegram bot

- Webhook usulida, tashqi kutubxonasiz (Node'ning o‘zidagi `fetch`), `POST /api/telegram/webhook`. To‘liq tavsif — Readme'dagi «Telegram bot» bo‘limida.
- Kod (`code/backend/src/modules/tgbot/`): `telegram.service.js` — Bot API, HTML, 4096 bo‘yicha bo‘lish; `telegram.messages.js` — matn va tugmalar; `telegram.notify.js` — shop hodisalariga obuna (bildirishnomalar); `telegram.reports.js` — hisobot matnlari va kunlik hisobot (ma'lumot — `shop` API'sidagi `stats`); `telegram.bot.js` — buyruqlar, callback, menyu. Holatlar va o‘tishlar: `modules/shop/orders.constants.js` (tgbot ularni `require('../shop').api` dan oladi).
- `.env` (hammasi ixtiyoriy): `TELEGRAM_BOT_TOKEN` (bo‘lmasa bot o‘chiq), `TELEGRAM_WEBHOOK_SECRET` (bo‘lmasa webhook 403), `TELEGRAM_ADMIN_CHAT_IDS`, `TELEGRAM_LOW_STOCK_THRESHOLD` (5), `TELEGRAM_DAILY_REPORT_TIME` (20:00), `TELEGRAM_DAILY_REPORT_ENABLED` (true).
- Huquq: admin funksiyalari faqat `TELEGRAM_ADMIN_CHAT_IDS` dagi chatlarga; boshqalarga faqat `/start`, `/yordam`.
- Holatni Telegram tugmasi ham faqat shop'ning `orders.changeStatus` (public API) orqali o‘zgartiradi (o‘tish qoidalari va qoldiqni qaytarish bitta joyda). Bu qoidani buzmang.
- Bildirishnomalar `shop.order_created` / `shop.order_status_changed` hodisalari orqali (buyurtma bilan bitta tranzaksiyada `event_outbox` ga yoziladi, `core/bus` fonda yetkazadi). Telegram xatolari faqat log'ga, qayta yuborilmaydi. Foydalanuvchi matni har doim `escapeHtml` orqali.
- Kunlik hisobot sanasi `telegram_state` jadvalida (005 migratsiyasi) — serverda `npm run db:migrate` kerak.
- Webhook'ni ro‘yxatdan o‘tkazish (callback_query ham bo‘lishi SHART, aks holda tugmalar ishlamaydi):
  `curl "https://api.telegram.org/bot<TOKEN>/setWebhook" -d url=https://jnsavdo.uz/api/telegram/webhook -d secret_token=<SECRET> -d 'allowed_updates=["message","callback_query"]'`
- Testlarda Telegram API'ga haqiqiy so‘rov ketmaydi: `test/helpers.js` `TELEGRAM_*` ni o‘chiradi va `fetch` ni bloklaydi; `test/telegramMock.js` mock va yordamchilar beradi (`telegram.test.js`, `telegram.bot.test.js`).
