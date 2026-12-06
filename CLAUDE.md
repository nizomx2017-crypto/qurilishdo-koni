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

- Webhook usulida, tashqi kutubxonasiz (Node'ning o‘zidagi `fetch`). Kod: `code/backend/src/modules/telegram/` (servis) va `code/backend/src/api/routes/telegram.routes.js` (`POST /api/telegram/webhook`).
- `.env` (ixtiyoriy): `TELEGRAM_BOT_TOKEN` — bo‘lmasa bot o‘chiq; `TELEGRAM_WEBHOOK_SECRET` — bo‘lmasa webhook 403; `TELEGRAM_ADMIN_CHAT_IDS` — vergul bilan chat ID'lar.
- Buyruqlar: `/start` — chat ID'ni aytadi; `/buyurtmalar` — oxirgi 5 ta buyurtma, faqat admin chatlarga.
- Bildirishnomalar (yangi buyurtma, holat o‘zgarishi) tranzaksiya commit bo‘lgandan keyin, await qilinmasdan yuboriladi; Telegram xatolari faqat log'ga yoziladi va buyurtmani buzmaydi.
- Webhook umumiy rate-limit'dan oldin ulangan: to‘g‘ri secret bilan kelgan so‘rovlar cheklanmaydi, noto‘g‘ri secret — 15 daqiqada 30 ta.
- Webhook'ni ro‘yxatdan o‘tkazish (bir marta, token va secret'ni o‘rniga qo‘ying):
  `curl "https://api.telegram.org/bot<TOKEN>/setWebhook" -d url=https://jnsavdo.uz/api/telegram/webhook -d secret_token=<SECRET> -d 'allowed_updates=["message"]'`
- Testlarda Telegram API'ga haqiqiy so‘rov ketmaydi: `test/helpers.js` `TELEGRAM_*` ni o‘chiradi va `fetch` ni bloklaydi, `test/telegram.test.js` uni mock qiladi.
