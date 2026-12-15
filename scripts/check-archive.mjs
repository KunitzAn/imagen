/**
 * Проверка архива: кладём файл в бакет Neon Object Storage, получаем на него
 * presigned-ссылку и тут же пробуем скачать обратно.
 *
 * Это локальный скрипт, а не часть сервиса. В Pages Functions AWS SDK не
 * поедет: он тяжёлый и написан под Node, а там 10 мс процессорного времени.
 * Сервис подписывает SigV4 руками на Web Crypto, см. `_lib/store/neon.ts`.
 * Здесь SDK нужен только чтобы один раз убедиться, что бакет и ключи живые.
 *
 * Запуск:  node --env-file=.env scripts/check-archive.mjs
 *
 * В `.env` нужны четыре значения из Neon → Object storage. Neon выдаёт их
 * под именами AWS_*, сервис использует свои ARCHIVE_* — скрипт понимает оба.
 */
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

const endpoint = process.env.ARCHIVE_ENDPOINT ?? process.env.AWS_ENDPOINT_URL_S3
const bucket = process.env.ARCHIVE_BUCKET ?? 'imagen-archive'
const accessKeyId = process.env.ARCHIVE_KEY_ID ?? process.env.AWS_ACCESS_KEY_ID
const secretAccessKey = process.env.ARCHIVE_SECRET ?? process.env.AWS_SECRET_ACCESS_KEY
const region = process.env.AWS_REGION ?? 'eu-central-1'

const missing = Object.entries({ endpoint, accessKeyId, secretAccessKey })
  .filter(([, v]) => !v)
  .map(([k]) => k)

if (missing.length) {
  console.error(`Не хватает значений в .env: ${missing.join(', ')}`)
  console.error('Возьми их в Neon → Object storage → ключ доступа.')
  process.exit(1)
}

// forcePathStyle: у Neon адрес вида <endpoint>/<bucket>/<key>, а не
// <bucket>.<endpoint>, как у настоящего S3.
const s3 = new S3Client({
  endpoint,
  region,
  forcePathStyle: true,
  credentials: { accessKeyId, secretAccessKey },
})

const key = `check/${new Date().toISOString().slice(0, 10)}-${crypto.randomUUID()}.txt`
const body = 'Проверка архива imagen. Этот файл можно удалить.'

console.log(`Бакет:    ${bucket}`)
console.log(`Эндпоинт: ${endpoint}`)
console.log(`Ключ:     ${key}\n`)

await s3.send(
  new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: 'text/plain; charset=utf-8' }),
)
console.log('1. Запись прошла.')

const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: key }), {
  expiresIn: 3600,
})
console.log(`2. Ссылка на час получена, длина ${url.length} символов:\n   ${url}\n`)

// Главное, ради чего всё: ссылка должна открываться снаружи, без ключей.
// Если Yes AI не сможет скачать по такой же ссылке референс, мы узнаем это
// на этапе 0 и заведём отдельный публичный бакет только под референсы.
const res = await fetch(url)
const text = await res.text()

if (res.ok && text === body) {
  console.log('3. Скачалось обратно, содержимое совпало. Архив работает.')
} else {
  console.error(`3. Не скачалось: HTTP ${res.status}.`)
  console.error(text.slice(0, 500))
  process.exit(1)
}

console.log('\nЧто проверить глазами в ссылке выше:')
console.log('— заканчивается ли путь на расширение файла до знака вопроса;')
console.log('— есть ли в ней хвост X-Amz-Signature.')
console.log('От этого зависит, примет ли Yes AI такую ссылку как референс.')
