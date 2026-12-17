-- =============================================================
-- 011 — Savol-javobda AI yordamchi: 'ai' xabarlari, xodim to'g'rilagan belgisi va yoqish/o'chirish sozlamasi
-- Idempotent. Mavjud ma'lumotga tegmaydi.
-- =============================================================

ALTER TABLE chat_messages DROP CONSTRAINT IF EXISTS chat_messages_sender_check;
ALTER TABLE chat_messages ADD CONSTRAINT chat_messages_sender_check CHECK (sender IN ('customer', 'admin', 'ai'));
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS corrected_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS chat_settings (
  key    VARCHAR(50) PRIMARY KEY,
  value  TEXT        NOT NULL
);
ALTER TABLE chat_settings ENABLE ROW LEVEL SECURITY;
