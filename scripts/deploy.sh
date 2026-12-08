#!/bin/sh
# Deploy'ni boshlash: tag yaratib GitHub'ga yuboradi -> GitHub Actions build + VPS deploy qiladi.
# Git alias orqali ishlatiladi:
#   git dprod fe   -> prod muhitga frontend
#   git dtest be   -> test muhitga backend
set -e

ENV="$1"
SVC="$2"

case "$ENV" in prod|test) ;; *) echo "Muhit noto'g'ri: '$ENV' (prod yoki test)"; exit 1 ;; esac
case "$SVC" in fe|be) ;; *) echo "Foydalanish: git d$ENV fe   yoki   git d$ENV be"; exit 1 ;; esac

# Commit qilinmagan o'zgarish bo'lsa to'xtaymiz: deploy faqat commit'dagi kodni oladi
if [ -n "$(git status --porcelain)" ]; then
  echo "Commit qilinmagan o'zgarishlar bor. Avval commit qiling:"
  git status --short
  exit 1
fi

BRANCH=$(git rev-parse --abbrev-ref HEAD)
COMMIT=$(git rev-parse --short HEAD)

if [ "$ENV" = "prod" ]; then
  [ "$BRANCH" != "master" ] && echo "Diqqat: siz '$BRANCH' branch'idasiz, master emas."
  printf "PROD ga %s deploy qilinsin? (commit %s) [ha/yo'q]: " "$SVC" "$COMMIT"
  read -r JAVOB
  [ "$JAVOB" = "ha" ] || { echo "Bekor qilindi."; exit 1; }
fi

TAG="deploy-$ENV-$SVC-$(date +%Y%m%d-%H%M%S)"
git tag "$TAG"
git push origin "$TAG"

echo ""
echo "Yuborildi: $TAG  (commit $COMMIT)"
echo "Kuzatish: https://github.com/nizomx2017-crypto/qurilishdo-koni/actions"
