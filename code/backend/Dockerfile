# Backend image. Build context = code/ papkasi (chunki skriptlar ../database ni o'qiydi)
#   docker build -f code/backend/Dockerfile -t qurilish-backend code
FROM node:22-alpine

WORKDIR /app/backend

# 1) Avval faqat package fayllar -> npm ci. Kod o'zgarsa ham bu qatlam keshdan olinadi (tez build)
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# 2) Keyin kodning o'zi va SQL fayllar
COPY backend/ ./
COPY database/ /app/database/

ENV NODE_ENV=production
EXPOSE 5000

# Har ishga tushishda: yangi migratsiyalar -> (bo'lsa) boshlang'ich admin -> server
CMD ["sh", "-c", "npm run db:migrate && npm run db:seed-admin -- --only-with-env && npm start"]
