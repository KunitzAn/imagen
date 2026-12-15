import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// PWA здесь нет намеренно: генерация без сети невозможна, а история живёт на
// сервере, так что офлайн-режим ничего полезного не даёт. Манифест и иконку
// кладём руками в public/, чтобы страницу можно было добавить на домашний
// экран, но без service worker.
export default defineConfig({
  server: {
    // `npm run dev:api` поднимает Functions отдельно (wrangler pages dev,
    // порт 8788) — без этого прокси фронтенд не видит /api/*.
    proxy: {
      '/api': 'http://localhost:8788',
      '/img': 'http://localhost:8788',
      '/thumb': 'http://localhost:8788',
      '/ref': 'http://localhost:8788',
    },
  },
  plugins: [vue(), tailwindcss()],
})
