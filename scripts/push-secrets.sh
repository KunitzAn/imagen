#!/bin/sh
# Заливает секреты из .dev.vars в Cloudflare Pages одной командой.
#
#     sh scripts/push-secrets.sh
#
# Берёт только то, что действительно секрет, и только заполненное: строки с
# заглушками `...` пропускаются, так что скрипт можно гонять хоть каждый раз,
# когда появилось новое значение.
#
# Обычные переменные (YESAI_MOCK, DAILY_LIMIT_COINS, APP_URL, OWNER_EMAIL,
# LOGIN_EMAIL_FROM, ARCHIVE_BUCKET, ARCHIVE_ENDPOINT) сюда не попадают
# намеренно: их заводят в дашборде как Text. Секрет в Cloudflare после
# сохранения не показывается, а эти значения надо видеть и менять —
# YESAI_MOCK ты будешь щёлкать между 1 и 0, лимит подкручивать.
#
# APP_URL тоже не заливается: в .dev.vars он localhost, на боевом должен
# быть https://imagen.kunitcan.online.
set -eu

PROJECT=imagen
SRC=.dev.vars

# Что считаем секретом.
KEYS='SESSION_SECRET SIGNING_KEY CRON_SECRET DEV_TOKEN RESEND_API_KEY YESAI_TOKEN DATABASE_URL ARCHIVE_ENDPOINT ARCHIVE_KEY_ID ARCHIVE_SECRET'

[ -f "$SRC" ] || { echo "Нет файла $SRC. Скопируй .dev.vars.example и заполни." >&2; exit 1; }

TMP=$(mktemp)
# Файл с секретами не должен быть читаем никому, кроме тебя, даже эти секунды.
chmod 600 "$TMP"
trap 'rm -f "$TMP"' EXIT INT TERM

skipped=''
count=0
for key in $KEYS; do
  # Значение в кавычках после `KEY=`. Берём последнее вхождение.
  val=$(sed -n "s/^$key=\"\(.*\)\"$/\1/p" "$SRC" | tail -1)
  case "$val" in
    ''|*...*|'ты@example.com')
      skipped="$skipped $key"
      continue
      ;;
  esac
  printf '%s=%s\n' "$key" "$val" >> "$TMP"
  count=$((count + 1))
done

[ "$count" -gt 0 ] || { echo "Нечего заливать: все значения ещё заглушки." >&2; exit 1; }

echo "Заливаю $count секретов в проект $PROJECT:"
cut -d= -f1 "$TMP" | sed 's/^/  /'
[ -z "$skipped" ] || echo "Пропущено, ещё не заполнено:$skipped"
echo

npx wrangler pages secret bulk "$TMP" --project-name "$PROJECT"

echo
echo "Готово. Дальше: Deployments -> Retry deployment,"
echo "на лету переменные не подхватываются."
