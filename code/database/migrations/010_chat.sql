-- =============================================================
-- 010 — Saytdagi savol-javob: mijoz yozadi, admin Telegram'dan Reply bilan javob beradi (modules/chat)
-- Idempotent. Mavjud ma'lumotga tegmaydi.
-- =============================================================

-- Suhbat. Brauzer tokeni ochiq saqlanmaydi — faqat SHA-256 hash'i
CREATE TABLE IF NOT EXISTS chat_threads (
  id           SERIAL       PRIMARY KEY,
  token_hash   CHAR(64)     NOT NULL UNIQUE,
  customer_id  INT          REFERENCES customers(id) ON DELETE SET NULL,
  name         VARCHAR(100),
  phone        VARCHAR(30),
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id             SERIAL       PRIMARY KEY,
  thread_id      INT          NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
  sender         VARCHAR(10)  NOT NULL CHECK (sender IN ('customer', 'admin')),
  body           TEXT         NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4096),
  author         VARCHAR(200),
  tg_chat_id     BIGINT,
  tg_message_id  BIGINT,
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  -- Telegram bitta xabarni qayta yuborsa, javob ikki marta yozilmaydi
  UNIQUE (tg_chat_id, tg_message_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_thread ON chat_messages (thread_id, id DESC);

ALTER TABLE chat_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
