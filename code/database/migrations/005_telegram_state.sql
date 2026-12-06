-- =============================================================
-- 005 — Telegram bot holati (kalit-qiymat)
--
-- Idempotent: qayta ishga tushirilsa xato bermaydi, mavjud ma'lumotga tegmaydi (faqat yangi jadval).
-- Ishga tushirish:  npm run db:migrate
--
--  * daily_report_date — kunlik hisobot oxirgi yuborilgan sana (Asia/Tashkent, YYYY-MM-DD).
--    Server qayta ishga tushsa ham hisobot bir kunda ikki marta yuborilmaydi: sana atomar "band qilinadi".
-- =============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS telegram_state (
  key         VARCHAR(100) PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;
