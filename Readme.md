# Qurilishdo‘koni

Qurilish va sanoat materiallari uchun o‘quv internet-do‘kon (MVP).

Mijoz **ro‘yxatdan o‘tishi shart emas**: katalogdan mahsulot topadi, savatchaga qo‘shadi va buyurtma berayotganda ismi va telefonini kiritadi (yetkazib berish yo‘q — ofisdan olib ketiladi). Xohlasa **Telegram orqali** kiradi (parol va SMS’siz) va «Mening buyurtmalarim» ni ko‘radi.
Xodimlar alohida **panelda** (`/panel`, username + parol) o‘z huquqlari doirasida buyurtma, mahsulot va kategoriyalarni boshqaradi.
Talablar: [docs/umumiy/](docs/umumiy/).

## Imkoniyatlar

| Kim | Nima qila oladi |
|-----|-----------------|
| Mijoz (akkauntsiz) | Katalog, kategoriya filtri, qidiruv, mahsulot sahifasi, savatcha (brauzerda), buyurtma berish (captcha bilan) |
| Mijoz (Telegram orqali kirgan) | Yuqoridagilar + «Mening buyurtmalarim» (`/buyurtmalarim`), savatcha akkauntda (hamma qurilmada bir xil), buyurtmada ism/telefon o‘zi to‘ladi, captcha’siz |
| Menejer | Faqat role’iga berilgan huquqlar: buyurtmalar, mahsulotlar, kategoriyalar (ko‘rish / qo‘shish / tahrirlash / o‘chirish / arxivlash / tasdiqlash) |
| Direktor | Barcha bo‘limlar + menejerlar va ularning huquqlarini boshqarish |
| Administrator | Hammasi + barcha turdagi xodim va role’lar, kirish urinishlari jurnali |

## Texnologiyalar

| Qatlam   | Texnologiya | Papka |
|----------|-------------|-------|
| Frontend | React 18 + Vite, react-router, oddiy CSS | [code/frontend/](code/frontend/) |
| Backend  | Node.js + Express, JWT, bcryptjs, svg-captcha, helmet, express-rate-limit | [code/backend/](code/backend/) |
| Baza     | PostgreSQL (lokal yoki Supabase) | [code/database/](code/database/) |
| Testlar  | `node:test` + supertest | [code/backend/test/](code/backend/test/) |

```
Brauzer (React)  ──HTTP/JSON (+ Bearer xodim uchun)──▶  Express REST API  ──SQL──▶  PostgreSQL
   :5173 / Vercel              /api/...                   :5000 / Render             lokal / Supabase
```

## Loyiha tuzilmasi

```
code/
├── database/
│   ├── schema/001_schema.sql        # asosiy jadvallar (db:init noldan quradi)
│   ├── seed/001_seed.sql            # 8 kategoriya, 29 mahsulot, namunaviy buyurtma
│   └── migrations/
│       ├── 002_auth_rbac.sql         # role turlari, pages/accesses, sessiyalar, captcha, RLS
│       ├── 003_username_password.sql # username + parol, token_version
│       ├── 004_permanent_password.sql # parol doimiy: must_change_password olib tashlandi
│       ├── 005_telegram_state.sql     # Telegram bot holati (kunlik hisobot sanasi)
│       └── 006_event_outbox.sql       # modullar orasidagi hodisalar navbati
├── backend/
│   ├── scripts/
│   │   ├── db-init.js       # noldan: sxema + seed + migratsiyalar + admin (npm run db:init)
│   │   ├── db-migrate.js    # faqat yangi migratsiyalar, hech narsa o'chirmaydi (npm run db:migrate)
│   │   ├── seed-admin.js    # boshlang'ich admin (npm run db:seed-admin)
│   │   ├── check-boundaries.js # modul chegaralari (npm run check:boundaries)
│   │   └── smoke-test.js    # ishlab turgan API'ni tez tekshirish (npm run test:smoke)
│   ├── test/                # avtomatik testlar (npm test)
│   └── src/
│       ├── app.js, server.js  # server.js: env tekshiruvi, yangi migratsiyalar, modullar va hodisalar navbati
│       ├── core/              # biznes mantiqsiz: db, env, bus (outbox), modules (ro'yxat), errorHandler,
│       │                      # httpError, rateLimits, validate, routeHelpers
│       └── modules/           # har modul — index.js (public API) + o'z fayllari, batafsil: docs/umumiy/05
│           ├── user/          # xodimlar, auth, rollar/access'lar, captcha, kirish jurnali
│           ├── shop/          # katalog, buyurtmalar, panel CRUD (registry.js), statistika
│           ├── tgbot/         # Telegram bot: bildirishnomalar, buyruqlar, hisobotlar
│           └── ops/           # /api/health, hodisalar navbati nazorati (/api/ops/outbox)
└── frontend/
    ├── vercel.json                     # SPA marshrutlari uchun rewrite
    └── src/
        ├── pages/            # Catalog, Product, Cart (ochiq); panel/* va admin/* (xodimlar); 403, 404
        ├── components/       # layout (Public/Panel), auth (ProtectedRoute, Can), forms (Captcha), shop, tables, modals
        ├── context/          # Auth, Customer, Cart (akkauntsiz — localStorage, kirgan mijoz — server), Toast
        └── services/api.js   # barcha HTTP so'rovlar, tokenlar va refresh navbati
docs/umumiy/                  # MVP talablari va qarorlar
render.yaml                   # Render Blueprint (backend)
```

