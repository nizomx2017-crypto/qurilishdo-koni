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

## Telegram bot

- Webhook usulida, tashqi kutubxonasiz (Node'ning o‘zidagi `fetch`), `POST /api/telegram/webhook`. To‘liq tavsif — Readme'dagi «Telegram bot» bo‘limida.
- Kod (`code/backend/src/modules/telegram/`): `telegram.service.js` — Bot API, HTML, 4096 bo‘yicha bo‘lish; `telegram.messages.js` — matn va tugmalar; `telegram.notify.js` — bildirishnomalar; `telegram.reports.js` — statistika va kunlik hisobot; `telegram.bot.js` — buyruqlar, callback, menyu. Holatlar va o‘tishlar: `modules/orders/orders.constants.js`.
- `.env` (hammasi ixtiyoriy): `TELEGRAM_BOT_TOKEN` (bo‘lmasa bot o‘chiq), `TELEGRAM_WEBHOOK_SECRET` (bo‘lmasa webhook 403), `TELEGRAM_ADMIN_CHAT_IDS`, `TELEGRAM_LOW_STOCK_THRESHOLD` (5), `TELEGRAM_DAILY_REPORT_TIME` (20:00), `TELEGRAM_DAILY_REPORT_ENABLED` (true).
- Huquq: admin funksiyalari faqat `TELEGRAM_ADMIN_CHAT_IDS` dagi chatlarga; boshqalarga faqat `/start`, `/yordam`.
- Holatni Telegram tugmasi ham faqat `orders.service.changeStatus` orqali o‘zgartiradi (o‘tish qoidalari va qoldiqni qaytarish bitta joyda). Bu qoidani buzmang.
- Bildirishnomalar commit'dan keyin, await qilinmasdan; Telegram xatolari faqat log'ga. Foydalanuvchi matni har doim `escapeHtml` orqali.
- Kunlik hisobot sanasi `telegram_state` jadvalida (005 migratsiyasi) — serverda `npm run db:migrate` kerak.
- Webhook'ni ro‘yxatdan o‘tkazish (callback_query ham bo‘lishi SHART, aks holda tugmalar ishlamaydi):
  `curl "https://api.telegram.org/bot<TOKEN>/setWebhook" -d url=https://jnsavdo.uz/api/telegram/webhook -d secret_token=<SECRET> -d 'allowed_updates=["message","callback_query"]'`
- Testlarda Telegram API'ga haqiqiy so‘rov ketmaydi: `test/helpers.js` `TELEGRAM_*` ni o‘chiradi va `fetch` ni bloklaydi; `test/telegramMock.js` mock va yordamchilar beradi (`telegram.test.js`, `telegram.bot.test.js`).
