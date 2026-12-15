import { config } from 'dotenv'
import { defineConfig } from 'drizzle-kit'

// Читаем .dev.vars, а не .env: это единственный файл с локальными
// секретами, его же читает `wrangler pages dev`. Второй файл с тем же
// паролем от базы — лишний способ ошибиться.
config({ path: '.dev.vars' })

export default defineConfig({
  schema: './db/schema.ts',
  out: './db/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
})
