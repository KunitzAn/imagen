/**
 * Временный роут этапа 0: проверяем, что ключ Yes AI рабочий и что их API
 * вообще доступен с Cloudflare. Запрос `GET /v2/users/me` у них бесплатный,
 * монеты не тратятся.
 *
 * Закрыт одним общим токеном `DEV_TOKEN` — не сессией и не `api_tokens`,
 * потому что ни базы, ни авторизации на этапе 0 ещё нет.
 *
 *     curl -H "Authorization: Bearer <DEV_TOKEN>" \
 *          https://imagen.kunitcan.online/api/dev/balance
 *
 * ⚠️ Удалить вместе со всей папкой `api/dev/` в конце этапа 0.
 */
import type { Env } from '../../_lib/env'
import { bearer, error, json, timingSafeEqual } from '../../_lib/http'
import { getBalance, YesAiFailure } from '../../_lib/yesai'

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  // «Переменная не задана» и «токен не подходит» — разные беды, и лечатся
  // по-разному: первая в дашборде, вторая сверкой значения. Раньше обе
  // отвечали одинаковым 401, и было не понять, куда смотреть.
  if (!ctx.env.DEV_TOKEN) {
    return error(500, 'NO_DEV_TOKEN', 'DEV_TOKEN не задан в переменных окружения Pages')
  }

  const token = bearer(ctx.request)
  if (!token) return error(401, 'UNAUTHORIZED', 'Нужен заголовок Authorization: Bearer <DEV_TOKEN>')
  if (!timingSafeEqual(token, ctx.env.DEV_TOKEN)) {
    return error(401, 'UNAUTHORIZED', 'DEV_TOKEN не подходит')
  }

  if (!ctx.env.YESAI_TOKEN) {
    return error(500, 'NO_YESAI_TOKEN', 'YESAI_TOKEN не задан в переменных окружения')
  }

  try {
    const { coins, raw } = await getBalance(ctx.env.YESAI_TOKEN)
    // raw отдаём целиком намеренно: на этапе 0 надо своими глазами увидеть,
    // как реально выглядит ответ, и какой из балансов в кабинете ему
    // соответствует. Ключа в этом ответе нет.
    return json({ coins, raw })
  } catch (e) {
    if (e instanceof YesAiFailure) {
      return error(502, e.info.code, e.info.message)
    }
    // Сюда попадаем, если до Yes AI вообще не достучались: таймаут, обрыв,
    // блокировка. Это отдельный от их ошибок случай, и он важен для этапа 0.
    return error(502, 'UNREACHABLE', `Не достучались до Yes AI: ${(e as Error).message}`)
  }
}
