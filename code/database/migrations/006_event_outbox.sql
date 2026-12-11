-- =============================================================
-- 006 — Modullar orasidagi hodisalar navbati (transactional outbox)
--
-- Masalan: shop moduli buyurtma yozganda "shop.order_created" hodisasi shu jadvalga
-- O'SHA TRANZAKSIYADA yoziladi, tgbot moduli esa uni o'qib Telegram'ga xabar yuboradi.
-- Idempotent: qayta bajarilsa xato bermaydi. Mavjud ma'lumotga tegmaydi.
-- =============================================================

CREATE TABLE IF NOT EXISTS event_outbox (
  id               BIGSERIAL    PRIMARY KEY,
  event            VARCHAR(80)  NOT NULL,                 -- 'shop.order_created'
  payload          JSONB        NOT NULL DEFAULT '{}'::jsonb,
  subscriber       VARCHAR(120) NOT NULL,                 -- 'tgbot.newOrder'
  status           VARCHAR(12)  NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'processing', 'done', 'dead')),
  attempts         INT          NOT NULL DEFAULT 0,
  last_error       TEXT,
  next_attempt_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  locked_at        TIMESTAMPTZ,
  processed_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_event_outbox_pending ON event_outbox (next_attempt_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_event_outbox_status  ON event_outbox (status, created_at);

ALTER TABLE event_outbox ENABLE ROW LEVEL SECURITY;
