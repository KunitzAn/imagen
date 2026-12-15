# API Yes AI

Факты проверены 15.12.2026. База: `https://api.yesai.su`. В каждом запросе
заголовки `Authorization: Bearer <token>` и `Content-Type: application/json`.

Документация: [токен](https://yesai.su/ru/docs/yes_ai_api_token),
[Nano Banana](https://yesai.su/ru/docs/nanobanana),
[GPT Images](https://yesai.su/ru/docs/soraimages),
[баланс](https://yesai.su/ru/docs/user_info). Страницы собираются
JavaScript, поэтому обычная загрузка может вернуть пустой текст: тогда
открывать в браузере.

## Nano Banana: создать задание

`POST /v2/google/nanobanana/generations`

```json
{
  "version": "v.3",
  "prompt": "Предметная фотография керамической вазы, мягкий боковой свет",
  "dimensions": "3:4",
  "resolution": "2k",
  "references_urls": ["https://imagen.kunitcan.online/ref/abc.jpg"],
  "customer_id": "owner-1"
}
```

| Поле | Правила |
|---|---|
| `prompt` | Обязательно, 3-10 000 символов, любой язык |
| `customer_id` | Обязательно, 1-50 символов. Одно постоянное значение, не менять |
| `version` | `v.3` (по умолчанию), `v.2.1`, `v.2`, `v.1.pro`. Передавать всегда явно |
| `dimensions` | `21:9`, `16:9` (по умолчанию), `3:2`, `4:3`, `5:4`, `1:1`, `4:5`, `3:4`, `2:3`, `9:16` |
| `resolution` | `1k` (по умолчанию), `2k`, `4k`, `8k` (только `v.3`) |
| `references_urls` | Необязательно, 1-10 прямых ссылок на jpg, jpeg или png. Если референсов нет, поле не отправлять вовсе |
| `style` | Необязательно, не используем |

Yes AI обрезает референс по центру под выбранный `dimensions`, поэтому поля
добавляем заранее, в браузере.

Успешный ответ:

```json
{ "success": true, "message": "OK", "results": { "generation_data": { "id": 137 } } }
```

## Nano Banana: проверить статус

`GET /v2/google/nanobanana/generations/{id}`

| status | Значение | Наш статус |
|---|---|---|
| 0 | В очереди | `queued` |
| 1 | В работе | `running` |
| 2 | Готово, ссылка в `result_url` | `done` |
| 3 | Ошибка, причина в `comment_ru` | `failed` |
| 4 | Таймаут на их стороне | `failed`, повтор только вручную |

Нужные поля: `result_url`, `result_data.image_width`,
`result_data.image_height`, `result_data.image_mime_type`, `accounting`.

- Документация противоречит сама себе: в тексте ключ назван
  `generations_data`, в примере `generation_data`. Парсер должен понимать оба.
- Фактическая цена: `accounting.total_cost`. С основного баланса списывается
  `spent_rpoints`, с баланса из VIP-пакета `spent_regenerating_rpoints`.
- Списываются ли монеты при статусах 3 и 4, в документации не сказано:
  проверить по `accounting` в ответе.
- Результат живёт 60 минут, потом ссылка умирает.

## GPT Images 2.6

В первой версии выключена, включаем, когда известны цены.

- Создать: `POST /v2/sora/generations`. Те же `prompt`, `dimensions`,
  `resolution` (`1k`, `2k`, `4k`), `references_urls`, `customer_id`, плюс
  `quality`: `low`, `medium` или `high`.
- Статус: `GET /v2/sora/generations/{id}/batch`. Результат лежит в
  `results.generations_data.data[0]`.
- Первая проверка через 30 секунд, дальше раз в 10-15 секунд.

## Баланс

`GET /v2/users/me`, монеты в `results.user_data.rpoints`. Запрос бесплатный,
им же проверяем, что ключ рабочий.

## Ошибки

| Код | message | Что показать |
|---|---|---|
| 400 | `*_IS_EMPTY`, `*_NOT_VALID` | Какой параметр неверный |
| 401 | `UNAUTHORIZED` | Ключ Yes AI не подходит |
| 409 | `NOT_ENOUGH_RPOINTS` | Закончились монеты |
| 409 | `PROMPT_NSFW_WORDS`, `PROMPT_EN_NSFW_WORDS` | Промпт не прошёл фильтр, перефразировать |
| 409 | `TASK_LIMIT_EXCEEDED` | Слишком много заданий сразу, подождать |
| 410 | `VERSION_DEPRECATED`, `VERSION_REMOVED` | Модель отключили, выбрать другую |
| 429 | `TOO_MANY_REQUESTS` | Подождать и снизить частоту |
| 500 | `INTERNAL_SERVER_ERROR` | Сбой у Yes AI |

Проверку статуса можно повторять с растущей паузой. Запрос на создание
задания автоматически не повторять никогда: задание могло создаться, и
повтор спишет деньги второй раз.
