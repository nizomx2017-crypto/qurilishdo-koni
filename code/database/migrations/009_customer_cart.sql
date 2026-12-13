-- =============================================================
-- 009 — Kirgan mijozning savatchasi serverda (hamma qurilmada bir xil)
--
-- Akkauntsiz mijoz savatchasi avvalgidek brauzerda (localStorage) qoladi.
-- Eski cart_items jadvali (xodimlarga bog'langan, ishlatilmaydi) o'zgarishsiz qoldiriladi.
-- Idempotent. Mavjud ma'lumotga tegmaydi.
-- =============================================================

CREATE TABLE IF NOT EXISTS customer_cart_items (
  customer_id  INT          NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  product_id   INT          NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  quantity     INT          NOT NULL CHECK (quantity BETWEEN 1 AND 10000),
  updated_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  PRIMARY KEY (customer_id, product_id)
);

ALTER TABLE customer_cart_items ENABLE ROW LEVEL SECURITY;
