-- =============================================================
-- 008 — Mahsulot rasmlari (paneldan yuklanadi)
--
-- Rasm bazada saqlanadi (BYTEA): kunlik pg_dump backup'ga o'zi kiradi, alohida fayl papkasi kerak emas.
-- Brauzer rasmni yuklashdan oldin 1200px gacha kichraytiradi (odatda 100–200 KB).
-- products.image_url avvalgidek ishlatiladi: yuklanganda u /api/products/<id>/image?v=<hash> ga teng bo'ladi.
-- Idempotent. Mavjud ma'lumotga tegmaydi.
-- =============================================================

CREATE TABLE IF NOT EXISTS product_images (
  product_id  INT          PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  mime        VARCHAR(30)  NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  data        BYTEA        NOT NULL,
  size        INT          NOT NULL CHECK (size > 0 AND size <= 2097152),
  sha256      CHAR(64)     NOT NULL,
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

ALTER TABLE product_images ENABLE ROW LEVEL SECURITY;
