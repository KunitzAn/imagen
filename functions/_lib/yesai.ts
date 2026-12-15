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
  results?: {
    user_data?: {
      /** Купленные монеты. Списываются как `spent_rpoints`. */
      rpoints?: number
      /** Пополняемые монеты (триал, пакет). Списываются как `spent_regenerating_rpoints`. */
      regenerating_rpoints?: number
      /** Баллы. Чем отличаются от монет — пока не выяснено. */
      points?: number
      /** 0 — Demo. Проверено 15.12.2026: API на нём работает. */
      tariff_id?: number
    }
  }
}

export interface Balance {
  /** Сколько всего можно потратить на генерацию: оба кошелька вместе. */
  coins: number
  /** Купленные монеты. */
  mainCoins: number
  /** Пополняемые монеты. */
  regeneratingCoins: number
  /** Баллы. В сумму не входят: не подтверждено, что ими платят за генерацию. */
  points: number
  tariffId: number
}

/**
 * Баланс монет. Запрос бесплатный, им же проверяем, что ключ рабочий.
 *
 * ⚠️ Кошельков два, и смотреть только на `rpoints` нельзя. На свежем
 * аккаунте `rpoints` равен нулю, а три триальные монеты лежат в
 * `regenerating_rpoints` — именно их кабинет показывает как «Баланс монет».
 * Проверено на живом ответе 15.12.2026.
 */
export async function getBalance(token: string): Promise<Balance & { raw: UserInfo }> {
  const raw = await yesaiFetch<UserInfo>(token, '/v2/users/me')
  const u = raw.results?.user_data ?? {}
  const mainCoins = u.rpoints ?? 0
  const regeneratingCoins = u.regenerating_rpoints ?? 0
  return {
    coins: mainCoins + regeneratingCoins,
    mainCoins,
    regeneratingCoins,
    points: u.points ?? 0,
    tariffId: u.tariff_id ?? 0,
    raw,
  }
}
