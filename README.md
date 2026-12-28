# TradeMind Education

Учебный маршрут по управлению риском виртуальных криптовалютных позиций BTC, ETH и SOL: урок → тест → практика. Цены синтетические; реальных ордеров и денег нет. Название диссертации этот документ не меняет.

Next.js 15 · React 19 · TypeScript · Tailwind · Recharts · Supabase. Статус на 16.12.2026: учебный цикл, издержки сделок, начальная/итоговая оценка, роли сотрудников, Google-вход, личный кабинет, достижения, награды и настройки аккаунта.

## Быстрый старт

1. Node 24, pnpm 12.18.0: `corepack pnpm install --frozen-lockfile`.
2. Скопируйте `.env.example` в `.env.local`, задайте серверные `SUPABASE_URL` и `SUPABASE_SECRET_KEY`.
3. Новая пустая БД: `node scripts/prepare-schema.mjs --output marketlab-install.sql`, затем полученный SQL один раз в SQL Editor. Существующая БД: только подтверждённо отсутствующие миграции по порядку, без запуска полного SQL. [Подробности](docs/ru/database.md#миграции).
4. Сиды: `supabase/seed-editor.sql`, затем `node scripts/seed-learning.mjs`. Существующие баланс и уроки сохраняются.
5. `corepack pnpm dev` → [порт 3000](http://127.0.0.1:3000). Вход `edu` / `123` или [личная регистрация](http://127.0.0.1:3000/auth/signup) с подтверждением email: сначала [настройте SMTP](docs/ru/email-auth.md). Без входа — [демо](http://127.0.0.1:3000/demo).
6. Проверки: `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm build`, `node --test scripts/*.test.mjs`.

## Документация

| Руководства | Содержание |
|---|---|
| [Русский индекс](docs/ru/README.md) / [English](docs/en/README.md) | Карта и полный справочник |
| [Запуск](docs/ru/getting-started.md) / [Диагностика](docs/ru/troubleshooting.md) | Окружение и ошибки |
| [Архитектура](docs/ru/architecture.md) / [БД](docs/ru/database.md) / [API](docs/ru/api.md) | Реализация и безопасность |
| [Обучение](docs/ru/learning-management.md) / [Симулятор](docs/ru/simulator.md) | Контент, тесты, практика, издержки |
| [Личный кабинет и настройки](docs/ru/account.md) | Статистика, достижения, серии дней, награды и курсы валют |
| [Роли, рейтинг и турниры](docs/ru/staff-tournaments.md) | S40–S46: сотрудники, обращения, события и оформление |
| [Деплой](docs/ru/deployment.md) / [Roadmap](docs/ru/roadmap.md) | Vercel и дальнейшая работа |
| [Отчёт 14.12.2026](docs/ru/implementation-2026-12-14.md) | Выполненное, проверки и предложения для ТЗ |

## Известные ограничения

Общий логин `edu` означает общий баланс и учебные результаты. Стопы обрабатываются при запросах. Нет плеча, equity и постоянного фонового сервиса. Фидбек наставника пока хранится только до перезагрузки. Мониторинг требует `SENTRY_DSN`; Lighthouse 100 и стабильные 800 мс на Production не подтверждены.

© 2026 KkeepSilent. Коммерческое использование требует разрешения: [LICENSE.md](LICENSE.md).
