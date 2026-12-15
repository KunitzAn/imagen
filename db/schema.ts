import { bigint, date, index, integer, jsonb, numeric, pgTable, primaryKey, serial, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'

/**
 * Деньги. `numeric`, а не `real`: цена картинки 2,8275 монеты в
 * 4-байтовом float не представима точно, а `daily_budget.coins` копит сумму
 * таких чисел за день и к вечеру уезжает. Режим `number` — чтобы в коде
 * были обычные числа, а не строки.
 */
const coins = (name: string) => numeric(name, { precision: 10, scale: 4, mode: 'number' })

// ───────────────────────────── Вход ─────────────────────────────
// Таблицы ниже взяты из fuel почти как есть. Отличие одно, но важное:
// у пользователя появилась роль, а список допущенных почт вынесен в
// `allowed_emails`. В fuel белого списка нет вовсе — туда может войти кто
// угодно, и для дневника калорий это полбеды. Здесь каждый вход тратит
// деньги, поэтому пускаем только владелицу и тех, кого она добавила.

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  /** 'owner' | 'member'. Роль owner получает тот, чей адрес совпал с OWNER_EMAIL. */
  role: text('role').notNull().default('member'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * Кому владелица выдала доступ. Отдельной механики приглашений нет:
 * приглашённый просто заходит на сайт и получает код на свою почту, как все.
 * Строку не удаляем, а гасим `revokedAt` — чтобы было видно, кому доступ
 * выдавали и когда забрали.
 */
export const allowedEmails = pgTable('allowed_emails', {
  email: text('email').primaryKey(),
  invitedBy: integer('invited_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
})

/**
 * Коды входа: 6 цифр в письме. Хранится хеш, не сам код.
 * Не ссылка — Resend заворачивает ссылки в трекинг-редирект, который рвётся.
 */
export const loginCodes = pgTable(
  'login_codes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    /** Неверных попыток: код всего 6 цифр, короткий срок жизни от перебора не спасёт. */
    attempts: integer('attempts').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('login_codes_hash_uidx').on(t.codeHash)],
)

/** Только для ограничения частоты запросов кода. Фронтенд это не читает. */
export const loginCodeRequests = pgTable('login_code_requests', {
  id: serial('id').primaryKey(),
  email: text('email').notNull(),
  ip: text('ip').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * Passkey (Face ID). Второй способ входа рядом с кодом, не вместо: ключ
 * живёт в связке ключей iCloud и переживает очистку данных браузера.
 * Приватного ключа тут нет и быть не может, он не покидает устройство.
 */
export const passkeys = pgTable(
  'passkeys',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    publicKey: text('public_key').notNull(),
    /** bigint, а не integer: по спеке это uint32, в знаковый int4 не влезает. */
    counter: bigint('counter', { mode: 'number' }).notNull().default(0),
    transports: text('transports'),
    label: text('label'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  },
  (t) => [index('passkeys_user_idx').on(t.userId)],
)

/**
 * Токены для ИИ. В отличие от fuel, их у пользователя много: свой токен
 * Клоду, свой ChatGPT, свой скрипту — чтобы отзывать по отдельности и
 * видеть в галерее, кто именно сделал генерацию.
 *
 * Хранится только SHA-256, сырой токен показывается один раз при выпуске.
 * Отозванный не удаляем: на него ссылаются генерации, и расход должен
 * остаться в истории.
 */
export const apiTokens = pgTable(
  'api_tokens',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Имя для себя: 'claude', 'chatgpt', 'vscode'. Попадает в generations.client. */
    name: text('name').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => [index('api_tokens_user_idx').on(t.userId)],
)

// ──────────────────────── Задания и деньги ────────────────────────

/**
 * Одна генерация. Картинок тут нет, только данные о задании: оригиналы
 * лежат в архиве Neon, миниатюры в KV.
 *
 * Строку не удаляем никогда, даже когда картинку убрали из галереи
 * (`deletedAt`): иначе собьётся учёт расходов.
 */
export const generations = pgTable(
  'generations',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id),
    /** 'web' или имя токена. Видно в галерее: кто сделал эту картинку. */
    client: text('client').notNull(),
    /** Какой именно токен, если пришло не со страницы. Имена могут повторяться. */
    tokenId: integer('token_id').references(() => apiTokens.id),
    idempotencyKey: text('idempotency_key').notNull(),
    /**
     * Хеш параметров запроса. Нужен дважды: отличить повтор того же ключа с
     * другими параметрами (это 409) и поймать ИИ, который шлёт один и тот же
     * промпт дважды с разными ключами — такой повтор отсекаем по времени.
     */
    requestHash: text('request_hash').notNull(),

    model: text('model').notNull(),
    prompt: text('prompt').notNull(),
    aspectRatio: text('aspect_ratio').notNull(),
    resolution: text('resolution').notNull(),
    referenceUrls: jsonb('reference_urls').notNull().default([]),

    /** id задания на стороне Yes AI. */
    providerId: text('provider_id'),
    /** submitting | queued | running | done | failed | unknown */
    status: text('status').notNull(),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),

    /** Сколько зарезервировали в дневном лимите до отправки задания. */
    reservedCoins: coins('reserved_coins').notNull(),
    /** Сколько списал Yes AI на самом деле. Приходит вместе с результатом. */
    spentCoins: coins('spent_coins'),

    width: integer('width'),
    height: integer('height'),
    mime: text('mime'),
    sizeBytes: integer('size_bytes'),

    /** Ключ оригинала в архиве. Пусто, пока картинка не готова. */
    archiveKey: text('archive_key'),
    /** Отмечена звёздочкой: при автоматической чистке архива не трогается. */
    starredAt: timestamp('starred_at', { withTimezone: true }),

    /** Календарный день для дневного лимита. Отдельно от createdAt — он в UTC. */
    day: date('day').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    checkedAt: timestamp('checked_at', { withTimezone: true }),
    /**
     * Захват задания при дозагрузке. `syncGeneration` зовут и страница, и
     * cron, иногда одновременно — кто первым обновил строку с
     * `locked_until < now()`, тот и работает.
     */
    lockedUntil: timestamp('locked_until', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    /**
     * Повтор с тем же ключом возвращает уже созданное задание и ничего не
     * тратит. Ключ уникален в пределах пользователя и клиента, а не глобально:
     * у разных людей токены могут называться одинаково.
     */
    uniqueIndex('generations_idem_uidx').on(t.userId, t.client, t.idempotencyKey),
    /** Для cron: найти незавершённые, давно не проверявшиеся. */
    index('generations_status_idx').on(t.status, t.checkedAt),
    /** Для галереи: своя история по убыванию даты. */
    index('generations_user_idx').on(t.userId, t.createdAt),
    /** Для отсечки повторов одного промпта с разными ключами идемпотентности. */
    index('generations_hash_idx').on(t.userId, t.requestHash, t.createdAt),
  ],
)

/**
 * Дневной лимит расходов. Отдельная строка на день, а не подсчёт суммы по
 * `generations`: в Postgres запросы идут параллельно, и вторая транзакция не
 * видит незакоммиченную первую — два одновременных задания обошли бы лимит.
 * `INSERT ... ON CONFLICT DO UPDATE` берёт блокировку строки, и они
 * выстраиваются в очередь.
 *
 * `scope` сейчас всегда 'all' — лимит общий на кошелёк, потому что монеты
 * общие и платит за них владелица. Колонка заведена сразу, чтобы личные
 * лимиты (`user:7`) стали новыми строками, а не переделкой денежной логики.
 */
export const dailyBudget = pgTable(
  'daily_budget',
  {
    day: date('day').notNull(),
    scope: text('scope').notNull().default('all'),
    coins: coins('coins').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.scope] })],
)
