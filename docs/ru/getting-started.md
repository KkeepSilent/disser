# Быстрый старт

Локальный запуск TradeMind Education. Состояние на 07.12.2026, после S13.

## Оглавление

- [Подготовка](#подготовка)
- [Окружение](#окружение)
- [Команды](#команды)
- [Проверка](#проверка)
- [Известные ограничения](#известные-ограничения)

## Подготовка

1. Откройте корень проекта `disser`; архивную папку `disser_prod` не используйте.
2. Установите Node 24, затем выполните `corepack pnpm install --frozen-lockfile`. Версия pnpm зафиксирована в [package.json](https://github.com/KkeepSilent/disser/blob/main/package.json).
3. Создайте `.env.local` по [.env.example](https://github.com/KkeepSilent/disser/blob/main/.env.example). Существующий файл с ключами не перезаписывайте.
4. В новом Supabase-проекте выполните [supabase-schema.sql](https://github.com/KkeepSilent/disser/blob/main/supabase-schema.sql) в SQL Editor. В существующем примените только отсутствующие [миграции](https://github.com/KkeepSilent/disser/tree/main/supabase/migrations) по имени, по возрастанию.
5. Полная схема и миграция S13 создают `edu` / `123` с bcrypt-хэшем. Для SQL Editor есть [seed-editor.sql](https://github.com/KkeepSilent/disser/blob/main/supabase/seed-editor.sql), для psql — [seed.sql](https://github.com/KkeepSilent/disser/blob/main/supabase/seed.sql). Оба сохраняют существующий баланс.
6. Выполните `corepack pnpm dev`, откройте http://127.0.0.1:3000. Войдите под `edu` / `123`: пароль обязателен.

## Окружение

| Переменная | Назначение | Доступ |
|---|---|---|
| `SUPABASE_URL` | URL проекта `https://<ref>.supabase.co` | Сервер |
| `SUPABASE_SECRET_KEY` | Secret key для серверных запросов | Только сервер |
| `SUPABASE_SERVICE_ROLE_KEY` | Альтернатива предыдущему ключу, используется если secret не задан | Только сервер |
| `DEMO_USERNAME` | Учебный счёт для административного/cron-сброса, по умолчанию `edu`; торговый счёт определяется сессией | Сервер |
| `DEMO_BALANCE` | Начальный баланс и сумма сброса, по умолчанию 25000; существующий баланс не перезаписывает | Сервер |
| `CRON_SECRET` | Bearer-ключ ежедневного сброса Vercel | Только сервер |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Оставлены в примере для совместимости; текущий клиент их не использует | Публичные, необязательные |

## Команды

| Команда | Результат |
|---|---|
| `corepack pnpm dev` | Разработка, порт 3000 |
| `corepack pnpm build` | Production-сборка |
| `corepack pnpm start --port 3000` | Запуск готовой сборки |
| `corepack pnpm lint` | ESLint |
| `corepack pnpm typecheck` | TypeScript без генерации файлов |
| `node --test scripts/*.test.mjs` | Проверка случайного генератора и правил наставника |

## Управление уроками

После схемы выполните `node scripts/seed-learning.mjs` и `node scripts/bootstrap-staff.mjs`. Вход сотрудников: `/admin/login`. Данные первого администратора находятся в локальном `.local/admin-credentials.json`. Подробности — [управление обучением](learning-management.md).

## Проверка

Проверьте вход `edu` / `123`, цену, паузу, Buy/Sell, сохранение сессии после перезагрузки и выход. Торговые API без cookie должны отвечать 401. /api/users без входа отвечает 401, учебному пользователю и модератору — 403. [SQL-проверка](https://github.com/KkeepSilent/disser/blob/main/supabase/tests/live-market.sql) выполняется в SQL Editor и откатывает тестовые данные через `rollback`.

## Известные ограничения

S13: вошедшие под одним edu используют один счёт; разные пользователи изолированы. S12: стопы обрабатываются при запросах; постоянного фонового процесса нет. Подробности — [deployment](deployment.md).

