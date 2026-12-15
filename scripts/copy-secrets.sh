#!/bin/sh
# Кладёт секреты из .dev.vars в буфер обмена в виде KEY=value, чтобы
# вставить их в окно Import variables в дашборде Cloudflare Pages.
#
#     sh scripts/copy-secrets.sh
#
# Ничего не печатает: значения идут сразу в буфер. Заглушки `...`
# пропускаются, так что скрипт можно гонять по мере появления значений.
#
# Если хочется, чтобы Cloudflare пометил их именно как Secret (значение
# потом не показывается), используй scripts/push-secrets.sh — он заливает
# через wrangler и тип ставит правильно. Это окно импорта может завести их
# обычным текстом.
set -eu

SRC=.dev.vars
KEYS='SESSION_SECRET SIGNING_KEY CRON_SECRET DEV_TOKEN RESEND_API_KEY YESAI_TOKEN DATABASE_URL ARCHIVE_KEY_ID ARCHIVE_SECRET'

[ -f "$SRC" ] || { echo "Нет файла $SRC." >&2; exit 1; }

out=''
names=''
skipped=''
for key in $KEYS; do
  val=$(sed -n "s/^$key=\"\(.*\)\"$/\1/p" "$SRC" | tail -1)
  case "$val" in
    ''|*...*) skipped="$skipped $key"; continue ;;
  esac
  out="$out$key=$val
"
  names="$names $key"
done

[ -n "$out" ] || { echo "Нечего копировать: все значения ещё заглушки." >&2; exit 1; }

printf '%s' "$out" | pbcopy
echo "В буфере:$names"
[ -z "$skipped" ] || echo "Пропущено, ещё не заполнено:$skipped"
echo "Вставь в окно Import variables и нажми Import .env."
