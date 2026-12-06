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
