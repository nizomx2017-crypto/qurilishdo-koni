-- =============================================================
-- 007 — Mijoz akkauntlari (Telegram orqali kirish)
--
-- Mijoz parol yoki SMS'siz, @bot orqali kiradi: telefon raqamini Telegram'ning o'zi tasdiqlaydi
-- ("Raqamni yuborish" tugmasi). Akkauntsiz buyurtma avvalgidek ishlaydi.
-- Idempotent: qayta bajarilsa xato bermaydi. Mavjud ma'lumotga tegmaydi
-- (orders ga faqat bo'sh customer_id ustuni qo'shiladi).
-- =============================================================

-- Himoya: eski (ombor versiyasidagi) "customers" jadvali qolgan bo'lsa — jimgina o'tib ketmaymiz,
-- aniq xabar bilan to'xtaymiz (hech narsa o'zgarmaydi, tranzaksiya qaytariladi).
-- Eslatma: bu yerda DO $$ ... $$ (plpgsql) ishlatilmaydi — ba'zi Windows kompyuterlarda tashkilot siyosati
-- plpgsql.dll ni bloklaydi. Shart bajarilsa, matnni INT ga o'girish ataylab xato beradi va migratsiya to'xtaydi.
-- (current_schema() qo'shilgani PostgreSQL bu xatoni shart tekshirilmasdan oldin "hisoblab qo'ymasligi" uchun.)
SELECT CASE
  WHEN EXISTS (SELECT 1 FROM information_schema.tables
               WHERE table_schema = current_schema() AND table_name = 'customers')
   AND NOT EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = current_schema() AND table_name = 'customers' AND column_name = 'telegram_user_id')
  THEN CAST('Bazada eski "customers" jadvali bor (boshqa tuzilishda, sxema: ' || current_schema()
            || '). 007 migratsiyasi to''xtatildi — avval uni ko''rib chiqing' AS INT)
END;

-- Mijozlar. phone — faqat raqamlar, 998XXXXXXXXX ko'rinishida (Telegram tasdiqlagan)
CREATE TABLE IF NOT EXISTS customers (
  id                 SERIAL       PRIMARY KEY,
  phone              VARCHAR(20)  NOT NULL UNIQUE,
  full_name          VARCHAR(150) NOT NULL,
  telegram_user_id   BIGINT       UNIQUE,
  telegram_chat_id   BIGINT,
  telegram_username  VARCHAR(64),
  is_active          BOOLEAN      NOT NULL DEFAULT TRUE,
  token_version      INT          NOT NULL DEFAULT 0,
  last_login_at      TIMESTAMPTZ,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Mijoz sessiyalari (refresh token, faqat sha256 saqlanadi) — xodimlarnikidan alohida
CREATE TABLE IF NOT EXISTS customer_sessions (
  id           BIGSERIAL    PRIMARY KEY,
  customer_id  INT          NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  token_hash   CHAR(64)     NOT NULL UNIQUE,
  expires_at   TIMESTAMPTZ  NOT NULL,
  revoked_at   TIMESTAMPTZ,
  replaced_by  BIGINT       REFERENCES customer_sessions(id) ON DELETE SET NULL,
  user_agent   VARCHAR(300),
  ip           VARCHAR(64),
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_customer_sessions_customer ON customer_sessions (customer_id);

-- Saytdan boshlangan kirish so'rovlari: sayt token oladi, bot uni tasdiqlaydi, sayt sessiyani bir marta oladi
CREATE TABLE IF NOT EXISTS customer_login_requests (
  token_hash        CHAR(64)    PRIMARY KEY,
  status            VARCHAR(12) NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'confirmed', 'consumed')),
  telegram_user_id  BIGINT,                 -- botda /start bosgan foydalanuvchi
  customer_id       INT         REFERENCES customers(id) ON DELETE CASCADE,
  ip                VARCHAR(64),
  expires_at        TIMESTAMPTZ NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_customer_login_requests_tg ON customer_login_requests (telegram_user_id, created_at DESC);

-- Buyurtma qaysi mijozniki (akkauntsiz buyurtmada NULL)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_id INT REFERENCES customers(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders (customer_id, created_at DESC);

ALTER TABLE customers               ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_sessions       ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_login_requests ENABLE ROW LEVEL SECURITY;
