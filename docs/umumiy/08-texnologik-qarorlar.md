# Texnologik qarorlar

Bu hujjat texnologiyalarni tanlash mezonlari va tasdiqlangan stekni saqlaydi.

Mezonlar: tanlov boshlovchi uchun sodda bo‘lishi, Python, Java yoki JavaScript muhitida ishlashi, ma’lumotlar bazasini qo‘llashi va frontend bilan API orqali ulanishi kerak.

Tasdiqlangan stek:

- Frontend: React + Vite, `react-router`, oddiy CSS.
- Backend: Node.js + Express, JWT (access + refresh rotatsiya), `bcryptjs`, `svg-captcha`, `helmet`, `express-rate-limit`.
- Testlar: Node.js `node:test` + `supertest`; modul chegaralari — `npm run check:boundaries`.
- Backend tuzilmasi: modulli monolit (user, shop, chat, tgbot, ops) va transactional outbox — [05-arxitektura.md](05-arxitektura.md).
- Ma’lumotlar bazasi: PostgreSQL (lokal yoki Supabase).
- Deploy: Contabo VPS (Ubuntu 24.04), domen jnsavdo.uz Cloudflare Tunnel orqali; batafsil — ildizdagi `CLAUDE.md` «Deploy» bo‘limi. (Avval: Render + Vercel + Supabase.)