## Lokal ishga tushirish

Kerak: **Node.js 20+** (`npm test` uchun 22+) va **PostgreSQL 14+** (yoki Supabase loyihasi).

### 1. Backend + baza

```bash
cd code/backend
npm install
copy .env.example .env        # Mac/Linux: cp .env.example .env
```

`.env` ni to‘ldiring (pastdagi jadvalga qarang). **Majburiy**: `JWT_ACCESS_SECRET` va `CAPTCHA_SECRET` —
ikkita har xil uzun tasodifiy qator. Har birini shu buyruq bilan yarating:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Keyin:

```bash
npm run db:init               # YANGI baza: jadvallar + namunaviy ma'lumotlar + migratsiyalar + admin
npm run dev                   # API: http://localhost:5000/api
```

`db:init` oxirida admin `.env` dagi `ADMIN_USERNAME` / `ADMIN_INITIAL_PASSWORD` bilan yaratiladi. `ADMIN_INITIAL_PASSWORD`
bo‘sh bo‘lsa admin **yaratilmaydi** (ogohlantirish chiqadi, tasodifiy parol yaratilmaydi) — parolni yozib,
`npm run db:seed-admin` ni ishga tushiring (pastda: [Birinchi admin bilan kirish](#birinchi-admin-bilan-kirish)).
Tekshirish: http://localhost:5000/api/health → `{"status":"ok","db":"connected"}`

> ⚠️ `npm run db:init` mavjud jadvallarni **o‘chirib, qaytadan** yaratadi. Ma’lumoti bor bazani yangilash uchun
> faqat `npm run db:migrate` ishlating. `NODE_ENV=production` da `db:init` `--force` siz ishlamaydi.

### 2. Frontend (yangi terminalda)

```bash
cd code/frontend
npm install
npm run dev                   # http://localhost:5173  (panel: http://localhost:5173/panel/login)
```

Lokalda `VITE_API_URL` bo‘sh qoladi: `/api` so‘rovlari vite proxy orqali `localhost:5000` ga boradi.
Backend boshqa portda bo‘lsa: `VITE_PROXY_TARGET=http://localhost:5001 npm run dev`.

### 3. Tekshirish

```bash
cd code/backend
npm test                      # 66 ta test: login, doimiy parol, captcha, qulf, sessiya, RBAC, ierarxiya, seed, 004, ochiq buyurtma, Telegram bot
npm run test:smoke            # ishlab turgan API (standart localhost:5000) — bazaga yozmaydi
```

`npm test` alohida **`qurilish_dokoni_test`** bazasini har safar noldan quradi. `.env` dagi `DATABASE_URL`
testda **hech qachon** ishlatilmaydi (Supabase bazangiz tasodifan tozalanmasligi uchun).
Boshqa API’ni tekshirish: `API_URL=https://.../api npm run test:smoke`.

## `.env` sozlamalari

**Backend** (`code/backend/.env`, namunasi: [.env.example](code/backend/.env.example)):

| O‘zgaruvchi | Majburiy | Izoh |
|-------------|----------|------|
| `JWT_ACCESS_SECRET` | **ha** | Access token imzosi, kamida 32 bayt. Eski nomi `JWT_SECRET` ham o‘qiladi |
| `CAPTCHA_SECRET` | **ha** | Captcha javobining HMAC kaliti, kamida 32 bayt, `JWT_ACCESS_SECRET` dan farqli |
| `DATABASE_URL` | production’da ha | To‘liq ulanish manzili (Supabase Session pooler). Berilsa, `DB_*` e’tiborga olinmaydi |
| `FRONTEND_URL` | production’da ha | CORS: frontend manzili; bir nechtasi vergul bilan (Vercel preview). Eski nomi `CORS_ORIGIN` ham o‘qiladi |
| `ADMIN_USERNAME` | yo‘q | Boshlang‘ich admin username’i (standart `admin`) |
| `ADMIN_INITIAL_PASSWORD` | admin yaratish / `--reset` uchun ha | Admin paroli (doimiy). Bo‘sh bo‘lsa `db:seed-admin` xato beradi, `db:init` va Render adminni yaratmaydi — tasodifiy parol hech qachon yaratilmaydi |
| `DB_SSL` | yo‘q | `true`/`false`. Bo‘sh bo‘lsa: manzilda `supabase` bo‘lsa SSL yoqiladi |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | lokalda | `DATABASE_URL` bo‘lmasa ishlatiladi |
| `NODE_ENV` | yo‘q | `production` |
| `PORT` | yo‘q | Standart `5000` (Render o‘zi beradi) |
| `TELEGRAM_BOT_TOKEN` | yo‘q | Telegram bot tokeni (BotFather). Bo‘sh bo‘lsa bot o‘chiq |
| `TELEGRAM_WEBHOOK_SECRET` | yo‘q | Webhook secret (`A-Z a-z 0-9 _ -`, 1–256). Bo‘sh bo‘lsa webhook 403 qaytaradi |
| `TELEGRAM_ADMIN_CHAT_IDS` | yo‘q | Admin chat ID'lar, vergul bilan (botga `/start` yozib bilinadi): bildirishnomalar, admin buyruqlari va tugmalar faqat shularga |
| `TELEGRAM_LOW_STOCK_THRESHOLD` | yo‘q | Kam qoldiq chegarasi (standart `5`): ogohlantirish va `/qoldiq` |
| `TELEGRAM_DAILY_REPORT_TIME` | yo‘q | Kunlik hisobot vaqti `HH:MM`, Asia/Tashkent (standart `20:00`) |
| `TELEGRAM_DAILY_REPORT_ENABLED` | yo‘q | `true`/`false` (standart `true`) |

Majburiy qiymat yetishmasa server ishga tushmaydi va nima yetishmayotganini aniq yozadi.

**Frontend** (`code/frontend/.env`, faqat deploy uchun):

| O‘zgaruvchi | Izoh |
|-------------|------|
| `VITE_API_URL` | Backend manzili, masalan `https://qurilishdokoni-api.onrender.com/api`. Lokalda bo‘sh. Brauzerga ochiq ketadi — maxfiy narsa yozmang |

## REST API

Barcha javoblar JSON. Panel so‘rovlarida header: `Authorization: Bearer <accessToken>`.

### Ochiq (mijoz, login yo‘q)

| Metod | Manzil | Tavsif |
|-------|--------|--------|
| GET  | `/api/health` | server va baza holati |
| GET  | `/api/categories` | faol kategoriyalar va mahsulotlar soni |
| GET  | `/api/products` | `?search=&category_id=&sort=id\|name\|price&order=asc\|desc&page=1&limit=12` |
| GET  | `/api/products/:id` | bitta mahsulot |
| GET  | `/api/auth/captcha` | `{ captchaId, svg }` |
| POST | `/api/orders` | `{ customer_name, phone, address, note?, items: [{ product_id, quantity }], captchaId, captchaAnswer }`. Mijoz tokeni bilan — captcha’siz, buyurtma akkauntga bog‘lanadi |
| GET  | `/api/telegram/info` | `{ enabled, botUsername }` — «Telegram orqali kirish» havolasi uchun |
| GET  | `/api/products/:id/image` | mahsulot rasmi (`image_url` shu manzilga ishora qiladi, `?v=<hash>` bilan 1 yil keshlanadi; rate-limit'ga hisoblanmaydi) |
| POST | `/api/telegram/webhook` | faqat Telegram: `X-Telegram-Bot-Api-Secret-Token` sarlavhasi `TELEGRAM_WEBHOOK_SECRET` ga teng bo‘lmasa `403`. Buyruqlar va tugmalar — pastdagi «Telegram bot» bo‘limida |

Katalogda faqat faol kategoriyadagi faol mahsulotlar va faqat mijozga kerakli maydonlar qaytadi.
Buyurtma **bitta tranzaksiyada**: mahsulot qatorlari qulflanadi (`FOR UPDATE`), narx va nom **bazadan** olinadi
(mijoz yuborgan narxga ishonilmaydi), qoldiq tekshiriladi va kamaytiriladi. Yetmasa — `409 OUT_OF_STOCK`.

Mahsulot rasmi panelda yuklanadi: `PUT /api/admin/products/:id/image` (tana — rasmning o‘zi, `Content-Type: image/jpeg|png|webp`,
2 MB gacha), `DELETE /api/admin/products/:id/image` — ikkalasi `PRODUCT_UPDATE`. Rasm bazada (`product_images`) saqlanadi —
kunlik `pg_dump` backup'ga o‘zi kiradi; turi fayl baytlaridan tekshiriladi.

### Mijoz akkaunti (Telegram orqali kirish)

| Metod | Manzil | Tavsif |
|-------|--------|--------|
| POST | `/api/customer/auth/start` | `{ loginToken, expiresAt }` (10 daqiqa). Sayt `https://t.me/<bot>?start=login_<loginToken>` ni ochadi |
| POST | `/api/customer/auth/poll` | `{ loginToken }` → `{ status: 'pending', started }` yoki `{ status: 'confirmed', accessToken, refreshToken, customer }` (bir marta), eskirgan — `410` |
| POST | `/api/customer/auth/refresh`, `/logout` | `{ refreshToken }` (30 kun, har refresh’da almashadi; eskisi qayta kelsa — barcha sessiyalar yopiladi) |
| GET/PATCH | `/api/customer/me` | profil; `{ fullName }` |
| GET | `/api/orders/my`, `/api/orders/my/:id` | faqat o‘z buyurtmalari (`?limit=&offset=`); begona — `404` |
| GET / PUT | `/api/cart` | mijoz savatchasi `{items:[{product_id,quantity}]}`; PUT — butun ro‘yxatni almashtiradi (≤50 qator, miqdor 1–10000, noma’lum mahsulot tashlab yuboriladi) |
| POST | `/api/cart/merge` | kirishda akkauntsiz savatchani qo‘shadi (bir xil mahsulotda kattaroq miqdor, ikki barobar qilinmaydi) |

Botda: `/start login_<token>` → akkaunt yo‘q bo‘lsa «📱 Raqamni yuborish» (faqat **o‘z** raqami qabul qilinadi),
bor bo‘lsa «✅ Kirishni tasdiqlash». Raqam tasdiqlanganda shu raqam bilan avval berilgan akkauntsiz buyurtmalar
akkauntga bog‘lanadi (`user.customer_verified` hodisasi). Mijoz tokeni xodim tokenidan boshqa kalit bilan imzolanadi.
Akkaunt bilan berilgan buyurtma bo‘yicha mijozga botda xabar boradi: «qabul qilindi» va har holat o‘zgarishi.

### Kirish (xodim)

| Metod | Manzil | Tavsif |
|-------|--------|--------|
| POST | `/api/auth/login` | `{ username, password, captchaId?, captchaAnswer? }` → `{ accessToken, refreshToken, user }` |
| POST | `/api/auth/change-password` | `{ currentPassword, newPassword }` → yangi token juftligi (ixtiyoriy; boshqa sessiyalar yopiladi) |
| POST | `/api/auth/refresh` | `{ refreshToken }` → yangi juftlik (eski refresh bekor bo‘ladi) |
| POST | `/api/auth/logout` | `{ refreshToken }` → `204` |
| GET  | `/api/auth/me` | `{ id, fullName, username, role: { id, name, type }, fullAccess, accesses }` |

Parol **doimiy**: login va refresh hech narsani o‘zgartirmaydi va generatsiya qilmaydi, parolni almashtirish talab qilinmaydi.

### Panel (access bo‘yicha)

| Metod | Manzil | Huquq |
|-------|--------|-------|
| GET    | `/api/admin/meta` | login |
| GET    | `/api/admin/orders` | `ORDER_VIEW` |
| PATCH  | `/api/admin/orders/:id/status` | `{ status }`: `confirmed` → `ORDER_APPROVE`, boshqasi → `ORDER_UPDATE` |
| GET    | `/api/admin/:resource`, `/:id` | `PRODUCT_VIEW` / `CATEGORY_VIEW` |
| GET    | `/api/admin/:resource/options` | shu resurs yoki unga bog‘langan resurs huquqi |
| POST   | `/api/admin/:resource` | `*_CREATE` |
| PUT    | `/api/admin/:resource/:id` | `*_UPDATE`; `status` o‘zgarsa qo‘shimcha `*_ARCHIVE` |
| DELETE | `/api/admin/:resource/:id` | `*_DELETE` |

### Boshqaruv

| Metod | Manzil | Kim |
|-------|--------|-----|
| GET / POST | `/api/users` | ADMIN, DIRECTOR. POST `{ username, fullName, roleId, password }` → `{ user }` (parol majburiy; server generatsiya qilmaydi va qaytarmaydi) |
| PATCH | `/api/users/:id` | ADMIN, DIRECTOR |
| PATCH | `/api/users/:id/status` | ADMIN, DIRECTOR. `{ isActive }` |
| PUT   | `/api/users/:id/password` | ADMIN, DIRECTOR (ierarxiya bo‘yicha, o‘ziga emas). `{ password }` → `{ user }`: yangi doimiy parol, `token_version++`, qulf ochiladi, sessiyalar yopiladi |
| GET / POST / PUT / DELETE | `/api/roles[/:id]` | ADMIN, DIRECTOR |
| PUT   | `/api/roles/:id/accesses` | ADMIN, DIRECTOR. `{ accessIds: [] }`, tranzaksiyada |
| GET   | `/api/accesses` | ADMIN, DIRECTOR (sahifalar bo‘yicha guruhlangan) |
| GET   | `/api/login-attempts` | faqat ADMIN. `?page=&limit=&username=&ip=&success=&reason=` |

Buyurtma holatlari: `new → confirmed → shipped → delivered`; `delivered` dan oldin istalgan bosqichda `cancelled`
(qoldiq qaytariladi).

### Javob va xatolar

```json
{ "data": [ ... ], "total": 29, "page": 1, "limit": 12, "pages": 3 }
{ "error": { "code": "VALIDATION_ERROR", "message": "Ma'lumotlar noto'g'ri to'ldirilgan", "details": { "phone": "..." } } }
{ "error": { "code": "FORBIDDEN", "message": "Bu amal uchun sizda huquq yo'q", "requiredAccess": ["PRODUCT_DELETE"] } }
```

Asosiy kodlar: `VALIDATION_ERROR`, `WEAK_PASSWORD`, `INVALID_CURRENT_PASSWORD`, `TOKEN_REVOKED`, `CAPTCHA_REQUIRED`, `CAPTCHA_INVALID`, `INVALID_CREDENTIALS`, `ACCOUNT_LOCKED`
(`retryAfterSeconds` bilan, HTTP 423), `TOKEN_EXPIRED`, `REFRESH_REUSED`, `FORBIDDEN`, `NOT_FOUND`, `DUPLICATE`,
`LAST_ADMIN`, `OUT_OF_STOCK`, `TOO_MANY_REQUESTS`. Production’da stack trace va bazaning ichki tafsilotlari qaytmaydi.

## Xavfsizlik va huquqlar

### Migration va seed

**Lokal, yangi baza** — `npm run db:init` (sxema → seed → migratsiyalar → admin).

**Lokal yoki Supabase, ma’lumoti bor baza** (masalan oldingi versiyadan yangilash):

```bash
cd code/backend
npm run db:migrate            # faqat hali bajarilmagan migrations/*.sql — hech narsa o'chirmaydi
npm run db:seed-admin         # ADMIN_USERNAME bilan xodim yo'q bo'lsa — ADMIN_INITIAL_PASSWORD bilan yaratadi
```

Supabase uchun ikkinchi yo‘l: **SQL Editor** da hali bajarilmagan fayllarni tartib bilan to‘liq bajaring —
[002_auth_rbac.sql](code/database/migrations/002_auth_rbac.sql), [003_username_password.sql](code/database/migrations/003_username_password.sql),
keyin [004_permanent_password.sql](code/database/migrations/004_permanent_password.sql). 003 va 004 idempotent; 002 esa 003 dan keyin qayta bajarilsa, hech narsa o‘zgartirmasdan xato bilan to‘xtaydi (himoya).
Admin’ni kompyuteringizdan `DATABASE_URL` bilan `npm run db:seed-admin` orqali yarating — ochiq parol SQL faylda
saqlanmaydi, bazaga faqat bcrypt hash yoziladi.

Render har ishga tushishda `npm run db:migrate` va `npm run db:seed-admin -- --only-with-env` ni bajaradi
([render.yaml](render.yaml)): admin faqat `ADMIN_INITIAL_PASSWORD` berilgan bo‘lsa yaratiladi, parol logga chiqmaydi.

**002 → 003 yangilanishi (oldingi “login + kod” versiyasidan):** `login` → `username` (kichik harfga o‘tkaziladi;
ruxsat etilmagan belgilar `_` ga almashtirilib, oxiriga id qo‘shiladi, masalan `Bosh-Admin` → `bosh_admin_3`).
Mavjud xodimlar **eski kodini parol** sifatida ishlatadi — tiresiz, katta harflarda (`ABCD-2345` → `ABCD2345`).
Eski mijoz akkauntlarining parol hashlari `legacy_password_hash` da saqlanadi.

**003 → 004 yangilanishi:** `users.must_change_password` o‘chiriladi. Hech kimning paroli o‘zgarmaydi — kimda qaysi
parol bo‘lsa, u endi doimiy. Majburiy parol almashtirish sahifasi yo‘q.

Migratsiya eski ma’lumotni o‘chirmaydi: eski email/parolli akkauntlar nofaol bo‘lib qoladi (panelga kira olmaydi),
buyurtmalardagi mijoz ismi `orders.customer_name` ga ko‘chiriladi. Hamma jadvallarda **RLS** yoqiladi — Supabase’ning
anon kalitli REST API’si orqali jadvallarni o‘qib/yozib bo‘lmaydi (backend jadval egasi sifatida ishlaydi, unga ta’sir qilmaydi).

### Birinchi admin bilan kirish

1. `.env` ga `ADMIN_USERNAME` (standart `admin`) va `ADMIN_INITIAL_PASSWORD` (kamida 8 belgi, harf + raqam) yozing.
2. `npm run db:seed-admin` (yangi bazada `db:init` buni o‘zi bajaradi).
3. Saytda **Kirish** → `/panel/login` → username va shu parol. Parol **doimiy** — almashtirish talab qilinmaydi;
   xohlasangiz headerdagi **Parolni o‘zgartirish** orqali o‘zingiz almashtirasiz.

Admin kira olmasa (parol esdan chiqqan, akkaunt qulflangan yoki bloklangan): boshqa ADMIN xodimlar sahifasida
**Parolni o‘zgartirish** qiladi. Yagona admin bo‘lsa — kompyuteringizda/serverda:

```bash
npm run db:seed-admin -- --reset   # qulf ochiladi, faollashtiriladi, parol = .env dagi ADMIN_INITIAL_PASSWORD,
                                   # token_version++ va barcha sessiyalar yopiladi
```

`ADMIN_INITIAL_PASSWORD` bo‘sh bo‘lsa `--reset` hech narsani o‘zgartirmaydi va xato beradi.

### Role turlari va ierarxiya

| Turi | Huquq | Kimni boshqaradi |
|------|-------|------------------|
| `ADMIN` | to‘liq (access tekshirilmaydi) | barcha turdagi role va xodimlar; kirish jurnali |
| `DIRECTOR` | to‘liq (access tekshirilmaydi) | faqat `MANAGER` role va xodimlari |
| `MANAGER` | faqat role’iga berilgan access’lar | hech kimni (boshqaruv API → `403`) |

Qoidalar **service qatlamida** majburiy tekshiriladi (frontend faqat yashiradi):
DIRECTOR ADMIN/DIRECTOR yarata olmaydi, o‘zgartira olmaydi va xodimni MANAGER’dan yuqoriga ko‘tara olmaydi;
hech kim o‘zini bloklay olmaydi va o‘z role’ini o‘zgartira olmaydi; oxirgi faol ADMIN bloklanmaydi va ADMIN’likdan chiqmaydi.
Access’lar tokenga yozilmaydi — har so‘rovda bazadan olinadi, shuning uchun o‘zgarish qayta login’siz darhol kuchga kiradi.

### Kirish va sessiya

- **Username**: 3–32 belgi, `a-z 0-9 _ .`, katta-kichik harfga sezgir emas (kichik harfda saqlanadi).
- **Parol siyosati** (backend’da majburiy, frontend’da jonli ko‘rsatiladi): kamida 8 belgi, kamida 1 harf va 1 raqam,
  ko‘pi bilan 72 bayt (bcrypt chegarasi), username bilan bir xil emas → aks holda `400 WEAK_PASSWORD`.
  Bazada faqat bcrypt (cost 12).
- **Doimiy parol**: xodimni yaratayotgan ADMIN/DIRECTOR parolni o‘zi yozadi yoki panelda **Generatsiya** qiladi
  (12 belgi, brauzerda `crypto.getRandomValues`). Shu parol butun umr ishlaydi: kirishda hech narsa o‘zgarmaydi va
  qayta generatsiya qilinmaydi. Server parolni generatsiya qilmaydi, saqlamaydi (faqat hash) va javobda qaytarmaydi.
- **Admin/direktor parolni o‘zgartiradi** (xodimlar sahifasi → “Parolni o‘zgartirish”, `PUT /api/users/:id/password`):
  yangi doimiy parol, `token_version++`, qulf ochiladi, xodimning barcha sessiyalari yopiladi.
- **Xodim o‘z parolini o‘zgartiradi** (header → “Parolni o‘zgartirish”, ixtiyoriy): joriy parol tekshiriladi, yangisi
  eskisidan farqli bo‘lishi shart. Muvaffaqiyatda `token_version++`, barcha refresh tokenlar bekor, joriy qurilmaga yangi juftlik.
- **Login**: user topilmasa ham bcrypt bilan solishtiriladi (vaqt bo‘yicha username borligini bilib bo‘lmaydi), xabar doim
  “Username yoki parol noto‘g‘ri”. 5 ta ketma-ket xato → 15 daqiqa qulf. Shu username yoki IP’dan 15 daqiqada ≥3 xato →
  captcha majburiy. Har urinish `login_attempts` ga yoziladi.
- **Captcha**: o‘zimizniki (`svg-captcha`), javob `HMAC-SHA256(CAPTCHA_SECRET)` bilan, 2 daqiqa, bir martalik. Ochiq buyurtma formasida har doim.
- **Tokenlar**: access JWT HS256 15 daqiqa (`{ sub, rt, tv }`), refresh 48 bayt tasodifiy, bazada sha256, 7 kun, har refresh’da rotatsiya.
  `tv` — `users.token_version`: parol o‘zgartirilsa versiya oshadi va **eski access tokenlar darhol** `401 TOKEN_REVOKED`.
  Bekor qilingan refresh qayta kelsa — o‘g‘irlik belgisi, xodimning barcha sessiyalari yopiladi.
  Bloklangan xodimning amaldagi access tokeni ham darhol `401`.
- **Rate-limit (IP)**: `/api` 300, login 20, captcha 30, refresh 60, ochiq buyurtma 10 — har biri 15 daqiqada.
- **Frontend**: tokenlar `localStorage` da (frontend va backend turli domenda). `dangerouslySetInnerHTML` ishlatilmaydi,
  captcha SVG `<img src="data:...">` orqali. 401 → bitta umumiy refresh (tablar orasida ham navbat).
- Muddati o‘tgan captcha, refresh token va 90 kundan eski kirish jurnali har 10 daqiqada tozalanadi.

### Yangi sahifa yoki amal qo‘shish

1. **Baza** — yangi migratsiya fayli `code/database/migrations/005_<nom>.sql` (idempotent):
   ```sql
   INSERT INTO pages (code, name, sort_order) VALUES ('SUPPLIER', 'Yetkazib beruvchilar', 4) ON CONFLICT (code) DO NOTHING;
   INSERT INTO accesses (page_id, action, code)
   SELECT p.id, a.action, p.code || '_' || a.action
   FROM (VALUES ('VIEW'), ('CREATE'), ('UPDATE')) AS a(action) JOIN pages p ON p.code = 'SUPPLIER'
   ON CONFLICT (code) DO NOTHING;
   ```
   Keyin `npm run db:migrate`.
2. **Backend** — marshrutga `authenticate` + `requireAccess('SUPPLIER_VIEW')` (POST → `_CREATE`, PUT/PATCH → `_UPDATE`,
   DELETE → `_DELETE`, arxivlash → `_ARCHIVE`, tasdiqlash → `_APPROVE`). Oddiy CRUD bo‘lsa — `registry.js` ga `page: 'SUPPLIER'` bilan resurs qo‘shish kifoya.
3. **Frontend** — [App.jsx](code/frontend/src/App.jsx) da `<ProtectedRoute access="SUPPLIER_VIEW">`, [PanelLayout.jsx](code/frontend/src/components/layout/PanelLayout.jsx)
   dagi `PANEL_MENU` ga qator, har bir tugmani `<Can access="SUPPLIER_CREATE">…</Can>` ichiga oling.
4. **Test** — [test/auth.test.js](code/backend/test/auth.test.js) ga access’siz `403` / access bilan `200` tekshiruvi.

## Telegram bot

Ixtiyoriy: `TELEGRAM_BOT_TOKEN` bo‘lmasa bot o‘chiq va hech narsa yuborilmaydi. Webhook usulida, tashqi kutubxonasiz
(Node’ning o‘zidagi `fetch`). Kod: [code/backend/src/modules/tgbot/](code/backend/src/modules/tgbot/) —
`telegram.service.js` (Bot API, HTML, bo‘lish), `telegram.messages.js` (matn va tugmalar), `telegram.notify.js`
(shop hodisalariga obuna — bildirishnomalar), `telegram.reports.js` (hisobot matnlari, kunlik hisobot),
`telegram.bot.js` (buyruqlar, tugmalar, menyu). Buyurtma ma’lumoti va statistika faqat shop modulining public API’sidan olinadi.

**Huquq:** admin = `TELEGRAM_ADMIN_CHAT_IDS` dagi chat. Boshqalar faqat `/start` va `/yordam` ni ishlata oladi, qolganiga «Ruxsat yo‘q».

| Buyruq | Tavsif |
|--------|--------|
| `/start` | chat ID’ni aytadi (uni `TELEGRAM_ADMIN_CHAT_IDS` ga qo‘shish uchun) |
| `/yordam` | buyruqlar ro‘yxati |
| `/yangi` | `new` holatidagi buyurtmalar (ko‘pi bilan 20 ta) |
| `/buyurtma <raqam>` | to‘liq tafsilot va holat tugmalari |
| `/buyurtmalar` | oxirgi 5 ta buyurtma |
| `/qidir <matn>` | telefon (qisman, faqat raqamlar) yoki mijoz ismi bo‘yicha, oxirgi 10 ta |
| `/bugun`, `/hafta`, `/oy` | bugun / shu hafta (dushanbadan) / shu oy: soni, holatlar kesimi, tushum va o‘rtacha chek (bekor qilinganlarsiz) |
| `/top` | oxirgi 7 kunda eng ko‘p sotilgan 10 ta mahsulot |
| `/qoldiq` | qoldig‘i `TELEGRAM_LOW_STOCK_THRESHOLD` dan oshmaydigan mahsulotlar |
| `/holat` | server uptime, baza (`SELECT 1` va vaqti), Node versiyasi, xotira |

**Inline tugmalar.** Yangi buyurtma xabari va `/buyurtma` javobi ostida faqat ruxsat etilgan keyingi holatlar:
`new` → ✅ Tasdiqlash / ❌ Bekor qilish, `confirmed` → 📦 Tayyor / ❌, `shipped` → 🤝 Topshirildi / ❌.
`callback_data` = `st:<id>:<status>` qat’iy tekshiriladi. Holat panel bilan **bir xil** `orders.service.changeStatus`
orqali o‘zgaradi (o‘tish qoidalari, bekor qilinganda qoldiq qaytadi); xabar yangi holat, kim va qachon o‘zgartirgani bilan
yangilanadi. Boshqa admin allaqachon o‘zgartirgan bo‘lsa — «Holat allaqachon o‘zgargan» va joriy holat ko‘rsatiladi.
Boshqa adminlarga bildirishnoma ketadi, tugmani bosganning o‘ziga — yo‘q.

**Avtomatik xabarlar** (shop moduli buyurtma bilan bir tranzaksiyada `shop.order_created` / `shop.order_status_changed`
hodisasini `event_outbox` ga yozadi, tgbot uni fonda o‘qib yuboradi — server o‘chib qolsa ham xabar yo‘qolmaydi;
Telegram xatosi buyurtmani buzmaydi va faqat log’ga yoziladi):
yangi buyurtma, holat o‘zgarishi, kam qoldiq (faqat chegarani kesib o‘tgan buyurtmada, takrorlanmaydi),
kunlik hisobot (`TELEGRAM_DAILY_REPORT_TIME` da; sana `telegram_state` jadvalida atomar band qilinadi —
restart’dan keyin ham bir kunda bir marta). Barcha xabarlar `parse_mode=HTML`, foydalanuvchi matni escape qilinadi,
4096 belgidan uzunlari bo‘lib yuboriladi. Sana/vaqt — Asia/Tashkent.

**Ishga tushirish:**
1. `.env` ga `TELEGRAM_*` ni yozing. Yangi migratsiyalar (005, 006) server ishga tushganda o‘zi qo‘llanadi (yoki `npm run db:migrate`).
2. Webhook’ni bir marta ro‘yxatdan o‘tkazing:
   `curl "https://api.telegram.org/bot<TOKEN>/setWebhook" -d url=https://<domen>/api/telegram/webhook -d secret_token=<SECRET> -d 'allowed_updates=["message","callback_query"]'`
3. Backendni qayta ishga tushiring: buyruqlar menyusi (`setMyCommands`) va kunlik hisobot taymeri o‘zi yoqiladi.

## Deploy: Supabase + Render + Vercel

### 1. Baza — Supabase

1. https://supabase.com da yangi loyiha yarating, baza parolini saqlang.
2. **Connect** → **Session pooler** URI’ni oling (Render IPv4 ishlatadi, to‘g‘ridan-to‘g‘ri ulanish manzili IPv6 — ishlamasligi mumkin):
   `postgresql://postgres.<ref>:<PAROL>@aws-0-<region>.pooler.supabase.com:5432/postgres`
3. Jadvallar — ikki yo‘ldan biri:
   - **yangi** baza: kompyuteringizda `code/backend/.env` ga shu `DATABASE_URL` ni yozing va `npm run db:init`;
   - **mavjud** baza (oldingi versiya): `npm run db:migrate` (yoki SQL Editor’da hali bajarilmagan `002`–`004`).
4. Admin: `DATABASE_URL`, `ADMIN_USERNAME`, `ADMIN_INITIAL_PASSWORD` bilan kompyuteringizdan `npm run db:seed-admin`
   (yoki Render’da `ADMIN_INITIAL_PASSWORD` ni kiriting — admin yo‘q bo‘lsa shu parol bilan yaratiladi, mavjud admin o‘zgarmaydi).
   Ishingiz tugagach `.env` dagi Supabase `DATABASE_URL` ni o‘chirib qo‘ying.

### 2. Backend — Render

1. https://render.com → **New → Blueprint** → shu GitHub repozitoriyni tanlang ([render.yaml](render.yaml) o‘qiladi).
   Qo‘lda yaratsangiz: **Web Service**, Root Directory `code/backend`, Build `npm ci --omit=dev`,
   Start `npm run db:migrate && npm start`, Health check `/api/health`.
2. Environment (qo‘lda kiritiladiganlar):
   - `DATABASE_URL` — Supabase Session pooler;
   - `FRONTEND_URL` — Vercel manzili (3-qadamdan keyin), oxirida `/` siz;
   - `JWT_ACCESS_SECRET`, `CAPTCHA_SECRET` — Blueprint o‘zi yaratadi (qo‘lda yaratsangiz — ikkita har xil uzun qator);
   - `NODE_ENV=production`.
3. Tekshirish: `https://<servis>.onrender.com/api/health`.
   Bepul tarifda servis 15 daqiqa so‘rov bo‘lmasa uxlaydi — birinchi so‘rov ~1 daqiqa kechikishi mumkin.

### 3. Frontend — Vercel

1. https://vercel.com → **Add New → Project** → repozitoriyni tanlang.
2. **Root Directory**: `code/frontend` (Framework: Vite, Build: `npm run build`, Output: `dist`).
3. Environment Variable: `VITE_API_URL=https://<servis>.onrender.com/api` (build vaqtida o‘qiladi — o‘zgartirsangiz, qayta deploy qiling).
4. Deploy’dan keyin Vercel manzilini Render’dagi `FRONTEND_URL` ga yozing va backendni qayta ishga tushiring.

[vercel.json](code/frontend/vercel.json) barcha marshrutlarni `index.html` ga yo‘naltiradi — `/panel/users` kabi sahifalar yangilanganda 404 bermaydi.

## Ko‘p uchraydigan muammolar

| Belgi | Sabab va yechim |
|-------|-----------------|
| `Server ishga tushmadi — sozlamalar yetarli emas` | Xabarda ko‘rsatilgan env’ni qo‘shing (`JWT_ACCESS_SECRET`, `CAPTCHA_SECRET`, production’da `DATABASE_URL`, `FRONTEND_URL`) |
| `password authentication failed` | `.env` dagi `DB_PASSWORD` yoki `DATABASE_URL` paroli noto‘g‘ri |
| `ECONNREFUSED ...5432` | Lokal PostgreSQL ishlamayapti (Windows: Services → postgresql → Start) |
| `ENOTFOUND` / `ENETUNREACH` (Supabase) | To‘g‘ridan-to‘g‘ri ulanish o‘rniga **Session pooler** manzilini ishlating |
| Brauzerda CORS xatosi | Backenddagi `FRONTEND_URL` frontend manzili bilan aynan mos emas |
| Admin: “Username yoki parol noto‘g‘ri” / parol esdan chiqdi | `.env` ga `ADMIN_INITIAL_PASSWORD` yozing va `npm run db:seed-admin -- --reset` (qulf ham ochiladi). Yoki boshqa ADMIN “Parolni o‘zgartirish” qiladi |
| `ADMIN_INITIAL_PASSWORD .env da berilmagan` | `.env` ga admin parolini yozing va buyruqni qayta ishga tushiring |
| `Akkaunt vaqtincha bloklangan` | 15 daqiqa kuting yoki ADMIN/DIRECTOR xodimni “Faollashtirish” qiladi (qulf olinadi) |
| Frontend: "Serverga ulanib bo‘lmadi" | Backend ishga tushmagan yoki `VITE_API_URL` noto‘g‘ri |
| `429 So'rovlar juda ko'p` | Rate-limit; 15 daqiqa kuting |

## Git

Asosiy tarmoq `master`. O‘zgarishlarni alohida tarmoqda bajaring va kichik, mazmunli commitlar qiling.

## AI agenti bilan ishlash

Claude Code yangi suhbatni boshlaganda [CLAUDE.md](CLAUDE.md) ko‘rsatmalariga amal qilib, loyiha holati haqida qisqa hisobot beradi.
