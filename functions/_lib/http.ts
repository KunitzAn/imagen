/** Ответ JSON. */
export function json(data: unknown, init?: ResponseInit): Response {
  // Через Headers, а не через spread объекта: ответу может понадобиться два
  // Set-Cookie сразу, а в обычном объекте второй ключ затёр бы первый.
  const headers = new Headers(init?.headers)
  headers.set('content-type', 'application/json; charset=utf-8')
  return new Response(JSON.stringify(data), { ...init, headers })
}

/**
 * Ошибка всегда в одном виде, см. README: код машине, текст человеку.
 * `{ "error": { "code": "DAILY_LIMIT", "message": "Дневной лимит исчерпан" } }`
 */
export function error(status: number, code: string, message: string): Response {
  return json({ error: { code, message } }, { status })
}

/**
 * Сравнение секретов за постоянное время. Обычное `===` выходит из цикла на
 * первом несовпавшем символе, и по времени ответа секрет можно подобрать по
 * букве. Здесь же проходим всю длину всегда.
 *
 * Длины сравниваем отдельно и до цикла: она и так видна по длине запроса,
 * скрывать её нечего.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** Токен из заголовка `Authorization: Bearer <...>`, иначе `null`. */
export function bearer(request: Request): string | null {
  const header = request.headers.get('Authorization')
  if (!header?.startsWith('Bearer ')) return null
  return header.slice('Bearer '.length).trim() || null
}

/**
 * Простая защита от cross-site POST: Origin должен совпадать с ожидаемым
 * хостом приложения (`APP_URL`), а не с хостом самого запроса — локально
 * Vite и Functions живут на разных портах, хотя это одно приложение.
 */
export function sameOrigin(request: Request, appUrl: string): boolean {
  const origin = request.headers.get('Origin')
  if (!origin) return true // не браузерный запрос или переход по ссылке
  try {
    return new URL(origin).host === new URL(appUrl).host
  } catch {
    return false
  }
}

export async function readJson<T = unknown>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T
  } catch {
    return null
  }
}
