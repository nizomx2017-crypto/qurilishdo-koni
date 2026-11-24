-- =============================================================
-- 004 — Xodim paroli DOIMIY: vaqtinchalik parol va majburiy almashtirish olib tashlanadi
--
-- Idempotent: qayta ishga tushirilsa xato bermaydi va ma'lumotni buzmaydi.
-- Ishga tushirish:  npm run db:migrate   yoki Supabase SQL Editor'da shu fayl.
--
--  * users.must_change_password o'chiriladi. Hech kimning paroli o'zgarmaydi: kimda qaysi parol
--    bo'lsa (shu jumladan 003 dagi "eski kod" paroli), u endi doimiy parol sifatida ishlaydi.
--  * Parolni xodimning o'zi (/auth/change-password) yoki ADMIN/DIRECTOR (PUT /api/users/:id/password)
--    almashtiradi; ikkalasida ham token_version++ va sessiyalar yopiladi.
--  * password_changed_at va token_version saqlanadi.
-- =============================================================

BEGIN;

ALTER TABLE users DROP COLUMN IF EXISTS must_change_password;

COMMIT;
