/**
 * Переменные окружения Pages Functions: secrets и vars из дашборда, плюс
 * биндинги. Локально то же самое читается из `.dev.vars`, см.
 * `.dev.vars.example`. Что из этого Secret, а что Text — в SETUP.md, шаг 8.
 */
export interface Env {
  // --- база ---
  /** Neon. Хост обязан содержать `-pooler`, иначе кончатся соединения. */
  DATABASE_URL: string

  // --- секреты, каждый из своего `openssl rand -hex 32` ---
  /** Подпись куки сессии. */
  SESSION_SECRET: string
  /** Подпись временных ссылок на картинки для ИИ. */
  SIGNING_KEY: string
  /** Общий секрет мини-воркера с расписанием и роута `/api/cron/sync`. */
  CRON_SECRET: string
  /** Временный, только для отладочных роутов этапа 0. Потом удалить. */
  DEV_TOKEN: string

  // --- вход по почте ---
  RESEND_API_KEY: string
  /** "Имя <почта>" — только подтверждённый в Resend домен. */
  LOGIN_EMAIL_FROM: string
  /**
   * Почта владелицы: этот адрес получает роль `owner`. Все остальные живут
   * в таблице `allowed_emails`. Без этой проверки код входа сможет
   * запросить кто угодно и тратить монеты — в fuel белого списка нет,
   * его мы дописываем сами.
   */
  OWNER_EMAIL: string
  /** Базовый адрес, для проверки Origin. */
  APP_URL: string

  // --- Yes AI ---
  YESAI_TOKEN: string
  /** `"1"` — заглушки вместо генерации, монеты не тратятся. */
  YESAI_MOCK: string
  /** Дневной лимит в монетах. Монета ≈ 1,21 ₽, картинка 2K ≈ 2,83 монеты. */
  DAILY_LIMIT_COINS: string

  // --- архив: Neon Object Storage, S3-совместимый ---
  ARCHIVE_ENDPOINT: string
  ARCHIVE_BUCKET: string
  ARCHIVE_KEY_ID: string
  ARCHIVE_SECRET: string

  // --- биндинги ---
  /** KV: миниатюры галереи и референсы. Оригиналы лежат в архиве. */
  IMAGES: KVNamespace
}
