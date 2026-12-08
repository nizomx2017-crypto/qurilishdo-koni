#!/usr/bin/env bash
# VPS'da turadi: ~/qurilish-docker/deploy-remote.sh
# GitHub Actions kaliti FAQAT shu skriptni ishga tushira oladi (authorized_keys dagi command=...).
# Qabul qiladi: "<prod|test> <fe|be>"
set -euo pipefail

read -r ENV SVC EXTRA <<< "${SSH_ORIGINAL_COMMAND:-}"

case "$ENV" in prod|test) ;; *) echo "Muhit noto'g'ri: '$ENV'"; exit 1 ;; esac
case "$SVC" in
  fe) SERVICE=frontend ;;
  be) SERVICE=backend ;;
  *) echo "Servis noto'g'ri: '$SVC'"; exit 1 ;;
esac
[ -z "${EXTRA:-}" ] || { echo "Ortiqcha argument"; exit 1; }

cd "$HOME/qurilish-docker/$ENV"
echo ">> $ENV / $SERVICE: yangi image olinmoqda"
docker compose pull "$SERVICE"
echo ">> $ENV / $SERVICE: qayta ishga tushirilmoqda"
docker compose up -d --no-build "$SERVICE"
docker image prune -f > /dev/null
docker compose ps
