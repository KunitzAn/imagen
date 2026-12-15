/**
 * Тонкая обёртка над HTTP Yes AI. Ничего не решает и не повторяет запросы,
 * только ходит и разбирает ответ. Логика провайдера будет выше, в
 * `_lib/provider/yesai.ts` на этапе 1.
 *
 * Факты про API — в docs/yesai-api.md.
 */
const BASE = 'https://api.yesai.su'

export interface YesAiError {
  status: number
  /** Машинный код из их `message`, например `NOT_ENOUGH_RPOINTS`. */
  code: string
  /** Текст для человека. */
  message: string
}

export class YesAiFailure extends Error {
  constructor(readonly info: YesAiError) {
    super(`${info.status} ${info.code}`)
    this.name = 'YesAiFailure'
  }
}

/**
 * Запрос к Yes AI. Токен в логи не попадает никогда — ни в сообщении об
 * ошибке, ни в тексте ответа.
 *
 * ⚠️ Повторять автоматически нельзя ничего, кроме GET: запрос на создание
 * задания мог дойти, и повтор спишет монеты второй раз.
 */
export async function yesaiFetch<T>(
  token: string,
  path: string,
  init?: { method?: 'GET' | 'POST'; body?: unknown; signal?: AbortSignal },
): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: init?.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    ...(init?.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    ...(init?.signal ? { signal: init.signal } : {}),
  })

  const text = await res.text()
  let parsed: unknown = null
  try {
    parsed = JSON.parse(text)
  } catch {
    // не JSON — ниже отдадим как есть, обрезав
  }

  if (!res.ok) {
    const body = parsed as { message?: string } | null
    throw new YesAiFailure({
      status: res.status,
      code: body?.message ?? 'UNKNOWN',
      message: errorText(res.status, body?.message),
    })
  }

  return parsed as T
}

/** Человеческий текст по коду ошибки. Таблица — в docs/yesai-api.md. */
function errorText(status: number, code?: string): string {
  switch (code) {
    case 'UNAUTHORIZED':
      return 'Ключ Yes AI не подходит'
    case 'NOT_ENOUGH_RPOINTS':
      return 'В Yes AI закончились монеты'
    case 'PROMPT_NSFW_WORDS':
    case 'PROMPT_EN_NSFW_WORDS':
      return 'Промпт не прошёл фильтр, перефразируй'
    case 'TASK_LIMIT_EXCEEDED':
      return 'Слишком много заданий сразу, подожди'
    case 'VERSION_DEPRECATED':
    case 'VERSION_REMOVED':
      return 'Эту модель отключили, выбери другую'
    case 'TOO_MANY_REQUESTS':
      return 'Слишком часто, подожди'
    case 'INTERNAL_SERVER_ERROR':
      return 'Сбой на стороне Yes AI'
    default:
      if (code?.endsWith('_IS_EMPTY')) return `Не заполнено: ${code.replace('_IS_EMPTY', '')}`
      if (code?.endsWith('_NOT_VALID')) return `Неверное значение: ${code.replace('_NOT_VALID', '')}`
      return `Yes AI ответил ${status}`
  }
}

export interface UserInfo {
  results?: { user_data?: { rpoints?: number } }
}

/** Баланс монет. Запрос бесплатный, им же проверяем, что ключ рабочий. */
export async function getBalance(token: string): Promise<{ coins: number; raw: UserInfo }> {
  const raw = await yesaiFetch<UserInfo>(token, '/v2/users/me')
  return { coins: raw.results?.user_data?.rpoints ?? 0, raw }
}
